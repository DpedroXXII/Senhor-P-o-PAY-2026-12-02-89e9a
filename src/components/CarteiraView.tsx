import React, { useState } from 'react';
import {
  Copy,
  Check,
  Trophy,
  AlertTriangle,
  ShieldAlert,
  CircleDot,
  ArrowRight,
  ChevronRight,
} from 'lucide-react';
import type { AppDatabase, Member, LedgerEntry, AppTab } from '../domain/types';
import { getEffectiveNow, saldoDoMembro } from '../domain/loyaltyDomain';
import { reservarResgateService } from '../services/loyaltyService';
import { APP_CONFIG } from '../config/env';
import { loyaltyApiService } from '../services/loyaltyApiService';
import type { AppRoute } from '../navigation/useRoute';
import { BarcodeSVG } from './BrandAssets';
import {
  REWARD_MILESTONES,
  type RewardMilestone,
} from './ResgatarView';

interface CarteiraViewProps {
  db: AppDatabase;
  activeMember: Member;
  onOpenQr: () => void;
  onNavigateTab: (tab: AppTab) => void;
  onSelectEntry: (entry: LedgerEntry) => void;
  onNavigatePage?: (route: AppRoute) => void;
  onOpenNotifications?: () => void;
  unreadNotificationsCount?: number;
  onDbChange?: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
}

/**
 * Ilustração vetorial leve de croissant dourado (0ms de carregamento, zero imagem externa).
 */
function CroissantVectorArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 180 116"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="sp-croissant-body" x1="20" y1="14" x2="155" y2="105" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8BD52" />
          <stop offset="48%" stopColor="#DF8322" />
          <stop offset="100%" stopColor="#A94F0D" />
        </linearGradient>
        <linearGradient id="sp-croissant-ridge" x1="50" y1="16" x2="128" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFD889" />
          <stop offset="100%" stopColor="#D6721A" />
        </linearGradient>
      </defs>
      {/* Sombra macia */}
      <ellipse cx="94" cy="102" rx="70" ry="9" fill="#B87336" fillOpacity="0.18" />
      {/* Corpo base do croissant */}
      <path
        d="M20 88C16 74 28 54 46 42C60 22 80 12 96 14C116 14 136 28 150 48C164 62 169 78 162 90C152 99 132 95 118 86C104 82 84 82 68 87C50 96 27 98 20 88Z"
        fill="url(#sp-croissant-body)"
      />
      {/* Camadas folhadas */}
      <path
        d="M54 34C66 20 84 13 98 15C114 17 129 28 139 43C124 38 106 36 89 39C74 42 61 48 50 56C47 47 49 39 54 34Z"
        fill="url(#sp-croissant-ridge)"
      />
      <path
        d="M68 25C79 35 84 52 79 72"
        stroke="#8C3D0A"
        strokeOpacity="0.45"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M95 16C101 32 100 54 95 76"
        stroke="#8C3D0A"
        strokeOpacity="0.45"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M120 24C122 39 117 58 111 77"
        stroke="#8C3D0A"
        strokeOpacity="0.45"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M42 48C50 58 53 71 49 85"
        stroke="#8C3D0A"
        strokeOpacity="0.38"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M141 47C139 59 133 72 126 84"
        stroke="#8C3D0A"
        strokeOpacity="0.38"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Brilhos dourados */}
      <path
        d="M73 27C85 21 97 21 107 26"
        stroke="#FFF0C2"
        strokeOpacity="0.72"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M48 45C56 38 64 35 71 35"
        stroke="#FFF0C2"
        strokeOpacity="0.58"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Marca d'água discreta de chapéu de chef no canto superior direito do cartão carmesim.
 */
function CrimsonCardChefWatermark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 110 96"
      fill="none"
      className="pointer-events-none select-none absolute -right-2 -top-2 w-28 h-24 text-white/[0.08]"
    >
      <path
        d="M26 52V44C14 42 7 32 10 21C13 10 24 4 35 9C40 1 49 -3 58 -3C67 -3 76 1 81 9C92 4 103 10 106 21C109 32 102 42 90 44V52"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24 53C37 49 79 49 92 53C94 58 92 62 87 64C74 60 42 60 29 64C24 62 22 58 24 53Z"
        fill="currentColor"
      />
      <path
        d="M58 76C49 70 37 69 29 74C22 79 16 78 12 73C10 80 15 90 27 92C39 94 50 88 58 81C66 88 77 94 89 92C101 90 106 80 104 73C100 78 94 79 87 74C79 69 67 70 58 76Z"
        fill="currentColor"
      />
    </svg>
  );
}

