import React, { useMemo, useState } from 'react';
import {
  Ticket,
  XCircle,
  AlertCircle,
  Coins,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Lock,
  CheckCircle2,
  Percent,
  Calculator,
} from 'lucide-react';
import type { AppDatabase, Member } from '../domain/types';
import {
  calcularPontos,
  formatBRL,
  formatDateTimeBR,
  getEffectiveNow,
  saldoDoMembro,
} from '../domain/loyaltyDomain';
import { cancelarReservaService, reservarResgateService } from '../services/loyaltyService';
import { APP_CONFIG } from '../config/env';
import { loyaltyApiService } from '../services/loyaltyApiService';
import type { AppRoute } from '../navigation/useRoute';
import { BarcodeSVG } from './BrandAssets';
import { UiCountdown } from './ui';

export type CouponCategory = 'todos' | 'descontos' | 'produtos' | 'combos';

export interface RewardMilestone {
  points: number;
  percent: number;
  title: string;
  subtitle: string;
  highlight?: boolean;
  category?: Exclude<CouponCategory, 'todos'>;
  stubTop?: string;
  stubBottom?: string;
}

export const REWARD_MILESTONES: RewardMilestone[] = [
  {
    points: 20,
    percent: 2,
    title: 'Cupom de 2% OFF',
    subtitle: 'Desconto fixo de 2% sobre o total da compra no caixa',
    category: 'descontos',
  },
  {
    points: 50,
    percent: 5,
    title: 'No café da manhã',
    subtitle: '5% OFF no café da manhã • 50 pts',
    category: 'produtos',
  },
  {
    points: 100,
    percent: 10,
    title: 'Café + Pão na chapa',
    subtitle: 'Combo Especial (10% OFF) • 100 pts',
    highlight: true,
    category: 'combos',
    stubTop: 'Combo',
    stubBottom: 'Especial',
  },
  {
    points: 150,
    percent: 15,
    title: 'Pães e bolos fresquinhos',
    subtitle: '15% OFF no total da compra • 150 pts',
    category: 'produtos',
  },
  {
    points: 200,
    percent: 20,
    title: 'Em pães selecionados',
    subtitle: 'Desconto fixo de 20% direto no caixa • 200 pts',
    highlight: true,
    category: 'descontos',
  },
  {
    points: 250,
    percent: 25,
    title: 'Cupom de 25% OFF',
    subtitle: '25% OFF (1/4 do valor abatido) • 250 pts',
    category: 'descontos',
  },
  {
    points: 300,
    percent: 30,
    title: 'Combo Família na Padaria',
    subtitle: '30% OFF direto no caixa • 300 pts',
    category: 'combos',
    stubTop: '30%',
    stubBottom: 'OFF',
  },
  {
    points: 400,
    percent: 40,
    title: 'Cupom de 40% OFF',
    subtitle: 'Desconto especial de 40% no caixa • 400 pts',
    category: 'descontos',
  },
  {
    points: 500,
    percent: 50,
    title: 'Cupom Máximo 50% OFF',
    subtitle: 'Metade da compra abatida direto no caixa • 500 pts',
    highlight: true,
    category: 'descontos',
  },
];

export function pointsToFixedDiscountPercent(points: number, maxPercent = 50): number {
  return Math.min(maxPercent, Math.max(0, Math.floor(points / 10)));
}

interface ResgatarViewProps {
  db: AppDatabase;
  activeMember: Member;
  onDbChange: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
  onNavigatePage?: (route: AppRoute) => void;
}

const CATEGORY_TABS: { id: CouponCategory; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'descontos', label: 'Descontos' },
  { id: 'produtos', label: 'Produtos' },
  { id: 'combos', label: 'Combos' },
];

