import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Lock,
  Download,
  Trash2,
  FileText,
  Building2,
  ShieldCheck,
  AlertTriangle,
  ChevronRight,
  HelpCircle,
  Check,
  Eye,
  EyeOff,
  Fingerprint,
  Sparkles,
  Clock,
  Receipt,
  MapPin,
  Phone,
  Scale,
  KeyRound,
  UserCheck,
  Mail,
  SlidersHorizontal,
  Navigation,
  MessageCircle,
  Power,
} from 'lucide-react';
import {
  readBiometricPrefs,
  writeBiometricPrefs,
} from '../utils/biometricHelpers';
import type { AppDatabase, Account, Member } from '../domain/types';
import {
  alterarSenhaCliente,
  atualizarPerfilCliente,
  excluirConta,
  exportarMeusDados,
} from '../services/loyaltyService';
import {
  changeClientPasswordCloud,
  deleteClientAccountLgpdCloud,
  exportClientLgpdCloud,
  updateClientBiometricsCloud,
  updateClientProfileCloud,
} from '../services/cloudSyncService';
import { APP_CONFIG } from '../config/env';
import {
  formatBRL,
  formatDateTimeBR,
  formatPhoneBR,
  mascararCPF,
} from '../domain/loyaltyDomain';
import type { AppRoute } from '../navigation/useRoute';

interface SettingsViewProps {
  db: AppDatabase;
  account: Account;
  holderMember: Member;
  onDbChange: (nextDb: AppDatabase) => void;
  onBack: () => void;
  onAccountDeleted: () => void;
  onNavigatePage?: (route: AppRoute) => void;
}

type SettingsSection = 'todos' | 'alertas' | 'seguranca' | 'privacidade';

