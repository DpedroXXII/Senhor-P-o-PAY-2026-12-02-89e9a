export type AppTab = 'carteira' | 'resgatar' | 'historico' | 'perfil' | 'configuracoes';

export type AppMode = 'onboarding' | 'auth' | 'client' | 'staff' | 'admin';

export type StaffRole = 'atendente' | 'gerente' | 'admin';

export type LedgerEntryType =
  | 'acumulo'
  | 'resgate'
  | 'bonus_aniversario'
  | 'bonus_indicacao'
  | 'estorno'
  | 'vencimento'
  | 'ajuste_manual';

export type ReservationStatus = 'ativa' | 'confirmada' | 'expirada' | 'cancelada';

export interface ProgramRules {
  reaisPorPonto: number; // padrão: 5
  valorPontoReais: number; // padrão: 0.05
  validadeMeses: number; // padrão: 12
  avisoVencimentoDias: number; // padrão: 30
  diaPontosDobro: number; // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
  multiplicadorDobro: number; // padrão: 2 (suposição configurável)
  resgateMinimoPontos: number; // padrão: 20
  resgateTetoPercentual: number; // padrão: 50 (50% da compra)
  reservaMinutos: number; // padrão: 10
  limiteResgatesDia: number; // padrão: 3 (suposição configurável)
  bonusAniversarioPontos: number; // padrão: 20
  bonusIndicacaoPontos: number; // padrão: 20
  indicacaoCompraMinimaReais: number; // padrão: 20
  brindeAniversarioNome: string; // padrão: "Brinde de aniversário Senhor Pão"
  versaoTermosAtual: string; // padrão: "1.0"
  qrDinamicoSegundos: number; // padrão: 90
  maxTentativasLogin: number; // padrão: 5
  bloqueioLoginMinutos: number; // padrão: 15
}

export interface StoreInfo {
  storeId: string;
  nome: string;
  subtitulo: string;
  endereco: string;
  telefone: string;
  horario: string;
  cnpj: string;
}

export interface NotificationPrefs {
  pontosAcumulados: boolean;
  campanhas: boolean;
  lembreteValidade: boolean;
}

export interface ConnectedDevice {
  id: string;
  nome: string;
  plataforma: string;
  ultimoAcessoIso: string;
  atual: boolean;
}

export interface Account {
  accountId: string;
  storeId: string;
  cpfDigits: string; // armazenado internamente; NUNCA exibir sem máscara na UI ou auditoria
  email: string;
  emailVerificado: boolean;
  profileCompleted?: boolean;
  codigoVerificacaoEmail?: string;
  telefone: string;
  senha: string;
  codigoIndicacao: string;
  indicadoPorAccountId: string | null;
  indicacaoBonificada: boolean;
  termosAceitosVersao: string;
  termosAceitosEmIso: string;
  notificacoes: NotificationPrefs;
  biometriaAtiva: boolean;
  dispositivos: ConnectedDevice[];
  tentativasLoginFalhas: number;
  bloqueadoAteIso: string | null;
  criadoEmIso: string;
  excluida: boolean;
  excluidaEmIso?: string;
}

export interface Member {
  memberId: string;
  accountId: string;
  storeId: string;
  isTitular: boolean;
  nome: string;
  avatarUrl?: string;
  dataNascimento: string; // YYYY-MM-DD
  codigoCartao: string; // ex.: SP-1042-01
  brindeAniversarioUsadoAnos: number[]; // anos em que o brinde de aniversário foi confirmado no caixa
  bonusAniversarioCreditadoAnos: number[]; // anos em que o bônus de 20 pts foi creditado
  criadoEmIso: string;
  removido?: boolean;
}

export interface PointLot {
  lotId: string;
  memberId: string;
  storeId: string;
  sourceType: 'acumulo' | 'bonus_aniversario' | 'bonus_indicacao' | 'estorno_devolucao' | 'ajuste_manual';
  sourceSaleId?: string;
  originalPoints: number;
  remainingPoints: number;
  createdAtIso: string;
  expiresAtIso: string;
  expired: boolean;
}

