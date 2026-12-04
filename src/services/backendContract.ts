import type {
  Account,
  AuditLogEntry,
  CampaignItem,
  LedgerEntry,
  Member,
  MemberBalanceSummary,
  NotificationItem,
  NotificationPrefs,
  PointLot,
  PosApiKey,
  ProgramRules,
  Reservation,
  SaleRecord,
  StaffRole,
  StaffUser,
  StoreInfo,
  VisitRating,
} from '../domain/types';
import type { AuthTokens } from './apiClient';

/**
 * Contrato REST oficial entre o frontend (Clube Senhor Pão / Senhor Pão PAY)
 * e o backend que será construído no Antigravity.
 *
 * Regras estruturais já definidas no produto:
 * - Sem sistema de dependentes (todas as contas são individuais/titulares, 18+ anos).
 * - Sem níveis ou faixas de cliente (sem Ouro/Prata/Bronze/Diamante).
 * - Dia de pontos em dobro e brinde anual de aniversário valem para todos os membros ativos.
 * - CPF nunca é exposto sem máscara em respostas de UI ou logs de auditoria.
 */
export const API_ENDPOINTS = {
  // Público / Configuração
  publicBootstrap: '/api/v1/public/bootstrap',

  // Autenticação do Cliente (E-mail/CPF, Social OAuth Google/Apple, Biometria)
  authLogin: '/api/v1/auth/login',
  authRegister: '/api/v1/auth/register',
  authRefresh: '/api/v1/auth/refresh',
  authLogout: '/api/v1/auth/logout',
  authVerifyEmail: '/api/v1/auth/verify-email',
  authResendVerification: '/api/v1/auth/verify-email/resend',
  authChangeVerificationEmail: '/api/v1/auth/verify-email/change',
  authPasswordForgot: '/api/v1/auth/password/forgot',
  authPasswordReset: '/api/v1/auth/password/reset',
  authOAuthGoogle: '/api/v1/auth/oauth/google',
  authOAuthApple: '/api/v1/auth/oauth/apple',
  authBiometricVerify: '/api/v1/auth/biometric/verify',

  // Área do Cliente (Bearer JWT - role: cliente)
  meWallet: '/api/v1/me/wallet',
  meProfile: '/api/v1/me/profile',
  meAvatar: '/api/v1/me/avatar',
  mePassword: '/api/v1/me/password',
  meBiometricPref: '/api/v1/me/security/biometrics',
  meDevices: '/api/v1/me/security/devices',
  meDeviceById: (deviceId: string) => `/api/v1/me/security/devices/${encodeURIComponent(deviceId)}`,
  meLedger: '/api/v1/me/ledger',
  meExpiringLots: '/api/v1/me/lots/expiring',
  meNotifications: '/api/v1/me/notifications',
  meNotificationsReadAll: '/api/v1/me/notifications/read-all',
  mePushTokens: '/api/v1/me/push-tokens',
  meReferrals: '/api/v1/me/referrals',
  meReservations: '/api/v1/me/reservations',
  meReservationCancel: (reservationId: string) =>
    `/api/v1/me/reservations/${encodeURIComponent(reservationId)}/cancel`,
  meVisitRatings: '/api/v1/me/visit-ratings',
  meDataExport: '/api/v1/me/lgpd/export',
  meAccountDelete: '/api/v1/me/lgpd/delete',

  // Modo Atendente / Caixa (Bearer JWT - role: atendente | gerente | admin)
  staffLogin: '/api/v1/staff/auth/login',
  staffLookupCustomer: '/api/v1/staff/customers/lookup',
  staffPurchases: '/api/v1/staff/purchases',
  staffRedemptionsConfirm: '/api/v1/staff/redemptions/confirm',
  staffRedemptionsDirect: '/api/v1/staff/redemptions/direct',
  staffBirthdayGiftConfirm: '/api/v1/staff/birthday-gift/confirm',
  staffSalesReverse: (saleId: string) =>
    `/api/v1/staff/sales/${encodeURIComponent(saleId)}/reverse`,
  staffShiftOperations: '/api/v1/staff/shift/operations',

  // Integração direta de PDV externo (Header X-POS-API-Key)
  posPurchases: '/api/v1/pos/purchases',
  posRedemptionsConfirm: '/api/v1/pos/redemptions/confirm',

  // Painel Administrativo (Bearer JWT - role: gerente | admin)
  adminDashboard: '/api/v1/admin/dashboard',
  adminRules: '/api/v1/admin/rules',
  adminStore: '/api/v1/admin/store',
  adminCustomers: '/api/v1/admin/customers',
  adminCustomerAdjust: (memberId: string) =>
    `/api/v1/admin/customers/${encodeURIComponent(memberId)}/adjust`,
  adminStaff: '/api/v1/admin/staff',
  adminStaffToggle: (staffId: string) =>
    `/api/v1/admin/staff/${encodeURIComponent(staffId)}/toggle`,
  adminStaffResetPassword: (staffId: string) =>
    `/api/v1/admin/staff/${encodeURIComponent(staffId)}/reset-password`,
  adminCampaigns: '/api/v1/admin/campaigns',
  adminCampaignToggle: (campaignId: string) =>
    `/api/v1/admin/campaigns/${encodeURIComponent(campaignId)}/toggle`,
  adminPosKeys: '/api/v1/admin/pos-keys',
  adminPosKeyRotate: (keyId: string) =>
    `/api/v1/admin/pos-keys/${encodeURIComponent(keyId)}/rotate`,
  adminPosKeyRevoke: (keyId: string) =>
    `/api/v1/admin/pos-keys/${encodeURIComponent(keyId)}/revoke`,
  adminAuditLogs: '/api/v1/admin/audit-logs',
  adminExportCsv: (reportType: 'clientes' | 'vendas' | 'auditoria') =>
    `/api/v1/admin/reports/${reportType}.csv`,
} as const;

