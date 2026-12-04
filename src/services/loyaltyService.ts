import {
  DEFAULT_PROGRAM_RULES,
  calcularPontos,
  confirmarResgate as confirmarResgateDomain,
  consumirLotesFIFO,
  creditarBonusAniversario,
  creditarPontosComAbatimentoDivida,
  ehMaiorDeIdade,
  estornarVenda as estornarVendaDomain,
  expirarLotes,
  expirarReserva,
  formatBRL,
  getEffectiveNow,
  getSameDayKey,
  isCupomFiscalDuplicado,
  mascararCPF,
  normalizeDigits,
  podeUsarBrindeAniversario,
  registrarIndicacao,
  reservarResgate as reservarResgateDomain,
  saldoDoMembro,
  validarAutoIndicacao,
  validarCPF,
} from '../domain/loyaltyDomain';
import { createSeedDatabase } from '../domain/seedDatabase';
import { validateStrongStaffPassword } from '../utils/staffPasswordPolicy';
import { generateUniqueCardCode } from '../utils/code128';
import type {
  Account,
  AppConfig,
  AppDatabase,
  AuditLogEntry,
  CampaignItem,
  LedgerEntry,
  Member,
  NotificationItem,
  NotificationPrefs,
  PosApiKey,
  ProgramRules,
  Reservation,
  SaleRecord,
  StaffRole,
  StaffUser,
  StoreInfo,
  VisitRating,
} from '../domain/types';

export const STORAGE_KEY = 'sp_db_v3';

export interface ServiceResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

function cloneDb(db: AppDatabase): AppDatabase {
  return JSON.parse(JSON.stringify(db)) as AppDatabase;
}

export function loadDatabase(): AppDatabase {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedDatabase();
      saveDatabase(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as AppDatabase;
    if (!parsed || parsed.version !== 3 || !parsed.programRules) {
      const seed = createSeedDatabase();
      saveDatabase(seed);
      return seed;
    }
    // Garantir novos campos caso faltem e atualizar endereço/contato oficial da loja
    parsed.programRules = { ...DEFAULT_PROGRAM_RULES, ...parsed.programRules };
    if (
      !parsed.store.endereco ||
      parsed.store.endereco.includes('Rua das Acácias')
    ) {
      parsed.store.endereco =
        'Av. São Sebastião, 4406 - Frei Higino, Parnaíba - PI, 64202-300';
    }
    if (
      !parsed.store.telefone ||
      parsed.store.telefone.includes('3482-1940')
    ) {
      parsed.store.telefone = '(86) 98802-1214';
    }
    if (
      !parsed.store.horario ||
      parsed.store.horario === 'Todos os dias, das 06h às 21h'
    ) {
      parsed.store.horario = 'Todos os dias, das 06h às 21h20';
    }
    // Migrar personagem de teste de Mariana Costa para Julyana Nunes
    for (const acc of parsed.accounts) {
      if (acc.email === 'mariana.costa@exemplo.com.br') {
        acc.email = 'julyana.nunes@exemplo.com.br';
      }
      if (acc.codigoIndicacao === 'MARIANA10') {
        acc.codigoIndicacao = 'JULYANA10';
      }
    }
    for (const mem of parsed.members) {
      if (mem.nome === 'Mariana Costa') {
        mem.nome = 'Julyana Nunes';
      }
    }
    // Remover antigos perfis não-titulares legados salvos no navegador
    const removedMemberIds = new Set(
      parsed.members.filter((m) => !m.isTitular).map((m) => m.memberId)
    );
    if (removedMemberIds.size > 0) {
      parsed.members = parsed.members.filter((m) => m.isTitular);
      parsed.lots = parsed.lots.filter((l) => !removedMemberIds.has(l.memberId));
      parsed.ledger = parsed.ledger.filter((l) => !removedMemberIds.has(l.memberId));
      parsed.sales = parsed.sales.filter((s) => !removedMemberIds.has(s.memberId));
      parsed.reservations = parsed.reservations.filter(
        (r) => !removedMemberIds.has(r.memberId)
      );
    }
    // Limpar textos legados de faixas antigas em dados já salvos no navegador
    for (const entry of parsed.ledger) {
      if (entry.description.includes('(20 base × 2 ')) {
        entry.description = 'Cupom CF-2026-0311 — R$ 100,00 (20 base × 2 Dia em Dobro)';
      }
    }
    for (const notif of parsed.notifications) {
      if (notif.notificationId === 'notif-seed-camp') {
        notif.message =
          'Clientes do Clube ganham pontos em dobro nas compras em dinheiro!';
      }
    }
    if (parsed.campaigns) {
      for (const camp of parsed.campaigns) {
        if (camp.campaignId === 'camp-seed-01') {
          camp.multiplicadorOuBonus = '2× pontos no dia de pontos em dobro';
        }
      }
    }
    const cleaned = runHousekeeping(parsed);
    saveDatabase(cleaned);
    return cleaned;
  } catch {
    const seed = createSeedDatabase();
    saveDatabase(seed);
    return seed;
  }
}

export function saveDatabase(db: AppDatabase): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignorar falhas de quota
  }
}

export function resetSeedData(): AppDatabase {
  const seed = createSeedDatabase();
  seed.appConfig.onboardingDone = true;
  saveDatabase(seed);
  return seed;
}

/**
 * Executa rotinas automáticas coerentes com a data efetiva:
 * 1) Expiração de lotes vencidos
 * 2) Expiração de reservas > reservaMinutos
 * 3) Crédito automático de bônus de aniversário do titular (se elegível)
 * 4) Geração de aviso de vencimento em 30 dias (se conta ativou lembreteValidade)
 */
export function runHousekeeping(inputDb: AppDatabase): AppDatabase {
  const db = cloneDb(inputDb);
  const now = getEffectiveNow(db);
  const nowIso = now.toISOString();

  // 1) Expirar lotes
  const expLots = expirarLotes({ lots: db.lots, ledger: db.ledger, now });
  db.lots = expLots.lots;
  db.ledger = expLots.ledger;

  // 2) Expirar reservas
  const expRes = expirarReserva({ reservations: db.reservations, now });
  db.reservations = expRes.reservations;

  // 3) Bônus de aniversário automático para titulares elegíveis
  db.members = db.members.map((member) => {
    if (!member.isTitular || member.removido) return member;
    const acc = db.accounts.find((a) => a.accountId === member.accountId && !a.excluida);
    if (!acc) return member;
    const bonus = creditarBonusAniversario({
      member,
      sales: db.sales,
      currentDebt: db.memberDebts[member.memberId] || 0,
      now,
      rules: db.programRules,
    });
    if (!bonus.eligible) return member;

    if (bonus.newLot) db.lots = [bonus.newLot, ...db.lots];
    db.memberDebts[member.memberId] = bonus.newDebt;
    db.ledger = [bonus.ledgerEntry, ...db.ledger];
    db.notifications = [
      {
        notificationId: `notif-bday-${member.memberId}-${now.getFullYear()}`,
        accountId: acc.accountId,
        memberId: member.memberId,
        title: `Feliz aniversário! +${db.programRules.bonusAniversarioPontos} pontos`,
        message: `Creditamos seu bônus anual de aniversário de ${db.programRules.bonusAniversarioPontos} pontos na sua conta.`,
        category: 'bonus',
        createdAtIso: nowIso,
        read: false,
      },
      ...db.notifications,
    ];
    return bonus.updatedMember;
  });

  // 4) Notificação de vencimento em 30 dias para contas com lembrete ativo
  for (const acc of db.accounts) {
    if (acc.excluida || !acc.notificacoes.lembreteValidade) continue;
    const members = db.members.filter((m) => m.accountId === acc.accountId && !m.removido);
    for (const mem of members) {
      const bal = saldoDoMembro({
        memberId: mem.memberId,
        lots: db.lots,
        reservations: db.reservations,
        debtPoints: db.memberDebts[mem.memberId] || 0,
        now,
        rules: db.programRules,
      });
      if (bal.expiringSoonPoints > 0 && bal.nextExpiryIso) {
        const dedupeKey = `exp-30d-${mem.memberId}-${bal.nextExpiryIso.slice(0, 10)}`;
        const alreadySent = db.notifications.some((n) => n.dedupeKey === dedupeKey);
        if (!alreadySent) {
          db.notifications = [
            {
              notificationId: `notif-${dedupeKey}`,
              accountId: acc.accountId,
              memberId: mem.memberId,
              title: 'Pontos próximos do vencimento',
              message: `${mem.nome.split(' ')[0]} tem ${bal.expiringSoonPoints} pontos que vencem nos próximos ${db.programRules.avisoVencimentoDias} dias.`,
              category: 'validade',
              createdAtIso: nowIso,
              read: false,
              dedupeKey,
            },
            ...db.notifications,
          ];
        }
      }
    }
  }

  return db;
}

