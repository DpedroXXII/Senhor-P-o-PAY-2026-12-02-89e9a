import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './ensureSchema.ts';
import {
  accounts,
  auditLogs,
  authOtps,
  members,
  notifications,
  staffUsers,
  users,
} from './schema.ts';
import {
  DEFAULT_PROGRAM_RULES,
  DEFAULT_STORE_ID,
  ehMaiorDeIdade,
  normalizeDigits,
  validarCPF,
} from '../domain/loyaltyDomain.ts';
import {
  hashPassword,
  signSessionToken,
  type SessionTokenPayload,
} from '../lib/password.ts';
import {
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpSecret,
  hashOtpValue,
  verifyHashedOtpValue,
  verifyTotpToken,
} from '../lib/totp.ts';
import { sendTransactionalOtpEmail } from '../services/emailService.ts';
import type { NotificationItem, StaffRole, StaffUser } from '../domain/types.ts';
import { loadFullDatabaseFromPostgres } from './repository.ts';

const OTP_TTL_MS = 15 * 60_000;
const OTP_RESEND_COOLDOWN_MS = 60_000;
const OTP_MAX_ATTEMPTS = 5;

function generateOtpId(prefix = 'otp'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function generateNumericOtp(digits = 6): string {
  let out = '';
  for (let i = 0; i < digits; i += 1) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

export function maskEmailAddress(email: string): string {
  const clean = email.trim().toLowerCase();
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

export async function issueAndSendOtp(params: {
  targetType: 'account' | 'staff' | 'user';
  targetId: string;
  email: string;
  purpose: 'email_verify' | 'password_reset' | 'admin_2fa';
  recipientName?: string;
  enforceCooldown?: boolean;
}) {
  await ensureSchemaReady();
  const now = new Date();
  const email = params.email.trim().toLowerCase();

  if (params.enforceCooldown) {
    const recent = await db
      .select()
      .from(authOtps)
      .where(
        and(
          eq(authOtps.targetId, params.targetId),
          eq(authOtps.purpose, params.purpose),
          isNull(authOtps.consumedAtIso)
        )
      )
      .orderBy(desc(authOtps.createdAtIso))
      .limit(1);

    if (recent.length > 0) {
      const elapsed = now.getTime() - new Date(recent[0].createdAtIso).getTime();
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        return {
          ok: false as const,
          status: 429,
          error: `Aguarde ${waitSec}s antes de solicitar um novo código.`,
        };
      }
    }
  }

  // Mark previous active OTPs for same target & purpose as consumed
  await db
    .update(authOtps)
    .set({ consumedAtIso: now.toISOString() })
    .where(
      and(
        eq(authOtps.targetId, params.targetId),
        eq(authOtps.purpose, params.purpose),
        isNull(authOtps.consumedAtIso)
      )
    );

  const code = generateNumericOtp(6);
  const codeHash = hashOtpValue(code);
  const expiresAtIso = new Date(now.getTime() + OTP_TTL_MS).toISOString();

  await db.insert(authOtps).values({
    otpId: generateOtpId('otp'),
    targetType: params.targetType,
    targetId: params.targetId,
    email,
    purpose: params.purpose,
    codeHash,
    attempts: 0,
    expiresAtIso,
    consumedAtIso: null,
    createdAtIso: now.toISOString(),
  });

  if (params.purpose === 'email_verify' && params.targetType === 'account') {
    await db
      .update(accounts)
      .set({ codigoVerificacaoEmail: codeHash })
      .where(eq(accounts.accountId, params.targetId));
  }

  const mailResult = await sendTransactionalOtpEmail({
    to: email,
    code,
    purpose: params.purpose,
    recipientName: params.recipientName,
  });

  return {
    ok: true as const,
    code,
    maskedEmail: maskEmailAddress(email),
    delivered: mailResult.delivered,
    provider: mailResult.provider,
    devPreviewCode: mailResult.devPreviewCode,
  };
}

export async function verifyAndConsumeOtp(params: {
  targetId: string;
  purpose: 'email_verify' | 'password_reset' | 'admin_2fa';
  code: string;
}) {
  await ensureSchemaReady();
  const cleanCode = params.code.replace(/\D/g, '');
  if (cleanCode.length !== 6) {
    return {
      ok: false as const,
      status: 400,
      error: 'Informe o código numérico de 6 dígitos.',
    };
  }

  const rows = await db
    .select()
    .from(authOtps)
    .where(
      and(
        eq(authOtps.targetId, params.targetId),
        eq(authOtps.purpose, params.purpose),
        isNull(authOtps.consumedAtIso)
      )
    )
    .orderBy(desc(authOtps.createdAtIso))
    .limit(1);

  const otpRow = rows[0];
  if (!otpRow) {
    return {
      ok: false as const,
      status: 400,
      error: 'Nenhum código ativo encontrado. Solicite um novo código.',
    };
  }

  const now = new Date();
  if (new Date(otpRow.expiresAtIso).getTime() <= now.getTime()) {
    return {
      ok: false as const,
      status: 400,
      error: 'Este código expirou. Solicite um novo código.',
    };
  }

  if (otpRow.attempts >= OTP_MAX_ATTEMPTS) {
    return {
      ok: false as const,
      status: 429,
      error: 'Limite de tentativas excedido para este código. Solicite um novo.',
    };
  }

  if (!verifyHashedOtpValue(cleanCode, otpRow.codeHash)) {
    const nextAttempts = otpRow.attempts + 1;
    await db
      .update(authOtps)
      .set({ attempts: nextAttempts })
      .where(eq(authOtps.otpId, otpRow.otpId));
    return {
      ok: false as const,
      status: 400,
      error: `Código incorreto (${nextAttempts}/${OTP_MAX_ATTEMPTS}).`,
    };
  }

  await db
    .update(authOtps)
    .set({ consumedAtIso: now.toISOString() })
    .where(eq(authOtps.otpId, otpRow.otpId));

  return { ok: true as const };
}

export async function resendEmailVerificationInPostgres(accountId: string) {
  await ensureSchemaReady();
  const [acc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);

  if (!acc || acc.excluida) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }
  if (acc.emailVerificado) {
    return { ok: false as const, status: 400, error: 'Este e-mail já foi confirmado.' };
  }

  const [holder] = await db
    .select()
    .from(members)
    .where(eq(members.accountId, accountId))
    .limit(1);

  const sent = await issueAndSendOtp({
    targetType: 'account',
    targetId: acc.accountId,
    email: acc.email,
    purpose: 'email_verify',
    recipientName: holder?.nome,
    enforceCooldown: true,
  });

  if (!sent.ok) return sent;

  return {
    ok: true as const,
    maskedEmail: sent.maskedEmail,
    delivered: sent.delivered,
    devPreviewCode: sent.devPreviewCode,
  };
}

export async function changePendingEmailInPostgres(
  accountId: string,
  newEmailRaw: string
) {
  await ensureSchemaReady();
  const clean = newEmailRaw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { ok: false as const, status: 400, error: 'Informe um endereço de e-mail válido.' };
  }

  const [acc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);

  if (!acc || acc.excluida) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }
  if (acc.emailVerificado) {
    return {
      ok: false as const,
      status: 400,
      error: 'A alteração direta só é permitida antes da confirmação inicial do e-mail.',
    };
  }

  const conflict = await db
    .select()
    .from(accounts)
    .where(eq(accounts.email, clean))
    .limit(1);
  if (conflict.length > 0 && conflict[0].accountId !== accountId && !conflict[0].excluida) {
    return {
      ok: false as const,
      status: 409,
      error: 'Este e-mail já está em uso por outra conta.',
    };
  }

  await db
    .update(accounts)
    .set({ email: clean, emailVerificado: false })
    .where(eq(accounts.accountId, accountId));

  const [holder] = await db
    .select()
    .from(members)
    .where(eq(members.accountId, accountId))
    .limit(1);

  const sent = await issueAndSendOtp({
    targetType: 'account',
    targetId: accountId,
    email: clean,
    purpose: 'email_verify',
    recipientName: holder?.nome,
    enforceCooldown: false,
  });

  if (!sent.ok) return sent;

  return {
    ok: true as const,
    email: clean,
    maskedEmail: sent.maskedEmail,
    delivered: sent.delivered,
    devPreviewCode: sent.devPreviewCode,
  };
}