// ---------------------------------------------------------------------------
// DTOs de Requisição & Resposta
// ---------------------------------------------------------------------------

export interface PublicBootstrapResponse {
  store: StoreInfo;
  programRules: ProgramRules;
  maintenanceMode: boolean;
  minSupportedAppVersion?: string;
}

export interface ClientAuthSessionResponse {
  tokens: AuthTokens;
  account: Omit<Account, 'senha' | 'cpfDigits'> & { cpfMasked: string };
  member: Member;
}

export interface ClientLoginRequest {
  identifier: string; // e-mail ou CPF (somente dígitos ou formatado)
  senha: string;
  deviceName?: string;
  platform?: 'web' | 'ios' | 'android';
}

export interface ClientRegisterRequest {
  nome: string;
  cpf: string;
  dataNascimento: string; // YYYY-MM-DD (obrigatório >= 18 anos)
  telefone: string;
  email: string;
  senha: string;
  aceitaTermos: boolean;
  codigoIndicacaoUsado?: string;
}

export interface SocialOAuthRequest {
  idToken: string;
  authorizationCode?: string;
  fullName?: string; // Apple envia o nome apenas no primeiro login
  deviceName?: string;
  platform?: 'web' | 'ios' | 'android';
}

export interface ClientWalletResponse {
  store: StoreInfo;
  programRules: ProgramRules;
  account: Omit<Account, 'senha' | 'cpfDigits'> & { cpfMasked: string };
  member: Member;
  balance: MemberBalanceSummary;
  activeReservation: Reservation | null;
  lots: PointLot[];
  recentLedger: LedgerEntry[];
  unreadNotificationsCount: number;
  campaigns: CampaignItem[];
}

export interface CreateReservationRequest {
  pointsToReserve: number;
  estimatedPurchaseReais?: number;
}

export interface StaffLoginRequest {
  login: string;
  senha: string;
}

export interface StaffAuthResponse {
  tokens: AuthTokens;
  staff: Omit<StaffUser, 'senha'>;
}

export interface StaffLookupResponse {
  member: Member;
  cpfMasked: string;
  balance: MemberBalanceSummary;
  activeReservation: Reservation | null;
  redemptionsToday: number;
  birthdayGiftEligible: boolean;
  birthdayGiftReason?: string;
}

export interface RegisterPurchaseRequest {
  memberId: string;
  cupomFiscal: string; // chave única idempotente por loja
  totalReais: number;
  pointsPaidReais?: number;
}

