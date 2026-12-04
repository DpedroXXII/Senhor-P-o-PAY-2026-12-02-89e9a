import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  posApiKeys,
  staffUsers,
} from './schema.ts';
import {
  ensureSeededInPostgres,
  loadFullDatabaseFromPostgres,
  persistAuthorizedStateToPostgres,
  runSerializedMutation,
} from './repository.ts';
import {
  DEFAULT_STORE_ID,
  getEffectiveNow,
  mascararCPF,
  podeUsarBrindeAniversario,
  saldoDoMembro,
} from '../domain/loyaltyDomain.ts';
import {
  ajustarSaldoManual,
  alternarAtivoEquipe,
  alternarCampanha,
  atualizarLoja,
  atualizarRegras,
  confirmarBrindeAniversarioService,
  confirmarResgateService,
  countMemberRedemptionsToday,
  criarAtendente,
  criarCampanha,
  estornarVendaService,
  gerarCsvRelatorio,
  lancarCompra,
  lookupMemberForCashier,
  redefinirSenhaEquipe,
  resgatarPontos,
} from '../services/loyaltyService.ts';
import { validateStrongStaffPassword } from '../utils/staffPasswordPolicy.ts';
import type {
  ProgramRules,
  StaffRole,
  StaffUser,
  StoreInfo,
} from '../domain/types.ts';
import type { ResolvedAuthContext } from '../middleware/auth.ts';

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function hashPosApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey.trim()).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

async function resolveStaffActor(auth: ResolvedAuthContext): Promise<StaffUser> {
  if (auth.staffId) {
    const [row] = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.staffId, auth.staffId))
      .limit(1);
    if (row) {
      return {
        staffId: row.staffId,
        storeId: row.storeId,
        nome: row.nome,
        login: row.login,
        senha: '',
        role: row.role as StaffRole,
        ativo: row.ativo,
        criadoEmIso: row.criadoEmIso,
      };
    }
  }

  return {
    staffId: auth.staffId || auth.uid || 'admin-google',
    storeId: DEFAULT_STORE_ID,
    nome: auth.email || 'Administrador',
    login: auth.email || 'admin',
    senha: '',
    role: auth.role === 'gerente' ? 'gerente' : auth.role === 'atendente' ? 'atendente' : 'admin',
    ativo: true,
    criadoEmIso: new Date().toISOString(),
  };
}

function buildStaffAuthContext(staff: StaffUser, originalAuth?: ResolvedAuthContext): ResolvedAuthContext {
  return {
    source: originalAuth?.source || 'session',
    uid: originalAuth?.uid,
    email: originalAuth?.email || staff.login,
    role: staff.role,
    staffId: staff.staffId,
    twoFactorVerified: originalAuth?.twoFactorVerified ?? true,
  };
}

// ===========================================================================
// POS API KEY AUTHENTICATION (X-POS-API-Key)
// ===========================================================================

export async function authenticatePosApiKey(rawKeyHeader?: string) {
  await ensureSeededInPostgres();
  const rawKey = (rawKeyHeader || '').trim();
  if (!rawKey) return null;

  const candidateHash = hashPosApiKey(rawKey);
  const rows = await db
    .select()
    .from(posApiKeys)
    .where(eq(posApiKeys.ativa, true));

  const matched = rows.find((r) => timingSafeHexEqual(r.keyHash, candidateHash));
  if (!matched) return null;

  const nowIso = new Date().toISOString();
  await db
    .update(posApiKeys)
    .set({ ultimoUsoIso: nowIso })
    .where(eq(posApiKeys.keyId, matched.keyId));

  const posActor: StaffUser = {
    staffId: matched.keyId,
    storeId: matched.storeId,
    nome: `PDV: ${matched.nomeCaixa}`,
    login: matched.prefixo,
    senha: '',
    role: 'atendente',
    ativo: true,
    criadoEmIso: matched.criadoEmIso,
  };

  return {
    keyRow: matched,
    staffActor: posActor,
  };
}

