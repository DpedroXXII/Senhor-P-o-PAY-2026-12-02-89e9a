# Prompt de NOVAS PÁGINAS — Senhor Pão PAY

> **Como usar**
> 1. Aplique **antes** o `PROMPT_BACKEND_SEM_VISUAL.md` (este prompt usa as funções de `src/services/` e a lista `INTEGRACAO_UI_PENDENTE.md`).
> 2. Abra o mesmo projeto no AI Studio e cole tudo abaixo de "INÍCIO DO PROMPT".
> 3. Se ele parar, escreva **"continue da página X"**.
> 4. No fim, `npm run lint`, `npm test` e `npm run build` devem passar.
> 5. Se quiser só algumas páginas, apague as que não quer na seção 5 antes de colar.

---

## INÍCIO DO PROMPT

# TAREFA
Adicione ao projeto as **novas páginas** da seção 5, **no mesmo estilo visual do app atual**, ligadas aos serviços de `src/services/`. **Não escreva análise nem relatório.** Implemente, faça compilar e, no fim, liste em até 15 linhas as páginas criadas e onde cada uma é aberta.

# 1. REGRAS PARA NÃO QUEBRAR O QUE EXISTE
- **Não redesenhe nem refatore** as telas atuais (Carteira, Prêmios/Vouchers, Visitas, Perfil, Ajustes, Auth, modais). A barra de navegação inferior continua com as mesmas abas e rótulos (Início, Prêmios, Visitas, Perfil, Ajustes).
- Nas telas existentes só é permitido: **adicionar pontos de entrada** (um botão, cartão ou link por página nova, no padrão visual já usado ali) e, na tela de **Cadastro**, os campos novos da seção 5.1.
- Toda página nova usa **os dados e as regras de `services/` e `domain/`**: nenhum componente lê `localStorage` nem repete regra de negócio. Valores como "5 reais = 1 ponto", "20 pontos", "50%", "12 meses" **vêm da configuração (`ProgramRules`)**, nunca escritos no texto.
- Se uma função de serviço necessária não existir, **crie-a em `services/`** (não na tela).

# 2. IDENTIDADE VISUAL (siga o que já existe no projeto)
- Tokens em `src/index.css` (`--sp-primary #f24405`, `--sp-gold #ffb703`, `--sp-ground #f7f5f2`, `--sp-card`, `--sp-border`, `--sp-graphite`, estados de sucesso e erro) e tema Tailwind 4 do mesmo arquivo. Fonte **Plus Jakarta Sans**. Ícones **lucide-react**. Números com `tabular-nums`.
- Copie os padrões que já aparecem em `AuthView`, `SettingsView`, `VouchersView` e `QrCodeModal`: campos `h-12 rounded-xl` com fundo `#f2eee9`, borda `#e6dfd6` e foco laranja; cartões brancos arredondados com borda suave; botão principal laranja; títulos em peso extra-bold; seções com rótulo em caixa alta pequena.
- Animações existentes: `animate-view-enter` (entrada de página) e `animate-modal-pop` (modais). Respeite `prefers-reduced-motion`. Use `pt-safe` e `pb-safe` para as áreas seguras do celular.
- **Mobile primeiro** (360 px de largura), com o mesmo comportamento no desktop que o app atual já tem.
- Crie componentes reutilizáveis **novos** em `src/components/ui/` (cabeçalho de página com botão voltar, cartão, botão, campo de formulário, estado vazio, estado de erro, skeleton de carregamento, seletor segmentado, barra de progresso, folha/modal, contagem regressiva). **Não troque** os componentes atuais por eles.
- **Acessibilidade:** alvos de toque de pelo menos 44 px, `aria-label` em botões só com ícone, foco visível, contraste suficiente, foco preso nos modais.
- **Todos os textos em português do Brasil**, linguagem simples ("pontos", "desconto no caixa").

# 3. NAVEGAÇÃO PARA AS PÁGINAS NOVAS
- Hoje a navegação é por `activeTab`, sem roteador. **Sem adicionar bibliotecas**, crie uma navegação por pilha (`src/navigation/`): tipo `AppRoute`, hook `useRoute` com `push`, `back` e `replace`, e restauração da rolagem.
- As páginas novas abrem **por cima** das abas, em tela cheia, com cabeçalho e botão voltar.
- **Integre o botão voltar do Android:** atualize `src/utils/androidBridge.ts` (`resolveAndroidBackAction`) para fechar primeiro a página aberta, depois os modais, depois voltar de aba, e só então sair do app. **Atualize os testes** de `androidBridge.test.ts`.
- Rotas protegidas por **papel** (`cliente`, `atendente`, `gerente`, `admin`) usando `can(role, acao)` de `domain/permissions.ts`. Uma rota proibida mostra a página "Sem permissão".

