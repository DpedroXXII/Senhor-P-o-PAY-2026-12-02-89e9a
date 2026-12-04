import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Barcode,
  Search,
  ShoppingBag,
  Ticket,
  Gift,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  LogOut,
  ArrowLeft,
  ShieldAlert,
  Coins,
  Clock,
  Sparkles,
} from 'lucide-react';
import type { AppDatabase, Member, Reservation, StaffUser } from '../domain/types';
import {
  loginEquipe,
  lookupMemberForCashier,
  lancarCompra,
  resgatarPontos,
  confirmarResgateService,
  confirmarBrindeAniversarioService,
  estornarVendaService,
  countMemberRedemptionsToday,
} from '../services/loyaltyService';
import {
  fetchCloudBootstrap,
  loginStaffCloud,
  setPending2faToken,
} from '../services/cloudSyncService';
import { loyaltyApiService } from '../services/loyaltyApiService';
import { Admin2faChallenge } from './Admin2faChallenge';
import { APP_CONFIG } from '../config/env';
import {
  calcularPontos,
  formatBRL,
  formatDateTimeBR,
  getEffectiveNow,
  mascararCPF,
  podeUsarBrindeAniversario,
  saldoDoMembro,
} from '../domain/loyaltyDomain';
import { can } from '../domain/permissions';
import { UiSheetModal, UiButton } from './ui';
import { ForbiddenScreen } from './SpecialStates';
import { BakeryPageBackground, SENHOR_PAO_LOGO_URL } from './BrandAssets';

interface StaffModeViewProps {
  db: AppDatabase;
  onDbChange: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
  onClose: () => void;
  initialStaff?: StaffUser | null;
  onLogout?: () => void;
  showBackToAdmin?: boolean;
}

type PendingConfirmAction =
  | {
      type: 'sale';
      title: string;
      cupomFiscal: string;
      totalReais: number;
      cashReais: number;
      pointsPaidReais: number;
      estimatedEarned: number;
    }
  | {
      type: 'redeem_points';
      title: string;
      cupomFiscal: string;
      purchaseReais: number;
      pointsToUse: number;
      discountReais: number;
      remainingReais: number;
      newBalance: number;
    }
  | {
      type: 'confirm_voucher';
      title: string;
      reservation: Reservation;
      cupomFiscal: string;
      purchaseReais: number;
    }
  | {
      type: 'birthday_gift';
      title: string;
    }
  | {
      type: 'reversal';
      title: string;
      cupomFiscal: string;
      reason: string;
    };