// ===========================================================================
// STAFF / CASHIER OPERATIONS
// ===========================================================================

export async function lookupCustomerForStaffInPostgres(
  auth: ResolvedAuthContext,
  queryRaw: string
) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const found = lookupMemberForCashier(snapshot, queryRaw);
  if (!found) {
    return {
      ok: false as const,
      status: 404,
      error: 'Nenhum cliente ou reserva encontrado para este código/busca.',
    };
  }

  const now = getEffectiveNow(snapshot);
  const balance = saldoDoMembro({
    memberId: found.member.memberId,
    lots: snapshot.lots,
    reservations: snapshot.reservations,
    debtPoints: snapshot.memberDebts[found.member.memberId] || 0,
    now,
    rules: snapshot.programRules,
  });

  const birthdayGiftEligible = podeUsarBrindeAniversario({
    member: found.member,
    now,
  });

  return {
    ok: true as const,
    customer: {
      member: found.member,
      cpfMasked: mascararCPF(found.account.cpfDigits),
      balance,
      activeReservation: found.activeReservation,
      redemptionsToday: countMemberRedemptionsToday(snapshot, found.member.memberId),
      birthdayGiftEligible,
      birthdayGiftReason: birthdayGiftEligible
        ? `${snapshot.programRules.brindeAniversarioNome} disponível neste mês.`
        : undefined,
    },
  };
}

export async function registerStaffPurchaseInPostgres(
  auth: ResolvedAuthContext,
  payload: {
    memberId?: string;
    memberIdentifier?: string;
    cupomFiscal: string;
    totalReais: number;
    pointsPaidReais?: number;
  },
  actorOverride?: StaffUser
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = actorOverride || (await resolveStaffActor(auth));
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const matchedMember = payload.memberId
      ? snapshot.members.find((m) => m.memberId === payload.memberId && !m.removido)
      : undefined;
    const memberIdentifier =
      payload.memberIdentifier?.trim() ||
      matchedMember?.codigoCartao ||
      payload.memberId ||
      '';

    const res = lancarCompra(snapshot, {
      memberIdentifier,
      cupomFiscal: payload.cupomFiscal,
      totalReais: Number(payload.totalReais),
      pointsPaidReais: Number(payload.pointsPaidReais || 0),
      staff,
    });

    if (!res.ok || !res.data) {
      const status =
        res.error?.toLowerCase().includes('cupom fiscal') ? 409 : 400;
      return {
        ok: false as const,
        status,
        error: res.error || 'Não foi possível lançar a compra.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data.db, effectiveAuth);
    return {
      ok: true as const,
      sale: res.data.sale,
      pointsEarned: res.data.pointsEarned,
      doubleDayApplied: res.data.doubleDayApplied,
      referralTriggered: res.data.referralTriggered,
      db: persisted,
    };
  });
}

export async function confirmStaffRedemptionInPostgres(
  auth: ResolvedAuthContext,
  payload: {
    reservationId?: string;
    reservationCode?: string;
    totalReais: number;
    cupomFiscal: string;
  },
  actorOverride?: StaffUser
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = actorOverride || (await resolveStaffActor(auth));
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    let reservationCode = payload.reservationCode?.trim();
    if (!reservationCode && payload.reservationId?.trim()) {
      const matched = snapshot.reservations.find(
        (r) => r.reservationId === payload.reservationId!.trim()
      );
      reservationCode = matched?.code;
    }
    if (!reservationCode) {
      return { ok: false as const, status: 404, error: 'Reserva/cupom não localizado.' };
    }

    const res = confirmarResgateService(snapshot, {
      reservationCode,
      purchaseTotalReais: Number(payload.totalReais),
      cupomFiscal: payload.cupomFiscal,
      staff,
    });

    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível confirmar o resgate.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data.db, effectiveAuth);
    return {
      ok: true as const,
      reservation: res.data.reservation,
      pointsEarned: res.data.pointsEarnedOnRemainder,
      db: persisted,
    };
  });
}