# 4. ESTADOS OBRIGATÓRIOS EM TODA PÁGINA
Carregando (skeleton), vazio (com texto útil e botão), erro com **"Tentar de novo"**, sem internet, e sucesso (toast já existente). Formulários com validação em linha, botão desabilitado enquanto envia e mensagens claras.

# 5. PÁGINAS A CRIAR (em ordem de prioridade)

## 5.1 Cadastro completo e recuperação de senha (altera `AuthView` só nos campos)
- Campos novos: **data de nascimento** (máscara DD/MM/AAAA; se for menor de 18 anos, mostrar mensagem amigável explicando que o responsável cadastra o menor como dependente), **código de indicação** (opcional; preencher sozinho se a URL trouxer `?ref=`), **aceite dos termos** (caixa de seleção com links que abrem a página legal), **indicador de força da senha** (mínimo 8 caracteres).
- Página **"Confirme seu e-mail"**: campo de 6 dígitos, reenviar código com contagem regressiva, trocar e-mail.
- Fluxo **"Esqueci minha senha"** completo: pedir e-mail → página "Enviamos um link" → página **"Criar nova senha"** (nova senha e confirmação).
- Login: mostrar o **bloqueio temporário** após 5 erros, com contagem regressiva. O campo continua aceitando CPF ou e-mail.

## 5.2 Onboarding (3 telas, só no primeiro acesso)
Como juntar pontos, como usar no caixa, níveis e benefícios. Botões "Pular" e "Continuar", pontos de progresso. Lembrar que já foi visto.

## 5.3 Pontos no caixa (rota `pontos-no-caixa`)
- Mostra saldo em pontos **e em reais**.
- **Simulador:** campo "Valor da compra" (R$) que mostra "Você pode usar até N pontos (R$ X de desconto)", respeitando o mínimo de pontos por resgate, o desconto máximo de 50% da compra, o saldo e o bloqueio por saldo negativo (valores de `ProgramRules`). Quando não dá para usar, explica o motivo ("Faltam N pontos para o mínimo", "Saldo negativo: acumule mais pontos").
- **QR Code real** do perfil ativo (o mesmo da Carteira, em tamanho grande) com a instrução "Mostre ao atendente: ele aplica o desconto na hora". **Não existe reserva, prazo nem contagem regressiva:** quem resgata os pontos é o atendente (`resgatarPontos`).
- Quando o atendente resgatar, a página **atualiza sozinha** e mostra o comprovante (desconto aplicado, pontos usados e novo saldo).
- Seção "Meus usos" (histórico de resgates com comprovante).
- Ponto de entrada: cartão no topo da aba **Prêmios** e atalho na **Carteira**.
- Se o QR atual do app for só desenho, adicione a biblioteca `qrcode` para gerar QR de verdade (para esta e para a página 5.6).

## 5.4 Dependentes (rota `dependentes`)
- Lista de até 3 dependentes (nome, idade, nível, saldo), contador "2 de 3", botão adicionar.
- Formulário criar/editar: nome, data de nascimento (precisa ser menor de 18), **consentimento do responsável** (caixa de seleção com o texto legal). Remover com confirmação.
- **Seletor de perfil** na Carteira (um chip discreto no topo): alterna entre titular e dependentes; saldo, QR e nível passam a ser os do perfil escolhido. Guardar o perfil ativo no estado do app.
- Ponto de entrada: item na aba **Perfil**.

## 5.5 Indique amigos (rota `indicacao`)
Código pessoal com copiar, botão **Compartilhar** (API de compartilhamento do navegador ou do Capacitor, com cópia como alternativa), explicação da regra (valores vindos de `ProgramRules`), lista de indicados com status (**Aguardando 1ª compra**, **Bônus liberado**) e total de pontos ganhos por indicação.

## 5.6 Meu nível e benefícios (rota `nivel`)
Nível atual, faixas Bronze/Prata/Ouro, progresso em pontos ganhos nos últimos 12 meses, benefícios de cada nível, **dia de pontos em dobro** (vindo da configuração) e, para o Ouro, o **brinde de aniversário** com botão "Mostrar no caixa" (QR para o atendente confirmar, uso único por ano; antes do mês do aniversário, mostra quando fica disponível).

## 5.7 Pontos a vencer (rota `vencimentos`)
Linha do tempo dos lotes por data de vencimento (pontos que vencem nos próximos 30, 60 e 90 dias), total em risco, dica "use antes de vencer" com atalho para **Pontos no caixa**. Estado vazio quando nada vence.

## 5.8 Regulamento do Clube e documentos legais (rotas `regulamento`, `termos`, `privacidade`)
Páginas completas (os modais atuais de Ajustes continuam). O **Regulamento** é gerado a partir de `ProgramRules` (acúmulo, validade, níveis, bônus, resgate, estorno) para nunca divergir das regras. Cada documento mostra **versão**, data e, em Ajustes, o **histórico de aceites**. Link para o contato do encarregado de dados (LGPD).

