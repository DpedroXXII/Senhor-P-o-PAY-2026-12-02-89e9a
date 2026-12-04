import type {
  Account,
  AppDatabase,
  LedgerEntry,
  Member,
  MemberBalanceSummary,
  PointLot,
  ProgramRules,
  Reservation,
  RuleTestResult,
  SaleRecord,
} from './types.ts';
import { generateUniqueReservationCode } from '../utils/code128.ts';

export const DEFAULT_STORE_ID = 'store-senhor-pao-01';

export const WEEKDAY_NAMES_PT: readonly string[] = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

export const DEFAULT_PROGRAM_RULES: ProgramRules = {
  reaisPorPonto: 5,
  valorPontoReais: 0.05,
  validadeMeses: 12,
  avisoVencimentoDias: 30,
  diaPontosDobro: 2, // Terça-feira
  multiplicadorDobro: 2,
  resgateMinimoPontos: 20,
  resgateTetoPercentual: 50,
  reservaMinutos: 10,
  limiteResgatesDia: 3,
  bonusAniversarioPontos: 20,
  bonusIndicacaoPontos: 20,
  indicacaoCompraMinimaReais: 20,
  brindeAniversarioNome: 'Brinde de aniversário Senhor Pão',
  versaoTermosAtual: '1.0',
  qrDinamicoSegundos: 90,
  maxTentativasLogin: 5,
  bloqueioLoginMinutos: 15,
};

export function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safe);
}

export function formatDateBR(isoOrYmd: string): string {
  if (!isoOrYmd) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrYmd)) {
    const [y, m, d] = isoOrYmd.split('-');
    return `${d}/${m}/${y}`;
  }
  const date = new Date(isoOrYmd);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBR(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function normalizeDigits(input: string): string {
  return (input || '').replace(/\D/g, '');
}

export function formatPhoneBR(input: string): string {
  const digits = normalizeDigits(input).slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function formatCpfInput(input: string): string {
  const d = normalizeDigits(input).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/**
 * Valida CPF brasileiro usando algoritmo oficial dos dígitos verificadores.
 */
export function validarCPF(cpf: string): boolean {
  const digits = normalizeDigits(cpf);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  let sum1 = 0;
  for (let i = 0; i < 9; i++) {
    sum1 += Number(digits[i]) * (10 - i);
  }
  let check1 = (sum1 * 10) % 11;
  if (check1 === 10) check1 = 0;
  if (check1 !== Number(digits[9])) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i++) {
    sum2 += Number(digits[i]) * (11 - i);
  }
  let check2 = (sum2 * 10) % 11;
  if (check2 === 10) check2 = 0;
  return check2 === Number(digits[10]);
}

/**
 * Mascara CPF para nunca exibir o número completo na tela ou auditoria.
 * Ex.: 52998224725 -> ***.982.247-**
 */
export function mascararCPF(cpf: string): string {
  const digits = normalizeDigits(cpf);
  if (digits.length !== 11) return '***.***.***-**';
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

/**
 * Calcula idade completa na data de referência e verifica se tem 18 anos ou mais.
 */
export function calcularIdade(dataNascimentoYmd: string, now: Date): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataNascimentoYmd)) return -1;
  const [y, m, d] = dataNascimentoYmd.split('-').map(Number);
  let age = now.getFullYear() - y;
  const monthDiff = now.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d)) {
    age -= 1;
  }
  return age;
}

export function ehMaiorDeIdade(dataNascimentoYmd: string, now: Date = new Date()): boolean {
  const age = calcularIdade(dataNascimentoYmd, now);
  return age >= 18;
}

export function addMonthsIso(baseIso: string, months: number): string {
  const date = new Date(baseIso);
  const next = new Date(date.getTime());
  next.setMonth(next.getMonth() + months);
  return next.toISOString();
}

export function addMinutesIso(baseIso: string, minutes: number): string {
  const date = new Date(baseIso);
  return new Date(date.getTime() + minutes * 60_000).toISOString();
}

export function getSameDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getBirthMonth(dataNascimentoYmd: string): number {
  const parts = dataNascimentoYmd.split('-');
  return parts.length === 3 ? Number(parts[1]) : -1;
}

/**
 * 1.1 Acúmulo de pontos:
 * Pontos base = Math.floor(valorPagoDinheiro / reaisPorPonto). Sobra é perdida.
 * Parte paga com pontos não gera pontos.
 * Dia de pontos em dobro: pontos base * multiplicadorDobro para todos os clientes do clube.
 */
export function calcularPontos(params: {
  valorPagoDinheiro: number;
  purchaseDate: Date;
  rules: ProgramRules;
}): {
  basePoints: number;
  finalPoints: number;
  doubleDayApplied: boolean;
} {
  const { valorPagoDinheiro, purchaseDate, rules } = params;
  const safeCash = Math.max(0, Number.isFinite(valorPagoDinheiro) ? valorPagoDinheiro : 0);
  const divisor = Math.max(0.01, rules.reaisPorPonto);
  // Pequeno epsilon para evitar imprecisão binária ex.: 15 / 5
  const basePoints = Math.floor((safeCash + 1e-9) / divisor);

  const isDoubleDay = purchaseDate.getDay() === rules.diaPontosDobro;
  const doubleDayApplied = isDoubleDay && basePoints > 0;
  const multiplier = doubleDayApplied ? Math.max(1, rules.multiplicadorDobro) : 1;

  return {
    basePoints,
    finalPoints: basePoints * multiplier,
    doubleDayApplied,
  };
}

/**
 * 1.2 Saldo calculado sempre a partir dos lotes válidos, reservas ativas e dívida residual.
 */
export function saldoDoMembro(params: {
  memberId: string;
  lots: PointLot[];
  reservations: Reservation[];
  debtPoints: number;
  now: Date;
  rules: ProgramRules;
}): MemberBalanceSummary {
  const { memberId, lots, reservations, debtPoints, now, rules } = params;
  const nowMs = now.getTime();
  const warnWindowMs = nowMs + rules.avisoVencimentoDias * 86_400_000;

  let totalLotPoints = 0;
  let expiringSoonPoints = 0;
  let nextExpiryIso: string | null = null;

  for (const lot of lots) {
    if (lot.memberId !== memberId) continue;
    if (lot.expired || lot.remainingPoints <= 0) continue;
    const expMs = new Date(lot.expiresAtIso).getTime();
    if (expMs <= nowMs) continue;

    totalLotPoints += lot.remainingPoints;
    if (expMs <= warnWindowMs) {
      expiringSoonPoints += lot.remainingPoints;
    }
    if (!nextExpiryIso || expMs < new Date(nextExpiryIso).getTime()) {
      nextExpiryIso = lot.expiresAtIso;
    }
  }

  let reservedPoints = 0;
  for (const res of reservations) {
    if (res.memberId !== memberId) continue;
    if (res.status !== 'ativa') continue;
    if (new Date(res.expiresAtIso).getTime() <= nowMs) continue;
    reservedPoints += res.pointsReserved;
  }

  const safeDebt = Math.max(0, Math.floor(debtPoints || 0));
  const netPoints = totalLotPoints - safeDebt;
  const availablePoints = netPoints < 0 ? netPoints : Math.max(0, netPoints - reservedPoints);

  return {
    totalLotPoints,
    debtPoints: safeDebt,
    netPoints,
    reservedPoints,
    availablePoints,
    availableReais: Math.max(0, availablePoints) * rules.valorPontoReais,
    netReais: netPoints * rules.valorPontoReais,
    expiringSoonPoints,
    nextExpiryIso,
  };
}

