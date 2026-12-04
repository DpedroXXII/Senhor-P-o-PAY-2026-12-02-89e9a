import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  BarChart3,
  Sliders,
  Users,
  UserCog,
  FileSearch,
  Store,
  ArrowLeft,
  LogOut,
  Plus,
  AlertTriangle,
  Megaphone,
  KeyRound,
  Download,
  Copy,
  RefreshCw,
  Ban,
  Calculator,
  Lock,
  Bell,
  Send,
  Eye,
  EyeOff,
  Sparkles,
  Check,
  Database,
  Play,
  Terminal,
} from 'lucide-react';
import type { AppDatabase, ProgramRules, StaffRole, StaffUser, StoreInfo } from '../domain/types';
import {
  ajustarSaldoManual,
  alternarAtivoEquipe,
  atualizarLoja,
  atualizarRegras,
  criarAtendente,
  redefinirSenhaEquipe,
  criarCampanha,
  alternarCampanha,
  criarChavePdv,
  trocarChavePdv,
  revogarChavePdv,
  gerarCsvRelatorio,
} from '../services/loyaltyService';
import {
  checkGoogleRedirectCloud,
  fetchCloudState,
  loginStaffCloud,
  loginWithGoogleCloud,
  sendAdminPushCloud,
  setPending2faToken,
} from '../services/cloudSyncService';
import {
  loyaltyApiService,
  type DatabaseHealthStatus,
} from '../services/loyaltyApiService';
import { Admin2faChallenge } from './Admin2faChallenge';
import { APP_CONFIG } from '../config/env';
import {
  WEEKDAY_NAMES_PT,
  calcularPontos,
  formatBRL,
  formatDateBR,
  formatDateTimeBR,
  getEffectiveNow,
  mascararCPF,
  saldoDoMembro,
} from '../domain/loyaltyDomain';
import { can } from '../domain/permissions';
import { UiSheetModal, UiButton } from './ui';
import { ForbiddenScreen } from './SpecialStates';
import { SENHOR_PAO_LOGO_URL } from './BrandAssets';
import {
  generateStrongStaffPassword,
  validateStrongStaffPassword,
} from '../utils/staffPasswordPolicy';

interface AdminPanelViewProps {
  db: AppDatabase;
  onDbChange: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
  onClose: () => void;
  initialStaff?: StaffUser | null;
  onLogout?: () => void;
  onOpenCashierMode?: () => void;
}

