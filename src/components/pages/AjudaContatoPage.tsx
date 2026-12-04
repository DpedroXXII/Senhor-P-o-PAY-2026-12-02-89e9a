import React, { useState } from 'react';
import { HelpCircle, ChevronDown, ChevronUp, MessageCircle, Mail, MapPin, Clock } from 'lucide-react';
import type { AppDatabase } from '../../domain/types';
import { WEEKDAY_NAMES_PT, formatBRL } from '../../domain/loyaltyDomain';
import { PageHeader, UiCard } from '../ui';
import type { AppRoute } from '../../navigation/useRoute';

interface AjudaContatoPageProps {
  db: AppDatabase;
  onBack: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const AjudaContatoPage: React.FC<AjudaContatoPageProps> = ({
  db,
  onBack,
  onNavigate,
}) => {
  const rules = db.programRules;
  const store = db.store;
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const faqs = [
    {
      question: 'Como ganho pontos nas minhas compras?',
      answer: `Basta informar seu CPF ou apresentar o Código de Barras da sua carteira no caixa da ${store.nome}. A cada ${formatBRL(rules.reaisPorPonto)} pagos em dinheiro, cartão ou PIX, você ganha 1 ponto (arredondado para baixo).`,
    },
    {
      question: 'Como uso meus pontos para ganhar desconto no caixa?',
      answer: `Cada ponto vale ${formatBRL(rules.valorPontoReais)}. A partir de ${rules.resgateMinimoPontos} pontos acumulados, você pode abrir a página "Pontos no caixa", simular o valor da sua compra e apresentar seu código de barras ao atendente. O desconto com pontos pode abater até ${rules.resgateTetoPercentual}% do valor da compra, com limite de ${rules.limiteResgatesDia} ${rules.limiteResgatesDia === 1 ? 'resgate' : 'resgates'} por dia.`,
    },
    {
      question: 'Qual é o prazo de validade dos meus pontos?',
      answer: `Cada lote de pontos vale por ${rules.validadeMeses} meses a partir da data em que foi ganho. Quando você faz um resgate, o sistema usa automaticamente os pontos mais antigos primeiro (FIFO) para você não perder nada.`,
    },
    {
      question: 'O que acontece se uma compra for estornada?',
      answer: `Se uma compra for cancelada ou estornada no caixa, os pontos gerados por ela são descontados da sua carteira. Caso você já tenha utilizado esses pontos antes do estorno, seu saldo poderá ficar negativo e novos resgates ficarão bloqueados até que novas compras deixem o saldo positivo novamente.`,
    },
    {
      question: 'Esqueci minha senha de acesso. Como recupero?',
      answer: `Na tela de login, toque em "Esqueceu a senha?", informe seu e-mail ou CPF cadastrado e siga o passo a passo para criar uma nova senha.`,
    },
  ];

  const cleanPhone = store.telefone.replace(/\D/g, '');
  const whatsappUrl = `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(
    `Olá! Preciso de ajuda com o aplicativo ${store.nome} PAY.`
  )}`;

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Ajuda e Contato"
        subtitle="Perguntas frequentes e atendimento direto"
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {/* Falar com a padaria */}
        <UiCard className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-0 border-b-[3px] border-[#FFD100] shadow-[0_14px_32px_rgba(181,4,4,0.22)]">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-extrabold text-white">
                Falar com a padaria
              </h2>
              <p className="text-xs text-[#FFF4CC] mt-1">
                Atendimento rápido pelo WhatsApp {store.telefone} ou e-mail da {store.nome}.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-[#FFD100] hover:brightness-105 text-[#3F120C] text-xs font-extrabold transition shadow-[0_8px_18px_rgba(0,0,0,0.2)] whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                Chamar no WhatsApp
              </a>
              <a
                href="mailto:contato@senhorpao.com.br?subject=Atendimento%20Senhor%20Pao%20PAY"
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-[#FFF9F0] hover:bg-white text-[#3F120C] text-xs font-extrabold transition shadow-xs whitespace-nowrap"
              >
                <Mail className="w-4 h-4 text-[#D80607]" />
                Enviar E-mail
              </a>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#FFF4CC]">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-[#FFD100] shrink-0" />
              <span>{store.horario}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[#FFD100] shrink-0" />
                <span className="truncate">{store.endereco}</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('como-chegar')}
                className="text-[#FFD100] font-extrabold hover:underline shrink-0 cursor-pointer"
              >
                Ver mapa
              </button>
            </div>
          </div>
        </UiCard>

        {/* Perguntas frequentes */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-2xl bg-[#FFFBF5]/95 backdrop-blur-xs border border-[#ECCD99] px-4 py-2.5 shadow-2xs">
            <HelpCircle className="w-4 h-4 text-[#D80607]" />
            <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#7A0404]">
              Perguntas Frequentes (FAQ)
            </h2>
          </div>

          {faqs.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <UiCard key={idx} className="p-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 hover:bg-[#FDF2E2]/70 transition-colors cursor-pointer"
                >
                  <span className="font-display text-xs font-extrabold text-[#3F120C]">
                    {faq.question}
                  </span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-[#D80607] shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-[#7A4F38] shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 pt-3 text-xs text-[#5A2918] leading-relaxed border-t border-[#ECCD99] bg-[#FDF2E2]/50">
                    {faq.answer}
                  </div>
                )}
              </UiCard>
            );
          })}
        </div>

        {/* Links rápidos para documentos legais */}
        <UiCard className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#5A2918] font-semibold">Documentos oficiais:</span>
          <div className="flex items-center gap-4 font-extrabold text-[#D80607]">
            <button type="button" onClick={() => onNavigate('regulamento')} className="hover:underline cursor-pointer">
              Regulamento
            </button>
            <button type="button" onClick={() => onNavigate('termos')} className="hover:underline cursor-pointer">
              Termos
            </button>
            <button type="button" onClick={() => onNavigate('privacidade')} className="hover:underline cursor-pointer">
              Privacidade
            </button>
          </div>
        </UiCard>
      </main>
    </div>
  );
};
