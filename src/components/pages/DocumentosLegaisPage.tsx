import React from 'react';
import { ShieldCheck, BookOpen, CheckCircle2, Mail, Scale } from 'lucide-react';
import type { AppDatabase, Account } from '../../domain/types';
import {
  WEEKDAY_NAMES_PT,
  formatBRL,
  formatDateTimeBR,
  mascararCPF,
} from '../../domain/loyaltyDomain';
import { PageHeader, UiCard, UiSegmentedControl } from '../ui';
import type { AppRoute } from '../../navigation/useRoute';

interface DocumentosLegaisPageProps {
  db: AppDatabase;
  account: Account | null;
  docType: 'regulamento' | 'termos' | 'privacidade';
  onBack: () => void;
  onChangeDoc: (route: Extract<AppRoute, 'regulamento' | 'termos' | 'privacidade'>) => void;
}

export const DocumentosLegaisPage: React.FC<DocumentosLegaisPageProps> = ({
  db,
  account,
  docType,
  onBack,
  onChangeDoc,
}) => {
  const rules = db.programRules;
  const store = db.store;

  const titles = {
    regulamento: 'Regulamento do Programa',
    termos: 'Termos de Uso',
    privacidade: 'Política de Privacidade (LGPD)',
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title={titles[docType]}
        subtitle={`Versão ${rules.versaoTermosAtual} • ${store.nome}`}
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        <UiSegmentedControl
          value={docType}
          onChange={(val) => onChangeDoc(val)}
          options={[
            { id: 'regulamento', label: 'Regulamento' },
            { id: 'termos', label: 'Termos' },
            { id: 'privacidade', label: 'Privacidade' },
          ]}
        />

        {/* Selo de versão e aceite do titular */}
        <UiCard className="bg-[#FDF2E2] border-[#ECCD99]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <p className="font-display text-xs font-extrabold text-[#7A0404]">
                Versão vigente: {rules.versaoTermosAtual}
              </p>
              {account ? (
                <p className="text-xs text-[#5A2918] mt-0.5">
                  Aceito na conta ({mascararCPF(account.cpfDigits)}) na versão{' '}
                  <strong className="text-[#3F120C]">{account.termosAceitosVersao}</strong> em{' '}
                  {formatDateTimeBR(account.termosAceitosEmIso)}
                </p>
              ) : (
                <p className="text-xs text-[#5A2918] mt-0.5">
                  Documento público oficial da {store.nome} (CNPJ {store.cnpj}).
                </p>
              )}
            </div>
          </div>
        </UiCard>

        {docType === 'regulamento' && (
          <UiCard className="space-y-4 text-xs text-[#5A2918] leading-relaxed">
            <div className="flex items-center gap-2 text-[#7A0404] font-display font-extrabold text-sm border-b border-[#ECCD99] pb-2.5">
              <BookOpen className="w-4 h-4 text-[#D80607]" />
              <span>Regulamento Oficial — Clube {store.nome}</span>
            </div>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">1. Como acumular pontos</h3>
              <p>
                A cada <strong className="text-[#3F120C]">{formatBRL(rules.reaisPorPonto)}</strong> pagos em dinheiro, cartão ou PIX em compras identificadas no caixa da {store.nome}, o cliente acumula <strong className="text-[#3F120C]">1 ponto</strong>. O cálculo utiliza arredondamento para baixo (piso), desconsiderando valores que não completem {formatBRL(rules.reaisPorPonto)}.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">2. Valor de cada ponto e uso no caixa</h3>
              <p>
                Cada <strong className="text-[#3F120C]">1 ponto</strong> acumulado equivale a <strong className="text-[#3F120C]">{formatBRL(rules.valorPontoReais)}</strong> de desconto direto no caixa.
              </p>
              <p>
                Para utilizar pontos na compra, é necessário ter saldo mínimo de <strong className="text-[#3F120C]">{rules.resgateMinimoPontos} pontos</strong> (equivalente a {formatBRL(rules.resgateMinimoPontos * rules.valorPontoReais)}). O desconto com pontos é limitado a até <strong className="text-[#3F120C]">{rules.resgateTetoPercentual}%</strong> do valor total da compra e a no máximo <strong className="text-[#3F120C]">{rules.limiteResgatesDia} {rules.limiteResgatesDia === 1 ? 'resgate' : 'resgates'} por dia</strong> por perfil.
              </p>
              <p>
                Em vendas mistas (parte paga em pontos e parte paga em dinheiro), apenas a parcela efetivamente paga em dinheiro gera novos pontos.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">3. Validade e ordem de consumo (FIFO)</h3>
              <p>
                Todos os lotes de pontos possuem validade de <strong className="text-[#3F120C]">{rules.validadeMeses} meses</strong> a contar da data do ganho, com aviso preventivo {rules.avisoVencimentoDias} dias antes do vencimento. No momento do resgate, o sistema consome automaticamente os pontos mais antigos primeiro (regra FIFO).
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">4. Metas de Cupons e Descontos Fixos</h3>
              <p>
                A cada 10 pontos acumulados, o cliente habilita 1% de desconto fixo por meta de cupom (20 pontos = 2% OFF, 50 pontos = 5% OFF, 100 pontos = 10% OFF, 150 pontos = 15% OFF, 200 pontos = 20% OFF, até o teto de {rules.resgateTetoPercentual}% da compra).
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">5. Bônus de Aniversário</h3>
              <p>
                Não há bônus de boas-vindas no cadastro. No mês de aniversário, o titular com ao menos uma compra registrada nos últimos {rules.validadeMeses} meses recebe <strong className="text-[#3F120C]">+{rules.bonusAniversarioPontos} pontos</strong>.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">6. Estorno de compras</h3>
              <p>
                Em caso de cancelamento ou devolução de compra que gerou pontos, os pontos correspondentes são estornados. Caso o cliente já tenha utilizado esses pontos, o saldo poderá ficar negativo, bloqueando novos resgates até que novas compras quitem o saldo pendente.
              </p>
            </section>
          </UiCard>
        )}

        {docType === 'termos' && (
          <UiCard className="space-y-4 text-xs text-[#5A2918] leading-relaxed">
            <div className="flex items-center gap-2 text-[#7A0404] font-display font-extrabold text-sm border-b border-[#ECCD99] pb-2.5">
              <Scale className="w-4 h-4 text-[#D80607]" />
              <span>Termos e Condições de Uso — {store.nome}</span>
            </div>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">1. Elegibilidade e Cadastro</h3>
              <p>
                O cadastro no aplicativo {store.nome} é individual e destinado a pessoas físicas maiores de 18 anos com CPF válido. Cada CPF pode manter apenas uma conta ativa no programa de fidelidade.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">2. Pessoalidade e Intransferibilidade</h3>
              <p>
                Os pontos, reservas e códigos de barras são pessoais, intransferíveis e não podem ser convertidos em dinheiro em espécie, servindo exclusivamente para descontos no caixa (até {rules.resgateTetoPercentual}% da compra) na {store.nome} (CNPJ {store.cnpj}).
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">3. Reservas e Prazo de Confirmação</h3>
              <p>
                Ao reservar pontos para uso no caixa, o código gerado tem validade de <strong className="text-[#3F120C]">{rules.reservaMinutos} minutos</strong>. Caso a reserva seja cancelada ou expire sem confirmação no caixa, os pontos retornam integralmente ao saldo disponível mantendo a data de validade original de cada lote.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">4. Segurança e Prevenção a Fraudes</h3>
              <p>
                Após {rules.maxTentativasLogin} tentativas inválidas de login, o acesso é bloqueado temporariamente por {rules.bloqueioLoginMinutos} minutos. O lançamento de compras exige número de cupom fiscal único (idempotente).
              </p>
            </section>
          </UiCard>
        )}

        {docType === 'privacidade' && (
          <UiCard className="space-y-4 text-xs text-[#5A2918] leading-relaxed">
            <div className="flex items-center gap-2 text-[#7A0404] font-display font-extrabold text-sm border-b border-[#ECCD99] pb-2.5">
              <ShieldCheck className="w-4 h-4 text-[#D80607]" />
              <span>Política de Privacidade e Proteção de Dados (LGPD)</span>
            </div>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">1. Dados Coletados e Mascaramento de CPF</h3>
              <p>
                Coletamos nome completo, CPF, data de nascimento, telefone, e-mail e histórico de compras/resgates exclusivamente para identificar sua carteira de fidelidade, calcular pontos e enviar avisos configurados por você. Seu CPF é exibido sempre mascarado (<code>***.123.456-**</code>) em todas as telas e relatórios.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">2. Segurança e Armazenamento dos Dados</h3>
              <p>
                Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), adotamos medidas técnicas e administrativas para proteger suas informações contra acessos não autorizados, mascarando seu CPF em telas e relatórios operacionais.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">3. Direitos do Titular (Portabilidade e Exclusão)</h3>
              <p>
                Você pode a qualquer momento exportar uma cópia completa dos seus dados cadastrais e histórico de pontos em formato JSON estruturado ou solicitar a exclusão definitiva e anonimização da sua conta na tela de Configurações.
              </p>
            </section>

            <section className="space-y-1">
              <h3 className="font-extrabold text-[#7A0404]">4. Encarregado de Dados (DPO) e Contato</h3>
              <p>
                Controladora: <strong className="text-[#3F120C]">{store.nome}</strong> • CNPJ {store.cnpj}.
              </p>
              <p>Endereço: {store.endereco}.</p>
              <div className="pt-2">
                <a
                  href="mailto:privacidade@senhorpao.com.br?subject=Solicitacao%20LGPD%20-%20Senhor%20Pao%20PAY"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#7A0404] font-extrabold hover:border-[#D80607] transition-colors"
                >
                  <Mail className="w-4 h-4 text-[#D80607]" />
                  Contatar Encarregado LGPD (privacidade@senhorpao.com.br)
                </a>
              </div>
            </section>
          </UiCard>
        )}
      </main>
    </div>
  );
};