export interface DirectRedemptionRequest {
  memberId: string;
  cupomFiscal: string;
  totalReais: number;
  pointsToRedeem: number;
}

export interface ConfirmReservationRequest {
  reservationCode: string;
  cupomFiscal: string;
  totalReais: number;
}

export interface ReverseSaleRequest {
  reason: string;
}

export interface ManualBalanceAdjustmentRequest {
  pointsDelta: number;
  reason: string;
}

export interface UpdateProfileRequest {
  nome?: string;
  telefone?: string;
  avatarUrl?: string;
  notificacoes?: NotificationPrefs;
}

export interface CreateStaffRequest {
  nome: string;
  login: string;
  senha: string;
  role: StaffRole;
}

export interface CreateCampaignRequest {
  titulo: string;
  descricao: string;
  multiplicadorOuBonus: string;
  inicioIso: string;
  fimIso: string;
}

export interface CreatePosKeyResponse {
  key: PosApiKey;
  /** Chave secreta exibida uma única vez na criação ou rotação */
  plainTextKey: string;
}

export interface AdminDashboardResponse {
  totalMembers: number;
  totalPointsOutstanding: number;
  totalPointsIssued30d: number;
  totalPointsRedeemed30d: number;
  salesCount30d: number;
  recentAuditLogs: AuditLogEntry[];
  visitRatingsSummary: {
    count: number;
    averageStars: number;
    latest: VisitRating[];
  };
}

/**
 * Interface de adaptador que permite trocar o motor local (`src/services/loyaltyService.ts`)
 * pelo backend real no Antigravity sem alterar os componentes de UI.
 */
export interface LoyaltyBackendAdapter {
  getPublicBootstrap(): Promise<PublicBootstrapResponse>;
  loginClient(payload: ClientLoginRequest): Promise<ClientAuthSessionResponse>;
  registerClient(payload: ClientRegisterRequest): Promise<ClientAuthSessionResponse>;
  loginWithGoogle(payload: SocialOAuthRequest): Promise<ClientAuthSessionResponse>;
  loginWithApple(payload: SocialOAuthRequest): Promise<ClientAuthSessionResponse>;
  getClientWallet(): Promise<ClientWalletResponse>;
  updateClientProfile(payload: UpdateProfileRequest): Promise<Member>;
  createReservation(
    payload: CreateReservationRequest,
    idempotencyKey: string
  ): Promise<Reservation>;
  cancelReservation(reservationId: string): Promise<void>;
  listNotifications(): Promise<NotificationItem[]>;
  markAllNotificationsRead(): Promise<void>;
  exportMyData(): Promise<Record<string, unknown>>;
  deleteMyAccount(): Promise<void>;
  loginStaff(payload: StaffLoginRequest): Promise<StaffAuthResponse>;
  lookupCustomerForCashier(query: string): Promise<StaffLookupResponse>;
  registerPurchase(
    payload: RegisterPurchaseRequest,
    idempotencyKey: string
  ): Promise<SaleRecord>;
  confirmReservation(
    payload: ConfirmReservationRequest,
    idempotencyKey: string
  ): Promise<SaleRecord>;
  redeemDirectAtCashier(
    payload: DirectRedemptionRequest,
    idempotencyKey: string
  ): Promise<SaleRecord>;
  confirmBirthdayGift(memberId: string, idempotencyKey: string): Promise<void>;
  reverseSale(saleId: string, payload: ReverseSaleRequest): Promise<SaleRecord>;
  updateProgramRules(rules: ProgramRules): Promise<ProgramRules>;
  updateStoreInfo(store: StoreInfo): Promise<StoreInfo>;
  createStaffUser(payload: CreateStaffRequest): Promise<Omit<StaffUser, 'senha'>>;
  createCampaign(payload: CreateCampaignRequest): Promise<CampaignItem>;
  createPosApiKey(nomeCaixa: string): Promise<CreatePosKeyResponse>;
  adjustCustomerBalance(
    memberId: string,
    payload: ManualBalanceAdjustmentRequest
  ): Promise<LedgerEntry>;
}
