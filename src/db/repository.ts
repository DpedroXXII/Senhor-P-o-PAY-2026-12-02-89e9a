import { and, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { ensureSchemaReady } from './ensureSchema.ts';
import {
  accounts,
  appConfigs,
  auditLogs,
  campaigns,
  devicePushTokens,
  ledgerEntries,
  members,
  notifications,
  pointLots,
  posApiKeys,
  programRules,
  reservations,
  sales,
  staffUsers,
  stores,
  visitRatings,
} from './schema.ts';
import { getOrCreateUser, linkUserToAccount } from './users.ts';
import { dispatchPushToAccounts } from '../services/pushService.ts';
import { publishNotificationToAccount } from '../services/notificationBus.ts';
import {
  issueAndSendOtp,
  maskEmailAddress,
  verifyAndConsumeOtp,
} from './authRepo.ts';
import {
  hashPassword,
  signPending2faToken,
  signSessionToken,
  verifyPassword,
} from '../lib/password.ts';
import { validateStrongStaffPassword } from '../utils/staffPasswordPolicy.ts';
import { generateUniqueCardCode } from '../utils/code128.ts';
import { createSeedDatabase } from '../domain/seedDatabase.ts';
import {
  DEFAULT_PROGRAM_RULES,
  DEFAULT_STORE_ID,
  ehMaiorDeIdade,
  normalizeDigits,
  validarCPF,
} from '../domain/loyaltyDomain.ts';
import type {
  AppDatabase,
  AuditLogEntry,
  CampaignItem,
  LedgerEntry,
  Member,
  NotificationItem,
  PointLot,
  PosApiKey,
  Reservation,
  SaleRecord,
  StaffRole,
  StaffUser,
  VisitRating,
} from '../domain/types.ts';
import type { ResolvedAuthContext } from '../middleware/auth.ts';

let seedCheckPromise: Promise<void> | null = null;
let mutationQueue: Promise<unknown> = Promise.resolve();

/**
 * Serializes financial/points database mutations so concurrent HTTP requests
 * (reservations, purchases, redemptions, reversals) cannot read stale balances.
 */
export function runSerializedMutation<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutationQueue.then(fn, fn);
  mutationQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function generateNumericCode(digits: number): string {
  let out = '';
  for (let i = 0; i < digits; i += 1) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

/**
 * Lazily seeds PostgreSQL on first request if the `stores` table is empty.
 * Never invoked at module load time (respects serverless cold-start best practices).
 */
export async function ensureSeededInPostgres(): Promise<void> {
  if (!seedCheckPromise) {
    seedCheckPromise = (async () => {
      try {
        await ensureSchemaReady();
        const existingStores = await db.select().from(stores).limit(1);
        if (existingStores.length > 0) {
          return;
        }
        await seedDatabaseIntoPostgres(createSeedDatabase());
      } catch (error) {
        seedCheckPromise = null;
        console.error('Database seed check failed:', error);
        throw new Error('Failed to initialize database state.', { cause: error });
      }
    })();
  }
  await seedCheckPromise;
}

async function seedDatabaseIntoPostgres(seed: AppDatabase): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(stores)
      .values({
        storeId: seed.store.storeId,
        nome: seed.store.nome,
        subtitulo: seed.store.subtitulo,
        endereco: seed.store.endereco,
        telefone: seed.store.telefone,
        horario: seed.store.horario,
        cnpj: seed.store.cnpj,
      })
      .onConflictDoNothing();

    await tx
      .insert(programRules)
      .values({
        storeId: seed.store.storeId,
        ...seed.programRules,
      })
      .onConflictDoNothing();

    await tx
      .insert(appConfigs)
      .values({
        storeId: seed.store.storeId,
        maintenanceMode: seed.appConfig.maintenanceMode,
        forceUpdate: seed.appConfig.forceUpdate,
        onboardingDone: seed.appConfig.onboardingDone,
        simulatedNowIso: seed.appConfig.simulatedNowIso,
      })
      .onConflictDoNothing();

    for (const acc of seed.accounts) {
      await tx
        .insert(accounts)
        .values({
          accountId: acc.accountId,
          storeId: acc.storeId,
          cpfDigits: acc.cpfDigits,
          email: acc.email.toLowerCase(),
          emailVerificado: acc.emailVerificado,
          codigoVerificacaoEmail: acc.codigoVerificacaoEmail ?? null,
          telefone: acc.telefone,
          passwordHash: hashPassword(acc.senha || '123456'),
          codigoIndicacao: acc.codigoIndicacao,
          indicadoPorAccountId: acc.indicadoPorAccountId,
          indicacaoBonificada: acc.indicacaoBonificada,
          termosAceitosVersao: acc.termosAceitosVersao,
          termosAceitosEmIso: acc.termosAceitosEmIso,
          notificacoes: acc.notificacoes,
          biometriaAtiva: acc.biometriaAtiva,
          dispositivos: acc.dispositivos,
          tentativasLoginFalhas: acc.tentativasLoginFalhas,
          bloqueadoAteIso: acc.bloqueadoAteIso,
          criadoEmIso: acc.criadoEmIso,
          excluida: acc.excluida,
          excluidaEmIso: acc.excluidaEmIso ?? null,
        })
        .onConflictDoNothing();
    }

    for (const mem of seed.members) {
      await tx
        .insert(members)
        .values({
          memberId: mem.memberId,
          accountId: mem.accountId,
          storeId: mem.storeId,
          isTitular: mem.isTitular,
          nome: mem.nome,
          avatarUrl: mem.avatarUrl ?? null,
          dataNascimento: mem.dataNascimento,
          codigoCartao: mem.codigoCartao,
          brindeAniversarioUsadoAnos: mem.brindeAniversarioUsadoAnos,
          bonusAniversarioCreditadoAnos: mem.bonusAniversarioCreditadoAnos,
          debtPoints: seed.memberDebts[mem.memberId] || 0,
          criadoEmIso: mem.criadoEmIso,
          removido: Boolean(mem.removido),
        })
        .onConflictDoNothing();
    }

    for (const lot of seed.lots) {
      await tx
        .insert(pointLots)
        .values({
          lotId: lot.lotId,
          memberId: lot.memberId,
          storeId: lot.storeId,
          sourceType: lot.sourceType,
          sourceSaleId: lot.sourceSaleId ?? null,
          originalPoints: lot.originalPoints,
          remainingPoints: lot.remainingPoints,
          createdAtIso: lot.createdAtIso,
          expiresAtIso: lot.expiresAtIso,
          expired: lot.expired,
        })
        .onConflictDoNothing();
    }

    for (const entry of seed.ledger) {
      await tx
        .insert(ledgerEntries)
        .values({
          entryId: entry.entryId,
          memberId: entry.memberId,
          storeId: entry.storeId,
          type: entry.type,
          pointsDelta: entry.pointsDelta,
          title: entry.title,
          description: entry.description,
          createdAtIso: entry.createdAtIso,
          saleId: entry.saleId ?? null,
          cupomFiscal: entry.cupomFiscal ?? null,
          reservationId: entry.reservationId ?? null,
          purchaseTotalReais: entry.purchaseTotalReais ?? null,
          cashPaidReais: entry.cashPaidReais ?? null,
          pointsPaidReais: entry.pointsPaidReais ?? null,
          doubleDayApplied: Boolean(entry.doubleDayApplied),
          attendantId: entry.attendantId ?? null,
          attendantName: entry.attendantName ?? null,
          reason: entry.reason ?? null,
        })
        .onConflictDoNothing();
    }

    for (const res of seed.reservations) {
      await tx
        .insert(reservations)
        .values({
          reservationId: res.reservationId,
          code: res.code,
          memberId: res.memberId,
          accountId: res.accountId,
          storeId: res.storeId,
          pointsReserved: res.pointsReserved,
          discountReais: res.discountReais,
          status: res.status,
          createdAtIso: res.createdAtIso,
          expiresAtIso: res.expiresAtIso,
          confirmedAtIso: res.confirmedAtIso ?? null,
          cancelledAtIso: res.cancelledAtIso ?? null,
          saleId: res.saleId ?? null,
          purchaseTotalReais: res.purchaseTotalReais ?? null,
          confirmedByStaffId: res.confirmedByStaffId ?? null,
          confirmedByStaffName: res.confirmedByStaffName ?? null,
        })
        .onConflictDoNothing();
    }

    for (const sale of seed.sales) {
      await tx
        .insert(sales)
        .values({
          saleId: sale.saleId,
          storeId: sale.storeId,
          cupomFiscal: sale.cupomFiscal,
          memberId: sale.memberId,
          totalReais: sale.totalReais,
          cashPaidReais: sale.cashPaidReais,
          pointsPaidReais: sale.pointsPaidReais,
          pointsUsed: sale.pointsUsed,
          pointsEarned: sale.pointsEarned,
          doubleDayApplied: sale.doubleDayApplied,
          reservationId: sale.reservationId ?? null,
          createdAtIso: sale.createdAtIso,
          attendantId: sale.attendantId ?? null,
          attendantName: sale.attendantName ?? null,
          reversed: sale.reversed,
          reversedAtIso: sale.reversedAtIso ?? null,
          reversalReason: sale.reversalReason ?? null,
        })
        .onConflictDoNothing();
    }

    const initialStaffSecret =
      process.env.STAFF_INITIAL_PASSWORD &&
      process.env.STAFF_INITIAL_PASSWORD.trim().length >= 8
        ? process.env.STAFF_INITIAL_PASSWORD.trim()
        : generateId('staff-init');

    const defaultAdminEmail =
      process.env.ADMIN_EMAILS?.split(',')[0]?.trim().toLowerCase() ||
      'pedro.gabrielbsb@gmail.com';

    for (const st of seed.staff) {
      await tx
        .insert(staffUsers)
        .values({
          staffId: st.staffId,
          storeId: st.storeId,
          nome: st.nome,
          login: st.login.toLowerCase(),
          email:
            st.role === 'admin' || st.role === 'gerente'
              ? defaultAdminEmail
              : `${st.login.toLowerCase()}@senhorpao.com.br`,
          passwordHash: hashPassword(initialStaffSecret),
          role: st.role,
          ativo: st.ativo,
          twoFactorEnabled: false,
          twoFactorSecret: null,
          twoFactorRecoveryHashes: [],
          criadoEmIso: st.criadoEmIso,
        })
        .onConflictDoNothing();
    }

    for (const log of seed.auditLogs) {
      await tx
        .insert(auditLogs)
        .values({
          auditId: log.auditId,
          storeId: log.storeId,
          timestampIso: log.timestampIso,
          actorType: log.actorType,
          actorId: log.actorId,
          actorName: log.actorName,
          action: log.action,
          targetDescription: log.targetDescription,
          reason: log.reason ?? null,
          metadata: log.metadata ?? null,
        })
        .onConflictDoNothing();
    }

    for (const notif of seed.notifications) {
      await tx
        .insert(notifications)
        .values({
          notificationId: notif.notificationId,
          accountId: notif.accountId,
          memberId: notif.memberId ?? null,
          title: notif.title,
          message: notif.message,
          category: notif.category,
          createdAtIso: notif.createdAtIso,
          read: notif.read,
          dedupeKey: notif.dedupeKey ?? null,
        })
        .onConflictDoNothing();
    }

    for (const camp of seed.campaigns || []) {
      await tx
        .insert(campaigns)
        .values({
          campaignId: camp.campaignId,
          storeId: camp.storeId,
          titulo: camp.titulo,
          descricao: camp.descricao,
          multiplicadorOuBonus: camp.multiplicadorOuBonus,
          ativa: camp.ativa,
          inicioIso: camp.inicioIso,
          fimIso: camp.fimIso,
          criadoEmIso: camp.criadoEmIso,
        })
        .onConflictDoNothing();
    }

    for (const key of seed.posKeys || []) {
      await tx
        .insert(posApiKeys)
        .values({
          keyId: key.keyId,
          storeId: key.storeId,
          nomeCaixa: key.nomeCaixa,
          prefixo: key.prefixo,
          keyHash: key.hashSimulado,
          ativa: key.ativa,
          criadoEmIso: key.criadoEmIso,
          ultimoUsoIso: key.ultimoUsoIso ?? null,
          revogadaEmIso: key.revogadaEmIso ?? null,
        })
        .onConflictDoNothing();
    }

    for (const rat of seed.visitRatings || []) {
      await tx
        .insert(visitRatings)
        .values({
          ratingId: rat.ratingId,
          storeId: rat.storeId,
          memberId: rat.memberId,
          saleId: rat.saleId ?? null,
          cupomFiscal: rat.cupomFiscal ?? null,
          stars: rat.stars,
          comment: rat.comment,
          createdAtIso: rat.createdAtIso,
        })
        .onConflictDoNothing();
    }
  });
}