function appendAudit(
  db: AppDatabase,
  entry: Omit<AuditLogEntry, 'auditId' | 'storeId' | 'timestampIso'>
): void {
  const nowIso = getEffectiveNow(db).toISOString();
  db.auditLogs = [
    {
      auditId: `aud-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      storeId: db.store.storeId,
      timestampIso: nowIso,
      ...entry,
    },
    ...db.auditLogs,
  ];
}

function addNotification(
  db: AppDatabase,
  notif: Omit<NotificationItem, 'notificationId' | 'createdAtIso' | 'read'>
): void {
  const nowIso = getEffectiveNow(db).toISOString();
  db.notifications = [
    {
      notificationId: `notif-${Date.now()}-${Math.floor(Math.random() * 9999)}`,
      createdAtIso: nowIso,
      read: false,
      ...notif,
    },
    ...db.notifications,
  ];
}

function resolveMemberByCodeOrId(db: AppDatabase, rawIdentifier: string): Member | null {
  const cleaned = rawIdentifier.trim();
  if (!cleaned) return null;

  // Suporta payload dinâmico SP-MEM:SP-1001-01:TOKEN
  let cardCode = cleaned;
  if (cleaned.toUpperCase().startsWith('SP-MEM:')) {
    const parts = cleaned.split(':');
    if (parts.length >= 2) cardCode = parts[1].trim();
  }

  const upper = cardCode.toUpperCase();
  const byCardOrId = db.members.find(
    (m) =>
      !m.removido &&
      (m.memberId.toUpperCase() === upper || m.codigoCartao.toUpperCase() === upper)
  );
  if (byCardOrId) return byCardOrId;

  // Também aceita CPF no PDV/caixa (sem expor o CPF completo na resposta/UI)
  const digits = normalizeDigits(cleaned);
  if (digits.length === 11) {
    const acc = db.accounts.find((a) => !a.excluida && a.cpfDigits === digits);
    if (acc) {
      return (
        db.members.find((m) => m.accountId === acc.accountId && m.isTitular && !m.removido) || null
      );
    }
  }
  return null;
}

export function findReservationByCode(db: AppDatabase, rawCode: string): Reservation | null {
  let cleaned = rawCode.trim().toUpperCase();
  if (cleaned.startsWith('SP-RES:')) {
    cleaned = cleaned.slice('SP-RES:'.length).trim();
  }
  return (
    db.reservations.find(
      (r) => r.code.toUpperCase() === cleaned || r.reservationId.toUpperCase() === cleaned
    ) || null
  );
}

/**
 * Autenticação do cliente (E-mail ou CPF + senha) com bloqueio após 5 tentativas falhas.
 */
export function loginCliente(
  dbInput: AppDatabase,
  cpfOrEmail: string,
  senha: string
): ServiceResult<{ db: AppDatabase; accountId: string; memberId: string }> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const raw = cpfOrEmail.trim();
  const isEmail = raw.includes('@');

  let acc: Account | undefined;
  if (isEmail) {
    const cleanEmail = raw.toLowerCase();
    acc = db.accounts.find((a) => a.email.toLowerCase() === cleanEmail && !a.excluida);
  } else {
    const digits = normalizeDigits(raw);
    if (!validarCPF(digits)) {
      return { ok: false, error: 'CPF inválido. Verifique os 11 dígitos ou informe seu e-mail.' };
    }
    acc = db.accounts.find((a) => a.cpfDigits === digits && !a.excluida);
  }

  if (!acc) {
    return { ok: false, error: 'Conta não encontrada para este e-mail ou CPF.' };
  }

  if (acc.bloqueadoAteIso && new Date(acc.bloqueadoAteIso).getTime() > now.getTime()) {
    const minsLeft = Math.ceil(
      (new Date(acc.bloqueadoAteIso).getTime() - now.getTime()) / 60_000
    );
    return {
      ok: false,
      error: `Conta bloqueada temporariamente após tentativas incorretas. Tente novamente em ${minsLeft} min.`,
    };
  }

  if (acc.senha !== senha) {
    acc.tentativasLoginFalhas += 1;
    if (acc.tentativasLoginFalhas >= db.programRules.maxTentativasLogin) {
      acc.bloqueadoAteIso = new Date(
        now.getTime() + db.programRules.bloqueioLoginMinutos * 60_000
      ).toISOString();
      acc.tentativasLoginFalhas = 0;
      saveDatabase(db);
      return {
        ok: false,
        error: `Muitas tentativas inválidas (${db.programRules.maxTentativasLogin}). Conta bloqueada por ${db.programRules.bloqueioLoginMinutos} minutos.`,
      };
    }
    const remaining = db.programRules.maxTentativasLogin - acc.tentativasLoginFalhas;
    saveDatabase(db);
    return {
      ok: false,
      error: `Senha incorreta. Restam ${remaining} tentativa(s) antes do bloqueio temporário.`,
    };
  }

  acc.tentativasLoginFalhas = 0;
  acc.bloqueadoAteIso = null;
  const titular = db.members.find((m) => m.accountId === acc.accountId && m.isTitular);
  if (!titular) {
    return { ok: false, error: 'Titular da conta não localizado.' };
  }
  saveDatabase(db);
  return {
    ok: true,
    data: { db, accountId: acc.accountId, memberId: titular.memberId },
  };
}

/**
 * Cadastro de novo titular (>= 18 anos, CPF válido, termos aceitos com versão e data, código de indicação opcional).
 * Sem bônus de boas-vindas.
 */
export function cadastrarCliente(
  dbInput: AppDatabase,
  payload: {
    nome: string;
    cpf: string;
    dataNascimento: string;
    telefone: string;
    email: string;
    senha: string;
    aceitouTermos: boolean;
    codigoIndicacao?: string;
  }
): ServiceResult<{ db: AppDatabase; accountId: string; memberId: string; verificationCode: string }> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const nowIso = now.toISOString();

  const nome = payload.nome.trim();
  const cpfDigits = normalizeDigits(payload.cpf);
  const email = payload.email.trim().toLowerCase();
  const telefone = payload.telefone.trim();

  if (nome.length < 3) {
    return { ok: false, error: 'Informe seu nome completo.' };
  }
  if (!validarCPF(cpfDigits)) {
    return { ok: false, error: 'CPF inválido. Confira os dígitos informados.' };
  }
  if (!ehMaiorDeIdade(payload.dataNascimento, now)) {
    return {
      ok: false,
      error:
        'O cadastro no Clube Senhor Pão é destinado a maiores de 18 anos com CPF válido.',
    };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Informe um e-mail válido.' };
  }
  if (normalizeDigits(telefone).length < 10) {
    return { ok: false, error: 'Informe um telefone válido com DDD.' };
  }
  if (payload.senha.length < 6) {
    return { ok: false, error: 'A senha deve ter pelo menos 6 caracteres.' };
  }
  if (!payload.aceitouTermos) {
    return { ok: false, error: 'Você precisa aceitar os Termos de Uso e Política de Privacidade.' };
  }

  if (db.accounts.some((a) => !a.excluida && a.cpfDigits === cpfDigits)) {
    return { ok: false, error: 'Já existe uma conta cadastrada com este CPF.' };
  }
  if (db.accounts.some((a) => !a.excluida && a.email.toLowerCase() === email)) {
    return { ok: false, error: 'Já existe uma conta cadastrada com este e-mail.' };
  }

  let indicadoPorAccountId: string | null = null;
  const refInput = (payload.codigoIndicacao || '').trim().toUpperCase();
  if (refInput) {
    const referrer = db.accounts.find(
      (a) => !a.excluida && a.codigoIndicacao.toUpperCase() === refInput
    );
    if (!referrer) {
      return { ok: false, error: 'Código de indicação não encontrado.' };
    }
    const selfCheck = validarAutoIndicacao({
      referrerAccount: referrer,
      newCpfDigits: cpfDigits,
      newEmail: email,
      newPhone: telefone,
    });
    if (!selfCheck.ok) {
      return { ok: false, error: selfCheck.error };
    }
    indicadoPorAccountId = referrer.accountId;
  }

  const accountId = `acc-${Date.now()}`;
  const memberId = `mem-${Date.now()}`;
  const firstWord = nome
    .split(/\s+/)[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 6);
  const randSuffix = String(Math.floor(10 + Math.random() * 89));
  const codigoIndicacao = `${firstWord || 'PAO'}${randSuffix}`;
  const codigoCartao = generateUniqueCardCode(db.members.map((m) => m.codigoCartao));
  const verificationCode = String(Math.floor(100000 + Math.random() * 900000));

  const newAccount: Account = {
    accountId,
    storeId: db.store.storeId,
    cpfDigits,
    email,
    emailVerificado: false,
    codigoVerificacaoEmail: verificationCode,
    telefone,
    senha: payload.senha,
    codigoIndicacao,
    indicadoPorAccountId,
    indicacaoBonificada: false,
    termosAceitosVersao: db.programRules.versaoTermosAtual,
    termosAceitosEmIso: nowIso,
    notificacoes: {
      pontosAcumulados: true,
      campanhas: true,
      lembreteValidade: true,
    },
    biometriaAtiva: false,
    dispositivos: [
      {
        id: `dev-${Date.now()}`,
        nome: 'Navegador atual',
        plataforma: 'Web',
        ultimoAcessoIso: nowIso,
        atual: true,
      },
    ],
    tentativasLoginFalhas: 0,
    bloqueadoAteIso: null,
    criadoEmIso: nowIso,
    excluida: false,
  };

  const newMember: Member = {
    memberId,
    accountId,
    storeId: db.store.storeId,
    isTitular: true,
    nome,
    dataNascimento: payload.dataNascimento,
    codigoCartao,
    brindeAniversarioUsadoAnos: [],
    bonusAniversarioCreditadoAnos: [],
    criadoEmIso: nowIso,
  };

  db.accounts.push(newAccount);
  db.members.push(newMember);
  addNotification(db, {
    accountId,
    memberId,
    title: 'Bem-vindo ao Clube Senhor Pão!',
    message: `Apresente seu Código de Barras no caixa a cada compra. A cada ${formatBRL(
      db.programRules.reaisPorPonto
    )} em dinheiro você ganha 1 ponto.`,
    category: 'sistema',
  });

  saveDatabase(db);
  return { ok: true, data: { db, accountId, memberId, verificationCode } };
}

export function verificarEmailConta(
  dbInput: AppDatabase,
  accountId: string,
  codigo: string
): ServiceResult<AppDatabase> {
  const db = cloneDb(dbInput);
  const acc = db.accounts.find((a) => a.accountId === accountId);
  if (!acc) return { ok: false, error: 'Conta não encontrada.' };
  if (acc.codigoVerificacaoEmail && codigo.trim() !== acc.codigoVerificacaoEmail) {
    return { ok: false, error: 'Código de verificação incorreto.' };
  }
  acc.emailVerificado = true;
  acc.codigoVerificacaoEmail = undefined;
  saveDatabase(db);
  return { ok: true, data: db };
}

export function recuperarSenhaSimulada(
  dbInput: AppDatabase,
  cpfOrEmail: string,
  novaSenha: string
): ServiceResult<AppDatabase> {
  const db = cloneDb(dbInput);
  const cleaned = cpfOrEmail.trim().toLowerCase();
  const digits = normalizeDigits(cleaned);
  const acc = db.accounts.find(
    (a) => !a.excluida && (a.email.toLowerCase() === cleaned || (digits.length === 11 && a.cpfDigits === digits))
  );
  if (!acc) return { ok: false, error: 'Nenhuma conta localizada com este CPF ou e-mail.' };
  if (novaSenha.length < 6) {
    return { ok: false, error: 'A nova senha deve ter pelo menos 6 caracteres.' };
  }
  acc.senha = novaSenha;
  acc.tentativasLoginFalhas = 0;
  acc.bloqueadoAteIso = null;
  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * RPC: lancarCompra (idempotente por cupomFiscal).
 * Trata acúmulo em dinheiro (parte paga em pontos não gera pontos),
 * dia de pontos em dobro, quitação de dívida de estorno e bônus de indicação.
 */
export function lancarCompra(
  dbInput: AppDatabase,
  params: {
    cupomFiscal: string;
    memberIdentifier: string;
    totalReais: number;
    pointsPaidReais?: number;
    pointsUsed?: number;
    reservationId?: string;
    staff?: StaffUser;
  }
): ServiceResult<{
  db: AppDatabase;
  sale: SaleRecord;
  pointsEarned: number;
  doubleDayApplied: boolean;
  referralTriggered: boolean;
}> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const nowIso = now.toISOString();

  const cupom = params.cupomFiscal.trim().toUpperCase();
  if (!cupom) {
    return { ok: false, error: 'Informe o número do cupom fiscal.' };
  }
  if (isCupomFiscalDuplicado(db.sales, cupom)) {
    return {
      ok: false,
      error: `Cupom fiscal ${cupom} já foi lançado anteriormente (idempotência). Nenhum ponto duplicado.`,
    };
  }

  const member = resolveMemberByCodeOrId(db, params.memberIdentifier);
  if (!member) {
    return { ok: false, error: 'Cliente/membro não encontrado. Verifique o código de barras ou código do cartão.' };
  }

  const account = db.accounts.find((a) => a.accountId === member.accountId && !a.excluida);
  if (!account) {
    return { ok: false, error: 'Conta do cliente inativa ou excluída.' };
  }

  const totalReais = Number(params.totalReais);
  const pointsPaidReais = Math.max(0, Number(params.pointsPaidReais || 0));
  if (!Number.isFinite(totalReais) || totalReais <= 0) {
    return { ok: false, error: 'Valor total da compra inválido.' };
  }
  if (pointsPaidReais > totalReais) {
    return { ok: false, error: 'Valor pago em pontos não pode ser maior que o total da compra.' };
  }

  const cashPaidReais = Number((totalReais - pointsPaidReais).toFixed(2));
  const calc = calcularPontos({
    valorPagoDinheiro: cashPaidReais,
    purchaseDate: now,
    rules: db.programRules,
  });

  const saleId = `sale-${Date.now()}-${Math.floor(Math.random() * 999)}`;
  const sale: SaleRecord = {
    saleId,
    storeId: db.store.storeId,
    cupomFiscal: cupom,
    memberId: member.memberId,
    totalReais,
    cashPaidReais,
    pointsPaidReais,
    pointsUsed: params.pointsUsed || Math.round(pointsPaidReais / db.programRules.valorPontoReais),
    pointsEarned: calc.finalPoints,
    doubleDayApplied: calc.doubleDayApplied,
    reservationId: params.reservationId,
    createdAtIso: nowIso,
    attendantId: params.staff?.staffId,
    attendantName: params.staff?.nome,
    reversed: false,
  };

  db.sales = [sale, ...db.sales];

  if (calc.finalPoints > 0) {
    const credit = creditarPontosComAbatimentoDivida({
      memberId: member.memberId,
      storeId: db.store.storeId,
      points: calc.finalPoints,
      sourceType: 'acumulo',
      sourceSaleId: saleId,
      nowIso,
      rules: db.programRules,
      currentDebt: db.memberDebts[member.memberId] || 0,
      lotId: `lot-${saleId}`,
    });
    db.memberDebts[member.memberId] = credit.newDebt;
    if (credit.newLot) db.lots = [credit.newLot, ...db.lots];

    const entry: LedgerEntry = {
      entryId: `led-${saleId}`,
      memberId: member.memberId,
      storeId: db.store.storeId,
      type: 'acumulo',
      pointsDelta: calc.finalPoints,
      title: calc.doubleDayApplied
        ? 'Compra em Dia de Pontos em Dobro'
        : 'Compra na Padaria Senhor Pão',
      description: `Cupom ${cupom} — ${formatBRL(cashPaidReais)} em dinheiro${
        pointsPaidReais > 0 ? ` (+ ${formatBRL(pointsPaidReais)} em pontos)` : ''
      }${credit.debtPaid > 0 ? ` • ${credit.debtPaid} pts quitaram estorno anterior` : ''}`,
      createdAtIso: nowIso,
      saleId,
      cupomFiscal: cupom,
      purchaseTotalReais: totalReais,
      cashPaidReais,
      pointsPaidReais,
      doubleDayApplied: calc.doubleDayApplied,
      attendantId: params.staff?.staffId,
      attendantName: params.staff?.nome,
    };
    db.ledger = [entry, ...db.ledger];

    if (account.notificacoes.pontosAcumulados) {
      addNotification(db, {
        accountId: account.accountId,
        memberId: member.memberId,
        title: `+${calc.finalPoints} pontos acumulados`,
        message: `${member.nome.split(' ')[0]} ganhou ${calc.finalPoints} pts na compra ${cupom} (${formatBRL(
          totalReais
        )}).`,
        category: 'pontos',
      });
    }
  }

  // Verificar bônus de indicação (primeira compra >= mínimo do indicado)
  let referralTriggered = false;
  if (account.indicadoPorAccountId && !account.indicacaoBonificada) {
    const referrerAcc = db.accounts.find(
      (a) => a.accountId === account.indicadoPorAccountId && !a.excluida
    );
    const referrerTitular = referrerAcc
      ? db.members.find((m) => m.accountId === referrerAcc.accountId && m.isTitular && !m.removido)
      : null;
    const referredTitular = db.members.find(
      (m) => m.accountId === account.accountId && m.isTitular && !m.removido
    );
    if (referrerAcc && referrerTitular && referredTitular) {
      const refResult = registrarIndicacao({
        referredAccount: account,
        referredTitular,
        referrerAccount: referrerAcc,
        referrerTitular,
        firstPurchaseTotalReais: totalReais,
        debts: db.memberDebts,
        now,
        rules: db.programRules,
      });
      if (refResult.triggered) {
        referralTriggered = true;
        account.indicacaoBonificada = true;
        db.lots = [...refResult.lots, ...db.lots];
        db.ledger = [...refResult.ledgerEntries, ...db.ledger];
        db.memberDebts = refResult.updatedDebts;

        addNotification(db, {
          accountId: account.accountId,
          memberId: referredTitular.memberId,
          title: `+${db.programRules.bonusIndicacaoPontos} pontos de indicação!`,
          message: 'Sua primeira compra qualificou o bônus de indicação para você e quem indicou.',
          category: 'bonus',
        });
        addNotification(db, {
          accountId: referrerAcc.accountId,
          memberId: referrerTitular.memberId,
          title: `+${db.programRules.bonusIndicacaoPontos} pontos por indicação!`,
          message: `${referredTitular.nome.split(' ')[0]} fez a primeira compra qualificada.`,
          category: 'bonus',
        });
      }
    }
  }

  if (params.staff) {
    appendAudit(db, {
      actorType: params.staff.role,
      actorId: params.staff.staffId,
      actorName: params.staff.nome,
      action: 'lancar_compra',
      targetDescription: `Cupom ${cupom} (${formatBRL(totalReais)}, +${calc.finalPoints} pts) — ${
        member.nome
      } (${mascararCPF(account.cpfDigits)})`,
    });
  }

  saveDatabase(db);
  return {
    ok: true,
    data: {
      db,
      sale,
      pointsEarned: calc.finalPoints,
      doubleDayApplied: calc.doubleDayApplied,
      referralTriggered,
    },
  };
}

/**
 * RPC: reservarResgate
 */
export function reservarResgateService(
  dbInput: AppDatabase,
  memberId: string,
  pointsToReserve: number,
  estimatedPurchaseReais?: number
): ServiceResult<{ db: AppDatabase; reservation: Reservation }> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const member = db.members.find((m) => m.memberId === memberId && !m.removido);
  if (!member) return { ok: false, error: 'Membro não encontrado.' };

  const res = reservarResgateDomain({
    member,
    pointsToReserve,
    estimatedPurchaseReais,
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[member.memberId] || 0,
    now,
    rules: db.programRules,
  });

  if (!res.ok) return { ok: false, error: res.error };

  db.reservations = [res.reservation, ...db.reservations];
  saveDatabase(db);
  return { ok: true, data: { db, reservation: res.reservation } };
}

/**
 * RPC: cancelarReserva
 */
export function cancelarReservaService(
  dbInput: AppDatabase,
  reservationId: string
): ServiceResult<AppDatabase> {
  const db = runHousekeeping(dbInput);
  const res = db.reservations.find((r) => r.reservationId === reservationId);
  if (!res) return { ok: false, error: 'Reserva não encontrada.' };
  if (res.status !== 'ativa') {
    return { ok: false, error: 'Somente reservas ativas podem ser canceladas.' };
  }
  res.status = 'cancelada';
  res.cancelledAtIso = getEffectiveNow(db).toISOString();
  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * RPC: confirmarResgate (atendente no caixa informa o valor total da compra)
 */
export function confirmarResgateService(
  dbInput: AppDatabase,
  params: {
    reservationCode: string;
    purchaseTotalReais: number;
    cupomFiscal?: string;
    staff: StaffUser;
  }
): ServiceResult<{
  db: AppDatabase;
  reservation: Reservation;
  pointsEarnedOnRemainder: number;
}> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const reservation = findReservationByCode(db, params.reservationCode);
  if (!reservation) {
    return { ok: false, error: 'Código de reserva não encontrado.' };
  }

  const member = db.members.find((m) => m.memberId === reservation.memberId);
  const account = member
    ? db.accounts.find((a) => a.accountId === member.accountId)
    : undefined;

  const cupom = (params.cupomFiscal || `CF-RES-${Date.now().toString().slice(-5)}`)
    .trim()
    .toUpperCase();
  if (isCupomFiscalDuplicado(db.sales, cupom)) {
    return { ok: false, error: `Cupom fiscal ${cupom} já utilizado.` };
  }

  const saleId = `sale-res-${Date.now()}`;
  const confirmed = confirmarResgateDomain({
    reservation,
    purchaseTotalReais: params.purchaseTotalReais,
    lots: db.lots,
    now,
    rules: db.programRules,
    staffId: params.staff.staffId,
    staffName: params.staff.nome,
    saleId,
    cupomFiscal: cupom,
  });

  if (!confirmed.ok) return { ok: false, error: confirmed.error };

  db.lots = confirmed.lots;
  db.reservations = db.reservations.map((r) =>
    r.reservationId === reservation.reservationId ? confirmed.updatedReservation : r
  );
  db.ledger = [confirmed.ledgerEntry, ...db.ledger];

  // Registrar venda mista: o restante pago em dinheiro gera pontos normalmente
  const discountReais = confirmed.updatedReservation.discountReais;
  const cashPaid = Math.max(0, Number((params.purchaseTotalReais - discountReais).toFixed(2)));
  let pointsEarnedOnRemainder = 0;

  if (member && account) {
    const calc = calcularPontos({
      valorPagoDinheiro: cashPaid,
      purchaseDate: now,
      rules: db.programRules,
    });
    pointsEarnedOnRemainder = calc.finalPoints;

    const sale: SaleRecord = {
      saleId,
      storeId: db.store.storeId,
      cupomFiscal: cupom,
      memberId: member.memberId,
      totalReais: params.purchaseTotalReais,
      cashPaidReais: cashPaid,
      pointsPaidReais: discountReais,
      pointsUsed: reservation.pointsReserved,
      pointsEarned: calc.finalPoints,
      doubleDayApplied: calc.doubleDayApplied,
      reservationId: reservation.reservationId,
      createdAtIso: now.toISOString(),
      attendantId: params.staff.staffId,
      attendantName: params.staff.nome,
      reversed: false,
    };
    db.sales = [sale, ...db.sales];

    if (calc.finalPoints > 0) {
      const credit = creditarPontosComAbatimentoDivida({
        memberId: member.memberId,
        storeId: db.store.storeId,
        points: calc.finalPoints,
        sourceType: 'acumulo',
        sourceSaleId: saleId,
        nowIso: now.toISOString(),
        rules: db.programRules,
        currentDebt: db.memberDebts[member.memberId] || 0,
        lotId: `lot-${saleId}`,
      });
      db.memberDebts[member.memberId] = credit.newDebt;
      if (credit.newLot) db.lots = [credit.newLot, ...db.lots];
      db.ledger = [
        {
          entryId: `led-earn-${saleId}`,
          memberId: member.memberId,
          storeId: db.store.storeId,
          type: 'acumulo',
          pointsDelta: calc.finalPoints,
          title: calc.doubleDayApplied
            ? 'Compra mista (Dia em Dobro)'
            : 'Compra mista na Padaria',
          description: `Cupom ${cupom} — ${formatBRL(cashPaid)} em dinheiro (+ ${formatBRL(
            discountReais
          )} em pontos)`,
          createdAtIso: now.toISOString(),
          saleId,
          cupomFiscal: cupom,
          purchaseTotalReais: params.purchaseTotalReais,
          cashPaidReais: cashPaid,
          pointsPaidReais: discountReais,
          doubleDayApplied: calc.doubleDayApplied,
          attendantId: params.staff.staffId,
          attendantName: params.staff.nome,
        },
        ...db.ledger,
      ];
    }

    addNotification(db, {
      accountId: account.accountId,
      memberId: member.memberId,
      title: `Resgate de ${reservation.pointsReserved} pts confirmado`,
      message: `Desconto de ${formatBRL(discountReais)} aplicado no caixa${
        pointsEarnedOnRemainder > 0 ? ` e +${pointsEarnedOnRemainder} pts pelo restante pago em dinheiro.` : '.'
      }`,
      category: 'resgate',
    });

    appendAudit(db, {
      actorType: params.staff.role,
      actorId: params.staff.staffId,
      actorName: params.staff.nome,
      action: 'confirmar_resgate',
      targetDescription: `Reserva ${reservation.code} (${reservation.pointsReserved} pts / ${formatBRL(
        discountReais
      )}) — ${member.nome} (${mascararCPF(account.cpfDigits)})`,
    });
  }

  saveDatabase(db);
  return {
    ok: true,
    data: {
      db,
      reservation: confirmed.updatedReservation,
      pointsEarnedOnRemainder,
    },
  };
}

/**
 * RPC: estornarVenda
 */
export function estornarVendaService(
  dbInput: AppDatabase,
  params: {
    cupomOrSaleId: string;
    reason: string;
    actor: { type: StaffRole | 'sistema'; id: string; name: string };
  }
): ServiceResult<{ db: AppDatabase; sale: SaleRecord; newDebt: number }> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const key = params.cupomOrSaleId.trim().toUpperCase();
  const sale = db.sales.find(
    (s) => s.cupomFiscal.toUpperCase() === key || s.saleId.toUpperCase() === key
  );
  if (!sale) return { ok: false, error: 'Venda / cupom fiscal não localizado.' };

  const est = estornarVendaDomain({
    sale,
    reason: params.reason,
    lots: db.lots,
    currentDebt: db.memberDebts[sale.memberId] || 0,
    now,
    rules: db.programRules,
    staffId: params.actor.id,
    staffName: params.actor.name,
  });

  if (!est.ok) return { ok: false, error: est.error };

  db.lots = est.lots;
  db.memberDebts[sale.memberId] = est.newDebt;
  db.sales = db.sales.map((s) => (s.saleId === sale.saleId ? est.updatedSale : s));
  db.ledger = [...est.ledgerEntries, ...db.ledger];

  const member = db.members.find((m) => m.memberId === sale.memberId);
  const account = member
    ? db.accounts.find((a) => a.accountId === member.accountId)
    : undefined;

  if (member && account) {
    addNotification(db, {
      accountId: account.accountId,
      memberId: member.memberId,
      title: `Estorno do cupom ${sale.cupomFiscal}`,
      message: `Motivo: ${params.reason}.${
        est.newDebt > 0 ? ` Saldo negativo atual: -${est.newDebt} pts.` : ''
      }`,
      category: 'pontos',
    });

    appendAudit(db, {
      actorType: params.actor.type,
      actorId: params.actor.id,
      actorName: params.actor.name,
      action: 'estorno_venda',
      targetDescription: `Cupom ${sale.cupomFiscal} — ${member.nome} (${mascararCPF(
        account.cpfDigits
      )})`,
      reason: params.reason.trim(),
    });
  }

  saveDatabase(db);
  return { ok: true, data: { db, sale: est.updatedSale, newDebt: est.newDebt } };
}

/**
 * RPC: confirmarBrindeAniversario (uso único no ano no mês do aniversário)
 */
export function confirmarBrindeAniversarioService(
  dbInput: AppDatabase,
  memberId: string,
  staff: StaffUser
): ServiceResult<AppDatabase> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const member = db.members.find((m) => m.memberId === memberId && !m.removido);
  if (!member) return { ok: false, error: 'Membro não encontrado.' };

  if (!podeUsarBrindeAniversario({ member, now })) {
    return {
      ok: false,
      error:
        'Brinde de aniversário indisponível (disponível no mês do aniversário, 1× por ano).',
    };
  }

  member.brindeAniversarioUsadoAnos.push(now.getFullYear());
  const acc = db.accounts.find((a) => a.accountId === member.accountId);
  if (acc) {
    addNotification(db, {
      accountId: acc.accountId,
      memberId: member.memberId,
      title: 'Brinde de aniversário retirado!',
      message: `${db.programRules.brindeAniversarioNome} confirmado no caixa por ${staff.nome}.`,
      category: 'bonus',
    });
    appendAudit(db, {
      actorType: staff.role,
      actorId: staff.staffId,
      actorName: staff.nome,
      action: 'confirmar_brinde_aniversario',
      targetDescription: `${db.programRules.brindeAniversarioNome} — ${member.nome} (${mascararCPF(
        acc.cpfDigits
      )})`,
    });
  }

  saveDatabase(db);
  return { ok: true, data: db };
}

export function atualizarPerfilCliente(
  dbInput: AppDatabase,
  params: {
    accountId: string;
    nomeTitular: string;
    telefone: string;
    email: string;
    notificacoes?: NotificationPrefs;
    avatarUrl?: string | null;
  }
): ServiceResult<AppDatabase> {
  const db = cloneDb(dbInput);
  const acc = db.accounts.find((a) => a.accountId === params.accountId && !a.excluida);
  const titular = db.members.find((m) => m.accountId === params.accountId && m.isTitular);
  if (!acc || !titular) return { ok: false, error: 'Conta não encontrada.' };

  if (params.nomeTitular.trim().length < 3) {
    return { ok: false, error: 'Nome deve ter pelo menos 3 caracteres.' };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(params.email.trim())) {
    return { ok: false, error: 'E-mail inválido.' };
  }

  titular.nome = params.nomeTitular.trim();
  if (params.avatarUrl !== undefined) {
    titular.avatarUrl = params.avatarUrl || undefined;
  }
  acc.telefone = params.telefone.trim();
  acc.email = params.email.trim().toLowerCase();
  if (params.notificacoes) acc.notificacoes = { ...params.notificacoes };

  saveDatabase(db);
  return { ok: true, data: db };
}

export function alterarSenhaCliente(
  dbInput: AppDatabase,
  accountId: string,
  senhaAtual: string,
  novaSenha: string
): ServiceResult<AppDatabase> {
  const db = cloneDb(dbInput);
  const acc = db.accounts.find((a) => a.accountId === accountId && !a.excluida);
  if (!acc) return { ok: false, error: 'Conta não encontrada.' };
  if (acc.senha !== senhaAtual) return { ok: false, error: 'Senha atual incorreta.' };
  if (novaSenha.length < 6) {
    return { ok: false, error: 'A nova senha deve ter no mínimo 6 caracteres.' };
  }
  acc.senha = novaSenha;
  saveDatabase(db);
  return { ok: true, data: db };
}

export function alternarBiometria(
  dbInput: AppDatabase,
  accountId: string,
  ativo: boolean
): AppDatabase {
  const db = cloneDb(dbInput);
  const acc = db.accounts.find((a) => a.accountId === accountId);
  if (acc) acc.biometriaAtiva = ativo;
  saveDatabase(db);
  return db;
}

export function removerDispositivo(
  dbInput: AppDatabase,
  accountId: string,
  deviceId: string
): AppDatabase {
  const db = cloneDb(dbInput);
  const acc = db.accounts.find((a) => a.accountId === accountId);
  if (acc) {
    acc.dispositivos = acc.dispositivos.filter((d) => d.id !== deviceId || d.atual);
  }
  saveDatabase(db);
  return db;
}

export function marcarTodasNotificacoesLidas(
  dbInput: AppDatabase,
  accountId: string
): AppDatabase {
  const db = cloneDb(dbInput);
  db.notifications = db.notifications.map((n) =>
    n.accountId === accountId ? { ...n, read: true } : n
  );
  saveDatabase(db);
  return db;
}

/**
 * LGPD: exportarMeusDados (JSON completo do titular, CPF sempre mascarado).
 */
export function exportarMeusDados(db: AppDatabase, accountId: string): Record<string, unknown> | null {
  const acc = db.accounts.find((a) => a.accountId === accountId);
  if (!acc) return null;
  const members = db.members.filter((m) => m.accountId === accountId);
  const memberIds = new Set(members.map((m) => m.memberId));

  return {
    exportadoEm: getEffectiveNow(db).toISOString(),
    loja: db.store.nome,
    conta: {
      accountId: acc.accountId,
      cpf: mascararCPF(acc.cpfDigits),
      email: acc.email,
      telefone: acc.telefone,
      codigoIndicacao: acc.codigoIndicacao,
      termosAceitosVersao: acc.termosAceitosVersao,
      termosAceitosEm: acc.termosAceitosEmIso,
      notificacoes: acc.notificacoes,
    },
    membros: members.map((m) => ({
      memberId: m.memberId,
      tipo: 'titular',
      nome: m.nome,
      dataNascimento: m.dataNascimento,
      codigoCartao: m.codigoCartao,
      removido: Boolean(m.removido),
    })),
    lotes: db.lots.filter((l) => memberIds.has(l.memberId)),
    extrato: db.ledger.filter((l) => memberIds.has(l.memberId)),
    reservas: db.reservations.filter((r) => memberIds.has(r.memberId)),
  };
}

/**
 * LGPD: excluirConta (anonimiza dados do titular).
 */
export function excluirConta(dbInput: AppDatabase, accountId: string): ServiceResult<AppDatabase> {
  const db = cloneDb(dbInput);
  const nowIso = getEffectiveNow(db).toISOString();
  const acc = db.accounts.find((a) => a.accountId === accountId && !a.excluida);
  if (!acc) return { ok: false, error: 'Conta não encontrada.' };

  const maskedBefore = mascararCPF(acc.cpfDigits);
  acc.excluida = true;
  acc.excluidaEmIso = nowIso;
  acc.cpfDigits = '00000000000';
  acc.email = `anonimizado-${acc.accountId}@excluido.local`;
  acc.telefone = '(00) 00000-0000';
  acc.senha = '';

  db.members = db.members.map((m) =>
    m.accountId === accountId
      ? {
          ...m,
          nome: 'Titular Anonimizado',
          dataNascimento: '1900-01-01',
          removido: true,
        }
      : m
  );

  appendAudit(db, {
    actorType: 'cliente',
    actorId: accountId,
    actorName: 'Titular',
    action: 'excluir_conta_lgpd',
    targetDescription: `Conta ${maskedBefore} anonimizada via LGPD`,
  });

  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * Autenticação de equipe (atendente, gerente, admin).
 */
export function loginEquipe(
  db: AppDatabase,
  login: string,
  senha: string,
  allowedRoles: StaffRole[]
): ServiceResult<StaffUser> {
  const user = db.staff.find(
    (s) => s.login.trim().toLowerCase() === login.trim().toLowerCase() && s.senha === senha
  );
  if (!user) return { ok: false, error: 'Login ou senha da equipe inválidos.' };
  if (!user.ativo) return { ok: false, error: 'Usuário desativado. Contate o administrador.' };
  if (!allowedRoles.includes(user.role)) {
    return { ok: false, error: 'Seu perfil não tem permissão para acessar esta área.' };
  }
  return { ok: true, data: user };
}

/**
 * Admin: atualizar regras do programa (somente admin; gerente não pode).
 */
export function atualizarRegras(
  dbInput: AppDatabase,
  rules: ProgramRules,
  staff: StaffUser
): ServiceResult<AppDatabase> {
  if (staff.role !== 'admin') {
    return { ok: false, error: 'Apenas administradores podem alterar as regras do programa.' };
  }
  if (rules.reaisPorPonto <= 0 || rules.valorPontoReais <= 0) {
    return { ok: false, error: 'Valores de acúmulo e ponto devem ser maiores que zero.' };
  }
  if (rules.resgateTetoPercentual <= 0 || rules.resgateTetoPercentual > 100) {
    return { ok: false, error: 'O teto de resgate deve estar entre 1% e 100%.' };
  }

  const db = cloneDb(dbInput);
  db.programRules = { ...rules };
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'atualizar_regras',
    targetDescription: `Regras atualizadas: R$ ${rules.reaisPorPonto}/pt, R$ ${rules.valorPontoReais.toFixed(
      2
    )}/pt, dobro dia ${rules.diaPontosDobro}`,
  });

  const refreshed = runHousekeeping(db);
  saveDatabase(refreshed);
  return { ok: true, data: refreshed };
}

export function atualizarLoja(
  dbInput: AppDatabase,
  store: StoreInfo,
  staff: StaffUser
): ServiceResult<AppDatabase> {
  if (staff.role !== 'admin' && staff.role !== 'gerente') {
    return { ok: false, error: 'Sem permissão para editar dados da loja.' };
  }
  const db = cloneDb(dbInput);
  db.store = { ...store, storeId: db.store.storeId };
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'atualizar_loja',
    targetDescription: `Dados da loja ${store.nome} atualizados`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

export function criarAtendente(
  dbInput: AppDatabase,
  payload: { nome: string; login: string; senha: string; role: StaffRole },
  staff: StaffUser
): ServiceResult<AppDatabase> {
  if (staff.role !== 'admin' && staff.role !== 'gerente') {
    return { ok: false, error: 'Sem permissão para criar usuários.' };
  }
  if (staff.role === 'gerente' && payload.role === 'admin') {
    return { ok: false, error: 'Gerente não pode criar usuário administrador.' };
  }
  const db = cloneDb(dbInput);
  const cleanLogin = payload.login.trim().toLowerCase();
  if (payload.nome.trim().length < 2 || cleanLogin.length < 3) {
    return { ok: false, error: 'Preencha nome (mín. 2) e login (mín. 3 caracteres).' };
  }
  const pwdCheck = validateStrongStaffPassword(payload.senha);
  if (!pwdCheck.valid) {
    return { ok: false, error: pwdCheck.error || 'Senha fraca.' };
  }
  if (db.staff.some((s) => s.login.toLowerCase() === cleanLogin)) {
    return { ok: false, error: 'Já existe um usuário com este login.' };
  }
  db.staff.push({
    staffId: `staff-${Date.now()}`,
    storeId: db.store.storeId,
    nome: payload.nome.trim(),
    login: cleanLogin,
    senha: payload.senha,
    role: payload.role,
    ativo: true,
    criadoEmIso: getEffectiveNow(db).toISOString(),
  });
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'criar_equipe',
    targetDescription: `Novo ${payload.role}: ${payload.nome.trim()} (${cleanLogin})`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

export function alternarAtivoEquipe(
  dbInput: AppDatabase,
  targetStaffId: string,
  staff: StaffUser
): ServiceResult<AppDatabase> {
  const db = cloneDb(dbInput);
  const target = db.staff.find((s) => s.staffId === targetStaffId);
  if (!target) return { ok: false, error: 'Usuário não encontrado.' };
  if (target.staffId === staff.staffId) {
    return { ok: false, error: 'Você não pode desativar o próprio acesso.' };
  }
  if (staff.role === 'gerente' && target.role === 'admin') {
    return { ok: false, error: 'Gerente não pode alterar um administrador.' };
  }
  target.ativo = !target.ativo;
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: target.ativo ? 'ativar_equipe' : 'desativar_equipe',
    targetDescription: `${target.nome} (${target.role})`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * Ajuste manual de pontos (sempre via lote + livro-razão + auditoria com motivo obrigatório).
 */
export function ajustarSaldoManual(
  dbInput: AppDatabase,
  params: {
    memberId: string;
    pointsDelta: number;
    reason: string;
    staff: StaffUser;
  }
): ServiceResult<AppDatabase> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const nowIso = now.toISOString();
  const reason = params.reason.trim();
  const delta = Math.trunc(params.pointsDelta);

  if (reason.length < 4) {
    return { ok: false, error: 'Informe um motivo detalhado para o ajuste manual.' };
  }
  if (delta === 0) {
    return { ok: false, error: 'Informe um valor de pontos diferente de zero.' };
  }

  const member = db.members.find((m) => m.memberId === params.memberId);
  if (!member) return { ok: false, error: 'Membro não encontrado.' };
  const acc = db.accounts.find((a) => a.accountId === member.accountId);

  if (delta > 0) {
    const res = creditarPontosComAbatimentoDivida({
      memberId: member.memberId,
      storeId: db.store.storeId,
      points: delta,
      sourceType: 'ajuste_manual',
      nowIso,
      rules: db.programRules,
      currentDebt: db.memberDebts[member.memberId] || 0,
      lotId: `lot-adj-${Date.now()}`,
    });
    db.memberDebts[member.memberId] = res.newDebt;
    if (res.newLot) db.lots = [res.newLot, ...db.lots];
  } else {
    const abs = Math.abs(delta);
    // Consome FIFO ou adiciona dívida
    let remaining = abs;
    const nowMs = now.getTime();
    const activeLots = db.lots
      .filter(
        (l) =>
          l.memberId === member.memberId &&
          !l.expired &&
          l.remainingPoints > 0 &&
          new Date(l.expiresAtIso).getTime() > nowMs
      )
      .sort((a, b) => new Date(a.expiresAtIso).getTime() - new Date(b.expiresAtIso).getTime());

    for (const lot of activeLots) {
      if (remaining <= 0) break;
      const take = Math.min(lot.remainingPoints, remaining);
      lot.remainingPoints -= take;
      remaining -= take;
    }
    if (remaining > 0) {
      db.memberDebts[member.memberId] = (db.memberDebts[member.memberId] || 0) + remaining;
    }
  }

  db.ledger = [
    {
      entryId: `led-adj-${Date.now()}`,
      memberId: member.memberId,
      storeId: db.store.storeId,
      type: 'ajuste_manual',
      pointsDelta: delta,
      title: delta > 0 ? 'Ajuste manual (crédito)' : 'Ajuste manual (débito)',
      description: `Motivo: ${reason}`,
      createdAtIso: nowIso,
      attendantId: params.staff.staffId,
      attendantName: params.staff.nome,
      reason,
    },
    ...db.ledger,
  ];

  appendAudit(db, {
    actorType: params.staff.role,
    actorId: params.staff.staffId,
    actorName: params.staff.nome,
    action: 'ajuste_manual_saldo',
    targetDescription: `${delta > 0 ? '+' : ''}${delta} pts — ${member.nome} (${
      acc ? mascararCPF(acc.cpfDigits) : '***.***.***-**'
    })`,
    reason,
  });

  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * Ferramentas de teste: atualizar configuração de protótipo / avançar data.
 */
export function atualizarAppConfig(
  dbInput: AppDatabase,
  patch: Partial<AppConfig>
): AppDatabase {
  const db = cloneDb(dbInput);
  db.appConfig = { ...db.appConfig, ...patch };
  const refreshed = runHousekeeping(db);
  saveDatabase(refreshed);
  return refreshed;
}

export function avancarDataSimulada(
  dbInput: AppDatabase,
  delta: { minutes?: number; days?: number; months?: number; toIso?: string | null }
): AppDatabase {
  const db = cloneDb(dbInput);
  if (delta.toIso === null) {
    db.appConfig.simulatedNowIso = null;
  } else if (typeof delta.toIso === 'string') {
    db.appConfig.simulatedNowIso = delta.toIso;
  } else {
    const current = getEffectiveNow(db);
    const next = new Date(current.getTime());
    if (delta.minutes) next.setMinutes(next.getMinutes() + delta.minutes);
    if (delta.days) next.setDate(next.getDate() + delta.days);
    if (delta.months) next.setMonth(next.getMonth() + delta.months);
    db.appConfig.simulatedNowIso = next.toISOString();
  }
  const refreshed = runHousekeeping(db);
  saveDatabase(refreshed);
  return refreshed;
}

export function lookupMemberForCashier(
  db: AppDatabase,
  query: string
): {
  member: Member;
  account: Account;
  maskedCpf: string;
  activeReservation?: Reservation;
} | null {
  // Primeiro tenta localizar reserva
  const res = findReservationByCode(db, query);
  if (res) {
    const member = db.members.find((m) => m.memberId === res.memberId);
    const account = member ? db.accounts.find((a) => a.accountId === member.accountId) : null;
    if (member && account) {
      return {
        member,
        account,
        maskedCpf: mascararCPF(account.cpfDigits),
        activeReservation: res,
      };
    }
  }

  const member = resolveMemberByCodeOrId(db, query);
  if (!member) return null;
  const account = db.accounts.find((a) => a.accountId === member.accountId && !a.excluida);
  if (!account) return null;
  return {
    member,
    account,
    maskedCpf: mascararCPF(account.cpfDigits),
  };
}

/**
 * Reenviar código de confirmação de e-mail (6 dígitos).
 */
export function reenviarCodigoEmail(
  dbInput: AppDatabase,
  accountId: string
): ServiceResult<{ db: AppDatabase; verificationCode: string }> {
  const db = cloneDb(dbInput);
  const acc = db.accounts.find((a) => a.accountId === accountId && !a.excluida);
  if (!acc) return { ok: false, error: 'Conta não encontrada.' };
  const code = String(Math.floor(100000 + Math.random() * 900000));
  acc.codigoVerificacaoEmail = code;
  acc.emailVerificado = false;
  saveDatabase(db);
  return { ok: true, data: { db, verificationCode: code } };
}

/**
 * Trocar e-mail durante a confirmação de cadastro e enviar novo código.
 */
export function alterarEmailVerificacao(
  dbInput: AppDatabase,
  accountId: string,
  novoEmail: string
): ServiceResult<{ db: AppDatabase; verificationCode: string }> {
  const db = cloneDb(dbInput);
  const clean = novoEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return { ok: false, error: 'Informe um endereço de e-mail válido.' };
  }
  if (db.accounts.some((a) => !a.excluida && a.accountId !== accountId && a.email.toLowerCase() === clean)) {
    return { ok: false, error: 'Este e-mail já está em uso por outra conta.' };
  }
  const acc = db.accounts.find((a) => a.accountId === accountId && !a.excluida);
  if (!acc) return { ok: false, error: 'Conta não encontrada.' };
  const code = String(Math.floor(100000 + Math.random() * 900000));
  acc.email = clean;
  acc.codigoVerificacaoEmail = code;
  acc.emailVerificado = false;
  saveDatabase(db);
  return { ok: true, data: { db, verificationCode: code } };
}

/**
 * Solicitar recuperação de senha por e-mail ou CPF (etapa 1 do fluxo Esqueci minha senha).
 */
export function solicitarRecuperacaoSenha(
  db: AppDatabase,
  cpfOrEmail: string
): ServiceResult<{ emailDestino: string; identifier: string }> {
  const cleaned = cpfOrEmail.trim().toLowerCase();
  const digits = normalizeDigits(cleaned);
  const acc = db.accounts.find(
    (a) =>
      !a.excluida &&
      (a.email.toLowerCase() === cleaned || (digits.length === 11 && a.cpfDigits === digits))
  );
  if (!acc) {
    return { ok: false, error: 'Nenhuma conta encontrada com este e-mail ou CPF.' };
  }
  return {
    ok: true,
    data: {
      emailDestino: acc.email,
      identifier: acc.email,
    },
  };
}

/**
 * Calcula quantos resgates um membro já realizou hoje (reservas confirmadas + resgates diretos no caixa).
 */
export function countMemberRedemptionsToday(db: AppDatabase, memberId: string): number {
  const now = getEffectiveNow(db);
  const todayKey = getSameDayKey(now.toISOString());
  return db.ledger.filter(
    (l) =>
      l.memberId === memberId &&
      l.type === 'resgate' &&
      getSameDayKey(l.createdAtIso) === todayKey
  ).length;
}

/**
 * RPC: resgatarPontos — Resgate direto de pontos no caixa (sem exigir reserva prévia).
 * Respeita mínimo (resgateMinimoPontos), teto de 50% da compra (resgateTetoPercentual),
 * saldo disponível, bloqueio em saldo negativo, limite diário e consumo FIFO.
 * Também credita pontos normalmente sobre o restante pago em dinheiro.
 */
export function resgatarPontos(
  dbInput: AppDatabase,
  params: {
    cupomFiscal?: string;
    memberIdentifier: string;
    purchaseTotalReais: number;
    pointsToUse: number;
    staff: StaffUser;
  }
): ServiceResult<{
  db: AppDatabase;
  sale: SaleRecord;
  ledgerEntry: LedgerEntry;
  discountReais: number;
  pointsEarnedOnRemainder: number;
  newAvailablePoints: number;
}> {
  const db = runHousekeeping(dbInput);
  const now = getEffectiveNow(db);
  const nowIso = now.toISOString();
  const rules = db.programRules;

  const member = resolveMemberByCodeOrId(db, params.memberIdentifier);
  if (!member) {
    return { ok: false, error: 'Cliente/membro não encontrado.' };
  }
  const account = db.accounts.find((a) => a.accountId === member.accountId && !a.excluida);
  if (!account) {
    return { ok: false, error: 'Conta do cliente inativa ou excluída.' };
  }

  const cupom = (
    params.cupomFiscal?.trim() || `CF-CX-${Date.now().toString().slice(-6)}`
  ).toUpperCase();
  if (isCupomFiscalDuplicado(db.sales, cupom)) {
    return {
      ok: false,
      error: `Cupom fiscal ${cupom} já foi utilizado anteriormente (idempotência).`,
    };
  }

  const purchaseTotalReais = Number(params.purchaseTotalReais);
  if (!Number.isFinite(purchaseTotalReais) || purchaseTotalReais <= 0) {
    return { ok: false, error: 'Informe um valor total de compra válido.' };
  }

  const pts = Math.floor(Number(params.pointsToUse));
  if (!Number.isFinite(pts) || pts <= 0) {
    return { ok: false, error: 'Informe uma quantidade válida de pontos para resgatar.' };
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
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[member.memberId] || 0,
    now,
    rules,
  });

  if (balance.netPoints < 0) {
    return {
      ok: false,
      error: `Saldo negativo (${balance.netPoints} pts) por estorno anterior. Acumule mais pontos para quitar antes de resgatar.`,
    };
  }

  if (pts > balance.availablePoints) {
    return {
      ok: false,
      error: `Saldo disponível insuficiente (${balance.availablePoints} pts disponíveis).`,
    };
  }

  const redemptionsToday = countMemberRedemptionsToday(db, member.memberId);
  if (redemptionsToday >= rules.limiteResgatesDia) {
    return {
      ok: false,
      error: `Limite diário atingido (${rules.limiteResgatesDia} resgates por dia).`,
    };
  }

  const discountReais = Number((pts * rules.valorPontoReais).toFixed(2));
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
    memberId: member.memberId,
    pointsToConsume: pts,
    lots: db.lots,
    now,
  });
  if (consumed.unmetPoints > 0) {
    return { ok: false, error: 'Saldo nos lotes insuficiente para concluir o resgate.' };
  }
  db.lots = consumed.lots;

  const saleId = `sale-cx-${Date.now()}`;
  const cashPaid = Math.max(0, Number((purchaseTotalReais - discountReais).toFixed(2)));

  const calc = calcularPontos({
    valorPagoDinheiro: cashPaid,
    purchaseDate: now,
    rules,
  });

  const ledgerEntry: LedgerEntry = {
    entryId: `led-cx-${saleId}`,
    memberId: member.memberId,
    storeId: db.store.storeId,
    type: 'resgate',
    pointsDelta: -pts,
    title: 'Desconto direto no caixa',
    description: `Cupom ${cupom} — ${formatBRL(discountReais)} de desconto aplicados na compra de ${formatBRL(
      purchaseTotalReais
    )}.`,
    createdAtIso: nowIso,
    saleId,
    cupomFiscal: cupom,
    purchaseTotalReais,
    pointsPaidReais: discountReais,
    cashPaidReais: cashPaid,
    attendantId: params.staff.staffId,
    attendantName: params.staff.nome,
  };
  db.ledger = [ledgerEntry, ...db.ledger];

  const sale: SaleRecord = {
    saleId,
    storeId: db.store.storeId,
    cupomFiscal: cupom,
    memberId: member.memberId,
    totalReais: purchaseTotalReais,
    cashPaidReais: cashPaid,
    pointsPaidReais: discountReais,
    pointsUsed: pts,
    pointsEarned: calc.finalPoints,
    doubleDayApplied: calc.doubleDayApplied,
    createdAtIso: nowIso,
    attendantId: params.staff.staffId,
    attendantName: params.staff.nome,
    reversed: false,
  };
  db.sales = [sale, ...db.sales];

  if (calc.finalPoints > 0) {
    const credit = creditarPontosComAbatimentoDivida({
      memberId: member.memberId,
      storeId: db.store.storeId,
      points: calc.finalPoints,
      sourceType: 'acumulo',
      sourceSaleId: saleId,
      nowIso,
      rules,
      currentDebt: db.memberDebts[member.memberId] || 0,
      lotId: `lot-${saleId}`,
    });
    db.memberDebts[member.memberId] = credit.newDebt;
    if (credit.newLot) db.lots = [credit.newLot, ...db.lots];
    db.ledger = [
      {
        entryId: `led-earn-${saleId}`,
        memberId: member.memberId,
        storeId: db.store.storeId,
        type: 'acumulo',
        pointsDelta: calc.finalPoints,
        title: calc.doubleDayApplied ? 'Compra mista (Dia em Dobro)' : 'Compra mista na Padaria',
        description: `Cupom ${cupom} — ${formatBRL(cashPaid)} em dinheiro (+ ${formatBRL(
          discountReais
        )} em pontos)`,
        createdAtIso: nowIso,
        saleId,
        cupomFiscal: cupom,
        purchaseTotalReais,
        cashPaidReais: cashPaid,
        pointsPaidReais: discountReais,
        doubleDayApplied: calc.doubleDayApplied,
        attendantId: params.staff.staffId,
        attendantName: params.staff.nome,
      },
      ...db.ledger,
    ];
  }

  addNotification(db, {
    accountId: account.accountId,
    memberId: member.memberId,
    title: `Desconto de ${formatBRL(discountReais)} aplicado no caixa`,
    message: `Usamos ${pts} pts no cupom ${cupom}${
      calc.finalPoints > 0 ? ` e você ganhou +${calc.finalPoints} pts pelo valor pago em dinheiro.` : '.'
    }`,
    category: 'resgate',
  });

  appendAudit(db, {
    actorType: params.staff.role,
    actorId: params.staff.staffId,
    actorName: params.staff.nome,
    action: 'resgatar_pontos_caixa',
    targetDescription: `Cupom ${cupom} (-${pts} pts / ${formatBRL(discountReais)}) — ${
      member.nome
    } (${mascararCPF(account.cpfDigits)})`,
  });

  const newBal = saldoDoMembro({
    memberId: member.memberId,
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[member.memberId] || 0,
    now,
    rules,
  });

  saveDatabase(db);
  return {
    ok: true,
    data: {
      db,
      sale,
      ledgerEntry,
      discountReais,
      pointsEarnedOnRemainder: calc.finalPoints,
      newAvailablePoints: newBal.availablePoints,
    },
  };
}

/**
 * Redefinir senha de membro da equipe (atendente/gerente).
 */
export function redefinirSenhaEquipe(
  dbInput: AppDatabase,
  targetStaffId: string,
  novaSenha: string,
  actor: StaffUser
): ServiceResult<AppDatabase> {
  if (actor.role !== 'admin' && actor.role !== 'gerente') {
    return { ok: false, error: 'Sem permissão para redefinir senha.' };
  }
  const pwdCheck = validateStrongStaffPassword(novaSenha.trim());
  if (!pwdCheck.valid) {
    return { ok: false, error: pwdCheck.error || 'Senha fraca.' };
  }
  const db = cloneDb(dbInput);
  const target = db.staff.find((s) => s.staffId === targetStaffId);
  if (!target) return { ok: false, error: 'Operador não encontrado.' };
  if (actor.role === 'gerente' && target.role === 'admin') {
    return { ok: false, error: 'Gerente não pode alterar senha de administrador.' };
  }
  target.senha = novaSenha.trim();
  appendAudit(db, {
    actorType: actor.role,
    actorId: actor.staffId,
    actorName: actor.nome,
    action: 'redefinir_senha_equipe',
    targetDescription: `Senha redefinida para ${target.nome} (${target.login})`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * Campanhas e bônus promocionais (seção 6 do Admin).
 */
export function criarCampanha(
  dbInput: AppDatabase,
  payload: {
    titulo: string;
    descricao: string;
    multiplicadorOuBonus: string;
    inicioIso: string;
    fimIso: string;
  },
  staff: StaffUser
): ServiceResult<AppDatabase> {
  if (staff.role !== 'admin' && staff.role !== 'gerente') {
    return { ok: false, error: 'Sem permissão para criar campanhas.' };
  }
  if (payload.titulo.trim().length < 3) {
    return { ok: false, error: 'Informe um título para a campanha.' };
  }
  const db = cloneDb(dbInput);
  const nowIso = getEffectiveNow(db).toISOString();
  const item: CampaignItem = {
    campaignId: `camp-${Date.now()}`,
    storeId: db.store.storeId,
    titulo: payload.titulo.trim(),
    descricao: payload.descricao.trim(),
    multiplicadorOuBonus: payload.multiplicadorOuBonus.trim() || '2× pontos',
    ativa: true,
    inicioIso: payload.inicioIso || nowIso,
    fimIso: payload.fimIso || nowIso,
    criadoEmIso: nowIso,
  };
  db.campaigns = [item, ...(db.campaigns || [])];
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'criar_campanha',
    targetDescription: `Campanha "${item.titulo}" (${item.multiplicadorOuBonus})`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

export function alternarCampanha(
  dbInput: AppDatabase,
  campaignId: string,
  staff: StaffUser
): ServiceResult<AppDatabase> {
  if (staff.role !== 'admin' && staff.role !== 'gerente') {
    return { ok: false, error: 'Sem permissão.' };
  }
  const db = cloneDb(dbInput);
  const list = db.campaigns || [];
  const target = list.find((c) => c.campaignId === campaignId);
  if (!target) return { ok: false, error: 'Campanha não encontrada.' };
  target.ativa = !target.ativa;
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: target.ativa ? 'ativar_campanha' : 'encerrar_campanha',
    targetDescription: `Campanha "${target.titulo}"`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * Chaves do PDV (seção 7 do Admin — exibida completa apenas uma única vez ao criar ou trocar).
 */
export function criarChavePdv(
  dbInput: AppDatabase,
  nomeCaixa: string,
  staff: StaffUser
): ServiceResult<{ db: AppDatabase; rawKeyOnce: string; keyItem: PosApiKey }> {
  if (staff.role !== 'admin') {
    return { ok: false, error: 'Somente administradores podem gerenciar chaves do PDV.' };
  }
  if (nomeCaixa.trim().length < 2) {
    return { ok: false, error: 'Informe a identificação do caixa/PDV.' };
  }
  const db = cloneDb(dbInput);
  const nowIso = getEffectiveNow(db).toISOString();
  const randPart = Array.from({ length: 24 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  const prefixo = `sp_live_${randPart.slice(0, 4)}`;
  const rawKeyOnce = `${prefixo}_${randPart.slice(4)}`;
  const keyItem: PosApiKey = {
    keyId: `pos-${Date.now()}`,
    storeId: db.store.storeId,
    nomeCaixa: nomeCaixa.trim(),
    prefixo,
    hashSimulado: `sha256:${randPart.slice(0, 16)}`,
    ativa: true,
    criadoEmIso: nowIso,
  };
  db.posKeys = [keyItem, ...(db.posKeys || [])];
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'criar_chave_pdv',
    targetDescription: `Chave PDV criada para ${keyItem.nomeCaixa} (${prefixo}***)`,
  });
  saveDatabase(db);
  return { ok: true, data: { db, rawKeyOnce, keyItem } };
}

export function trocarChavePdv(
  dbInput: AppDatabase,
  keyId: string,
  staff: StaffUser
): ServiceResult<{ db: AppDatabase; rawKeyOnce: string; keyItem: PosApiKey }> {
  if (staff.role !== 'admin') {
    return { ok: false, error: 'Somente administradores podem rotacionar chaves do PDV.' };
  }
  const db = cloneDb(dbInput);
  const list = db.posKeys || [];
  const target = list.find((k) => k.keyId === keyId);
  if (!target) return { ok: false, error: 'Chave não localizada.' };

  const nowIso = getEffectiveNow(db).toISOString();
  const randPart = Array.from({ length: 24 }, () =>
    Math.floor(Math.random() * 16).toString(16)
  ).join('');
  const prefixo = `sp_live_${randPart.slice(0, 4)}`;
  const rawKeyOnce = `${prefixo}_${randPart.slice(4)}`;

  target.prefixo = prefixo;
  target.hashSimulado = `sha256:${randPart.slice(0, 16)}`;
  target.ativa = true;
  target.criadoEmIso = nowIso;
  target.revogadaEmIso = undefined;

  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'trocar_chave_pdv',
    targetDescription: `Chave PDV rotacionada para ${target.nomeCaixa} (${prefixo}***)`,
  });
  saveDatabase(db);
  return { ok: true, data: { db, rawKeyOnce, keyItem: target } };
}

export function revogarChavePdv(
  dbInput: AppDatabase,
  keyId: string,
  staff: StaffUser
): ServiceResult<AppDatabase> {
  if (staff.role !== 'admin') {
    return { ok: false, error: 'Somente administradores podem revogar chaves do PDV.' };
  }
  const db = cloneDb(dbInput);
  const list = db.posKeys || [];
  const target = list.find((k) => k.keyId === keyId);
  if (!target) return { ok: false, error: 'Chave não localizada.' };
  target.ativa = false;
  target.revogadaEmIso = getEffectiveNow(db).toISOString();
  appendAudit(db, {
    actorType: staff.role,
    actorId: staff.staffId,
    actorName: staff.nome,
    action: 'revogar_chave_pdv',
    targetDescription: `Chave PDV revogada: ${target.nomeCaixa} (${target.prefixo}***)`,
  });
  saveDatabase(db);
  return { ok: true, data: db };
}

/**
 * Avaliação da visita (1 a 5 estrelas + comentário opcional).
 */
export function avaliarVisita(
  dbInput: AppDatabase,
  payload: {
    memberId: string;
    saleId?: string;
    cupomFiscal?: string;
    stars: number;
    comment: string;
  }
): ServiceResult<AppDatabase> {
  if (payload.stars < 1 || payload.stars > 5) {
    return { ok: false, error: 'Selecione uma nota de 1 a 5 estrelas.' };
  }
  const db = cloneDb(dbInput);
  const rating: VisitRating = {
    ratingId: `rat-${Date.now()}`,
    storeId: db.store.storeId,
    memberId: payload.memberId,
    saleId: payload.saleId,
    cupomFiscal: payload.cupomFiscal?.trim() || undefined,
    stars: payload.stars,
    comment: payload.comment.trim(),
    createdAtIso: getEffectiveNow(db).toISOString(),
  };
  db.visitRatings = [rating, ...(db.visitRatings || [])];
  saveDatabase(db);
  return { ok: true, data: db };
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Exportação CSV de relatórios (sempre com CPF mascarado e proteção contra CSV Formula Injection).
 */
export function gerarCsvRelatorio(
  db: AppDatabase,
  tipo: 'clientes' | 'vendas' | 'auditoria'
): string {
  const now = getEffectiveNow(db);
  if (tipo === 'clientes') {
    const header = 'MembroID;Nome;Tipo;CPF_Mascarado;Cartao;SaldoLiquidoPts;SaldoDisponivelReais';
    const rows = db.members
      .filter((m) => !m.removido)
      .map((m) => {
        const acc = db.accounts.find((a) => a.accountId === m.accountId);
        const bal = saldoDoMembro({
          memberId: m.memberId,
          lots: db.lots,
          reservations: db.reservations,
          debtPoints: db.memberDebts[m.memberId] || 0,
          now,
          rules: db.programRules,
        });
        return [
          escapeCsvCell(m.memberId),
          escapeCsvCell(m.nome),
          'Titular',
          acc ? mascararCPF(acc.cpfDigits) : '***.***.***-**',
          escapeCsvCell(m.codigoCartao),
          bal.netPoints,
          bal.availableReais.toFixed(2),
        ].join(';');
      });
    return [header, ...rows].join('\n');
  }

  if (tipo === 'vendas') {
    const header = 'VendaID;CupomFiscal;MembroID;TotalReais;DinheiroReais;PontosReais;PontosGanhos;Estornada;DataISO';
    const rows = db.sales.map((s) =>
      [
        escapeCsvCell(s.saleId),
        escapeCsvCell(s.cupomFiscal),
        escapeCsvCell(s.memberId),
        s.totalReais.toFixed(2),
        s.cashPaidReais.toFixed(2),
        s.pointsPaidReais.toFixed(2),
        s.pointsEarned,
        s.reversed ? 'SIM' : 'NAO',
        escapeCsvCell(s.createdAtIso),
      ].join(';')
    );
    return [header, ...rows].join('\n');
  }

  const header = 'AuditID;DataISO;AtorTipo;AtorNome;Acao;Alvo;Motivo';
  const rows = db.auditLogs.map((a) =>
    [
      escapeCsvCell(a.auditId),
      escapeCsvCell(a.timestampIso),
      escapeCsvCell(a.actorType),
      escapeCsvCell(a.actorName),
      escapeCsvCell(a.action),
      escapeCsvCell(a.targetDescription),
      escapeCsvCell(a.reason || ''),
    ].join(';')
  );
  return [header, ...rows].join('\n');
}

