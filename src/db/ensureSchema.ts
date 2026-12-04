import { executeRawSqlStatement } from './index.ts';

const SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS stores (
    store_id TEXT PRIMARY KEY,
    nome TEXT NOT NULL,
    subtitulo TEXT NOT NULL,
    endereco TEXT NOT NULL,
    telefone TEXT NOT NULL,
    horario TEXT NOT NULL,
    cnpj TEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS program_rules (
    store_id TEXT PRIMARY KEY REFERENCES stores(store_id) ON DELETE CASCADE,
    reais_por_ponto REAL NOT NULL DEFAULT 5,
    valor_ponto_reais REAL NOT NULL DEFAULT 0.05,
    validade_meses INTEGER NOT NULL DEFAULT 12,
    aviso_vencimento_dias INTEGER NOT NULL DEFAULT 30,
    dia_pontos_dobro INTEGER NOT NULL DEFAULT 2,
    multiplicador_dobro INTEGER NOT NULL DEFAULT 2,
    resgate_minimo_pontos INTEGER NOT NULL DEFAULT 20,
    resgate_teto_percentual INTEGER NOT NULL DEFAULT 50,
    reserva_minutos INTEGER NOT NULL DEFAULT 10,
    limite_resgates_dia INTEGER NOT NULL DEFAULT 3,
    bonus_aniversario_pontos INTEGER NOT NULL DEFAULT 20,
    bonus_indicacao_pontos INTEGER NOT NULL DEFAULT 20,
    indicacao_compra_minima_reais REAL NOT NULL DEFAULT 20,
    brinde_aniversario_nome TEXT NOT NULL DEFAULT 'Brinde de aniversário Senhor Pão',
    versao_termos_atual TEXT NOT NULL DEFAULT '1.0',
    qr_dinamico_segundos INTEGER NOT NULL DEFAULT 90,
    max_tentativas_login INTEGER NOT NULL DEFAULT 5,
    bloqueio_login_minutos INTEGER NOT NULL DEFAULT 15,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS app_configs (
    store_id TEXT PRIMARY KEY REFERENCES stores(store_id) ON DELETE CASCADE,
    maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
    force_update BOOLEAN NOT NULL DEFAULT FALSE,
    onboarding_done BOOLEAN NOT NULL DEFAULT TRUE,
    simulated_now_iso TEXT,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS accounts (
    account_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    firebase_uid TEXT UNIQUE,
    cpf_digits TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    email_verificado BOOLEAN NOT NULL DEFAULT FALSE,
    codigo_verificacao_email TEXT,
    telefone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    codigo_indicacao TEXT NOT NULL UNIQUE,
    indicado_por_account_id TEXT,
    indicacao_bonificada BOOLEAN NOT NULL DEFAULT FALSE,
    termos_aceitos_versao TEXT NOT NULL DEFAULT '1.0',
    termos_aceitos_em_iso TEXT NOT NULL,
    notificacoes JSONB NOT NULL,
    biometria_ativa BOOLEAN NOT NULL DEFAULT FALSE,
    dispositivos JSONB NOT NULL,
    tentativas_login_falhas INTEGER NOT NULL DEFAULT 0,
    bloqueado_ate_iso TEXT,
    profile_completed BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em_iso TEXT NOT NULL,
    excluida BOOLEAN NOT NULL DEFAULT FALSE,
    excluida_em_iso TEXT
  );`,
  `ALTER TABLE accounts ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN NOT NULL DEFAULT TRUE;`,
  `CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    uid TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL,
    display_name TEXT,
    role TEXT NOT NULL DEFAULT 'cliente',
    account_id TEXT REFERENCES accounts(account_id) ON DELETE SET NULL,
    two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    two_factor_secret TEXT,
    two_factor_recovery_hashes JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_secret TEXT;`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_recovery_hashes JSONB;`,
  `CREATE TABLE IF NOT EXISTS members (
    member_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    is_titular BOOLEAN NOT NULL DEFAULT TRUE,
    nome TEXT NOT NULL,
    avatar_url TEXT,
    data_nascimento TEXT NOT NULL,
    codigo_cartao TEXT NOT NULL UNIQUE,
    brinde_aniversario_usado_anos JSONB NOT NULL,
    bonus_aniversario_creditado_anos JSONB NOT NULL,
    debt_points INTEGER NOT NULL DEFAULT 0,
    criado_em_iso TEXT NOT NULL,
    removido BOOLEAN NOT NULL DEFAULT FALSE
  );`,
  `CREATE TABLE IF NOT EXISTS point_lots (
    lot_id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    source_type TEXT NOT NULL,
    source_sale_id TEXT,
    original_points INTEGER NOT NULL,
    remaining_points INTEGER NOT NULL,
    created_at_iso TEXT NOT NULL,
    expires_at_iso TEXT NOT NULL,
    expired BOOLEAN NOT NULL DEFAULT FALSE
  );`,
  `CREATE TABLE IF NOT EXISTS ledger_entries (
    entry_id TEXT PRIMARY KEY,
    member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    points_delta INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at_iso TEXT NOT NULL,
    sale_id TEXT,
    cupom_fiscal TEXT,
    reservation_id TEXT,
    purchase_total_reais REAL,
    cash_paid_reais REAL,
    points_paid_reais REAL,
    double_day_applied BOOLEAN DEFAULT FALSE,
    attendant_id TEXT,
    attendant_name TEXT,
    reason TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS reservations (
    reservation_id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    points_reserved INTEGER NOT NULL,
    discount_reais REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'ativa',
    created_at_iso TEXT NOT NULL,
    expires_at_iso TEXT NOT NULL,
    confirmed_at_iso TEXT,
    cancelled_at_iso TEXT,
    sale_id TEXT,
    purchase_total_reais REAL,
    confirmed_by_staff_id TEXT,
    confirmed_by_staff_name TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS sales (
    sale_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    cupom_fiscal TEXT NOT NULL,
    member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
    total_reais REAL NOT NULL,
    cash_paid_reais REAL NOT NULL,
    points_paid_reais REAL NOT NULL,
    points_used INTEGER NOT NULL DEFAULT 0,
    points_earned INTEGER NOT NULL DEFAULT 0,
    double_day_applied BOOLEAN NOT NULL DEFAULT FALSE,
    reservation_id TEXT,
    created_at_iso TEXT NOT NULL,
    attendant_id TEXT,
    attendant_name TEXT,
    reversed BOOLEAN NOT NULL DEFAULT FALSE,
    reversed_at_iso TEXT,
    reversal_reason TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS staff_users (
    staff_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    nome TEXT NOT NULL,
    login TEXT NOT NULL UNIQUE,
    email TEXT,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    two_factor_secret TEXT,
    two_factor_recovery_hashes JSONB,
    criado_em_iso TEXT NOT NULL
  );`,
  `ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS email TEXT;`,
  `ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS two_factor_enabled BOOLEAN NOT NULL DEFAULT FALSE;`,
  `ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS two_factor_secret TEXT;`,
  `ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS two_factor_recovery_hashes JSONB;`,
  `CREATE TABLE IF NOT EXISTS auth_otps (
    otp_id TEXT PRIMARY KEY,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at_iso TEXT NOT NULL,
    consumed_at_iso TEXT,
    created_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    audit_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    timestamp_iso TEXT NOT NULL,
    actor_type TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    action TEXT NOT NULL,
    target_description TEXT NOT NULL,
    reason TEXT,
    metadata JSONB
  );`,
  `CREATE TABLE IF NOT EXISTS notifications (
    notification_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    member_id TEXT,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    category TEXT NOT NULL,
    created_at_iso TEXT NOT NULL,
    read BOOLEAN NOT NULL DEFAULT FALSE,
    dedupe_key TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS campaigns (
    campaign_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    titulo TEXT NOT NULL,
    descricao TEXT NOT NULL,
    multiplicador_ou_bonus TEXT NOT NULL,
    ativa BOOLEAN NOT NULL DEFAULT TRUE,
    inicio_iso TEXT NOT NULL,
    fim_iso TEXT NOT NULL,
    criado_em_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS pos_api_keys (
    key_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    nome_caixa TEXT NOT NULL,
    prefixo TEXT NOT NULL,
    key_hash TEXT NOT NULL,
    ativa BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em_iso TEXT NOT NULL,
    ultimo_uso_iso TEXT,
    revogada_em_iso TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS visit_ratings (
    rating_id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    member_id TEXT NOT NULL REFERENCES members(member_id) ON DELETE CASCADE,
    sale_id TEXT,
    cupom_fiscal TEXT,
    stars INTEGER NOT NULL,
    comment TEXT NOT NULL,
    created_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS device_push_tokens (
    token_id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(account_id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL DEFAULT 'android',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
  );`,
  `CREATE TABLE IF NOT EXISTS idempotency_keys (
    idempotency_key TEXT PRIMARY KEY,
    scope TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    response_status INTEGER NOT NULL,
    response_body_json JSONB NOT NULL,
    expires_at_iso TEXT NOT NULL,
    created_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS connected_devices (
    device_id TEXT PRIMARY KEY,
    subject_type TEXT NOT NULL,
    subject_id TEXT NOT NULL,
    role TEXT NOT NULL,
    account_id TEXT REFERENCES accounts(account_id) ON DELETE CASCADE,
    member_id TEXT,
    staff_id TEXT,
    email TEXT,
    refresh_token_hash TEXT NOT NULL UNIQUE,
    device_name TEXT NOT NULL,
    platform TEXT NOT NULL DEFAULT 'web',
    biometric_bound BOOLEAN NOT NULL DEFAULT FALSE,
    last_active_at_iso TEXT NOT NULL,
    expires_at_iso TEXT NOT NULL,
    revoked_at_iso TEXT,
    created_at_iso TEXT NOT NULL
  );`,
];

let schemaReadyPromise: Promise<void> | null = null;

export async function ensureSchemaReady(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      for (const stmt of SCHEMA_STATEMENTS) {
        await executeRawSqlStatement(stmt);
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export function resetSchemaReadyCacheForTests(): void {
  schemaReadyPromise = null;
}