export const SettingsView: React.FC<SettingsViewProps> = ({
  db,
  account,
  holderMember,
  onDbChange,
  onBack,
  onAccountDeleted,
  onNavigatePage,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSection>('todos');

  // Edição rápida de dados de contato
  const [nome, setNome] = useState(holderMember.nome);
  const [email, setEmail] = useState(account.email);
  const [telefone, setTelefone] = useState(account.telefone);
  const [isEditingContact, setIsEditingContact] = useState(false);

  // Senha
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Exclusão LGPD
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteConfirmationText, setDeleteConfirmationText] = useState('');

  // Biometria
  const [biometricEnabled, setBiometricEnabled] = useState<boolean>(
    () => readBiometricPrefs().enabled
  );

  // Feedback visual
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const prefs = account.notificacoes;
  const store = db.store;
  const rules = db.programRules;

  const showSuccess = (text: string) => {
    setFeedback({ type: 'success', text });
  };

  const handleTogglePref = (key: keyof typeof prefs) => {
    const nextVal = !prefs[key];
    const updated = { ...prefs, [key]: nextVal };
    const res = atualizarPerfilCliente(db, {
      accountId: account.accountId,
      nomeTitular: holderMember.nome,
      telefone: account.telefone,
      email: account.email,
      notificacoes: updated,
    });
    if (res.ok && res.data) {
      onDbChange(res.data);
      void updateClientProfileCloud({ notificacoes: updated });
      showSuccess(
        nextVal ? 'Canal de alerta ativado com sucesso!' : 'Canal de alerta pausado.'
      );
    }
  };

  const handleEnableAllPrefs = (enable: boolean) => {
    const updated = {
      pontosAcumulados: enable,
      lembreteValidade: enable,
      campanhas: enable,
    };
    const res = atualizarPerfilCliente(db, {
      accountId: account.accountId,
      nomeTitular: holderMember.nome,
      telefone: account.telefone,
      email: account.email,
      notificacoes: updated,
    });
    if (res.ok && res.data) {
      onDbChange(res.data);
      void updateClientProfileCloud({ notificacoes: updated });
      showSuccess(
        enable
          ? 'Todos os alertas foram ativados!'
          : 'Todos os alertas foram pausados.'
      );
    }
  };

  const handleSaveContact = (e: React.FormEvent) => {
    e.preventDefault();
    const res = atualizarPerfilCliente(db, {
      accountId: account.accountId,
      nomeTitular: nome,
      telefone,
      email,
    });
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Não foi possível salvar os dados.' });
      return;
    }
    onDbChange(res.data);
    void updateClientProfileCloud({ nome, telefone });
    setIsEditingContact(false);
    showSuccess('Dados cadastrais atualizados com sucesso!');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cloudRes = await changeClientPasswordCloud(currentPassword, newPassword);
    if (cloudRes.ok) {
      setCurrentPassword('');
      setNewPassword('');
      setIsPasswordOpen(false);
      showSuccess('Sua senha de acesso foi atualizada com segurança!');
      return;
    }
    if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
      setFeedback({ type: 'error', text: cloudRes.error || 'Erro ao alterar senha.' });
      return;
    }
    const res = alterarSenhaCliente(db, account.accountId, currentPassword, newPassword);
    if (!res.ok || !res.data) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao alterar senha.' });
      return;
    }
    onDbChange(res.data);
    setCurrentPassword('');
    setNewPassword('');
    setIsPasswordOpen(false);
    showSuccess('Sua senha de acesso foi atualizada com segurança!');
  };

  const handleExportLgpd = async () => {
    let payload: Record<string, unknown> | null = null;
    const cloudRes = await exportClientLgpdCloud();
    if (cloudRes.ok && cloudRes.data?.exportData) {
      payload = cloudRes.data.exportData;
    } else if (cloudRes.status === 0 && APP_CONFIG.dataMode !== 'api') {
      payload = exportarMeusDados(db, account.accountId);
    } else {
      setFeedback({
        type: 'error',
        text: cloudRes.error || 'Não foi possível exportar seus dados agora.',
      });
      return;
    }
    if (!payload) return;
    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meus-dados-lgpd-senhor-pao-${account.accountId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showSuccess('Arquivo JSON baixado com todos os seus dados (Portabilidade LGPD).');
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmationText.trim().toUpperCase() !== 'EXCLUIR') {
      setFeedback({
        type: 'error',
        text: 'Digite a palavra EXCLUIR para confirmar a anonimização.',
      });
      return;
    }
    const cloudRes = await deleteClientAccountLgpdCloud();
    if (cloudRes.ok) {
      onAccountDeleted();
      return;
    }
    if (cloudRes.status !== 0 || APP_CONFIG.dataMode === 'api') {
      setFeedback({
        type: 'error',
        text: cloudRes.error || 'Não foi possível excluir a conta agora.',
      });
      return;
    }
    const res = excluirConta(db, account.accountId);
    if (res.ok && res.data) {
      onDbChange(res.data);
      onAccountDeleted();
    }
  };

  const notificationItems = [
    {
      key: 'pontosAcumulados' as const,
      title: 'Pontos no Caixa',
      description: 'Receba confirmação sempre que ganhar ou usar pontos no balcão',
      icon: Receipt,
    },
    {
      key: 'lembreteValidade' as const,
      title: 'Aviso de Vencimento',
      description: `Lembrete preventivo ${rules.avisoVencimentoDias} dias antes de pontos expirarem`,
      icon: Clock,
    },
    {
      key: 'campanhas' as const,
      title: 'Fornadas & Cupons Especiais',
      description: 'Avisos de fornadas quentinhas e novos cupons de desconto',
      icon: Sparkles,
    },
  ];

  const activeCount = [
    prefs.pontosAcumulados,
    prefs.lembreteValidade,
    prefs.campanhas,
  ].filter(Boolean).length;
  const allEnabled = activeCount === 3;

  const sectionButtons: { id: SettingsSection; label: string; badge?: string }[] = [
    { id: 'todos', label: 'Visão Geral' },
    { id: 'alertas', label: 'Alertas', badge: `${activeCount}/3` },
    { id: 'seguranca', label: 'Conta & Senha' },
    { id: 'privacidade', label: 'LGPD & Loja' },
  ];

  const showAlertas = activeSection === 'todos' || activeSection === 'alertas';
  const showSeguranca = activeSection === 'todos' || activeSection === 'seguranca';
  const showPrivacidade = activeSection === 'todos' || activeSection === 'privacidade';

  return (
    <div className="space-y-4 pb-4">
      {/* Cabeçalho Coeso com a Identidade Oficial da Padaria Senhor Pão */}
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] text-white p-5 shadow-[0_16px_38px_rgba(181,4,4,0.22)]">
        <div className="relative z-10 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FFF9F0] hover:bg-white text-xs font-extrabold text-[#3F120C] transition cursor-pointer active:scale-95 shadow-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#D80607]" />
            Voltar ao Perfil
          </button>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/20 border border-white/20 text-[11px] font-semibold text-[#FFF4CC]">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
            Protegido pela LGPD
          </span>
        </div>

        <div className="relative z-10 mt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
              Ajustes & Privacidade
            </h1>
            <p className="text-xs font-normal text-[#FFF4CC] mt-1">
              Personalize seus avisos, dados de acesso e direitos de titular com 1 toque
            </p>
          </div>

          <div className="bg-black/20 border border-white/20 rounded-2xl px-3.5 py-2 text-xs shrink-0">
            <span className="text-[10px] uppercase tracking-[0.07em] text-[#FFF4CC] font-semibold block">
              Titular Autenticado
            </span>
            <span className="font-bold text-white">
              {holderMember.nome.split(' ')[0]} • {mascararCPF(account.cpfDigits)}
            </span>
          </div>
        </div>
      </div>

      {/* Barra Rápida de Filtro por Categoria (Botões de 1 Toque) */}
      <div className="bg-[#FDF5EA] rounded-[22px] border border-[#ECCD99] p-1.5 shadow-2xs grid grid-cols-2 sm:flex sm:items-center gap-1.5">
        {sectionButtons.map((sec) => {
          const isSelected = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`sm:flex-1 px-3 py-2 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                isSelected
                  ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-xs'
                  : 'bg-transparent text-[#4E160F] hover:bg-[#FDF2E2]'
              }`}
            >
              <span>{sec.label}</span>
              {sec.badge && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    isSelected
                      ? 'bg-white/25 text-white'
                      : 'bg-[#FDF2E2] text-[#D80607]'
                  }`}
                >
                  {sec.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Banner de Feedback Instantâneo */}
      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 shadow-2xs ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white text-[11px] font-semibold border border-current/15 cursor-pointer shrink-0"
          >
            OK
          </button>
        </div>
      )}

      {/* 1. SEÇÃO: CANAIS DE COMUNICAÇÃO E ALERTAS */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeSection}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="space-y-4"
        >
      {showAlertas && (
        <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] p-5 shadow-[0_12px_30px_rgba(181,4,4,0.06)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0D6A8]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center text-[#D80607] shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-[15px] font-bold text-[#7A0404]">
                  Notificações e Avisos da Padaria
                </h2>
                <p className="text-xs font-normal text-[#5A2918] mt-0.5">
                  Toque no botão de cada canal para ativar ou pausar imediatamente
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleEnableAllPrefs(!allEnabled)}
              className={`px-3.5 py-2 rounded-full text-xs font-semibold transition cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                allEnabled
                  ? 'bg-[#FDF2E2] text-[#7A4F38] hover:bg-[#FCE6C8] border border-[#ECCD99]'
                  : 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-2xs'
              }`}
            >
              {allEnabled ? (
                <>
                  <BellOff className="w-3.5 h-3.5" />
                  Pausar Todos
                </>
              ) : (
                <>
                  <Bell className="w-3.5 h-3.5" />
                  Ativar Todos
                </>
              )}
            </button>
          </div>

          <div className="space-y-2.5">
            {notificationItems.map(({ key, title, description, icon: Icon }) => {
              const isEnabled = prefs[key];
              return (
                <div
                  key={key}
                  className={`p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isEnabled
                      ? 'bg-[#FFF9F0] border-[#ECCD99]'
                      : 'bg-[#FAFAFA] border-[#EAE4DF] opacity-85'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        isEnabled
                          ? 'bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] text-[#FFD100] shadow-2xs'
                          : 'bg-[#EDE6E1] text-[#8C7A6B]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-[13px] font-semibold text-[#3F120C]">
                          {title}
                        </span>
                        <span
                          className={`text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            isEnabled
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-[#EAE2DC] text-[#7A685A]'
                          }`}
                        >
                          {isEnabled ? 'Recebendo' : 'Pausado'}
                        </span>
                      </div>
                      <p className="text-xs font-normal text-[#5A2918] mt-0.5 leading-snug">
                        {description}
                      </p>
                    </div>
                  </div>

                  {/* Botão Único de Ação Instantânea */}
                  <button
                    type="button"
                    onClick={() => handleTogglePref(key)}
                    aria-pressed={isEnabled}
                    className={`px-4 py-2.5 rounded-full text-xs font-semibold shrink-0 transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 ${
                      isEnabled
                        ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] hover:brightness-105 text-white shadow-xs'
                        : 'bg-white hover:bg-[#FDF2E2] text-[#5A2918] border border-[#ECCD99] hover:border-[#D80607] hover:text-[#D80607]'
                    }`}
                  >
                    {isEnabled ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Ativado</span>
                      </>
                    ) : (
                      <>
                        <Power className="w-3.5 h-3.5" />
                        <span>Ativar</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. SEÇÃO: CONTA, CONTATO & SEGURANÇA DE SENHA */}
      {showSeguranca && (
        <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] p-5 shadow-[0_12px_30px_rgba(181,4,4,0.06)] space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#F0D6A8]">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center text-[#D80607] shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-[15px] font-bold text-[#7A0404]">
                  Dados de Contato & Senha
                </h2>
                <p className="text-xs font-normal text-[#5A2918] mt-0.5">
                  Atualize rapidamente seu telefone/e-mail ou troque sua senha
                </p>
              </div>
            </div>
          </div>

          {/* Bloco Rápido: Dados de Contato */}
          <div className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <UserCheck className="w-4 h-4 text-[#D80607]" />
                <span className="font-display text-[13px] font-semibold text-[#3F120C]">
                  Cadastro Rápido ({holderMember.nome})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsEditingContact((prev) => !prev)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                  isEditingContact
                    ? 'bg-[#FCE6C8] text-[#7A4F38]'
                    : 'bg-white border border-[#ECCD99] hover:border-[#D80607] text-[#D80607]'
                }`}
              >
                {isEditingContact ? 'Fechar Edição' : 'Editar Contato'}
              </button>
            </div>

            {!isEditingContact ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[#F0D6A8] flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#D80607] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#7A4F38] block">
                      E-mail
                    </span>
                    <span className="font-semibold text-[#3F120C] truncate block">
                      {account.email}
                    </span>
                  </div>
                </div>
                <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[#F0D6A8] flex items-center gap-2.5">
                  <Phone className="w-4 h-4 text-[#D80607] shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#7A4F38] block">
                      WhatsApp / Telefone
                    </span>
                    <span className="font-semibold text-[#3F120C] truncate block">
                      {account.telefone}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveContact} className="pt-2 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#5A2918] mb-1">
                      Nome completo
                    </label>
                    <input
                      type="text"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECCD99] bg-white text-xs font-medium text-[#3F120C] focus:outline-none focus:border-[#D80607]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5A2918] mb-1">
                      E-mail
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECCD99] bg-white text-xs font-medium text-[#3F120C] focus:outline-none focus:border-[#D80607]"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#5A2918] mb-1">
                      WhatsApp
                    </label>
                    <input
                      type="text"
                      value={telefone}
                      onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECCD99] bg-white text-xs font-medium text-[#3F120C] focus:outline-none focus:border-[#D80607]"
                      required
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingContact(false)}
                    className="px-3.5 py-2 rounded-full bg-white border border-[#ECCD99] text-xs font-semibold text-[#5A2918] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    Salvar Contato
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Bloco: Acesso Rápido com Biometria */}
          <div className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Fingerprint className="w-4 h-4 text-[#D80607] shrink-0" />
                <div className="min-w-0">
                  <span className="font-display text-[13px] font-semibold text-[#3F120C] block">
                    Desbloqueio por Biometria
                  </span>
                  <span className="text-[11px] font-normal text-[#5A2918] block">
                    Solicita Face ID ou digital logo após a tela inicial do app
                  </span>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={biometricEnabled}
                aria-label="Alternar desbloqueio por biometria"
                onClick={() => {
                  const next = !biometricEnabled;
                  setBiometricEnabled(next);
                  const current = readBiometricPrefs();
                  writeBiometricPrefs({ ...current, enabled: next });
                  void updateClientBiometricsCloud(next);
                  showSuccess(
                    next
                      ? 'Autenticação biométrica ativada após a tela inicial.'
                      : 'Autenticação biométrica desativada.'
                  );
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                  biometricEnabled ? 'bg-[#D80607]' : 'bg-[#DECFC2]'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                    biometricEnabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Bloco Expansível: Troca de Senha */}
          <div className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-[#D80607]" />
                <div>
                  <span className="font-display text-[13px] font-semibold text-[#3F120C] block">
                    Senha de Acesso ao Clube
                  </span>
                  <span className="text-[11px] font-normal text-[#5A2918]">
                    Recomendamos uma senha com pelo menos 6 caracteres
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsPasswordOpen((prev) => !prev)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold transition cursor-pointer ${
                  isPasswordOpen
                    ? 'bg-[#FCE6C8] text-[#7A4F38]'
                    : 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-2xs'
                }`}
              >
                {isPasswordOpen ? 'Fechar' : 'Trocar Senha'}
              </button>
            </div>

            {isPasswordOpen && (
              <form
                onSubmit={handleChangePassword}
                className="pt-3 border-t border-[#ECCD99] grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
              >
                <div className="sm:col-span-4">
                  <label className="block text-xs font-medium text-[#5A2918] mb-1">
                    Senha atual
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Sua senha atual"
                      className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-white border border-[#ECCD99] focus:border-[#D80607] focus:outline-none text-xs font-medium text-[#3F120C]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7A4F38] hover:text-[#3F120C] cursor-pointer"
                      aria-label="Mostrar senha atual"
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-medium text-[#5A2918] mb-1">
                    Nova senha (mín. 6 caracteres)
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Digite a nova senha"
                      className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-white border border-[#ECCD99] focus:border-[#D80607] focus:outline-none text-xs font-medium text-[#3F120C]"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7A4F38] hover:text-[#3F120C] cursor-pointer"
                      aria-label="Mostrar nova senha"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    className="w-full py-2.5 px-4 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
                  >
                    Confirmar Senha
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 3. SEÇÃO: DOCUMENTOS LEGAIS, DADOS DA PADARIA & DIREITOS LGPD */}
      {showPrivacidade && (
        <>
          {/* Central de Documentos e Suporte */}
          <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] p-5 shadow-[0_12px_30px_rgba(181,4,4,0.06)] space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-[#F0D6A8]">
              <div className="w-10 h-10 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center text-[#D80607] shrink-0">
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-[15px] font-bold text-[#7A0404]">
                  Regulamento, Termos & Atendimento
                </h2>
                <p className="text-xs font-normal text-[#5A2918] mt-0.5">
                  Acesse as regras vigentes e seu comprovante de aceite digital
                </p>
              </div>
            </div>

            {onNavigatePage && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigatePage('regulamento')}
                  className="group p-3.5 rounded-2xl bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] hover:border-[#D80607] flex items-center justify-between gap-3 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] flex items-center justify-center text-[#D80607]">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display text-xs font-semibold text-[#3F120C]">
                        Regulamento do Clube
                      </div>
                      <div className="text-[11px] font-normal text-[#5A2918]">Regras de pontos e cupons</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#D80607]" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigatePage('termos')}
                  className="group p-3.5 rounded-2xl bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] hover:border-[#D80607] flex items-center justify-between gap-3 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] flex items-center justify-center text-[#D80607]">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display text-xs font-semibold text-[#3F120C]">Termos de Uso</div>
                      <div className="text-[11px] font-normal text-[#5A2918]">Condições da sua conta</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#D80607]" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigatePage('privacidade')}
                  className="group p-3.5 rounded-2xl bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] hover:border-[#D80607] flex items-center justify-between gap-3 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] flex items-center justify-center text-[#D80607]">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display text-xs font-semibold text-[#3F120C]">
                        Política de Privacidade
                      </div>
                      <div className="text-[11px] font-normal text-[#5A2918]">Proteção de dados LGPD</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#D80607]" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigatePage('ajuda')}
                  className="group p-3.5 rounded-2xl bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] hover:border-[#D80607] flex items-center justify-between gap-3 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] flex items-center justify-center text-[#D80607]">
                      <HelpCircle className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="font-display text-xs font-semibold text-[#3F120C]">Ajuda e FAQ</div>
                      <div className="text-[11px] font-normal text-[#5A2918]">Suporte rápido da padaria</div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#D80607]" />
                </button>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-xs text-[#5A2918] space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#3F120C]">
                  Aceite Digital Registrado ({mascararCPF(account.cpfDigits)})
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#ECCD99] text-[11px] font-medium text-[#D80607]">
                  {account.termosAceitosVersao} • {formatDateTimeBR(account.termosAceitosEmIso)}
                </span>
              </div>
              <p className="text-[11.5px] font-normal leading-relaxed">
                Conversão vigente: {formatBRL(rules.reaisPorPonto)} = 1 pt • Validade de{' '}
                {rules.validadeMeses} meses • Resgate mínimo de {rules.resgateMinimoPontos} pts
                (teto de {rules.resgateTetoPercentual}% da compra).
              </p>
            </div>
          </div>

          {/* Dados da Loja & Controlador */}
          <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] p-5 shadow-[0_12px_30px_rgba(181,4,4,0.06)] space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center text-[#D80607]">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-[#7A0404]">
                    {store.nome} • {store.subtitulo}
                  </h3>
                  <p className="text-[11px] font-normal text-[#5A2918]">CNPJ {store.cnpj}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href="https://share.google/afDNBLnt3KhHAgnF8"
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-[#D80607] text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Mapa
                </a>
                <a
                  href={`https://wa.me/55${store.telefone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] hover:brightness-105 text-white text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
                <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#7A4F38] flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-[#D80607]" />
                  Endereço
                </span>
                <span className="font-semibold text-[#3F120C] block mt-0.5 leading-snug">
                  {store.endereco}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
                <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#7A4F38] flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#D80607]" />
                  Funcionamento
                </span>
                <span className="font-semibold text-[#3F120C] block mt-0.5 leading-snug">
                  {store.horario}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99]">
                <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#7A4F38] flex items-center gap-1">
                  <Phone className="w-3 h-3 text-[#D80607]" />
                  Contato Direto
                </span>
                <span className="font-semibold text-[#3F120C] block mt-0.5 leading-snug">
                  {store.telefone}
                </span>
              </div>
            </div>
          </div>

          {/* Direitos LGPD: Portabilidade e Exclusão */}
          <div className="bg-[#FFFBF5] rounded-[26px] border border-[#ECCD99] p-5 shadow-[0_12px_30px_rgba(181,4,4,0.06)] space-y-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[#7A0404]">
                  Seus Direitos LGPD (Art. 18)
                </h3>
                <p className="text-[11px] font-normal text-[#5A2918]">
                  Baixe uma cópia dos seus dados ou solicite anonimização definitiva
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-display text-xs font-semibold text-[#3F120C]">
                  Portabilidade de Dados (Arquivo JSON)
                </div>
                <p className="text-[11px] font-normal text-[#5A2918] mt-0.5">
                  Exporta seu cadastro, lotes de pontos, cupons e histórico de transações.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportLgpd}
                className="px-4 py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Baixar Meus Dados
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-red-50/80 border border-red-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="font-display text-xs font-semibold text-red-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    Encerrar Conta e Anonimizar Dados
                  </div>
                  <p className="text-[11px] font-normal text-red-800 mt-0.5">
                    Remove permanentemente seus dados pessoais e encerra sua participação no clube.
                  </p>
                </div>
                {!confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-red-600 text-red-700 hover:text-white border border-red-300 text-xs font-semibold shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir Conta
                  </button>
                )}
              </div>

              {confirmDelete && (
                <div className="pt-3 border-t border-red-200 space-y-2">
                  <label className="block text-xs font-medium text-red-950">
                    Digite <span className="underline font-semibold">EXCLUIR</span> para confirmar:
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={deleteConfirmationText}
                      onChange={(e) => setDeleteConfirmationText(e.target.value)}
                      placeholder="EXCLUIR"
                      className="px-3.5 py-2 rounded-xl border border-red-300 bg-white text-xs font-semibold text-red-950 focus:outline-none focus:border-red-600"
                    />
                    <button
                      type="button"
                      onClick={handleDeleteAccount}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      Confirmar Exclusão
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDelete(false);
                        setDeleteConfirmationText('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white border border-red-200 text-xs font-semibold text-red-900 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

