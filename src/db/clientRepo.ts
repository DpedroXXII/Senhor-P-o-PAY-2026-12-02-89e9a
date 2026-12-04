import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './ensureSchema.ts';
import {
  accounts,
  auditLogs,
  connectedDevices,
  devicePushTokens,
  members,
} from './schema.ts';
import { revokeDeviceSessionInPostgres } from './sessionRepo.ts';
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
  saldoDoMembro,
} from '../domain/loyaltyDomain.ts';
import {
  avaliarVisita,
  cancelarReservaService,
  exportarMeusDados,
  reservarResgateService,
} from '../services/loyaltyService.ts';
import {
  isSupabaseStorageConfigured,
  uploadAvatarToSupabaseStorage,
} from '../services/supabaseStorage.ts';
import { hashPassword, verifyPassword } from '../lib/password.ts';
import type {
  LedgerEntryType,
  NotificationPrefs,
} from '../domain/types.ts';
import type { ResolvedAuthContext } from '../middleware/auth.ts';

function buildClientAuth(accountId: string, memberId?: string, email?: string): ResolvedAuthContext {
  return {
    source: 'session',
    role: 'cliente',
    accountId,
    memberId,
    email,
  };
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function getClientWalletInPostgres(accountId: string) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(buildClientAuth(accountId));
  const acc = snapshot.accounts.find((a) => a.accountId === accountId && !a.excluida);
  const member = snapshot.members.find((m) => m.accountId === accountId && !m.removido);
  if (!acc || !member) {
    return { ok: false as const, status: 404, error: 'Carteira do titular não encontrada.' };
  }

  const now = getEffectiveNow(snapshot);
  const nowMs = now.getTime();
  const balance = saldoDoMembro({
    memberId: member.memberId,
    lots: snapshot.lots,
    reservations: snapshot.reservations,
    debtPoints: snapshot.memberDebts[member.memberId] || 0,
    now,
    rules: snapshot.programRules,
  });

  const activeReservation =
    snapshot.reservations.find(
      (r) =>
        r.memberId === member.memberId &&
        r.status === 'ativa' &&
        new Date(r.expiresAtIso).getTime() > nowMs
    ) || null;

  const { senha: _s, cpfDigits, ...safeAcc } = acc;
  void _s;

  return {
    ok: true as const,
    wallet: {
      store: snapshot.store,
      programRules: snapshot.programRules,
      account: {
        ...safeAcc,
        cpfMasked: mascararCPF(cpfDigits),
      },
      member,
      balance,
      activeReservation,
      lots: snapshot.lots.filter((l) => l.memberId === member.memberId),
      recentLedger: snapshot.ledger
        .filter((e) => e.memberId === member.memberId)
        .slice(0, 30),
      unreadNotificationsCount: snapshot.notifications.filter(
        (n) => n.accountId === accountId && !n.read
      ).length,
      campaigns: (snapshot.campaigns || []).filter((c) => c.ativa),
    },
  };
}

export async function createClientReservationInPostgres(
  accountId: string,
  pointsToReserve: number
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const auth = buildClientAuth(accountId);
    const snapshot = await loadFullDatabaseFromPostgres(auth);
    const member = snapshot.members.find(
      (m) => m.accountId === accountId && !m.removido
    );
    if (!member) {
      return { ok: false as const, status: 404, error: 'Titular não encontrado.' };
    }

    const res = reservarResgateService(
      snapshot,
      member.memberId,
      Math.floor(Number(pointsToReserve) || 0)
    );
    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível criar reserva.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data.db, auth);
    const createdReservation =
      persisted.reservations.find(
        (r) => r.reservationId === res.data!.reservation.reservationId
      ) || res.data.reservation;

    return {
      ok: true as const,
      reservation: createdReservation,
      db: persisted,
    };
  });
}

export async function cancelClientReservationInPostgres(
  accountId: string,
  reservationId: string
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const auth = buildClientAuth(accountId);
    const snapshot = await loadFullDatabaseFromPostgres(auth);
    const target = snapshot.reservations.find(
      (r) => r.reservationId === reservationId && r.accountId === accountId
    );
    if (!target) {
      return { ok: false as const, status: 404, error: 'Reserva não encontrada.' };
    }

    const res = cancelarReservaService(snapshot, reservationId);
    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível cancelar a reserva.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, auth);
    return {
      ok: true as const,
      db: persisted,
    };
  });
}