export async function directStaffRedemptionInPostgres(
  auth: ResolvedAuthContext,
  payload: {
    memberId?: string;
    memberIdentifier?: string;
    pointsToUse: number;
    totalReais: number;
    cupomFiscal: string;
  }
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const matchedMember = payload.memberId
      ? snapshot.members.find((m) => m.memberId === payload.memberId && !m.removido)
      : undefined;
    const memberIdentifier =
      payload.memberIdentifier?.trim() ||
      matchedMember?.codigoCartao ||
      payload.memberId ||
      '';

    const res = resgatarPontos(snapshot, {
      memberIdentifier,
      pointsToUse: Math.floor(Number(payload.pointsToUse)),
      purchaseTotalReais: Number(payload.totalReais),
      cupomFiscal: payload.cupomFiscal,
      staff,
    });

    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível concluir o resgate direto.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data.db, effectiveAuth);
    return {
      ok: true as const,
      sale: res.data.sale,
      discountReais: res.data.discountReais,
      pointsEarned: res.data.pointsEarnedOnRemainder,
      db: persisted,
    };
  });
}

export async function confirmBirthdayGiftInPostgres(
  auth: ResolvedAuthContext,
  memberId: string
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = confirmarBrindeAniversarioService(snapshot, memberId, staff);
    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível confirmar o brinde de aniversário.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, db: persisted };
  });
}

export async function reverseSaleInPostgres(
  auth: ResolvedAuthContext,
  saleId: string,
  reason: string
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Estorno de venda é restrito a Gerentes e Administradores.',
    };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = estornarVendaService(snapshot, {
      cupomOrSaleId: saleId,
      reason,
      actor: {
        type: staff.role,
        id: staff.staffId,
        name: staff.nome,
      },
    });
    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível estornar a venda.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data.db, effectiveAuth);
    return { ok: true as const, sale: res.data.sale, newDebt: res.data.newDebt, db: persisted };
  });
}

export async function getStaffShiftOperationsInPostgres(auth: ResolvedAuthContext) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const memberNameById = new Map(snapshot.members.map((m) => [m.memberId, m.nome]));

  const recentSales = snapshot.sales.slice(0, 50).map((s) => ({
    ...s,
    memberName: memberNameById.get(s.memberId) || 'Cliente',
  }));

  return {
    ok: true as const,
    sales: recentSales,
    recentReversals: recentSales.filter((s) => s.reversed),
  };
}

// ===========================================================================
// ADMIN ENDPOINTS (RBAC Gerente / Admin)
// ===========================================================================

export async function getAdminDashboardInPostgres(auth: ResolvedAuthContext) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const now = getEffectiveNow(snapshot);
  const thirtyDaysAgoMs = now.getTime() - 30 * 86_400_000;

  const totalMembers = snapshot.members.filter((m) => !m.removido).length;
  const pointsInCirculation = snapshot.lots
    .filter((l) => !l.expired && l.remainingPoints > 0)
    .reduce((sum, l) => sum + l.remainingPoints, 0);

  const ledgerLast30d = snapshot.ledger.filter(
    (e) => new Date(e.createdAtIso).getTime() >= thirtyDaysAgoMs
  );
  const pointsIssued30d = ledgerLast30d
    .filter((e) => e.pointsDelta > 0)
    .reduce((sum, e) => sum + e.pointsDelta, 0);
  const pointsRedeemed30d = ledgerLast30d
    .filter((e) => e.type === 'resgate')
    .reduce((sum, e) => sum + Math.abs(e.pointsDelta), 0);

  const validSales = snapshot.sales.filter((s) => !s.reversed);
  const totalSalesReais30d = validSales
    .filter((s) => new Date(s.createdAtIso).getTime() >= thirtyDaysAgoMs)
    .reduce((sum, s) => sum + s.totalReais, 0);

  return {
    ok: true as const,
    kpis: {
      totalMembers,
      pointsInCirculation,
      liabilityReais: Number(
        (pointsInCirculation * snapshot.programRules.valorPontoReais).toFixed(2)
      ),
      pointsIssued30d,
      pointsRedeemed30d,
      totalSalesReais30d: Number(totalSalesReais30d.toFixed(2)),
      activeCampaigns: (snapshot.campaigns || []).filter((c) => c.ativa).length,
    },
    recentRatings: (snapshot.visitRatings || []).slice(0, 10),
    recentAuditLogs: snapshot.auditLogs.slice(0, 20),
  };
}