/**
 * Consome pontos dos lotes ativos em ordem FIFO (vencimento mais antigo primeiro).
 * Retorna os novos lotes e quantos pontos faltaram (dívida residual se allowDebt).
 */
export function consumirLotesFIFO(params: {
  memberId: string;
  pointsToConsume: number;
  lots: PointLot[];
  now: Date;
}): {
  lots: PointLot[];
  consumedPoints: number;
  unmetPoints: number;
} {
  const { memberId, pointsToConsume, lots, now } = params;
  const nowMs = now.getTime();
  let remainingToTake = Math.max(0, Math.floor(pointsToConsume));

  const activeIndices = lots
    .map((lot, idx) => ({ lot, idx }))
    .filter(
      ({ lot }) =>
        lot.memberId === memberId &&
        !lot.expired &&
        lot.remainingPoints > 0 &&
        new Date(lot.expiresAtIso).getTime() > nowMs
    )
    .sort((a, b) => {
      const expDiff =
        new Date(a.lot.expiresAtIso).getTime() - new Date(b.lot.expiresAtIso).getTime();
      if (expDiff !== 0) return expDiff;
      return (
        new Date(a.lot.createdAtIso).getTime() - new Date(b.lot.createdAtIso).getTime()
      );
    });

  const nextLots = lots.map((l) => ({ ...l }));

  for (const { idx } of activeIndices) {
    if (remainingToTake <= 0) break;
    const lot = nextLots[idx];
    const take = Math.min(lot.remainingPoints, remainingToTake);
    lot.remainingPoints -= take;
    remainingToTake -= take;
  }

  return {
    lots: nextLots,
    consumedPoints: pointsToConsume - remainingToTake,
    unmetPoints: remainingToTake,
  };
}

/**
 * Aplica crédito de pontos abatendo primeiro qualquer dívida residual de estorno.
 */
export function creditarPontosComAbatimentoDivida(params: {
  memberId: string;
  storeId: string;
  points: number;
  sourceType: PointLot['sourceType'];
  sourceSaleId?: string;
  nowIso: string;
  rules: ProgramRules;
  currentDebt: number;
  lotId: string;
}): {
  newLot: PointLot | null;
  newDebt: number;
  debtPaid: number;
} {
  const {
    memberId,
    storeId,
    points,
    sourceType,
    sourceSaleId,
    nowIso,
    rules,
    currentDebt,
    lotId,
  } = params;

  const safePoints = Math.max(0, Math.floor(points));
  const safeDebt = Math.max(0, Math.floor(currentDebt || 0));

  if (safePoints === 0) {
    return { newLot: null, newDebt: safeDebt, debtPaid: 0 };
  }

  const debtPaid = Math.min(safeDebt, safePoints);
  const netCreditToLot = safePoints - debtPaid;
  const newDebt = safeDebt - debtPaid;

  if (netCreditToLot <= 0) {
    return { newLot: null, newDebt, debtPaid };
  }

  const newLot: PointLot = {
    lotId,
    memberId,
    storeId,
    sourceType,
    sourceSaleId,
    originalPoints: netCreditToLot,
    remainingPoints: netCreditToLot,
    createdAtIso: nowIso,
    expiresAtIso: addMonthsIso(nowIso, rules.validadeMeses),
    expired: false,
  };

  return { newLot, newDebt, debtPaid };
}

/**
 * 1.2 Rotina expirarLotes(): vence lotes passados da validade e gera lançamentos 'vencimento'.
 */
export function expirarLotes(params: {
  lots: PointLot[];
  ledger: LedgerEntry[];
  now: Date;
}): {
  lots: PointLot[];
  ledger: LedgerEntry[];
  expiredEntries: LedgerEntry[];
} {
  const { lots, ledger, now } = params;
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const expiredEntries: LedgerEntry[] = [];

  const nextLots = lots.map((lot) => {
    if (lot.expired) return lot;
    const expMs = new Date(lot.expiresAtIso).getTime();
    if (expMs <= nowMs) {
      if (lot.remainingPoints > 0) {
        expiredEntries.push({
          entryId: `led-exp-${lot.lotId}`,
          memberId: lot.memberId,
          storeId: lot.storeId,
          type: 'vencimento',
          pointsDelta: -lot.remainingPoints,
          title: 'Pontos vencidos',
          description: `Lote de ${formatDateBR(lot.createdAtIso)} venceu após a validade.`,
          createdAtIso: nowIso,
        });
      }
      return {
        ...lot,
        remainingPoints: 0,
        expired: true,
      };
    }
    return lot;
  });

  return {
    lots: nextLots,
    ledger: expiredEntries.length > 0 ? [...expiredEntries, ...ledger] : ledger,
    expiredEntries,
  };
}

/**
 * 1.5 Expira reservas ativas que passaram dos 10 minutos, devolvendo os pontos bloqueados.
 */
export function expirarReserva(params: {
  reservations: Reservation[];
  now: Date;
}): {
  reservations: Reservation[];
  expiredCount: number;
} {
  const { reservations, now } = params;
  const nowMs = now.getTime();
  let expiredCount = 0;

  const nextReservations = reservations.map((res) => {
    if (res.status === 'ativa' && new Date(res.expiresAtIso).getTime() <= nowMs) {
      expiredCount += 1;
      return { ...res, status: 'expirada' as const };
    }
    return res;
  });

  return { reservations: nextReservations, expiredCount };
}

/**
 * 1.5 Reserva de resgate:
 * Bloqueia pontos por N minutos, valida mínimo, saldo negativo/insuficiente, teto opcional e limite diário.
 */