export async function listClientLedgerInPostgres(
  accountId: string,
  filters?: { type?: LedgerEntryType; days?: number }
) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(buildClientAuth(accountId));
  const member = snapshot.members.find((m) => m.accountId === accountId && !m.removido);
  if (!member) {
    return { ok: false as const, status: 404, error: 'Titular não encontrado.' };
  }

  const cutoffMs =
    filters?.days && filters.days > 0
      ? getEffectiveNow(snapshot).getTime() - filters.days * 86_400_000
      : null;

  const entries = snapshot.ledger.filter((e) => {
    if (e.memberId !== member.memberId) return false;
    if (filters?.type && e.type !== filters.type) return false;
    if (cutoffMs !== null && new Date(e.createdAtIso).getTime() < cutoffMs) return false;
    return true;
  });

  return { ok: true as const, entries };
}

export async function listClientExpiringLotsInPostgres(
  accountId: string,
  days = 30
) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(buildClientAuth(accountId));
  const member = snapshot.members.find((m) => m.accountId === accountId && !m.removido);
  if (!member) {
    return { ok: false as const, status: 404, error: 'Titular não encontrado.' };
  }

  const now = getEffectiveNow(snapshot);
  const nowMs = now.getTime();
  const horizonMs = nowMs + Math.max(1, Math.min(365, days)) * 86_400_000;

  const expiringLots = snapshot.lots
    .filter(
      (l) =>
        l.memberId === member.memberId &&
        !l.expired &&
        l.remainingPoints > 0 &&
        new Date(l.expiresAtIso).getTime() > nowMs &&
        new Date(l.expiresAtIso).getTime() <= horizonMs
    )
    .sort(
      (a, b) =>
        new Date(a.expiresAtIso).getTime() - new Date(b.expiresAtIso).getTime()
    );

  const totalPointsExpiring = expiringLots.reduce(
    (sum, l) => sum + l.remainingPoints,
    0
  );

  return {
    ok: true as const,
    days,
    totalPointsExpiring,
    lots: expiringLots,
  };
}

export async function getClientReferralsInPostgres(accountId: string) {
  await ensureSeededInPostgres();
  const [accRow] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);

  if (!accRow || accRow.excluida) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }

  const snapshot = await loadFullDatabaseFromPostgres(buildClientAuth(accountId));
  const holder = snapshot.members.find((m) => m.accountId === accountId);

  const invitedAccounts = await db
    .select()
    .from(accounts)
    .where(eq(accounts.indicadoPorAccountId, accountId));

  const invitedList = [];
  for (const inv of invitedAccounts) {
    if (inv.excluida) continue;
    const [invMember] = await db
      .select()
      .from(members)
      .where(eq(members.accountId, inv.accountId))
      .limit(1);
    const parts = (invMember?.nome || 'Cliente').trim().split(/\s+/);
    const maskedName =
      parts.length > 1
        ? `${parts[0]} ${parts[parts.length - 1][0]}.`
        : parts[0];

    invitedList.push({
      accountId: inv.accountId,
      nomeParcial: maskedName,
      status: inv.indicacaoBonificada ? 'bonus_liberado' : 'aguardando_primeira_compra',
      criadoEmIso: inv.criadoEmIso,
    });
  }

  const totalBonusPointsEarned = snapshot.ledger
    .filter(
      (e) =>
        holder &&
        e.memberId === holder.memberId &&
        e.type === 'bonus_indicacao' &&
        e.pointsDelta > 0
    )
    .reduce((sum, e) => sum + e.pointsDelta, 0);

  return {
    ok: true as const,
    codigoIndicacao: accRow.codigoIndicacao,
    bonusIndicacaoPontos: snapshot.programRules.bonusIndicacaoPontos,
    indicacaoCompraMinimaReais: snapshot.programRules.indicacaoCompraMinimaReais,
    totalBonusPointsEarned,
    invited: invitedList,
  };
}