/** Marca d'água sutil de chapéu de chef para o canhoto esquerdo do cupom */
function TicketStubChefWatermark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 80 70"
      fill="none"
      className="pointer-events-none select-none absolute -right-2 -top-2 w-16 h-14 text-white/[0.10]"
    >
      <path
        d="M19 38V32C10 30 5 23 7 15C9 7 17 3 25 6C29 1 35 -2 42 -2C49 -2 55 1 59 6C67 3 75 7 77 15C79 23 74 30 65 32V38"
        stroke="currentColor"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17 39C27 36 57 36 67 39C68 43 67 46 63 47C53 44 31 44 21 47C17 46 16 43 17 39Z"
        fill="currentColor"
      />
    </svg>
  );
}

export const ResgatarView: React.FC<ResgatarViewProps> = ({
  db,
  activeMember,
  onDbChange,
  onDbHydrate,
  onNavigatePage,
}) => {
  const rules = db.programRules;
  const now = getEffectiveNow(db);

  const [activeCategory, setActiveCategory] = useState<CouponCategory>('todos');
  const [showSimulator, setShowSimulator] = useState(false);
  const [purchaseSimBrl, setPurchaseSimBrl] = useState<string>('50');
  const [selectedSimMilestone, setSelectedSimMilestone] = useState<number>(50);
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const balance = saldoDoMembro({
    memberId: activeMember.memberId,
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[activeMember.memberId] || 0,
    now,
    rules,
  });

  const availablePoints = Math.max(0, balance.availablePoints);

  const milestones = useMemo(
    () =>
      REWARD_MILESTONES.filter(
        (m) => m.points >= rules.resgateMinimoPontos && m.percent <= rules.resgateTetoPercentual
      ),
    [rules.resgateMinimoPontos, rules.resgateTetoPercentual]
  );

  // Na aba Todos, destaca primeiro os cupons icônicos (20%, Café da manhã, Combo Especial) seguidos dos demais
  const filteredCoupons = useMemo(() => {
    const priorityOrder = [200, 50, 100, 20, 150, 250, 300, 400, 500];
    const base =
      activeCategory === 'todos'
        ? [...milestones].sort(
            (a, b) =>
              (priorityOrder.indexOf(a.points) === -1 ? 99 : priorityOrder.indexOf(a.points)) -
              (priorityOrder.indexOf(b.points) === -1 ? 99 : priorityOrder.indexOf(b.points))
          )
        : milestones.filter((m) => m.category === activeCategory);
    return base;
  }, [activeCategory, milestones]);

  const activeReservations = db.reservations.filter(
    (r) => r.memberId === activeMember.memberId && r.status === 'ativa'
  );

  const purchaseVal = Math.max(0, Number(purchaseSimBrl) || 0);
  const simPercent = pointsToFixedDiscountPercent(selectedSimMilestone, rules.resgateTetoPercentual);
  const simDiscountBrl = Number(((purchaseVal * simPercent) / 100).toFixed(2));
  const simRemainingCashBrl = Math.max(0, Number((purchaseVal - simDiscountBrl).toFixed(2)));
  const simEarnedPoints = calcularPontos({
    valorPagoDinheiro: simRemainingCashBrl,
    purchaseDate: now,
    rules,
  });

  const handleRedeemMilestone = async (milestone: RewardMilestone) => {
    if (busyAction) return;
    setFeedback(null);
    if (balance.netPoints < 0 || availablePoints < milestone.points) {
      const missing = Math.max(0, milestone.points - availablePoints);
      setFeedback({
        type: 'info',
        text: `Faltam ${missing} pts para liberar "${milestone.title}" (${milestone.percent}% OFF · ${milestone.points} pts). Você tem ${availablePoints} pts livres.`,
      });
      return;
    }

    if (APP_CONFIG.dataMode === 'api') {
      setBusyAction(true);
      try {
        const res = await loyaltyApiService.createReservation(milestone.points);
        if (!res.ok || !res.data?.db) {
          setFeedback({
            type: 'error',
            text: (!res.ok && res.error) || 'Não foi possível resgatar este prêmio agora.',
          });
          return;
        }
        (onDbHydrate || onDbChange)(res.data.db);
        setFeedback({
          type: 'success',
          text: `Cupom "${milestone.title}" (${milestone.percent}% OFF · ${milestone.points} pts) liberado! Código ${res.data.reservation.code} válido por ${rules.reservaMinutos} minutos no caixa.`,
        });
        return;
      } finally {
        setBusyAction(false);
      }
    }

    const res = reservarResgateService(db, activeMember.memberId, milestone.points);
    if (!res.ok || !res.data) {
      setFeedback({
        type: 'error',
        text: res.error || 'Não foi possível resgatar este prêmio agora.',
      });
      return;
    }
    onDbChange(res.data.db);
    setFeedback({
      type: 'success',
      text: `Cupom "${milestone.title}" (${milestone.percent}% OFF · ${milestone.points} pts) liberado! Código ${res.data.reservation.code} válido por ${rules.reservaMinutos} minutos no caixa.`,
    });
  };

  const handleCancelReservation = async (resId: string) => {
    if (busyAction) return;
    setFeedback(null);
    if (APP_CONFIG.dataMode === 'api') {
      setBusyAction(true);
      try {
        const res = await loyaltyApiService.cancelReservation(resId);
        if (!res.ok || !res.data?.db) {
          setFeedback({
            type: 'error',
            text: (!res.ok && res.error) || 'Erro ao cancelar cupom.',
          });
          return;
        }
        (onDbHydrate || onDbChange)(res.data.db);
        setFeedback({
          type: 'info',
          text: 'Prêmio cancelado e pontos devolvidos integralmente para sua carteira.',
        });
        return;
      } finally {
        setBusyAction(false);
      }
    }

    const res = cancelarReservaService(db, resId);
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao cancelar cupom.' });
      return;
    }
    onDbChange(res.data);
    setFeedback({
      type: 'info',
      text: 'Prêmio cancelado e pontos devolvidos integralmente para sua carteira.',
    });
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Título Editorial da Página Cupons */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[30px] sm:text-[34px] font-extrabold text-[#7A0404] tracking-[-0.025em] leading-tight">
            Cupons
          </h1>
          <p className="mt-0.5 text-[14px] sm:text-[15px] font-medium text-[#5A2918]">
            Aproveite nossas ofertas especiais!
          </p>
        </div>

        <div className="rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] px-3.5 py-2 text-right shrink-0 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C5800] block">
            Seu Saldo
          </span>
          <span className="font-display text-lg font-extrabold text-[#D80607] tabular-nums leading-none">
            {availablePoints} <span className="text-xs font-semibold text-[#5A2918]">pts</span>
          </span>
        </div>
      </div>

      {/* Barra de Filtros Interativos: Todos · Descontos · Produtos · Combos */}
      <div
        role="tablist"
        aria-label="Filtrar cupons por categoria"
        className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        {CATEGORY_TABS.map((tab) => {
          const isSelected = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveCategory(tab.id)}
              className={`px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full text-[13px] sm:text-[13.5px] font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                isSelected
                  ? 'bg-gradient-to-b from-[#EC0908] to-[#B50404] text-white shadow-[0_6px_14px_rgba(216,6,7,0.28)] border border-[#B50404]'
                  : 'bg-[#FBF0E0] text-[#4E160F] border border-[#ECCD99] hover:border-[#D80607]/45'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-bold shadow-xs ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-[#FDF2E2] border-[#ECCD99] text-[#B50404]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Cupom Ativo Gerado (Code-128 pronto para leitura no PDV) */}
      {activeReservations.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-[15px] font-extrabold text-[#7A0404] flex items-center gap-1.5">
            <Ticket className="w-4 h-4 text-[#D80607]" />
            Cupom Ativo no Caixa ({activeReservations.length})
          </h2>
          {activeReservations.map((res) => {
            const rewardPercent = pointsToFixedDiscountPercent(
              res.pointsReserved,
              rules.resgateTetoPercentual
            );
            return (
              <div
                key={res.reservationId}
                className="bg-[#FFF9F0] rounded-[22px] border-2 border-[#D80607]/45 p-4 sm:p-5 shadow-[0_12px_28px_rgba(216,6,7,0.12)]"
              >
                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="relative px-4 py-3 bg-white rounded-2xl border border-[#F0D6A8] shrink-0 w-full sm:w-56 flex justify-center">
                    <span className="pointer-events-none absolute top-2 left-2 w-3.5 h-3.5 border-t-[3px] border-l-[3px] border-[#D80607] rounded-tl-md" />
                    <span className="pointer-events-none absolute top-2 right-2 w-3.5 h-3.5 border-t-[3px] border-r-[3px] border-[#D80607] rounded-tr-md" />
                    <span className="pointer-events-none absolute bottom-2 left-2 w-3.5 h-3.5 border-b-[3px] border-l-[3px] border-[#D80607] rounded-bl-md" />
                    <span className="pointer-events-none absolute bottom-2 right-2 w-3.5 h-3.5 border-b-[3px] border-r-[3px] border-[#D80607] rounded-br-md" />
                    <BarcodeSVG value={res.code} height={68} fgColor="#000000" bgColor="#FFFFFF" />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#EC0908] to-[#B50404] text-white text-[11px] font-bold">
                        <Percent className="w-3 h-3 text-[#FFD100]" />
                        {rewardPercent}% OFF NA COMPRA
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-semibold">
                        <UiCountdown
                          targetIso={res.expiresAtIso}
                          nowOverrideIso={db.appConfig.simulatedNowIso}
                          prefix="Expira em "
                        />
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-extrabold text-[#3F120C] mt-2">
                      Cupom de {rewardPercent}% de Desconto ({res.pointsReserved} pts)
                    </h3>
                    <p className="text-xs font-normal text-[#784F3A] mt-0.5">
                      Código:{' '}
                      <strong className="text-[#3F120C] font-mono font-bold text-sm">{res.code}</strong> · Criado
                      em {formatDateTimeBR(res.createdAtIso)}
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => handleCancelReservation(res.reservationId)}
                        className="px-3.5 py-1.5 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancelar e devolver {res.pointsReserved} pts
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lista de Cupons em Ticket com Canhoto nas Cores Oficiais da Logo (Vermelho #EC0908 + Detalhe Ouro #FFD100) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {filteredCoupons.map((meta) => {
          const isUnlocked = balance.netPoints >= 0 && availablePoints >= meta.points;
          const missing = Math.max(0, meta.points - availablePoints);
          const stubTop = meta.stubTop ?? `${meta.percent}%`;
          const stubBottom = meta.stubBottom ?? 'OFF';
          const isTextBadge = stubTop.length > 3;

          return (
            <button
              key={meta.points}
              type="button"
              onClick={() => handleRedeemMilestone(meta)}
              className={`w-full text-left rounded-[20px] overflow-hidden flex items-stretch border transition group cursor-pointer ${
                isUnlocked
                  ? 'border-[#ECCD99] bg-[#FDF5EA] shadow-[0_8px_22px_rgba(181,4,4,0.10)] hover:border-[#D80607]/60'
                  : 'border-[#EED8B8] bg-[#FDF5EA]/85 opacity-90 hover:border-[#D6A665]'
              }`}
            >
              {/* Canhoto Esquerdo Vermelho Oficial com Marca d'água Dourada Sutil */}
              <div className="w-[122px] sm:w-[134px] shrink-0 bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white flex flex-col items-center justify-center px-3 py-4 relative overflow-hidden">
                {/* Recorte semicircular esquerdo */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-2.5 top-1/2 -translate-y-1/2 w-5 h-7 rounded-r-full bg-[#FBEBD6]"
                />
                <div className="text-[#FFD100]/45">
                  <TicketStubChefWatermark />
                </div>

                <span
                  className={`relative z-10 font-display font-extrabold leading-none tracking-tight text-center ${
                    isTextBadge ? 'text-[22px] sm:text-[24px]' : 'text-[30px] sm:text-[32px]'
                  }`}
                >
                  {stubTop}
                </span>
                <span
                  className={`relative z-10 font-display font-bold leading-tight mt-0.5 text-center text-[#FFD100] ${
                    isTextBadge ? 'text-[16px] sm:text-[17px]' : 'text-[18px] sm:text-[20px]'
                  }`}
                >
                  {stubBottom}
                </span>
              </div>

              {/* Corpo Creme Direito com Título, Pontos/Status e Seta Vermelho Oficial */}
              <div className="flex-1 px-4 py-3.5 bg-gradient-to-b from-[#FDF6EC] to-[#F7E7D0] flex items-center justify-between gap-2.5 min-w-0">
                <div className="min-w-0">
                  <h3 className="font-display text-[15.5px] sm:text-[16.5px] font-bold text-[#3D120C] leading-snug">
                    {meta.title}
                  </h3>
                  <p className="text-[12px] font-medium text-[#7A4F38] mt-1 leading-snug">
                    {meta.subtitle}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[11.5px] font-bold tabular-nums">
                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Liberado · Resgatar ({meta.points} pts)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#B50404]">
                        <Lock className="w-3 h-3" />
                        Faltam {missing} pts
                      </span>
                    )}
                  </div>
                </div>

                <ChevronRight
                  className="w-5 h-5 text-[#D80607] shrink-0 group-hover:translate-x-0.5 transition-transform"
                  strokeWidth={2.5}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Aviso Inferior de Validade */}
      <div className="rounded-[18px] bg-[#F7E4CA]/90 border border-[#ECCD99] px-4 py-3 flex items-center gap-3 text-[13px] text-[#4E160F] font-medium shadow-2xs">
        <AlertCircle className="w-5 h-5 text-[#D80607] shrink-0" />
        <span>Cupons válidos apenas mediante apresentação no balcão.</span>
      </div>

      {/* Simulador de Economia e Atalho para Caixa (expansível para manter a tela limpa) */}
      <div className="rounded-[20px] bg-[#FDF5EA] border border-[#ECCD99] overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setShowSimulator((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-[13px] font-bold text-[#4E160F] hover:bg-[#FCECD7]/60 transition cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#D80607]" />
            Simular desconto na minha compra (R$)
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[#D80607] transition-transform ${
              showSimulator ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showSimulator && (
          <div className="px-4 pb-4 pt-2 border-t border-[#F0D6A8] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-bold text-[#5E2C1E] mb-1">
                    1. Escolha a meta de pontos:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {milestones.map((m) => (
                      <button
                        key={m.points}
                        type="button"
                        onClick={() => setSelectedSimMilestone(m.points)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                          selectedSimMilestone === m.points
                            ? 'bg-gradient-to-b from-[#EC0908] to-[#B50404] text-white shadow-xs'
                            : 'bg-[#F9EBDD] border border-[#ECCD99] text-[#5E2C1E] hover:border-[#D80607]'
                        }`}
                      >
                        {m.points} pts ({m.percent}%)
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#5E2C1E] mb-1">
                    2. Valor da sua compra (R$):
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={purchaseSimBrl}
                    onChange={(e) => setPurchaseSimBrl(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#ECCD99] text-sm font-bold text-[#3F120C] bg-white focus:outline-none focus:border-[#D80607]"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-[#5A2918]">Prêmio selecionado:</span>
                  <span className="px-2 py-0.5 rounded-lg bg-[#D80607] text-white font-bold">
                    {selectedSimMilestone} pts = {simPercent}% OFF
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A2918]">Desconto na compra:</span>
                  <span className="font-display font-bold text-emerald-700 tabular-nums">
                    - {formatBRL(simDiscountBrl)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A2918]">Valor final no caixa:</span>
                  <span className="font-display font-bold text-[#3F120C] tabular-nums">
                    {formatBRL(simRemainingCashBrl)}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-800 pt-1.5 border-t border-[#ECCD99]">
                  <span className="font-semibold">Novos pontos ganhos:</span>
                  <span className="font-bold tabular-nums">+{simEarnedPoints.finalPoints} pts</span>
                </div>
              </div>
            </div>

            {onNavigatePage && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigatePage('pontos-no-caixa')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] text-xs font-bold hover:bg-[#FFFDF9] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5" />
                  Como usar no Caixa
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