export function reservarResgate(params: {
  member: Member;
  pointsToReserve: number;
  estimatedPurchaseReais?: number;
  lots: PointLot[];
  reservations: Reservation[];
  debtPoints: number;
  now: Date;
  rules: ProgramRules;
  reservationId?: string;
  code?: string;
}):
  | { ok: true; reservation: Reservation }
  | { ok: false; error: string } {
  const {
    member,
    pointsToReserve,
    estimatedPurchaseReais,
    lots,
    reservations,
    debtPoints,
    now,
    rules,
  } = params;

  const pts = Math.floor(pointsToReserve);
  if (!Number.isFinite(pts) || pts <= 0) {
    return { ok: false, error: 'Informe uma quantidade válida de pontos.' };
  }

  if (pts < rules.resgateMinimoPontos) {
    return {
      ok: false,
      error: `O resgate mínimo é de ${rules.resgateMinimoPontos} pontos (${formatBRL(
        rules.resgateMinimoPontos * rules.valorPontoReais
      )}).`,
    };
  }

  const balance = saldoDoMembro({
    memberId: member.memberId,
    lots,
    reservations,
    debtPoints,
    now,
    rules,
  });

  if (balance.netPoints < 0) {
    return {
      ok: false,
      error: `Saldo negativo (${balance.netPoints} pts) por estorno anterior. Resgates ficam bloqueados até a quitação com novas compras.`,
    };
  }

  if (pts > balance.availablePoints) {
    return {
      ok: false,
      error: `Saldo disponível insuficiente. Você tem ${balance.availablePoints} pontos livres (${balance.reservedPoints} reservados).`,
    };
  }

  const todayKey = getSameDayKey(now.toISOString());
  const redemptionsToday = reservations.filter(
    (r) =>
      r.memberId === member.memberId &&
      (r.status === 'confirmada' ||
        (r.status === 'ativa' && new Date(r.expiresAtIso).getTime() > now.getTime())) &&
      getSameDayKey(r.createdAtIso) === todayKey
  ).length;

  if (redemptionsToday >= rules.limiteResgatesDia) {
    return {
      ok: false,
      error: `Limite diário atingido (${rules.limiteResgatesDia} resgates por dia).`,
    };
  }

  const discountReais = Number((pts * rules.valorPontoReais).toFixed(2));
  if (typeof estimatedPurchaseReais === 'number' && estimatedPurchaseReais > 0) {
    const maxDiscount = Number(
      ((estimatedPurchaseReais * rules.resgateTetoPercentual) / 100).toFixed(2)
    );
    if (discountReais > maxDiscount + 0.001) {
      return {
        ok: false,
        error: `O desconto (${formatBRL(discountReais)}) passa do teto de ${
          rules.resgateTetoPercentual
        }% da compra (${formatBRL(maxDiscount)}).`,
      };
    }
  }

  const nowIso = now.toISOString();
  const generatedCode =
    params.code || generateUniqueReservationCode(reservations.map((r) => r.code));
  const suffix = generatedCode.replace(/^RES-/, '');
  const reservation: Reservation = {
    reservationId: params.reservationId || `res-${now.getTime()}-${suffix}`,
    code: generatedCode,
    memberId: member.memberId,
    accountId: member.accountId,
    storeId: member.storeId,
    pointsReserved: pts,
    discountReais,
    status: 'ativa',
    createdAtIso: nowIso,
    expiresAtIso: addMinutesIso(nowIso, rules.reservaMinutos),
  };

  return { ok: true, reservation };
}

/**
 * 1.5 Confirmação de resgate no caixa:
 * Valida reserva ativa/não expirada, teto de 50% sobre o valor real da compra,
 * baixa FIFO nos lotes mais antigos e gera lançamento 'resgate'.
 */
export function confirmarResgate(params: {
  reservation: Reservation;
  purchaseTotalReais: number;
  lots: PointLot[];
  now: Date;
  rules: ProgramRules;
  staffId?: string;
  staffName?: string;
  saleId?: string;
  cupomFiscal?: string;
}):
  | {
      ok: true;
      updatedReservation: Reservation;
      lots: PointLot[];
      ledgerEntry: LedgerEntry;
    }
  | { ok: false; error: string } {
  const {
    reservation,
    purchaseTotalReais,
    lots,
    now,
    rules,
    staffId,
    staffName,
    saleId,
    cupomFiscal,
  } = params;

  if (reservation.status !== 'ativa') {
    return {
      ok: false,
      error: `Esta reserva não está mais ativa (status: ${reservation.status}).`,
    };
  }

  if (new Date(reservation.expiresAtIso).getTime() <= now.getTime()) {
    return {
      ok: false,
      error: 'Esta reserva expirou. Peça ao cliente para gerar uma nova reserva no app.',
    };
  }

  if (!Number.isFinite(purchaseTotalReais) || purchaseTotalReais <= 0) {
    return { ok: false, error: 'Informe um valor total de compra válido.' };
  }

  const discountReais = Number((reservation.pointsReserved * rules.valorPontoReais).toFixed(2));
  const maxDiscount = Number(
    ((purchaseTotalReais * rules.resgateTetoPercentual) / 100).toFixed(2)
  );
  if (discountReais > maxDiscount + 0.001) {
    return {
      ok: false,
      error: `Desconto de ${formatBRL(discountReais)} ultrapassa o teto de ${
        rules.resgateTetoPercentual
      }% da compra (${formatBRL(maxDiscount)}).`,
    };
  }

  const consumed = consumirLotesFIFO({
    memberId: reservation.memberId,
    pointsToConsume: reservation.pointsReserved,
    lots,
    now,
  });

  if (consumed.unmetPoints > 0) {
    return {
      ok: false,
      error: 'Saldo nos lotes insuficiente para confirmar o resgate.',
    };
  }

  const nowIso = now.toISOString();
  const updatedReservation: Reservation = {
    ...reservation,
    status: 'confirmada',
    confirmedAtIso: nowIso,
    purchaseTotalReais,
    saleId,
    confirmedByStaffId: staffId,
    confirmedByStaffName: staffName,
  };

  const ledgerEntry: LedgerEntry = {
    entryId: `led-res-${reservation.reservationId}`,
    memberId: reservation.memberId,
    storeId: reservation.storeId,
    type: 'resgate',
    pointsDelta: -reservation.pointsReserved,
    title: 'Desconto no caixa',
    description: `Reserva ${reservation.code} aplicada (${formatBRL(discountReais)} de desconto).`,
    createdAtIso: nowIso,
    reservationId: reservation.reservationId,
    saleId,
    cupomFiscal,
    purchaseTotalReais,
    pointsPaidReais: discountReais,
    cashPaidReais: Math.max(0, Number((purchaseTotalReais - discountReais).toFixed(2))),
    attendantId: staffId,
    attendantName: staffName,
  };

  return {
    ok: true,
    updatedReservation,
    lots: consumed.lots,
    ledgerEntry,
  };
}

/**
 * 1.6 Estorno de venda:
 * Retira pontos ganhos (gerando saldo negativo se já tiverem sido usados) e
 * devolve pontos eventualmente resgatados nessa mesma venda.
 */