export async function updateAdminRulesInPostgres(
  auth: ResolvedAuthContext,
  nextRules: ProgramRules
) {
  if (auth.role !== 'admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Somente administradores podem alterar regras do programa.',
    };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = atualizarRegras(snapshot, nextRules, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Regras inválidas.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, programRules: persisted.programRules, db: persisted };
  });
}

export async function updateAdminStoreInPostgres(
  auth: ResolvedAuthContext,
  nextStore: StoreInfo
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = atualizarLoja(snapshot, nextStore, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Dados da loja inválidos.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, store: persisted.store, db: persisted };
  });
}

export async function listAdminCustomersInPostgres(
  auth: ResolvedAuthContext,
  searchRaw = ''
) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const now = getEffectiveNow(snapshot);
  const q = searchRaw.trim().toLowerCase();

  const customers = snapshot.members
    .filter((m) => !m.removido)
    .map((m) => {
      const acc = snapshot.accounts.find((a) => a.accountId === m.accountId);
      const cpfMasked = acc ? mascararCPF(acc.cpfDigits) : '***.***.***-**';
      const balance = saldoDoMembro({
        memberId: m.memberId,
        lots: snapshot.lots,
        reservations: snapshot.reservations,
        debtPoints: snapshot.memberDebts[m.memberId] || 0,
        now,
        rules: snapshot.programRules,
      });
      return {
        memberId: m.memberId,
        accountId: m.accountId,
        nome: m.nome,
        codigoCartao: m.codigoCartao,
        cpfMasked,
        email: acc?.email || '',
        balance,
      };
    })
    .filter((c) => {
      if (!q) return true;
      return (
        c.nome.toLowerCase().includes(q) ||
        c.codigoCartao.toLowerCase().includes(q) ||
        c.cpfMasked.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
      );
    });

  return { ok: true as const, customers };
}

export async function adjustCustomerPointsInPostgres(
  auth: ResolvedAuthContext,
  params: { memberId: string; delta: number; reason: string }
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = ajustarSaldoManual(snapshot, {
      memberId: params.memberId,
      pointsDelta: Math.trunc(Number(params.delta)),
      reason: params.reason,
      staff,
    });
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Erro ao ajustar saldo.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, db: persisted };
  });
}

export async function listAdminStaffInPostgres(auth: ResolvedAuthContext) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  return { ok: true as const, staff: snapshot.staff };
}

export async function createAdminStaffInPostgres(
  auth: ResolvedAuthContext,
  payload: { nome: string; login: string; senha: string; role: StaffRole }
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }
  const pwdCheck = validateStrongStaffPassword(payload.senha);
  if (!pwdCheck.valid) {
    return { ok: false as const, status: 400, error: pwdCheck.error || 'Senha fraca.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = criarAtendente(snapshot, payload, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Não foi possível criar colaborador.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, staff: persisted.staff, db: persisted };
  });
}

export async function toggleAdminStaffInPostgres(
  auth: ResolvedAuthContext,
  staffId: string
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = alternarAtivoEquipe(snapshot, staffId, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Não foi possível atualizar status.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, staff: persisted.staff, db: persisted };
  });
}

