# Guia de Integrações Pendentes — PDV & Login Apple (Senhor Pão PAY)

Este documento reúne o espaço reservado e o passo a passo exato para ativar as **duas integrações que dependem de sistemas externos / credenciais de terceiros**:
1. **Integração com PDV / Caixa físico**
2. **Login com Apple (Sign in with Apple)**

---

## 1. Integração com PDV (Ponto de Venda)

A API do backend para o PDV já está implementada, protegida por chave de API com hash SHA-256 e proteção contra duplicidade (`Idempotency-Key`). Enquanto o software do PDV físico ainda não está conectado, use o **Modo Caixa (`/api/v1/staff/*`)** no próprio aplicativo web para a equipe operar normalmente.

### Passo 1 — Gerar a chave no Painel Administrativo
1. Acesse o **Painel Administrativo** no app (login `admin` com 2FA obrigatório).
2. Vá na aba **Chaves PDV**.
3. Crie uma chave com o nome do terminal (ex.: `PDV Balcão Principal #01`).
4. **Copie a chave completa imediatamente** (`sp_live_...`), pois ela é exibida apenas uma vez e salva no Supabase apenas em hash.

### Passo 2 — Endpoints disponíveis para o software do PDV

#### A) Lançar compra (acúmulo de pontos)
- **URL:** `POST /api/v1/pos/purchases`
- **Headers obrigatórios:**
  - `Content-Type: application/json`
  - `X-POS-API-Key: <CHAVE_GERADA_NO_ADMIN>`
  - `Idempotency-Key: <ID_UNICO_DO_CUPOM>` (ex.: `cf-2026-00912`)
- **Payload JSON:**
```json
{
  "memberIdentifier": "SP-1001-01",
  "cupomFiscal": "CF-2026-00912",
  "totalReais": 55.00,
  "pointsPaidReais": 0
}
```
> `memberIdentifier` aceita o código do cartão (`SP-1001-01`), código de barras lido na carteira ou CPF (11 dígitos).

#### B) Confirmar reserva / cupom de desconto do cliente no caixa
- **URL:** `POST /api/v1/pos/redemptions/confirm`
- **Headers obrigatórios:**
  - `Content-Type: application/json`
  - `X-POS-API-Key: <CHAVE_GERADA_NO_ADMIN>`
  - `Idempotency-Key: <ID_UNICO_DA_OPERACAO>`
- **Payload JSON:**
```json
{
  "reservationCode": "RES-304120",
  "cupomFiscal": "CF-2026-00913",
  "totalReais": 40.00
}
```

### Exemplo de teste rápido via `curl`
```bash
curl -X POST https://SEU-DOMINIO/api/v1/pos/purchases \
  -H "Content-Type: application/json" \
  -H "X-POS-API-Key: sp_live_SUA_CHAVE" \
  -H "Idempotency-Key: teste-pdv-001" \
  -d '{"memberIdentifier":"SP-1001-01","cupomFiscal":"CF-TESTE-01","totalReais":50.00}'
```

---

## 2. Login com Apple (`Sign in with Apple`)

O backend já verifica a assinatura criptográfica **RS256** contra o JWKS oficial da Apple (`https://appleid.apple.com/auth/keys`) na rota `POST /api/v1/auth/oauth/apple` ([appleOAuthService.ts](src/services/appleOAuthService.ts)) e o frontend já está preparado em [AuthView.tsx](src/components/AuthView.tsx).

### O que falta para ativar em produção
1. **Conta Apple Developer (App Store):**
   - App ID (Bundle ID do Capacitor em `capacitor.config.ts`): `br.com.senhorpao.pay`
   - Habilitar a capability **Sign in with Apple** no App ID.
2. **Para login na Web (Services ID):**
   - No portal Apple Developer -> **Identifiers** -> criar um **Services ID** (ex.: `br.com.senhorpao.pay.web`).
   - Configurar o domínio de produção e a **Return URL** (`https://SEU-DOMINIO`).
3. **Preencher as variáveis no `.env`:**
```env
# Frontend (Web SDK Apple)
VITE_APPLE_SERVICE_ID="br.com.senhorpao.pay.web"

# Backend (aceita múltiplos audiences separados por vírgula: Web + App iOS)
APPLE_CLIENT_ID="br.com.senhorpao.pay.web,br.com.senhorpao.pay"
```
4. **No build nativo iOS (Capacitor):**
   - Ao abrir o projeto no Xcode em macOS (`npx cap add ios && npx cap open ios`), adicionar a capability **Sign in with Apple** no target do app.