## 5.9 Central de notificações (rota `notificacoes`)
O sino atual continua; acrescente "Ver todas" que abre a página, com filtros (Todas, Pontos, Campanhas, Avisos), "Marcar todas como lidas", agrupamento por data e atalho para as preferências de aviso.

## 5.10 Ajuda e contato (rota `ajuda`)
Perguntas frequentes em acordeão (como ganhar, usar, vencimento, estorno, dependentes, esqueci a senha), com respostas montadas a partir de `ProgramRules`; botão **Falar com a padaria** (link para WhatsApp configurável em `AppConfig`) e e-mail de contato.

## 5.11 Estados globais do aplicativo
Componentes e regras para: **sem internet** (faixa e página), **modo manutenção**, **atualização obrigatória** (versão mínima de `AppConfig`), **sessão expirada**, **página não encontrada**, **erro inesperado** (ErrorBoundary com "Tentar de novo"). Todos no mesmo estilo, com o logo.

## 5.12 Modo Atendente (rota `atendente`, só papel atendente ou gerente)
Tela pensada para uso rápido no balcão, em celular:
- **Ler QR** do cliente, do dependente ou do brinde (câmera quando disponível, e **campo para digitar ou colar o código** sempre).
- **Cartão do cliente:** nome, nível, saldo em pontos e reais, brinde disponível, alertas (saldo negativo, limite diário de resgates atingido).
- Ações: **Lançar compra** (número do cupom, valor pago em dinheiro, valor pago com pontos), **Resgatar pontos** (número do cupom + valor da compra + pontos a usar, com botão "Usar o máximo permitido"; mostra o desconto a aplicar e o novo saldo antes de confirmar), **Confirmar brinde de aniversário**, **Estornar venda** (cupom + motivo obrigatório).
- **Operações do turno:** lista das últimas ações do atendente.
- Confirmação antes de qualquer ação que mexe em pontos e mensagens de erro claras (cupom repetido, abaixo do mínimo de pontos, acima do teto de desconto, saldo insuficiente).

## 5.13 Painel Administrativo (entrada separada, desktop primeiro)
- **Não entra no app do cliente.** Crie uma **segunda entrada do Vite** (`admin/index.html` + `src/admin/`), para que o painel não seja empacotado no aplicativo do celular. Acesso só para `gerente` e `admin` (o gerente não altera as regras do programa).
- Layout com menu lateral. Seções:
  1. **Dashboard:** clientes ativos, pontos emitidos x usados x vencidos, passivo de pontos em reais, resgates e indicações por período, gráficos simples em SVG.
  2. **Regras do programa:** formulário de todos os valores de `ProgramRules` (inclui dia de pontos em dobro e nome do brinde do Ouro) com **calculadora de simulação** e confirmação antes de salvar.
  3. **Clientes:** busca por nome ou CPF mascarado, perfil, dependentes, extrato e **ajuste manual com motivo obrigatório**.
  4. **Atendentes:** criar, desativar e redefinir senha.
  5. **Auditoria:** lista filtrável do log (quem, o quê, quando, valores).
  6. **Campanhas e bônus:** criar, ativar e encerrar.
  7. **Chaves do PDV:** criar, trocar e revogar (a chave aparece **uma única vez** ao ser criada).
  8. **Dados da loja** (uma loja) e **exportação em CSV** dos relatórios.

## 5.14 Opcionais (só se sobrar tempo)
**Como chegar** à loja (endereço, horário, botão de rota) e **avaliação da visita** (nota de 1 a 5 e comentário após uma compra).

# 6. ORDEM DE EXECUÇÃO
1. Componentes de `ui/` e navegação por pilha (incluindo o botão voltar do Android e seus testes).
2. Estados globais (5.11).
3. Cadastro e recuperação de senha (5.1) e Onboarding (5.2).
4. Pontos no caixa (5.3), Meu nível (5.6) e Pontos a vencer (5.7).
5. Dependentes (5.4) e Indique amigos (5.5).
6. Regulamento e documentos (5.8), Notificações (5.9) e Ajuda (5.10).
7. Modo Atendente (5.12).
8. Painel Administrativo (5.13).
9. Opcionais (5.14).
Confirme que o app roda ao fim de cada etapa.

# 7. CRITÉRIOS DE PRONTO
- `npm run lint`, `npm test` e `npm run build` passam.
- As telas antigas continuam **idênticas**, exceto pelos pontos de entrada e pelos campos novos do Cadastro.
- Cada página nova tem estados de carregando, vazio, erro e sem internet.
- Nenhum texto de regra tem número fixo: tudo vem de `ProgramRules`.
- O botão voltar do Android fecha primeiro páginas e modais.
- O painel admin **não** aparece no pacote do aplicativo do celular.
- `INTEGRACAO_UI_PENDENTE.md` foi atualizado, marcando o que ficou pronto.

## FIM DO PROMPT
