import React, { useMemo, useState } from 'react';
import { Calendar, Clock, AlertTriangle, CheckCircle2, ArrowRight, Sparkles } from 'lucide-react';
import type { AppDatabase, Member } from '../../domain/types';
import { formatBRL, formatDateBR, getEffectiveNow } from '../../domain/loyaltyDomain';
import { atualizarAppConfig } from '../../services/loyaltyService';
import {
  PageHeader,
  UiCard,
  UiButton,
  UiEmptyState,
  UiErrorState,
  UiSegmentedControl,
  UiSkeleton,
} from '../ui';
import type { AppRoute } from '../../navigation/useRoute';

interface PontosVencerPageProps {
  db: AppDatabase;
  activeMember: Member;
  onDbChange: (nextDb: AppDatabase) => void;
  onBack: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const PontosVencerPage: React.FC<PontosVencerPageProps> = ({
  db,
  activeMember,
  onDbChange,
  onBack,
  onNavigate,
}) => {
  const rules = db.programRules;
  const now = getEffectiveNow(db);
  const [windowFilter, setWindowFilter] = useState<'30' | '60' | '90' | 'all'>('90');

  const activeLots = useMemo(() => {
    const nowMs = now.getTime();
    return db.lots
      .filter((l) => l.memberId === activeMember.memberId && !l.expired && l.remainingPoints > 0)
      .map((lot) => {
        const expDate = new Date(lot.expiresAtIso);
        const daysLeft = Math.ceil((expDate.getTime() - nowMs) / (1000 * 60 * 60 * 24));
        return {
          ...lot,
          daysLeft,
        };
      })
      .sort((a, b) => new Date(a.expiresAtIso).getTime() - new Date(b.expiresAtIso).getTime());
  }, [db.lots, activeMember.memberId, now]);

  const expiring30 = activeLots.filter((l) => l.daysLeft <= 30 && l.daysLeft >= 0);
  const expiring60 = activeLots.filter((l) => l.daysLeft <= 60 && l.daysLeft >= 0);
  const expiring90 = activeLots.filter((l) => l.daysLeft <= 90 && l.daysLeft >= 0);

  const filteredLots = useMemo(() => {
    if (windowFilter === '30') return expiring30;
    if (windowFilter === '60') return expiring60;
    if (windowFilter === '90') return expiring90;
    return activeLots;
  }, [windowFilter, expiring30, expiring60, expiring90, activeLots]);

  const totalPointsInWindow = filteredLots.reduce((acc, l) => acc + l.remainingPoints, 0);
  const totalReaisInWindow = totalPointsInWindow * rules.valorPontoReais;

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Pontos a vencer"
        subtitle={`Validade de ${rules.validadeMeses} meses a partir de cada ganho`}
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {db.appConfig.loadingSkeleton ? (
          <UiSkeleton lines={3} />
        ) : db.appConfig.simulatedError ? (
          <UiErrorState
            message="Não foi possível carregar os lotes de pontos."
            onRetry={() => onDbChange(atualizarAppConfig(db, { simulatedError: false }))}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Resumo em risco */}
              <UiCard className="lg:col-span-7 bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-0 border-b-[3px] border-[#FFD100] shadow-[0_14px_32px_rgba(181,4,4,0.22)]">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#FFF4CC]">
                      Total nos próximos{' '}
                      {windowFilter === 'all' ? `${rules.validadeMeses} meses` : `${windowFilter} dias`}
                    </span>
                    <div className="flex items-baseline gap-2 mt-1">
                      <span className="font-display text-3xl font-extrabold tabular-nums text-white">
                        {totalPointsInWindow}
                      </span>
                      <span className="text-sm font-semibold text-[#FFF4CC]">pontos</span>
                    </div>
                    <p className="text-xs text-[#FFF4CC] mt-0.5">
                      Equivale a <strong className="text-white">{formatBRL(totalReaisInWindow)}</strong> em descontos
                    </p>
                  </div>
                  <div className="w-11 h-11 rounded-2xl bg-black/20 border border-white/20 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5 text-[#FFD100]" />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3.5 border-t border-white/15 text-center">
                  <div className="bg-black/20 border border-white/10 rounded-xl p-2.5">
                    <p className="text-[10px] text-[#FFF4CC] uppercase font-bold">Até 30 dias</p>
                    <p className="text-sm font-extrabold text-[#FFD100] tabular-nums mt-0.5">
                      {expiring30.reduce((sum, l) => sum + l.remainingPoints, 0)} pts
                    </p>
                  </div>
                  <div className="bg-black/20 border border-white/10 rounded-xl p-2.5">
                    <p className="text-[10px] text-[#FFF4CC] uppercase font-bold">Até 60 dias</p>
                    <p className="text-sm font-extrabold text-white tabular-nums mt-0.5">
                      {expiring60.reduce((sum, l) => sum + l.remainingPoints, 0)} pts
                    </p>
                  </div>
                  <div className="bg-black/20 border border-white/10 rounded-xl p-2.5">
                    <p className="text-[10px] text-[#FFF4CC] uppercase font-bold">Até 90 dias</p>
                    <p className="text-sm font-extrabold text-white tabular-nums mt-0.5">
                      {expiring90.reduce((sum, l) => sum + l.remainingPoints, 0)} pts
                    </p>
                  </div>
                </div>
              </UiCard>

              {/* Dica de uso rápido */}
              <UiCard className="lg:col-span-5 bg-[#FFF4CC] border-[#EBC04D] flex flex-col justify-between">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white border border-[#EBC04D] text-[#D80607] flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="flex-1">
                    <h2 className="font-display text-xs font-extrabold text-[#7A0404] uppercase tracking-wider">
                      Use antes de vencer
                    </h2>
                    <p className="text-xs text-[#5A2918] mt-1 leading-relaxed">
                      O sistema consome automaticamente os lotes mais antigos primeiro (ordem FIFO). A partir de{' '}
                      <strong className="text-[#3F120C]">{rules.resgateMinimoPontos} pontos</strong> você já pode abater até{' '}
                      <strong className="text-[#3F120C]">{rules.resgateTetoPercentual}%</strong> da sua compra no caixa.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('pontos-no-caixa')}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#D80607] hover:underline cursor-pointer"
                >
                  Usar meus pontos no caixa agora
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </UiCard>
            </div>

            {/* Filtro por janela */}
            <UiSegmentedControl
              value={windowFilter}
              onChange={setWindowFilter}
              options={[
                { id: '30', label: '30 dias' },
                { id: '60', label: '60 dias' },
                { id: '90', label: '90 dias' },
                { id: 'all', label: 'Todos os lotes' },
              ]}
            />

            {/* Linha do tempo de lotes */}
            {filteredLots.length === 0 ? (
              <UiEmptyState
                icon={<CheckCircle2 className="w-6 h-6 text-emerald-700" />}
                title="Nenhum ponto vencendo neste período"
                description={`Seus pontos estão seguros! Cada lote dura ${rules.validadeMeses} meses a partir da data em que foi ganho.`}
                actionLabel={windowFilter !== 'all' ? 'Ver todos os lotes ativos' : undefined}
                onAction={windowFilter !== 'all' ? () => setWindowFilter('all') : undefined}
              />
            ) : (
              <div className="space-y-3">
                {filteredLots.map((lot) => {
                  const isUrgent = lot.daysLeft <= rules.avisoVencimentoDias;
                  const isWarning = lot.daysLeft > rules.avisoVencimentoDias && lot.daysLeft <= 60;
                  return (
                    <UiCard
                      key={lot.lotId}
                      className={
                        isUrgent
                          ? 'border-red-300 bg-red-50/80'
                          : isWarning
                          ? 'border-[#EBC04D] bg-[#FFF4CC]/80'
                          : ''
                      }
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isUrgent
                                ? 'bg-red-100 text-[#B50404]'
                                : isWarning
                                ? 'bg-[#FCE08B] text-[#8C5800]'
                                : 'bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607]'
                            }`}
                          >
                            {isUrgent ? (
                              <AlertTriangle className="w-5 h-5" />
                            ) : (
                              <Calendar className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-display text-sm font-extrabold text-[#3F120C]">
                                Vence em {formatDateBR(lot.expiresAtIso)}
                              </span>
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                  isUrgent
                                    ? 'bg-red-100 text-[#B50404]'
                                    : isWarning
                                    ? 'bg-[#FCE08B] text-[#8C5800]'
                                    : 'bg-[#FDF2E2] text-[#5A2918]'
                                }`}
                              >
                                {lot.daysLeft <= 0
                                  ? 'Vence hoje'
                                  : `Faltam ${lot.daysLeft} ${lot.daysLeft === 1 ? 'dia' : 'dias'}`}
                              </span>
                            </div>
                            <p className="text-xs text-[#5A2918] mt-0.5">
                              Ganho em {formatDateBR(lot.createdAtIso)} • Lote original de{' '}
                              {lot.originalPoints} pts
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-display text-base font-extrabold text-[#3F120C] tabular-nums">
                            {lot.remainingPoints} pts
                          </p>
                          <p className="text-[11px] font-bold text-emerald-700 tabular-nums">
                            {formatBRL(lot.remainingPoints * rules.valorPontoReais)}
                          </p>
                        </div>
                      </div>
                    </UiCard>
                  );
                })}
              </div>
            )}

            <UiButton variant="primary" fullWidth onClick={() => onNavigate('pontos-no-caixa')}>
              Simular e usar pontos no caixa
            </UiButton>
          </>
        )}
      </main>
    </div>
  );
};