export function estornarVenda(params: {
  sale: SaleRecord;
  reason: string;
  lots: PointLot[];
  currentDebt: number;
  now: Date;
  rules: ProgramRules;
  staffId?: string;
  staffName?: string;
}):
  | {
      ok: true;
      updatedSale: SaleRecord;
      lots: PointLot[];
      newDebt: number;
      ledgerEntries: LedgerEntry[];
    }
  | { ok: false; error: string } {
  const { sale, reason, lots, currentDebt, now, rules, staffId, staffName } = params;

  if (sale.reversed) {
    return { ok: false, error: 'Esta venda já foi estornada anteriormente.' };
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { ok: false, error: 'Informe o motivo do estorno (mínimo 3 caracteres).' };
  }

  const nowIso = now.toISOString();
  let workingLots = lots.map((l) => ({ ...l }));
  let workingDebt = Math.max(0, Math.floor(currentDebt || 0));
  const ledgerEntries: LedgerEntry[] = [];

  // 1) Se a venda teve pontos resgatados, devolve esses pontos em um lote (abatendo dívida se houver)
  if (sale.pointsUsed > 0) {
    const refunded = creditarPontosComAbatimentoDivida({
      memberId: sale.memberId,
      storeId: sale.storeId,
      points: sale.pointsUsed,
      sourceType: 'estorno_devolucao',
      sourceSaleId: sale.saleId,
      nowIso,
      rules,
      currentDebt: workingDebt,
      lotId: `lot-ref-${sale.saleId}`,
    });
    workingDebt = refunded.newDebt;
    if (refunded.newLot) {
      workingLots = [refunded.newLot, ...workingLots];
    }
    ledgerEntries.push({
      entryId: `led-est-dev-${sale.saleId}`,
      memberId: sale.memberId,
      storeId: sale.storeId,
      type: 'estorno',
      pointsDelta: sale.pointsUsed,
      title: 'Estorno — devolução de resgate',
      description: `Cupom ${sale.cupomFiscal} cancelado. Motivo: ${cleanReason}`,
      createdAtIso: nowIso,
      saleId: sale.saleId,
      cupomFiscal: sale.cupomFiscal,
      attendantId: staffId,
      attendantName: staffName,
      reason: cleanReason,
    });
  }

  // 2) Retira os pontos ganhos na venda (FIFO; o que faltar vira dívida / saldo negativo)
  if (sale.pointsEarned > 0) {
    const consumed = consumirLotesFIFO({
      memberId: sale.memberId,
      pointsToConsume: sale.pointsEarned,
      lots: workingLots,
      now,
    });
    workingLots = consumed.lots;
    if (consumed.unmetPoints > 0) {
      workingDebt += consumed.unmetPoints;
    }

    ledgerEntries.push({
      entryId: `led-est-pts-${sale.saleId}`,
      memberId: sale.memberId,
      storeId: sale.storeId,
      type: 'estorno',
      pointsDelta: -sale.pointsEarned,
      title: 'Estorno de compra',
      description: `Cupom ${sale.cupomFiscal} estornado. Motivo: ${cleanReason}`,
      createdAtIso: nowIso,
      saleId: sale.saleId,
      cupomFiscal: sale.cupomFiscal,
      purchaseTotalReais: sale.totalReais,
      attendantId: staffId,
      attendantName: staffName,
      reason: cleanReason,
    });
  }

  const updatedSale: SaleRecord = {
    ...sale,
    reversed: true,
    reversedAtIso: nowIso,
    reversalReason: cleanReason,
  };

  return {
    ok: true,
    updatedSale,
    lots: workingLots,
    newDebt: workingDebt,
    ledgerEntries,
  };
}

/**
 * 1.4 Bônus de aniversário:
 * 20 pontos, no mês do aniversário, uma vez por ano
 * e apenas se houver >= 1 compra nos últimos 12 meses.
 */
export function creditarBonusAniversario(params: {
  member: Member;
  sales: SaleRecord[];
  currentDebt: number;
  now: Date;
  rules: ProgramRules;
}):
  | {
      eligible: true;
      updatedMember: Member;
      newLot: PointLot | null;
      newDebt: number;
      ledgerEntry: LedgerEntry;
    }
  | { eligible: false; reason: string } {
  const { member, sales, currentDebt, now, rules } = params;

  if (!member.isTitular) {
    return { eligible: false, reason: 'Apenas contas titulares recebem bônus de aniversário.' };
  }

  const birthMonth = getBirthMonth(member.dataNascimento);
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  if (birthMonth !== currentMonth) {
    return { eligible: false, reason: 'Fora do mês de aniversário do titular.' };
  }

  if (member.bonusAniversarioCreditadoAnos.includes(currentYear)) {
    return { eligible: false, reason: 'Bônus de aniversário já creditado neste ano.' };
  }

  const cutoff = new Date(now.getTime());
  cutoff.setMonth(cutoff.getMonth() - 12);
  const hasRecentPurchase = sales.some(
    (s) =>
      s.memberId === member.memberId &&
      !s.reversed &&
      new Date(s.createdAtIso).getTime() >= cutoff.getTime() &&
      new Date(s.createdAtIso).getTime() <= now.getTime()
  );

  if (!hasRecentPurchase) {
    return {
      eligible: false,
      reason: 'É necessária ao menos uma compra nos últimos 12 meses.',
    };
  }

  const nowIso = now.toISOString();
  const points = rules.bonusAniversarioPontos;
  const credited = creditarPontosComAbatimentoDivida({
    memberId: member.memberId,
    storeId: member.storeId,
    points,
    sourceType: 'bonus_aniversario',
    nowIso,
    rules,
    currentDebt,
    lotId: `lot-aniv-${member.memberId}-${currentYear}`,
  });

  const ledgerEntry: LedgerEntry = {
    entryId: `led-aniv-${member.memberId}-${currentYear}`,
    memberId: member.memberId,
    storeId: member.storeId,
    type: 'bonus_aniversario',
    pointsDelta: points,
    title: 'Bônus de aniversário',
    description: `Parabéns! Presente de aniversário Senhor Pão (${points} pts).`,
    createdAtIso: nowIso,
  };

  return {
    eligible: true,
    updatedMember: {
      ...member,
      bonusAniversarioCreditadoAnos: [...member.bonusAniversarioCreditadoAnos, currentYear],
    },
    newLot: credited.newLot,
    newDebt: credited.newDebt,
    ledgerEntry,
  };
}

/**
 * 1.3 Brinde de aniversário: disponível no mês do aniversário, uso único por ano.
 */
export function podeUsarBrindeAniversario(params: {
  member: Member;
  now: Date;
}): boolean {
  const { member, now } = params;
  const birthMonth = getBirthMonth(member.dataNascimento);
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  if (birthMonth !== currentMonth) return false;
  return !member.brindeAniversarioUsadoAnos.includes(currentYear);
}

/**
 * 1.4 Validação e bonificação de indicação:
 * Bloqueia autoindicação (mesmo CPF, telefone ou e-mail).
 * Na 1ª compra >= R$ 20,00 do indicado, credita 20 pts para indicador e 20 pts para indicado.
 */