export async function loadPublicBootstrapFromPostgres() {
  await ensureSeededInPostgres();
  try {
    const [storeRow] = await db
      .select()
      .from(stores)
      .where(eq(stores.storeId, DEFAULT_STORE_ID))
      .limit(1);
    const [rulesRow] = await db
      .select()
      .from(programRules)
      .where(eq(programRules.storeId, DEFAULT_STORE_ID))
      .limit(1);
    const [configRow] = await db
      .select()
      .from(appConfigs)
      .where(eq(appConfigs.storeId, DEFAULT_STORE_ID))
      .limit(1);

    const fallback = createSeedDatabase();
    return {
      store: storeRow
        ? {
            storeId: storeRow.storeId,
            nome: storeRow.nome,
            subtitulo: storeRow.subtitulo,
            endereco: storeRow.endereco,
            telefone: storeRow.telefone,
            horario: storeRow.horario,
            cnpj: storeRow.cnpj,
          }
        : fallback.store,
      programRules: rulesRow
        ? {
            reaisPorPonto: rulesRow.reaisPorPonto,
            valorPontoReais: rulesRow.valorPontoReais,
            validadeMeses: rulesRow.validadeMeses,
            avisoVencimentoDias: rulesRow.avisoVencimentoDias,
            diaPontosDobro: rulesRow.diaPontosDobro,
            multiplicadorDobro: rulesRow.multiplicadorDobro,
            resgateMinimoPontos: rulesRow.resgateMinimoPontos,
            resgateTetoPercentual: rulesRow.resgateTetoPercentual,
            reservaMinutos: rulesRow.reservaMinutos,
            limiteResgatesDia: rulesRow.limiteResgatesDia,
            bonusAniversarioPontos: rulesRow.bonusAniversarioPontos,
            bonusIndicacaoPontos: rulesRow.bonusIndicacaoPontos,
            indicacaoCompraMinimaReais: rulesRow.indicacaoCompraMinimaReais,
            brindeAniversarioNome: rulesRow.brindeAniversarioNome,
            versaoTermosAtual: rulesRow.versaoTermosAtual,
            qrDinamicoSegundos: rulesRow.qrDinamicoSegundos,
            maxTentativasLogin: rulesRow.maxTentativasLogin,
            bloqueioLoginMinutos: rulesRow.bloqueioLoginMinutos,
          }
        : DEFAULT_PROGRAM_RULES,
      appConfig: {
        offline: false,
        simulatedError: false,
        loadingSkeleton: false,
        maintenanceMode: configRow?.maintenanceMode ?? false,
        forceUpdate: configRow?.forceUpdate ?? false,
        simulatedNowIso: configRow?.simulatedNowIso ?? null,
        onboardingDone: configRow?.onboardingDone ?? true,
      },
    };
  } catch (error) {
    console.error('Database query failed in loadPublicBootstrapFromPostgres:', error);
    throw new Error('Failed to load store configuration.', { cause: error });
  }
}