export async function resetAdminStaffPasswordInPostgres(
  auth: ResolvedAuthContext,
  staffId: string,
  newPassword: string
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }
  const pwdCheck = validateStrongStaffPassword(newPassword);
  if (!pwdCheck.valid) {
    return { ok: false as const, status: 400, error: pwdCheck.error || 'Senha fraca.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = redefinirSenhaEquipe(snapshot, staffId, newPassword, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Não foi possível redefinir a senha.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, db: persisted };
  });
}

export async function listAdminCampaignsInPostgres(auth: ResolvedAuthContext) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  return { ok: true as const, campaigns: snapshot.campaigns };
}

export async function createAdminCampaignInPostgres(
  auth: ResolvedAuthContext,
  payload: {
    titulo: string;
    descricao: string;
    multiplicadorOuBonus: string;
    inicioIso: string;
    fimIso: string;
  }
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = criarCampanha(snapshot, payload, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Erro ao criar campanha.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, campaigns: persisted.campaigns, db: persisted };
  });
}

export async function toggleAdminCampaignInPostgres(
  auth: ResolvedAuthContext,
  campaignId: string
) {
  if (auth.role !== 'gerente' && auth.role !== 'admin') {
    return { ok: false as const, status: 403, error: 'Permissão negada.' };
  }

  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const staff = await resolveStaffActor(auth);
    const effectiveAuth = buildStaffAuthContext(staff, auth);
    const snapshot = await loadFullDatabaseFromPostgres(effectiveAuth);

    const res = alternarCampanha(snapshot, campaignId, staff);
    if (!res.ok || !res.data) {
      return { ok: false as const, status: 400, error: res.error || 'Campanha não encontrada.' };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, effectiveAuth);
    return { ok: true as const, campaigns: persisted.campaigns, db: persisted };
  });
}

export async function listAdminPosKeysInPostgres(auth: ResolvedAuthContext) {
  if (auth.role !== 'admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Somente administradores podem visualizar chaves do PDV.',
    };
  }
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  return { ok: true as const, keys: snapshot.posKeys };
}

export async function createAdminPosKeyInPostgres(
  auth: ResolvedAuthContext,
  nomeCaixa: string
) {
  if (auth.role !== 'admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Somente administradores podem criar chaves do PDV.',
    };
  }
  const cleanName = (nomeCaixa || '').trim();
  if (cleanName.length < 2) {
    return {
      ok: false as const,
      status: 400,
      error: 'Informe a identificação do caixa/PDV.',
    };
  }

  await ensureSeededInPostgres();
  const staff = await resolveStaffActor(auth);
  const rawSecret = crypto.randomBytes(24).toString('hex');
  const prefixo = `sp_live_${rawSecret.slice(0, 6)}`;
  const rawKeyOnce = `${prefixo}_${rawSecret.slice(6)}`;
  const keyHash = hashPosApiKey(rawKeyOnce);
  const nowIso = new Date().toISOString();
  const keyId = genId('pos');

  await db.transaction(async (tx) => {
    await tx.insert(posApiKeys).values({
      keyId,
      storeId: DEFAULT_STORE_ID,
      nomeCaixa: cleanName,
      prefixo,
      keyHash,
      ativa: true,
      criadoEmIso: nowIso,
      ultimoUsoIso: null,
      revogadaEmIso: null,
    });

    await tx.insert(auditLogs).values({
      auditId: genId('aud-pos'),
      storeId: DEFAULT_STORE_ID,
      timestampIso: nowIso,
      actorType: staff.role,
      actorId: staff.staffId,
      actorName: staff.nome,
      action: 'criar_chave_pdv',
      targetDescription: `Chave PDV criada para ${cleanName} (${prefixo}***)`,
    });
  });

  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const keyItem = (snapshot.posKeys || []).find((k) => k.keyId === keyId);
  return {
    ok: true as const,
    rawKeyOnce,
    keyItem,
    db: snapshot,
  };
}

