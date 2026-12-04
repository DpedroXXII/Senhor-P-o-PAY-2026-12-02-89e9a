# Especificação Completa de Backend — Senhor Pão PAY (Handoff para Antigravity)

Este documento descreve **100% de tudo o que o aplicativo Senhor Pão PAY precisa no backend** — tela por tela, regra por regra, tabela por tabela, endpoint por endpoint, jobs agendados, integrações externas (Google/Apple OAuth, e-mail transacional, upload de avatar, push/notificações, PDV) e requisitos de segurança e LGPD.

O frontend está finalizado em modo local (`localStorage` via `src/services/loyaltyService.ts`) e pronto para ser conectado à API real usando os contratos já preparados em:
- `src/domain/types.ts` — fonte única de tipos e entidades
- `src/domain/loyaltyDomain.ts` — motor de regras puras (com 13 testes automatizados)
- `src/domain/permissions.ts` — matriz RBAC (`cliente`, `atendente`, `gerente`, `admin`)
- `src/services/backendContract.ts` — endpoints REST, DTOs e interface `LoyaltyBackendAdapter`
- `src/services/apiClient.ts` — cliente HTTP com Bearer JWT, refresh single-flight, timeout e `Idempotency-Key`
- `src/config/env.ts` e `.env.example` — configuração de ambiente e proxy `/api` no `vite.config.ts`

---

## 1. Regras Fechadas de Produto (NÃO criar recursos removidos)

- **SEM dependentes**: cada conta pertence a um único titular pessoa física (`>= 18` anos, 1 CPF único por conta). Não criar tabela, endpoint ou lógica de dependentes.
- **SEM níveis/faixas de cliente**: não existe Bronze, Prata, Ouro ou Diamante. Não criar colunas, metas ou badges de nível/tier.
- **Benefícios iguais para todos os participantes do Clube Senhor Pão**:
  - **Dia de pontos em dobro (`diaPontosDobro` + `multiplicadorDobro`)** vale para todos os clientes ativos.
  - **Bônus de aniversário (`bonusAniversarioPontos`)** e **brinde anual de aniversário (`brindeAniversarioNome`)** valem para todos os clientes ativos no mês de aniversário (1× por ano).

---

## 2. Mapa Completo: Tudo que o App Precisa de Backend (Tela por Tela)

### 2.1 Inicialização, Splash e Estados Globais (`AppSplashScreen`, `SpecialStates`)
- **`GET /api/v1/public/bootstrap`**: chamado no carregamento do app para obter `StoreInfo`, `ProgramRules`, flag `maintenanceMode` e `minSupportedAppVersion`.
- **Controle de estados globais via HTTP**:
  - `503 Service Unavailable` (ou `maintenanceMode: true`) → aciona tela **Em Manutenção**.
  - `426 Upgrade Required` (quando versão do app < `minSupportedAppVersion`) → aciona tela **Atualização Obrigatória**.
  - `401 Unauthorized` (quando refresh token falha/expira) → aciona tela **Sessão Expirada** e limpa credenciais.
  - `403 Forbidden` → aciona tela **Sem Permissão**.

### 2.2 Autenticação, Cadastro, OAuth Social e Biometria (`AuthView`, `BiometricGateScreen`)
1. **Login tradicional (`POST /api/v1/auth/login`)**:
   - Aceita **e-mail ou CPF** (11 dígitos) + senha.
   - Bloqueio automático por `rules.bloqueioLoginMinutos` (padrão 15 min) após `rules.maxTentativasLogin` (padrão 5) tentativas inválidas consecutivas.
   - Retorna `accessToken` (JWT curto, ex. 15 min), `refreshToken` (rotativo, 30 dias), `account` (com `cpfMasked`, **sem** senha e **sem** CPF aberto) e `member`.
   - Registra o dispositivo na tabela de sessões/dispositivos conectados.