export async function loadFullDatabaseFromPostgres(
  auth?: ResolvedAuthContext
): Promise<AppDatabase> {
  await ensureSeededInPostgres();
  try {
    const isPrivileged =
      auth?.role === 'admin' ||
      auth?.role === 'gerente' ||
      auth?.role === 'atendente';

    const [
      storeRows,
      rulesRows,
      configRows,
      accountRows,
      memberRows,
      lotRows,
      ledgerRows,
      reservationRows,
      saleRows,
      staffRows,
      auditRows,
      notificationRows,
      campaignRows,
      posKeyRows,
      ratingRows,
    ] = await Promise.all([
      db.select().from(stores),
      db.select().from(programRules),
      db.select().from(appConfigs),
      db.select().from(accounts),
      db.select().from(members),
      db.select().from(pointLots),
      db.select().from(ledgerEntries),
      db.select().from(reservations),
      db.select().from(sales),
      db.select().from(staffUsers),
      db.select().from(auditLogs),
      db.select().from(notifications),
      db.select().from(campaigns),
      db.select().from(posApiKeys),
      db.select().from(visitRatings),
    ]);

    const fallback = createSeedDatabase();
    const storeRow = storeRows[0];
    const rulesRow = rulesRows[0];
    const configRow = configRows[0];

    // Scope private customer data when caller is a regular cliente
    const visibleAccounts =
      !isPrivileged && auth?.accountId
        ? accountRows.filter((a) => a.accountId === auth.accountId)
        : accountRows;

    const visibleAccountIds = new Set(visibleAccounts.map((a) => a.accountId));
    const visibleMembers =
      !isPrivileged && auth?.accountId
        ? memberRows.filter((m) => visibleAccountIds.has(m.accountId))
        : memberRows;

    const visibleMemberIds = new Set(visibleMembers.map((m) => m.memberId));

    const memberDebts: Record<string, number> = {};
    for (const m of visibleMembers) {
      if (m.debtPoints > 0) {
        memberDebts[m.memberId] = m.debtPoints;
      }
    }

    return {
      version: 3,
      store: storeRow
        ? {
            storeId: storeRow.storeId,
            nome: storeRow.nome,
            subtitulo: storeRow.subtitulo,
            endereco: storeRow.endereco,
            telefone: storeRow.telefone,
            horario: storeRow.horario,
            cnpj: storeRow.cnpj,
          }
        : fallback.store,
      programRules: rulesRow
        ? {
            reaisPorPonto: rulesRow.reaisPorPonto,
            valorPontoReais: rulesRow.valorPontoReais,
            validadeMeses: rulesRow.validadeMeses,
            avisoVencimentoDias: rulesRow.avisoVencimentoDias,
            diaPontosDobro: rulesRow.diaPontosDobro,
            multiplicadorDobro: rulesRow.multiplicadorDobro,
            resgateMinimoPontos: rulesRow.resgateMinimoPontos,
            resgateTetoPercentual: rulesRow.resgateTetoPercentual,
            reservaMinutos: rulesRow.reservaMinutos,
            limiteResgatesDia: rulesRow.limiteResgatesDia,
            bonusAniversarioPontos: rulesRow.bonusAniversarioPontos,
            bonusIndicacaoPontos: rulesRow.bonusIndicacaoPontos,
            indicacaoCompraMinimaReais: rulesRow.indicacaoCompraMinimaReais,
            brindeAniversarioNome: rulesRow.brindeAniversarioNome,
            versaoTermosAtual: rulesRow.versaoTermosAtual,
            qrDinamicoSegundos: rulesRow.qrDinamicoSegundos,
            maxTentativasLogin: rulesRow.maxTentativasLogin,
            bloqueioLoginMinutos: rulesRow.bloqueioLoginMinutos,
          }
        : DEFAULT_PROGRAM_RULES,
      accounts: visibleAccounts.map((a) => ({
        accountId: a.accountId,
        storeId: a.storeId,
        cpfDigits: a.cpfDigits,
        email: a.email,
        emailVerificado: a.emailVerificado,
        profileCompleted: a.profileCompleted ?? true,
        codigoVerificacaoEmail: undefined,
        telefone: a.telefone,
        senha: '', // Never expose hashes or plaintext passwords to the client
        codigoIndicacao: a.codigoIndicacao,
        indicadoPorAccountId: a.indicadoPorAccountId,
        indicacaoBonificada: a.indicacaoBonificada,
        termosAceitosVersao: a.termosAceitosVersao,
        termosAceitosEmIso: a.termosAceitosEmIso,
        notificacoes: a.notificacoes,
        biometriaAtiva: a.biometriaAtiva,
        dispositivos: a.dispositivos,
        tentativasLoginFalhas: a.tentativasLoginFalhas,
        bloqueadoAteIso: a.bloqueadoAteIso,
        criadoEmIso: a.criadoEmIso,
        excluida: a.excluida,
        excluidaEmIso: a.excluidaEmIso ?? undefined,
      })),
      members: visibleMembers.map((m): Member => ({
        memberId: m.memberId,
        accountId: m.accountId,
        storeId: m.storeId,
        isTitular: m.isTitular,
        nome: m.nome,
        avatarUrl: m.avatarUrl ?? undefined,
        dataNascimento: m.dataNascimento,
        codigoCartao: m.codigoCartao,
        brindeAniversarioUsadoAnos: m.brindeAniversarioUsadoAnos || [],
        bonusAniversarioCreditadoAnos: m.bonusAniversarioCreditadoAnos || [],
        criadoEmIso: m.criadoEmIso,
        removido: m.removido,
      })),
      lots: lotRows
        .filter((l) => isPrivileged || visibleMemberIds.has(l.memberId))
        .map((l): PointLot => ({
          lotId: l.lotId,
          memberId: l.memberId,
          storeId: l.storeId,
          sourceType: l.sourceType as PointLot['sourceType'],
          sourceSaleId: l.sourceSaleId ?? undefined,
          originalPoints: l.originalPoints,
          remainingPoints: l.remainingPoints,
          createdAtIso: l.createdAtIso,
          expiresAtIso: l.expiresAtIso,
          expired: l.expired,
        })),
      ledger: ledgerRows
        .filter((e) => isPrivileged || visibleMemberIds.has(e.memberId))
        .map((e): LedgerEntry => ({
          entryId: e.entryId,
          memberId: e.memberId,
          storeId: e.storeId,
          type: e.type as LedgerEntry['type'],
          pointsDelta: e.pointsDelta,
          title: e.title,
          description: e.description,
          createdAtIso: e.createdAtIso,
          saleId: e.saleId ?? undefined,
          cupomFiscal: e.cupomFiscal ?? undefined,
          reservationId: e.reservationId ?? undefined,
          purchaseTotalReais: e.purchaseTotalReais ?? undefined,
          cashPaidReais: e.cashPaidReais ?? undefined,
          pointsPaidReais: e.pointsPaidReais ?? undefined,
          doubleDayApplied: Boolean(e.doubleDayApplied),
          attendantId: e.attendantId ?? undefined,
          attendantName: e.attendantName ?? undefined,
          reason: e.reason ?? undefined,
        }))
        .sort(
          (a, b) =>
            new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
        ),
      reservations: reservationRows
        .filter((r) => isPrivileged || visibleAccountIds.has(r.accountId))
        .map((r): Reservation => ({
          reservationId: r.reservationId,
          code: r.code,
          memberId: r.memberId,
          accountId: r.accountId,
          storeId: r.storeId,
          pointsReserved: r.pointsReserved,
          discountReais: r.discountReais,
          status: r.status as Reservation['status'],
          createdAtIso: r.createdAtIso,
          expiresAtIso: r.expiresAtIso,
          confirmedAtIso: r.confirmedAtIso ?? undefined,
          cancelledAtIso: r.cancelledAtIso ?? undefined,
          saleId: r.saleId ?? undefined,
          purchaseTotalReais: r.purchaseTotalReais ?? undefined,
          confirmedByStaffId: r.confirmedByStaffId ?? undefined,
          confirmedByStaffName: r.confirmedByStaffName ?? undefined,
        })),
      sales: saleRows
        .filter((s) => isPrivileged || visibleMemberIds.has(s.memberId))
        .map((s): SaleRecord => ({
          saleId: s.saleId,
          storeId: s.storeId,
          cupomFiscal: s.cupomFiscal,
          memberId: s.memberId,
          totalReais: s.totalReais,
          cashPaidReais: s.cashPaidReais,
          pointsPaidReais: s.pointsPaidReais,
          pointsUsed: s.pointsUsed,
          pointsEarned: s.pointsEarned,
          doubleDayApplied: s.doubleDayApplied,
          reservationId: s.reservationId ?? undefined,
          createdAtIso: s.createdAtIso,
          attendantId: s.attendantId ?? undefined,
          attendantName: s.attendantName ?? undefined,
          reversed: s.reversed,
          reversedAtIso: s.reversedAtIso ?? undefined,
          reversalReason: s.reversalReason ?? undefined,
        })),
      staff: isPrivileged
        ? staffRows.map((st): StaffUser => ({
            staffId: st.staffId,
            storeId: st.storeId,
            nome: st.nome,
            login: st.login,
            senha: '', // Never expose password hashes
            role: st.role as StaffRole,
            ativo: st.ativo,
            criadoEmIso: st.criadoEmIso,
          }))
        : [],
      auditLogs: isPrivileged
        ? auditRows
            .map((a): AuditLogEntry => ({
              auditId: a.auditId,
              storeId: a.storeId,
              timestampIso: a.timestampIso,
              actorType: a.actorType as AuditLogEntry['actorType'],
              actorId: a.actorId,
              actorName: a.actorName,
              action: a.action,
              targetDescription: a.targetDescription,
              reason: a.reason ?? undefined,
              metadata: a.metadata ?? undefined,
            }))
            .sort(
              (a, b) =>
                new Date(b.timestampIso).getTime() -
                new Date(a.timestampIso).getTime()
            )
        : [],
      notifications: notificationRows
        .filter((n) => isPrivileged || visibleAccountIds.has(n.accountId))
        .map((n): NotificationItem => ({
          notificationId: n.notificationId,
          accountId: n.accountId,
          memberId: n.memberId ?? undefined,
          title: n.title,
          message: n.message,
          category: n.category as NotificationItem['category'],
          createdAtIso: n.createdAtIso,
          read: n.read,
          dedupeKey: n.dedupeKey ?? undefined,
        }))
        .sort(
          (a, b) =>
            new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
        ),
      appConfig: {
        offline: false,
        simulatedError: false,
        loadingSkeleton: false,
        maintenanceMode: configRow?.maintenanceMode ?? false,
        forceUpdate: configRow?.forceUpdate ?? false,
        simulatedNowIso: configRow?.simulatedNowIso ?? null,
        onboardingDone: configRow?.onboardingDone ?? true,
      },
      memberDebts,
      campaigns: campaignRows.map((c): CampaignItem => ({
        campaignId: c.campaignId,
        storeId: c.storeId,
        titulo: c.titulo,
        descricao: c.descricao,
        multiplicadorOuBonus: c.multiplicadorOuBonus,
        ativa: c.ativa,
        inicioIso: c.inicioIso,
        fimIso: c.fimIso,
        criadoEmIso: c.criadoEmIso,
      })),
      posKeys: isPrivileged
        ? posKeyRows.map((k): PosApiKey => ({
            keyId: k.keyId,
            storeId: k.storeId,
            nomeCaixa: k.nomeCaixa,
            prefixo: k.prefixo,
            hashSimulado: k.keyHash,
            ativa: k.ativa,
            criadoEmIso: k.criadoEmIso,
            ultimoUsoIso: k.ultimoUsoIso ?? undefined,
            revogadaEmIso: k.revogadaEmIso ?? undefined,
          }))
        : [],
      visitRatings: ratingRows
        .filter((r) => isPrivileged || visibleMemberIds.has(r.memberId))
        .map((r): VisitRating => ({
          ratingId: r.ratingId,
          storeId: r.storeId,
          memberId: r.memberId,
          saleId: r.saleId ?? undefined,
          cupomFiscal: r.cupomFiscal ?? undefined,
          stars: r.stars,
          comment: r.comment,
          createdAtIso: r.createdAtIso,
        })),
    };
  } catch (error) {
    console.error('Database query failed in loadFullDatabaseFromPostgres:', error);
    throw new Error('Failed to load loyalty database.', { cause: error });
  }
}