export async function createVisitRatingInPostgres(
  accountId: string,
  payload: { saleId?: string; cupomFiscal?: string; stars: number; comment?: string }
) {
  return runSerializedMutation(async () => {
    await ensureSeededInPostgres();
    const auth = buildClientAuth(accountId);
    const snapshot = await loadFullDatabaseFromPostgres(auth);
    const member = snapshot.members.find(
      (m) => m.accountId === accountId && !m.removido
    );
    if (!member) {
      return { ok: false as const, status: 404, error: 'Titular não encontrado.' };
    }

    if (
      payload.saleId &&
      (snapshot.visitRatings || []).some(
        (r) => r.memberId === member.memberId && r.saleId === payload.saleId
      )
    ) {
      return {
        ok: false as const,
        status: 409,
        error: 'Você já avaliou esta compra.',
      };
    }

    const res = avaliarVisita(snapshot, {
      memberId: member.memberId,
      saleId: payload.saleId,
      cupomFiscal: payload.cupomFiscal,
      stars: payload.stars,
      comment: payload.comment || '',
    });
    if (!res.ok || !res.data) {
      return {
        ok: false as const,
        status: 400,
        error: res.error || 'Não foi possível registrar sua avaliação.',
      };
    }

    const persisted = await persistAuthorizedStateToPostgres(res.data, auth);
    return {
      ok: true as const,
      rating: (persisted.visitRatings || [])[0],
      db: persisted,
    };
  });
}

export async function updateClientProfileInPostgres(
  accountId: string,
  payload: {
    nome?: string;
    telefone?: string;
    notificacoes?: Partial<NotificationPrefs>;
  }
) {
  await ensureSeededInPostgres();
  const [accRow] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);
  if (!accRow || accRow.excluida) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }

  const nextNotifs: NotificationPrefs = {
    ...accRow.notificacoes,
    ...(payload.notificacoes || {}),
  };

  const nextTelefone =
    typeof payload.telefone === 'string' && payload.telefone.trim().length >= 8
      ? payload.telefone.trim()
      : accRow.telefone;

  await db
    .update(accounts)
    .set({
      telefone: nextTelefone,
      notificacoes: nextNotifs,
    })
    .where(eq(accounts.accountId, accountId));

  if (typeof payload.nome === 'string' && payload.nome.trim().length >= 3) {
    await db
      .update(members)
      .set({ nome: payload.nome.trim() })
      .where(eq(members.accountId, accountId));
  }

  const snapshot = await loadFullDatabaseFromPostgres(buildClientAuth(accountId));
  return { ok: true as const, db: snapshot };
}

export async function updateClientAvatarInPostgres(
  accountId: string,
  avatarUrlRaw: string
) {
  await ensureSeededInPostgres();
  const trimmed = (avatarUrlRaw || '').trim();
  if (!trimmed) {
    await db
      .update(members)
      .set({ avatarUrl: null })
      .where(eq(members.accountId, accountId));
    return { ok: true as const, avatarUrl: null };
  }

  const isDataImage = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed
  );
  const isHttpsUrl = /^https:\/\/[^\s]+$/i.test(trimmed);
  if (!isDataImage && !isHttpsUrl) {
    return {
      ok: false as const,
      status: 400,
      error: 'Formato de imagem não suportado. Use JPEG, PNG ou WebP.',
    };
  }
  if (trimmed.length > 2_800_000) {
    return {
      ok: false as const,
      status: 400,
      error: 'Imagem muito grande. Envie um arquivo de até 2 MB.',
    };
  }

  let finalAvatarUrl = trimmed;
  if (isDataImage && isSupabaseStorageConfigured()) {
    const uploadRes = await uploadAvatarToSupabaseStorage(accountId, trimmed);
    if (uploadRes.uploaded && uploadRes.publicUrl) {
      finalAvatarUrl = uploadRes.publicUrl;
    }
  }

  await db
    .update(members)
    .set({ avatarUrl: finalAvatarUrl })
    .where(eq(members.accountId, accountId));

  return { ok: true as const, avatarUrl: finalAvatarUrl };
}