2. **Cadastro de novo cliente (`POST /api/v1/auth/register`)**:
   - Valida CPF (dígitos verificadores + unicidade por `cpf_hash`), e-mail único, data de nascimento válida e idade `>= 18` anos, senha forte (`>= 8` caracteres), telefone e aceite explícito dos termos (`termosAceitosVersao` + timestamp).
   - Gera `codigoCartao` único (ex.: `SP-1042-01`) e `codigoIndicacao` único (ex.: `JULYANA10`).
   - Se informado `codigoIndicacaoUsado` (inclusive via query `?ref=`), valida existência e impede autoindicação (mesmo CPF/e-mail/conta), vinculando `indicadoPorAccountId`.
   - Dispara e-mail transacional com código OTP de 6 dígitos para confirmação.
3. **Confirmação de e-mail**:
   - `POST /api/v1/auth/verify-email` — valida OTP (TTL 15 min, limite de tentativas).
   - `POST /api/v1/auth/verify-email/resend` — reenvia código com rate limit / cooldown de 60s.
   - `POST /api/v1/auth/verify-email/change` — altera o e-mail pendente (validando unicidade) e envia novo OTP.
4. **Recuperação de senha**:
   - `POST /api/v1/auth/password/forgot` — envia OTP/token por e-mail (resposta genérica para evitar enumeração de contas).
   - `POST /api/v1/auth/password/reset` — valida código, atualiza hash da senha (`argon2id`/`bcrypt`), zera bloqueios e revoga sessões antigas.
5. **Login Social Google & Apple** (cards já prontos na UI de `AuthView.tsx`):
   - `POST /api/v1/auth/oauth/google` — valida `idToken` via JWKS do Google (`VITE_GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_ID`).
   - `POST /api/v1/auth/oauth/apple` — valida `idToken` via JWKS da Apple (`https://appleid.apple.com/auth/keys`) e persiste `fullName` enviado no primeiro login.
   - Se o usuário social ainda não possui CPF/data de nascimento cadastrados, retornar `requiresProfileCompletion: true` para completar cadastro obrigatório (`>= 18` anos + CPF único + aceite de termos).
6. **Autenticação Biométrica Pós-Splash (Capacitor)**:
   - O plugin `@aparajita/capacitor-biometric-auth` faz a leitura nativa (Face ID / Touch ID / Impressão Digital) no aparelho.
   - Após confirmação nativa, o app chama **`POST /api/v1/auth/biometric/verify`** (ou `POST /api/v1/auth/refresh`) usando o `refreshToken` vinculado ao dispositivo (`biometric_bound = true`) para emitir um novo `accessToken` válido.
   - Em produção nativa (Android/iOS), armazenar o `refreshToken` em armazenamento seguro do SO (Keychain/Keystore).

### 2.3 Carteira / Início e Código de Barras no Balcão (`CarteiraView`, `QrCodeModal`)
- **`GET /api/v1/me/wallet`**: retorna snapshot completo do cliente (dados da loja, regras vigentes, saldo calculado no servidor em pontos e reais, reserva ativa se houver, lotes, últimos lançamentos, campanhas ativas e contagem de notificações não lidas).
- **Código de Barras (Code-128) no balcão (NÃO usar QR Code)**:
  - O leitor do caixa faz a leitura via **código de barras Code-128** (`codigoCartao`, ex.: `SP-1001-01`) + código curto digitável no PDV (últimos 4 dígitos, ex.: `0101`) e códigos de barras de cupom/reserva (`RES-XXXXXX`).
  - Token dinâmico auxiliar rotacionado a cada `rules.qrDinamicoSegundos` (padrão 90s, formato `SP-MEM:{codigoCartao}:{token}`): o backend pode validar o token assinado de curta duração para confirmar leitura recente na tela, além da leitura direta do código de barras fixo do cartão pelo leitor óptico do PDV.