export async function authenticateClientInPostgres(
  identifierRaw: string,
  passwordRaw: string
) {
  await ensureSeededInPostgres();
  try {
    const raw = identifierRaw.trim();
    const digits = normalizeDigits(raw);
    const byEmail = raw.includes('@');

    const [rulesRow] = await db
      .select()
      .from(programRules)
      .where(eq(programRules.storeId, DEFAULT_STORE_ID))
      .limit(1);

    const maxAttempts = rulesRow?.maxTentativasLogin ?? 5;
    const lockMinutes = rulesRow?.bloqueioLoginMinutos ?? 15;

    const matchingAccounts = byEmail
      ? await db
          .select()
          .from(accounts)
          .where(eq(accounts.email, raw.toLowerCase()))
          .limit(1)
      : digits.length === 11
      ? await db
          .select()
          .from(accounts)
          .where(eq(accounts.cpfDigits, digits))
          .limit(1)
      : [];

    const account = matchingAccounts[0];
    if (!account || account.excluida) {
      return {
        ok: false as const,
        status: 401,
        error: 'E-mail/CPF ou senha inválidos.',
      };
    }

    const now = new Date();
    if (
      account.bloqueadoAteIso &&
      new Date(account.bloqueadoAteIso).getTime() > now.getTime()
    ) {
      const remainingMin = Math.ceil(
        (new Date(account.bloqueadoAteIso).getTime() - now.getTime()) / 60_000
      );
      return {
        ok: false as const,
        status: 423,
        lockedUntilIso: account.bloqueadoAteIso,
        error: `Conta temporariamente bloqueada após tentativas falhas. Tente novamente em ${remainingMin} min.`,
      };
    }

    if (!verifyPassword(passwordRaw, account.passwordHash)) {
      const nextAttempts = account.tentativasLoginFalhas + 1;
      const shouldLock = nextAttempts >= maxAttempts;
      const lockedUntil = shouldLock
        ? new Date(now.getTime() + lockMinutes * 60_000).toISOString()
        : null;

      await db
        .update(accounts)
        .set({
          tentativasLoginFalhas: nextAttempts,
          bloqueadoAteIso: lockedUntil,
        })
        .where(eq(accounts.accountId, account.accountId));

      return {
        ok: false as const,
        status: shouldLock ? 423 : 401,
        lockedUntilIso: lockedUntil,
        error: shouldLock
          ? `Muitas tentativas incorretas. Conta bloqueada por ${lockMinutes} minutos.`
          : `E-mail/CPF ou senha inválidos. (${nextAttempts}/${maxAttempts})`,
      };
    }

    await db
      .update(accounts)
      .set({
        tentativasLoginFalhas: 0,
        bloqueadoAteIso: null,
      })
      .where(eq(accounts.accountId, account.accountId));

    const memberList = await db
      .select()
      .from(members)
      .where(eq(members.accountId, account.accountId));

    const holder =
      memberList.find((m) => m.isTitular && !m.removido) || memberList[0];

    if (!holder) {
      return {
        ok: false as const,
        status: 404,
        error: 'Perfil do titular não encontrado.',
      };
    }

    if (!account.emailVerificado) {
      const otpRes = await issueAndSendOtp({
        targetType: 'account',
        targetId: account.accountId,
        email: account.email,
        purpose: 'email_verify',
        recipientName: holder.nome,
        enforceCooldown: false,
      });

      return {
        ok: false as const,
        status: 403,
        requiresEmailVerification: true as const,
        accountId: account.accountId,
        memberId: holder.memberId,
        email: account.email,
        emailMasked: maskEmailAddress(account.email),
        delivered: otpRes.ok ? otpRes.delivered : false,
        devPreviewCode: otpRes.ok ? otpRes.devPreviewCode : undefined,
        error: 'Confirme seu e-mail antes de entrar.',
      };
    }

    const sessionToken = signSessionToken({
      sub: account.accountId,
      kind: 'client',
      role: 'cliente',
      accountId: account.accountId,
      memberId: holder.memberId,
      email: account.email,
    });

    const authContext: ResolvedAuthContext = {
      source: 'session',
      role: 'cliente',
      accountId: account.accountId,
      memberId: holder.memberId,
      email: account.email,
    };

    const snapshot = await loadFullDatabaseFromPostgres(authContext);

    return {
      ok: true as const,
      accountId: account.accountId,
      memberId: holder.memberId,
      profileCompleted: account.profileCompleted ?? true,
      sessionToken,
      db: snapshot,
    };
  } catch (error) {
    console.error('Database query failed in authenticateClientInPostgres:', error);
    throw new Error('Authentication service failed.', { cause: error });
  }
}

export async function registerClientInPostgres(payload: {
  nome: string;
  cpf: string;
  dataNascimento: string;
  telefone: string;
  email: string;
  senha: string;
  aceitouTermos: boolean;
  codigoIndicacao?: string;
}) {
  await ensureSeededInPostgres();
  try {
    const now = new Date();
    const nowIso = now.toISOString();
    const nome = (payload.nome || '').trim();
    const cpfDigits = normalizeDigits(payload.cpf || '');
    const email = (payload.email || '').trim().toLowerCase();
    const telefone = (payload.telefone || '').trim();
    const senha = payload.senha || '';

    if (nome.length < 3) {
      return { ok: false as const, status: 400, error: 'Informe seu nome completo.' };
    }
    if (!validarCPF(cpfDigits)) {
      return {
        ok: false as const,
        status: 400,
        error: 'CPF inválido. Confira os 11 dígitos.',
      };
    }
    if (!payload.dataNascimento || !ehMaiorDeIdade(payload.dataNascimento, now)) {
      return {
        ok: false as const,
        status: 400,
        error: 'O cadastro no Clube Senhor Pão é destinado a maiores de 18 anos com CPF válido.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false as const, status: 400, error: 'Informe um e-mail válido.' };
    }
    if (senha.length < 6) {
      return {
        ok: false as const,
        status: 400,
        error: 'A senha deve ter no mínimo 6 caracteres.',
      };
    }
    if (!payload.aceitouTermos) {
      return {
        ok: false as const,
        status: 400,
        error: 'Você precisa aceitar os Termos de Uso e Política de Privacidade.',
      };
    }

    const existingByCpf = await db
      .select()
      .from(accounts)
      .where(eq(accounts.cpfDigits, cpfDigits))
      .limit(1);
    if (existingByCpf.length > 0 && !existingByCpf[0].excluida) {
      return {
        ok: false as const,
        status: 409,
        error: 'Já existe uma conta ativa cadastrada com este CPF.',
      };
    }

    const existingByEmail = await db
      .select()
      .from(accounts)
      .where(eq(accounts.email, email))
      .limit(1);
    if (existingByEmail.length > 0 && !existingByEmail[0].excluida) {
      return {
        ok: false as const,
        status: 409,
        error: 'Já existe uma conta ativa cadastrada com este e-mail.',
      };
    }

    let referrerAccountId: string | null = null;
    if (payload.codigoIndicacao?.trim()) {
      const refCode = payload.codigoIndicacao.trim().toUpperCase();
      const refMatches = await db
        .select()
        .from(accounts)
        .where(eq(accounts.codigoIndicacao, refCode))
        .limit(1);
      if (refMatches.length > 0 && !refMatches[0].excluida) {
        referrerAccountId = refMatches[0].accountId;
      }
    }

    const accountId = generateId('acc');
    const memberId = generateId('mem');
    const firstWord = nome
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 6)
      .toUpperCase() || 'PAO';
    const codigoIndicacao = `${firstWord}${generateNumericCode(3)}`;
    const existingCards = await db
      .select({ codigoCartao: members.codigoCartao })
      .from(members);
    const codigoCartao = generateUniqueCardCode(
      existingCards.map((row) => row.codigoCartao)
    );

    await db.transaction(async (tx) => {
      await tx.insert(accounts).values({
        accountId,
        storeId: DEFAULT_STORE_ID,
        cpfDigits,
        email,
        emailVerificado: false,
        codigoVerificacaoEmail: null,
        telefone,
        passwordHash: hashPassword(senha),
        codigoIndicacao,
        indicadoPorAccountId: referrerAccountId,
        indicacaoBonificada: false,
        termosAceitosVersao: DEFAULT_PROGRAM_RULES.versaoTermosAtual,
        termosAceitosEmIso: nowIso,
        notificacoes: {
          pontosAcumulados: true,
          campanhas: true,
          lembreteValidade: true,
        },
        biometriaAtiva: false,
        dispositivos: [
          {
            id: generateId('dev'),
            nome: 'Dispositivo atual',
            plataforma: 'Web / Mobile',
            ultimoAcessoIso: nowIso,
            atual: true,
          },
        ],
        tentativasLoginFalhas: 0,
        bloqueadoAteIso: null,
        profileCompleted: true,
        criadoEmIso: nowIso,
        excluida: false,
      });

      await tx.insert(members).values({
        memberId,
        accountId,
        storeId: DEFAULT_STORE_ID,
        isTitular: true,
        nome,
        dataNascimento: payload.dataNascimento,
        codigoCartao,
        brindeAniversarioUsadoAnos: [],
        bonusAniversarioCreditadoAnos: [],
        debtPoints: 0,
        criadoEmIso: nowIso,
        removido: false,
      });

      await tx.insert(notifications).values({
        notificationId: generateId('notif'),
        accountId,
        memberId,
        title: 'Bem-vindo(a) ao Clube Senhor Pão!',
        message: 'Apresente seu código de barras no caixa para acumular Pontos Pão.',
        category: 'sistema',
        createdAtIso: nowIso,
        read: false,
      });
    });

    const otpRes = await issueAndSendOtp({
      targetType: 'account',
      targetId: accountId,
      email,
      purpose: 'email_verify',
      recipientName: nome,
      enforceCooldown: false,
    });

    return {
      ok: true as const,
      requiresEmailVerification: true as const,
      accountId,
      memberId,
      emailMasked: otpRes.ok ? otpRes.maskedEmail : maskEmailAddress(email),
      delivered: otpRes.ok ? otpRes.delivered : false,
      devPreviewCode: otpRes.ok ? otpRes.devPreviewCode : undefined,
    };
  } catch (error) {
    console.error('Database query failed in registerClientInPostgres:', error);
    throw new Error('Registration failed.', { cause: error });
  }
}