export const StaffModeView: React.FC<StaffModeViewProps> = ({
  db,
  onDbChange,
  onDbHydrate,
  onClose,
  initialStaff = null,
  onLogout,
  showBackToAdmin = false,
}) => {
  const applyHydratedDb = onDbHydrate || onDbChange;
  const [loggedStaff, setLoggedStaff] = useState<StaffUser | null>(initialStaff);
  const [executingAction, setExecutingAction] = useState(false);

  const [loginInput, setLoginInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [pending2faChallenge, setPending2faChallenge] = useState<{
    pending2faToken: string;
    needsEnrollment: boolean;
    maskedEmail: string;
    staffName?: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(
    db.members[0]?.memberId || null
  );
  const [selectedReservationId, setSelectedReservationId] = useState<string | null>(null);
  const [activeActionTab, setActiveActionTab] = useState<'sale' | 'redeem' | 'gift' | 'reversal'>('sale');

  // Form Lançar Compra
  const [saleCupom, setSaleCupom] = useState('');
  const [saleTotalBrl, setSaleTotalBrl] = useState('');
  const [salePointsPaidBrl, setSalePointsPaidBrl] = useState('0');

  // Form Resgatar Pontos direto no caixa
  const [redeemCupom, setRedeemCupom] = useState('');
  const [redeemPurchaseBrl, setRedeemPurchaseBrl] = useState('');
  const [redeemPointsInput, setRedeemPointsInput] = useState('');

  // Form Confirmar Reserva
  const [voucherCupom, setVoucherCupom] = useState('');
  const [voucherPurchaseBrl, setVoucherPurchaseBrl] = useState('');

  // Form Estornar Venda
  const [reversalCupom, setReversalCupom] = useState('');
  const [reversalReason, setReversalReason] = useState('');

  // Modal de confirmação antes de alterar pontos
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  const rules = db.programRules;
  const now = getEffectiveNow(db);

  const selectedMember: Member | null = useMemo(
    () => db.members.find((m) => m.memberId === selectedMemberId && !m.removido) || null,
    [db.members, selectedMemberId]
  );

  const selectedAccount = useMemo(
    () =>
      selectedMember
        ? db.accounts.find((a) => a.accountId === selectedMember.accountId) || null
        : null,
    [db.accounts, selectedMember]
  );

  const selectedReservation: Reservation | null = useMemo(
    () => db.reservations.find((r) => r.reservationId === selectedReservationId) || null,
    [db.reservations, selectedReservationId]
  );

  const memberBalance = useMemo(() => {
    if (!selectedMember) return null;
    return saldoDoMembro({
      memberId: selectedMember.memberId,
      lots: db.lots,
      reservations: db.reservations,
      debtPoints: db.memberDebts[selectedMember.memberId] || 0,
      now,
      rules,
    });
  }, [selectedMember, db.lots, db.reservations, db.memberDebts, now, rules]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const cloudRes = await loginStaffCloud(loginInput, passwordInput);
    if (cloudRes.ok && cloudRes.data) {
      if (cloudRes.data.requires2fa && cloudRes.data.pending2faToken) {
        setPending2faChallenge({
          pending2faToken: cloudRes.data.pending2faToken,
          needsEnrollment: Boolean(cloudRes.data.needsEnrollment),
          maskedEmail: cloudRes.data.maskedEmail || 'seu e-mail administrativo',
          staffName: cloudRes.data.staff.nome,
        });
        return;
      }
      if (cloudRes.data.db) {
        applyHydratedDb(cloudRes.data.db);
        if (cloudRes.data.db.members[0]) {
          setSelectedMemberId(cloudRes.data.db.members[0].memberId);
        }
      }
      setLoggedStaff(cloudRes.data.staff);
      return;
    }
    if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
      setAuthError(cloudRes.error || 'Falha ao autenticar operador.');
      return;
    }
    const res = loginEquipe(db, loginInput, passwordInput, ['atendente']);
    if (!res.ok || !res.data) {
      setAuthError(res.error || 'Falha ao autenticar operador.');
      return;
    }
    setLoggedStaff(res.data);
  };

  const processBarcodeOrSearch = (rawValue: string) => {
    const raw = rawValue.trim();
    if (!raw) return;

    const handleLocalResult = (sourceDb: AppDatabase): boolean => {
      if (raw.toUpperCase().startsWith('SP-GIFT:')) {
        const parts = raw.split(':');
        const cardOrId = parts[1];
        const found = lookupMemberForCashier(sourceDb, cardOrId);
        if (found) {
          setSelectedMemberId(found.member.memberId);
          setSelectedReservationId(null);
          setActiveActionTab('gift');
          setFeedback({
            type: 'info',
            text: `Código de barras de Brinde de Aniversário identificado para ${found.member.nome}`,
          });
          return true;
        }
      }

      const found = lookupMemberForCashier(sourceDb, raw);
      if (!found) return false;

      setSelectedMemberId(found.member.memberId);
      setSelectedReservationId(found.activeReservation?.reservationId || null);
      if (found.activeReservation) {
        setActiveActionTab('redeem');
        setFeedback({
          type: 'info',
          text: `Cupom único ${found.activeReservation.code} localizado para ${found.member.nome}.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Carteira de ${found.member.nome} selecionada (${found.member.codigoCartao}).`,
        });
      }
      return true;
    };

    if (APP_CONFIG.dataMode === 'api') {
      const normalizedQuery = raw.toUpperCase().startsWith('SP-GIFT:')
        ? raw.split(':')[1] || raw
        : raw;
      void (async () => {
        const apiLookup = await loyaltyApiService.staffLookupCustomer(normalizedQuery);
        if (apiLookup.ok && apiLookup.data?.member) {
          const bootRes = await fetchCloudBootstrap();
          const refreshedDb =
            bootRes.ok && bootRes.data?.db ? bootRes.data.db : db;
          if (bootRes.ok && bootRes.data?.db) {
            applyHydratedDb(bootRes.data.db);
          }
          if (!handleLocalResult(refreshedDb)) {
            setSelectedMemberId(apiLookup.data.member.memberId);
            setSelectedReservationId(
              apiLookup.data.activeReservation?.reservationId || null
            );
            setFeedback({
              type: 'success',
              text: `Carteira de ${apiLookup.data.member.nome} selecionada (${apiLookup.data.member.codigoCartao}).`,
            });
          }
          return;
        }
        if (!handleLocalResult(db)) {
          setFeedback({
            type: 'error',
            text:
              (!apiLookup.ok && apiLookup.error) ||
              'Nenhum cliente ou código de reserva encontrado.',
          });
        }
      })();
      return;
    }

    if (!handleLocalResult(db)) {
      setFeedback({
        type: 'error',
        text: 'Nenhum cliente ou código de reserva encontrado.',
      });
    }
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    processBarcodeOrSearch(searchInput);
  };

  // Suporte nativo para leitor físico USB/Bluetooth ("pistolinha" em modo teclado)
  useEffect(() => {
    if (!loggedStaff) return;
    let buffer = '';
    let lastKeyMs = 0;

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditingField) return;

      const nowMs = Date.now();
      if (nowMs - lastKeyMs > 120) {
        buffer = '';
      }
      lastKeyMs = nowMs;

      if (event.key === 'Enter') {
        const scanned = buffer.trim();
        buffer = '';
        if (scanned.length >= 6) {
          event.preventDefault();
          setSearchInput(scanned);
          processBarcodeOrSearch(scanned);
        }
        return;
      }

      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        buffer += event.key;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  });

  const shiftOperations = useMemo(() => {
    if (!loggedStaff) return [];
    return db.auditLogs
      .filter((log) => log.actorName === loggedStaff.nome || log.actorType === 'atendente')
      .slice(0, 12);
  }, [db.auditLogs, loggedStaff]);

  if (!loggedStaff) {
    return (
      <div className="relative min-h-screen bg-transparent text-[#FFF4E6] p-4 flex flex-col justify-center items-center">
        <BakeryPageBackground darkOverlay />
        <div className="relative z-10 w-full max-w-md bg-[#2A1C16]/95 backdrop-blur-xs border border-[#5A3B2E] rounded-[28px] overflow-hidden shadow-2xl">
          <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] px-6 py-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={SENHOR_PAO_LOGO_URL}
                alt={db.store.nome}
                className="h-10 w-auto object-contain shrink-0 drop-shadow-xs"
              />
              <div className="min-w-0">
                <h1 className="font-display text-base font-extrabold text-white truncate">
                  Modo Atendente / Caixa
                </h1>
                <p className="text-xs text-[#FFF4CC] truncate">
                  {db.store.nome} • Operação de Balcão
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-full bg-[#FFFBF5] hover:bg-white text-[#3F120C] text-xs font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#D80607]" />
              Voltar
            </button>
          </div>

          {pending2faChallenge ? (
            <div className="p-5 bg-[#FFFDF9]">
              <Admin2faChallenge
                pending2faToken={pending2faChallenge.pending2faToken}
                needsEnrollment={pending2faChallenge.needsEnrollment}
                maskedEmail={pending2faChallenge.maskedEmail}
                staffName={pending2faChallenge.staffName}
                onVerified={({ staff, db: verifiedDb }) => {
                  setPending2faChallenge(null);
                  applyHydratedDb(verifiedDb);
                  if (verifiedDb.members[0]) {
                    setSelectedMemberId(verifiedDb.members[0].memberId);
                  }
                  setLoggedStaff(staff);
                }}
                onCancel={() => {
                  setPending2faToken(null);
                  setPending2faChallenge(null);
                }}
              />
            </div>
          ) : (
            <form onSubmit={handleLogin} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#F0D5BC] mb-1">
                  Login do operador
                </label>
                <input
                  type="text"
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C120E] border border-[#543A2E] text-sm text-white focus:outline-none focus:border-[#FFD100]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#F0D5BC] mb-1">
                  Senha
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1C120E] border border-[#543A2E] text-sm text-white focus:outline-none focus:border-[#FFD100]"
                  required
                />
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-red-950/60 border border-red-700/60 text-xs text-red-200">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-extrabold text-sm transition shadow-[0_10px_24px_rgba(210,5,6,0.28)] cursor-pointer"
              >
                Entrar no Modo Atendente
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (!can(loggedStaff.role, 'modo_atendente')) {
    return <ForbiddenScreen onBack={onClose} />;
  }

  const redemptionsToday = selectedMember
    ? countMemberRedemptionsToday(db, selectedMember.memberId)
    : 0;
  const reachedDailyLimit = redemptionsToday >= rules.limiteResgatesDia;
  const hasNegativeBalance = memberBalance ? memberBalance.netPoints < 0 : false;
  const canClaimBirthdayGift = selectedMember
    ? podeUsarBrindeAniversario({
        member: selectedMember,
        now,
      })
    : false;

  // Simulador em tempo real para aba "Resgatar Pontos"
  const parsedRedeemPurchase = Number(redeemPurchaseBrl.replace(',', '.')) || 0;
  const maxDiscountByCapReais = (parsedRedeemPurchase * rules.resgateTetoPercentual) / 100;
  const maxPointsByCap = Math.floor((maxDiscountByCapReais + 1e-9) / rules.valorPontoReais);
  const maxRedeemableForPurchase =
    !memberBalance || memberBalance.netPoints < 0
      ? 0
      : Math.max(0, Math.min(memberBalance.availablePoints, maxPointsByCap));

  const requestedRedeemPoints = Math.max(0, Math.floor(Number(redeemPointsInput) || 0));
  const previewDiscountBrl = Number((requestedRedeemPoints * rules.valorPontoReais).toFixed(2));
  const previewRemainingBrl = Math.max(
    0,
    Number((parsedRedeemPurchase - previewDiscountBrl).toFixed(2))
  );
  const previewNewBalance = (memberBalance?.availablePoints || 0) - requestedRedeemPoints;

  const requestSaleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    const total = Number(saleTotalBrl.replace(',', '.'));
    const ptsPaidBrl = Math.max(0, Number(salePointsPaidBrl.replace(',', '.')) || 0);
    if (!saleCupom.trim()) {
      setFeedback({ type: 'error', text: 'Informe o número do cupom fiscal.' });
      return;
    }
    if (!Number.isFinite(total) || total <= 0) {
      setFeedback({ type: 'error', text: 'Informe um valor total de compra válido.' });
      return;
    }
    const cashBrl = Math.max(0, Number((total - ptsPaidBrl).toFixed(2)));
    const calc = calcularPontos({
      valorPagoDinheiro: cashBrl,
      purchaseDate: now,
      rules,
    });
    setPendingConfirm({
      type: 'sale',
      title: 'Confirmar lançamento de compra',
      cupomFiscal: saleCupom.trim().toUpperCase(),
      totalReais: total,
      cashReais: cashBrl,
      pointsPaidReais: ptsPaidBrl,
      estimatedEarned: calc.finalPoints,
    });
  };

  const requestRedeemPointsConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;
    if (!redeemCupom.trim()) {
      setFeedback({ type: 'error', text: 'Informe o número do cupom fiscal.' });
      return;
    }
    if (parsedRedeemPurchase <= 0) {
      setFeedback({ type: 'error', text: 'Informe o valor da compra em R$.' });
      return;
    }
    if (requestedRedeemPoints < rules.resgateMinimoPontos) {
      setFeedback({
        type: 'error',
        text: `O resgate mínimo é de ${rules.resgateMinimoPontos} pontos.`,
      });
      return;
    }
    if (requestedRedeemPoints > maxRedeemableForPurchase) {
      setFeedback({
        type: 'error',
        text: `O máximo permitido para esta compra é ${maxRedeemableForPurchase} pts (teto de ${rules.resgateTetoPercentual}%).`,
      });
      return;
    }
    setPendingConfirm({
      type: 'redeem_points',
      title: 'Confirmar resgate de pontos no caixa',
      cupomFiscal: redeemCupom.trim().toUpperCase(),
      purchaseReais: parsedRedeemPurchase,
      pointsToUse: requestedRedeemPoints,
      discountReais: previewDiscountBrl,
      remainingReais: previewRemainingBrl,
      newBalance: previewNewBalance,
    });
  };

  const requestVoucherConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReservation) return;
    const purchaseVal = Number(voucherPurchaseBrl.replace(',', '.')) || 0;
    if (purchaseVal <= 0) {
      setFeedback({ type: 'error', text: 'Informe o valor total da compra.' });
      return;
    }
    setPendingConfirm({
      type: 'confirm_voucher',
      title: 'Confirmar reserva de pontos no caixa',
      reservation: selectedReservation,
      cupomFiscal: voucherCupom.trim().toUpperCase(),
      purchaseReais: purchaseVal,
    });
  };

  const requestReversalConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalCupom.trim() || !reversalReason.trim()) {
      setFeedback({
        type: 'error',
        text: 'Informe o número do cupom e o motivo obrigatório do estorno.',
      });
      return;
    }
    setPendingConfirm({
      type: 'reversal',
      title: 'Confirmar estorno de venda',
      cupomFiscal: reversalCupom.trim().toUpperCase(),
      reason: reversalReason.trim(),
    });
  };

  const executePendingAction = async () => {
    if (!pendingConfirm || !loggedStaff || executingAction) return;

    if (APP_CONFIG.dataMode === 'api') {
      setExecutingAction(true);
      try {
        if (pendingConfirm.type === 'sale' && selectedMember) {
          const res = await loyaltyApiService.staffRegisterPurchase({
            memberId: selectedMember.memberId,
            cupomFiscal: pendingConfirm.cupomFiscal,
            totalReais: pendingConfirm.totalReais,
            pointsPaidReais: pendingConfirm.pointsPaidReais,
          });
          if (!res.ok || !res.data?.db) {
            setFeedback({
              type: 'error',
              text: (!res.ok && res.error) || 'Erro ao lançar compra.',
            });
          } else {
            applyHydratedDb(res.data.db);
            setSaleCupom('');
            setSaleTotalBrl('');
            setSalePointsPaidBrl('0');
            setFeedback({
              type: 'success',
              text: `Compra ${pendingConfirm.cupomFiscal} lançada! +${res.data.pointsEarned} pts creditados.`,
            });
          }
        } else if (pendingConfirm.type === 'redeem_points' && selectedMember) {
          const res = await loyaltyApiService.staffDirectRedemption({
            memberId: selectedMember.memberId,
            pointsToUse: pendingConfirm.pointsToUse,
            totalReais: pendingConfirm.purchaseReais,
            cupomFiscal: pendingConfirm.cupomFiscal,
          });
          if (!res.ok || !res.data?.db) {
            setFeedback({
              type: 'error',
              text: (!res.ok && res.error) || 'Erro ao resgatar pontos.',
            });
          } else {
            applyHydratedDb(res.data.db);
            setRedeemCupom('');
            setRedeemPurchaseBrl('');
            setRedeemPointsInput('');
            setFeedback({
              type: 'success',
              text: `Resgate de ${pendingConfirm.pointsToUse} pts (${formatBRL(
                pendingConfirm.discountReais
              )}) confirmado!`,
            });
          }
        } else if (pendingConfirm.type === 'confirm_voucher') {
          const res = await loyaltyApiService.staffConfirmRedemption({
            reservationId: pendingConfirm.reservation.reservationId,
            reservationCode: pendingConfirm.reservation.code,
            totalReais: pendingConfirm.purchaseReais,
            cupomFiscal: pendingConfirm.cupomFiscal || '',
          });
          if (!res.ok || !res.data?.db) {
            setFeedback({
              type: 'error',
              text: (!res.ok && res.error) || 'Erro ao confirmar reserva.',
            });
          } else {
            applyHydratedDb(res.data.db);
            setSelectedReservationId(null);
            setVoucherCupom('');
            setVoucherPurchaseBrl('');
            setFeedback({
              type: 'success',
              text: `Reserva ${pendingConfirm.reservation.code} confirmada no caixa!`,
            });
          }
        } else if (pendingConfirm.type === 'birthday_gift' && selectedMember) {
          const res = await loyaltyApiService.staffConfirmBirthdayGift(
            selectedMember.memberId
          );
          if (!res.ok || !res.data?.db) {
            setFeedback({
              type: 'error',
              text: (!res.ok && res.error) || 'Erro ao confirmar brinde.',
            });
          } else {
            applyHydratedDb(res.data.db);
            setFeedback({
              type: 'success',
              text: 'Brinde de aniversário entregue e registrado!',
            });
          }
        } else if (pendingConfirm.type === 'reversal') {
          const res = await loyaltyApiService.staffReverseSale(
            pendingConfirm.cupomFiscal,
            pendingConfirm.reason
          );
          if (!res.ok || !res.data?.db) {
            setFeedback({
              type: 'error',
              text: (!res.ok && res.error) || 'Erro ao estornar venda.',
            });
          } else {
            applyHydratedDb(res.data.db);
            setReversalCupom('');
            setReversalReason('');
            setFeedback({
              type: 'info',
              text: `Cupom ${pendingConfirm.cupomFiscal} estornado com sucesso.`,
            });
          }
        }
      } finally {
        setExecutingAction(false);
        setPendingConfirm(null);
      }
      return;
    }

    if (pendingConfirm.type === 'sale' && selectedMember) {
      const res = lancarCompra(db, {
        cupomFiscal: pendingConfirm.cupomFiscal,
        memberIdentifier: selectedMember.codigoCartao,
        totalReais: pendingConfirm.totalReais,
        pointsPaidReais: pendingConfirm.pointsPaidReais,
        staff: loggedStaff,
      });
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao lançar compra.' });
      } else {
        onDbChange(res.data.db);
        setSaleCupom('');
        setSaleTotalBrl('');
        setSalePointsPaidBrl('0');
        setFeedback({
          type: 'success',
          text: `Compra ${pendingConfirm.cupomFiscal} lançada! +${res.data.pointsEarned} pts creditados.`,
        });
      }
    } else if (pendingConfirm.type === 'redeem_points' && selectedMember) {
      const res = resgatarPontos(db, {
        cupomFiscal: pendingConfirm.cupomFiscal,
        memberIdentifier: selectedMember.codigoCartao,
        purchaseTotalReais: pendingConfirm.purchaseReais,
        pointsToUse: pendingConfirm.pointsToUse,
        staff: loggedStaff,
      });
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao resgatar pontos.' });
      } else {
        onDbChange(res.data.db);
        setRedeemCupom('');
        setRedeemPurchaseBrl('');
        setRedeemPointsInput('');
        setFeedback({
          type: 'success',
          text: `Resgate de ${pendingConfirm.pointsToUse} pts (${formatBRL(
            pendingConfirm.discountReais
          )}) confirmado!`,
        });
      }
    } else if (pendingConfirm.type === 'confirm_voucher') {
      const res = confirmarResgateService(db, {
        reservationCode: pendingConfirm.reservation.code,
        purchaseTotalReais: pendingConfirm.purchaseReais,
        cupomFiscal: pendingConfirm.cupomFiscal || undefined,
        staff: loggedStaff,
      });
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao confirmar reserva.' });
      } else {
        onDbChange(res.data.db);
        setSelectedReservationId(null);
        setVoucherCupom('');
        setVoucherPurchaseBrl('');
        setFeedback({
          type: 'success',
          text: `Reserva ${pendingConfirm.reservation.code} confirmada no caixa!`,
        });
      }
    } else if (pendingConfirm.type === 'birthday_gift' && selectedMember) {
      const res = confirmarBrindeAniversarioService(db, selectedMember.memberId, loggedStaff);
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao confirmar brinde.' });
      } else {
        onDbChange(res.data);
        setFeedback({
          type: 'success',
          text: 'Brinde de aniversário entregue e registrado!',
        });
      }
    } else if (pendingConfirm.type === 'reversal') {
      const res = estornarVendaService(db, {
        cupomOrSaleId: pendingConfirm.cupomFiscal,
        reason: pendingConfirm.reason,
        actor: {
          type: loggedStaff.role,
          id: loggedStaff.staffId,
          name: loggedStaff.nome,
        },
      });
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao estornar venda.' });
      } else {
        onDbChange(res.data.db);
        setReversalCupom('');
        setReversalReason('');
        setFeedback({
          type: 'info',
          text: `Cupom ${pendingConfirm.cupomFiscal} estornado com sucesso.`,
        });
      }
    }

    setPendingConfirm(null);
  };

  return (
    <div className="relative min-h-screen bg-transparent text-[#FFF4E6] pb-16">
      <BakeryPageBackground darkOverlay />
      {/* Topbar Atendente */}
      <header className="relative z-20 bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] px-4 py-3.5 sticky top-0 shadow-[0_10px_28px_rgba(181,4,4,0.24)]">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {(showBackToAdmin || !onLogout) && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full bg-[#FFFBF5] hover:bg-white text-[#3F120C] cursor-pointer shadow-xs shrink-0"
                title={showBackToAdmin ? 'Voltar ao Painel Admin' : 'Voltar ao App'}
              >
                <ArrowLeft className="w-4 h-4 text-[#D80607]" />
              </button>
            )}
            <img
              src={SENHOR_PAO_LOGO_URL}
              alt={db.store.nome}
              className="h-9 w-auto object-contain shrink-0 hidden sm:block drop-shadow-xs"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-extrabold text-white text-sm">
                  Modo Atendente / Balcão
                </span>
                <span className="text-[10px] uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#FFD100] text-[#3F120C] font-extrabold">
                  {loggedStaff.role}
                </span>
              </div>
              <p className="text-xs text-[#FFF4CC]">Operador: {loggedStaff.nome}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (onLogout) {
                onLogout();
              } else {
                setLoggedStaff(null);
              }
            }}
            className="px-4 py-2 rounded-full bg-[#FFFBF5] hover:bg-white text-xs font-extrabold text-[#3F120C] flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
          >
            <LogOut className="w-3.5 h-3.5 text-[#D80607]" />
            {onLogout ? 'Sair' : 'Trocar operador'}
          </button>
        </div>
      </header>

      <main className="relative z-10 max-w-4xl mx-auto p-4 space-y-5">
        {feedback && (
          <div
            role="status"
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
              feedback.type === 'error'
                ? 'bg-red-950/70 border-red-700 text-red-200'
                : feedback.type === 'success'
                ? 'bg-emerald-950/70 border-emerald-700 text-emerald-200'
                : 'bg-amber-950/70 border-amber-700 text-amber-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-[11px] underline ml-3"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Busca / Leitura de Código de Barras, CPF ou Reserva */}
        <section className="bg-[#2A1C16] border border-[#4D3429] rounded-2xl p-4">
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#B5A496] absolute left-3.5 top-3" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Bipe o código de barras (Code-128) ou digite CPF, cartão (SP-...) ou cupom (RES-...)"
                aria-label="Ler código de barras, CPF, cartão ou cupom de resgate"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#1C120E] border border-[#4A3B34] text-sm text-white placeholder-[#7D6C60]"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Barcode className="w-4 h-4" />
              Localizar
            </button>
          </form>

          {/* Atalhos rápidos de clientes */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#B5A496] mr-1">Simular leitura rápida:</span>
            {db.members
              .filter((m) => !m.removido)
              .map((m) => (
                <button
                  key={m.memberId}
                  type="button"
                  onClick={() => {
                    setSearchInput(m.codigoCartao);
                    setSelectedMemberId(m.memberId);
                    setSelectedReservationId(null);
                  }}
                  className={`px-3 py-1 rounded-full border transition cursor-pointer ${
                    selectedMemberId === m.memberId
                      ? 'bg-[#D80607] border-[#D80607] text-white font-bold'
                      : 'bg-[#1C120E] border-[#4D3429] text-[#D8C9B8] hover:border-[#FFD100]'
                  }`}
                >
                  {m.nome.split(' ')[0]} ({m.codigoCartao})
                </button>
              ))}
          </div>
        </section>

        {/* Cartão do Cliente Selecionado + Alertas */}
        {selectedMember && memberBalance && (
          <section className="bg-[#2A1C16] border border-[#4D3429] rounded-2xl p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-base font-bold text-white">{selectedMember.nome}</h2>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#3D231A] border border-[#FFD100]/30 text-[#FFD100]">
                    Clube Senhor Pão
                  </span>
                </div>
                <p className="text-xs text-[#B5A496] mt-1">
                  CPF: {selectedAccount ? mascararCPF(selectedAccount.cpfDigits) : '***.***.***-**'}{' '}
                  • Cartão: <span className="font-mono text-white">{selectedMember.codigoCartao}</span>
                </p>
              </div>

              <div className="text-right bg-[#1C120E] px-4 py-2.5 rounded-xl border border-[#4D3429]">
                <div className="text-[11px] text-[#B5A496]">Saldo disponível</div>
                <div
                  className={`text-lg font-extrabold tabular-nums ${
                    memberBalance.netPoints < 0 ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {memberBalance.netPoints < 0
                    ? `${memberBalance.netPoints} pts`
                    : `${memberBalance.availablePoints} pts`}
                </div>
                <div className="text-xs text-[#D8C9B8]">
                  equivale a <strong>{formatBRL(memberBalance.availableReais)}</strong>
                </div>
              </div>
            </div>

            {/* Alertas do cliente */}
            <div className="flex flex-wrap gap-2">
              {hasNegativeBalance && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-red-950/60 border border-red-700/60 text-xs text-red-200">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  <span>
                    <strong>Saldo negativo ({memberBalance.netPoints} pts):</strong> resgates bloqueados até recomposição por novas compras.
                  </span>
                </div>
              )}

              {reachedDailyLimit && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-950/60 border border-amber-700/60 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>Limite diário atingido:</strong> cliente já realizou {redemptionsToday} de {rules.limiteResgatesDia} resgates hoje.
                  </span>
                </div>
              )}

              {canClaimBirthdayGift && (
                <div className="flex items-center justify-between gap-3 w-full px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200">
                  <div className="flex items-center gap-2">
                    <Gift className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>
                      <strong>Brinde de Aniversário disponível:</strong> {rules.brindeAniversarioNome}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveActionTab('gift')}
                    className="px-3 py-1 rounded-full bg-[#FFD100] text-[#3F120C] font-extrabold text-[11px] cursor-pointer"
                  >
                    Entregar brinde
                  </button>
                </div>
              )}
            </div>

            {/* Navegação de Ações do Atendente */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[#4D3429]">
              <button
                type="button"
                onClick={() => setActiveActionTab('sale')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  activeActionTab === 'sale'
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border-[#D80607] text-white'
                    : 'bg-[#1C120E] border-[#4D3429] text-[#D8C9B8] hover:border-[#FFD100]/40'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                1. Lançar compra
              </button>
              <button
                type="button"
                onClick={() => setActiveActionTab('redeem')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  activeActionTab === 'redeem'
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border-[#D80607] text-white'
                    : 'bg-[#1C120E] border-[#4D3429] text-[#D8C9B8] hover:border-[#FFD100]/40'
                }`}
              >
                <Coins className="w-3.5 h-3.5" />
                2. Resgatar pontos
              </button>
              <button
                type="button"
                onClick={() => setActiveActionTab('gift')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  activeActionTab === 'gift'
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border-[#D80607] text-white'
                    : 'bg-[#1C120E] border-[#4D3429] text-[#D8C9B8] hover:border-[#FFD100]/40'
                }`}
              >
                <Gift className="w-3.5 h-3.5" />
                3. Brinde Aniversário
              </button>
              <button
                type="button"
                onClick={() => setActiveActionTab('reversal')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                  activeActionTab === 'reversal'
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border-[#D80607] text-white'
                    : 'bg-[#1C120E] border-[#4D3429] text-[#D8C9B8] hover:border-[#FFD100]/40'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                4. Estornar venda
              </button>
            </div>

            {/* Ação 1: Lançar compra */}
            {activeActionTab === 'sale' && (
              <form
                onSubmit={requestSaleConfirm}
                className="bg-[#1C120E] p-4 rounded-xl border border-[#4D3429] space-y-3"
              >
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-[#FFD100]" />
                  Lançar Compra no Caixa (Idempotente por Cupom)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs text-[#B5A496] mb-1">Nº do Cupom Fiscal</label>
                    <input
                      type="text"
                      value={saleCupom}
                      onChange={(e) => setSaleCupom(e.target.value)}
                      placeholder="Ex: CF-55091"
                      className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#B5A496] mb-1">
                      Valor Total da Compra (R$)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={saleTotalBrl}
                      onChange={(e) => setSaleTotalBrl(e.target.value)}
                      placeholder="Ex: 45.00"
                      className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#B5A496] mb-1">
                      Abatido em pontos (R$ opcional)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={salePointsPaidBrl}
                      onChange={(e) => setSalePointsPaidBrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-[#B5A496]">
                  Regra vigente: {formatBRL(rules.reaisPorPonto)} pagos em dinheiro/cartão/PIX = 1 pt base.
                </p>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition cursor-pointer"
                >
                  Revisar e Lançar Compra
                </button>
              </form>
            )}

            {/* Ação 2: Resgatar pontos direto no caixa + Confirmar Reserva */}
            {activeActionTab === 'redeem' && (
              <div className="space-y-4">
                <form
                  onSubmit={requestRedeemPointsConfirm}
                  className="bg-[#1C120E] p-4 rounded-xl border border-[#4D3429] space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Coins className="w-4 h-4 text-[#FFD100]" />
                      Resgatar Pontos Direto no Caixa
                    </h3>
                    <span className="text-[11px] text-[#B5A496]">
                      Mín. {rules.resgateMinimoPontos} pts • Teto {rules.resgateTetoPercentual}% • 1 pt ={' '}
                      {formatBRL(rules.valorPontoReais)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-[#B5A496] mb-1">Nº do Cupom Fiscal</label>
                      <input
                        type="text"
                        value={redeemCupom}
                        onChange={(e) => setRedeemCupom(e.target.value)}
                        placeholder="Ex: CF-55092"
                        className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#B5A496] mb-1">
                        Valor da Compra (R$)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={redeemPurchaseBrl}
                        onChange={(e) => setRedeemPurchaseBrl(e.target.value)}
                        placeholder="Ex: 40.00"
                        className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                        required
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs text-[#B5A496]">Pontos a usar</label>
                        <button
                          type="button"
                          onClick={() => setRedeemPointsInput(String(maxRedeemableForPurchase))}
                          className="text-[11px] font-bold text-[#FFD100] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          Usar o máximo permitido ({maxRedeemableForPurchase})
                        </button>
                      </div>
                      <input
                        type="number"
                        min={rules.resgateMinimoPontos}
                        max={maxRedeemableForPurchase || undefined}
                        value={redeemPointsInput}
                        onChange={(e) => setRedeemPointsInput(e.target.value)}
                        placeholder={`Máx: ${maxRedeemableForPurchase} pts`}
                        className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                        required
                      />
                    </div>
                  </div>

                  {/* Resumo pré-confirmação visível antes de confirmar */}
                  {parsedRedeemPurchase > 0 && requestedRedeemPoints > 0 && (
                    <div className="p-3 rounded-xl bg-[#2A1C16] border border-[#4A3B34] grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-[#B5A496] block">Desconto em R$</span>
                        <strong className="text-emerald-400 text-sm">
                          - {formatBRL(previewDiscountBrl)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#B5A496] block">A pagar no caixa</span>
                        <strong className="text-white text-sm">
                          {formatBRL(previewRemainingBrl)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#B5A496] block">Novo saldo cliente</span>
                        <strong className="text-[#FFD100] text-sm">
                          {previewNewBalance} pts
                        </strong>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={hasNegativeBalance || reachedDailyLimit}
                    className="w-full py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-40 text-white font-bold text-xs transition cursor-pointer"
                  >
                    Revisar e Resgatar Pontos
                  </button>
                </form>

                {/* Caso haja reserva ativa selecionada */}
                {selectedReservation && (
                  <form
                    onSubmit={requestVoucherConfirm}
                    className="bg-[#1C120E] p-4 rounded-xl border border-amber-500/40 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Ticket className="w-4 h-4" />
                        Reserva Localizada: {selectedReservation.code}
                      </h4>
                      <span className="text-[11px] font-bold text-white">
                        {selectedReservation.pointsReserved} pts ({formatBRL(selectedReservation.discountReais)})
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={voucherCupom}
                        onChange={(e) => setVoucherCupom(e.target.value)}
                        placeholder="Nº do Cupom Fiscal (opcional)"
                        className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-xs text-white"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={voucherPurchaseBrl}
                        onChange={(e) => setVoucherPurchaseBrl(e.target.value)}
                        placeholder="Valor total da compra (R$)"
                        className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-xs text-white"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-full bg-[#FFD100] hover:brightness-105 text-[#3F120C] font-extrabold text-xs cursor-pointer"
                    >
                      Confirmar Reserva no Caixa
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Ação 3: Confirmar Brinde de Aniversário */}
            {activeActionTab === 'gift' && (
              <div className="bg-[#1C120E] p-4 rounded-xl border border-[#4D3429] space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Gift className="w-4 h-4 text-[#FFD100]" />
                  Brinde de Aniversário
                </h3>
                <p className="text-xs text-[#D8C9B8]">
                  Benefício configurado: <strong>{rules.brindeAniversarioNome}</strong> (1 vez por ano no mês de aniversário).
                </p>
                {canClaimBirthdayGift ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingConfirm({
                        type: 'birthday_gift',
                        title: 'Confirmar entrega do Brinde de Aniversário',
                      })
                    }
                    className="w-full py-2.5 rounded-full bg-[#FFD100] hover:brightness-105 text-[#3F120C] font-extrabold text-xs cursor-pointer"
                  >
                    Confirmar Entrega do Brinde de Aniversário
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-[#2A1C16] text-xs text-[#B5A496]">
                    Este perfil não está elegível no momento (requer estar no mês de aniversário e ainda não ter retirado no ano de {now.getFullYear()}).
                  </div>
                )}
              </div>
            )}

            {/* Ação 4: Estornar Venda */}
            {activeActionTab === 'reversal' && (
              <form
                onSubmit={requestReversalConfirm}
                className="bg-[#1C120E] p-4 rounded-xl border border-[#4D3429] space-y-3"
              >
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-red-400" />
                  Estornar Venda por Cupom Fiscal
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#B5A496] mb-1">Nº do Cupom Fiscal</label>
                    <input
                      type="text"
                      value={reversalCupom}
                      onChange={(e) => setReversalCupom(e.target.value)}
                      placeholder="Ex: CF-1001"
                      className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#B5A496] mb-1">Motivo Obrigatório</label>
                    <input
                      type="text"
                      value={reversalReason}
                      onChange={(e) => setReversalReason(e.target.value)}
                      placeholder="Ex: Cancelamento de cupom / devolução"
                      className="w-full px-3 py-2 rounded-xl bg-[#2A1C16] border border-[#4A3B34] text-sm text-white"
                      required
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-full bg-[#D80607] hover:bg-[#9E0303] text-white font-bold text-xs transition cursor-pointer"
                >
                  Revisar e Estornar Venda
                </button>
              </form>
            )}
          </section>
        )}

        {/* Operações do turno */}
        <section className="bg-[#2A1C16] border border-[#4D3429] rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#E2D5C8] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#FFD100]" />
              Operações do turno ({shiftOperations.length})
            </h3>
            <span className="text-[11px] text-[#B5A496]">Operador: {loggedStaff.nome}</span>
          </div>

          {shiftOperations.length === 0 ? (
            <p className="text-xs text-[#B5A496] py-3">
              Nenhuma operação registrada neste turno ainda.
            </p>
          ) : (
            <div className="space-y-2">
              {shiftOperations.map((op) => (
                <div
                  key={op.auditId}
                  className="p-3 rounded-xl bg-[#1C120E] border border-[#4D3429] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span className="font-bold text-white">{op.action}</span>
                    </div>
                    <p className="text-[#D8C9B8] mt-0.5">{op.targetDescription}</p>
                    {op.reason && <p className="text-[#B5A496] text-[11px]">Motivo: {op.reason}</p>}
                  </div>
                  <span className="text-[11px] text-[#8C7A6B] shrink-0">
                    {formatDateTimeBR(op.timestampIso)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Modal de confirmação antes de executar operações que mudam pontos */}
      <UiSheetModal
        open={pendingConfirm !== null}
        title={pendingConfirm?.title || 'Confirmar operação'}
        onClose={() => setPendingConfirm(null)}
      >
        {pendingConfirm && selectedMember && memberBalance && (
          <div className="space-y-4 text-xs text-[#5A2918]">
            <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] space-y-1">
              <p>
                Cliente: <strong className="text-[#3F120C]">{selectedMember.nome}</strong>
              </p>
              <p>
                Saldo atual: <strong className="text-[#3F120C]">{memberBalance.availablePoints} pts</strong>
              </p>
            </div>

            {pendingConfirm.type === 'sale' && (
              <div className="space-y-1.5">
                <p>Cupom Fiscal: <strong>{pendingConfirm.cupomFiscal}</strong></p>
                <p>Valor Total da Compra: <strong>{formatBRL(pendingConfirm.totalReais)}</strong></p>
                <p>Parcela paga em Dinheiro/Cartão/PIX: <strong>{formatBRL(pendingConfirm.cashReais)}</strong></p>
                <p className="text-[#047857] font-bold">
                  Pontos a creditar pela compra: +{pendingConfirm.estimatedEarned} pts
                </p>
              </div>
            )}

            {pendingConfirm.type === 'redeem_points' && (
              <div className="space-y-1.5">
                <p>Cupom Fiscal: <strong>{pendingConfirm.cupomFiscal}</strong></p>
                <p>Valor Total da Compra: <strong>{formatBRL(pendingConfirm.purchaseReais)}</strong></p>
                <p>Pontos a debitar (FIFO): <strong className="text-red-700">-{pendingConfirm.pointsToUse} pts</strong></p>
                <p>Desconto concedido no caixa: <strong className="text-[#047857]">{formatBRL(pendingConfirm.discountReais)}</strong></p>
                <p>Valor restante a pagar: <strong>{formatBRL(pendingConfirm.remainingReais)}</strong></p>
                <p>Novo saldo do cliente após uso: <strong>{pendingConfirm.newBalance} pts</strong></p>
              </div>
            )}

            {pendingConfirm.type === 'confirm_voucher' && (
              <div className="space-y-1.5">
                <p>Reserva: <strong>{pendingConfirm.reservation.code}</strong></p>
                <p>Pontos reservados: <strong>{pendingConfirm.reservation.pointsReserved} pts ({formatBRL(pendingConfirm.reservation.discountReais)})</strong></p>
                <p>Valor total da compra: <strong>{formatBRL(pendingConfirm.purchaseReais)}</strong></p>
              </div>
            )}

            {pendingConfirm.type === 'birthday_gift' && (
              <div className="space-y-1.5">
                <p>Brinde: <strong>{rules.brindeAniversarioNome}</strong></p>
                <p>Ano de referência: <strong>{now.getFullYear()}</strong></p>
              </div>
            )}

            {pendingConfirm.type === 'reversal' && (
              <div className="space-y-1.5">
                <p>Cupom Fiscal a estornar: <strong>{pendingConfirm.cupomFiscal}</strong></p>
                <p>Motivo registrado: <strong>{pendingConfirm.reason}</strong></p>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <UiButton
                variant="secondary"
                fullWidth
                disabled={executingAction}
                onClick={() => setPendingConfirm(null)}
              >
                Cancelar
              </UiButton>
              <UiButton
                variant="primary"
                fullWidth
                disabled={executingAction}
                onClick={() => void executePendingAction()}
              >
                {executingAction ? 'Registrando...' : 'Confirmar no Caixa'}
              </UiButton>
            </div>
          </div>
        )}
      </UiSheetModal>
    </div>
  );
};