### 2.4 Cupons, Resgates e Pontos no Caixa (`ResgatarView`, `PontosNoCaixaPage`)
- A UI trabalha com faixas progressivas de desconto em cupons (`2%`, `5%`, `10%`, `15%`, `20%`, `25%`, `30%`, `40%`, `50% OFF` até `rules.resgateTetoPercentual`, onde cada ponto vale `rules.valorPontoReais`, padrão R$ 0,05) e reserva de pontos com código `RES-XXXXXX`.
- **`POST /api/v1/me/reservations`** (obrigatório header `Idempotency-Key`):
  - Valida no servidor dentro de transação SQL:
    1. Saldo líquido disponível (`netPoints - reservedPoints >= pointsToReserve`).
    2. Mínimo de pontos (`pointsToReserve >= rules.resgateMinimoPontos`).
    3. Teto de desconto percentual (`<= rules.resgateTetoPercentual`).
    4. Limite diário de resgates do cliente (`countToday < rules.limiteResgatesDia`).
    5. Apenas 1 reserva ativa simultânea por membro (ou cancela/impede duplicada).
  - Cria reserva com `expiresAt = now + rules.reservaMinutos` (padrão 10 min) e código único `RES-XXXXXX`.
- **`POST /api/v1/me/reservations/:reservationId/cancel`**: cancela reserva ativa e libera os pontos imediatamente mantendo a validade original de cada lote.

### 2.5 Histórico, Pontos a Vencer e Avaliação de Visita (`HistoricoView`, `ReceiptModal`, `PontosVencerPage`, `AvaliarVisitaPage`)
- **`GET /api/v1/me/ledger`**: extrato paginado filtrável por tipo (`acumulo`, `resgate`, `bonus_aniversario`, `bonus_indicacao`, `estorno`, `vencimento`, `ajuste_manual`) e período, com detalhes do recibo (`cupomFiscal`, `purchaseTotalReais`, `cashPaidReais`, `pointsPaidReais`, `doubleDayApplied`, `attendantName`).
- **`GET /api/v1/me/lots/expiring?days=30|60|90`**: retorna os lotes ativos (`remainingPoints > 0 && !expired`) ordenados por `expiresAt ASC` e o total em risco no período.
- **`POST /api/v1/me/visit-ratings`**: registra nota de 1 a 5 estrelas + comentário opcional vinculado à conta/compra recente (impedir avaliação duplicada para a mesma `saleId`).

### 2.6 Indicação de Amigos (`IndicacaoPage`)
- **`GET /api/v1/me/referrals`**: retorna o código de indicação do cliente, regras vigentes (`bonusIndicacaoPontos`, `indicacaoCompraMinimaReais`), lista de indicados (com nome parcial/mascarado e status **Aguardando 1ª compra** ou **Bônus liberado**) e total de pontos ganhos com indicações.
- A bonificação acontece **automaticamente no servidor** dentro da transação de lançamento da primeira compra qualificada do indicado (`totalReais >= rules.indicacaoCompraMinimaReais`), creditando `rules.bonusIndicacaoPontos` para indicador e indicado apenas 1 vez (`indicacaoBonificada = true`).

### 2.7 Perfil, Upload de Foto, Segurança, Notificações e LGPD (`PerfilView`, `SettingsView`, `NotificacoesPage`, `DocumentosLegaisPage`)
- **Atualização de perfil (`PATCH /api/v1/me/profile`)**: nome, telefone e preferências de notificação (`pontosAcumulados`, `campanhas`, `lembreteValidade`).
- **Upload de foto de perfil (`POST /api/v1/me/avatar`)**:
  - A UI em `PerfilView.tsx` possui o botão **"Trocar foto"** (hoje comprime para data URL no browser).
  - No backend: aceitar `multipart/form-data` ou URL pré-assinada (S3 / Cloud Storage / R2), validar MIME (`image/jpeg`, `image/png`, `image/webp`), limite máximo (ex.: 2 MB), remover EXIF e retornar a URL pública/CDN salva em `members.avatar_url`.
- **Troca de senha (`POST /api/v1/me/password`)**: exige senha atual válida e revoga outros dispositivos se solicitado.
- **Biometria e Dispositivos conectados**:
  - `PATCH /api/v1/me/security/biometrics` — salva preferência no perfil.
  - `GET /api/v1/me/security/devices` e `DELETE /api/v1/me/security/devices/:deviceId` — lista e revoga sessões/refresh tokens de outros aparelhos.
