import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureSeededInPostgres } from '../db/repository.ts';
import {
  accounts,
  appConfigs,
  ledgerEntries,
  members,
  notifications,
  pointLots,
  programRules,
  reservations,
} from '../db/schema.ts';
import { DEFAULT_PROGRAM_RULES, DEFAULT_STORE_ID } from '../domain/loyaltyDomain.ts';
import type { NotificationItem } from '../domain/types.ts';
import { publishNotificationToAccount } from './notificationBus.ts';
import { dispatchPushToAccounts } from './pushService.ts';

function genJobId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function addMonthsIso(fromDate: Date, months: number): string {
  const d = new Date(fromDate.getTime());
  d.setMonth(d.getMonth() + months);
  return d.toISOString();
}

function getBrtDateParts(now: Date): { year: number; month: number; ymKey: string } {
  // Format in America/Sao_Paulo so birthday/expiry jobs follow BRT calendar
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value || now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || now.getUTCMonth() + 1);
  const ymKey = `${year}-${String(month).padStart(2, '0')}`;
  return { year, month, ymKey };
}

export interface HousekeepingSummary {
  ranAtIso: string;
  expiredReservations: number;
  expiredLots: number;
  birthdayBonusesCredited: number;
  expiryWarningsSent: number;
}

let inFlightJob: Promise<HousekeepingSummary> | null = null;

/**
 * Executa rotinas periódicas do servidor diretamente no PostgreSQL:
 * 1) Expiração de reservas vencidas
 * 2) Expiração de lotes de pontos vencidos (+ lançamento 'vencimento')
 * 3) Crédito anual de bônus de aniversário (+ abatimento de dívida)
 * 4) Alertas deduplicados de pontos a vencer (via SSE e Push FCM)
 */