export async function requestPasswordResetInPostgres(identifierRaw: string) {
  await ensureSchemaReady();
  const cleaned = identifierRaw.trim().toLowerCase();
  const digits = normalizeDigits(cleaned);

  const rows = cleaned.includes('@')
    ? await db.select().from(accounts).where(eq(accounts.email, cleaned)).limit(1)
    : digits.length === 11
      ? await db.select().from(accounts).where(eq(accounts.cpfDigits, digits)).limit(1)
      : [];

  const acc = rows[0];
  if (!acc || acc.excluida) {
    // Generic response prevents account enumeration in production
    return {
      ok: true as const,
      maskedEmail: cleaned.includes('@') ? maskEmailAddress(cleaned) : 'seu e-mail cadastrado',
      sent: true,
    };
  }

  const [holder] = await db
    .select()
    .from(members)
    .where(eq(members.accountId, acc.accountId))
    .limit(1);

  const sent = await issueAndSendOtp({
    targetType: 'account',
    targetId: acc.accountId,
    email: acc.email,
    purpose: 'password_reset',
    recipientName: holder?.nome,
    enforceCooldown: true,
  });

  if (!sent.ok) return sent;

  return {
    ok: true as const,
    maskedEmail: sent.maskedEmail,
    sent: true,
    devPreviewCode: sent.devPreviewCode,
  };
}