- **Central de Notificações**:
  - `GET /api/v1/me/notifications` e `POST /api/v1/me/notifications/read-all`.
  - Opcional para app mobile (Capacitor): `POST /api/v1/me/push-tokens` para registrar token FCM/APNs e enviar push respeitando `account.notificacoes`.
- **Documentos Legais dinâmicos (`DocumentosLegaisPage`)**:
  - Regulamento, Termos de Uso e Política de Privacidade usam `StoreInfo` e `ProgramRules` vivos do backend + histórico de aceite (`termosAceitosVersao`, `termosAceitosEmIso`).
- **LGPD**:
  - `GET /api/v1/me/lgpd/export` — exporta JSON completo dos dados do titular (perfil, lotes, extrato, vendas, reservas, notificações, avaliações).
  - `POST /api/v1/me/lgpd/delete` — anonimiza PII (nome, CPF, e-mail, telefone, avatar), revoga todas as sessões, marca `excluida = true` preservando integridade fiscal/contábil anônima do ledger/auditoria quando exigido por lei.

### 2.8 Modo Atendente / Caixa (`StaffModeView`) e Integração de PDV
Autenticação separada da equipe (`POST /api/v1/staff/auth/login`) com roles `atendente`, `gerente` ou `admin`:
1. **Busca do cliente (`GET /api/v1/staff/customers/lookup?q=`)**:
   - Localiza por código de barras do cartão (`SP-1001-01`), código curto (`0101`), código de barras de reserva (`RES-XXXXXX`), código dinâmico (`SP-MEM:...`), CPF (via `cpf_hash`) ou nome.
   - Retorna cartão do cliente com `cpfMasked`, saldo líquido/disponível, alertas (saldo negativo / limite diário atingido), reserva ativa e elegibilidade ao brinde de aniversário.
2. **Lançar compra (`POST /api/v1/staff/purchases`, header `Idempotency-Key`)**:
   - Valida unicidade de `cupomFiscal` por loja (idempotente).
   - Calcula pontos **exclusivamente sobre `valorPagoDinheiro = totalReais - pointsPaidReais`** (`Math.floor(cashPaid / rules.reaisPorPonto)`).
   - Aplica multiplicador do dia de pontos em dobro (`rules.diaPontosDobro` × `rules.multiplicadorDobro`) se aplicável.
   - Se o cliente tiver dívida residual (`debt_points > 0`), abate a dívida primeiro antes de criar o `PointLot` restante.
   - Credita bônus de aniversário (se elegível no mês e ainda não creditado no ano) e bônus de indicação (se for a 1ª compra qualificada).
   - Grava `SaleRecord`, `PointLot`, `LedgerEntry`, `NotificationItem` e `AuditLogEntry` atomicamente na mesma transação.
3. **Confirmar reserva no caixa (`POST /api/v1/staff/redemptions/confirm`, header `Idempotency-Key`)**:
   - Valida reserva ativa (não expirada, não confirmada), teto de desconto (`rules.resgateTetoPercentual`) sobre `totalReais`, limite diário e cupom fiscal único.
   - Consome lotes válidos em ordem **FIFO** (`ORDER BY expires_at ASC FOR UPDATE`).
   - Credita pontos sobre a parcela paga em dinheiro (`totalReais - discountReais`), marca reserva como `confirmada` e grava venda + ledger + auditoria.
4. **Resgate direto no balcão sem reserva prévia (`POST /api/v1/staff/redemptions/direct`, header `Idempotency-Key`)**:
   - Mesmas validações de mínimo, teto percentual (botão "Usar o máximo permitido"), limite diário e consumo FIFO, tudo em uma única transação atômica.
5. **Confirmar brinde de aniversário (`POST /api/v1/staff/birthday-gift/confirm`, header `Idempotency-Key`)**:
   - Valida que o cliente está no mês de aniversário e ainda não retirou o brinde no ano atual; adiciona o ano em `brindeAniversarioUsadoAnos` e gera `AuditLogEntry`.