export async function verifyEmailInPostgres(accountId: string, code: string) {
  await ensureSeededInPostgres();
  try {
    const [acc] = await db
      .select()
      .from(accounts)
      .where(eq(accounts.accountId, accountId))
      .limit(1);

    if (!acc || acc.excluida) {
      return { ok: false as const, status: 404, error: 'Conta não encontrada.' };
    }

    if (!acc.emailVerificado) {
      const otpCheck = await verifyAndConsumeOtp({
        targetId: accountId,
        purpose: 'email_verify',
        code,
      });
      if (!otpCheck.ok) {
        return otpCheck;
      }

      await db
        .update(accounts)
        .set({ emailVerificado: true, codigoVerificacaoEmail: null })
        .where(eq(accounts.accountId, accountId));
    }

    const memberRows = await db
      .select()
      .from(members)
      .where(eq(members.accountId, accountId));
    const holder =
      memberRows.find((m) => m.isTitular && !m.removido) || memberRows[0];

    if (!holder) {
      return { ok: false as const, status: 404, error: 'Titular não encontrado.' };
    }

    const sessionToken = signSessionToken({
      sub: accountId,
      kind: 'client',
      role: 'cliente',
      accountId,
      memberId: holder.memberId,
      email: acc.email,
    });

    const snapshot = await loadFullDatabaseFromPostgres({
      source: 'session',
      role: 'cliente',
      accountId,
      memberId: holder.memberId,
      email: acc.email,
    });

    return {
      ok: true as const,
      accountId,
      memberId: holder.memberId,
      profileCompleted: acc.profileCompleted ?? true,
      sessionToken,
      db: snapshot,
    };
  } catch (error) {
    console.error('Database query failed in verifyEmailInPostgres:', error);
    throw new Error('Email verification failed.', { cause: error });
  }
}

export async function syncGoogleUserInPostgres(
  uid: string,
  emailRaw: string,
  displayName?: string | null,
  emailVerified = true
) {
  await ensureSeededInPostgres();
  try {
    if (emailVerified === false) {
      return {
        ok: false as const,
        status: 403,
        error: 'Sua conta Google precisa estar com o e-mail verificado.',
      };
    }

    const normalizedEmail = emailRaw.trim().toLowerCase();
    const dbUser = await getOrCreateUser(uid, normalizedEmail, displayName);

    if (dbUser.role === 'admin' || dbUser.role === 'gerente') {
      const pending2faToken = signPending2faToken({
        sub: uid,
        kind: 'staff',
        role: dbUser.role as StaffRole,
        firebaseUid: uid,
        email: normalizedEmail,
      });

      return {
        ok: true as const,
        requires2fa: true as const,
        needsEnrollment: !dbUser.twoFactorEnabled,
        pending2faToken,
        maskedEmail: maskEmailAddress(normalizedEmail),
        user: dbUser,
      };
    }

    let accountRow = (
      await db
        .select()
        .from(accounts)
        .where(eq(accounts.firebaseUid, uid))
        .limit(1)
    )[0];

    if (!accountRow) {
      accountRow = (
        await db
          .select()
          .from(accounts)
          .where(eq(accounts.email, normalizedEmail))
          .limit(1)
      )[0];
    }

    const nowIso = new Date().toISOString();

    if (!accountRow) {
      const accountId = generateId('acc-g');
      const memberId = generateId('mem-g');
      const cleanName =
        (displayName || normalizedEmail.split('@')[0] || 'Cliente').trim();
      const pendingCpf = `PENDING-${uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)}-${Date.now().toString(36)}`;
      const codigoIndicacao = `SP${generateNumericCode(5)}`;
      const existingCards = await db
        .select({ codigoCartao: members.codigoCartao })
        .from(members);
      const codigoCartao = generateUniqueCardCode(
        existingCards.map((row) => row.codigoCartao)
      );

      await db.transaction(async (tx) => {
        await tx.insert(accounts).values({
          accountId,
          storeId: DEFAULT_STORE_ID,
          firebaseUid: uid,
          cpfDigits: pendingCpf,
          email: normalizedEmail,
          emailVerificado: true,
          codigoVerificacaoEmail: null,
          telefone: '',
          passwordHash: hashPassword(generateId('google-oauth')),
          codigoIndicacao,
          indicadoPorAccountId: null,
          indicacaoBonificada: false,
          termosAceitosVersao: DEFAULT_PROGRAM_RULES.versaoTermosAtual,
          termosAceitosEmIso: nowIso,
          notificacoes: {
            pontosAcumulados: true,
            campanhas: true,
            lembreteValidade: true,
          },
          biometriaAtiva: false,
          dispositivos: [
            {
              id: generateId('dev'),
              nome: 'Conta Google',
              plataforma: 'Google Sign-In',
              ultimoAcessoIso: nowIso,
              atual: true,
            },
          ],
          tentativasLoginFalhas: 0,
          bloqueadoAteIso: null,
          profileCompleted: false,
          criadoEmIso: nowIso,
          excluida: false,
        });

        await tx.insert(members).values({
          memberId,
          accountId,
          storeId: DEFAULT_STORE_ID,
          isTitular: true,
          nome: cleanName,
          dataNascimento: '',
          codigoCartao,
          brindeAniversarioUsadoAnos: [],
          bonusAniversarioCreditadoAnos: [],
          debtPoints: 0,
          criadoEmIso: nowIso,
          removido: false,
        });

        await tx.insert(notifications).values({
          notificationId: generateId('notif'),
          accountId,
          memberId,
          title: 'Conta Google conectada!',
          message:
            'Complete seu CPF e data de nascimento para ativar seu cartão fidelidade no caixa.',
          category: 'sistema',
          createdAtIso: nowIso,
          read: false,
        });
      });

      await linkUserToAccount(uid, accountId);

      const sessionToken = signSessionToken({
        sub: accountId,
        kind: 'client',
        role: 'cliente',
        accountId,
        memberId,
        email: normalizedEmail,
      });

      const snapshot = await loadFullDatabaseFromPostgres({
        source: 'session',
        uid,
        email: normalizedEmail,
        role: 'cliente',
        accountId,
        memberId,
      });

      return {
        ok: true as const,
        requiresProfileCompletion: true as const,
        sessionToken,
        user: dbUser,
        accountId,
        memberId,
        profileDraft: {
          nome: cleanName,
          email: normalizedEmail,
          telefone: '',
          dataNascimento: '',
        },
        db: snapshot,
      };
    }

    if (accountRow.excluida) {
      return {
        ok: false as const,
        status: 403,
        error: 'Esta conta foi encerrada e não pode mais acessar o app.',
      };
    }

    if (accountRow.firebaseUid !== uid || !accountRow.emailVerificado) {
      await db
        .update(accounts)
        .set({ firebaseUid: uid, emailVerificado: true })
        .where(eq(accounts.accountId, accountRow.accountId));
    }

    await linkUserToAccount(uid, accountRow.accountId);

    const memberRows = await db
      .select()
      .from(members)
      .where(eq(members.accountId, accountRow.accountId));
    const holder =
      memberRows.find((m) => m.isTitular && !m.removido) || memberRows[0];

    const hasValidCpf = validarCPF(accountRow.cpfDigits || '');
    const requiresProfileCompletion =
      accountRow.profileCompleted === false || !hasValidCpf || !holder?.dataNascimento;

    const sessionToken = signSessionToken({
      sub: accountRow.accountId,
      kind: 'client',
      role: 'cliente',
      accountId: accountRow.accountId,
      memberId: holder?.memberId,
      email: normalizedEmail,
    });

    const snapshot = await loadFullDatabaseFromPostgres({
      source: 'session',
      uid,
      email: normalizedEmail,
      role: 'cliente',
      accountId: accountRow.accountId,
      memberId: holder?.memberId,
    });

    return {
      ok: true as const,
      requiresProfileCompletion,
      sessionToken,
      user: dbUser,
      accountId: accountRow.accountId,
      memberId: holder.memberId,
      profileDraft: {
        nome: holder?.nome || displayName || '',
        email: normalizedEmail,
        telefone: accountRow.telefone || '',
        dataNascimento: holder?.dataNascimento || '',
      },
      db: snapshot,
    };
  } catch (error) {
    console.error('Database query failed in syncGoogleUserInPostgres:', error);
    throw new Error('Failed to sync Google account.', { cause: error });
  }
}

