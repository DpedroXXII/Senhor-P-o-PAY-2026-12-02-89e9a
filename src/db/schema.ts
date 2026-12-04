import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { ConnectedDevice, NotificationPrefs } from '../domain/types.ts';

export const stores = pgTable('stores', {
  storeId: text('store_id').primaryKey(),
  nome: text('nome').notNull(),
  subtitulo: text('subtitulo').notNull(),
  endereco: text('endereco').notNull(),
  telefone: text('telefone').notNull(),
  horario: text('horario').notNull(),
  cnpj: text('cnpj').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const programRules = pgTable('program_rules', {
  storeId: text('store_id')
    .primaryKey()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  reaisPorPonto: real('reais_por_ponto').notNull().default(5),
  valorPontoReais: real('valor_ponto_reais').notNull().default(0.05),
  validadeMeses: integer('validade_meses').notNull().default(12),
  avisoVencimentoDias: integer('aviso_vencimento_dias').notNull().default(30),
  diaPontosDobro: integer('dia_pontos_dobro').notNull().default(2),
  multiplicadorDobro: integer('multiplicador_dobro').notNull().default(2),
  resgateMinimoPontos: integer('resgate_minimo_pontos').notNull().default(20),
  resgateTetoPercentual: integer('resgate_teto_percentual').notNull().default(50),
  reservaMinutos: integer('reserva_minutos').notNull().default(10),
  limiteResgatesDia: integer('limite_resgates_dia').notNull().default(3),
  bonusAniversarioPontos: integer('bonus_aniversario_pontos').notNull().default(20),
  bonusIndicacaoPontos: integer('bonus_indicacao_pontos').notNull().default(20),
  indicacaoCompraMinimaReais: real('indicacao_compra_minima_reais').notNull().default(20),
  brindeAniversarioNome: text('brinde_aniversario_nome')
    .notNull()
    .default('Brinde de aniversário Senhor Pão'),
  versaoTermosAtual: text('versao_termos_atual').notNull().default('1.0'),
  qrDinamicoSegundos: integer('qr_dinamico_segundos').notNull().default(90),
  maxTentativasLogin: integer('max_tentativas_login').notNull().default(5),
  bloqueioLoginMinutos: integer('bloqueio_login_minutos').notNull().default(15),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const appConfigs = pgTable('app_configs', {
  storeId: text('store_id')
    .primaryKey()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  forceUpdate: boolean('force_update').notNull().default(false),
  onboardingDone: boolean('onboarding_done').notNull().default(true),
  simulatedNowIso: text('simulated_now_iso'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const accounts = pgTable('accounts', {
  accountId: text('account_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  firebaseUid: text('firebase_uid').unique(),
  cpfDigits: text('cpf_digits').notNull().unique(),
  email: text('email').notNull().unique(),
  emailVerificado: boolean('email_verificado').notNull().default(false),
  codigoVerificacaoEmail: text('codigo_verificacao_email'),
  telefone: text('telefone').notNull(),
  passwordHash: text('password_hash').notNull(),
  codigoIndicacao: text('codigo_indicacao').notNull().unique(),
  indicadoPorAccountId: text('indicado_por_account_id'),
  indicacaoBonificada: boolean('indicacao_bonificada').notNull().default(false),
  termosAceitosVersao: text('termos_aceitos_versao').notNull().default('1.0'),
  termosAceitosEmIso: text('termos_aceitos_em_iso').notNull(),
  notificacoes: jsonb('notificacoes')
    .$type<NotificationPrefs>()
    .notNull(),
  biometriaAtiva: boolean('biometria_ativa').notNull().default(false),
  dispositivos: jsonb('dispositivos')
    .$type<ConnectedDevice[]>()
    .notNull(),
  tentativasLoginFalhas: integer('tentativas_login_falhas').notNull().default(0),
  bloqueadoAteIso: text('bloqueado_ate_iso'),
  profileCompleted: boolean('profile_completed').notNull().default(true),
  criadoEmIso: text('criado_em_iso').notNull(),
  excluida: boolean('excluida').notNull().default(false),
  excluidaEmIso: text('excluida_em_iso'),
});

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('cliente'),
  accountId: text('account_id').references(() => accounts.accountId, {
    onDelete: 'set null',
  }),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  twoFactorSecret: text('two_factor_secret'),
  twoFactorRecoveryHashes: jsonb('two_factor_recovery_hashes').$type<string[]>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const members = pgTable('members', {
  memberId: text('member_id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.accountId, { onDelete: 'cascade' }),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  isTitular: boolean('is_titular').notNull().default(true),
  nome: text('nome').notNull(),
  avatarUrl: text('avatar_url'),
  dataNascimento: text('data_nascimento').notNull(),
  codigoCartao: text('codigo_cartao').notNull().unique(),
  brindeAniversarioUsadoAnos: jsonb('brinde_aniversario_usado_anos')
    .$type<number[]>()
    .notNull(),
  bonusAniversarioCreditadoAnos: jsonb('bonus_aniversario_creditado_anos')
    .$type<number[]>()
    .notNull(),
  debtPoints: integer('debt_points').notNull().default(0),
  criadoEmIso: text('criado_em_iso').notNull(),
  removido: boolean('removido').notNull().default(false),
});

export const pointLots = pgTable('point_lots', {
  lotId: text('lot_id').primaryKey(),
  memberId: text('member_id')
    .notNull()
    .references(() => members.memberId, { onDelete: 'cascade' }),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  sourceType: text('source_type').notNull(),
  sourceSaleId: text('source_sale_id'),
  originalPoints: integer('original_points').notNull(),
  remainingPoints: integer('remaining_points').notNull(),
  createdAtIso: text('created_at_iso').notNull(),
  expiresAtIso: text('expires_at_iso').notNull(),
  expired: boolean('expired').notNull().default(false),
});

export const ledgerEntries = pgTable('ledger_entries', {
  entryId: text('entry_id').primaryKey(),
  memberId: text('member_id')
    .notNull()
    .references(() => members.memberId, { onDelete: 'cascade' }),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  pointsDelta: integer('points_delta').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  createdAtIso: text('created_at_iso').notNull(),
  saleId: text('sale_id'),
  cupomFiscal: text('cupom_fiscal'),
  reservationId: text('reservation_id'),
  purchaseTotalReais: real('purchase_total_reais'),
  cashPaidReais: real('cash_paid_reais'),
  pointsPaidReais: real('points_paid_reais'),
  doubleDayApplied: boolean('double_day_applied').default(false),
  attendantId: text('attendant_id'),
  attendantName: text('attendant_name'),
  reason: text('reason'),
});

export const reservations = pgTable('reservations', {
  reservationId: text('reservation_id').primaryKey(),
  code: text('code').notNull().unique(),
  memberId: text('member_id')
    .notNull()
    .references(() => members.memberId, { onDelete: 'cascade' }),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.accountId, { onDelete: 'cascade' }),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  pointsReserved: integer('points_reserved').notNull(),
  discountReais: real('discount_reais').notNull(),
  status: text('status').notNull().default('ativa'),
  createdAtIso: text('created_at_iso').notNull(),
  expiresAtIso: text('expires_at_iso').notNull(),
  confirmedAtIso: text('confirmed_at_iso'),
  cancelledAtIso: text('cancelled_at_iso'),
  saleId: text('sale_id'),
  purchaseTotalReais: real('purchase_total_reais'),
  confirmedByStaffId: text('confirmed_by_staff_id'),
  confirmedByStaffName: text('confirmed_by_staff_name'),
});

export const sales = pgTable('sales', {
  saleId: text('sale_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  cupomFiscal: text('cupom_fiscal').notNull(),
  memberId: text('member_id')
    .notNull()
    .references(() => members.memberId, { onDelete: 'cascade' }),
  totalReais: real('total_reais').notNull(),
  cashPaidReais: real('cash_paid_reais').notNull(),
  pointsPaidReais: real('points_paid_reais').notNull(),
  pointsUsed: integer('points_used').notNull().default(0),
  pointsEarned: integer('points_earned').notNull().default(0),
  doubleDayApplied: boolean('double_day_applied').notNull().default(false),
  reservationId: text('reservation_id'),
  createdAtIso: text('created_at_iso').notNull(),
  attendantId: text('attendant_id'),
  attendantName: text('attendant_name'),
  reversed: boolean('reversed').notNull().default(false),
  reversedAtIso: text('reversed_at_iso'),
  reversalReason: text('reversal_reason'),
});

export const staffUsers = pgTable('staff_users', {
  staffId: text('staff_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  nome: text('nome').notNull(),
  login: text('login').notNull().unique(),
  email: text('email'),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull(),
  ativo: boolean('ativo').notNull().default(true),
  twoFactorEnabled: boolean('two_factor_enabled').notNull().default(false),
  twoFactorSecret: text('two_factor_secret'),
  twoFactorRecoveryHashes: jsonb('two_factor_recovery_hashes').$type<string[]>(),
  criadoEmIso: text('criado_em_iso').notNull(),
});

export const authOtps = pgTable('auth_otps', {
  otpId: text('otp_id').primaryKey(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id').notNull(),
  email: text('email').notNull(),
  purpose: text('purpose').notNull(),
  codeHash: text('code_hash').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAtIso: text('expires_at_iso').notNull(),
  consumedAtIso: text('consumed_at_iso'),
  createdAtIso: text('created_at_iso').notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  auditId: text('audit_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  timestampIso: text('timestamp_iso').notNull(),
  actorType: text('actor_type').notNull(),
  actorId: text('actor_id').notNull(),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  targetDescription: text('target_description').notNull(),
  reason: text('reason'),
  metadata: jsonb('metadata').$type<Record<string, string | number | boolean>>(),
});

export const notifications = pgTable('notifications', {
  notificationId: text('notification_id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.accountId, { onDelete: 'cascade' }),
  memberId: text('member_id'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull(),
  createdAtIso: text('created_at_iso').notNull(),
  read: boolean('read').notNull().default(false),
  dedupeKey: text('dedupe_key'),
});

export const campaigns = pgTable('campaigns', {
  campaignId: text('campaign_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  titulo: text('titulo').notNull(),
  descricao: text('descricao').notNull(),
  multiplicadorOuBonus: text('multiplicador_ou_bonus').notNull(),
  ativa: boolean('ativa').notNull().default(true),
  inicioIso: text('inicio_iso').notNull(),
  fimIso: text('fim_iso').notNull(),
  criadoEmIso: text('criado_em_iso').notNull(),
});

export const posApiKeys = pgTable('pos_api_keys', {
  keyId: text('key_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  nomeCaixa: text('nome_caixa').notNull(),
  prefixo: text('prefixo').notNull(),
  keyHash: text('key_hash').notNull(),
  ativa: boolean('ativa').notNull().default(true),
  criadoEmIso: text('criado_em_iso').notNull(),
  ultimoUsoIso: text('ultimo_uso_iso'),
  revogadaEmIso: text('revogada_em_iso'),
});

export const visitRatings = pgTable('visit_ratings', {
  ratingId: text('rating_id').primaryKey(),
  storeId: text('store_id')
    .notNull()
    .references(() => stores.storeId, { onDelete: 'cascade' }),
  memberId: text('member_id')
    .notNull()
    .references(() => members.memberId, { onDelete: 'cascade' }),
  saleId: text('sale_id'),
  cupomFiscal: text('cupom_fiscal'),
  stars: integer('stars').notNull(),
  comment: text('comment').notNull(),
  createdAtIso: text('created_at_iso').notNull(),
});

export const devicePushTokens = pgTable('device_push_tokens', {
  tokenId: text('token_id').primaryKey(),
  accountId: text('account_id')
    .notNull()
    .references(() => accounts.accountId, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  platform: text('platform').notNull().default('android'),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const idempotencyKeys = pgTable('idempotency_keys', {
  idempotencyKey: text('idempotency_key').primaryKey(),
  scope: text('scope').notNull(),
  requestHash: text('request_hash').notNull(),
  responseStatus: integer('response_status').notNull(),
  responseBodyJson: jsonb('response_body_json').$type<Record<string, unknown>>().notNull(),
  expiresAtIso: text('expires_at_iso').notNull(),
  createdAtIso: text('created_at_iso').notNull(),
});

export const connectedDevices = pgTable('connected_devices', {
  deviceId: text('device_id').primaryKey(),
  subjectType: text('subject_type').notNull(), // 'client' | 'staff'
  subjectId: text('subject_id').notNull(),
  role: text('role').notNull(),
  accountId: text('account_id').references(() => accounts.accountId, {
    onDelete: 'cascade',
  }),
  memberId: text('member_id'),
  staffId: text('staff_id'),
  email: text('email'),
  refreshTokenHash: text('refresh_token_hash').notNull().unique(),
  deviceName: text('device_name').notNull(),
  platform: text('platform').notNull().default('web'),
  biometricBound: boolean('biometric_bound').notNull().default(false),
  lastActiveAtIso: text('last_active_at_iso').notNull(),
  expiresAtIso: text('expires_at_iso').notNull(),
  revokedAtIso: text('revoked_at_iso'),
  createdAtIso: text('created_at_iso').notNull(),
});

// Drizzle Relations
export const storesRelations = relations(stores, ({ one, many }) => ({
  programRules: one(programRules, {
    fields: [stores.storeId],
    references: [programRules.storeId],
  }),
  appConfig: one(appConfigs, {
    fields: [stores.storeId],
    references: [appConfigs.storeId],
  }),
  accounts: many(accounts),
  members: many(members),
  staff: many(staffUsers),
  campaigns: many(campaigns),
  posKeys: many(posApiKeys),
}));

export const accountsRelations = relations(accounts, ({ one, many }) => ({
  store: one(stores, {
    fields: [accounts.storeId],
    references: [stores.storeId],
  }),
  members: many(members),
  reservations: many(reservations),
  notifications: many(notifications),
  pushTokens: many(devicePushTokens),
}));

export const usersRelations = relations(users, ({ one }) => ({
  account: one(accounts, {
    fields: [users.accountId],
    references: [accounts.accountId],
  }),
}));

export const membersRelations = relations(members, ({ one, many }) => ({
  account: one(accounts, {
    fields: [members.accountId],
    references: [accounts.accountId],
  }),
  store: one(stores, {
    fields: [members.storeId],
    references: [stores.storeId],
  }),
  lots: many(pointLots),
  ledger: many(ledgerEntries),
  reservations: many(reservations),
  sales: many(sales),
  visitRatings: many(visitRatings),
}));