6. **Estornar venda (`POST /api/v1/staff/sales/:saleId/reverse`)**:
   - **Restrito a `gerente` ou `admin`** (verificar RBAC no servidor!). Exige `reason` obrigatório.
   - Marca venda como `reversed = true` (impede duplo estorno).
   - Devolve pontos gastos na compra e estorna pontos ganhos; se o cliente já tiver gasto os pontos ganhos, registra o déficit em `debt_points` (saldo negativo) para abatimento automático em créditos futuros.
7. **Operações do turno (`GET /api/v1/staff/shift/operations`)**:
   - Lista vendas, resgates e estornos recentes do turno/atendente.
8. **API para PDV externo (`POST /api/v1/pos/purchases`, `POST /api/v1/pos/redemptions/confirm`)**:
   - Autenticação máquina-a-máquina via header `X-POS-API-Key` validada contra hash em `pos_api_keys` (atualizando `ultimoUsoIso` a cada chamada válida).

### 2.9 Painel Administrativo (`AdminPanelView` — entrada separada `admin/index.html`)
Acesso restrito a `gerente` e `admin`, respeitando `src/domain/permissions.ts`:
1. **Dashboard (`GET /api/v1/admin/dashboard`)**: KPIs agregados (total de membros, pontos em circulação, emitidos/resgatados em 30 dias, volume de vendas, série temporal para gráfico SVG, últimas avaliações e auditoria).
2. **Regras do Programa (`PUT /api/v1/admin/rules` — somente `admin`)**: valida limites mínimos/máximos, salva `ProgramRules` e registra diff completo em `audit_logs`.
3. **Clientes e Ajuste Manual (`GET /api/v1/admin/customers`, `POST /api/v1/admin/customers/:memberId/adjust` — ajuste somente `admin`)**: busca por nome/CPF mascarado/cartão; ajuste manual positivo (cria lote) ou negativo (consome FIFO ou gera dívida) exigindo `reason` e gravando auditoria.
4. **Equipe / Atendentes (`GET/POST /api/v1/admin/staff`, `PATCH .../toggle`, `POST .../reset-password` — somente `admin`)**: CRUD de usuários de caixa/gerência, bloqueio/desbloqueio e redefinição de senha.
5. **Auditoria (`GET /api/v1/admin/audit-logs`)**: filtros por ação, ator, texto e intervalo de datas (paginado, append-only).
6. **Campanhas (`GET/POST /api/v1/admin/campaigns`, `PATCH .../toggle`)**: criação e ativação/pausa de campanhas exibidas no app.
7. **Chaves de PDV (`GET/POST /api/v1/admin/pos-keys`, `POST .../rotate`, `POST .../revoke` — somente `admin`)**: gera chave criptograficamente segura (`crypto.randomBytes(32)`), salva **apenas o hash + prefixo** e retorna `plainTextKey` **uma única vez**.
8. **Dados da Loja e Exportação CSV (`PUT /api/v1/admin/store`, `GET /api/v1/admin/reports/{clientes|vendas|auditoria}.csv`)**: atualiza dados institucionais e gera CSVs com CPFs **sempre mascarados** e proteção contra CSV Formula Injection.

---

## 3. Jobs Agendados / Workers Necessários no Backend

O frontend hoje executa `runHousekeeping()` localmente; no backend isso deve rodar em **cron jobs** (além de verificação on-read nas operações financeiras):

1. **Expiração de Reservas (a cada 1 minuto)**:
   - Marca como `expirada` toda reserva `ativa` com `expires_at <= NOW()`.
2. **Expiração de Lotes de Pontos (diário às 00:05 BRT)**:
   - Localiza `point_lots` com `expired = false`, `remaining_points > 0` e `expires_at <= NOW()`.
   - Dentro de transação: marca `expired = true`, zera `remaining_points` e insere `ledger_entries` tipo `vencimento` com `points_delta = -remaining_points`.
