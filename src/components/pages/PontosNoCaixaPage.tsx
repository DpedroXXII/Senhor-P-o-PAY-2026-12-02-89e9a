import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Barcode,
  Receipt,
  Sparkles,
  Store,
} from 'lucide-react';
import {
  formatBRL,
  formatDateTimeBR,
  getEffectiveNow,
  saldoDoMembro,
} from '../../domain/loyaltyDomain';
import type { AppDatabase, LedgerEntry, Member } from '../../domain/types';
import {
  atualizarAppConfig,
  countMemberRedemptionsToday,
  resgatarPontos,
} from '../../services/loyaltyService';
import { DynamicMemberQr } from '../BrandAssets';
import {
  PageHeader,
  UiButton,
  UiCard,
  UiEmptyState,
  UiErrorState,
  UiField,
  UiSkeleton,
} from '../ui';

export function PontosNoCaixaPage({
  db,
  activeMember,
  onDbChange,
  onSelectEntry,
  onBack,
}: {
  db: AppDatabase;
  activeMember: Member;
  onDbChange: (nextDb: AppDatabase) => void;
  onSelectEntry: (entry: LedgerEntry) => void;
  onBack: () => void;
}) {
  const rules = db.programRules;
  const now = getEffectiveNow(db);

  const [purchaseInput, setPurchaseInput] = useState('40,00');
  const [recentAutoReceipt, setRecentAutoReceipt] = useState<LedgerEntry | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const balance = saldoDoMembro({
    memberId: activeMember.memberId,
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[activeMember.memberId] || 0,
    now,
    rules,
  });

  const redemptionsHistory = useMemo(
    () =>
      db.ledger
        .filter((l) => l.memberId === activeMember.memberId && l.type === 'resgate')
        .sort(
          (a, b) =>
            new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
        ),
    [db.ledger, activeMember.memberId]
  );

  const lastKnownRedemptionIdRef = useRef<string | undefined>(
    redemptionsHistory[0]?.entryId
  );

  // Atualiza automaticamente e exibe o comprovante quando um resgate acontece no caixa
  useEffect(() => {
    const latest = redemptionsHistory[0];
    if (latest && latest.entryId !== lastKnownRedemptionIdRef.current) {
      lastKnownRedemptionIdRef.current = latest.entryId;
      setRecentAutoReceipt(latest);
    }
  }, [redemptionsHistory]);

  const redemptionsToday = countMemberRedemptionsToday(db, activeMember.memberId);

  // Cálculo do simulador de desconto
  const purchaseReais = Math.max(
    0,
    Number(purchaseInput.replace(/\./g, '').replace(',', '.')) || 0
  );
  const maxDiscountByCapReais =
    (purchaseReais * rules.resgateTetoPercentual) / 100;
  const maxPointsByCap = Math.floor(
    (maxDiscountByCapReais + 1e-9) / rules.valorPontoReais
  );
  const usablePoints =
    balance.netPoints < 0
      ? 0
      : Math.max(0, Math.min(balance.availablePoints, maxPointsByCap));
  const usableDiscountReais = Number(
    (usablePoints * rules.valorPontoReais).toFixed(2)
  );
  const remainingCashToPay = Math.max(
    0,
    Number((purchaseReais - usableDiscountReais).toFixed(2))
  );

  // Motivo claro quando não puder usar
  let blockReason: string | null = null;
  if (balance.netPoints < 0) {
    blockReason = `Saldo negativo: acumule mais pontos (${balance.netPoints} pts pendentes de quitação).`;
  } else if (redemptionsToday >= rules.limiteResgatesDia) {
    blockReason = `Limite diário atingido (${rules.limiteResgatesDia} usos por dia).`;
  } else if (balance.availablePoints < rules.resgateMinimoPontos) {
    const missing = rules.resgateMinimoPontos - balance.availablePoints;
    blockReason = `Faltam ${missing} pontos para o mínimo de ${rules.resgateMinimoPontos} pontos (${formatBRL(
      rules.resgateMinimoPontos * rules.valorPontoReais
    )}).`;
  } else if (purchaseReais <= 0) {
    blockReason = 'Informe o valor da compra acima para calcular o desconto máximo.';
  } else if (usablePoints < rules.resgateMinimoPontos) {
    const minPurchaseNeeded =
      (rules.resgateMinimoPontos * rules.valorPontoReais) /
      (rules.resgateTetoPercentual / 100);
    blockReason = `Pelo teto de ${rules.resgateTetoPercentual}% da compra, o resgate mínimo de ${
      rules.resgateMinimoPontos
    } pts exige compra a partir de ${formatBRL(minPurchaseNeeded)}.`;
  }

  const handleSimulateCashierRedemption = () => {
    if (blockReason || usablePoints < rules.resgateMinimoPontos || busy) return;
    setSimError(null);
    setBusy(true);
    const defaultStaff = db.staff.find((s) => s.ativo) || {
      staffId: 'staff-caixa',
      storeId: db.store.storeId,
      nome: 'Caixa Padaria',
      login: 'caixa1',
      senha: '',
      role: 'atendente' as const,
      ativo: true,
      criadoEmIso: now.toISOString(),
    };
    const res = resgatarPontos(db, {
      memberIdentifier: activeMember.codigoCartao,
      purchaseTotalReais: purchaseReais,
      pointsToUse: usablePoints,
      staff: defaultStaff,
    });
    setBusy(false);
    if (!res.ok || !res.data) {
      setSimError(res.error || 'Não foi possível aplicar o desconto.');
      return;
    }
    onDbChange(res.data.db);
    setRecentAutoReceipt(res.data.ledgerEntry);
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Pontos no caixa"
        subtitle={`Desconto direto na ${db.store.nome}`}
        onBack={onBack}
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {db.appConfig.loadingSkeleton ? (
          <UiSkeleton lines={3} />
        ) : db.appConfig.simulatedError ? (
          <UiErrorState
            message="Não foi possível carregar o simulador de pontos no caixa."
            onRetry={() =>
              onDbChange(atualizarAppConfig(db, { simulatedError: false }))
            }
          />
        ) : (
          <>
            {/* Comprovante automático quando o atendente confirma no caixa */}
            {recentAutoReceipt && (
              <div
                role="status"
                className="p-4 rounded-[26px] bg-emerald-50 border-2 border-emerald-400 space-y-2 animate-modal-pop"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4" />
                    Desconto aplicado no caixa!
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectEntry(recentAutoReceipt)}
                    className="text-xs font-extrabold text-emerald-800 underline cursor-pointer"
                  >
                    Abrir comprovante
                  </button>
                </div>
                <p className="text-xs text-emerald-900 font-medium">
                  {recentAutoReceipt.description}
                </p>
              </div>
            )}

            {/* Saldo disponível em pontos E em reais */}
            <UiCard className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-0 border-b-[3px] border-[#FFD100] text-center space-y-2 shadow-[0_14px_32px_rgba(181,4,4,0.22)]">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FFF4CC]">
                Saldo disponível • {activeMember.nome}
              </p>
              <div className="flex items-baseline justify-center gap-2">
                <span className="font-display text-4xl font-extrabold tracking-tight tabular-nums text-white">
                  {balance.availablePoints}
                </span>
                <span className="text-sm font-bold text-[#FFD100]">pontos</span>
              </div>
              <p className="text-sm font-extrabold text-[#FFD100] tabular-nums">
                Equivale a {formatBRL(balance.availableReais)} em descontos
              </p>
              <p className="text-[11px] font-medium text-[#FFF4CC]">
                1 ponto = {formatBRL(rules.valorPontoReais)} • Mínimo de{' '}
                {rules.resgateMinimoPontos} pts • Até {rules.resgateTetoPercentual}% da compra
              </p>
            </UiCard>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Simulador: Valor da compra (R$) */}
              <UiCard className="lg:col-span-6 space-y-3.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center">
                    <Calculator className="w-4 h-4 text-[#D80607]" />
                  </div>
                  <h2 className="font-display text-sm font-extrabold text-[#7A0404]">
                    Simulador de desconto na compra
                  </h2>
                </div>

                <UiField
                  label="Valor da compra (R$)"
                  htmlFor="sim-valor-compra"
                  hint={`Calcula o máximo respeitando o teto de ${rules.resgateTetoPercentual}% e seu saldo.`}
                >
                  <input
                    id="sim-valor-compra"
                    type="text"
                    inputMode="decimal"
                    value={purchaseInput}
                    onChange={(e) => setPurchaseInput(e.target.value)}
                    placeholder="Ex.: 40,00"
                    className="w-full h-12 px-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-base font-extrabold text-[#3F120C] tabular-nums focus:outline-none focus:border-[#D80607] focus:bg-white"
                  />
                </UiField>

                {blockReason ? (
                  <div
                    role="alert"
                    className="p-3.5 rounded-2xl bg-[#FFF4CC] border border-[#EBC04D] flex items-start gap-2.5 text-xs text-[#5A2918]"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B50404]" />
                    <div className="space-y-0.5">
                      <p className="font-extrabold text-[#3F120C]">Não é possível usar pontos nesta compra</p>
                      <p>{blockReason}</p>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                    <p className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      Você pode usar até {usablePoints} pontos ({formatBRL(usableDiscountReais)} de desconto)
                    </p>
                    <p className="text-[11px] font-medium text-emerald-900">
                      Restante a pagar em dinheiro: <strong>{formatBRL(remainingCashToPay)}</strong> (que ainda gera{' '}
                      <strong>
                        +{Math.floor((remainingCashToPay + 1e-9) / rules.reaisPorPonto)} pts
                      </strong>{' '}
                      base).
                    </p>
                  </div>
                )}

                {simError && (
                  <p role="alert" className="text-xs font-bold text-[#B50404]">
                    {simError}
                  </p>
                )}
              </UiCard>

              {/* Código de Barras do perfil ativo */}
              <UiCard className="lg:col-span-6 flex flex-col items-center text-center space-y-3">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] text-xs font-extrabold">
                  <Barcode className="w-3.5 h-3.5" />
                  Código de Barras de {activeMember.nome.split(' ')[0]}
                </div>
                <p className="text-xs font-bold text-[#3F120C] max-w-xs">
                  Mostre ao atendente: ele aplica o desconto na hora
                </p>

                <DynamicMemberQr
                  memberId={activeMember.memberId}
                  codigoCartao={activeMember.codigoCartao}
                  memberName={activeMember.nome}
                  windowSeconds={rules.qrDinamicoSegundos}
                  size={168}
                />

                {!blockReason && usablePoints >= rules.resgateMinimoPontos && (
                  <UiButton
                    variant="primary"
                    fullWidth
                    disabled={busy || db.appConfig.offline}
                    onClick={handleSimulateCashierRedemption}
                  >
                    <Store className="w-4 h-4" />
                    Confirmar no caixa ({usablePoints} pts / {formatBRL(usableDiscountReais)})
                  </UiButton>
                )}
              </UiCard>
            </div>

            {/* Seção Meus usos */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between rounded-2xl bg-[#FFFBF5]/95 backdrop-blur-xs border border-[#ECCD99] px-4 py-2.5 shadow-2xs">
                <h2 className="font-display text-sm font-extrabold text-[#7A0404]">
                  Meus usos no caixa ({redemptionsHistory.length})
                </h2>
              </div>

              {redemptionsHistory.length === 0 ? (
                <UiEmptyState
                  title="Você ainda não usou pontos no caixa"
                  description={`Acumule a partir de ${rules.resgateMinimoPontos} pontos e mostre seu código de barras ao atendente para ganhar desconto na hora.`}
                />
              ) : (
                <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] shadow-[0_12px_30px_rgba(181,4,4,0.06)] divide-y divide-[#ECCD99] overflow-hidden">
                  {redemptionsHistory.map((item) => (
                    <button
                      key={item.entryId}
                      type="button"
                      onClick={() => onSelectEntry(item)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FDF2E2]/70 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
                          <Receipt className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display text-xs font-bold text-[#3F120C] truncate">
                            {item.title}{' '}
                            {item.cupomFiscal ? `• ${item.cupomFiscal}` : ''}
                          </p>
                          <p className="text-[11px] text-[#5A2918]">
                            {formatDateTimeBR(item.createdAtIso)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-extrabold text-emerald-700 tabular-nums">
                          {typeof item.pointsPaidReais === 'number'
                            ? `-${formatBRL(item.pointsPaidReais)}`
                            : `${item.pointsDelta} pts`}
                        </p>
                        <p className="text-[11px] font-bold text-[#7A4F38] tabular-nums">
                          {item.pointsDelta} pts
                        </p>
                      </div>
                    </button>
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
