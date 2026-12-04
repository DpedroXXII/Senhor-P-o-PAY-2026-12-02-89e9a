import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Play,
  RotateCcw,
  ShoppingBag,
  X,
  XCircle,
} from 'lucide-react';
import {
  WEEKDAY_NAMES_PT,
  formatBRL,
  formatDateTimeBR,
  getEffectiveNow,
  runAllRuleTests,
} from '../domain/loyaltyDomain';
import type { AppDatabase } from '../domain/types';
import {
  atualizarAppConfig,
  avancarDataSimulada,
  estornarVendaService,
  lancarCompra,
  resetSeedData,
} from '../services/loyaltyService';

type ToolTab = 'pdv' | 'tempo' | 'regras_testes' | 'estados';

export function TestToolsModal({
  open,
  db,
  onDbChange,
  onResetComplete,
  onClose,
}: {
  open: boolean;
  db: AppDatabase;
  onDbChange: (db: AppDatabase) => void;
  onResetComplete: (freshDb: AppDatabase) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<ToolTab>('pdv');
  const [cupom, setCupom] = useState(() => `CF-PDV-${Math.floor(1000 + Math.random() * 9000)}`);
  const [memberCode, setMemberCode] = useState('SP-1001-01');
  const [totalReais, setTotalReais] = useState('50');
  const [pointsPaidReais, setPointsPaidReais] = useState('0');
  const [cancelCupom, setCancelCupom] = useState('');
  const [cancelReason, setCancelReason] = useState('Cancelamento de teste no PDV');
  const [pdvResult, setPdvResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testRunNonce, setTestRunNonce] = useState(0);

  const testResults = useMemo(
    () => runAllRuleTests(db.programRules),
    [db.programRules, testRunNonce]
  );

  if (!open) return null;

  const now = getEffectiveNow(db);
  const passedCount = testResults.filter((t) => t.passou).length;

  const handleSendPdvSale = (e: React.FormEvent) => {
    e.preventDefault();
    setPdvResult(null);
    const res = lancarCompra(db, {
      cupomFiscal: cupom,
      memberIdentifier: memberCode,
      totalReais: Number(totalReais.replace(',', '.')),
      pointsPaidReais: Number(pointsPaidReais.replace(',', '.')) || 0,
    });
    if (!res.ok || !res.data) {
      setPdvResult({ ok: false, text: res.error || 'Erro ao enviar compra.' });
      return;
    }
    onDbChange(res.data.db);
    setPdvResult({
      ok: true,
      text: `Cupom ${res.data.sale.cupomFiscal} processado! Pago em dinheiro: ${formatBRL(
        res.data.sale.cashPaidReais
      )} → +${res.data.pointsEarned} pts${
        res.data.doubleDayApplied ? ' (Dia de pontos em dobro aplicado!)' : ''
      }${res.data.referralTriggered ? ' • Bônus de indicação creditado!' : ''}`,
    });
    setCupom(`CF-PDV-${Math.floor(1000 + Math.random() * 9000)}`);
  };

  const handleCancelPdvSale = (e: React.FormEvent) => {
    e.preventDefault();
    setPdvResult(null);
    const res = estornarVendaService(db, {
      cupomOrSaleId: cancelCupom,
      reason: cancelReason,
      actor: { type: 'sistema', id: 'pdv-sim', name: 'Simulador PDV' },
    });
    if (!res.ok || !res.data) {
      setPdvResult({ ok: false, text: res.error || 'Erro ao cancelar venda.' });
      return;
    }
    onDbChange(res.data.db);
    setPdvResult({
      ok: true,
      text: `Cupom ${res.data.sale.cupomFiscal} estornado.${
        res.data.newDebt > 0 ? ` Dívida residual gerada: -${res.data.newDebt} pts.` : ''
      }`,
    });
  };

  const jumpToDoubleDay = () => {
    const next = new Date(now.getTime());
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getDay() !== db.programRules.diaPontosDobro);
    onDbChange(avancarDataSimulada(db, { toIso: next.toISOString() }));
  };

  const jumpToBirthMonth = () => {
    const titular = db.members.find((m) => m.isTitular && !m.removido);
    if (!titular) return;
    const birthMonth = Number(titular.dataNascimento.split('-')[1]);
    const target = new Date(now.getTime());
    target.setMonth(birthMonth - 1);
    target.setDate(10);
    onDbChange(avancarDataSimulada(db, { toIso: target.toISOString() }));
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-[#1C1917]/65 flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] bg-[#FFFBF5] rounded-3xl border border-[#ECCD99] shadow-2xl flex flex-col overflow-hidden animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-2 border-[#FFD100] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <FlaskConical className="w-5 h-5 text-[#FFD100] shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base sm:text-lg font-bold">Ferramentas de teste</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#FFD100] text-[#3F120C] text-[10px] font-extrabold uppercase whitespace-nowrap">
                  Somente protótipo
                </span>
              </div>
              <p className="text-[11px] text-[#FFF4CC] truncate">
                Data efetiva: {formatDateTimeBR(now.toISOString())} ({WEEKDAY_NAMES_PT[now.getDay()]})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white shrink-0 cursor-pointer"
            aria-label="Fechar ferramentas de teste"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Abas internas */}
        <div className="shrink-0 px-4 py-3 bg-[#FFF9F0] border-b border-[#ECCD99] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {[
            { id: 'pdv' as const, label: 'Simulador PDV' },
            { id: 'regras_testes' as const, label: `Testes das regras (${passedCount}/${testResults.length})` },
            { id: 'tempo' as const, label: 'Avançar data' },
            { id: 'estados' as const, label: 'Estados & Dados' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                tab === t.id
                  ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-xs'
                  : 'bg-[#FDF2E2] text-[#4E160F] hover:bg-[#FCE6C8]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* ABA 1: SIMULADOR PDV */}
          {tab === 'pdv' && (
            <div className="space-y-4">
              {pdvResult && (
                <div
                  className={`p-3 rounded-2xl text-xs font-semibold border ${
                    pdvResult.ok
                      ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                  }`}
                >
                  {pdvResult.text}
                </div>
              )}

              <form
                onSubmit={handleSendPdvSale}
                className="bg-white rounded-2xl border border-[#ECCD99] p-4 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#D80607]" />
                  <h3 className="text-sm font-bold text-[#3F120C]">
                    Enviar venda do PDV (idempotente por cupom)
                  </h3>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <label className="space-y-1">
                    <span className="font-bold text-[#5A2918]">Cliente / Membro</span>
                    <select
                      value={memberCode}
                      onChange={(e) => setMemberCode(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#FFF9F0] border border-[#ECCD99] text-[#3F120C]"
                    >
                      {db.members
                        .filter((m) => !m.removido)
                        .map((m) => (
                          <option key={m.memberId} value={m.codigoCartao}>
                            {m.nome} ({m.codigoCartao})
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#5A2918]">Cupom fiscal</span>
                    <input
                      type="text"
                      value={cupom}
                      onChange={(e) => setCupom(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#FFF9F0] border border-[#ECCD99] font-mono text-[#3F120C]"
                      required
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#5A2918]">Total da compra (R$)</span>
                    <input
                      type="text"
                      value={totalReais}
                      onChange={(e) => setTotalReais(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#FFF9F0] border border-[#ECCD99] text-[#3F120C]"
                      required
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-bold text-[#5A2918]">Pago em pontos (R$ — não gera pontos)</span>
                    <input
                      type="text"
                      value={pointsPaidReais}
                      onChange={(e) => setPointsPaidReais(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#FFF9F0] border border-[#ECCD99] text-[#3F120C]"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="px-5 h-10 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-bold cursor-pointer"
                >
                  Enviar compra ao programa
                </button>
              </form>

              <form
                onSubmit={handleCancelPdvSale}
                className="bg-white rounded-2xl border border-[#ECCD99] p-4 space-y-3"
              >
                <h3 className="text-sm font-bold text-[#3F120C]">Cancelar venda (Estorno PDV)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <input
                    type="text"
                    value={cancelCupom}
                    onChange={(e) => setCancelCupom(e.target.value)}
                    placeholder="Cupom fiscal (ex: CF-2026-0398)"
                    className="h-10 px-3 rounded-xl bg-[#FFF9F0] border border-[#ECCD99] font-mono text-[#3F120C]"
                    required
                  />
                  <input
                    type="text"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Motivo"
                    className="h-10 px-3 rounded-xl bg-[#FFF9F0] border border-[#ECCD99] text-[#3F120C]"
                    required
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 h-10 rounded-full bg-[#FEF2F2] border border-[#FECACA] text-[#B50404] text-xs font-bold cursor-pointer"
                >
                  Estornar cupom
                </button>
              </form>
            </div>
          )}

          {/* ABA 2: TESTES DAS REGRAS (13 casos obrigatórios) */}
          {tab === 'regras_testes' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#7A0404]">
                    Bateria automatizada — 13 regras do programa
                  </h3>
                  <p className="text-xs text-[#5A2918]">
                    {passedCount} de {testResults.length} testes passaram.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTestRunNonce((n) => n + 1)}
                  className="px-4 h-9 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Rodar novamente
                </button>
              </div>

              <div className="space-y-2">
                {testResults.map((t) => (
                  <div
                    key={t.id}
                    className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
                      t.passou
                        ? 'bg-white border-[#A7F3D0]'
                        : 'bg-[#FEF2F2] border-[#FECACA]'
                    }`}
                  >
                    {t.passou ? (
                      <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs space-y-0.5">
                      <p className="font-bold text-[#3F120C]">
                        #{t.id}. {t.nome}
                      </p>
                      <p className="text-[#5A2918]">{t.detalhe}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ABA 3: AVANÇAR DATA */}
          {tab === 'tempo' && (
            <div className="bg-white rounded-2xl border border-[#ECCD99] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#D80607]" />
                <h3 className="text-sm font-bold text-[#7A0404]">
                  Simular passagem do tempo
                </h3>
              </div>
              <p className="text-xs text-[#5A2918]">
                Teste expiração de reserva (10 min), aviso de 30 dias, vencimento de lotes (12 meses), dia de pontos em dobro e bônus/brinde de aniversário.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onDbChange(avancarDataSimulada(db, { minutes: 11 }))}
                  className="h-10 rounded-xl bg-[#FDF2E2] hover:bg-[#FCE6C8] text-xs font-bold text-[#3F120C] cursor-pointer"
                >
                  +11 minutos (expirar reserva)
                </button>
                <button
                  type="button"
                  onClick={() => onDbChange(avancarDataSimulada(db, { days: 1 }))}
                  className="h-10 rounded-xl bg-[#FDF2E2] hover:bg-[#FCE6C8] text-xs font-bold text-[#3F120C] cursor-pointer"
                >
                  +1 dia
                </button>
                <button
                  type="button"
                  onClick={() => onDbChange(avancarDataSimulada(db, { days: 20 }))}
                  className="h-10 rounded-xl bg-[#FDF2E2] hover:bg-[#FCE6C8] text-xs font-bold text-[#3F120C] cursor-pointer"
                >
                  +20 dias (vencer lote antigo)
                </button>
                <button
                  type="button"
                  onClick={() => onDbChange(avancarDataSimulada(db, { months: 12 }))}
                  className="h-10 rounded-xl bg-[#FDF2E2] hover:bg-[#FCE6C8] text-xs font-bold text-[#3F120C] cursor-pointer"
                >
                  +12 meses (expirar lotes)
                </button>
                <button
                  type="button"
                  onClick={jumpToDoubleDay}
                  className="h-10 rounded-xl bg-[#FFF4CC] border border-[#EBC04D] text-xs font-bold text-[#8C5800] cursor-pointer"
                >
                  Ir p/ {WEEKDAY_NAMES_PT[db.programRules.diaPontosDobro]} (2×)
                </button>
                <button
                  type="button"
                  onClick={jumpToBirthMonth}
                  className="h-10 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-xs font-bold text-[#047857] cursor-pointer"
                >
                  Ir p/ mês de aniversário
                </button>
              </div>
              <button
                type="button"
                onClick={() => onDbChange(avancarDataSimulada(db, { toIso: null }))}
                className="px-4 h-9 rounded-full bg-[#3F120C] text-white text-xs font-bold cursor-pointer"
              >
                Voltar à data real
              </button>
            </div>
          )}

          {/* ABA 4: ESTADOS ESPECIAIS & RESET */}
          {tab === 'estados' && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-[#ECCD99] p-4 space-y-2.5 text-xs">
                <h3 className="text-sm font-bold text-[#7A0404]">
                  Simular estados especiais da interface
                </h3>
                {[
                  { key: 'offline' as const, label: 'Simular sem internet (offline)' },
                  { key: 'simulatedError' as const, label: 'Simular erro com botão Tentar de novo' },
                  { key: 'loadingSkeleton' as const, label: 'Simular carregamento (skeleton)' },
                  { key: 'maintenanceMode' as const, label: 'Tela de manutenção' },
                  { key: 'forceUpdate' as const, label: 'Tela de atualização obrigatória' },
                ].map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between py-1.5 cursor-pointer"
                  >
                    <span className="font-medium text-[#3F120C]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={db.appConfig[item.key]}
                      onChange={(e) =>
                        onDbChange(atualizarAppConfig(db, { [item.key]: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#D80607]"
                    />
                  </label>
                ))}
              </div>

              <div className="bg-white rounded-2xl border border-[#ECCD99] p-4 space-y-2 text-xs">
                <h3 className="text-sm font-bold text-[#7A0404]">Acessos de teste</h3>
                <p className="text-[#5A2918]">
                  • Cliente Ativo (Julyana Nunes): senha <code className="font-mono font-bold">123456</code> (use botão rápido no login)
                </p>
                <p className="text-[#5A2918]">
                  • Cliente Novo (0 pts): senha <code className="font-mono font-bold">123456</code> (use botão rápido no login)
                </p>
                <p className="text-[#5A2918]">
                  • Equipe (login único): <code className="font-mono font-bold">admin</code>,{' '}
                  <code className="font-mono font-bold">gerente</code> e{' '}
                  <code className="font-mono font-bold">caixa1</code> (gerencie senhas fortes no Painel Admin)
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const fresh = resetSeedData();
                  onResetComplete(fresh);
                }}
                className="w-full h-11 rounded-full bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#FECACA] text-[#B50404] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restaurar dados de teste iniciais
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