export async function authenticateStaffInPostgres(
  loginRaw: string,
  passwordRaw: string
) {
  await ensureSeededInPostgres();
  try {
    const login = loginRaw.trim().toLowerCase();
    const [staffRow] = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.login, login))
      .limit(1);

    if (!staffRow) {
      return {
        ok: false as const,
        status: 401,
        error: 'Login ou senha da equipe inválidos.',
      };
    }
    if (!staffRow.ativo) {
      return {
        ok: false as const,
        status: 403,
        error: 'Este usuário da equipe está desativado.',
      };
    }
    if (!verifyPassword(passwordRaw, staffRow.passwordHash)) {
      return {
        ok: false as const,
        status: 401,
        error: 'Login ou senha da equipe inválidos.',
      };
    }

    const role = staffRow.role as StaffRole;
    const defaultAdminEmail =
      process.env.ADMIN_EMAILS?.split(',')[0]?.trim().toLowerCase() ||
      'pedro.gabrielbsb@gmail.com';
    const targetEmail =
      (staffRow.email || '').trim().toLowerCase() || defaultAdminEmail;

    if (role === 'admin' || role === 'gerente') {
      const pending2faToken = signPending2faToken({
        sub: staffRow.staffId,
        kind: 'staff',
        role,
        staffId: staffRow.staffId,
        email: targetEmail,
      });

      return {
        ok: true as const,
        requires2fa: true as const,
        needsEnrollment: !staffRow.twoFactorEnabled,
        pending2faToken,
        maskedEmail: maskEmailAddress(targetEmail),
        staff: {
          staffId: staffRow.staffId,
          storeId: staffRow.storeId,
          nome: staffRow.nome,
          login: staffRow.login,
          senha: '',
          role,
          ativo: staffRow.ativo,
          criadoEmIso: staffRow.criadoEmIso,
        },
      };
    }

    const sessionToken = signSessionToken({
      sub: staffRow.staffId,
      kind: 'staff',
      role,
      staffId: staffRow.staffId,
      email: targetEmail,
    });

    const snapshot = await loadFullDatabaseFromPostgres({
      source: 'session',
      role,
      staffId: staffRow.staffId,
      email: targetEmail,
    });

    return {
      ok: true as const,
      requires2fa: false as const,
      staff: {
        staffId: staffRow.staffId,
        storeId: staffRow.storeId,
        nome: staffRow.nome,
        login: staffRow.login,
        senha: '',
        role,
        ativo: staffRow.ativo,
        criadoEmIso: staffRow.criadoEmIso,
      },
      sessionToken,
      db: snapshot,
    };
  } catch (error) {
    console.error('Database query failed in authenticateStaffInPostgres:', error);
    throw new Error('Staff authentication failed.', { cause: error });
  }
}

export async function authenticateUnifiedInPostgres(
  identifierRaw: string,
  passwordRaw: string
) {
  await ensureSeededInPostgres();
  const loginNormalized = identifierRaw.trim().toLowerCase();

  if (loginNormalized) {
    const [staffRow] = await db
      .select()
      .from(staffUsers)
      .where(eq(staffUsers.login, loginNormalized))
      .limit(1);

    if (staffRow) {
      if (!staffRow.ativo) {
        return {
          ok: false as const,
          status: 403,
          error: 'Este usuário da equipe está desativado.',
        };
      }
      if (!verifyPassword(passwordRaw, staffRow.passwordHash)) {
        return {
          ok: false as const,
          status: 401,
          error: 'E-mail/CPF ou senha inválidos.',
        };
      }

      const role = staffRow.role as StaffRole;
      const defaultAdminEmail =
        process.env.ADMIN_EMAILS?.split(',')[0]?.trim().toLowerCase() ||
        'pedro.gabrielbsb@gmail.com';
      const targetEmail =
        (staffRow.email || '').trim().toLowerCase() || defaultAdminEmail;

      if (role === 'admin' || role === 'gerente') {
        const pending2faToken = signPending2faToken({
          sub: staffRow.staffId,
          kind: 'staff',
          role,
          staffId: staffRow.staffId,
          email: targetEmail,
        });

        return {
          ok: true as const,
          kind: 'staff' as const,
          role,
          requires2fa: true as const,
          needsEnrollment: !staffRow.twoFactorEnabled,
          pending2faToken,
          maskedEmail: maskEmailAddress(targetEmail),
          staff: {
            staffId: staffRow.staffId,
            storeId: staffRow.storeId,
            nome: staffRow.nome,
            login: staffRow.login,
            senha: '',
            role,
            ativo: staffRow.ativo,
            criadoEmIso: staffRow.criadoEmIso,
          },
        };
      }

      const sessionToken = signSessionToken({
        sub: staffRow.staffId,
        kind: 'staff',
        role,
        staffId: staffRow.staffId,
        email: targetEmail,
      });

      const snapshot = await loadFullDatabaseFromPostgres({
        source: 'session',
        role,
        staffId: staffRow.staffId,
        email: targetEmail,
      });

      return {
        ok: true as const,
        kind: 'staff' as const,
        role,
        requires2fa: false as const,
        staff: {
          staffId: staffRow.staffId,
          storeId: staffRow.storeId,
          nome: staffRow.nome,
          login: staffRow.login,
          senha: '',
          role,
          ativo: staffRow.ativo,
          criadoEmIso: staffRow.criadoEmIso,
        },
        sessionToken,
        db: snapshot,
      };
    }
  }

  const clientRes = await authenticateClientInPostgres(identifierRaw, passwordRaw);
  if (!clientRes.ok) {
    return clientRes;
  }

  return {
    ok: true as const,
    kind: 'cliente' as const,
    role: 'cliente' as const,
    accountId: clientRes.accountId,
    memberId: clientRes.memberId,
    profileCompleted: clientRes.profileCompleted,
    sessionToken: clientRes.sessionToken,
    db: clientRes.db,
  };
}