export interface LedgerEntry {
  entryId: string;
  memberId: string;
  storeId: string;
  type: LedgerEntryType;
  pointsDelta: number; // positivo para crédito, negativo para débito
  title: string;
  description: string;
  createdAtIso: string;
  saleId?: string;
  cupomFiscal?: string;
  reservationId?: string;
  purchaseTotalReais?: number;
  cashPaidReais?: number;
  pointsPaidReais?: number;
  doubleDayApplied?: boolean;
  attendantId?: string;
  attendantName?: string;
  reason?: string;
}

export interface Reservation {
  reservationId: string;
  code: string; // ex.: RES-482910
  memberId: string;
  accountId: string;
  storeId: string;
  pointsReserved: number;
  discountReais: number;
  status: ReservationStatus;
  createdAtIso: string;
  expiresAtIso: string;
  confirmedAtIso?: string;
  cancelledAtIso?: string;
  saleId?: string;
  purchaseTotalReais?: number;
  confirmedByStaffId?: string;
  confirmedByStaffName?: string;
}

export interface SaleRecord {
  saleId: string;
  storeId: string;
  cupomFiscal: string;
  memberId: string;
  totalReais: number;
  cashPaidReais: number;
  pointsPaidReais: number;
  pointsUsed: number;
  pointsEarned: number;
  doubleDayApplied: boolean;
  reservationId?: string;
  createdAtIso: string;
  attendantId?: string;
  attendantName?: string;
  reversed: boolean;
  reversedAtIso?: string;
  reversalReason?: string;
}

export interface StaffUser {
  staffId: string;
  storeId: string;
  nome: string;
  login: string;
  senha: string;
  role: StaffRole;
  ativo: boolean;
  criadoEmIso: string;
}

export interface AuditLogEntry {
  auditId: string;
  storeId: string;
  timestampIso: string;
  actorType: StaffRole | 'cliente' | 'sistema';
  actorId: string;
  actorName: string;
  action: string;
  targetDescription: string; // nunca conter CPF completo
  reason?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface NotificationItem {
  notificationId: string;
  accountId: string;
  memberId?: string;
  title: string;
  message: string;
  category: 'pontos' | 'validade' | 'bonus' | 'resgate' | 'sistema';
  createdAtIso: string;
  read: boolean;
  dedupeKey?: string;
}

export interface AppConfig {
  offline: boolean;
  simulatedError: boolean;
  loadingSkeleton: boolean;
  maintenanceMode: boolean;
  forceUpdate: boolean;
  simulatedNowIso: string | null; // null usa Date.now()
  onboardingDone: boolean;
}

export interface MemberBalanceSummary {
  totalLotPoints: number;
  debtPoints: number; // positivo quando há dívida de estorno
  netPoints: number; // totalLotPoints - debtPoints (pode ser negativo)
  reservedPoints: number;
  availablePoints: number; // max(0, netPoints - reservedPoints) ou negativo se netPoints < 0
  availableReais: number;
  netReais: number;
  expiringSoonPoints: number;
  nextExpiryIso: string | null;
}

export interface RuleTestResult {
  id: number;
  nome: string;
  passou: boolean;
  detalhe: string;
}

export interface CampaignItem {
  campaignId: string;
  storeId: string;
  titulo: string;
  descricao: string;
  multiplicadorOuBonus: string;
  ativa: boolean;
  inicioIso: string;
  fimIso: string;
  criadoEmIso: string;
}

export interface PosApiKey {
  keyId: string;
  storeId: string;
  nomeCaixa: string;
  prefixo: string;
  hashSimulado: string;
  ativa: boolean;
  criadoEmIso: string;
  ultimoUsoIso?: string;
  revogadaEmIso?: string;
}

export interface VisitRating {
  ratingId: string;
  storeId: string;
  memberId: string;
  saleId?: string;
  cupomFiscal?: string;
  stars: number;
  comment: string;
  createdAtIso: string;
}

export interface AppDatabase {
  version: number;
  store: StoreInfo;
  programRules: ProgramRules;
  accounts: Account[];
  members: Member[];
  lots: PointLot[];
  ledger: LedgerEntry[];
  reservations: Reservation[];
  sales: SaleRecord[];
  staff: StaffUser[];
  auditLogs: AuditLogEntry[];
  notifications: NotificationItem[];
  appConfig: AppConfig;
  memberDebts: Record<string, number>; // dívida residual de estornos por memberId
  campaigns?: CampaignItem[];
  posKeys?: PosApiKey[];
  visitRatings?: VisitRating[];
}