export function validarAutoIndicacao(params: {
  referrerAccount: Account;
  newCpfDigits: string;
  newEmail: string;
  newPhone: string;
}): { ok: boolean; error?: string } {
  const { referrerAccount, newCpfDigits, newEmail, newPhone } = params;
  const refPhone = normalizeDigits(referrerAccount.telefone);
  const newPhoneDigits = normalizeDigits(newPhone);

  if (
    referrerAccount.cpfDigits === normalizeDigits(newCpfDigits) ||
    referrerAccount.email.trim().toLowerCase() === newEmail.trim().toLowerCase() ||
    (refPhone.length >= 8 && refPhone === newPhoneDigits)
  ) {
    return {
      ok: false,
      error: 'Autoindicação não é permitida (CPF, telefone ou e-mail já pertencem ao indicador).',
    };
  }
  return { ok: true };
}

export function registrarIndicacao(params: {
  referredAccount: Account;
  referredTitular: Member;
  referrerAccount: Account;
  referrerTitular: Member;
  firstPurchaseTotalReais: number;
  debts: Record<string, number>;
  now: Date;
  rules: ProgramRules;
}):
  | {
      triggered: true;
      lots: PointLot[];
      ledgerEntries: LedgerEntry[];
      updatedDebts: Record<string, number>;
    }
  | { triggered: false; reason: string } {
  const {
    referredAccount,
    referredTitular,
    referrerAccount,
    referrerTitular,
    firstPurchaseTotalReais,
    debts,
    now,
    rules,
  } = params;

  if (referredAccount.indicacaoBonificada) {
    return { triggered: false, reason: 'Indicação já bonificada anteriormente.' };
  }

  if (referredAccount.indicadoPorAccountId !== referrerAccount.accountId) {
    return { triggered: false, reason: 'Conta não vinculada a este indicador.' };
  }

  const selfCheck = validarAutoIndicacao({
    referrerAccount,
    newCpfDigits: referredAccount.cpfDigits,
    newEmail: referredAccount.email,
    newPhone: referredAccount.telefone,
  });
  if (!selfCheck.ok) {
    return { triggered: false, reason: selfCheck.error || 'Autoindicação bloqueada.' };
  }

  if (firstPurchaseTotalReais < rules.indicacaoCompraMinimaReais) {
    return {
      triggered: false,
      reason: `Primeira compra abaixo do mínimo de ${formatBRL(rules.indicacaoCompraMinimaReais)}.`,
    };
  }

  const nowIso = now.toISOString();
  const bonus = rules.bonusIndicacaoPontos;
  const updatedDebts = { ...debts };
  const newLots: PointLot[] = [];
  const ledgerEntries: LedgerEntry[] = [];

  const creditReferred = creditarPontosComAbatimentoDivida({
    memberId: referredTitular.memberId,
    storeId: referredTitular.storeId,
    points: bonus,
    sourceType: 'bonus_indicacao',
    nowIso,
    rules,
    currentDebt: updatedDebts[referredTitular.memberId] || 0,
    lotId: `lot-ind-rec-${referredTitular.memberId}-${now.getTime()}`,
  });
  updatedDebts[referredTitular.memberId] = creditReferred.newDebt;
  if (creditReferred.newLot) newLots.push(creditReferred.newLot);
  ledgerEntries.push({
    entryId: `led-ind-rec-${referredTitular.memberId}-${now.getTime()}`,
    memberId: referredTitular.memberId,
    storeId: referredTitular.storeId,
    type: 'bonus_indicacao',
    pointsDelta: bonus,
    title: 'Bônus de indicação',
    description: `Primeira compra qualificada com código ${referrerAccount.codigoIndicacao}.`,
    createdAtIso: nowIso,
  });

  const creditReferrer = creditarPontosComAbatimentoDivida({
    memberId: referrerTitular.memberId,
    storeId: referrerTitular.storeId,
    points: bonus,
    sourceType: 'bonus_indicacao',
    nowIso,
    rules,
    currentDebt: updatedDebts[referrerTitular.memberId] || 0,
    lotId: `lot-ind-ref-${referrerTitular.memberId}-${now.getTime()}`,
  });
  updatedDebts[referrerTitular.memberId] = creditReferrer.newDebt;
  if (creditReferrer.newLot) newLots.push(creditReferrer.newLot);
  ledgerEntries.push({
    entryId: `led-ind-ref-${referrerTitular.memberId}-${now.getTime()}`,
    memberId: referrerTitular.memberId,
    storeId: referrerTitular.storeId,
    type: 'bonus_indicacao',
    pointsDelta: bonus,
    title: 'Bônus por indicação',
    description: `Amigo indicado (${referredTitular.nome.split(' ')[0]}) fez a primeira compra.`,
    createdAtIso: nowIso,
  });

  return {
    triggered: true,
    lots: newLots,
    ledgerEntries,
    updatedDebts,
  };
}

/**
 * Executa os 13 testes obrigatórios das regras do programa (usado em node:test e na tela "Testes das regras").
 */