export async function confirmPasswordResetInPostgres(params: {
  identifier: string;
  code: string;
  newPassword: string;
}) {
  await ensureSchemaReady();
  const cleaned = params.identifier.trim().toLowerCase();
  const digits = normalizeDigits(cleaned);

  if (!params.newPassword || params.newPassword.length < 6) {
    return {
      ok: false as const,
      status: 400,
      error: 'A nova senha deve ter pelo menos 6 caracteres.',
    };
  }

  const rows = cleaned.includes('@')
    ? await db.select().from(accounts).where(eq(accounts.email, cleaned)).limit(1)
    : digits.length === 11
      ? await db.select().from(accounts).where(eq(accounts.cpfDigits, digits)).limit(1)
      : [];

  const acc = rows[0];
  if (!acc || acc.excluida) {
    return { ok: false as const, status: 400, error: 'Código inválido ou expirado.' };
  }

  const verifyRes = await verifyAndConsumeOtp({
    targetId: acc.accountId,
    purpose: 'password_reset',
    code: params.code,
  });
  if (!verifyRes.ok) return verifyRes;

  await db
    .update(accounts)
    .set({
      passwordHash: hashPassword(params.newPassword),
      tentativasLoginFalhas: 0,
      bloqueadoAteIso: null,
      emailVerificado: true,
    })
    .where(eq(accounts.accountId, acc.accountId));

  return { ok: true as const, email: acc.email };
}

