import React, { useState } from 'react';
import {
  Ticket,
  Tag,
  Barcode,
  XCircle,
  CheckCircle2,
  Lock,
  Percent,
  Copy,
  Check,
} from 'lucide-react';
import {
  formatDateTimeBR,
  getEffectiveNow,
  saldoDoMembro,
} from '../domain/loyaltyDomain';
import { cancelarReservaService, reservarResgateService } from '../services/loyaltyService';
import { APP_CONFIG } from '../config/env';
import { loyaltyApiService } from '../services/loyaltyApiService';
import type { AppDatabase, LedgerEntry, Member } from '../domain/types';
import { BarcodeSVG } from './BrandAssets';
import { REWARD_MILESTONES, pointsToFixedDiscountPercent } from './ResgatarView';
import { UiCountdown } from './ui';

export function HistoricoView({
  db,
  activeMember,
  onDbChange,
  onDbHydrate,
}: {
  db: AppDatabase;
  activeMember: Member;
  onSelectEntry?: (entry: LedgerEntry) => void;
  onDbChange?: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
}) {
  const rules = db.programRules;
  const now = getEffectiveNow(db);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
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

  const activeVouchers = db.reservations.filter(
    (r) => r.memberId === activeMember.memberId && r.status === 'ativa'
  );

  const milestones = REWARD_MILESTONES.filter(
    (m) => m.points >= rules.resgateMinimoPontos && m.percent <= rules.resgateTetoPercentual
  );

  const handleActivateCoupon = async (points: number, percent: number) => {
    if (busyAction || (!onDbHydrate && !onDbChange)) return;
    setFeedback(null);
    if (APP_CONFIG.dataMode === 'api') {
      setBusyAction(true);
      try {
        const res = await loyaltyApiService.createReservation(points);
        if (!res.ok || !res.data?.db) {
          setFeedback({
            type: 'error',
            text: (!res.ok && res.error) || 'Não foi possível ativar o cupom agora.',
          });
          return;
        }
        (onDbHydrate || onDbChange)?.(res.data.db);
        setFeedback({
          type: 'success',
          text: `Cupom ${res.data.reservation.code} (${percent}% OFF) ativado! Apresente no caixa em até ${rules.reservaMinutos} minutos.`,
        });
        return;
      } finally {
        setBusyAction(false);
      }
    }
    if (!onDbChange) return;
    const res = reservarResgateService(db, activeMember.memberId, points);
    if (!res.ok || !res.data) {
      setFeedback({
        type: 'error',
        text: res.error || 'Não foi possível ativar o cupom agora.',
      });
      return;
    }
    onDbChange(res.data.db);
    setFeedback({
      type: 'success',
      text: `Cupom ${res.data.reservation.code} (${percent}% OFF) ativado! Apresente no caixa em até ${rules.reservaMinutos} minutos.`,
    });
  };

  const handleCancelVoucher = async (reservationId: string) => {
    if (busyAction || (!onDbHydrate && !onDbChange)) return;
    setFeedback(null);
    if (APP_CONFIG.dataMode === 'api') {
      setBusyAction(true);
      try {
        const res = await loyaltyApiService.cancelReservation(reservationId);
        if (!res.ok || !res.data?.db) {
          setFeedback({
            type: 'error',
            text: (!res.ok && res.error) || 'Erro ao cancelar cupom.',
          });
          return;
        }
        (onDbHydrate || onDbChange)?.(res.data.db);
        setFeedback({
          type: 'info',
          text: 'Cupom cancelado e pontos devolvidos integralmente ao seu saldo.',
        });
        return;
      } finally {
        setBusyAction(false);
      }
    }
    if (!onDbChange) return;
    const res = cancelarReservaService(db, reservationId);
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao cancelar cupom.' });
      return;
    }
    onDbChange(res.data);
    setFeedback({
      type: 'info',
      text: 'Cupom cancelado e pontos devolvidos integralmente ao seu saldo.',
    });
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="space-y-5 animate-view-enter">
      {/* Cabeçalho Meus Cupons — Vermelho Oficial & Amarelo Ouro */}
      <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] rounded-[26px] p-5 text-white shadow-[0_14px_32px_rgba(181,4,4,0.22)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#FFF4CC] flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-[#FFD100]" />
              Vouchers · Descontos Fixos
            </p>
            <h1 className="font-display text-2xl font-extrabold mt-1.5 tracking-tight">Meus Cupons</h1>
            <p className="text-xs font-normal text-[#FFF4CC] mt-1 leading-relaxed">
              Ative seus cupons por meta de pontos para usar direto no balcão
            </p>
          </div>

          <div className="bg-black/25 border border-white/20 rounded-2xl px-3.5 py-2.5 text-right shrink-0">
            <span className="text-[10px] uppercase tracking-[0.08em] text-[#FFF4CC] font-semibold block">
              Saldo Livre
            </span>
            <span className="font-display text-xl font-extrabold tabular-nums">
              {availablePoints} <span className="font-sans text-xs font-medium text-[#FFF4CC]">pts</span>
            </span>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-bold ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-[#FDF2E2] border-[#ECCD99] text-[#D80607]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Vouchers Ativos Prontos para o Balcão */}
      <div className="space-y-3">
        <h2 className="font-display text-[15px] font-extrabold text-[#7A0404] flex items-center gap-1.5 px-0.5">
          <Ticket className="w-4 h-4 text-[#D80607]" />
          Vouchers Ativos para o Caixa ({activeVouchers.length})
        </h2>

        {activeVouchers.length === 0 ? (
          <div className="bg-[#FFFBF5] rounded-[24px] border border-[#ECCD99] p-5 text-center space-y-1.5 shadow-xs">
            <div className="w-11 h-11 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center mx-auto">
              <Ticket className="w-5 h-5" />
            </div>
            <p className="font-display text-sm font-bold text-[#3F120C]">
              Nenhum voucher ativo no momento
            </p>
            <p className="text-xs font-normal text-[#5A2918]">
              Escolha um dos cupons desbloqueados abaixo para gerar seu código de barras de desconto no balcão.
            </p>
          </div>
        ) : (
          activeVouchers.map((res) => {
            const pct = pointsToFixedDiscountPercent(
              res.pointsReserved,
              rules.resgateTetoPercentual
            );
            return (
              <div
                key={res.reservationId}
                className="bg-[#FFFBF5] rounded-[24px] border-2 border-[#D80607]/40 p-5 shadow-[0_12px_30px_rgba(181,4,4,0.08)]"
              >
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="relative px-4 py-3.5 bg-white rounded-2xl border border-[#ECCD99] shrink-0 w-full sm:w-56 flex justify-center">
                    <span className="pointer-events-none absolute top-2 left-2 w-3.5 h-3.5 border-t-[3px] border-l-[3px] border-[#D80607] rounded-tl-md" />
                    <span className="pointer-events-none absolute top-2 right-2 w-3.5 h-3.5 border-t-[3px] border-r-[3px] border-[#D80607] rounded-tr-md" />
                    <span className="pointer-events-none absolute bottom-2 left-2 w-3.5 h-3.5 border-b-[3px] border-l-[3px] border-[#D80607] rounded-bl-md" />
                    <span className="pointer-events-none absolute bottom-2 right-2 w-3.5 h-3.5 border-b-[3px] border-r-[3px] border-[#D80607] rounded-br-md" />
                    <BarcodeSVG value={res.code} height={70} fgColor="#000000" bgColor="#FFFFFF" />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#EC0908] to-[#9E0303] text-white">
                        <Percent className="w-3 h-3 text-[#FFD100]" />
                        {pct}% OFF FIXO
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#D80607]">
                        <UiCountdown
                          targetIso={res.expiresAtIso}
                          nowOverrideIso={db.appConfig.simulatedNowIso}
                          prefix="Expira em "
                        />
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-extrabold text-[#3F120C] mt-2">
                      Cupom {pct}% de Desconto ({res.pointsReserved} pts)
                    </h3>
                    <p className="text-xs font-normal text-[#5A2918] mt-0.5">
                      Código no PDV: <strong className="text-[#3F120C] font-mono font-bold">{res.code}</strong>{' '}
                      · Emitido em {formatDateTimeBR(res.createdAtIso)}
                    </p>

                    <div className="mt-3 flex flex-wrap justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(res.code)}
                        className="px-3.5 py-1.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-[#D80607] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedCode === res.code ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copiar código
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCancelVoucher(res.reservationId)}
                        className="px-3.5 py-1.5 rounded-full border border-red-200 bg-red-50 text-[#B50404] hover:bg-red-100 text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancelar e devolver pontos
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Cupons Disponíveis por Meta de Pontos */}
      <div className="space-y-3">
        <h2 className="font-display text-[15px] font-extrabold text-[#7A0404] flex items-center gap-1.5 px-0.5">
          <Tag className="w-4 h-4 text-[#D80607]" />
          Cupons por Meta de Pontos (20 pts = 2%, 50 pts = 5%...)
        </h2>

        <div className="space-y-2.5">
          {milestones.map((meta) => {
            const isUnlocked = balance.netPoints >= 0 && availablePoints >= meta.points;
            const missing = Math.max(0, meta.points - availablePoints);

            return (
              <div
                key={meta.points}
                className={`rounded-2xl border p-4 flex items-center justify-between gap-3 transition ${
                  isUnlocked
                    ? 'bg-[#FFFBF5] border-[#ECCD99] shadow-2xs'
                    : 'bg-[#FDF2E2]/70 border-[#ECCD99]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center shrink-0 ${
                      isUnlocked
                        ? 'bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white shadow-xs'
                        : 'bg-[#F3DCBA] text-[#7A4F38]'
                    }`}
                  >
                    <span className="font-display text-base font-extrabold leading-none">{meta.percent}%</span>
                    <span className="text-[9px] font-semibold uppercase tracking-wider mt-0.5 text-[#FFD100]">OFF</span>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm font-bold text-[#3F120C] truncate">
                        Cupom {meta.percent}% de Desconto
                      </h3>
                      {isUnlocked ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 text-[10.5px] font-bold shrink-0">
                          <CheckCircle2 className="w-3 h-3" />
                          Disponível
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#D80607] text-[10.5px] font-semibold shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          Faltam {missing} pts
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-normal text-[#5A2918] truncate mt-0.5">
                      Meta: <strong className="font-bold text-[#3F120C]">{meta.points} pontos</strong> · {meta.subtitle}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => handleActivateCoupon(meta.points, meta.percent)}
                  className={`px-4 py-2 rounded-full text-xs font-bold shrink-0 flex items-center gap-1.5 transition ${
                    isUnlocked
                      ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white shadow-2xs cursor-pointer'
                      : 'bg-[#EED5B0] text-[#7A4F38] cursor-not-allowed'
                  }`}
                >
                  <Barcode className="w-3.5 h-3.5" />
                  <span>Ativar</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
