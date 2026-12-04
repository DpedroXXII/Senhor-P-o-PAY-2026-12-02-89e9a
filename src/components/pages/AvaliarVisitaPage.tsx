import React, { useState } from 'react';
import { Star, CheckCircle2, MessageSquareHeart } from 'lucide-react';
import type { AppDatabase, Member } from '../../domain/types';
import { formatDateBR, formatBRL } from '../../domain/loyaltyDomain';
import { PageHeader, UiCard, UiButton } from '../ui';
import { avaliarVisita } from '../../services/loyaltyService';
import { APP_CONFIG } from '../../config/env';
import { loyaltyApiService } from '../../services/loyaltyApiService';

interface AvaliarVisitaPageProps {
  db: AppDatabase;
  activeMember: Member;
  initialCupomFiscal?: string;
  onDbChange: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
  onBack: () => void;
}

export const AvaliarVisitaPage: React.FC<AvaliarVisitaPageProps> = ({
  db,
  activeMember,
  initialCupomFiscal,
  onDbChange,
  onDbHydrate,
  onBack,
}) => {
  const recentPurchases = db.sales
    .filter((s) => s.memberId === activeMember.memberId && !s.reversed)
    .sort((a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime())
    .slice(0, 6);

  const [selectedCupom, setSelectedCupom] = useState<string>(
    initialCupomFiscal || recentPurchases[0]?.cupomFiscal || ''
  );
  const [stars, setStars] = useState<number>(5);
  const [comment, setComment] = useState<string>('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myRatings = (db.visitRatings || []).filter(
    (r) => r.memberId === activeMember.memberId
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    const matchedSale = recentPurchases.find((s) => s.cupomFiscal === selectedCupom);

    if (APP_CONFIG.dataMode === 'api') {
      setSubmitting(true);
      try {
        const apiRes = await loyaltyApiService.submitVisitRating({
          saleId: matchedSale?.saleId,
          cupomFiscal: selectedCupom || undefined,
          stars,
          comment,
        });
        if (!apiRes.ok || !apiRes.data?.db) {
          setError((!apiRes.ok && apiRes.error) || 'Erro ao enviar avaliação.');
          return;
        }
        (onDbHydrate || onDbChange)(apiRes.data.db);
        setSubmitted(true);
        setComment('');
        return;
      } finally {
        setSubmitting(false);
      }
    }

    const res = avaliarVisita(db, {
      memberId: activeMember.memberId,
      saleId: matchedSale?.saleId,
      cupomFiscal: selectedCupom || undefined,
      stars,
      comment,
    });
    if (!res.ok || !res.data) {
      setError(res.error || 'Erro ao enviar avaliação.');
      return;
    }
    onDbChange(res.data);
    setSubmitted(true);
    setComment('');
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Avaliar Visita"
        subtitle="Sua opinião ajuda a melhorar nossas fornadas e atendimento"
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {submitted ? (
          <UiCard className="text-center py-9 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-extrabold text-[#7A0404]">
              Obrigado pela sua avaliação!
            </h2>
            <p className="text-xs text-[#5A2918] max-w-xs mx-auto leading-relaxed">
              Nossa equipe lê cada comentário para deixar a {db.store.nome} cada vez melhor para você.
            </p>
            <div className="pt-2">
              <UiButton variant="secondary" onClick={() => setSubmitted(false)}>
                Enviar outra avaliação
              </UiButton>
            </div>
          </UiCard>
        ) : (
          <UiCard>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700"
                >
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-[#7A0404] mb-2 text-center">
                  Qual nota você dá para sua visita?
                </label>
                <div className="flex items-center justify-center gap-2 py-2.5 bg-[#FDF2E2] border border-[#ECCD99] rounded-2xl">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setStars(value)}
                      className="p-2 rounded-xl hover:bg-white/70 transition-colors cursor-pointer"
                      aria-label={`${value} estrelas`}
                    >
                      <Star
                        className={`w-8 h-8 transition-transform active:scale-95 ${
                          value <= stars
                            ? 'fill-[#FFD100] text-[#D80607]'
                            : 'text-[#DFC195]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <p className="text-center text-xs font-extrabold text-[#D80607] mt-2">
                  {stars === 5 && 'Excelente! Adorei a visita'}
                  {stars === 4 && 'Muito boa!'}
                  {stars === 3 && 'Regular'}
                  {stars === 2 && 'Pode melhorar'}
                  {stars === 1 && 'Tive um problema'}
                </p>
              </div>

              {recentPurchases.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-[#5A2918] mb-1">
                    Vincular a uma compra recente (opcional)
                  </label>
                  <select
                    value={selectedCupom}
                    onChange={(e) => setSelectedCupom(e.target.value)}
                    className="w-full rounded-xl border border-[#ECCD99] bg-[#FDF2E2] px-3.5 py-2.5 text-xs font-semibold text-[#3F120C] focus:outline-none focus:border-[#D80607] focus:bg-white"
                  >
                    <option value="">Visita geral (sem cupom específico)</option>
                    {recentPurchases.map((s) => (
                      <option key={s.saleId} value={s.cupomFiscal}>
                        {formatDateBR(s.createdAtIso)} • Cupom {s.cupomFiscal} ({formatBRL(s.totalReais)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#5A2918] mb-1">
                  Comentário ou sugestão (opcional)
                </label>
                <textarea
                  rows={3}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="O pão estava quentinho? Como foi o atendimento no balcão?"
                  className="w-full rounded-xl border border-[#ECCD99] bg-[#FDF2E2] px-3.5 py-2.5 text-xs text-[#3F120C] placeholder-[#9E6E52] focus:outline-none focus:border-[#D80607] focus:bg-white"
                />
              </div>

              <UiButton type="submit" variant="primary" fullWidth>
                Enviar avaliação
              </UiButton>
            </form>
          </UiCard>
        )}

        {myRatings.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 rounded-2xl bg-[#FFFBF5]/95 backdrop-blur-xs border border-[#ECCD99] px-4 py-2.5 shadow-2xs">
              <MessageSquareHeart className="w-4 h-4 text-[#D80607]" />
              <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#7A4F38]">
                Suas avaliações anteriores ({myRatings.length})
              </h3>
            </div>
            {myRatings.map((r) => (
              <UiCard key={r.ratingId} className="space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= r.stars ? 'fill-[#FFD100] text-[#D80607]' : 'text-[#DFC195]'
                        }`}
                      />
                    ))}
                    {r.cupomFiscal && (
                      <span className="ml-2 text-[10px] font-mono font-bold text-[#7A4F38]">
                        {r.cupomFiscal}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-[#7A4F38]">
                    {formatDateBR(r.createdAtIso)}
                  </span>
                </div>
                {r.comment && <p className="text-xs text-[#5A2918] mt-1">{r.comment}</p>}
              </UiCard>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