export const CarteiraView: React.FC<CarteiraViewProps> = ({
  db,
  activeMember,
  onOpenQr,
  onNavigateTab,
  onNavigatePage,
  onDbChange,
  onDbHydrate,
}) => {
  const rules = db.programRules;
  const now = getEffectiveNow(db);
  const [copiedCode, setCopiedCode] = useState(false);
  const [redeemFeedback, setRedeemFeedback] = useState<string | null>(null);
  const [redeemingBusy, setRedeemingBusy] = useState(false);

  const balance = saldoDoMembro({
    memberId: activeMember.memberId,
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[activeMember.memberId] || 0,
    now,
    rules,
  });

  const activeReservations = db.reservations.filter(
    (r) => r.memberId === activeMember.memberId && r.status === 'ativa'
  );

  const availablePoints = Math.max(0, balance.availablePoints);

  // Calcula próxima meta de cupom
  const milestones = REWARD_MILESTONES.filter(
    (m) => m.points >= rules.resgateMinimoPontos && m.percent <= rules.resgateTetoPercentual
  );
  const nextMilestone =
    milestones.find((m) => availablePoints < m.points) ||
    milestones[milestones.length - 1] ||
    REWARD_MILESTONES[0];

  const missingPoints = Math.max(0, nextMilestone.points - availablePoints);
  const progressPercent = Math.min(
    100,
    Math.max(8, Math.round((availablePoints / Math.max(1, nextMilestone.points)) * 100))
  );

  const activeBarcodeValue =
    activeReservations.length > 0
      ? activeReservations[0].code
      : activeMember.codigoCartao;

  const handleCopyPdvCode = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(activeBarcodeValue).catch(() => {});
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleQuickRedeem = async (item: RewardMilestone) => {
    if (redeemingBusy) return;
    if (availablePoints < item.points || (!onDbHydrate && !onDbChange)) {
      onNavigateTab('resgatar');
      return;
    }

    if (APP_CONFIG.dataMode === 'api') {
      setRedeemingBusy(true);
      try {
        const res = await loyaltyApiService.createReservation(item.points);
        if (res.ok && res.data?.db) {
          (onDbHydrate || onDbChange)?.(res.data.db);
          setRedeemFeedback(
            `Cupom ${res.data.reservation.code} (${item.percent}% OFF · ${item.points} pts) gerado! Apresente no balcão.`
          );
          setTimeout(() => setRedeemFeedback(null), 5000);
          return;
        }
        onNavigateTab('resgatar');
        return;
      } finally {
        setRedeemingBusy(false);
      }
    }

    const res = reservarResgateService(db, activeMember.memberId, item.points);
    if (res.ok && res.data && onDbChange) {
      onDbChange(res.data.db);
      setRedeemFeedback(
        `Cupom ${res.data.reservation.code} (${item.percent}% OFF · ${item.points} pts) gerado! Apresente no balcão.`
      );
      setTimeout(() => setRedeemFeedback(null), 5000);
    } else {
      onNavigateTab('resgatar');
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Alerta de Saldo Negativo (se houver estorno) */}
      {balance.netPoints < 0 && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-900 shadow-xs">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">Saldo em recomposição ({balance.netPoints} pts)</p>
            <p className="mt-0.5">
              Novos resgates ficam suspensos até que próximas compras recomponham o saldo.
            </p>
          </div>
        </div>
      )}

      {redeemFeedback && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-[#FFFBF5] border border-[#F2CE91] text-[#B50404] text-xs font-extrabold flex items-center justify-between gap-2 shadow-sm"
        >
          <span>{redeemFeedback}</span>
          <button
            type="button"
            onClick={() => onNavigateTab('resgatar')}
            className="px-3 py-1.5 rounded-xl bg-[#D80607] text-white text-[11px] shrink-0 cursor-pointer"
          >
            Ver Cupom
          </button>
        </div>
      )}

      {/* Grid responsivo: 1 coluna fiel ao print no mobile, 2 colunas equilibradas no desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUNA PRINCIPAL (ESQUERDA): Cartão Vermelho Oficial "Seu voucher" + Saldo + Botão Balcão */}
        <div className="lg:col-span-6 space-y-3">
          {/* Card Vermelho Oficial "Seu voucher" com Ticket Picotado e Borda Dourada Sutil */}
          <section
            aria-label="Passe de Balcão Ativo"
            className="relative overflow-hidden rounded-[24px] p-4 sm:p-5 bg-gradient-to-br from-[#EC0908] via-[#CE0506] to-[#9E0303] border border-[#B50404] shadow-[0_14px_30px_rgba(216,6,7,0.24)]"
          >
            <CrimsonCardChefWatermark />

            <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#FFD100] shrink-0" aria-hidden="true" />
                <h2 className="font-display text-[17px] sm:text-[18px] font-bold text-white tracking-tight">
                  Seu voucher
                </h2>
                <span className="sr-only">Passe de Balcão Ativo</span>
              </div>

              <button
                type="button"
                onClick={handleCopyPdvCode}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 border border-[#FFD100]/40 text-white text-[11px] font-semibold transition cursor-pointer"
                title="Copiar código do voucher"
                aria-label="Copiar código do PDV"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#FFD100]" />
                    <span>Copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#FFD100]" />
                    <span>{activeReservations.length > 0 ? 'Cupom ativo' : 'Copiar'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Ticket Creme Picotado nas Laterais */}
            <div className="relative z-10 rounded-[18px] bg-[#FFF9F0] px-6 sm:px-8 py-4 shadow-[0_6px_16px_rgba(120,2,2,0.24)]">
              {/* Recortes picotados esquerda */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-2 top-[22%] w-4 h-4 rounded-full bg-[#D10506]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#C30405]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-2 bottom-[22%] w-4 h-4 rounded-full bg-[#B50404]"
              />
              {/* Recortes picotados direita */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-2 top-[22%] w-4 h-4 rounded-full bg-[#C70506]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#B90404]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-2 bottom-[22%] w-4 h-4 rounded-full bg-[#A80303]"
              />

              <div className="flex flex-col items-center justify-center">
                <BarcodeSVG
                  value={activeBarcodeValue}
                  height={82}
                  fgColor="#000000"
                  bgColor="#FFF9F0"
                  showText={false}
                  className="w-full max-w-[280px]"
                />
                <span className="mt-1.5 font-mono text-[14px] font-bold tracking-[0.14em] text-[#4E160F] tabular-nums">
                  {activeBarcodeValue}
                </span>
              </div>
            </div>
          </section>

          {/* Barra de Pontos: 175 Pontos Pão | Ver detalhes -> */}
          <div className="rounded-[18px] bg-[#FDF2E2] border border-[#ECCD99] px-4 py-2.5 shadow-[0_6px_16px_rgba(181,4,4,0.06)] flex items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5 min-w-0">
              <span className="font-display text-[36px] sm:text-[40px] font-extrabold text-[#D80607] tracking-[-0.03em] leading-none tabular-nums">
                {balance.netPoints < 0
                  ? balance.netPoints.toLocaleString('pt-BR')
                  : availablePoints.toLocaleString('pt-BR')}
              </span>
              <span className="font-display text-[14.5px] sm:text-[15.5px] font-bold text-[#4E160F] truncate">
                Pontos Pão
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="w-px h-7 bg-[#E5C694]" aria-hidden="true" />
              <button
                type="button"
                onClick={() =>
                  onNavigatePage ? onNavigatePage('pontos-no-caixa') : onNavigateTab('resgatar')
                }
                className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#FFF4CC] to-[#FCE08B] border border-[#EBC04D] hover:brightness-98 text-[#9E0303] text-[13px] font-bold inline-flex items-center gap-1 shadow-2xs transition cursor-pointer whitespace-nowrap"
              >
                <span className="underline underline-offset-2">Ver detalhes</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Botão Principal Vermelho Oficial: Apresentar no Balcão */}
          <button
            type="button"
            onClick={onOpenQr}
            className="w-full py-3.5 px-5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] hover:brightness-105 active:scale-[0.99] text-white font-display font-bold text-[16px] flex items-center justify-center border border-[#B50404] shadow-[0_10px_22px_rgba(216,6,7,0.30),inset_0_1px_1px_rgba(255,228,160,0.35)] transition cursor-pointer"
          >
            <span>Apresentar no Balcão</span>
          </button>
        </div>

        {/* COLUNA DIREITA: Card Próxima Recompensa (com croissant + barra dourada/vermelha) & Cupons Rápidos */}
        <div className="lg:col-span-6 space-y-4">
          {/* Card Próxima Recompensa */}
          <section
            onClick={() => onNavigateTab('resgatar')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onNavigateTab('resgatar');
              }
            }}
            className="relative overflow-hidden rounded-[24px] p-4 sm:p-5 bg-gradient-to-br from-[#FDF5EA] via-[#FCEEE0] to-[#F7E0C6] border border-[#ECCD99] shadow-[0_10px_26px_rgba(181,4,4,0.08)] hover:border-[#D80607]/45 transition cursor-pointer"
          >
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="min-w-0 pr-2">
                <div className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#4E160F]">
                  <Trophy className="w-4 h-4 text-[#E5A400] shrink-0" />
                  <span>Próxima recompensa</span>
                </div>

                <div className="mt-1.5 font-display text-[28px] sm:text-[30px] font-extrabold text-[#D80607] tracking-[-0.025em] leading-none">
                  {nextMilestone.percent}% OFF
                </div>

                <p className="mt-1 text-[13.5px] font-bold text-[#4E160F] tabular-nums">
                  {missingPoints > 0
                    ? `Faltam ${missingPoints} pts`
                    : 'Liberado! Toque para resgatar'}
                </p>
              </div>

              {/* Ilustração vetorial leve de croissant dourado (sem atraso de rede) */}
              <div className="shrink-0 -mr-3 -my-2">
                <CroissantVectorArt className="w-32 h-22 sm:w-40 sm:h-26 drop-shadow-[0_6px_10px_rgba(150,75,15,0.18)]" />
              </div>
            </div>

            {/* Barra de Progresso Amarelo Ouro da Logo -> Vermelho Oficial */}
            <div className="relative z-10 mt-3 w-full h-3.5 rounded-full bg-[#EBD3AE] overflow-hidden shadow-inner">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#FFD100] via-[#F59E0B] to-[#E30613] transition-all duration-500"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </section>

          {/* Aviso de pontos próximos do vencimento (quando aplicável) */}
          {balance.expiringSoonPoints > 0 && onNavigatePage && (
            <button
              type="button"
              onClick={() => onNavigatePage('vencimentos')}
              className="w-full flex items-center justify-between gap-2 text-xs text-[#9E0303] bg-[#FFF8EE]/90 hover:bg-white border border-[#ECCD99] px-4 py-2.5 rounded-2xl shadow-2xs transition cursor-pointer"
            >
              <span className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 text-[#E5A400] shrink-0" />
                {balance.expiringSoonPoints} pts vencem nos próximos {rules.avisoVencimentoDias} dias
              </span>
              <span className="font-extrabold text-[#D80607] whitespace-nowrap">Ver lotes →</span>
            </button>
          )}

          {/* Lista compacta de Cupons Disponíveis abaixo da dobra */}
          <section className="rounded-[22px] bg-[#FDF5EA]/92 border border-[#ECCD99] p-4 shadow-[0_8px_22px_rgba(181,4,4,0.05)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-[15px] font-bold text-[#7A0404]">
                Cupons em Destaque
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('resgatar')}
                className="text-xs font-bold text-[#D80607] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Ver todos
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2">
              {milestones.slice(0, 3).map((item) => {
                const canRedeem = balance.netPoints >= 0 && availablePoints >= item.points;
                return (
                  <div
                    key={item.points}
                    className="rounded-2xl bg-[#FFFBF5] border border-[#F0D6A8] px-3 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[#EC0908] to-[#B50404] border border-[#FFD100]/40 text-white flex flex-col items-center justify-center shrink-0 shadow-xs">
                        <span className="font-display text-sm font-extrabold leading-none">
                          {item.percent}%
                        </span>
                        <span className="text-[9px] font-bold text-[#FFD100] uppercase tracking-wider mt-0.5">
                          OFF
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-[13.5px] font-bold text-[#3F120C] truncate">
                          {item.title}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#7A4F38] tabular-nums">
                          <CircleDot className="w-3 h-3 text-[#D80607]" />
                          <span>{item.points} pts</span>
                          <span aria-hidden="true">·</span>
                          <span>{canRedeem ? 'Liberado' : `Faltam ${item.points - availablePoints} pts`}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleQuickRedeem(item)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition cursor-pointer ${
                        canRedeem
                          ? 'bg-gradient-to-b from-[#EC0908] to-[#B50404] hover:brightness-105 text-white shadow-xs'
                          : 'bg-[#FFF3CC] hover:bg-[#FFE699] text-[#8C5800] border border-[#ECCD77]'
                      }`}
                    >
                      Resgatar
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