type AdminSection =
  | 'dashboard'
  | 'rules'
  | 'customers'
  | 'staff'
  | 'audit'
  | 'campaigns'
  | 'pos_keys'
  | 'store';

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  db,
  onDbChange,
  onDbHydrate,
  onClose,
  initialStaff = null,
  onLogout,
  onOpenCashierMode,
}) => {
  const hydrateRef = useRef(onDbHydrate || onDbChange);
  hydrateRef.current = onDbHydrate || onDbChange;
  const [loggedStaff, setLoggedStaff] = useState<StaffUser | null>(initialStaff);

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

  const [activeTab, setActiveTab] = useState<AdminSection>('dashboard');
  const [periodDays, setPeriodDays] = useState<'7' | '30' | '90' | 'all'>('30');
  const [isRefreshingCloud, setIsRefreshingCloud] = useState(false);

  // Regras do Programa + Simulador + Modal Confirmação
  const [rulesForm, setRulesForm] = useState<ProgramRules>(db.programRules);
  const [simPurchaseBrl, setSimPurchaseBrl] = useState<string>('50');
  const [showConfirmRulesModal, setShowConfirmRulesModal] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  // Loja
  const [storeForm, setStoreForm] = useState<StoreInfo>(db.store);

  // Clientes & Ajuste Manual
  const [customerSearch, setCustomerSearch] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<string>(
    db.members[0]?.memberId || ''
  );
  const [adjustPointsDelta, setAdjustPointsDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');

  // Equipe / Atendentes
  const [staffNome, setStaffNome] = useState('');
  const [staffLogin, setStaffLogin] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [staffRole, setStaffRole] = useState<StaffRole>('atendente');
  const [resetPwdModalStaffId, setResetPwdModalStaffId] = useState<string | null>(null);
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [confirmNewStaffPassword, setConfirmNewStaffPassword] = useState('');
  const [showNewStaffPassword, setShowNewStaffPassword] = useState(false);
  const [savingStaffAction, setSavingStaffAction] = useState(false);

  // Auditoria filtros
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState('ALL');
  const [auditActorFilter, setAuditActorFilter] = useState('ALL');

  // Campanhas e Bônus
  const [campTitulo, setCampTitulo] = useState('');
  const [campDescricao, setCampDescricao] = useState('');
  const [campMultOuBonus, setCampMultOuBonus] = useState('2× pontos');
  const [campInicio, setCampInicio] = useState(new Date().toISOString().slice(0, 10));
  const [campFim, setCampFim] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );

  // Envio de Notificação Push (FCM + Sininho)
  const [pushTitle, setPushTitle] = useState('');
  const [pushMessage, setPushMessage] = useState('');
  const [pushCategory, setPushCategory] = useState<'bonus' | 'pontos' | 'sistema'>('bonus');
  const [pushTargetAccountId, setPushTargetAccountId] = useState<string>('ALL');
  const [pushSending, setPushSending] = useState(false);

  // Chaves do PDV
  const [posKeyNome, setPosKeyNome] = useState('');
  const [revealedRawKey, setRevealedRawKey] = useState<{ title: string; rawKey: string } | null>(
    null
  );

  // Infraestrutura Supabase & Rotinas Automáticas
  const [dbHealthStatus, setDbHealthStatus] = useState<DatabaseHealthStatus | null>(null);
  const [loadingDbStatus, setLoadingDbStatus] = useState(false);
  const [runningJobs, setRunningJobs] = useState(false);

  const now = getEffectiveNow(db);

  const loadDatabaseHealth = useCallback(async () => {
    if (APP_CONFIG.dataMode !== 'api') return;
    setLoadingDbStatus(true);
    try {
      const res = await loyaltyApiService.adminGetDatabaseStatus();
      if (res.ok) {
        setDbHealthStatus(res.data);
      }
    } finally {
      setLoadingDbStatus(false);
    }
  }, []);

  useEffect(() => {
    if (loggedStaff && activeTab === 'store') {
      void loadDatabaseHealth();
    }
  }, [loggedStaff, activeTab, loadDatabaseHealth]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const cloudRes = await loginStaffCloud(loginInput, passwordInput);
    if (cloudRes.ok && cloudRes.data) {
      if (cloudRes.data.staff.role !== 'admin' && cloudRes.data.staff.role !== 'gerente') {
        setAuthError('Acesso restrito a Gerentes e Administradores.');
        return;
      }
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
        hydrateRef.current(cloudRes.data.db);
        setRulesForm(cloudRes.data.db.programRules);
        setStoreForm(cloudRes.data.db.store);
      }
      setLoggedStaff(cloudRes.data.staff);
      return;
    }
    setAuthError(
      cloudRes.error ||
        'Não foi possível autenticar no servidor. Verifique suas credenciais.'
    );
  };

  useEffect(() => {
    let active = true;
    void checkGoogleRedirectCloud()
      .then((res) => {
        if (!active || !res || !res.ok || !res.data) return;
        if (res.data.role !== 'admin' && res.data.role !== 'gerente') {
          setAuthError('Esta conta Google não possui permissão de Administrador.');
          return;
        }
        if (res.data.requires2fa && res.data.pending2faToken) {
          setPending2faChallenge({
            pending2faToken: res.data.pending2faToken,
            needsEnrollment: Boolean(res.data.needsEnrollment),
            maskedEmail: res.data.maskedEmail || res.data.user.email,
            staffName: res.data.user.displayName || res.data.user.email,
          });
        }
      })
      .catch(() => {
        // ignore redirect read errors
      });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleAdminLogin = async () => {
    setAuthError('');
    try {
      const res = await loginWithGoogleCloud();
      if (!res.ok || !res.data) {
        setAuthError(res.error || 'Falha ao entrar com Google.');
        return;
      }
      if (res.data.redirected) {
        return;
      }
      if (res.data.role !== 'admin' && res.data.role !== 'gerente') {
        setAuthError('Esta conta Google não possui permissão de Administrador.');
        return;
      }
      if (res.data.requires2fa && res.data.pending2faToken) {
        setPending2faChallenge({
          pending2faToken: res.data.pending2faToken,
          needsEnrollment: Boolean(res.data.needsEnrollment),
          maskedEmail: res.data.maskedEmail || res.data.user.email,
          staffName: res.data.user.displayName || res.data.user.email,
        });
        return;
      }
      if (res.data.db) {
        hydrateRef.current(res.data.db);
        setRulesForm(res.data.db.programRules);
        setStoreForm(res.data.db.store);
        setLoggedStaff({
          staffId: res.data.user.uid,
          storeId: res.data.db.store.storeId,
          nome: res.data.user.displayName || res.data.user.email,
          login: res.data.user.email,
          senha: '',
          role: res.data.role === 'gerente' ? 'gerente' : 'admin',
          ativo: true,
          criadoEmIso: new Date().toISOString(),
        });
      }
    } catch {
      setAuthError('Não foi possível abrir a janela de login do Google.');
    }
  };

  const handleRefreshFromCloud = useCallback(async () => {
    setIsRefreshingCloud(true);
    try {
      const res = await fetchCloudState();
      if (res.ok && res.data?.db) {
        hydrateRef.current(res.data.db);
        setRulesForm(res.data.db.programRules);
        setStoreForm(res.data.db.store);
      }
    } finally {
      setIsRefreshingCloud(false);
    }
  }, []);

  useEffect(() => {
    if (!loggedStaff) return;
    void handleRefreshFromCloud();
  }, [loggedStaff, activeTab, handleRefreshFromCloud]);

  // Métricas Dashboard
  const metrics = useMemo(() => {
    const activeAccounts = db.accounts.filter((a) => !a.excluida).length;
    const activeMembers = db.members.filter((m) => !m.removido).length;
    const nowMs = now.getTime();
    const cutoffMs =
      periodDays === 'all' ? 0 : nowMs - Number(periodDays) * 24 * 60 * 60 * 1000;

    const periodLedger = db.ledger.filter(
      (e) => new Date(e.createdAtIso).getTime() >= cutoffMs
    );

    const totalPointsIssued = periodLedger
      .filter((e) => e.pointsDelta > 0)
      .reduce((acc, e) => acc + e.pointsDelta, 0);

    const totalPointsRedeemed = Math.abs(
      periodLedger
        .filter((e) => e.type === 'resgate')
        .reduce((acc, e) => acc + e.pointsDelta, 0)
    );

    const totalPointsExpired =
      db.lots
        .filter((l) => l.expired)
        .reduce((acc, l) => acc + l.remainingPoints, 0) +
      Math.abs(
        periodLedger
          .filter((e) => e.type === 'vencimento')
          .reduce((acc, e) => acc + e.pointsDelta, 0)
      );

    const totalPointsCirculating = db.members
      .filter((m) => !m.removido)
      .reduce((acc, m) => {
        const bal = saldoDoMembro({
          memberId: m.memberId,
          lots: db.lots,
          reservations: db.reservations,
          debtPoints: db.memberDebts[m.memberId] || 0,
          now,
          rules: db.programRules,
        });
        return acc + Math.max(0, bal.availablePoints);
      }, 0);

    const financialLiabilityBrl = totalPointsCirculating * db.programRules.valorPontoReais;
    const activeReservationsCount = db.reservations.filter((r) => r.status === 'ativa').length;
    const redemptionsCount = periodLedger.filter((e) => e.type === 'resgate').length;
    const referralsCount = db.accounts.filter((a) => Boolean(a.indicadoPorAccountId)).length;

    return {
      activeAccounts,
      activeMembers,
      totalPointsIssued,
      totalPointsRedeemed,
      totalPointsExpired,
      totalPointsCirculating,
      financialLiabilityBrl,
      activeReservationsCount,
      redemptionsCount,
      referralsCount,
    };
  }, [db, periodDays, now]);

  const selectedCustomerMember = useMemo(
    () =>
      db.members.find((m) => m.memberId === selectedMemberId) ||
      db.members[0] ||
      null,
    [db.members, selectedMemberId]
  );

  // Filtros de auditoria
  const uniqueAuditActions = useMemo(
    () => ['ALL', ...Array.from(new Set(db.auditLogs.map((l) => l.action)))],
    [db.auditLogs]
  );
  const uniqueAuditActors = useMemo(
    () => ['ALL', ...Array.from(new Set(db.auditLogs.map((l) => l.actorName)))],
    [db.auditLogs]
  );
  const filteredAuditLogs = useMemo(() => {
    return db.auditLogs.filter((log) => {
      if (auditActionFilter !== 'ALL' && log.action !== auditActionFilter) return false;
      if (auditActorFilter !== 'ALL' && log.actorName !== auditActorFilter) return false;
      if (auditSearch.trim()) {
        const q = auditSearch.toLowerCase();
        return (
          log.action.toLowerCase().includes(q) ||
          log.actorName.toLowerCase().includes(q) ||
          log.targetDescription.toLowerCase().includes(q) ||
          (log.reason || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [db.auditLogs, auditActionFilter, auditActorFilter, auditSearch]);

  if (!loggedStaff) {
    return (
      <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] p-4 flex flex-col justify-center items-center">
        <div className="w-full max-w-md bg-[#FFFBF5]/96 backdrop-blur-xs border border-[#ECCD99] rounded-[28px] overflow-hidden shadow-[0_20px_50px_rgba(181,4,4,0.14)]">
          <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] px-6 py-5 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={SENHOR_PAO_LOGO_URL}
                alt={db.store.nome}
                className="h-10 w-auto object-contain shrink-0 drop-shadow-xs"
              />
              <div className="min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FFD100] block">
                  Backoffice & Governança
                </span>
                <h1 className="font-display text-base font-extrabold text-white truncate">
                  Painel Admin • {db.store.nome}
                </h1>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-full bg-[#FFFBF5] hover:bg-white text-xs font-extrabold text-[#3F120C] flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#D80607]" />
              Voltar
            </button>
          </div>

          {pending2faChallenge ? (
            <div className="p-5">
              <Admin2faChallenge
                pending2faToken={pending2faChallenge.pending2faToken}
                needsEnrollment={pending2faChallenge.needsEnrollment}
                maskedEmail={pending2faChallenge.maskedEmail}
                staffName={pending2faChallenge.staffName}
                onVerified={({ staff, db: verifiedDb }) => {
                  setPending2faChallenge(null);
                  hydrateRef.current(verifiedDb);
                  setRulesForm(verifiedDb.programRules);
                  setStoreForm(verifiedDb.store);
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
                <label className="block text-xs font-bold text-[#5A2918] mb-1">
                  Login corporativo
                </label>
                <input
                  type="text"
                  value={loginInput}
                  onChange={(e) => setLoginInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-sm text-[#3F120C] focus:outline-none focus:border-[#D80607] focus:bg-white"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#5A2918] mb-1">
                  Senha
                </label>
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-sm text-[#3F120C] focus:outline-none focus:border-[#D80607] focus:bg-white"
                  required
                />
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-extrabold text-sm transition shadow-[0_10px_24px_rgba(210,5,6,0.26)] cursor-pointer"
              >
                Acessar Painel Administrativo
              </button>

              <button
                type="button"
                onClick={() => void handleGoogleAdminLogin()}
                className="w-full py-2.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE8CC] border border-[#ECCD99] text-[#3F120C] font-bold text-xs transition cursor-pointer"
              >
                Entrar com conta Google (Admin)
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  if (!can(loggedStaff.role, 'painel_admin')) {
    return <ForbiddenScreen onBack={onClose} />;
  }

  const canEditRules = can(loggedStaff.role, 'alterar_regras');

  const handleConfirmSaveRules = async () => {
    setSavingRules(true);
    try {
      if (APP_CONFIG.dataMode === 'api') {
        const apiRes = await loyaltyApiService.adminUpdateRules(rulesForm);
        setShowConfirmRulesModal(false);
        if (apiRes.ok && apiRes.data?.db) {
          hydrateRef.current(apiRes.data.db);
          setRulesForm(apiRes.data.db.programRules);
          setFeedback({
            type: 'success',
            text: 'Regras salvas no banco de dados e sincronizadas com todo o sistema!',
          });
        } else {
          setFeedback({
            type: 'error',
            text:
              (!apiRes.ok && apiRes.error) ||
              'Não foi possível salvar as regras no banco de dados.',
          });
        }
        return;
      }

      const res = atualizarRegras(db, rulesForm, loggedStaff);
      setShowConfirmRulesModal(false);
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao salvar regras.' });
        return;
      }
      onDbChange(res.data);
      setRulesForm(res.data.programRules);
      setFeedback({
        type: 'success',
        text: 'Regras atualizadas localmente com sucesso!',
      });
    } finally {
      setSavingRules(false);
    }
  };

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminUpdateStore(storeForm);
      if (apiRes.ok && apiRes.data?.db) {
        hydrateRef.current(apiRes.data.db);
        setStoreForm(apiRes.data.db.store);
        setFeedback({
          type: 'success',
          text: 'Dados da padaria salvos no banco de dados com sucesso!',
        });
      } else {
        setFeedback({
          type: 'error',
          text:
            (!apiRes.ok && apiRes.error) ||
            'Não foi possível salvar os dados da loja no servidor.',
        });
      }
      return;
    }

    const res = atualizarLoja(db, storeForm, loggedStaff);
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao atualizar loja.' });
      return;
    }
    onDbChange(res.data);
    setStoreForm(res.data.store);
    setFeedback({
      type: 'success',
      text: 'Dados da padaria atualizados!',
    });
  };

  const handleManualAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const delta = Number(adjustPointsDelta);
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminAdjustCustomerPoints(
        selectedMemberId,
        delta,
        adjustReason
      );
      if (!apiRes.ok || !apiRes.data?.db) {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Erro no ajuste manual.',
        });
        return;
      }
      hydrateRef.current(apiRes.data.db);
      setAdjustPointsDelta('');
      setAdjustReason('');
      setFeedback({
        type: 'success',
        text: 'Ajuste manual registrado no extrato e log de auditoria!',
      });
      return;
    }

    const res = ajustarSaldoManual(db, {
      memberId: selectedMemberId,
      pointsDelta: delta,
      reason: adjustReason,
      staff: loggedStaff,
    });
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro no ajuste manual.' });
      return;
    }
    onDbChange(res.data);
    setAdjustPointsDelta('');
    setAdjustReason('');
    setFeedback({
      type: 'success',
      text: 'Ajuste manual registrado no extrato e log de auditoria!',
    });
  };

  const createPwdStatus = validateStrongStaffPassword(staffPassword);
  const resetPwdStatus = validateStrongStaffPassword(newStaffPassword);
  const resetTargetStaff = resetPwdModalStaffId
    ? db.staff.find((s) => s.staffId === resetPwdModalStaffId) || null
    : null;

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createPwdStatus.valid) {
      setFeedback({
        type: 'error',
        text: createPwdStatus.error || 'Defina uma senha forte para o operador.',
      });
      return;
    }
    setSavingStaffAction(true);
    try {
      if (APP_CONFIG.dataMode === 'api') {
        const apiRes = await loyaltyApiService.adminCreateStaff({
          nome: staffNome,
          login: staffLogin,
          senha: staffPassword,
          role: staffRole,
        });
        if (apiRes.ok && apiRes.data?.db) {
          hydrateRef.current(apiRes.data.db);
          setStaffNome('');
          setStaffLogin('');
          setStaffPassword('');
          setShowStaffPassword(false);
          setFeedback({
            type: 'success',
            text: 'Novo membro da equipe salvo com senha forte criptografada!',
          });
        } else {
          setFeedback({
            type: 'error',
            text:
              (!apiRes.ok && apiRes.error) ||
              'Não foi possível salvar o novo operador no servidor.',
          });
        }
        return;
      }

      const res = criarAtendente(
        db,
        { nome: staffNome, login: staffLogin, senha: staffPassword, role: staffRole },
        loggedStaff
      );
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao criar colaborador.' });
        return;
      }
      onDbChange(res.data);
      setStaffNome('');
      setStaffLogin('');
      setStaffPassword('');
      setShowStaffPassword(false);
      setFeedback({
        type: 'success',
        text: 'Novo membro da equipe salvo!',
      });
    } finally {
      setSavingStaffAction(false);
    }
  };

  const handleResetStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwdModalStaffId) return;
    if (!resetPwdStatus.valid) {
      setFeedback({
        type: 'error',
        text: resetPwdStatus.error || 'Defina uma senha forte antes de salvar.',
      });
      return;
    }
    if (newStaffPassword !== confirmNewStaffPassword) {
      setFeedback({
        type: 'error',
        text: 'As duas senhas digitadas não coincidem.',
      });
      return;
    }
    setSavingStaffAction(true);
    try {
      if (APP_CONFIG.dataMode === 'api') {
        const apiRes = await loyaltyApiService.adminResetStaffPassword(
          resetPwdModalStaffId,
          newStaffPassword
        );
        if (apiRes.ok && apiRes.data?.db) {
          hydrateRef.current(apiRes.data.db);
          setResetPwdModalStaffId(null);
          setNewStaffPassword('');
          setConfirmNewStaffPassword('');
          setShowNewStaffPassword(false);
          setFeedback({
            type: 'success',
            text: 'Nova senha forte criptografada e salva no banco de dados!',
          });
        } else {
          setFeedback({
            type: 'error',
            text:
              (!apiRes.ok && apiRes.error) ||
              'Não foi possível salvar a nova senha no servidor.',
          });
        }
        return;
      }

      const res = redefinirSenhaEquipe(db, resetPwdModalStaffId, newStaffPassword, loggedStaff);
      if (!res.ok || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao redefinir senha.' });
        return;
      }
      onDbChange(res.data);
      setResetPwdModalStaffId(null);
      setNewStaffPassword('');
      setConfirmNewStaffPassword('');
      setShowNewStaffPassword(false);
      setFeedback({
        type: 'success',
        text: 'Nova senha salva!',
      });
    } finally {
      setSavingStaffAction(false);
    }
  };

  const handleToggleStaff = async (staffId: string) => {
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminToggleStaff(staffId);
      if (apiRes.ok && apiRes.data?.db) {
        hydrateRef.current(apiRes.data.db);
        setFeedback({ type: 'info', text: 'Status do operador atualizado no servidor.' });
      } else {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Não foi possível alterar o operador.',
        });
      }
      return;
    }
    const res = alternarAtivoEquipe(db, staffId, loggedStaff);
    if (res.ok && res.data) {
      onDbChange(res.data);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminCreateCampaign({
        titulo: campTitulo,
        descricao: campDescricao,
        multiplicadorOuBonus: campMultOuBonus,
        inicioIso: campInicio,
        fimIso: campFim,
      });
      if (!apiRes.ok || !apiRes.data?.db) {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Erro ao criar campanha.',
        });
        return;
      }
      hydrateRef.current(apiRes.data.db);
      setCampTitulo('');
      setCampDescricao('');
      setFeedback({ type: 'success', text: 'Campanha criada e ativada no banco!' });
      return;
    }

    const res = criarCampanha(
      db,
      {
        titulo: campTitulo,
        descricao: campDescricao,
        multiplicadorOuBonus: campMultOuBonus,
        inicioIso: campInicio,
        fimIso: campFim,
      },
      loggedStaff
    );
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao criar campanha.' });
      return;
    }
    onDbChange(res.data);
    setCampTitulo('');
    setCampDescricao('');
    setFeedback({ type: 'success', text: 'Campanha criada e ativada!' });
  };

  const handleToggleCampaign = async (campaignId: string) => {
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminToggleCampaign(campaignId);
      if (apiRes.ok && apiRes.data?.db) {
        hydrateRef.current(apiRes.data.db);
      } else {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Erro ao alternar campanha.',
        });
      }
      return;
    }
    const res = alternarCampanha(db, campaignId, loggedStaff);
    if (res.ok && res.data) onDbChange(res.data);
  };

  const handleCreatePosKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminCreatePosKey(posKeyNome);
      if (!apiRes.ok || !apiRes.data?.db) {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Erro ao criar chave PDV.',
        });
        return;
      }
      hydrateRef.current(apiRes.data.db);
      setPosKeyNome('');
      setRevealedRawKey({
        title: 'Nova chave de integração PDV criada',
        rawKey: apiRes.data.rawKeyOnce,
      });
      setFeedback({
        type: 'success',
        text: 'Chave criada no servidor! Copie agora, pois ela só é exibida uma única vez.',
      });
      return;
    }

    const res = criarChavePdv(db, posKeyNome, loggedStaff);
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao criar chave PDV.' });
      return;
    }
    onDbChange(res.data.db);
    setPosKeyNome('');
    setRevealedRawKey({
      title: 'Nova chave de integração PDV criada',
      rawKey: res.data.rawKeyOnce,
    });
    setFeedback({
      type: 'success',
      text: 'Chave criada! Copie agora, pois ela só é exibida uma única vez.',
    });
  };

  const handleRotatePosKey = async (keyId: string) => {
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminRotatePosKey(keyId);
      if (!apiRes.ok || !apiRes.data?.db) {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Erro ao trocar chave.',
        });
        return;
      }
      hydrateRef.current(apiRes.data.db);
      setRevealedRawKey({
        title: 'Chave do PDV rotacionada com sucesso',
        rawKey: apiRes.data.rawKeyOnce,
      });
      setFeedback({ type: 'info', text: 'Chave substituída! Copie a nova chave completa.' });
      return;
    }

    const res = trocarChavePdv(db, keyId, loggedStaff);
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao trocar chave.' });
      return;
    }
    onDbChange(res.data.db);
    setRevealedRawKey({
      title: 'Chave do PDV rotacionada com sucesso',
      rawKey: res.data.rawKeyOnce,
    });
    setFeedback({ type: 'info', text: 'Chave substituída! Copie a nova chave completa.' });
  };

  const handleRevokePosKey = async (keyId: string) => {
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminRevokePosKey(keyId);
      if (apiRes.ok && apiRes.data?.db) {
        hydrateRef.current(apiRes.data.db);
        setFeedback({ type: 'info', text: 'Chave do PDV revogada no servidor.' });
      } else {
        setFeedback({
          type: 'error',
          text: (!apiRes.ok && apiRes.error) || 'Erro ao revogar chave.',
        });
      }
      return;
    }

    const res = revogarChavePdv(db, keyId, loggedStaff);
    if (res.ok && res.data) {
      onDbChange(res.data);
      setFeedback({ type: 'info', text: 'Chave do PDV revogada.' });
    }
  };

  const handleSendPushNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loggedStaff) return;
    setPushSending(true);
    setFeedback(null);
    const res = await sendAdminPushCloud({
      title: pushTitle,
      message: pushMessage,
      category: pushCategory,
      targetAccountId: pushTargetAccountId === 'ALL' ? undefined : pushTargetAccountId,
    });
    setPushSending(false);
    if (!res.ok || !res.data) {
      setFeedback({
        type: 'error',
        text: res.error || 'Não foi possível enviar a notificação.',
      });
      return;
    }
    hydrateRef.current(res.data.db);
    setPushTitle('');
    setPushMessage('');
    setFeedback({
      type: 'success',
      text: `Notificação salva no sininho de ${res.data.recipientsCount} cliente(s) e disparada para ${res.data.push.sent} aparelho(s) Android/iOS.`,
    });
  };

  const handleDownloadCsv = async (tipo: 'clientes' | 'vendas' | 'auditoria') => {
    let csvContent: string | null = null;
    if (APP_CONFIG.dataMode === 'api') {
      const apiRes = await loyaltyApiService.adminDownloadReportCsv(tipo);
      if (apiRes.ok) {
        csvContent = apiRes.data.csv;
      } else {
        setFeedback({
          type: 'error',
          text: apiRes.error || 'Não foi possível exportar o CSV do servidor.',
        });
        return;
      }
    } else {
      csvContent = gerarCsvRelatorio(db, tipo);
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-${tipo}-senhor-pao-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'success', text: `Relatório CSV de ${tipo} exportado com sucesso!` });
  };

  const handleRunHousekeepingNow = async () => {
    if (runningJobs || APP_CONFIG.dataMode !== 'api') return;
    setRunningJobs(true);
    try {
      const res = await loyaltyApiService.adminRunHousekeepingJobs();
      if (res.ok) {
        const refreshed = await fetchCloudState();
        if (refreshed.ok && refreshed.data?.db) {
          hydrateRef.current(refreshed.data.db);
        }
        setFeedback({
          type: 'success',
          text: 'Rotinas de vencimento, reservas e avisos executadas com sucesso no servidor!',
        });
      } else {
        setFeedback({
          type: 'error',
          text: res.error || 'Erro ao executar rotinas no servidor.',
        });
      }
    } finally {
      setRunningJobs(false);
    }
  };

  const filteredMembers = db.members
    .filter((m) => !m.removido)
    .filter((m) => {
      const q = customerSearch.trim().toLowerCase();
      if (!q) return true;
      const acc = db.accounts.find((a) => a.accountId === m.accountId);
      const masked = acc ? mascararCPF(acc.cpfDigits).toLowerCase() : '';
      return (
        m.nome.toLowerCase().includes(q) ||
        m.codigoCartao.toLowerCase().includes(q) ||
        masked.includes(q)
      );
    });

  // Simulador das regras no formulário
  const simPurchaseVal = Math.max(0, Number(simPurchaseBrl) || 0);
  const simNormal = calcularPontos({
    valorPagoDinheiro: simPurchaseVal,
    purchaseDate: new Date('2026-04-01T12:00:00Z'), // Quarta
    rules: rulesForm,
  });
  const simDoubleAmount = simNormal.basePoints * rulesForm.multiplicadorDobro;

  const navItems: { id: AdminSection; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: '1. Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'rules', label: '2. Regras do Programa', icon: <Sliders className="w-4 h-4" /> },
    { id: 'customers', label: '3. Clientes', icon: <Users className="w-4 h-4" /> },
    { id: 'staff', label: '4. Atendentes', icon: <UserCog className="w-4 h-4" /> },
    { id: 'audit', label: '5. Auditoria', icon: <FileSearch className="w-4 h-4" /> },
    { id: 'campaigns', label: '6. Campanhas e Bônus', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'pos_keys', label: '7. Chaves do PDV', icon: <KeyRound className="w-4 h-4" /> },
    { id: 'store', label: '8. Loja e Exportação CSV', icon: <Store className="w-4 h-4" /> },
  ];

  const maxChartVal = Math.max(
    1,
    metrics.totalPointsIssued,
    metrics.totalPointsRedeemed,
    metrics.totalPointsExpired,
    metrics.totalPointsCirculating
  );

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      {/* Header Admin */}
      <header className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] text-white px-4 py-3.5 sticky top-0 z-20 shadow-[0_10px_28px_rgba(181,4,4,0.22)]">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {!onLogout && (
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full bg-[#FFFBF5] hover:bg-white text-[#3F120C] cursor-pointer shadow-xs shrink-0"
                title="Voltar ao App"
              >
                <ArrowLeft className="w-4 h-4 text-[#D80607]" />
              </button>
            )}
            <img
              src={SENHOR_PAO_LOGO_URL}
              alt={db.store.nome}
              className="h-10 w-auto object-contain shrink-0 hidden sm:block drop-shadow-xs"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-extrabold text-sm text-white">
                  Painel Administrativo • {db.store.nome}
                </span>
                <span className="text-[10px] uppercase font-extrabold px-2.5 py-0.5 rounded-full bg-[#FFD100] text-[#3F120C]">
                  {loggedStaff.role}
                </span>
              </div>
              <p className="text-xs text-[#FFF4CC]">
                Logado como {loggedStaff.nome} ({loggedStaff.login})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {onOpenCashierMode && (
              <button
                type="button"
                onClick={onOpenCashierMode}
                className="px-4 py-2 rounded-full bg-[#FFD100] hover:brightness-105 text-[#3F120C] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
              >
                <Store className="w-3.5 h-3.5" />
                Modo Caixa
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleRefreshFromCloud()}
              disabled={isRefreshingCloud}
              className="px-3.5 py-2 rounded-full bg-black/20 hover:bg-black/30 border border-white/25 disabled:opacity-60 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshingCloud ? 'animate-spin' : ''}`}
              />
              {isRefreshingCloud ? 'Atualizando...' : 'Atualizar'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (onLogout) {
                  onLogout();
                } else {
                  setLoggedStaff(null);
                }
              }}
              className="px-3.5 py-2 rounded-full bg-[#FFFBF5] hover:bg-white text-[#3F120C] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 text-[#D80607]" />
              {onLogout ? 'Sair' : 'Trocar usuário'}
            </button>
          </div>
        </div>
      </header>

      {/* Layout Desktop Sidebar + Conteúdo */}
      <div className="max-w-7xl w-full mx-auto flex-1 flex flex-col md:flex-row gap-5 p-4 sm:p-6 pb-16">
        {/* Menu Lateral */}
        <aside className="md:w-64 shrink-0">
          <nav className="bg-[#FFFBF5] rounded-[24px] border border-[#ECCD99] p-2.5 flex md:flex-col gap-1 overflow-x-auto shadow-[0_10px_28px_rgba(181,4,4,0.06)] sticky top-24">
            {navItems.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2.5 rounded-2xl text-xs font-extrabold flex items-center gap-2.5 whitespace-nowrap transition text-left cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-[0_6px_14px_rgba(210,5,6,0.24)]'
                    : 'text-[#5A2918] hover:bg-[#FDF2E2]'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>
        </aside>

        {/* Área Principal */}
        <main className="flex-1 min-w-0 space-y-5">
          {feedback && (
            <div
              role="status"
              className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
                feedback.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-[#FFF4CC] border-[#EBC04D] text-[#8C5800]'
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

          {/* 1. DASHBOARD */}
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FFFBF5] p-4 rounded-2xl border border-[#ECCD99]">
                <div>
                  <h2 className="text-base font-extrabold text-[#7A0404]">
                    Visão Geral e Passivo Financeiro
                  </h2>
                  <p className="text-xs text-[#7A4F38]">
                    Acompanhamento de emissão, uso, expiração e indicações da padaria
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['7', '30', '90', 'all'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPeriodDays(p)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition ${
                        periodDays === p
                          ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white'
                          : 'bg-[#FDF2E2] text-[#5A2918] border border-[#ECCD99] hover:border-[#D80607]'
                      }`}
                    >
                      {p === 'all' ? 'Todo período' : `${p} dias`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#FFFBF5] p-5 rounded-2xl border border-[#ECCD99] shadow-xs">
                  <span className="text-xs font-bold text-[#7A4F38]">Clientes e Carteiras</span>
                  <div className="text-2xl font-extrabold text-[#3F120C] mt-1">
                    {metrics.activeAccounts} titulares
                  </div>
                  <p className="text-xs text-[#7A4F38] mt-1">
                    {metrics.activeMembers} carteiras ativas • {metrics.referralsCount} indicações
                  </p>
                </div>

                <div className="bg-[#FFFBF5] p-5 rounded-2xl border border-[#ECCD99] shadow-xs">
                  <span className="text-xs font-bold text-[#7A4F38]">Pontos Emitidos vs Usados</span>
                  <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                    +{metrics.totalPointsIssued.toLocaleString('pt-BR')} pts
                  </div>
                  <p className="text-xs text-[#7A4F38] mt-1">
                    Usados: <strong>{metrics.totalPointsRedeemed} pts</strong> ({metrics.redemptionsCount} resgates)
                  </p>
                </div>

                <div className="bg-[#FFFBF5] p-5 rounded-2xl border border-[#ECCD99] shadow-xs">
                  <span className="text-xs font-bold text-[#7A4F38]">Pontos em Circulação</span>
                  <div className="text-2xl font-extrabold text-[#D80607] mt-1">
                    {metrics.totalPointsCirculating.toLocaleString('pt-BR')} pts
                  </div>
                  <p className="text-xs text-[#7A4F38] mt-1">
                    Expirados: {metrics.totalPointsExpired} pts • {metrics.activeReservationsCount} reservas
                  </p>
                </div>

                <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] text-white p-5 rounded-[24px] shadow-[0_12px_28px_rgba(181,4,4,0.20)]">
                  <span className="text-xs font-bold text-[#FFF4CC]">Passivo Financeiro (Provisão)</span>
                  <div className="font-display text-2xl font-extrabold text-[#FFD100] mt-1">
                    {formatBRL(metrics.financialLiabilityBrl)}
                  </div>
                  <p className="text-xs text-[#FFF4CC] mt-1">
                    Base: 1 ponto = {formatBRL(db.programRules.valorPontoReais)}
                  </p>
                </div>
              </div>

              {/* Gráfico SVG leve de Barras Comparativas */}
              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs">
                <h3 className="text-sm font-extrabold text-[#7A0404] mb-4">
                  Balanço de Pontos (Gráfico SVG Nativo)
                </h3>
                <svg className="w-full h-44" viewBox="0 0 500 150">
                  {[
                    {
                      label: 'Emitidos',
                      value: metrics.totalPointsIssued,
                      color: '#10B981',
                      x: 50,
                    },
                    {
                      label: 'Resgatados',
                      value: metrics.totalPointsRedeemed,
                      color: '#D80607',
                      x: 170,
                    },
                    {
                      label: 'Em Circulação',
                      value: metrics.totalPointsCirculating,
                      color: '#FFD100',
                      x: 290,
                    },
                    {
                      label: 'Expirados',
                      value: metrics.totalPointsExpired,
                      color: '#94A3B8',
                      x: 410,
                    },
                  ].map((bar) => {
                    const barHeight = Math.max(8, Math.round((bar.value / maxChartVal) * 95));
                    const y = 115 - barHeight;
                    return (
                      <g key={bar.label}>
                        <rect
                          x={bar.x - 30}
                          y={y}
                          width={60}
                          height={barHeight}
                          rx={8}
                          fill={bar.color}
                        />
                        <text
                          x={bar.x}
                          y={y - 6}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="bold"
                          fill="#3F120C"
                        >
                          {bar.value} pts
                        </text>
                        <text
                          x={bar.x}
                          y={135}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="600"
                          fill="#7A4F38"
                        >
                          {bar.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}

          {/* 2. REGRAS DO PROGRAMA + CALCULADORA DE SIMULAÇÃO */}
          {activeTab === 'rules' && (
            <div className="space-y-5">
              {/* Calculadora de Simulação em Tempo Real */}
              <div className="bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] text-white rounded-[26px] p-5 shadow-[0_14px_32px_rgba(181,4,4,0.22)]">
                <div className="flex items-center gap-2 mb-2">
                  <Calculator className="w-4 h-4 text-[#FFD100]" />
                  <h3 className="font-display text-sm font-extrabold">
                    Calculadora de Simulação das Regras
                  </h3>
                </div>
                <p className="text-xs text-[#FFF4CC] mb-4">
                  Com essas regras, uma compra de <strong>{formatBRL(simPurchaseVal)}</strong> gera{' '}
                  <strong>{simNormal.basePoints} pontos</strong> (
                  {formatBRL(simNormal.basePoints * rulesForm.valorPontoReais)}) em dias comuns, ou{' '}
                  <strong>{simDoubleAmount} pontos</strong> (
                  {formatBRL(simDoubleAmount * rulesForm.valorPontoReais)}) na{' '}
                  {WEEKDAY_NAMES_PT[rulesForm.diaPontosDobro]}:
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] font-bold text-[#FFF4CC] mb-1">
                      Compra simulada (R$)
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={simPurchaseBrl}
                      onChange={(e) => setSimPurchaseBrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-black/30 border border-white/25 text-white font-extrabold text-sm"
                    />
                  </div>
                  <div className="bg-[#FFFBF5]/12 rounded-xl p-3">
                    <span className="text-[10px] uppercase font-bold text-[#FFF4CC]/85">
                      Dia Comum (1×)
                    </span>
                    <p className="text-base font-extrabold text-white mt-0.5">
                      Gera {simNormal.basePoints} pts
                    </p>
                    <p className="text-[11px] text-[#FFD100]">
                      Vale {formatBRL(simNormal.basePoints * rulesForm.valorPontoReais)}
                    </p>
                  </div>
                  <div className="bg-[#FFFBF5]/12 rounded-xl p-3">
                    <span className="text-[10px] uppercase font-bold text-[#FFF4CC]/85">
                      Dia em Dobro — {WEEKDAY_NAMES_PT[rulesForm.diaPontosDobro]} ({rulesForm.multiplicadorDobro}×)
                    </span>
                    <p className="text-base font-extrabold text-white mt-0.5">
                      Gera {simDoubleAmount} pts
                    </p>
                    <p className="text-[11px] text-[#FFD100]">
                      Vale {formatBRL(simDoubleAmount * rulesForm.valorPontoReais)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-[#7A0404]">
                      Parametrização Dinâmica do Programa (ProgramRules)
                    </h2>
                    <p className="text-xs text-[#7A4F38]">
                      Qualquer alteração propaga instantaneamente para cálculos de PDV, simuladores e regulamento.
                    </p>
                  </div>
                  {!canEditRules && (
                    <span className="px-3 py-1 rounded-full bg-[#FFF4CC] border border-[#EBC04D] text-[#8C5800] text-xs font-bold flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" />
                      Modo leitura (apenas Admin edita regras)
                    </span>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setShowConfirmRulesModal(true);
                  }}
                  className="space-y-5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        R$ necessários para 1 ponto
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        disabled={!canEditRules}
                        value={rulesForm.reaisPorPonto}
                        onChange={(e) =>
                          setRulesForm({ ...rulesForm, reaisPorPonto: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Valor de 1 ponto no resgate (R$)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        disabled={!canEditRules}
                        value={rulesForm.valorPontoReais}
                        onChange={(e) =>
                          setRulesForm({ ...rulesForm, valorPontoReais: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Validade dos lotes (meses)
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.validadeMeses}
                        onChange={(e) =>
                          setRulesForm({ ...rulesForm, validadeMeses: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Mínimo de pontos para resgate
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.resgateMinimoPontos}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            resgateMinimoPontos: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Teto máx. de desconto na compra (%)
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.resgateTetoPercentual}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            resgateTetoPercentual: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Máx. resgates por dia por cliente
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.limiteResgatesDia}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            limiteResgatesDia: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Dia de Pontos em Dobro
                      </label>
                      <select
                        disabled={!canEditRules}
                        value={rulesForm.diaPontosDobro}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            diaPontosDobro: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] text-sm bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      >
                        {WEEKDAY_NAMES_PT.map((day, idx) => (
                          <option key={day} value={idx}>
                            {day}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Bônus Aniversário (pts)
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.bonusAniversarioPontos}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            bonusAniversarioPontos: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Bônus Indicação (pts para cada)
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.bonusIndicacaoPontos}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            bonusIndicacaoPontos: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Compra mínima Indicação (R$)
                      </label>
                      <input
                        type="number"
                        disabled={!canEditRules}
                        value={rulesForm.indicacaoCompraMinimaReais}
                        onChange={(e) =>
                          setRulesForm({
                            ...rulesForm,
                            indicacaoCompraMinimaReais: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">
                      Descrição do Brinde Anual de Aniversário
                    </label>
                    <input
                      type="text"
                      disabled={!canEditRules}
                      value={rulesForm.brindeAniversarioNome}
                      onChange={(e) =>
                        setRulesForm({
                          ...rulesForm,
                          brindeAniversarioNome: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                    />
                  </div>

                  {canEditRules && (
                    <button
                      type="submit"
                      className="px-6 py-3 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-bold text-xs transition shadow-[0_8px_18px_rgba(210,5,6,0.24)] cursor-pointer"
                    >
                      Revisar e Salvar Regras do Programa
                    </button>
                  )}
                </form>
              </div>
            </div>
          )}

          {/* 3. CLIENTES & AJUSTE MANUAL */}
          {activeTab === 'customers' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-extrabold text-[#7A0404]">
                    Base de Clientes ({filteredMembers.length})
                  </h2>
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Filtrar por nome ou CPF (***.123.456-**)..."
                    className="px-3.5 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs w-64"
                  />
                </div>

                <div className="divide-y divide-[#ECCD99] max-h-96 overflow-y-auto">
                  {filteredMembers.map((m) => {
                    const isSelected = m.memberId === selectedMemberId;
                    const acc = db.accounts.find((a) => a.accountId === m.accountId);
                    const bal = saldoDoMembro({
                      memberId: m.memberId,
                      lots: db.lots,
                      reservations: db.reservations,
                      debtPoints: db.memberDebts[m.memberId] || 0,
                      now,
                      rules: db.programRules,
                    });
                    return (
                      <div
                        key={m.memberId}
                        onClick={() => setSelectedMemberId(m.memberId)}
                        className={`py-3 px-2 rounded-xl flex items-center justify-between gap-3 text-xs cursor-pointer transition ${
                          isSelected
                            ? 'bg-[#FDF2E2] border border-[#D80607]/40'
                            : 'hover:bg-[#FDF2E2]/60'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-[#3F120C] text-sm">{m.nome}</span>
                            <span className="px-2 py-0.5 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[10px] font-bold">
                              Titular
                            </span>
                          </div>
                          <p className="text-[#7A4F38] mt-0.5">
                            CPF Mascarado:{' '}
                            <strong>{acc ? mascararCPF(acc.cpfDigits) : '***.***.***-**'}</strong>{' '}
                            • Nascimento: {formatDateBR(m.dataNascimento)} • Cartão:{' '}
                            <span className="font-mono">{m.codigoCartao}</span>
                          </p>
                        </div>
                        <div className="text-right">
                          <div
                            className={`text-sm font-extrabold tabular-nums ${
                              bal.netPoints < 0 ? 'text-red-600' : 'text-[#3F120C]'
                            }`}
                          >
                            {bal.netPoints < 0 ? bal.netPoints : bal.availablePoints} pts
                          </div>
                          <div className="text-[11px] text-[#7A4F38] tabular-nums">
                            {formatBRL(bal.availableReais)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Ficha detalhada do cliente selecionado */}
                {selectedCustomerMember && (
                  <div className="pt-4 border-t border-[#ECCD99] space-y-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#D80607]">
                      Extrato recente de {selectedCustomerMember.nome}
                    </h3>
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {db.ledger
                        .filter((e) => e.memberId === selectedCustomerMember.memberId)
                        .slice(0, 6)
                        .map((entry) => (
                          <div
                            key={entry.entryId}
                            className="flex items-center justify-between text-xs p-2 rounded-lg bg-[#FDF2E2]"
                          >
                            <div>
                              <span className="font-bold text-[#3F120C]">{entry.title}</span>
                              <span className="text-[#7A4F38] block text-[11px]">
                                {formatDateTimeBR(entry.createdAtIso)} • {entry.description}
                              </span>
                            </div>
                            <span
                              className={`font-extrabold ${
                                entry.pointsDelta >= 0 ? 'text-emerald-700' : 'text-red-600'
                              }`}
                            >
                              {entry.pointsDelta >= 0 ? `+${entry.pointsDelta}` : entry.pointsDelta}{' '}
                              pts
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs h-fit">
                <h3 className="text-sm font-extrabold text-[#7A0404] mb-1">
                  Ajuste Manual de Pontos
                </h3>
                <p className="text-xs text-[#7A4F38] mb-4">
                  Gera lançamento no extrato do cliente e registro imutável na trilha de auditoria.
                </p>

                <form onSubmit={handleManualAdjust} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">
                      Carteira do Cliente
                    </label>
                    <select
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] text-xs bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                    >
                      {db.members
                        .filter((m) => !m.removido)
                        .map((m) => (
                          <option key={m.memberId} value={m.memberId}>
                            {m.nome} ({m.codigoCartao})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">
                      Quantidade de pontos (+ crédito / - débito)
                    </label>
                    <input
                      type="number"
                      value={adjustPointsDelta}
                      onChange={(e) => setAdjustPointsDelta(e.target.value)}
                      placeholder="Ex: 50 ou -30"
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">
                      Motivo Obrigatório (Auditoria)
                    </label>
                    <textarea
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="Ex: Cortesia por atraso em encomenda de aniversário"
                      rows={3}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-bold text-xs cursor-pointer"
                  >
                    Aplicar Ajuste Manual
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* 4. ATENDENTES E EQUIPE */}
          {activeTab === 'staff' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs">
                <h2 className="text-base font-extrabold text-[#7A0404] mb-3">
                  Operadores de Caixa, Gerentes e Admins
                </h2>
                <div className="divide-y divide-[#ECCD99]">
                  {db.staff.map((s) => (
                    <div
                      key={s.staffId}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-[#3F120C] text-sm">{s.nome}</span>
                          <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#5A2918]">
                            {s.role}
                          </span>
                          {!s.ativo && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                              Desativado
                            </span>
                          )}
                        </div>
                        <p className="text-[#7A4F38]">Login: {s.login}</p>
                      </div>

                      {(() => {
                        const isSelf = s.staffId === loggedStaff.staffId;
                        const canChangeThisPassword =
                          loggedStaff.role === 'admin' ||
                          (loggedStaff.role === 'gerente' && s.role !== 'admin');
                        const canToggleActive = !isSelf && canChangeThisPassword;

                        if (!canChangeThisPassword) return null;

                        return (
                          <div className="flex items-center gap-2 flex-wrap justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setResetPwdModalStaffId(s.staffId);
                                setNewStaffPassword('');
                                setConfirmNewStaffPassword('');
                                setShowNewStaffPassword(false);
                              }}
                              className="px-3.5 py-1.5 rounded-full border border-[#ECCD99] bg-[#FDF2E2] hover:border-[#D80607] text-[#3F120C] font-bold cursor-pointer"
                            >
                              {isSelf ? 'Alterar minha senha' : 'Alterar senha'}
                            </button>
                            {canToggleActive && (
                              <button
                                type="button"
                                onClick={() => void handleToggleStaff(s.staffId)}
                                className={`px-3.5 py-1.5 rounded-full font-bold cursor-pointer ${
                                  s.ativo
                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                }`}
                              >
                                {s.ativo ? 'Desativar' : 'Reativar'}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs h-fit">
                <h3 className="text-sm font-extrabold text-[#7A0404] mb-3 flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-[#D80607]" />
                  Cadastrar Operador
                </h3>
                <form onSubmit={(e) => void handleCreateStaff(e)} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">Nome</label>
                    <input
                      type="text"
                      value={staffNome}
                      onChange={(e) => setStaffNome(e.target.value)}
                      placeholder="Ex: Maria Clara"
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">Login</label>
                    <input
                      type="text"
                      value={staffLogin}
                      onChange={(e) => setStaffLogin(e.target.value)}
                      placeholder="Ex: caixa2"
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#5A2918] mb-1">
                      Perfil (Role)
                    </label>
                    <select
                      value={staffRole}
                      onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] text-xs bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                    >
                      <option value="atendente">Atendente (Caixa/PDV)</option>
                      <option value="gerente">Gerente</option>
                      {canEditRules && <option value="admin">Admin</option>}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-[#5A2918]">
                        Senha Forte
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setStaffPassword(generateStrongStaffPassword(12));
                          setShowStaffPassword(true);
                        }}
                        className="text-[11px] font-bold text-[#D80607] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        Gerar senha forte
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showStaffPassword ? 'text' : 'password'}
                        value={staffPassword}
                        onChange={(e) => setStaffPassword(e.target.value)}
                        placeholder="Mín. 8 chars (A, a, 0-9 e símbolo)"
                        className="w-full pl-3 pr-9 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs font-mono"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowStaffPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7A4F38] hover:text-[#3F120C] cursor-pointer"
                        aria-label={showStaffPassword ? 'Ocultar senha' : 'Mostrar senha'}
                      >
                        {showStaffPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-1 text-[10px]">
                      {[
                        { ok: createPwdStatus.checks.minLength, label: '8+ caracteres' },
                        { ok: createPwdStatus.checks.hasUpper, label: 'Letra maiúscula' },
                        { ok: createPwdStatus.checks.hasLower, label: 'Letra minúscula' },
                        { ok: createPwdStatus.checks.hasNumber, label: 'Número (0-9)' },
                        { ok: createPwdStatus.checks.hasSymbol, label: 'Símbolo ($ @ # !)' },
                      ].map((rule) => (
                        <span
                          key={rule.label}
                          className={`flex items-center gap-1 font-semibold ${
                            rule.ok ? 'text-emerald-700' : 'text-[#8C7A6B]'
                          }`}
                        >
                          <Check className={`w-3 h-3 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                          {rule.label}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={savingStaffAction || !createPwdStatus.valid}
                    className="w-full py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-50 text-white font-bold text-xs cursor-pointer"
                  >
                    {savingStaffAction ? 'Salvando...' : 'Criar Acesso com Senha Forte'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* 5. AUDITORIA FILTRÁVEL */}
          {activeTab === 'audit' && (
            <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-[#7A0404]">
                    Log de Auditoria ({filteredAuditLogs.length})
                  </h2>
                  <p className="text-xs text-[#7A4F38]">
                    Rastreabilidade completa de lançamentos, estornos, ajustes manuais, chaves e alterações de regras
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-[#ECCD99] text-xs bg-[#FDF2E2]"
                  >
                    {uniqueAuditActions.map((act) => (
                      <option key={act} value={act}>
                        {act === 'ALL' ? 'Todas as ações' : act}
                      </option>
                    ))}
                  </select>

                  <select
                    value={auditActorFilter}
                    onChange={(e) => setAuditActorFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-[#ECCD99] text-xs bg-[#FDF2E2]"
                  >
                    {uniqueAuditActors.map((actor) => (
                      <option key={actor} value={actor}>
                        {actor === 'ALL' ? 'Todos os autores' : actor}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Buscar cupom, cliente..."
                    className="px-3 py-1.5 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-xs"
                  />
                </div>
              </div>

              <div className="divide-y divide-[#ECCD99]">
                {filteredAuditLogs.map((log) => (
                  <div
                    key={log.auditId}
                    className="py-3 flex flex-wrap items-start justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-[#3F120C] text-[#FFD100] font-mono text-[10px] font-bold">
                          {log.action}
                        </span>
                        <span className="font-extrabold text-[#3F120C]">
                          {log.targetDescription}
                        </span>
                      </div>
                      {log.reason && (
                        <p className="text-[#5A2918] mt-1">Motivo: {log.reason}</p>
                      )}
                    </div>
                    <div className="text-right text-[11px] text-[#7A4F38]">
                      <div className="font-bold text-[#3F120C]">
                        {log.actorName} ({log.actorType})
                      </div>
                      <div>{formatDateTimeBR(log.timestampIso)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. CAMPANHAS E BÔNUS */}
          {activeTab === 'campaigns' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs space-y-3">
                <h2 className="text-base font-extrabold text-[#7A0404]">
                  Campanhas e Bônus Sazonais ({(db.campaigns || []).length})
                </h2>
                <div className="space-y-2.5">
                  {(db.campaigns || []).map((camp) => (
                    <div
                      key={camp.campaignId}
                      className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-[#3F120C]">
                            {camp.titulo}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              camp.ativa
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            {camp.ativa ? 'Ativa' : 'Encerrada'}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-[#FFF4CC] border border-[#EBC04D] text-[#8C5800] text-[10px] font-bold">
                            {camp.multiplicadorOuBonus}
                          </span>
                        </div>
                        <p className="text-[#5A2918] mt-1">{camp.descricao}</p>
                        <p className="text-[11px] text-[#7A4F38] mt-1">
                          Período: {formatDateBR(camp.inicioIso)} até {formatDateBR(camp.fimIso)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleCampaign(camp.campaignId)}
                        className={`px-3.5 py-1.5 rounded-full font-bold shrink-0 cursor-pointer ${
                          camp.ativa
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {camp.ativa ? 'Encerrar' : 'Ativar'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs h-fit">
                <h3 className="text-sm font-extrabold text-[#7A0404] mb-3 flex items-center gap-1.5">
                  <Megaphone className="w-4 h-4 text-[#D80607]" />
                  Nova Campanha
                </h3>
                <form onSubmit={handleCreateCampaign} className="space-y-3 text-xs">
                  <div>
                    <label className="block font-bold text-[#5A2918] mb-1">
                      Título da campanha
                    </label>
                    <input
                      type="text"
                      value={campTitulo}
                      onChange={(e) => setCampTitulo(e.target.value)}
                      placeholder="Ex: Semana do Pão Artesanal"
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#5A2918] mb-1">Descrição</label>
                    <input
                      type="text"
                      value={campDescricao}
                      onChange={(e) => setCampDescricao(e.target.value)}
                      placeholder="Regras e produtos participantes"
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-[#5A2918] mb-1">
                      Multiplicador ou Bônus Fixo
                    </label>
                    <input
                      type="text"
                      value={campMultOuBonus}
                      onChange={(e) => setCampMultOuBonus(e.target.value)}
                      placeholder="Ex: 2× pontos ou +15 pts"
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      required
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block font-bold text-[#5A2918] mb-1">Início</label>
                      <input
                        type="date"
                        value={campInicio}
                        onChange={(e) => setCampInicio(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#5A2918] mb-1">Fim</label>
                      <input
                        type="date"
                        value={campFim}
                        onChange={(e) => setCampFim(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                        required
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-bold cursor-pointer"
                  >
                    Criar e Ativar Campanha
                  </button>
                </form>
              </div>

              {/* Disparo de Notificação Push (Celular + Sininho) */}
              <div className="lg:col-span-3 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#7A0404] flex items-center gap-2">
                      <Bell className="w-4 h-4 text-[#D80607]" />
                      Enviar Notificação Push para Clientes
                    </h3>
                    <p className="text-xs text-[#7A4F38] mt-0.5">
                      Envia aviso na tela bloqueada do celular (Android/iOS via Firebase) e grava no sininho do aplicativo respeitando as preferências de cada cliente.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleSendPushNotification}
                  className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
                >
                  <div>
                    <label
                      htmlFor="admin-push-title"
                      className="block font-bold text-[#5A2918] mb-1"
                    >
                      Título do aviso
                    </label>
                    <input
                      id="admin-push-title"
                      type="text"
                      value={pushTitle}
                      onChange={(e) => setPushTitle(e.target.value)}
                      placeholder="Ex: Fornada de pão francês quentinho!"
                      maxLength={120}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="admin-push-category"
                        className="block font-bold text-[#5A2918] mb-1"
                      >
                        Categoria
                      </label>
                      <select
                        id="admin-push-category"
                        value={pushCategory}
                        onChange={(e) =>
                          setPushCategory(
                            e.target.value as 'bonus' | 'pontos' | 'sistema'
                          )
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      >
                        <option value="bonus">Campanha / Promoção</option>
                        <option value="pontos">Pontos / Bônus</option>
                        <option value="sistema">Aviso da Padaria</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="admin-push-target"
                        className="block font-bold text-[#5A2918] mb-1"
                      >
                        Destinatário
                      </label>
                      <select
                        id="admin-push-target"
                        value={pushTargetAccountId}
                        onChange={(e) => setPushTargetAccountId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      >
                        <option value="ALL">
                          Todos os clientes ativos ({db.accounts.filter((a) => !a.excluida).length})
                        </option>
                        {db.accounts
                          .filter((a) => !a.excluida)
                          .map((acc) => {
                            const titular = db.members.find(
                              (m) => m.accountId === acc.accountId && m.isTitular
                            );
                            return (
                              <option key={acc.accountId} value={acc.accountId}>
                                {titular?.nome || acc.email}
                              </option>
                            );
                          })}
                      </select>
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label
                      htmlFor="admin-push-message"
                      className="block font-bold text-[#5A2918] mb-1"
                    >
                      Mensagem
                    </label>
                    <textarea
                      id="admin-push-message"
                      rows={2}
                      value={pushMessage}
                      onChange={(e) => setPushMessage(e.target.value)}
                      placeholder="Ex: Hoje tem Pontos Pão em dobro nas compras acima de R$ 20 até às 19h!"
                      maxLength={240}
                      className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                      required
                    />
                  </div>

                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={pushSending}
                      className="px-5 py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-60 text-white font-bold flex items-center gap-2 transition cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {pushSending ? 'Enviando notificação...' : 'Enviar Notificação Agora'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 7. CHAVES DO PDV */}
          {activeTab === 'pos_keys' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs space-y-4">
                <div>
                  <h2 className="text-base font-extrabold text-[#7A0404]">
                    Chaves de Integração do PDV ({(db.posKeys || []).length})
                  </h2>
                  <p className="text-xs text-[#7A4F38]">
                    Por segurança, apenas o prefixo fica visível após o cadastro. A chave completa só é exibida uma única vez na criação ou rotação.
                  </p>
                </div>

                {revealedRawKey && (
                  <div className="p-4 rounded-2xl bg-[#FFF4CC] border-2 border-[#EBC04D] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#7A0404] flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 text-[#D80607]" />
                        {revealedRawKey.title} — Copie agora (exibida apenas 1 vez)
                      </span>
                      <button
                        type="button"
                        onClick={() => setRevealedRawKey(null)}
                        className="text-[11px] font-bold text-[#7A0404] underline cursor-pointer"
                      >
                        Já copiei, ocultar
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 p-2.5 rounded-xl bg-[#FFFBF5] border border-[#EBC04D] font-mono text-xs font-extrabold text-[#3F120C] select-all">
                        {revealedRawKey.rawKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(revealedRawKey.rawKey);
                          setFeedback({ type: 'success', text: 'Chave do PDV copiada!' });
                        }}
                        className="px-3.5 py-2.5 rounded-full bg-[#3F120C] text-[#FFD100] text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2.5">
                  {(db.posKeys || []).map((k) => (
                    <div
                      key={k.keyId}
                      className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-extrabold text-[#3F120C]">
                            {k.nomeCaixa}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              k.ativa
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {k.ativa ? 'Ativa' : 'Revogada'}
                          </span>
                        </div>
                        <p className="font-mono text-[#5A2918] mt-1">
                          {k.prefixo}_••••••••••••••••
                        </p>
                        <p className="text-[11px] text-[#7A4F38] mt-0.5">
                          Criada em {formatDateTimeBR(k.criadoEmIso)}
                        </p>
                      </div>

                      {k.ativa && canEditRules && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRotatePosKey(k.keyId)}
                            className="px-3.5 py-1.5 rounded-full bg-[#FFFBF5] border border-[#ECCD99] font-bold text-[#3F120C] flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-[#D80607]" />
                            Trocar chave
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevokePosKey(k.keyId)}
                            className="px-3.5 py-1.5 rounded-full bg-red-50 border border-red-200 font-bold text-red-700 flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Revogar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {canEditRules && (
                <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-5 shadow-xs h-fit space-y-5">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#7A0404] mb-3 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#D80607]" />
                      Nova Chave de PDV
                    </h3>
                    <form onSubmit={(e) => void handleCreatePosKey(e)} className="space-y-3 text-xs">
                      <div>
                        <label className="block font-bold text-[#5A2918] mb-1">
                          Identificação do terminal / caixa
                        </label>
                        <input
                          type="text"
                          value={posKeyNome}
                          onChange={(e) => setPosKeyNome(e.target.value)}
                          placeholder="Ex: PDV Caixa 02 - Confeitaria"
                          className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none"
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        className="w-full py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-bold cursor-pointer"
                      >
                        Gerar Chave de API do PDV
                      </button>
                    </form>
                  </div>

                  {/* Espaço Reservado & Contrato de Integração PDV */}
                  <div className="pt-4 border-t border-[#ECCD99] space-y-2.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#7A0404] flex items-center gap-1.5">
                        <Terminal className="w-3.5 h-3.5 text-[#D80607]" />
                        Espaço PDV (Em Espera)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#FFF4CC] border border-[#EBC04D] text-[#8C5800] font-bold text-[10px]">
                        API Pronta
                      </span>
                    </div>
                    <p className="text-[#5A2918] leading-relaxed">
                      Quando o software do PDV estiver disponível, basta apontar para os endpoints abaixo enviando os headers{' '}
                      <code className="font-mono bg-[#FDF2E2] px-1 rounded">X-POS-API-Key</code> e{' '}
                      <code className="font-mono bg-[#FDF2E2] px-1 rounded">Idempotency-Key</code> (detalhes em{' '}
                      <code className="font-mono bg-[#FDF2E2] px-1 rounded">GUIA_INTEGRACOES_PDV_APPLE.md</code>):
                    </p>
                    <pre className="p-2.5 rounded-xl bg-[#2B120C] text-[#FFE8C8] font-mono text-[10px] overflow-x-auto leading-relaxed">
{`POST /api/v1/pos/purchases
POST /api/v1/pos/redemptions/confirm
Headers:
  X-POS-API-Key: sp_live_...
  Idempotency-Key: cupom-unico-001
Body (compra):
  { "memberIdentifier": "SP-1001-01",
    "cupomFiscal": "CF-9012",
    "totalReais": 45.50 }`}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 8. DADOS DA LOJA E EXPORTAÇÃO CSV */}
          {activeTab === 'store' && (
            <div className="space-y-5">
              {/* Infraestrutura Supabase & Rotinas Automáticas */}
              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-6 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#7A0404] flex items-center gap-2">
                      <Database className="w-4 h-4 text-[#D80607]" />
                      Infraestrutura & Banco de Dados
                    </h2>
                    <p className="text-xs text-[#7A4F38]">
                      Status em tempo real da conexão Postgres/Supabase, armazenamento de avatares e rotinas de manutenção
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void loadDatabaseHealth()}
                      disabled={loadingDbStatus}
                      className="px-3.5 py-2 rounded-full border border-[#ECCD99] bg-[#FDF2E2] hover:border-[#D80607] text-xs font-bold text-[#3F120C] flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingDbStatus ? 'animate-spin' : ''}`} />
                      Verificar Conexão
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRunHousekeepingNow()}
                      disabled={runningJobs || APP_CONFIG.dataMode !== 'api'}
                      className="px-3.5 py-2 rounded-full bg-[#3F120C] text-[#FFD100] disabled:opacity-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {runningJobs ? 'Executando...' : 'Rodar Rotina Agora'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
                    <span className="text-[11px] font-semibold text-[#7A4F38] block">Provedor Ativo</span>
                    <span className="text-sm font-extrabold text-[#3F120C] mt-0.5 block">
                      {dbHealthStatus
                        ? dbHealthStatus.provider === 'supabase'
                          ? 'Supabase PostgreSQL (Nuvem)'
                          : dbHealthStatus.provider === 'local_pglite'
                            ? 'PostgreSQL Local (PGlite)'
                            : 'PostgreSQL Externo'
                        : APP_CONFIG.dataMode === 'api'
                          ? 'Verificando...'
                          : 'Modo Local'}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
                    <span className="text-[11px] font-semibold text-[#7A4F38] block">TLS / Criptografia</span>
                    <span className="text-sm font-extrabold text-[#3F120C] mt-0.5 block">
                      {dbHealthStatus?.sslEnabled ? 'SSL Ativo (Seguro)' : 'Conexão Local'}
                    </span>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
                    <span className="text-[11px] font-semibold text-[#7A4F38] block">Supabase Storage (Avatares)</span>
                    <span className="text-sm font-extrabold text-[#3F120C] mt-0.5 block">
                      {dbHealthStatus?.supabaseStorageConfigured
                        ? 'Bucket avatars ativo'
                        : 'Fallback Postgres ativo'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Exportação de relatórios CSV */}
              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-6 shadow-xs">
                <h2 className="text-base font-extrabold text-[#7A0404] mb-1">
                  Exportação de Relatórios (CSV)
                </h2>
                <p className="text-xs text-[#7A4F38] mb-4">
                  Baixe planilhas compatíveis com Excel e Google Sheets (CPFs sempre mascarados conforme LGPD).
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => handleDownloadCsv('clientes')}
                    className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] hover:border-[#D80607] text-left flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-[#3F120C]">Base de Clientes</p>
                      <p className="text-[11px] text-[#7A4F38]">Saldos e titulares</p>
                    </div>
                    <Download className="w-4 h-4 text-[#D80607]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadCsv('vendas')}
                    className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] hover:border-[#D80607] text-left flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-[#3F120C]">Movimentações & Vendas</p>
                      <p className="text-[11px] text-[#7A4F38]">Cupons, ganhos e resgates</p>
                    </div>
                    <Download className="w-4 h-4 text-[#D80607]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadCsv('auditoria')}
                    className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] hover:border-[#D80607] text-left flex items-center justify-between cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-[#3F120C]">Trilha de Auditoria</p>
                      <p className="text-[11px] text-[#7A4F38]">Histórico operacional completo</p>
                    </div>
                    <Download className="w-4 h-4 text-[#D80607]" />
                  </button>
                </div>
              </div>

              <div className="bg-[#FFFBF5] rounded-2xl border border-[#ECCD99] p-6 shadow-xs">
                <h2 className="text-base font-extrabold text-[#7A0404] mb-4">
                  Dados Institucionais da Padaria
                </h2>
                <form onSubmit={handleSaveStore} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Nome da Padaria
                      </label>
                      <input
                        type="text"
                        value={storeForm.nome}
                        onChange={(e) => setStoreForm({ ...storeForm, nome: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Subtítulo / Slogan
                      </label>
                      <input
                        type="text"
                        value={storeForm.subtitulo}
                        onChange={(e) =>
                          setStoreForm({ ...storeForm, subtitulo: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">CNPJ</label>
                      <input
                        type="text"
                        value={storeForm.cnpj}
                        onChange={(e) => setStoreForm({ ...storeForm, cnpj: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Telefone / WhatsApp
                      </label>
                      <input
                        type="text"
                        value={storeForm.telefone}
                        onChange={(e) =>
                          setStoreForm({ ...storeForm, telefone: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Endereço Completo
                      </label>
                      <input
                        type="text"
                        value={storeForm.endereco}
                        onChange={(e) =>
                          setStoreForm({ ...storeForm, endereco: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[#5A2918] mb-1">
                        Horário de Funcionamento
                      </label>
                      <input
                        type="text"
                        value={storeForm.horario}
                        onChange={(e) =>
                          setStoreForm({ ...storeForm, horario: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-6 py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white font-bold text-xs cursor-pointer"
                  >
                    Salvar Dados da Padaria
                  </button>
                </form>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modal de confirmação antes de salvar regras do programa */}
      <UiSheetModal
        open={showConfirmRulesModal}
        title="Confirmar atualização das Regras do Programa"
        onClose={() => setShowConfirmRulesModal(false)}
      >
        <div className="space-y-4 text-xs text-[#5A2918]">
          <p>
            As novas regras entrarão em vigor imediatamente para todas as carteiras, simuladores e textos legais:
          </p>
          <ul className="list-disc pl-4 space-y-1">
            <li>
              Acúmulo base: <strong>{formatBRL(rulesForm.reaisPorPonto)} = 1 ponto</strong>
            </li>
            <li>
              Valor de resgate: <strong>1 ponto = {formatBRL(rulesForm.valorPontoReais)}</strong>
            </li>
            <li>
              Resgate mínimo: <strong>{rulesForm.resgateMinimoPontos} pts</strong> • Teto de desconto:{' '}
              <strong>{rulesForm.resgateTetoPercentual}%</strong>
            </li>
            <li>
              Validade dos lotes: <strong>{rulesForm.validadeMeses} meses</strong> (FIFO)
            </li>
          </ul>
          <div className="flex gap-2 pt-2">
            <UiButton
              variant="secondary"
              fullWidth
              disabled={savingRules}
              onClick={() => setShowConfirmRulesModal(false)}
            >
              Revisar
            </UiButton>
            <UiButton
              variant="primary"
              fullWidth
              disabled={savingRules}
              onClick={() => void handleConfirmSaveRules()}
            >
              {savingRules ? 'Salvando na nuvem...' : 'Confirmar e Publicar Regras'}
            </UiButton>
          </div>
        </div>
      </UiSheetModal>

      {/* Modal para criar/alterar senha forte de colaborador ou do próprio Admin */}
      <UiSheetModal
        open={resetPwdModalStaffId !== null}
        title={
          resetTargetStaff
            ? `Nova senha forte — ${resetTargetStaff.nome} (${resetTargetStaff.login})`
            : 'Definir nova senha forte'
        }
        onClose={() => {
          if (!savingStaffAction) setResetPwdModalStaffId(null);
        }}
      >
        <form onSubmit={(e) => void handleResetStaffPassword(e)} className="space-y-3 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-bold text-[#5A2918]">
                Nova senha forte
              </label>
              <button
                type="button"
                onClick={() => {
                  const generated = generateStrongStaffPassword(12);
                  setNewStaffPassword(generated);
                  setConfirmNewStaffPassword(generated);
                  setShowNewStaffPassword(true);
                }}
                className="text-[11px] font-bold text-[#D80607] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                Gerar senha forte
              </button>
            </div>
            <div className="relative">
              <input
                type={showNewStaffPassword ? 'text' : 'password'}
                value={newStaffPassword}
                onChange={(e) => setNewStaffPassword(e.target.value)}
                placeholder="Ex: P@daria#2026"
                className="w-full pl-3 pr-9 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none font-mono"
                required
              />
              <button
                type="button"
                onClick={() => setShowNewStaffPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7A4F38] hover:text-[#3F120C] cursor-pointer"
                aria-label={showNewStaffPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showNewStaffPassword ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-bold text-[#5A2918] mb-1">
              Confirmar nova senha
            </label>
            <input
              type={showNewStaffPassword ? 'text' : 'password'}
              value={confirmNewStaffPassword}
              onChange={(e) => setConfirmNewStaffPassword(e.target.value)}
              placeholder="Repita a nova senha"
              className="w-full px-3 py-2 rounded-xl border border-[#ECCD99] bg-[#FDF2E2] focus:bg-white focus:border-[#D80607] focus:outline-none font-mono"
              required
            />
            {confirmNewStaffPassword.length > 0 &&
              newStaffPassword !== confirmNewStaffPassword && (
                <p className="text-[11px] text-red-600 font-semibold mt-1">
                  As senhas digitadas não coincidem.
                </p>
              )}
          </div>

          <div className="p-3 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] grid grid-cols-2 gap-1.5 text-[11px]">
            {[
              { ok: resetPwdStatus.checks.minLength, label: 'Mín. 8 caracteres' },
              { ok: resetPwdStatus.checks.hasUpper, label: 'Letra maiúscula' },
              { ok: resetPwdStatus.checks.hasLower, label: 'Letra minúscula' },
              { ok: resetPwdStatus.checks.hasNumber, label: 'Número (0-9)' },
              { ok: resetPwdStatus.checks.hasSymbol, label: 'Símbolo ($ @ # !)' },
              {
                ok:
                  confirmNewStaffPassword.length > 0 &&
                  newStaffPassword === confirmNewStaffPassword,
                label: 'Senhas iguais',
              },
            ].map((rule) => (
              <span
                key={rule.label}
                className={`flex items-center gap-1 font-semibold ${
                  rule.ok ? 'text-emerald-700' : 'text-[#8C7A6B]'
                }`}
              >
                <Check className={`w-3.5 h-3.5 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                {rule.label}
              </span>
            ))}
          </div>

          <UiButton
            type="submit"
            variant="primary"
            fullWidth
            disabled={
              savingStaffAction ||
              !resetPwdStatus.valid ||
              newStaffPassword !== confirmNewStaffPassword
            }
          >
            {savingStaffAction ? 'Salvando na nuvem...' : 'Salvar nova senha forte'}
          </UiButton>
        </form>
      </UiSheetModal>
    </div>
  );
};
