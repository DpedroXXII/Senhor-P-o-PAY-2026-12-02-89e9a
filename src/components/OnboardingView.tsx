import React, { useState } from 'react';
import { ArrowRight, Sparkles, Barcode, ShieldCheck } from 'lucide-react';
import { SenhorPaoWordmark } from './BrandAssets';
import { formatBRL } from '../domain/loyaltyDomain';
import type { ProgramRules } from '../domain/types';

export function OnboardingView({
  rules,
  onComplete,
}: {
  rules: ProgramRules;
  onComplete: () => void;
}) {
  const [step, setStep] = useState(0);

  const slides = [
    {
      icon: Sparkles,
      title: 'Cada ida à padaria rende pontos de verdade',
      description: `A cada ${formatBRL(rules.reaisPorPonto)} pagos na Padaria Senhor Pão, você ganha 1 ponto. Cada ponto vale ${formatBRL(rules.valorPontoReais)} de desconto direto no caixa.`,
      highlight: `${formatBRL(rules.reaisPorPonto)} = 1 ponto · Validade de ${rules.validadeMeses} meses`,
    },
    {
      icon: Barcode,
      title: 'Resgate simples e direto no caixa',
      description: `A partir de ${rules.resgateMinimoPontos} pontos, você gera um cupom de desconto ou código de barras para aplicar direto na sua compra.`,
      highlight: `Mínimo ${rules.resgateMinimoPontos} pts · Até ${rules.resgateTetoPercentual}% da compra`,
    },
    {
      icon: ShieldCheck,
      title: 'Metas de cupons com descontos fixos',
      description: `Acumule pontos e desbloqueie cupons progressivos: 20 pts = 2% OFF, 50 pts = 5% OFF, 100 pts = 10% OFF até ${rules.resgateTetoPercentual}% de desconto direto no caixa.`,
      highlight: '20 pts = 2% OFF · 50 pts = 5% OFF · 100 pts = 10% OFF',
    },
  ];

  const current = slides[step];
  const Icon = current.icon;

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col justify-between">
      {/* Cabeçalho pergaminho limpo com Logo Oficial */}
      <header className="relative w-full overflow-hidden pt-safe">
        <div className="relative z-10 max-w-lg lg:max-w-3xl mx-auto px-6 pt-5 pb-4">
          <div className="flex items-center justify-between gap-2">
            <span className="px-3 py-1 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-xs font-extrabold text-[#D80607] tabular-nums">
              {step + 1} de {slides.length}
            </span>
            <button
              type="button"
              onClick={onComplete}
              className="px-3.5 py-1.5 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[#4E160F] text-xs font-extrabold transition shadow-2xs cursor-pointer"
            >
              Pular
            </button>
          </div>

          <div className="mt-5 flex flex-col items-center text-center">
            <SenhorPaoWordmark />
            <p className="font-script text-2xl sm:text-3xl text-[#D80607] mt-1.5">
              Sempre uma delícia para você!
            </p>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg lg:max-w-2xl mx-auto px-5 py-6 flex flex-col items-center justify-center gap-6">
        <div className="w-full bg-[#FDF5EA]/95 rounded-[28px] border border-[#ECCD99] shadow-[0_14px_34px_rgba(181,4,4,0.08)] p-6 sm:p-8 flex flex-col items-center text-center gap-4 animate-view-enter">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border border-[#FFD100]/50 text-[#FFD100] flex items-center justify-center shadow-[0_8px_18px_rgba(216,6,7,0.24)]">
            <Icon className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl sm:text-[26px] font-extrabold text-[#7A0404] leading-snug">
            {current.title}
          </h1>
          <p className="text-sm text-[#5A2918] leading-relaxed max-w-md">
            {current.description}
          </p>
          <div className="w-full rounded-2xl bg-[#FFFBF5] border border-[#F0D6A8] px-4 py-3 text-xs font-bold text-[#9E0303]">
            {current.highlight}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {slides.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStep(idx)}
              aria-label={`Ir para tela ${idx + 1}`}
              className={`h-2.5 rounded-full transition-all cursor-pointer ${
                idx === step ? 'w-8 bg-[#D80607]' : 'w-2.5 bg-[#E5C694]'
              }`}
            />
          ))}
        </div>
      </main>

      <footer className="w-full max-w-lg lg:max-w-2xl mx-auto px-5 pb-8 pb-safe">
        <button
          type="button"
          onClick={() => {
            if (step < slides.length - 1) setStep(step + 1);
            else onComplete();
          }}
          className="w-full h-13 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-display font-bold text-[15px] flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(216,6,7,0.28),inset_0_1px_1px_rgba(255,228,160,0.35)] transition-all active:scale-[0.99] cursor-pointer"
        >
          {step < slides.length - 1 ? 'Continuar' : 'Começar agora'}
          <ArrowRight className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
}