export async function completeGoogleProfileInPostgres(
  accountId: string,
  payload: {
    nome: string;
    cpf: string;
    dataNascimento: string;
    telefone: string;
    aceitouTermos: boolean;
    codigoIndicacao?: string;
  }
) {
  await ensureSchemaReady();
  const now = new Date();
  const nome = (payload.nome || '').trim();
  const cpfDigits = normalizeDigits(payload.cpf || '');
  const telefone = (payload.telefone || '').trim();

  if (nome.length < 3) {
    return { ok: false as const, status: 400, error: 'Informe seu nome completo.' };
  }
  if (!validarCPF(cpfDigits)) {
    return { ok: false as const, status: 400, error: 'CPF inválido. Confira os 11 dígitos.' };
  }
  if (!payload.dataNascimento || !ehMaiorDeIdade(payload.dataNascimento, now)) {
    return {
      ok: false as const,
      status: 400,
      error: 'O cadastro no Clube Senhor Pão é destinado a maiores de 18 anos com CPF válido.',
    };
  }
  if (normalizeDigits(telefone).length < 10) {
    return { ok: false as const, status: 400, error: 'Informe um celular válido com DDD.' };
  }
  if (!payload.aceitouTermos) {
    return {
      ok: false as const,
      status: 400,
      error: 'Você precisa aceitar os Termos de Uso e Política de Privacidade.',
    };
  }

  const [acc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);
  if (!acc || acc.excluida) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }

  const existingCpf = await db
    .select()
    .from(accounts)
    .where(eq(accounts.cpfDigits, cpfDigits))
    .limit(1);
  if (existingCpf.length > 0 && existingCpf[0].accountId !== accountId && !existingCpf[0].excluida) {
    return {
      ok: false as const,
      status: 409,
      error: 'Já existe uma conta ativa cadastrada com este CPF.',
    };
  }

  let indicadoPorAccountId = acc.indicadoPorAccountId;
  if (!indicadoPorAccountId && payload.codigoIndicacao?.trim()) {
    const refCode = payload.codigoIndicacao.trim().toUpperCase();
    const refMatches = await db
      .select()
      .from(accounts)
      .where(eq(accounts.codigoIndicacao, refCode))
      .limit(1);
    const referrer = refMatches[0];
    if (!referrer || referrer.excluida) {
      return { ok: false as const, status: 400, error: 'Código de indicação não encontrado.' };
    }
    if (
      referrer.accountId === acc.accountId ||
      referrer.cpfDigits === cpfDigits ||
      referrer.email.toLowerCase() === acc.email.toLowerCase()
    ) {
      return {
        ok: false as const,
        status: 400,
        error: 'Não é possível utilizar seu próprio código de indicação.',
      };
    }
    indicadoPorAccountId = referrer.accountId;
  }

  await db.transaction(async (tx) => {
    await tx
      .update(accounts)
      .set({
        cpfDigits,
        telefone,
        profileCompleted: true,
        emailVerificado: true,
        indicadoPorAccountId,
        termosAceitosVersao: DEFAULT_PROGRAM_RULES.versaoTermosAtual,
        termosAceitosEmIso: now.toISOString(),
      })
      .where(eq(accounts.accountId, accountId));

    await tx
      .update(members)
      .set({
        nome,
        dataNascimento: payload.dataNascimento,
      })
      .where(eq(members.accountId, accountId));
  });

  const [holder] = await db
    .select()
    .from(members)
    .where(eq(members.accountId, accountId))
    .limit(1);

  const snapshot = await loadFullDatabaseFromPostgres({
    source: 'session',
    role: 'cliente',
    accountId,
    memberId: holder?.memberId,
    email: acc.email,
  });

  return {
    ok: true as const,
    accountId,
    memberId: holder?.memberId,
    db: snapshot,
  };
}

// ===========================================================================
// ADMIN 2FA (TOTP Authenticator + Email OTP + Recovery Codes)
// ===========================================================================

interface ResolvedAdminRecord {
  kind: 'staff' | 'firebase_user';
  targetId: string;
  email: string;
  nome: string;
  role: StaffRole;
  storeId: string;
  twoFactorEnabled: boolean;
  twoFactorSecret: string | null;
  twoFactorRecoveryHashes: string[];
  criadoEmIso: string;
}

function getFallbackAdminEmail(): string {
  const firstEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)[0];
  return firstEnv || 'pedro.gabrielbsb@gmail.com';
}