export async function runHousekeepingJobsInPostgres(): Promise<HousekeepingSummary> {
  if (inFlightJob) return inFlightJob;

  inFlightJob = (async () => {
    await ensureSeededInPostgres();

    const [cfg] = await db.select().from(appConfigs).limit(1);
    const [rulesRow] = await db.select().from(programRules).limit(1);
    const rules = rulesRow ?? {
      storeId: DEFAULT_STORE_ID,
      ...DEFAULT_PROGRAM_RULES,
    };

    const now = cfg?.simulatedNowIso ? new Date(cfg.simulatedNowIso) : new Date();
    const nowIso = now.toISOString();
    const nowMs = now.getTime();
    const { year: currentYear, month: currentMonth, ymKey } = getBrtDateParts(now);

    const pendingAlerts: Array<{
      notif: NotificationItem;
      allowPush: boolean;
    }> = [];

    let expiredReservations = 0;
    let expiredLots = 0;
    let birthdayBonusesCredited = 0;
    let expiryWarningsSent = 0;

    await db.transaction(async (tx) => {
      const accountRows = await tx.select().from(accounts);
      const accountById = new Map(accountRows.map((a) => [a.accountId, a]));

      const memberRows = await tx.select().from(members);
      const memberById = new Map(memberRows.map((m) => [m.memberId, m]));

      // 1. Expirar reservas ativas vencidas
      const activeReservations = await tx
        .select()
        .from(reservations)
        .where(eq(reservations.status, 'ativa'));

      for (const res of activeReservations) {
        if (new Date(res.expiresAtIso).getTime() <= nowMs) {
          await tx
            .update(reservations)
            .set({ status: 'expirada' })
            .where(eq(reservations.reservationId, res.reservationId));
          expiredReservations += 1;
        }
      }

      // 2. Expirar lotes de pontos vencidos
      const activeLots = await tx
        .select()
        .from(pointLots)
        .where(eq(pointLots.expired, false));

      for (const lot of activeLots) {
        if (lot.remainingPoints > 0 && new Date(lot.expiresAtIso).getTime() <= nowMs) {
          const lost = lot.remainingPoints;
          await tx
            .update(pointLots)
            .set({ expired: true, remainingPoints: 0 })
            .where(eq(pointLots.lotId, lot.lotId));

          await tx.insert(ledgerEntries).values({
            entryId: genJobId('led-exp'),
            memberId: lot.memberId,
            storeId: lot.storeId,
            type: 'vencimento',
            pointsDelta: -lost,
            title: 'Pontos expirados',
            description: `${lost} pts do lote expiraram após ${rules.validadeMeses} meses.`,
            createdAtIso: nowIso,
            doubleDayApplied: false,
          });

          const member = memberById.get(lot.memberId);
          const acc = member ? accountById.get(member.accountId) : undefined;
          if (member && acc && !acc.excluida) {
            const notif: NotificationItem = {
              notificationId: genJobId('notif-exp'),
              accountId: acc.accountId,
              memberId: member.memberId,
              title: 'Pontos expirados',
              message: `${lost} pts venceram e foram removidos do saldo disponível.`,
              category: 'validade',
              createdAtIso: nowIso,
              read: false,
              dedupeKey: `lot-expired:${lot.lotId}`,
            };
            await tx.insert(notifications).values({
              notificationId: notif.notificationId,
              accountId: notif.accountId,
              memberId: notif.memberId ?? null,
              title: notif.title,
              message: notif.message,
              category: notif.category,
              createdAtIso: notif.createdAtIso,
              read: false,
              dedupeKey: notif.dedupeKey ?? null,
            });
            pendingAlerts.push({
              notif,
              allowPush: Boolean(acc.notificacoes?.lembreteValidade),
            });
          }

          lot.expired = true;
          lot.remainingPoints = 0;
          expiredLots += 1;
        }
      }

      // Existing dedupeKeys to prevent duplicate notifications across runs
      const existingNotifs = await tx
        .select({
          accountId: notifications.accountId,
          dedupeKey: notifications.dedupeKey,
        })
        .from(notifications);
      const seenDedupeKeys = new Set(
        existingNotifs
          .filter((n) => Boolean(n.dedupeKey))
          .map((n) => `${n.accountId}|${n.dedupeKey}`)
      );

      // 3. Crédito automático de bônus de aniversário no mês natalício
      for (const member of memberRows) {
        if (member.removido) continue;
        const acc = accountById.get(member.accountId);
        if (!acc || acc.excluida) continue;

        const dobMonth = Number((member.dataNascimento || '').slice(5, 7));
        const creditedYears = member.bonusAniversarioCreditadoAnos || [];
        if (
          dobMonth === currentMonth &&
          !creditedYears.includes(currentYear) &&
          rules.bonusAniversarioPontos > 0
        ) {
          const bonusPts = rules.bonusAniversarioPontos;
          let currentDebt = member.debtPoints || 0;
          let netCredit = bonusPts;
          if (currentDebt > 0) {
            const abated = Math.min(currentDebt, netCredit);
            currentDebt -= abated;
            netCredit -= abated;
          }

          const nextYears = [...creditedYears, currentYear];
          await tx
            .update(members)
            .set({
              bonusAniversarioCreditadoAnos: nextYears,
              debtPoints: currentDebt,
            })
            .where(eq(members.memberId, member.memberId));

          if (netCredit > 0) {
            await tx.insert(pointLots).values({
              lotId: genJobId('lot-bday'),
              memberId: member.memberId,
              storeId: member.storeId,
              sourceType: 'aniversario',
              originalPoints: netCredit,
              remainingPoints: netCredit,
              createdAtIso: nowIso,
              expiresAtIso: addMonthsIso(now, rules.validadeMeses),
              expired: false,
            });
          }

          await tx.insert(ledgerEntries).values({
            entryId: genJobId('led-bday'),
            memberId: member.memberId,
            storeId: member.storeId,
            type: 'bonus_aniversario',
            pointsDelta: bonusPts,
            title: `Feliz Aniversário! +${bonusPts} pts`,
            description: `Presente mensal do Clube Senhor Pão (${currentMonth}/${currentYear}).`,
            createdAtIso: nowIso,
            doubleDayApplied: false,
          });

          const dedupeKey = `birthday-bonus:${member.memberId}:${currentYear}`;
          if (!seenDedupeKeys.has(`${acc.accountId}|${dedupeKey}`)) {
            const notif: NotificationItem = {
              notificationId: genJobId('notif-bday'),
              accountId: acc.accountId,
              memberId: member.memberId,
              title: 'Parabéns! Você ganhou bônus de aniversário!',
              message: `+${bonusPts} Pontos Pão creditados + ${rules.brindeAniversarioNome} disponível no balcão.`,
              category: 'bonus',
              createdAtIso: nowIso,
              read: false,
              dedupeKey,
            };
            await tx.insert(notifications).values({
              notificationId: notif.notificationId,
              accountId: notif.accountId,
              memberId: notif.memberId ?? null,
              title: notif.title,
              message: notif.message,
              category: notif.category,
              createdAtIso: notif.createdAtIso,
              read: false,
              dedupeKey,
            });
            seenDedupeKeys.add(`${acc.accountId}|${dedupeKey}`);
            pendingAlerts.push({
              notif,
              allowPush: Boolean(acc.notificacoes?.campanhas),
            });
          }

          birthdayBonusesCredited += 1;
        }
      }

      // 4. Alertas de pontos próximos do vencimento (deduplicados por mês)
      const warnHorizonMs = nowMs + rules.avisoVencimentoDias * 86_400_000;
      const expiringByMember = new Map<string, number>();

      for (const lot of activeLots) {
        if (lot.expired || lot.remainingPoints <= 0) continue;
        const expMs = new Date(lot.expiresAtIso).getTime();
        if (expMs > nowMs && expMs <= warnHorizonMs) {
          expiringByMember.set(
            lot.memberId,
            (expiringByMember.get(lot.memberId) || 0) + lot.remainingPoints
          );
        }
      }

      for (const [memberId, ptsExpiring] of expiringByMember.entries()) {
        const member = memberById.get(memberId);
        const acc = member ? accountById.get(member.accountId) : undefined;
        if (!member || member.removido || !acc || acc.excluida) continue;
        if (!acc.notificacoes?.lembreteValidade) continue;

        const dedupeKey = `expiry-warn:${memberId}:${ymKey}`;
        if (seenDedupeKeys.has(`${acc.accountId}|${dedupeKey}`)) continue;

        const notif: NotificationItem = {
          notificationId: genJobId('notif-warn'),
          accountId: acc.accountId,
          memberId: member.memberId,
          title: 'Pontos próximos do vencimento',
          message: `Você tem ${ptsExpiring} pts que vencem nos próximos ${rules.avisoVencimentoDias} dias. Aproveite no caixa!`,
          category: 'validade',
          createdAtIso: nowIso,
          read: false,
          dedupeKey,
        };
        await tx.insert(notifications).values({
          notificationId: notif.notificationId,
          accountId: notif.accountId,
          memberId: notif.memberId ?? null,
          title: notif.title,
          message: notif.message,
          category: notif.category,
          createdAtIso: notif.createdAtIso,
          read: false,
          dedupeKey,
        });
        seenDedupeKeys.add(`${acc.accountId}|${dedupeKey}`);
        pendingAlerts.push({ notif, allowPush: true });
        expiryWarningsSent += 1;
      }
    });

    // Publicar eventos SSE em tempo real e disparar FCM quando habilitado
    for (const item of pendingAlerts) {
      publishNotificationToAccount(item.notif.accountId, item.notif);
      if (item.allowPush) {
        void dispatchPushToAccounts({
          accountIds: [item.notif.accountId],
          title: item.notif.title,
          body: item.notif.message,
          category: item.notif.category,
          data: { notificationId: item.notif.notificationId },
        });
      }
    }

    return {
      ranAtIso: nowIso,
      expiredReservations,
      expiredLots,
      birthdayBonusesCredited,
      expiryWarningsSent,
    };
  })().finally(() => {
    inFlightJob = null;
  });

  return inFlightJob;
}

export function startHousekeepingSchedule(intervalMs = 60_000): () => void {
  const initialTimer = setTimeout(() => {
    void runHousekeepingJobsInPostgres().catch((err) => {
      console.error('Initial housekeeping job error:', err);
    });
  }, 5_000);
  initialTimer.unref();

  const periodicTimer = setInterval(() => {
    void runHousekeepingJobsInPostgres().catch((err) => {
      console.error('Periodic housekeeping job error:', err);
    });
  }, intervalMs);
  periodicTimer.unref();

  return () => {
    clearTimeout(initialTimer);
    clearInterval(periodicTimer);
  };
}
