import React, { useState, useRef } from 'react';
import {
  Settings,
  LogOut,
  HelpCircle,
  MapPin,
  Star,
  ChevronRight,
  UserCheck,
  Mail,
  Phone,
  Calendar,
  CreditCard,
  Clock,
  Award,
  Edit3,
  Store,
  Croissant,
  Navigation,
  MessageCircle,
  Coffee,
  Flame,
  Camera,
} from 'lucide-react';
import type { AppDatabase, Account, Member } from '../domain/types';
import {
  formatDateBR,
  formatPhoneBR,
  getEffectiveNow,
  mascararCPF,
  saldoDoMembro,
} from '../domain/loyaltyDomain';
import { atualizarPerfilCliente } from '../services/loyaltyService';
import {
  updateClientAvatarCloud,
  updateClientProfileCloud,
} from '../services/cloudSyncService';
import type { AppRoute } from '../navigation/useRoute';
import { SenhorPaoWordmark } from './BrandAssets';

interface PerfilViewProps {
  db: AppDatabase;
  account: Account;
  holderMember: Member;
  onDbChange: (nextDb: AppDatabase) => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onNavigatePage?: (route: AppRoute) => void;
}

function formatFirstAndLastName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || fullName;
  return `${parts[0]} ${parts[parts.length - 1]}`;
}