export async function persistAuthorizedStateToPostgres(
  nextDb: AppDatabase,
  auth: ResolvedAuthContext
): Promise<AppDatabase> {
  await ensureSeededInPostgres();
  const isStaff =
    auth.role === 'atendente' || auth.role === 'gerente' || auth.role === 'admin';
  const isManagerOrAdmin = auth.role === 'gerente' || auth.role === 'admin';

  const newlyInsertedNotifications: NotificationItem[] = [];

  try {
    await db.transaction(async (tx) => {
      // 1. Store, rules, appConfig, campaigns, staff, POS keys: strictly Manager / Admin
      if (isManagerOrAdmin) {
        await tx
          .insert(stores)
          .values({
            storeId: nextDb.store.storeId,
            nome: nextDb.store.nome,
            subtitulo: nextDb.store.subtitulo,
            endereco: nextDb.store.endereco,
            telefone: nextDb.store.telefone,
            horario: nextDb.store.horario,
            cnpj: nextDb.store.cnpj,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: stores.storeId,
            set: {
              nome: nextDb.store.nome,
              subtitulo: nextDb.store.subtitulo,
              endereco: nextDb.store.endereco,
              telefone: nextDb.store.telefone,
              horario: nextDb.store.horario,
              cnpj: nextDb.store.cnpj,
              updatedAt: new Date(),
            },
          });

        await tx
          .insert(programRules)
          .values({
            storeId: nextDb.store.storeId,
            ...nextDb.programRules,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: programRules.storeId,
            set: {
              ...nextDb.programRules,
              updatedAt: new Date(),
            },
          });

        await tx
          .insert(appConfigs)
          .values({
            storeId: nextDb.store.storeId,
            maintenanceMode: nextDb.appConfig.maintenanceMode,
            forceUpdate: nextDb.appConfig.forceUpdate,
            onboardingDone: nextDb.appConfig.onboardingDone,
            simulatedNowIso: nextDb.appConfig.simulatedNowIso,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: appConfigs.storeId,
            set: {
              maintenanceMode: nextDb.appConfig.maintenanceMode,
              forceUpdate: nextDb.appConfig.forceUpdate,
              onboardingDone: nextDb.appConfig.onboardingDone,
              simulatedNowIso: nextDb.appConfig.simulatedNowIso,
              updatedAt: new Date(),
            },
          });

        for (const camp of nextDb.campaigns || []) {
          await tx
            .insert(campaigns)
            .values({
              campaignId: camp.campaignId,
              storeId: camp.storeId,
              titulo: camp.titulo,
              descricao: camp.descricao,
              multiplicadorOuBonus: camp.multiplicadorOuBonus,
              ativa: camp.ativa,
              inicioIso: camp.inicioIso,
              fimIso: camp.fimIso,
              criadoEmIso: camp.criadoEmIso,
            })
            .onConflictDoUpdate({
              target: campaigns.campaignId,
              set: {
                titulo: camp.titulo,
                descricao: camp.descricao,
                multiplicadorOuBonus: camp.multiplicadorOuBonus,
                ativa: camp.ativa,
                inicioIso: camp.inicioIso,
                fimIso: camp.fimIso,
              },
            });
        }

        for (const st of nextDb.staff || []) {
          const existing = await tx
            .select({
              passwordHash: staffUsers.passwordHash,
              role: staffUsers.role,
            })
            .from(staffUsers)
            .where(eq(staffUsers.staffId, st.staffId))
            .limit(1);

          // Server-side RBAC: gerente cannot create or modify admin accounts
          if (
            auth.role === 'gerente' &&
            (st.role === 'admin' || existing[0]?.role === 'admin')
          ) {
            continue;
          }

          const incomingPassword = st.senha ? st.senha.trim() : '';
          let resolvedHash: string;
          if (incomingPassword.length > 0) {
            const check = validateStrongStaffPassword(incomingPassword);
            if (!check.valid) {
              const validationErr = new Error(
                check.error || 'A senha da equipe não atende aos requisitos mínimos de segurança.'
              ) as Error & { status?: number };
              validationErr.status = 400;
              throw validationErr;
            }
            resolvedHash = hashPassword(incomingPassword);
          } else {
            resolvedHash =
              existing[0]?.passwordHash || hashPassword(generateId('staff'));
          }

          await tx
            .insert(staffUsers)
            .values({
              staffId: st.staffId,
              storeId: st.storeId,
              nome: st.nome,
              login: st.login.toLowerCase(),
              passwordHash: resolvedHash,
              role: st.role,
              ativo: st.ativo,
              criadoEmIso: st.criadoEmIso,
            })
            .onConflictDoUpdate({
              target: staffUsers.staffId,
              set: {
                nome: st.nome,
                login: st.login.toLowerCase(),
                passwordHash: resolvedHash,
                role: st.role,
                ativo: st.ativo,
              },
            });
        }

        for (const key of nextDb.posKeys || []) {
          await tx
            .insert(posApiKeys)
            .values({
              keyId: key.keyId,
              storeId: key.storeId,
              nomeCaixa: key.nomeCaixa,
              prefixo: key.prefixo,
              keyHash: key.hashSimulado,
              ativa: key.ativa,
              criadoEmIso: key.criadoEmIso,
              ultimoUsoIso: key.ultimoUsoIso ?? null,
              revogadaEmIso: key.revogadaEmIso ?? null,
            })
            .onConflictDoUpdate({
              target: posApiKeys.keyId,
              set: {
                nomeCaixa: key.nomeCaixa,
                prefixo: key.prefixo,
                keyHash: key.hashSimulado,
                ativa: key.ativa,
                ultimoUsoIso: key.ultimoUsoIso ?? null,
                revogadaEmIso: key.revogadaEmIso ?? null,
              },
            });
        }
      }

      // 2. Accounts & Members (scoped to own account for cliente, all for staff)
      const allowedAccounts = isStaff
        ? nextDb.accounts
        : nextDb.accounts.filter((a) => a.accountId === auth.accountId);
      const allowedAccountIds = new Set(allowedAccounts.map((a) => a.accountId));

      for (const acc of allowedAccounts) {
        const existing = await tx
          .select({ passwordHash: accounts.passwordHash })
          .from(accounts)
          .where(eq(accounts.accountId, acc.accountId))
          .limit(1);

        const resolvedHash =
          acc.senha && acc.senha.trim().length > 0
            ? hashPassword(acc.senha)
            : existing[0]?.passwordHash || hashPassword(generateId('acc'));

        await tx
          .insert(accounts)
          .values({
            accountId: acc.accountId,
            storeId: acc.storeId,
            cpfDigits:
              acc.excluida && acc.cpfDigits === '00000000000'
                ? `ANON-${acc.accountId}`
                : acc.cpfDigits,
            email: acc.email.toLowerCase(),
            emailVerificado: acc.emailVerificado,
            codigoVerificacaoEmail: acc.codigoVerificacaoEmail ?? null,
            telefone: acc.telefone,
            passwordHash: resolvedHash,
            codigoIndicacao: acc.codigoIndicacao,
            indicadoPorAccountId: acc.indicadoPorAccountId,
            indicacaoBonificada: acc.indicacaoBonificada,
            termosAceitosVersao: acc.termosAceitosVersao,
            termosAceitosEmIso: acc.termosAceitosEmIso,
            notificacoes: acc.notificacoes,
            biometriaAtiva: acc.biometriaAtiva,
            dispositivos: acc.dispositivos,
            tentativasLoginFalhas: acc.tentativasLoginFalhas,
            bloqueadoAteIso: acc.bloqueadoAteIso,
            criadoEmIso: acc.criadoEmIso,
            excluida: acc.excluida,
            excluidaEmIso: acc.excluidaEmIso ?? null,
          })
          .onConflictDoUpdate({
            target: accounts.accountId,
            set: {
              ...(acc.excluida
                ? {
                    cpfDigits:
                      acc.cpfDigits === '00000000000'
                        ? `ANON-${acc.accountId}`
                        : acc.cpfDigits,
                  }
                : {}),
              email: acc.email.toLowerCase(),
              emailVerificado: acc.emailVerificado,
              codigoVerificacaoEmail: acc.codigoVerificacaoEmail ?? null,
              telefone: acc.telefone,
              passwordHash: resolvedHash,
              indicacaoBonificada: acc.indicacaoBonificada,
              notificacoes: acc.notificacoes,
              biometriaAtiva: acc.biometriaAtiva,
              dispositivos: acc.dispositivos,
              excluida: acc.excluida,
              excluidaEmIso: acc.excluidaEmIso ?? null,
            },
          });
      }

      const allowedMembers = isStaff
        ? nextDb.members
        : nextDb.members.filter((m) => allowedAccountIds.has(m.accountId));
      const allowedMemberIds = new Set(allowedMembers.map((m) => m.memberId));

      for (const mem of allowedMembers) {
        const debtPoints = isStaff
          ? nextDb.memberDebts[mem.memberId] || 0
          : undefined;

        await tx
          .insert(members)
          .values({
            memberId: mem.memberId,
            accountId: mem.accountId,
            storeId: mem.storeId,
            isTitular: mem.isTitular,
            nome: mem.nome,
            avatarUrl: mem.avatarUrl ?? null,
            dataNascimento: mem.dataNascimento,
            codigoCartao: mem.codigoCartao,
            brindeAniversarioUsadoAnos: mem.brindeAniversarioUsadoAnos || [],
            bonusAniversarioCreditadoAnos: mem.bonusAniversarioCreditadoAnos || [],
            debtPoints: debtPoints ?? 0,
            criadoEmIso: mem.criadoEmIso,
            removido: Boolean(mem.removido),
          })
          .onConflictDoUpdate({
            target: members.memberId,
            set: {
              nome: mem.nome,
              avatarUrl: mem.avatarUrl ?? null,
              ...(mem.removido
                ? {
                    dataNascimento: mem.dataNascimento,
                    removido: true,
                  }
                : {}),
              ...(isStaff
                ? {
                    brindeAniversarioUsadoAnos: mem.brindeAniversarioUsadoAnos || [],
                    bonusAniversarioCreditadoAnos:
                      mem.bonusAniversarioCreditadoAnos || [],
                    debtPoints: debtPoints ?? 0,
                    removido: Boolean(mem.removido),
                  }
                : {}),
            },
          });
      }

      // 3. Reservations (clients can create/cancel own reservations; staff confirms)
      const allowedReservations = isStaff
        ? nextDb.reservations
        : nextDb.reservations.filter((r) => allowedAccountIds.has(r.accountId));

      for (const res of allowedReservations) {
        await tx
          .insert(reservations)
          .values({
            reservationId: res.reservationId,
            code: res.code,
            memberId: res.memberId,
            accountId: res.accountId,
            storeId: res.storeId,
            pointsReserved: res.pointsReserved,
            discountReais: res.discountReais,
            status: res.status,
            createdAtIso: res.createdAtIso,
            expiresAtIso: res.expiresAtIso,
            confirmedAtIso: res.confirmedAtIso ?? null,
            cancelledAtIso: res.cancelledAtIso ?? null,
            saleId: res.saleId ?? null,
            purchaseTotalReais: res.purchaseTotalReais ?? null,
            confirmedByStaffId: res.confirmedByStaffId ?? null,
            confirmedByStaffName: res.confirmedByStaffName ?? null,
          })
          .onConflictDoUpdate({
            target: reservations.reservationId,
            set: {
              status: res.status,
              confirmedAtIso: res.confirmedAtIso ?? null,
              cancelledAtIso: res.cancelledAtIso ?? null,
              saleId: res.saleId ?? null,
              purchaseTotalReais: res.purchaseTotalReais ?? null,
              confirmedByStaffId: res.confirmedByStaffId ?? null,
              confirmedByStaffName: res.confirmedByStaffName ?? null,
            },
          });
      }

      // 4. Notifications & Visit Ratings (clients can mark read & rate own visits)
      const allowedNotifications = isStaff
        ? nextDb.notifications
        : nextDb.notifications.filter((n) => allowedAccountIds.has(n.accountId));

      const candidateNotifIds = allowedNotifications.map((n) => n.notificationId);
      const existingNotifIds =
        candidateNotifIds.length > 0
          ? new Set(
              (
                await tx
                  .select({ notificationId: notifications.notificationId })
                  .from(notifications)
                  .where(inArray(notifications.notificationId, candidateNotifIds))
              ).map((r) => r.notificationId)
            )
          : new Set<string>();

      for (const notif of allowedNotifications) {
        if (!existingNotifIds.has(notif.notificationId) && !notif.read) {
          newlyInsertedNotifications.push(notif);
        }
        await tx
          .insert(notifications)
          .values({
            notificationId: notif.notificationId,
            accountId: notif.accountId,
            memberId: notif.memberId ?? null,
            title: notif.title,
            message: notif.message,
            category: notif.category,
            createdAtIso: notif.createdAtIso,
            read: notif.read,
            dedupeKey: notif.dedupeKey ?? null,
          })
          .onConflictDoUpdate({
            target: notifications.notificationId,
            set: {
              read: notif.read,
            },
          });
      }

      const allowedRatings = isStaff
        ? nextDb.visitRatings || []
        : (nextDb.visitRatings || []).filter((r) =>
            allowedMemberIds.has(r.memberId)
          );

      for (const rat of allowedRatings) {
        await tx
          .insert(visitRatings)
          .values({
            ratingId: rat.ratingId,
            storeId: rat.storeId,
            memberId: rat.memberId,
            saleId: rat.saleId ?? null,
            cupomFiscal: rat.cupomFiscal ?? null,
            stars: rat.stars,
            comment: rat.comment,
            createdAtIso: rat.createdAtIso,
          })
          .onConflictDoNothing();
      }

      // 5. Point Lots, Ledger Entries, Sales, Audit Logs: strictly Staff/Admin mutations
      if (isStaff) {
        for (const lot of nextDb.lots) {
          await tx
            .insert(pointLots)
            .values({
              lotId: lot.lotId,
              memberId: lot.memberId,
              storeId: lot.storeId,
              sourceType: lot.sourceType,
              sourceSaleId: lot.sourceSaleId ?? null,
              originalPoints: lot.originalPoints,
              remainingPoints: lot.remainingPoints,
              createdAtIso: lot.createdAtIso,
              expiresAtIso: lot.expiresAtIso,
              expired: lot.expired,
            })
            .onConflictDoUpdate({
              target: pointLots.lotId,
              set: {
                remainingPoints: lot.remainingPoints,
                expired: lot.expired,
              },
            });
        }

        for (const entry of nextDb.ledger) {
          await tx
            .insert(ledgerEntries)
            .values({
              entryId: entry.entryId,
              memberId: entry.memberId,
              storeId: entry.storeId,
              type: entry.type,
              pointsDelta: entry.pointsDelta,
              title: entry.title,
              description: entry.description,
              createdAtIso: entry.createdAtIso,
              saleId: entry.saleId ?? null,
              cupomFiscal: entry.cupomFiscal ?? null,
              reservationId: entry.reservationId ?? null,
              purchaseTotalReais: entry.purchaseTotalReais ?? null,
              cashPaidReais: entry.cashPaidReais ?? null,
              pointsPaidReais: entry.pointsPaidReais ?? null,
              doubleDayApplied: Boolean(entry.doubleDayApplied),
              attendantId: entry.attendantId ?? null,
              attendantName: entry.attendantName ?? null,
              reason: entry.reason ?? null,
            })
            .onConflictDoNothing();
        }

        for (const sale of nextDb.sales) {
          await tx
            .insert(sales)
            .values({
              saleId: sale.saleId,
              storeId: sale.storeId,
              cupomFiscal: sale.cupomFiscal,
              memberId: sale.memberId,
              totalReais: sale.totalReais,
              cashPaidReais: sale.cashPaidReais,
              pointsPaidReais: sale.pointsPaidReais,
              pointsUsed: sale.pointsUsed,
              pointsEarned: sale.pointsEarned,
              doubleDayApplied: sale.doubleDayApplied,
              reservationId: sale.reservationId ?? null,
              createdAtIso: sale.createdAtIso,
              attendantId: sale.attendantId ?? null,
              attendantName: sale.attendantName ?? null,
              reversed: sale.reversed,
              reversedAtIso: sale.reversedAtIso ?? null,
              reversalReason: sale.reversalReason ?? null,
            })
            .onConflictDoUpdate({
              target: sales.saleId,
              set: {
                reversed: sale.reversed,
                reversedAtIso: sale.reversedAtIso ?? null,
                reversalReason: sale.reversalReason ?? null,
              },
            });
        }

        for (const log of nextDb.auditLogs) {
          await tx
            .insert(auditLogs)
            .values({
              auditId: log.auditId,
              storeId: log.storeId,
              timestampIso: log.timestampIso,
              actorType: log.actorType,
              actorId: log.actorId,
              actorName: log.actorName,
              action: log.action,
              targetDescription: log.targetDescription,
              reason: log.reason ?? null,
              metadata: log.metadata ?? null,
            })
            .onConflictDoNothing();
        }
      }
    });

    if (newlyInsertedNotifications.length > 0) {
      for (const notif of newlyInsertedNotifications) {
        publishNotificationToAccount(notif.accountId, notif);
      }
    }

    if (isStaff && newlyInsertedNotifications.length > 0) {
      for (const notif of newlyInsertedNotifications) {
        void dispatchPushToAccounts({
          accountIds: [notif.accountId],
          title: notif.title,
          body: notif.message,
          category: notif.category,
          data: {
            notificationId: notif.notificationId,
          },
        });
      }
    }

    return await loadFullDatabaseFromPostgres(auth);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      Number((error as { status?: number }).status) === 400
    ) {
      throw error;
    }
    console.error('Database query failed in persistAuthorizedStateToPostgres:', error);
    throw new Error('Failed to persist state to database.', { cause: error });
  }
}

