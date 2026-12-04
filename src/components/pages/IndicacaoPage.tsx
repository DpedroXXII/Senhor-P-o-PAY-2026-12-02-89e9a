import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Share2,
  Users,
} from 'lucide-react';
import { formatBRL, formatDateBR } from '../../domain/loyaltyDomain';
import type { AppDatabase } from '../../domain/types';
import { atualizarAppConfig } from '../../services/loyaltyService';
import {
  PageHeader,
  UiButton,
  UiCard,
  UiEmptyState,
  UiErrorState,
  UiSkeleton,
} from '../ui';

export function IndicacaoPage({
  db,
  accountId,
  onDbChange,
  onBack,
}: {
  db: AppDatabase;
  accountId: string;
  onDbChange: (nextDb: AppDatabase) => void;
  onBack: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const rules = db.programRules;
  const account = db.accounts.find((a) => a.accountId === accountId)!;
  const titular = db.members.find(
    (m) => m.accountId === accountId && m.isTitular
  )!;

  const referredFriends = useMemo(() => {
    return db.accounts
      .filter((a) => !a.excluida && a.indicadoPorAccountId === accountId)
      .map((refAcc) => {
        const refTitular = db.members.find(
          (m) => m.accountId === refAcc.accountId && m.isTitular
        );
        return {
          accountId: refAcc.accountId,
          nome: refTitular?.nome || refAcc.email,
          criadoEmIso: refAcc.criadoEmIso,
          bonificada: refAcc.indicacaoBonificada,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.criadoEmIso).getTime() - new Date(a.criadoEmIso).getTime()
      );
  }, [db.accounts, db.members, accountId]);

  const totalPointsEarnedFromReferrals = useMemo(() => {
    return db.ledger
      .filter(
        (l) =>
          l.memberId === titular.memberId &&
          l.type === 'bonus_indicacao' &&
          l.pointsDelta > 0
      )
      .reduce((sum, l) => sum + l.pointsDelta, 0);
  }, [db.ledger, titular.memberId]);

  const shareText = `Cadastre-se no Clube da ${db.store.nome} usando meu código ${account.codigoIndicacao}! Na sua 1ª compra a partir de ${formatBRL(
    rules.indicacaoCompraMinimaReais
  )}, você ganha +${rules.bonusIndicacaoPontos} pontos e eu também ganho +${
    rules.bonusIndicacaoPontos
  } pontos.`;

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(account.codigoIndicacao).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator
        .share({
          title: `Indicação ${db.store.nome}`,
          text: shareText,
        })
        .catch(() => {
          handleCopyCode();
        });
    } else {
      navigator.clipboard?.writeText(shareText).catch(() => {});
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Indique amigos"
        subtitle={`Ganhe +${rules.bonusIndicacaoPontos} pts por amigo`}
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {db.appConfig.loadingSkeleton ? (
          <UiSkeleton lines={3} />
        ) : db.appConfig.simulatedError ? (
          <UiErrorState
            message="Não foi possível carregar suas indicações."
            onRetry={() =>
              onDbChange(atualizarAppConfig(db, { simulatedError: false }))
            }
          />
        ) : (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Cartão principal com código e regra */}
              <UiCard className="lg:col-span-8 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-2 border-[#FFD100] text-white flex items-center justify-center mx-auto shadow-xs">
                  <Gift className="w-6 h-6 text-[#FFD100]" />
                </div>

                <div className="space-y-1">
                  <h2 className="font-display text-lg font-extrabold text-[#7A0404]">
                    +{rules.bonusIndicacaoPontos} pontos para você e +{rules.bonusIndicacaoPontos} para seu amigo
                  </h2>
                  <p className="text-xs text-[#5A2918] leading-relaxed max-w-md mx-auto">
                    Compartilhe seu código pessoal. Quando seu amigo fizer a{' '}
                    <strong className="text-[#3F120C]">
                      1ª compra a partir de {formatBRL(rules.indicacaoCompraMinimaReais)}
                    </strong>{' '}
                    na {db.store.nome}, vocês dois recebem{' '}
                    <strong className="text-[#3F120C]">{rules.bonusIndicacaoPontos} pontos</strong> automaticamente.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-between gap-2">
                  <div className="text-left">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A4F38] block">
                      Seu código de indicação
                    </span>
                    <span className="font-mono text-lg font-extrabold text-[#3F120C] tracking-wider">
                      {account.codigoIndicacao}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="px-3.5 h-9 rounded-full bg-white border border-[#ECCD99] hover:border-[#D80607] text-xs font-extrabold text-[#3F120C] inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#D80607]" />
                        Copiar
                      </>
                    )}
                  </button>
                </div>

                <UiButton fullWidth onClick={handleShare}>
                  <Share2 className="w-4 h-4" />
                  Compartilhar convite com amigos
                </UiButton>
              </UiCard>

              {/* Resumo de pontos ganhos com indicações */}
              <div className="lg:col-span-4 grid grid-cols-2 lg:grid-cols-1 gap-3">
                <UiCard className="text-center py-5 flex flex-col justify-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A4F38] block">
                    Amigos cadastrados
                  </span>
                  <span className="font-display text-3xl font-extrabold text-[#3F120C] tabular-nums mt-1 block">
                    {referredFriends.length}
                  </span>
                </UiCard>
                <UiCard className="text-center py-5 flex flex-col justify-center bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-0 border-b-[3px] border-[#FFD100]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#FFF4CC] block">
                    Total ganho indicando
                  </span>
                  <span className="font-display text-3xl font-extrabold text-[#FFD100] tabular-nums mt-1 block">
                    +{totalPointsEarnedFromReferrals} pts
                  </span>
                </UiCard>
              </div>
            </div>

            {/* Lista de indicados e status */}
            <section className="space-y-2.5">
              <div className="rounded-2xl bg-[#FFFBF5]/95 backdrop-blur-xs border border-[#ECCD99] px-4 py-2.5 shadow-2xs">
                <h3 className="font-display text-sm font-extrabold text-[#7A0404]">
                  Seus amigos indicados
                </h3>
              </div>

              {referredFriends.length === 0 ? (
                <UiEmptyState
                  icon={<Users className="w-5 h-5" />}
                  title="Nenhum amigo indicado ainda"
                  description="Envie seu código pelo WhatsApp para começar a ganhar bônus."
                  actionLabel="Compartilhar meu código"
                  onAction={handleShare}
                />
              ) : (
                <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] shadow-[0_12px_30px_rgba(181,4,4,0.06)] divide-y divide-[#ECCD99] overflow-hidden">
                  {referredFriends.map((friend) => (
                    <div
                      key={friend.accountId}
                      className="p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-xs font-extrabold text-[#3F120C] truncate">
                          {friend.nome}
                        </p>
                        <p className="text-[11px] text-[#5A2918]">
                          Cadastrou-se em {formatDateBR(friend.criadoEmIso)}
                        </p>
                      </div>

                      {friend.bonificada ? (
                        <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Bônus liberado (+{rules.bonusIndicacaoPontos} pts)
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full bg-[#FFF4CC] border border-[#EBC04D] text-[#8C5800] text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0">
                          <Clock className="w-3.5 h-3.5" />
                          Aguardando 1ª compra
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