export const PerfilView: React.FC<PerfilViewProps> = ({
  db,
  account,
  holderMember,
  onDbChange,
  onOpenSettings,
  onLogout,
  onNavigatePage,
}) => {
  const rules = db.programRules;
  const now = getEffectiveNow(db);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [editingProfile, setEditingProfile] = useState(false);
  const [nome, setNome] = useState(holderMember.nome);
  const [telefone, setTelefone] = useState(account.telefone);
  const [email, setEmail] = useState(account.email);
  const [feedback, setFeedback] = useState<string | null>(null);

  const holderBalance = saldoDoMembro({
    memberId: holderMember.memberId,
    lots: db.lots,
    reservations: db.reservations,
    debtPoints: db.memberDebts[holderMember.memberId] || 0,
    now,
    rules,
  });

  const availablePoints = Math.max(0, holderBalance.availablePoints);
  const displayFirstLast = formatFirstAndLastName(holderMember.nome);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;

      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        }
        const compressedUrl = ctx ? canvas.toDataURL('image/jpeg', 0.85) : dataUrl;
        const res = atualizarPerfilCliente(db, {
          accountId: account.accountId,
          nomeTitular: holderMember.nome,
          telefone: account.telefone,
          email: account.email,
          avatarUrl: compressedUrl,
        });
        if (res.ok && res.data) {
          onDbChange(res.data);
          void updateClientAvatarCloud(compressedUrl);
          setFeedback('Foto de perfil atualizada com sucesso!');
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const res = atualizarPerfilCliente(db, {
      accountId: account.accountId,
      nomeTitular: nome,
      telefone,
      email,
    });
    if (res.ok && res.data) {
      onDbChange(res.data);
      void updateClientProfileCloud({ nome, telefone });
      setEditingProfile(false);
      setFeedback('Dados do perfil atualizados com sucesso!');
    }
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Hero Card do Titular — Vermelho Oficial & Amarelo Ouro */}
      <div className="rounded-[26px] p-5 text-white shadow-[0_14px_34px_rgba(181,4,4,0.22)] bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] border-b-[3px] border-[#FFD100] relative overflow-hidden">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleAvatarUpload}
          className="hidden"
          aria-label="Selecionar foto de perfil"
        />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="group relative w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-md border-2 border-[#FFD100]/90 text-white flex items-center justify-center font-extrabold text-2xl shadow-sm shrink-0 cursor-pointer overflow-visible focus:outline-none"
              title="Trocar foto de perfil"
              aria-label="Trocar foto de perfil"
            >
              {holderMember.avatarUrl ? (
                <img
                  src={holderMember.avatarUrl}
                  alt={displayFirstLast}
                  className="w-full h-full object-cover rounded-[14px]"
                />
              ) : (
                <span>{holderMember.nome.charAt(0).toUpperCase()}</span>
              )}
              <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl bg-[#FFF9F0] text-[#D80607] border border-[#ECCD99] shadow-md flex items-center justify-center group-hover:scale-105 transition">
                <Camera className="w-3.5 h-3.5" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-bold text-[#FFF4CC]">
                <span className="inline-flex items-center gap-1 uppercase tracking-[0.06em]">
                  <Award className="w-3 h-3 shrink-0 text-[#FFD100]" />
                  Titular · Clube Senhor Pão
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold underline text-[#FFF4CC] hover:text-white transition cursor-pointer"
                >
                  <Camera className="w-2.5 h-2.5" />
                  Trocar foto
                </button>
              </div>

              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white leading-snug break-words mt-1">
                {displayFirstLast}
              </h2>
              <p className="text-xs text-[#FFF4CC] font-normal leading-snug break-words mt-0.5">
                Cartão Fidelidade: <span className="font-mono font-bold text-white">{holderMember.codigoCartao}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditingProfile(!editingProfile)}
            className="px-3.5 py-2 rounded-full bg-[#FFF9F0] hover:bg-white text-xs font-extrabold text-[#3F120C] flex items-center gap-1.5 transition shrink-0 shadow-xs cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#D80607]" />
            <span>{editingProfile ? 'Fechar' : 'Editar'}</span>
          </button>
        </div>

        <div className="mt-4 pt-3.5 border-t border-white/20 grid grid-cols-2 gap-3">
          <div className="bg-black/20 border border-white/15 rounded-2xl px-3.5 py-2.5">
            <span className="text-[10px] uppercase tracking-[0.07em] text-[#FFF4CC] font-semibold block">
              Saldo Disponível
            </span>
            <span className="font-display text-lg font-extrabold tabular-nums">
              {availablePoints.toLocaleString('pt-BR')} <span className="text-xs font-medium font-sans text-[#FFF4CC]">Pontos Pão</span>
            </span>
          </div>
          <div className="bg-black/20 border border-white/15 rounded-2xl px-3.5 py-2.5">
            <span className="text-[10px] uppercase tracking-[0.07em] text-[#FFF4CC] font-semibold block">
              Status da Conta
            </span>
            <span className="text-[13px] font-bold flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-300 shrink-0" />
              Ativa no Clube
            </span>
          </div>
        </div>
      </div>

      {/* Card: Dados Cadastrais do Cliente */}
      <div className="bg-[#FFFBF5] rounded-[24px] border border-[#ECCD99] p-5 shadow-[0_10px_28px_rgba(181,4,4,0.06)]">
        <div className="flex items-center justify-between mb-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-extrabold text-[#7A0404]">Meus Dados Cadastrais</h3>
              <p className="text-[11.5px] font-normal text-[#5A2918]">Informações completas vinculadas ao seu CPF no caixa</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center gap-3 sm:col-span-2">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#7A4F38] block">
                Nome Completo do Titular
              </span>
              <span className="text-[13px] font-bold text-[#3F120C] break-words block mt-0.5">
                {holderMember.nome}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#7A4F38] block">
                CPF Cadastrado
              </span>
              <span className="text-[13px] font-bold text-[#3F120C] break-words block mt-0.5">
                {mascararCPF(account.cpfDigits)}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#7A4F38] block">
                Data de Nascimento
              </span>
              <span className="text-[13px] font-bold text-[#3F120C] break-words block mt-0.5">
                {formatDateBR(holderMember.dataNascimento)}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#7A4F38] block">
                E-mail
              </span>
              <span className="text-[13px] font-bold text-[#3F120C] break-all block mt-0.5">
                {account.email}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
              <Phone className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#7A4F38] block">
                WhatsApp / Telefone
              </span>
              <span className="text-[13px] font-bold text-[#3F120C] break-words block mt-0.5">
                {account.telefone}
              </span>
            </div>
          </div>
        </div>

        {editingProfile && (
          <form onSubmit={handleSaveProfile} className="mt-4 pt-4 border-t border-[#ECCD99] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#5A2918] mb-1">Nome completo</label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECCD99] bg-white text-xs font-bold text-[#3F120C] focus:outline-none focus:border-[#D80607]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#5A2918] mb-1">E-mail</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECCD99] bg-white text-xs font-bold text-[#3F120C] focus:outline-none focus:border-[#D80607]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#5A2918] mb-1">WhatsApp / Telefone</label>
                <input
                  type="text"
                  value={telefone}
                  onChange={(e) => setTelefone(formatPhoneBR(e.target.value))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#ECCD99] bg-white text-xs font-bold text-[#3F120C] focus:outline-none focus:border-[#D80607]"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-4 py-2.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-[#4E160F] text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] text-white text-xs font-bold shadow-[0_8px_18px_rgba(210,5,6,0.24)] hover:brightness-105 cursor-pointer"
              >
                Salvar alterações
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Card da Padaria Senhor Pão — Identidade, Fornadas, Endereço e Contato */}
      <div className="bg-[#FFFBF5] rounded-[24px] border border-[#ECCD99] overflow-hidden shadow-[0_12px_30px_rgba(181,4,4,0.07)]">
        <div className="relative bg-gradient-to-br from-[#EC0908] via-[#CD0506] to-[#9E0303] p-5 border-b-[3px] border-[#FFD100] text-white overflow-hidden">
          <svg
            aria-hidden="true"
            viewBox="0 0 120 180"
            fill="currentColor"
            className="pointer-events-none select-none absolute -right-2 -bottom-4 w-32 h-44 text-[#FFF4CC]/15"
          >
            <path d="M62 170 C48 125 46 76 62 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
            <ellipse cx="42" cy="142" rx="10" ry="20" transform="rotate(-35 42 142)" />
            <ellipse cx="70" cy="136" rx="10" ry="18" transform="rotate(24 70 136)" />
            <ellipse cx="38" cy="108" rx="10" ry="19" transform="rotate(-32 38 108)" />
            <ellipse cx="66" cy="102" rx="9" ry="18" transform="rotate(22 66 102)" />
            <ellipse cx="40" cy="74" rx="9" ry="17" transform="rotate(-26 40 74)" />
            <ellipse cx="64" cy="70" rx="8" ry="16" transform="rotate(20 64 70)" />
            <ellipse cx="52" cy="42" rx="7" ry="14" transform="rotate(-10 52 42)" />
          </svg>

          <div className="relative z-10 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="px-2.5 py-1.5 rounded-2xl bg-white/10 border border-white/15 shrink-0">
                <SenhorPaoWordmark inverted compact />
              </div>
              <div>
                <span className="inline-flex items-center gap-1.5 text-[#FFF4CC] text-[10px] font-bold uppercase tracking-wider">
                  <Flame className="w-3 h-3 text-[#FFD100]" />
                  Tradição · Fornada Quente
                </span>
                <h3 className="font-display text-base sm:text-lg font-extrabold text-white mt-0.5 leading-tight">
                  {db.store.nome}
                </h3>
                <p className="text-xs font-medium text-[#FFF4CC]">
                  {db.store.subtitulo} · Parnaíba - PI
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFF9F0] text-[#047857] text-[10px] font-bold shrink-0 shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              Aberto Hoje
            </span>
          </div>

          {/* Especialidades da Casa em texto limpo */}
          <div className="relative z-10 mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-[#FFF4CC]">
            <span className="inline-flex items-center gap-1.5">
              <Croissant className="w-3.5 h-3.5 text-[#FFD100]" />
              Pães & Folhados Artesanais
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Coffee className="w-3.5 h-3.5 text-[#FFD100]" />
              Café & Confeitaria Fresca
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-[#FFD100]" />
              Fornadas ao Longo do Dia
            </span>
          </div>
        </div>

        {/* Informações de Localização, Horário e Contato */}
        <div className="p-5 space-y-3">
          <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0 mt-0.5">
                <MapPin className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A4F38] block">
                  Nossa Casa em Parnaíba
                </span>
                <span className="text-xs sm:text-[13px] font-bold text-[#3F120C] leading-snug block mt-0.5">
                  {db.store.endereco}
                </span>
                <span className="text-[11px] font-normal text-[#5A2918] block mt-0.5">
                  Estacionamento fácil · Atendimento rápido no balcão
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A4F38] block">
                  Horário da Padaria
                </span>
                <span className="font-bold text-[#3F120C] block mt-0.5">
                  {db.store.horario}
                </span>
                <span className="text-[11px] font-normal text-[#5A2918] block mt-0.5">
                  Pão quentinho do café ao jantar
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[#7A4F38] block">
                  WhatsApp & Encomendas
                </span>
                <span className="font-bold text-[#3F120C] block mt-0.5">
                  {db.store.telefone}
                </span>
                <span className="text-[11px] font-normal text-[#5A2918] block mt-0.5">
                  Bolos, cestas e atendimento
                </span>
              </div>
            </div>
          </div>

          <div className="pt-1 grid grid-cols-2 gap-2.5">
            <a
              href="https://share.google/afDNBLnt3KhHAgnF8"
              target="_blank"
              rel="noreferrer"
              className="py-3 px-3.5 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-[0_10px_22px_rgba(210,5,6,0.24)] transition cursor-pointer"
            >
              <Navigation className="w-4 h-4" />
              <span>Traçar Rota</span>
            </a>

            <a
              href={`https://wa.me/55${db.store.telefone.replace(/\D/g, '')}?text=${encodeURIComponent(
                `Olá! Vim pelo aplicativo da ${db.store.nome}.`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="py-3 px-3.5 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-[#4E160F] text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-[#D80607]" />
              <span>Falar com a Padaria</span>
            </a>
          </div>
        </div>
      </div>

      {/* Atalhos para Páginas Dedicadas do Clube */}
      {onNavigatePage && (
        <div className="bg-[#FFFBF5] rounded-[24px] border border-[#ECCD99] divide-y divide-[#ECCD99] shadow-[0_10px_28px_rgba(181,4,4,0.06)] overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigatePage('avaliar-visita')}
            className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#FDF2E2]/70 transition cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
                <Star className="w-5 h-5" />
              </div>
              <div>
                <p className="font-display text-[13px] font-bold text-[#3F120C]">
                  Avaliar Visita à Padaria
                </p>
                <p className="text-[11px] font-normal text-[#5A2918]">
                  Dê sua nota de 1 a 5 estrelas para nosso atendimento
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#D80607] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage('como-chegar')}
            className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#FDF2E2]/70 transition cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <p className="font-display text-[13px] font-bold text-[#3F120C]">
                  Como Chegar e Horários
                </p>
                <p className="text-[11px] font-normal text-[#5A2918]">
                  {db.store.endereco}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#D80607] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onNavigatePage('ajuda')}
            className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#FDF2E2]/70 transition cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center shrink-0">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div>
                <p className="font-display text-[13px] font-bold text-[#3F120C]">
                  Ajuda, FAQ e Contato
                </p>
                <p className="text-[11px] font-normal text-[#5A2918]">
                  Dúvidas frequentes e WhatsApp {db.store.telefone}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#D80607] shrink-0" />
          </button>
        </div>
      )}

      {/* Ações de Conta e LGPD */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full px-4 py-3.5 rounded-full bg-[#FFFBF5] hover:bg-[#FDF2E2] border border-[#ECCD99] text-xs font-bold text-[#3F120C] flex items-center justify-center gap-2 shadow-2xs transition cursor-pointer"
        >
          <Settings className="w-4 h-4 text-[#D80607]" />
          Configurações, Privacidade & LGPD
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full px-4 py-3.5 rounded-full bg-red-50 hover:bg-red-100 border border-red-200 text-xs font-bold text-[#B50404] flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sair da Conta
        </button>
      </div>
    </div>
  );
};