export async function resetDemoDataInPostgres(auth: ResolvedAuthContext) {
  try {
    await db.transaction(async (tx) => {
      await tx.delete(stores).where(eq(stores.storeId, DEFAULT_STORE_ID));
    });
    seedCheckPromise = null;
    await seedDatabaseIntoPostgres(createSeedDatabase());
    return await loadFullDatabaseFromPostgres(auth);
  } catch (error) {
    console.error('Database query failed in resetDemoDataInPostgres:', error);
    throw new Error('Failed to reset demo data.', { cause: error });
  }
}

export async function recordPublicDeletionRequestInPostgres(
  emailRaw: string,
  reasonRaw?: string
): Promise<{ protocol: string }> {
  await ensureSeededInPostgres();
  try {
    const email = emailRaw.trim().toLowerCase();
    const [localPart, domain] = email.split('@');
    const maskedEmail =
      localPart && domain
        ? `${localPart.slice(0, 2)}***@${domain}`
        : '***';
    const protocol = `LGPD-${Date.now().toString(36).toUpperCase()}`;
    const nowIso = new Date().toISOString();

    await db.insert(auditLogs).values({
      auditId: generateId('aud-del'),
      storeId: DEFAULT_STORE_ID,
      timestampIso: nowIso,
      actorType: 'cliente',
      actorId: 'public-web-form',
      actorName: maskedEmail,
      action: 'solicitacao_exclusao_conta_web',
      targetDescription: `Pedido público de exclusão (${protocol}) — ${maskedEmail}`,
      reason: reasonRaw ? reasonRaw.trim().slice(0, 400) : null,
      metadata: {
        protocol,
        channel: 'public_web',
      },
    });

    return { protocol };
  } catch (error) {
    console.error('Database query failed in recordPublicDeletionRequestInPostgres:', error);
    throw new Error('Failed to record account deletion request.', {
      cause: error,
    });
  }
}

export async function registerDevicePushTokenInPostgres(
  accountId: string,
  tokenRaw: string,
  platform: 'android' | 'ios' | 'web'
): Promise<{ ok: true }> {
  await ensureSeededInPostgres();
  try {
    const token = tokenRaw.trim();
    const now = new Date();
    await db
      .insert(devicePushTokens)
      .values({
        tokenId: generateId('push'),
        accountId,
        token,
        platform,
        enabled: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: devicePushTokens.token,
        set: {
          accountId,
          platform,
          enabled: true,
          updatedAt: now,
        },
      });
    return { ok: true };
  } catch (error) {
    console.error('Database query failed in registerDevicePushTokenInPostgres:', error);
    throw new Error('Failed to register push token.', { cause: error });
  }
}

export async function unregisterDevicePushTokenInPostgres(
  accountId: string,
  tokenRaw: string
): Promise<{ ok: true }> {
  await ensureSeededInPostgres();
  try {
    const token = tokenRaw.trim();
    await db
      .delete(devicePushTokens)
      .where(
        and(
          eq(devicePushTokens.accountId, accountId),
          eq(devicePushTokens.token, token)
        )
      );
    return { ok: true };
  } catch (error) {
    console.error('Database query failed in unregisterDevicePushTokenInPostgres:', error);
    throw new Error('Failed to unregister push token.', { cause: error });
  }
}

export async function sendAdminPushNotificationInPostgres(params: {
  title: string;
  message: string;
  category: NotificationItem['category'];
  targetAccountId?: string;
  auth: ResolvedAuthContext;
}) {
  await ensureSeededInPostgres();
  try {
    const title = params.title.trim().slice(0, 120);
    const message = params.message.trim().slice(0, 240);
    const nowIso = new Date().toISOString();

    const activeAccountRows = params.targetAccountId
      ? await db
          .select({ accountId: accounts.accountId })
          .from(accounts)
          .where(
            and(
              eq(accounts.accountId, params.targetAccountId),
              eq(accounts.excluida, false)
            )
          )
      : await db
          .select({ accountId: accounts.accountId })
          .from(accounts)
          .where(eq(accounts.excluida, false));

    const targetAccountIds = activeAccountRows.map((a) => a.accountId);

    const insertedPushNotifs: NotificationItem[] = [];

    await db.transaction(async (tx) => {
      for (const accountId of targetAccountIds) {
        const notifItem: NotificationItem = {
          notificationId: generateId('notif-push'),
          accountId,
          memberId: undefined,
          title,
          message,
          category: params.category,
          createdAtIso: nowIso,
          read: false,
        };
        insertedPushNotifs.push(notifItem);

        await tx.insert(notifications).values({
          notificationId: notifItem.notificationId,
          accountId: notifItem.accountId,
          memberId: null,
          title: notifItem.title,
          message: notifItem.message,
          category: notifItem.category,
          createdAtIso: notifItem.createdAtIso,
          read: false,
        });
      }

      await tx.insert(auditLogs).values({
        auditId: generateId('aud-push'),
        storeId: DEFAULT_STORE_ID,
        timestampIso: nowIso,
        actorType: 'admin',
        actorId: params.auth.staffId || params.auth.uid || 'admin',
        actorName: params.auth.email || 'Administrador',
        action: 'envio_notificacao_push',
        targetDescription: `Push "${title}" para ${targetAccountIds.length} conta(s)`,
        reason: message,
        metadata: {
          recipients: targetAccountIds.length,
          category: params.category,
        },
      });
    });

    for (const notif of insertedPushNotifs) {
      publishNotificationToAccount(notif.accountId, notif);
    }

    const pushResult = await dispatchPushToAccounts({
      accountIds: targetAccountIds,
      title,
      body: message,
      category: params.category,
    });

    const snapshot = await loadFullDatabaseFromPostgres(params.auth);

    return {
      ok: true as const,
      recipientsCount: targetAccountIds.length,
      push: pushResult,
      db: snapshot,
    };
  } catch (error) {
    console.error('Database query failed in sendAdminPushNotificationInPostgres:', error);
    throw new Error('Failed to send push notification.', { cause: error });
  }
}


