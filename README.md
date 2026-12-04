# Senhor Pão PAY — Clube de Fidelidade

Frontend completo em **React 19 + TypeScript + Tailwind CSS v4 + Vite + Capacitor (Android/iOS)** para o programa de fidelidade da **Padaria Senhor Pão**.

O frontend está pronto e organizado para que o **backend** seja implementado no **Antigravity** — consulte **[`BACKEND_HANDOFF.md`](./BACKEND_HANDOFF.md)** para o contrato completo de API, schema de banco de dados, regras de negócio server-side, RBAC, OAuth Google/Apple e biometria.

---

## Pontos de Entrada

| App | Arquivo HTML | Entry TS | Uso |
| --- | --- | --- | --- |
| **App do Cliente + Modo Atendente** | `index.html` | `src/main.tsx` | Carteira, cupons/resgates, histórico, perfil, autenticação, biometria, modo caixa e telas de sistema (404, 403, offline, manutenção). |
| **Painel Administrativo** | `admin/index.html` | `src/admin/main.tsx` | Dashboard, parametrização de `ProgramRules`, base de clientes, equipe/atendentes, auditoria, campanhas, chaves de PDV e exportação CSV. |
| **App Android (Capacitor)** | `capacitor.config.ts` | `android/` | Build híbrido com biometria nativa (`@aparajita/capacitor-biometric-auth`) e botão voltar integrado. |

---

## Estrutura de Pastas

```text
src/
├── config/
│   └── env.ts                  # Configuração tipada de ambiente (VITE_API_BASE_URL, VITE_DATA_MODE, OAuth)
├── domain/
│   ├── types.ts                # Fonte única de verdade de todos os tipos e entidades do programa
│   ├── loyaltyDomain.ts        # Regras puras (FIFO, validade, resgate, estorno, aniversário, CPF)
│   ├── loyaltyDomain.test.ts   # Testes unitários das regras de negócio
│   ├── permissions.ts          # Matriz RBAC (cliente, atendente, gerente, admin)
│   └── seedDatabase.ts         # Dados iniciais para demonstração local
├── services/
│   ├── apiClient.ts            # Cliente HTTP fetch com Bearer JWT, refresh single-flight e Idempotency-Key
│   ├── apiClient.test.ts       # Testes unitários do apiClient
│   ├── backendContract.ts      # Contrato REST completo (API_ENDPOINTS, DTOs e LoyaltyBackendAdapter)
│   ├── biometricAuthService.ts # Wrapper do Capacitor Biometric Auth (Face ID / Touch ID / Digital)
│   └── loyaltyService.ts       # Implementação local atual (localStorage sp_db_v3) a ser migrada para a API
├── navigation/
│   └── useRoute.ts             # Navegação em pilha com resolução de rotas URL (inclui /offline, /403, /404)
├── utils/
│   ├── androidBridge.ts        # Integração de botão voltar e eventos Capacitor Android
│   ├── authFlowHelpers.ts      # Helpers do splash giratório de forno, máscaras e persistência de sessão
│   └── biometricHelpers.ts     # Mapeamento de sensores biométricos e mensagens de erro
├── components/
│   ├── AppSplashScreen.tsx     # Splash inicial com botão giratório de forno (0° a 220°C)
│   ├── BiometricGateScreen.tsx # Gate pós-splash de verificação biométrica
│   ├── AuthView.tsx            # Login, cadastro, verificação de e-mail, recuperação de senha e cards Google/Apple
│   ├── CarteiraView.tsx        # Home do cliente (código de barras, saldo, cupons)
│   ├── ResgatarView.tsx        # Catálogo de cupons e reserva de pontos no caixa
│   ├── HistoricoView.tsx       # Extrato detalhado e recibos
│   ├── PerfilView.tsx          # Perfil do titular e atalhos
│   ├── SettingsView.tsx        # Segurança, biometria, dispositivos, notificações e LGPD
│   ├── StaffModeView.tsx       # Modo atendente/caixa (lançar compra, resgatar, brinde aniversário, estorno)
│   ├── AdminPanelView.tsx      # Painel administrativo completo
│   ├── SpecialStates.tsx       # Telas de sistema: 404, 403, Offline, Manutenção, Atualização, Sessão Expirada, ErrorBoundary
│   ├── pages/                  # Páginas secundárias (Pontos no Caixa, Vencimentos, Indicação, Legais, Notificações, Ajuda, Como Chegar, Avaliar Visita)
│   └── ui/                     # Biblioteca base de componentes reutilizáveis
└── admin/
    └── main.tsx                # Entry point standalone do Painel Admin
```

---

## Scripts Disponíveis

```bash
npm install          # Instala dependências
npm run dev          # Inicia servidor Vite na porta 3000 (com proxy /api -> VITE_DEV_API_PROXY)
npm run typecheck    # Valida TypeScript (tsc --noEmit)
npm run test         # Executa todas as suítes de testes unitários (node:test + tsx)
npm run build        # Gera bundle de produção (app principal + painel admin)
npm run android:sync # Build web + sincronização Capacitor Android
```

---

## Regras do Produto (V1 Atual)

- **Sem dependentes**: todas as contas são individuais (titular 18+ anos com CPF único).
- **Sem níveis/faixas (sem Ouro, Prata, Bronze ou Diamante)**: todos os participantes do Clube Senhor Pão têm acesso igual ao dia de pontos em dobro e ao brinde anual de aniversário.
- **Identidade visual travada**: paleta laranja aquecido (`#E87428`, gradientes `#F0873E → #D4611B`, superfícies `#FFFDFB` / `#FFF5EC`), tipografia **Sora** + **Inter** + **JetBrains Mono**.