async function resolveAdminRecord(
  pending: SessionTokenPayload
): Promise<ResolvedAdminRecord | null> {
  await ensureSchemaReady();

  if (pending.firebaseUid) {
    const [u] = await db
      .select()
      .from(users)
      .where(eq(users.uid, pending.firebaseUid))
      .limit(1);
    if (!u || (u.role !== 'admin' && u.role !== 'gerente')) return null;
    return {
      kind: 'firebase_user',
      targetId: u.uid,
      email: u.email,
      nome: u.displayName || u.email,
      role: u.role === 'gerente' ? 'gerente' : 'admin',
      storeId: DEFAULT_STORE_ID,
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
      twoFactorSecret: u.twoFactorSecret ?? null,
      twoFactorRecoveryHashes: u.twoFactorRecoveryHashes ?? [],
      criadoEmIso: u.createdAt.toISOString(),
    };
  }

  if (pending.staffId) {
    const [st] = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.staffId, pending.staffId))
      .limit(1);
    if (!st || !st.ativo || (st.role !== 'admin' && st.role !== 'gerente')) {
      return null;
    }
    const resolvedEmail =
      st.email?.trim().toLowerCase() ||
      (st.login.includes('@') ? st.login : getFallbackAdminEmail());

    return {
      kind: 'staff',
      targetId: st.staffId,
      email: resolvedEmail,
      nome: st.nome,
      role: st.role as StaffRole,
      storeId: st.storeId,
      twoFactorEnabled: Boolean(st.twoFactorEnabled),
      twoFactorSecret: st.twoFactorSecret ?? null,
      twoFactorRecoveryHashes: st.twoFactorRecoveryHashes ?? [],
      criadoEmIso: st.criadoEmIso,
    };
  }

  return null;
}

export async function setupAdmin2faInPostgres(pending: SessionTokenPayload) {
  const admin = await resolveAdminRecord(pending);
  if (!admin) {
    return { ok: false as const, status: 404, error: 'Conta administrativa não encontrada.' };
  }

  let secret = admin.twoFactorSecret;
  if (!secret) {
    secret = generateTotpSecret();
    if (admin.kind === 'firebase_user') {
      await db
        .update(users)
        .set({ twoFactorSecret: secret, updatedAt: new Date() })
        .where(eq(users.uid, admin.targetId));
    } else {
      await db
        .update(staffUsers)
        .set({ twoFactorSecret: secret })
        .where(eq(staffUsers.staffId, admin.targetId));
    }
  }

  const otpauthUri = buildOtpAuthUri({
    issuer: 'Senhor Pão PAY Admin',
    accountName: admin.email,
    secret,
  });

  return {
    ok: true as const,
    alreadyEnabled: admin.twoFactorEnabled,
    secret,
    otpauthUri,
    maskedEmail: maskEmailAddress(admin.email),
  };
}

export async function sendAdmin2faEmailCodeInPostgres(pending: SessionTokenPayload) {
  const admin = await resolveAdminRecord(pending);
  if (!admin) {
    return { ok: false as const, status: 404, error: 'Conta administrativa não encontrada.' };
  }

  return issueAndSendOtp({
    targetType: admin.kind === 'firebase_user' ? 'user' : 'staff',
    targetId: admin.targetId,
    email: admin.email,
    purpose: 'admin_2fa',
    recipientName: admin.nome,
    enforceCooldown: true,
  });
}

