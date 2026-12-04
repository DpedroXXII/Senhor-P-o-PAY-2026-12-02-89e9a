import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './ensureSchema.ts';
import { accounts, connectedDevices, members, staffUsers } from './schema.ts';
import { ensureSeededInPostgres, loadFullDatabaseFromPostgres } from './repository.ts';
import { signSessionToken } from '../lib/password.ts';
import type { ResolvedAuthContext } from '../middleware/auth.ts';

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ACCESS_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken.trim()).digest('hex');
}

function generateRawRefreshToken(): string {
  return `sp_rt_${crypto.randomBytes(36).toString('base64url')}`;
}

function generateDeviceId(): string {
  return `dev-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

export async function issueDeviceRefreshSessionInPostgres(params: {
  subjectType: 'client' | 'staff';
  subjectId: string;
  role: 'cliente' | 'atendente' | 'gerente' | 'admin';
  accountId?: string;
  memberId?: string;
  staffId?: string;
  email?: string;
  deviceName?: string;
  platform?: string;
  biometricBound?: boolean;
}) {
  await ensureSchemaReady();
  const rawRefreshToken = generateRawRefreshToken();
  const refreshHash = hashRefreshToken(rawRefreshToken);
  const deviceId = generateDeviceId();
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAtIso = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString();

  await db.insert(connectedDevices).values({
    deviceId,
    subjectType: params.subjectType,
    subjectId: params.subjectId,
    role: params.role,
    accountId: params.accountId ?? null,
    memberId: params.memberId ?? null,
    staffId: params.staffId ?? null,
    email: params.email ?? null,
    refreshTokenHash: refreshHash,
    deviceName: (params.deviceName || 'Dispositivo atual').trim().slice(0, 80),
    platform: (params.platform || 'web').trim().slice(0, 24),
    biometricBound: Boolean(params.biometricBound),
    lastActiveAtIso: nowIso,
    expiresAtIso,
    revokedAtIso: null,
    createdAtIso: nowIso,
  });

  if (params.accountId) {
    const [acc] = await db
      .select({ dispositivos: accounts.dispositivos })
      .from(accounts)
      .where(eq(accounts.accountId, params.accountId))
      .limit(1);
    if (acc) {
      const existingList = (acc.dispositivos || []).map((d) => ({ ...d, atual: false }));
      const nextDevices = [
        {
          id: deviceId,
          nome: (params.deviceName || 'Dispositivo atual').trim().slice(0, 80),
          plataforma: (params.platform || 'web').trim().slice(0, 24),
          ultimoAcessoIso: nowIso,
          atual: true,
        },
        ...existingList,
      ].slice(0, 10);
      await db
        .update(accounts)
        .set({ dispositivos: nextDevices })
        .where(eq(accounts.accountId, params.accountId));
    }
  }

  return {
    deviceId,
    refreshToken: rawRefreshToken,
    refreshExpiresAtIso: expiresAtIso,
  };
}

export async function rotateRefreshTokenInPostgres(
  rawRefreshToken: string,
  options?: { requireBiometricBound?: boolean }
) {
  await ensureSeededInPostgres();
  const trimmed = (rawRefreshToken || '').trim();
  if (!trimmed) {
    return { ok: false as const, status: 401, error: 'Refresh token ausente.' };
  }

  const candidateHash = hashRefreshToken(trimmed);
  const [deviceRow] = await db
    .select()
    .from(connectedDevices)
    .where(eq(connectedDevices.refreshTokenHash, candidateHash))
    .limit(1);

  if (!deviceRow) {
    return {
      ok: false as const,
      status: 401,
      error: 'Sessão expirada ou inválida. Faça login novamente.',
    };
  }

  const now = new Date();
  if (deviceRow.revokedAtIso) {
    // Anti-replay: someone attempted to reuse an already rotated/revoked token
    return {
      ok: false as const,
      status: 401,
      error: 'Sessão revogada. Faça login novamente.',
    };
  }
  if (new Date(deviceRow.expiresAtIso).getTime() <= now.getTime()) {
    return {
      ok: false as const,
      status: 401,
      error: 'Sessão expirada. Faça login novamente.',
    };
  }

  if (options?.requireBiometricBound && deviceRow.accountId) {
    const [acc] = await db
      .select({ biometriaAtiva: accounts.biometriaAtiva, excluida: accounts.excluida })
      .from(accounts)
      .where(eq(accounts.accountId, deviceRow.accountId))
      .limit(1);
    if (!acc || acc.excluida) {
      return { ok: false as const, status: 401, error: 'Conta encerrada ou não encontrada.' };
    }
    if (!acc.biometriaAtiva && !deviceRow.biometricBound) {
      return {
        ok: false as const,
        status: 403,
        error: 'Desbloqueio biométrico não habilitado neste aparelho.',
      };
    }
  }

  if (deviceRow.subjectType === 'client' && deviceRow.accountId) {
    const [acc] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.accountId, deviceRow.accountId))
      .limit(1);
    if (!acc || acc.excluida || !acc.emailVerificado) {
      return {
        ok: false as const,
        status: 401,
        error: 'Conta inativa ou não verificada.',
      };
    }
    const [holder] = await db
      .select()
      .from(members)
      .where(eq(members.accountId, acc.accountId))
      .limit(1);
    if (!holder || holder.removido) {
      return { ok: false as const, status: 401, error: 'Perfil do titular não encontrado.' };
    }

    const nextRefreshToken = generateRawRefreshToken();
    const nextHash = hashRefreshToken(nextRefreshToken);
    const nowIso = now.toISOString();
    const nextExpiresIso = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString();

    await db
      .update(connectedDevices)
      .set({
        refreshTokenHash: nextHash,
        lastActiveAtIso: nowIso,
        expiresAtIso: nextExpiresIso,
        ...(options?.requireBiometricBound ? { biometricBound: true } : {}),
      })
      .where(eq(connectedDevices.deviceId, deviceRow.deviceId));

    const accessToken = signSessionToken(
      {
        sub: acc.accountId,
        kind: 'client',
        role: 'cliente',
        accountId: acc.accountId,
        memberId: holder.memberId,
        email: acc.email,
      },
      ACCESS_TOKEN_TTL_MS
    );

    const authContext: ResolvedAuthContext = {
      source: 'session',
      role: 'cliente',
      accountId: acc.accountId,
      memberId: holder.memberId,
      email: acc.email,
    };

    const snapshot = await loadFullDatabaseFromPostgres(authContext);

    return {
      ok: true as const,
      kind: 'cliente' as const,
      accountId: acc.accountId,
      memberId: holder.memberId,
      profileCompleted: acc.profileCompleted ?? true,
      accessToken,
      sessionToken: accessToken,
      refreshToken: nextRefreshToken,
      expiresAtIso: new Date(now.getTime() + ACCESS_TOKEN_TTL_MS).toISOString(),
      db: snapshot,
    };
  }

  // Staff / Admin session refresh (only preserves twoFactorVerified if original login already verified)
  if (deviceRow.staffId) {
    const [staffRow] = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.staffId, deviceRow.staffId))
      .limit(1);
    if (!staffRow || !staffRow.ativo) {
      return { ok: false as const, status: 401, error: 'Colaborador inativo.' };
    }
  }

  const nextRefreshToken = generateRawRefreshToken();
  const nextHash = hashRefreshToken(nextRefreshToken);
  const nowIso = now.toISOString();
  const nextExpiresIso = new Date(now.getTime() + REFRESH_TOKEN_TTL_MS).toISOString();

  await db
    .update(connectedDevices)
    .set({
      refreshTokenHash: nextHash,
      lastActiveAtIso: nowIso,
      expiresAtIso: nextExpiresIso,
    })
    .where(eq(connectedDevices.deviceId, deviceRow.deviceId));

  const role = deviceRow.role as ResolvedAuthContext['role'];
  const accessToken = signSessionToken(
    {
      sub: deviceRow.subjectId,
      kind: 'staff',
      role,
      staffId: deviceRow.staffId ?? undefined,
      email: deviceRow.email ?? undefined,
      twoFactorVerified: role === 'admin' || role === 'gerente',
    },
    ACCESS_TOKEN_TTL_MS
  );

  const authContext: ResolvedAuthContext = {
    source: 'session',
    role,
    staffId: deviceRow.staffId ?? undefined,
    email: deviceRow.email ?? undefined,
    twoFactorVerified: role === 'admin' || role === 'gerente',
  };
  const snapshot = await loadFullDatabaseFromPostgres(authContext);

  return {
    ok: true as const,
    kind: 'staff' as const,
    role,
    accessToken,
    sessionToken: accessToken,
    refreshToken: nextRefreshToken,
    expiresAtIso: new Date(now.getTime() + ACCESS_TOKEN_TTL_MS).toISOString(),
    db: snapshot,
  };
}

export async function revokeRefreshTokenInPostgres(rawRefreshToken: string) {
  await ensureSchemaReady();
  const trimmed = (rawRefreshToken || '').trim();
  if (!trimmed) return { ok: true as const };

  const hash = hashRefreshToken(trimmed);
  await db
    .update(connectedDevices)
    .set({ revokedAtIso: new Date().toISOString() })
    .where(eq(connectedDevices.refreshTokenHash, hash));

  return { ok: true as const };
}

export async function revokeDeviceSessionInPostgres(
  accountId: string,
  deviceId: string
) {
  await ensureSchemaReady();
  await db
    .update(connectedDevices)
    .set({ revokedAtIso: new Date().toISOString() })
    .where(
      and(
        eq(connectedDevices.accountId, accountId),
        eq(connectedDevices.deviceId, deviceId)
      )
    );
}