export function runAllRuleTests(rules: ProgramRules = DEFAULT_PROGRAM_RULES): RuleTestResult[] {
  const results: RuleTestResult[] = [];
  const baseRules: ProgramRules = { ...DEFAULT_PROGRAM_RULES, ...rules };
  const normalWednesday = new Date('2026-04-08T10:00:00.000Z'); // Quarta-feira (day 3)
  // Encontrar uma data exatamente no dia de pontos em dobro configurado
  const doubleDayDate = new Date('2026-04-05T10:00:00.000Z'); // Domingo (day 0)
  while (doubleDayDate.getDay() !== baseRules.diaPontosDobro) {
    doubleDayDate.setDate(doubleDayDate.getDate() + 1);
  }
  const nonDoubleDayDate = new Date(doubleDayDate.getTime() + 86_400_000);

  // 1. Acúmulo com quebra de reais (casos de teste oficiais com regra padrão R$ 5)
  {
    const std = DEFAULT_PROGRAM_RULES;
    const cases: Array<[number, number]> = [
      [4.9, 0],
      [12, 2],
      [50, 10],
      [100, 20],
      [250, 50],
      [500, 100],
    ];
    const ok = cases.every(
      ([v, expected]) =>
        calcularPontos({ valorPagoDinheiro: v, purchaseDate: normalWednesday, rules: std })
          .finalPoints === expected
    );
    results.push({
      id: 1,
      nome: 'Acúmulo com quebra de reais (R$ 4,90→0 até R$ 500→100)',
      passou: ok,
      detalhe: ok
        ? 'R$ 4,90=0, R$ 12=2, R$ 50=10, R$ 100=20, R$ 250=50, R$ 500=100.'
        : 'Falha no arredondamento inteiro para baixo.',
    });
  }

  // 2. Compra mista (dinheiro + pontos): parte paga com pontos não gera pontos
  {
    const total = 40;
    const pointsPaidReais = 10; // 200 pts
    const cashPaid = total - pointsPaidReais; // R$ 30 -> 6 pts
    const res = calcularPontos({
      valorPagoDinheiro: cashPaid,
      purchaseDate: normalWednesday,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const ok = res.finalPoints === 6;
    results.push({
      id: 2,
      nome: 'Compra mista (dinheiro + pontos): só dinheiro pontua',
      passou: ok,
      detalhe: `Compra R$ 40 (R$ 10 em pontos + R$ 30 em dinheiro) gerou ${res.finalPoints} pts (esperado 6).`,
    });
  }

  // 3. Dia de pontos em dobro: ×2 no dia configurado; ×1 nos demais dias
  {
    const noDiaDobro = calcularPontos({
      valorPagoDinheiro: 50,
      purchaseDate: doubleDayDate,
      rules: baseRules,
    });
    const outroDia = calcularPontos({
      valorPagoDinheiro: 50,
      purchaseDate: nonDoubleDayDate,
      rules: baseRules,
    });
    const expectedBase = Math.floor(50 / baseRules.reaisPorPonto);
    const expectedDouble = expectedBase * baseRules.multiplicadorDobro;
    const ok =
      noDiaDobro.finalPoints === expectedDouble &&
      noDiaDobro.doubleDayApplied &&
      outroDia.finalPoints === expectedBase &&
      !outroDia.doubleDayApplied;
    results.push({
      id: 3,
      nome: 'Dia de pontos em dobro (×2 no dia configurado; ×1 nos demais dias)',
      passou: ok,
      detalhe: `Dia em dobro=${noDiaDobro.finalPoints} pts, dia comum=${outroDia.finalPoints} pts.`,
    });
  }

  // 4. Validade FIFO: resgate consome lote mais antigo antes do mais novo
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const lots: PointLot[] = [
      {
        lotId: 'l-new',
        memberId: 'm1',
        storeId: DEFAULT_STORE_ID,
        sourceType: 'acumulo',
        originalPoints: 50,
        remainingPoints: 50,
        createdAtIso: '2026-03-01T10:00:00.000Z',
        expiresAtIso: '2027-03-01T10:00:00.000Z',
        expired: false,
      },
      {
        lotId: 'l-old',
        memberId: 'm1',
        storeId: DEFAULT_STORE_ID,
        sourceType: 'acumulo',
        originalPoints: 30,
        remainingPoints: 30,
        createdAtIso: '2025-06-01T10:00:00.000Z',
        expiresAtIso: '2026-06-01T10:00:00.000Z',
        expired: false,
      },
    ];
    const consumed = consumirLotesFIFO({ memberId: 'm1', pointsToConsume: 40, lots, now });
    const oldLot = consumed.lots.find((l) => l.lotId === 'l-old')!;
    const newLot = consumed.lots.find((l) => l.lotId === 'l-new')!;
    const ok = oldLot.remainingPoints === 0 && newLot.remainingPoints === 40;
    results.push({
      id: 4,
      nome: 'Consumo FIFO (lote mais antigo consumido primeiro)',
      passou: ok,
      detalhe: `Resgate de 40 pts zerou lote antigo (30→${oldLot.remainingPoints}) e abateu 10 do novo (50→${newLot.remainingPoints}).`,
    });
  }

  // 5. Expiração de lotes: expirarLotes() vence lotes após 12 meses e registra vencimento
  {
    const now = new Date('2026-05-02T12:00:00.000Z');
    const lots: PointLot[] = [
      {
        lotId: 'l-exp',
        memberId: 'm1',
        storeId: DEFAULT_STORE_ID,
        sourceType: 'acumulo',
        originalPoints: 45,
        remainingPoints: 45,
        createdAtIso: '2025-05-01T10:00:00.000Z',
        expiresAtIso: '2026-05-01T10:00:00.000Z',
        expired: false,
      },
    ];
    const res = expirarLotes({ lots, ledger: [], now });
    const ok =
      res.expiredEntries.length === 1 &&
      res.expiredEntries[0].type === 'vencimento' &&
      res.expiredEntries[0].pointsDelta === -45 &&
      res.lots[0].remainingPoints === 0 &&
      res.lots[0].expired;
    results.push({
      id: 5,
      nome: 'Expiração de lotes após 12 meses gera lançamento de vencimento',
      passou: ok,
      detalhe: `Lote vencido zerado e gerou lançamento de ${res.expiredEntries[0]?.pointsDelta ?? 0} pts.`,
    });
  }

  // 6. Brinde de aniversário disponível no mês de nascimento (1× por ano)
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const aniversariante: Member = {
      memberId: 'm-aniv',
      accountId: 'a1',
      storeId: DEFAULT_STORE_ID,
      isTitular: true,
      nome: 'Cliente Aniversariante',
      dataNascimento: '1992-04-18',
      codigoCartao: 'SP-06',
      brindeAniversarioUsadoAnos: [],
      bonusAniversarioCreditadoAnos: [],
      criadoEmIso: '2025-01-01T10:00:00.000Z',
    };
    const jaUsou: Member = {
      ...aniversariante,
      brindeAniversarioUsadoAnos: [2026],
    };
    const outroMes: Member = {
      ...aniversariante,
      dataNascimento: '1992-09-18',
    };
    const ok =
      podeUsarBrindeAniversario({ member: aniversariante, now }) &&
      !podeUsarBrindeAniversario({ member: jaUsou, now }) &&
      !podeUsarBrindeAniversario({ member: outroMes, now });
    results.push({
      id: 6,
      nome: 'Brinde de aniversário disponível no mês de nascimento (1× por ano)',
      passou: ok,
      detalhe: ok
        ? 'Liberado no mês do aniversário e bloqueado após uso no mesmo ano ou fora do mês.'
        : 'Falha na validação do brinde de aniversário.',
    });
  }

  // 7. Bônus de aniversário: 1x/ano no mês do aniversário, com compra nos últimos 12m
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const titular: Member = {
      memberId: 'm-tit',
      accountId: 'a1',
      storeId: DEFAULT_STORE_ID,
      isTitular: true,
      nome: 'Titular',
      dataNascimento: '1990-04-15',
      codigoCartao: 'SP-01',
      brindeAniversarioUsadoAnos: [],
      bonusAniversarioCreditadoAnos: [],
      criadoEmIso: '2025-01-01T10:00:00.000Z',
    };
    const otherMonthMember: Member = {
      ...titular,
      memberId: 'm-outro-mes',
      nome: 'Cliente Outro Mês',
      dataNascimento: '1990-09-12',
    };
    const sales: SaleRecord[] = [
      {
        saleId: 's1',
        storeId: DEFAULT_STORE_ID,
        cupomFiscal: 'CF-1',
        memberId: 'm-tit',
        totalReais: 50,
        cashPaidReais: 50,
        pointsPaidReais: 0,
        pointsUsed: 0,
        pointsEarned: 10,
        doubleDayApplied: false,
        createdAtIso: '2026-03-01T10:00:00.000Z',
        reversed: false,
      },
    ];
    const first = creditarBonusAniversario({
      member: titular,
      sales,
      currentDebt: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const second = first.eligible
      ? creditarBonusAniversario({
          member: first.updatedMember,
          sales,
          currentDebt: 0,
          now,
          rules: DEFAULT_PROGRAM_RULES,
        })
      : { eligible: true as const };
    const outsideMonthCheck = creditarBonusAniversario({
      member: otherMonthMember,
      sales,
      currentDebt: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const noPurchase = creditarBonusAniversario({
      member: titular,
      sales: [],
      currentDebt: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const ok =
      first.eligible &&
      first.ledgerEntry.pointsDelta === 20 &&
      !second.eligible &&
      !outsideMonthCheck.eligible &&
      !noPurchase.eligible;
    results.push({
      id: 7,
      nome: 'Bônus de aniversário (20 pts, 1×/ano, exige compra nos últimos 12m)',
      passou: ok,
      detalhe: 'Creditou 20 pts no mês do aniversário, bloqueou repetição no ano, fora do mês e conta sem compra.',
    });
  }

  // 8. Indicação: >= R$ 20 bonifica ambos; < R$ 20 não; autoindicação bloqueada
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const refAcc: Account = {
      accountId: 'acc-ref',
      storeId: DEFAULT_STORE_ID,
      cpfDigits: '52998224725',
      email: 'maria@exemplo.com',
      emailVerificado: true,
      telefone: '11999990001',
      senha: '123',
      codigoIndicacao: 'MARIA20',
      indicadoPorAccountId: null,
      indicacaoBonificada: false,
      termosAceitosVersao: '1.0',
      termosAceitosEmIso: now.toISOString(),
      notificacoes: { pontosAcumulados: true, campanhas: true, lembreteValidade: true },
      biometriaAtiva: false,
      dispositivos: [],
      tentativasLoginFalhas: 0,
      bloqueadoAteIso: null,
      criadoEmIso: now.toISOString(),
      excluida: false,
    };
    const recAcc: Account = {
      ...refAcc,
      accountId: 'acc-rec',
      cpfDigits: '11144477735',
      email: 'joao@exemplo.com',
      telefone: '11988880002',
      codigoIndicacao: 'JOAO20',
      indicadoPorAccountId: 'acc-ref',
    };
    const refMem: Member = {
      memberId: 'm-ref',
      accountId: 'acc-ref',
      storeId: DEFAULT_STORE_ID,
      isTitular: true,
      nome: 'Maria',
      dataNascimento: '1990-01-01',
      codigoCartao: 'SP-1',
      brindeAniversarioUsadoAnos: [],
      bonusAniversarioCreditadoAnos: [],
      criadoEmIso: now.toISOString(),
    };
    const recMem: Member = { ...refMem, memberId: 'm-rec', accountId: 'acc-rec', nome: 'João' };

    const low = registrarIndicacao({
      referredAccount: recAcc,
      referredTitular: recMem,
      referrerAccount: refAcc,
      referrerTitular: refMem,
      firstPurchaseTotalReais: 19.9,
      debts: {},
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const okBuy = registrarIndicacao({
      referredAccount: recAcc,
      referredTitular: recMem,
      referrerAccount: refAcc,
      referrerTitular: refMem,
      firstPurchaseTotalReais: 20,
      debts: {},
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const selfRef = validarAutoIndicacao({
      referrerAccount: refAcc,
      newCpfDigits: '98765432100',
      newEmail: 'maria@exemplo.com',
      newPhone: '11977776666',
    });
    const ok = !low.triggered && okBuy.triggered && okBuy.ledgerEntries.length === 2 && !selfRef.ok;
    results.push({
      id: 8,
      nome: 'Indicação (1ª compra ≥ R$ 20 dá 20 pts a ambos; autoindicação bloqueada)',
      passou: ok,
      detalhe: 'Bloqueou R$ 19,90 e autoindicação; creditou 20 pts para indicador e indicado em R$ 20,00.',
    });
  }

  // 9. Resgate: bloqueia abaixo do mínimo (20 pts) e acima do teto (50%)
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const mem: Member = {
      memberId: 'm-res',
      accountId: 'a-res',
      storeId: DEFAULT_STORE_ID,
      isTitular: true,
      nome: 'Cliente',
      dataNascimento: '1990-01-01',
      codigoCartao: 'SP-9',
      brindeAniversarioUsadoAnos: [],
      bonusAniversarioCreditadoAnos: [],
      criadoEmIso: now.toISOString(),
    };
    const lots: PointLot[] = [
      {
        lotId: 'l-9',
        memberId: 'm-res',
        storeId: DEFAULT_STORE_ID,
        sourceType: 'acumulo',
        originalPoints: 500,
        remainingPoints: 500,
        createdAtIso: '2026-01-01T10:00:00.000Z',
        expiresAtIso: '2027-01-01T10:00:00.000Z',
        expired: false,
      },
    ];
    const belowMin = reservarResgate({
      member: mem,
      pointsToReserve: 19,
      lots,
      reservations: [],
      debtPoints: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const validRes = reservarResgate({
      member: mem,
      pointsToReserve: 200, // R$ 10,00
      lots,
      reservations: [],
      debtPoints: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const aboveCap = validRes.ok
      ? confirmarResgate({
          reservation: validRes.reservation,
          purchaseTotalReais: 18, // teto 50% = R$ 9,00 < R$ 10,00
          lots,
          now,
          rules: DEFAULT_PROGRAM_RULES,
        })
      : { ok: true as const };
    const ok = !belowMin.ok && validRes.ok && !aboveCap.ok;
    results.push({
      id: 9,
      nome: 'Resgate bloqueia abaixo de 20 pts e acima do teto de 50%',
      passou: ok,
      detalhe: 'Recusou 19 pts e recusou R$ 10 de desconto numa compra de R$ 18.',
    });
  }

  // 10. Reserva bloqueia pontos por 10 min, impede uso duplo e devolve ao expirar
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const mem: Member = {
      memberId: 'm-10',
      accountId: 'a-10',
      storeId: DEFAULT_STORE_ID,
      isTitular: true,
      nome: 'Cliente',
      dataNascimento: '1990-01-01',
      codigoCartao: 'SP-10',
      brindeAniversarioUsadoAnos: [],
      bonusAniversarioCreditadoAnos: [],
      criadoEmIso: now.toISOString(),
    };
    const lots: PointLot[] = [
      {
        lotId: 'l-10',
        memberId: 'm-10',
        storeId: DEFAULT_STORE_ID,
        sourceType: 'acumulo',
        originalPoints: 40,
        remainingPoints: 40,
        createdAtIso: '2026-01-01T10:00:00.000Z',
        expiresAtIso: '2027-01-01T10:00:00.000Z',
        expired: false,
      },
    ];
    const r1 = reservarResgate({
      member: mem,
      pointsToReserve: 30,
      lots,
      reservations: [],
      debtPoints: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const r2 = r1.ok
      ? reservarResgate({
          member: mem,
          pointsToReserve: 20, // só restam 10 livres
          lots,
          reservations: [r1.reservation],
          debtPoints: 0,
          now,
          rules: DEFAULT_PROGRAM_RULES,
        })
      : { ok: true as const };
    const after11Min = new Date(now.getTime() + 11 * 60_000);
    const expired = r1.ok
      ? expirarReserva({ reservations: [r1.reservation], now: after11Min })
      : { reservations: [], expiredCount: 0 };
    const balAfter = saldoDoMembro({
      memberId: 'm-10',
      lots,
      reservations: expired.reservations,
      debtPoints: 0,
      now: after11Min,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const ok = r1.ok && !r2.ok && expired.expiredCount === 1 && balAfter.availablePoints === 40;
    results.push({
      id: 10,
      nome: 'Reserva bloqueia saldo por 10 min, impede uso duplo e devolve ao expirar',
      passou: ok,
      detalhe: `Segunda reserva bloqueada; após 11 min saldo voltou para ${balAfter.availablePoints} pts.`,
    });
  }

  // 11. Estorno após uso dos pontos gera saldo negativo, bloqueia resgate e quita com novo acúmulo
  {
    const now = new Date('2026-04-10T12:00:00.000Z');
    const sale: SaleRecord = {
      saleId: 's-11',
      storeId: DEFAULT_STORE_ID,
      cupomFiscal: 'CF-11',
      memberId: 'm-11',
      totalReais: 150,
      cashPaidReais: 150,
      pointsPaidReais: 0,
      pointsUsed: 0,
      pointsEarned: 30,
      doubleDayApplied: false,
      createdAtIso: '2026-04-01T10:00:00.000Z',
      reversed: false,
    };
    const mem: Member = {
      memberId: 'm-11',
      accountId: 'a-11',
      storeId: DEFAULT_STORE_ID,
      isTitular: true,
      nome: 'Cliente',
      dataNascimento: '1990-01-01',
      codigoCartao: 'SP-11',
      brindeAniversarioUsadoAnos: [],
      bonusAniversarioCreditadoAnos: [],
      criadoEmIso: now.toISOString(),
    };
    // Cliente já gastou os 30 pts (lotes com saldo 0)
    const est = estornarVenda({
      sale,
      reason: 'Venda cancelada no caixa',
      lots: [],
      currentDebt: 0,
      now,
      rules: DEFAULT_PROGRAM_RULES,
    });
    const blockedRes = est.ok
      ? reservarResgate({
          member: mem,
          pointsToReserve: 20,
          lots: est.lots,
          reservations: [],
          debtPoints: est.newDebt,
          now,
          rules: DEFAULT_PROGRAM_RULES,
        })
      : { ok: true as const };
    const nextEarn = est.ok
      ? creditarPontosComAbatimentoDivida({
          memberId: 'm-11',
          storeId: DEFAULT_STORE_ID,
          points: 40,
          sourceType: 'acumulo',
          nowIso: now.toISOString(),
          rules: DEFAULT_PROGRAM_RULES,
          currentDebt: est.newDebt,
          lotId: 'l-payoff',
        })
      : null;
    const ok =
      est.ok &&
      est.newDebt === 30 &&
      !blockedRes.ok &&
      !!nextEarn &&
      nextEarn.debtPaid === 30 &&
      nextEarn.newDebt === 0 &&
      nextEarn.newLot?.remainingPoints === 10;
    results.push({
      id: 11,
      nome: 'Estorno após uso gera saldo negativo, bloqueia resgate e quita com novos pontos',
      passou: ok,
      detalhe: 'Estorno de 30 pts gerou dívida de -30; novo acúmulo de 40 pts quitou 30 e deixou 10 livres.',
    });
  }

  // 12. Idempotência de cupom fiscal (verificação de unicidade)
  {
    const existingSales: SaleRecord[] = [
      {
        saleId: 's-12',
        storeId: DEFAULT_STORE_ID,
        cupomFiscal: 'CF-2026-999',
        memberId: 'm-12',
        totalReais: 50,
        cashPaidReais: 50,
        pointsPaidReais: 0,
        pointsUsed: 0,
        pointsEarned: 10,
        doubleDayApplied: false,
        createdAtIso: '2026-04-10T10:00:00.000Z',
        reversed: false,
      },
    ];
    const isDup = isCupomFiscalDuplicado(existingSales, 'cf-2026-999');
    const isFresh = !isCupomFiscalDuplicado(existingSales, 'CF-2026-1000');
    const ok = isDup && isFresh;
    results.push({
      id: 12,
      nome: 'Idempotência de cupom fiscal impede crédito duplicado',
      passou: ok,
      detalhe: 'Cupom CF-2026-999 detectado como duplicado sem duplicar pontos.',
    });
  }

  // 13. Cadastro e CPF: dígitos verificadores, máscara e bloqueio < 18 anos
  {
    const validCpf = validarCPF('52998224725');
    const invalidCpf = !validarCPF('12345678900') && !validarCPF('11111111111');
    const masked = mascararCPF('52998224725');
    const maskSafe = masked === '***.982.247-**' && !masked.includes('529') && !masked.includes('25');
    const now = new Date('2026-04-10T12:00:00.000Z');
    const adult = ehMaiorDeIdade('2008-04-10', now);
    const minor = !ehMaiorDeIdade('2008-04-11', now);
    const ok = validCpf && invalidCpf && maskSafe && adult && minor;
    results.push({
      id: 13,
      nome: 'CPF (validação e máscara) e bloqueio de titular menor de 18 anos',
      passou: ok,
      detalhe: `CPF válido/inválido ok, máscara=${masked}, maioridade (18 anos) validada.`,
    });
  }

  return results;
}

export function isCupomFiscalDuplicado(sales: SaleRecord[], cupomFiscal: string): boolean {
  const normalized = cupomFiscal.trim().toUpperCase();
  if (!normalized) return false;
  return sales.some((s) => s.cupomFiscal.trim().toUpperCase() === normalized);
}

/**
 * Helper para obter a data atual efetiva (respeitando simulatedNowIso nas Ferramentas de teste).
 */
export function getEffectiveNow(db: Pick<AppDatabase, 'appConfig'>): Date {
  if (db.appConfig.simulatedNowIso) {
    const d = new Date(db.appConfig.simulatedNowIso);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}
