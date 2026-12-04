import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { AppDatabase } from '../../domain/types';
import { submitPublicDeletionRequestCloud } from '../../services/cloudSyncService';
import { PageHeader, UiCard } from '../ui';

export function ExcluirContaPage({
  db,
  onBack,
  onOpenPrivacy,
}: {
  db: AppDatabase;
  onBack: () => void;
  onOpenPrivacy: () => void;
}) {
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedProtocol, setSubmittedProtocol] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const cleanPhone = db.store.telefone.replace(/\D/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setErrorMsg('Informe o e-mail cadastrado na sua conta Senhor Pão PAY.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPublicDeletionRequestCloud({
        email: trimmed,
        reason: reason.trim() || undefined,
      });
      if (!res.ok || !res.data) {
        setErrorMsg(
          res.error || 'Não foi possível registrar a solicitação agora. Tente novamente.'
        );
        return;
      }
      setSubmittedProtocol(res.data.protocol);
      setEmail('');
      setReason('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Exclusão de Conta e Dados"
        subtitle={`${db.store.nome} · LGPD`}
        onBack={onBack}
      />

      <main className="w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        <UiCard className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#FFF0EC] border border-[#F5B8B0] text-[#D80607] flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-[#7A0404]">
                Como excluir sua conta no Senhor Pão PAY
              </h2>
              <p className="text-xs text-[#5A2918] mt-1 leading-relaxed">
                Em conformidade com a LGPD e as diretrizes da Google Play, você pode
                excluir sua conta e solicitar a remoção dos seus dados pessoais a
                qualquer momento.
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] p-3.5 space-y-2 text-xs text-[#5A2918]">
            <p className="font-extrabold text-[#7A0404]">Opção 1 — Direto no aplicativo (imediato):</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>Acesse sua conta no aplicativo <strong className="text-[#3F120C]">Senhor Pão PAY</strong>.</li>
              <li>Abra a aba <strong className="text-[#3F120C]">Perfil</strong> e toque em <strong className="text-[#3F120C]">Ajustes</strong>.</li>
              <li>Toque em <strong className="text-[#3F120C]">Excluir conta (LGPD)</strong> e confirme sua solicitação.</li>
            </ol>
          </div>

          <div className="rounded-2xl bg-[#FFF4CC] border border-[#EBC04D] p-3.5 space-y-1.5 text-xs text-[#5A2918]">
            <p className="font-extrabold text-[#7A0404]">O que é excluído vs. retido:</p>
            <p>
              <strong className="text-[#3F120C]">Excluídos permanentemente:</strong> nome completo, e-mail,
              telefone, foto de perfil, credenciais de acesso e saldo remanescente
              de Pontos Pão e cupons ativos.
            </p>
            <p>
              <strong className="text-[#3F120C]">Retidos de forma anonimizada:</strong> registros fiscais de
              compras e trilha de auditoria exigidos por obrigação legal/tributária
              (mantidos sem identificação pessoal pelo prazo legal).
            </p>
          </div>
        </UiCard>

        <UiCard className="space-y-4">
          <div>
            <h3 className="font-display text-sm font-extrabold text-[#7A0404]">
              Opção 2 — Solicitar exclusão pela web
            </h3>
            <p className="text-xs text-[#5A2918] mt-0.5">
              Caso não tenha mais acesso ao aplicativo, informe o e-mail da sua conta
              para registrarmos o pedido de exclusão em até 7 dias úteis.
            </p>
          </div>

          {submittedProtocol ? (
            <div
              role="status"
              className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2 text-xs text-emerald-900"
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Solicitação registrada com sucesso
              </div>
              <p>
                Protocolo: <strong className="font-mono">{submittedProtocol}</strong>
              </p>
              <p>
                Nossa equipe da {db.store.nome} processará a remoção definitiva dos
                seus dados pessoais e enviará a confirmação para o e-mail informado.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label
                  htmlFor="del-email"
                  className="block text-xs font-bold text-[#5A2918] mb-1"
                >
                  E-mail cadastrado
                </label>
                <input
                  id="del-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-sm text-[#3F120C] placeholder-[#9E6E52] focus:outline-none focus:border-[#D80607] focus:bg-white"
                />
              </div>

              <div>
                <label
                  htmlFor="del-reason"
                  className="block text-xs font-bold text-[#5A2918] mb-1"
                >
                  Motivo (opcional)
                </label>
                <textarea
                  id="del-reason"
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Conte se desejar por que está encerrando sua conta"
                  className="w-full p-3 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] text-xs text-[#3F120C] placeholder-[#9E6E52] focus:outline-none focus:border-[#D80607] focus:bg-white"
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-[0_10px_24px_rgba(210,5,6,0.26)]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Registrando pedido...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Solicitar exclusão da conta</span>
                  </>
                )}
              </button>
            </form>
          )}
        </UiCard>

        <UiCard className="space-y-2.5 text-xs text-[#5A2918]">
          <p className="font-extrabold text-[#7A0404]">Controlador de Dados (LGPD)</p>
          <p>
            <strong className="text-[#3F120C]">{db.store.nome}</strong> · CNPJ {db.store.cnpj}
            <br />
            {db.store.endereco}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {cleanPhone && (
              <a
                href={`https://wa.me/55${cleanPhone}`}
                target="_blank"
                rel="noreferrer"
                className="px-4 h-9 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#3F120C] font-bold inline-flex items-center gap-1.5 hover:border-[#D80607] transition"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#D80607]" />
                Atendimento WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="px-4 h-9 rounded-full bg-[#FDF2E2] border border-[#ECCD99] text-[#3F120C] font-bold hover:border-[#D80607] transition cursor-pointer"
            >
              Ver Política de Privacidade
            </button>
          </div>
        </UiCard>
      </main>
    </div>
  );
}