export async function rotateAdminPosKeyInPostgres(
  auth: ResolvedAuthContext,
  keyId: string
) {
  if (auth.role !== 'admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Somente administradores podem rotacionar chaves do PDV.',
    };
  }

  await ensureSeededInPostgres();
  const [existing] = await db
    .select()
    .from(posApiKeys)
    .where(eq(posApiKeys.keyId, keyId))
    .limit(1);
  if (!existing) {
    return { ok: false as const, status: 404, error: 'Chave não localizada.' };
  }

  const staff = await resolveStaffActor(auth);
  const rawSecret = crypto.randomBytes(24).toString('hex');
  const prefixo = `sp_live_${rawSecret.slice(0, 6)}`;
  const rawKeyOnce = `${prefixo}_${rawSecret.slice(6)}`;
  const keyHash = hashPosApiKey(rawKeyOnce);
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx
      .update(posApiKeys)
      .set({
        prefixo,
        keyHash,
        ativa: true,
        criadoEmIso: nowIso,
        revogadaEmIso: null,
      })
      .where(eq(posApiKeys.keyId, keyId));

    await tx.insert(auditLogs).values({
      auditId: genId('aud-pos-rot'),
      storeId: existing.storeId,
      timestampIso: nowIso,
      actorType: staff.role,
      actorId: staff.staffId,
      actorName: staff.nome,
      action: 'trocar_chave_pdv',
      targetDescription: `Chave PDV rotacionada para ${existing.nomeCaixa} (${prefixo}***)`,
    });
  });

  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const keyItem = (snapshot.posKeys || []).find((k) => k.keyId === keyId);
  return {
    ok: true as const,
    rawKeyOnce,
    keyItem,
    db: snapshot,
  };
}

export async function revokeAdminPosKeyInPostgres(
  auth: ResolvedAuthContext,
  keyId: string
) {
  if (auth.role !== 'admin') {
    return {
      ok: false as const,
      status: 403,
      error: 'Somente administradores podem revogar chaves do PDV.',
    };
  }

  await ensureSeededInPostgres();
  const [existing] = await db
    .select()
    .from(posApiKeys)
    .where(eq(posApiKeys.keyId, keyId))
    .limit(1);
  if (!existing) {
    return { ok: false as const, status: 404, error: 'Chave não localizada.' };
  }

  const staff = await resolveStaffActor(auth);
  const nowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx
      .update(posApiKeys)
      .set({ ativa: false, revogadaEmIso: nowIso })
      .where(eq(posApiKeys.keyId, keyId));

    await tx.insert(auditLogs).values({
      auditId: genId('aud-pos-rev'),
      storeId: existing.storeId,
      timestampIso: nowIso,
      actorType: staff.role,
      actorId: staff.staffId,
      actorName: staff.nome,
      action: 'revogar_chave_pdv',
      targetDescription: `Chave PDV revogada para ${existing.nomeCaixa} (${existing.prefixo}***)`,
    });
  });

  const snapshot = await loadFullDatabaseFromPostgres(auth);
  return { ok: true as const, db: snapshot };
}

export async function listAdminAuditLogsInPostgres(
  auth: ResolvedAuthContext,
  filters?: { action?: string; search?: string }
) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const action = filters?.action?.trim();
  const q = filters?.search?.trim().toLowerCase();

  const logs = snapshot.auditLogs.filter((l) => {
    if (action && action !== 'all' && l.action !== action) return false;
    if (q) {
      const hay = `${l.actorName} ${l.targetDescription} ${l.reason || ''} ${l.action}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return { ok: true as const, auditLogs: logs };
}

export async function exportAdminCsvReportInPostgres(
  auth: ResolvedAuthContext,
  reportType: 'clientes' | 'vendas' | 'auditoria'
) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(auth);
  const csv = gerarCsvRelatorio(snapshot, reportType);
  return { ok: true as const, csv };
}