export async function changeClientPasswordInPostgres(
  accountId: string,
  currentPassword: string,
  newPassword: string
) {
  await ensureSeededInPostgres();
  const [acc] = await db
    .select()
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);

  if (!acc || acc.excluida) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }
  if (!verifyPassword(currentPassword, acc.passwordHash)) {
    return { ok: false as const, status: 400, error: 'Senha atual incorreta.' };
  }
  if (!newPassword || newPassword.length < 6) {
    return {
      ok: false as const,
      status: 400,
      error: 'A nova senha deve ter no mínimo 6 caracteres.',
    };
  }

  await db
    .update(accounts)
    .set({ passwordHash: hashPassword(newPassword) })
    .where(eq(accounts.accountId, accountId));

  await db
    .update(connectedDevices)
    .set({ revokedAtIso: new Date().toISOString() })
    .where(eq(connectedDevices.accountId, accountId));

  return { ok: true as const };
}

export async function updateClientBiometricsInPostgres(
  accountId: string,
  enabled: boolean
) {
  await ensureSeededInPostgres();
  await db
    .update(accounts)
    .set({ biometriaAtiva: Boolean(enabled) })
    .where(eq(accounts.accountId, accountId));
  return { ok: true as const, biometriaAtiva: Boolean(enabled) };
}

export async function listClientDevicesInPostgres(accountId: string) {
  await ensureSeededInPostgres();
  const [acc] = await db
    .select({ dispositivos: accounts.dispositivos })
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);
  if (!acc) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }
  return { ok: true as const, devices: acc.dispositivos || [] };
}

export async function revokeClientDeviceInPostgres(
  accountId: string,
  deviceId: string
) {
  await ensureSeededInPostgres();
  const [acc] = await db
    .select({ dispositivos: accounts.dispositivos })
    .from(accounts)
    .where(eq(accounts.accountId, accountId))
    .limit(1);
  if (!acc) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }
  const filtered = (acc.dispositivos || []).filter((d) => d.id !== deviceId);
  await db
    .update(accounts)
    .set({ dispositivos: filtered })
    .where(eq(accounts.accountId, accountId));
  await revokeDeviceSessionInPostgres(accountId, deviceId);
  return { ok: true as const, devices: filtered };
}

export async function exportClientLgpdDataInPostgres(accountId: string) {
  await ensureSeededInPostgres();
  const snapshot = await loadFullDatabaseFromPostgres(buildClientAuth(accountId));
  const exported = exportarMeusDados(snapshot, accountId);
  if (!exported) {
    return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
  }
  return { ok: true as const, data: exported };
}

export async function deleteClientAccountLgpdInPostgres(accountId: string) {
  return runSerializedMutation(async () => {
    await ensureSchemaReady();
    const [acc] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.accountId, accountId))
      .limit(1);
    if (!acc || acc.excluida) {
      return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
    }

    const nowIso = new Date().toISOString();
    const maskedBefore = mascararCPF(acc.cpfDigits);

    await db.transaction(async (tx) => {
      await tx
        .update(accounts)
        .set({
          excluida: true,
          excluidaEmIso: nowIso,
          cpfDigits: `ANON-${accountId}`,
          email: `anonimizado-${accountId}@excluido.local`,
          telefone: '(00) 00000-0000',
          passwordHash: hashPassword(genId('deleted-lgpd')),
          dispositivos: [],
          biometriaAtiva: false,
          firebaseUid: null,
        })
        .where(eq(accounts.accountId, accountId));

      await tx
        .update(members)
        .set({
          nome: 'Titular Anonimizado',
          avatarUrl: null,
          dataNascimento: '1900-01-01',
          removido: true,
        })
        .where(eq(members.accountId, accountId));

      await tx
        .delete(devicePushTokens)
        .where(eq(devicePushTokens.accountId, accountId));

      await tx
        .update(connectedDevices)
        .set({ revokedAtIso: nowIso })
        .where(eq(connectedDevices.accountId, accountId));

      await tx.insert(auditLogs).values({
        auditId: genId('aud-lgpd'),
        storeId: acc.storeId || DEFAULT_STORE_ID,
        timestampIso: nowIso,
        actorType: 'cliente',
        actorId: accountId,
        actorName: 'Titular',
        action: 'excluir_conta_lgpd',
        targetDescription: `Conta ${maskedBefore} anonimizada via LGPD`,
      });
    });

    return { ok: true as const };
  });
}