3. **Alertas de Pontos a Vencer (diário às 09:00 BRT)**:
   - Localiza membros com lotes vencendo em `<= rules.avisoVencimentoDias` (padrão 30 dias).
   - Cria `NotificationItem` (e dispara push/e-mail se `notificacoes.lembreteValidade === true`), deduplicado por `dedupeKey` (ex.: `expiry-warn:{memberId}:{YYYY-MM}`).
4. **Crédito de Bônus de Aniversário (diário às 08:00 BRT)**:
   - Para membros no mês de aniversário cujo ano atual ainda não esteja em `bonus_aniversario_anos`, credita `rules.bonusAniversarioPontos` (com abatimento de eventual dívida) e envia notificação.

---

## 4. Blueprint do Banco de Dados (PostgreSQL)

Entidades alinhadas 1:1 com `src/domain/types.ts`:

1. `stores` (`store_id` PK, `nome`, `subtitulo`, `endereco`, `telefone`, `horario`, `cnpj`)
2. `program_rules` (`store_id` PK/FK, todos os campos de `ProgramRules`, `updated_at`, `updated_by_staff_id`)
3. `accounts` (`account_id` PK, `store_id` FK, `cpf_hash` UNIQUE, `cpf_encrypted`, `cpf_masked`, `email` UNIQUE, `email_verified`, `telefone`, `password_hash`, `oauth_google_sub` UNIQUE NULL, `oauth_apple_sub` UNIQUE NULL, `codigo_indicacao` UNIQUE, `indicado_por_account_id` FK NULL, `indicacao_bonificada`, `termos_aceitos_versao`, `termos_aceitos_em`, `notificacoes_json`, `biometria_ativa`, `tentativas_login_falhas`, `bloqueado_ate`, `excluida`, `excluida_em`, `created_at`)
4. `members` (`member_id` PK, `account_id` UNIQUE FK, `store_id` FK, `is_titular` DEFAULT true, `nome`, `avatar_url`, `data_nascimento`, `codigo_cartao` UNIQUE, `debt_points` DEFAULT 0, `brinde_aniversario_anos` `int[]`, `bonus_aniversario_anos` `int[]`, `created_at`)
5. `connected_devices` (`device_id` PK, `account_id` FK, `refresh_token_hash` UNIQUE, `nome`, `plataforma`, `biometric_bound`, `last_active_at`, `expires_at`, `revoked_at`)
6. `auth_otps` (`otp_id` PK, `account_id` FK, `purpose` `'email_verify' | 'password_reset'`, `code_hash`, `attempts`, `expires_at`, `consumed_at`, `created_at`)
7. `point_lots` (`lot_id` PK, `member_id` FK, `store_id` FK, `source_type`, `source_sale_id` NULL, `original_points`, `remaining_points`, `created_at`, `expires_at`, `expired` — **índice composto `(member_id, expired, expires_at)`**)
8. `ledger_entries` (`entry_id` PK, `member_id` FK, `store_id` FK, `type`, `points_delta`, `title`, `description`, `sale_id`, `cupom_fiscal`, `reservation_id`, `purchase_total_reais`, `cash_paid_reais`, `points_paid_reais`, `double_day_applied`, `attendant_id`, `attendant_name`, `reason`, `created_at` — **append-only**)
9. `reservations` (`reservation_id` PK, `code` UNIQUE, `member_id` FK, `account_id` FK, `store_id` FK, `points_reserved`, `discount_reais`, `status`, `created_at`, `expires_at`, `confirmed_at`, `cancelled_at`, `sale_id`, `purchase_total_reais`, `confirmed_by_staff_id`)
10. `sales` (`sale_id` PK, `store_id` FK, `cupom_fiscal`, `member_id` FK, `total_reais`, `cash_paid_reais`, `points_paid_reais`, `points_used`, `points_earned`, `double_day_applied`, `reservation_id`, `attendant_id`, `reversed`, `reversed_at`, `reversal_reason`, `created_at` — **`UNIQUE (store_id, cupom_fiscal)`**)
11. `staff_users` (`staff_id` PK, `store_id` FK, `nome`, `login`, `password_hash`, `role`, `ativo`, `created_at` — **`UNIQUE (store_id, login)`**)
12. `campaigns` (`campaign_id` PK, `store_id` FK, `titulo`, `descricao`, `multiplicador_ou_bonus`, `ativa`, `inicio_at`, `fim_at`, `created_at`)
13. `pos_api_keys` (`key_id` PK, `store_id` FK, `nome_caixa`, `prefixo`, `key_hash` UNIQUE, `ativa`, `ultimo_uso_at`, `revogada_at`, `created_at`)
14. `notifications` (`notification_id` PK, `account_id` FK, `member_id` FK NULL, `title`, `message`, `category`, `read`, `dedupe_key`, `created_at` — **`UNIQUE (account_id, dedupe_key)` parcial quando não nulo**)
15. `visit_ratings` (`rating_id` PK, `store_id` FK, `member_id` FK, `sale_id` NULL, `cupom_fiscal` NULL, `stars` CHECK 1..5, `comment`, `created_at`)
16. `audit_logs` (`audit_id` PK, `store_id` FK, `timestamp`, `actor_type`, `actor_id`, `actor_name`, `action`, `target_description`, `reason`, `metadata_json` — **append-only**)
17. `idempotency_keys` (`key` PK, `scope`, `request_hash`, `response_status`, `response_body_json`, `expires_at`, `created_at`)