export async function verifyAdmin2faInPostgres(
  pending: SessionTokenPayload,
  params: { code: string; method: 'totp' | 'email' | 'recovery' }
) {
  const admin = await resolveAdminRecord(pending);
  if (!admin) {
    return { ok: false as const, status: 404, error: 'Conta administrativa não encontrada.' };
  }

  const method = params.method || 'totp';
  let recoveryCodesIssued: string[] | undefined;

  if (method === 'totp') {
    if (!admin.twoFactorSecret) {
      return {
        ok: false as const,
        status: 400,
        error: 'Configure o app autenticador antes de validar o código TOTP.',
      };
    }
    if (!verifyTotpToken(admin.twoFactorSecret, params.code)) {
      return {
        ok: false as const,
        status: 401,
        error: 'Código do autenticador inválido ou expirado.',
      };
    }

    if (!admin.twoFactorEnabled) {
      const { plainCodes, hashedCodes } = generateRecoveryCodes(6);
      recoveryCodesIssued = plainCodes;
      if (admin.kind === 'firebase_user') {
        await db
          .update(users)
          .set({
            twoFactorEnabled: true,
            twoFactorRecoveryHashes: hashedCodes,
            updatedAt: new Date(),
          })
          .where(eq(users.uid, admin.targetId));
      } else {
        await db
          .update(staffUsers)
          .set({
            twoFactorEnabled: true,
            twoFactorRecoveryHashes: hashedCodes,
          })
          .where(eq(staffUsers.staffId, admin.targetId));
      }
    }
  } else if (method === 'email') {
    const emailOtpRes = await verifyAndConsumeOtp({
      targetId: admin.targetId,
      purpose: 'admin_2fa',
      code: params.code,
    });
    if (!emailOtpRes.ok) {
      return emailOtpRes;
    }
  } else if (method === 'recovery') {
    const candidate = params.code.trim().toUpperCase();
    const matchIndex = admin.twoFactorRecoveryHashes.findIndex((h) =>
      verifyHashedOtpValue(candidate, h)
    );
    if (matchIndex === -1) {
      return {
        ok: false as const,
        status: 401,
        error: 'Código de recuperação inválido ou já utilizado.',
      };
    }
    const nextHashes = admin.twoFactorRecoveryHashes.filter((_, idx) => idx !== matchIndex);
    if (admin.kind === 'firebase_user') {
      await db
        .update(users)
        .set({ twoFactorRecoveryHashes: nextHashes, updatedAt: new Date() })
        .where(eq(users.uid, admin.targetId));
    } else {
      await db
        .update(staffUsers)
        .set({ twoFactorRecoveryHashes: nextHashes })
        .where(eq(staffUsers.staffId, admin.targetId));
    }
  } else {
    return { ok: false as const, status: 400, error: 'Método 2FA inválido.' };
  }

  await db.insert(auditLogs).values({
    auditId: generateOtpId('aud-2fa'),
    storeId: admin.storeId,
    timestampIso: new Date().toISOString(),
    actorType: admin.role,
    actorId: admin.targetId,
    actorName: admin.nome,
    action: 'admin_2fa_verificado',
    targetDescription: `Acesso administrativo liberado via ${method.toUpperCase()}`,
    metadata: { method },
  });

  const sessionToken = signSessionToken({
    sub: admin.targetId,
    kind: 'staff',
    role: admin.role,
    staffId: admin.kind === 'staff' ? admin.targetId : undefined,
    firebaseUid: admin.kind === 'firebase_user' ? admin.targetId : undefined,
    email: admin.email,
    twoFactorVerified: true,
  });

  const staff: StaffUser = {
    staffId: admin.targetId,
    storeId: admin.storeId,
    nome: admin.nome,
    login: admin.email,
    senha: '',
    role: admin.role,
    ativo: true,
    criadoEmIso: admin.criadoEmIso,
  };

  const snapshot = await loadFullDatabaseFromPostgres({
    source: 'session',
    uid: admin.kind === 'firebase_user' ? admin.targetId : undefined,
    role: admin.role,
    staffId: admin.kind === 'staff' ? admin.targetId : undefined,
    email: admin.email,
    twoFactorVerified: true,
  });

  return {
    ok: true as const,
    sessionToken,
    staff,
    recoveryCodes: recoveryCodesIssued,
    db: snapshot,
  };
}

// ===========================================================================
// NOTIFICATIONS DIRECT QUERIES
// ===========================================================================

export async function listNotificationsForAccountInPostgres(
  accountId: string
): Promise<NotificationItem[]> {
  await ensureSchemaReady();
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.accountId, accountId))
    .orderBy(desc(notifications.createdAtIso));

  return rows.map((n) => ({
    notificationId: n.notificationId,
    accountId: n.accountId,
    memberId: n.memberId ?? undefined,
    title: n.title,
    message: n.message,
    category: n.category as NotificationItem['category'],
    createdAtIso: n.createdAtIso,
    read: n.read,
    dedupeKey: n.dedupeKey ?? undefined,
  }));
}

export async function markNotificationReadInPostgres(
  accountId: string,
  notificationId: string
): Promise<void> {
  await ensureSchemaReady();
  await db
    .update(notifications)
    .set({ read: true })
    .where(
      and(
        eq(notifications.accountId, accountId),
        eq(notifications.notificationId, notificationId)
      )
    );
}

export async function markAllNotificationsReadInPostgres(
  accountId: string
): Promise<void> {
  await ensureSchemaReady();
  await db
    .update(notifications)
    .set({ read: true })
    .where(eq(notifications.accountId, accountId));
}