---

## 5. Requisitos Obrigatórios de Segurança & Concorrência

- **Concorrência em pontos (anti double-spend)**: toda operação que altera saldo (reservar, confirmar resgate, resgate direto, estorno, ajuste manual) deve rodar em transação SQL com lock pessimista (`SELECT ... FROM members WHERE member_id = $1 FOR UPDATE` + `FOR UPDATE` nos `point_lots` ativos).
- **Idempotência real**: persistir `Idempotency-Key` em `idempotency_keys` (TTL 24h) para todas as rotas de escrita sensíveis (`purchases`, `reservations`, `redemptions`, `birthday-gift`).
- **Segredos e senhas**: senhas de clientes e equipe com `argon2id` (ou `bcrypt` custo >= 12); chaves de PDV com SHA-256 + salt/HMAC; CPF criptografado com AES-256-GCM + `cpf_hash` com pepper; nunca logar senhas, tokens, chaves de PDV ou CPF sem máscara.
- **Rate Limiting & Proteções HTTP**: rate limit estrito em `/auth/login`, `/auth/register`, `/auth/password/forgot`, `/auth/verify-email` e `/staff/auth/login`; validação estrita de payload (ex.: Zod) em todas as rotas; CORS restrito a `CORS_ORIGIN`; headers de segurança (`helmet`).
- **Checklist pré-produção no frontend**:
  - Quando `APP_CONFIG.appEnv === 'production'`, ocultar os botões de "Acesso rápido de demonstração" em `AuthView.tsx` e o botão "Ferramentas de teste" em `AppShell.tsx`.

---

## 6. Passo a Passo para o Antigravity Executar

1. Criar o servidor backend (Node.js + TypeScript + Express/Fastify + PostgreSQL + Drizzle/Prisma) escutando na porta `4000` (compatível com o proxy `/api` já configurado em `vite.config.ts`).
2. Criar o schema PostgreSQL da **Seção 4**, migrations e seed inicial (Padaria Senhor Pão, `DEFAULT_PROGRAM_RULES` e usuário inicial `admin`).
3. Portar/reutilizar as regras puras de `src/domain/loyaltyDomain.ts` e `src/domain/permissions.ts` no backend, mantendo os 13 cenários de teste verdes.
4. Implementar todos os endpoints declarados em `src/services/backendContract.ts` + `POST /api/v1/me/avatar` + jobs agendados da **Seção 3**.
5. Implementar `src/services/loyaltyApiService.ts` satisfazendo `LoyaltyBackendAdapter` via `createApiClient` (`src/services/apiClient.ts`).
6. Conectar `src/App.tsx`, `src/admin/main.tsx` e os botões Google/Apple em `src/components/AuthView.tsx` ao adaptador remoto quando `VITE_DATA_MODE=api`.
