import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  sendAdmin2faEmailCodeCloud,
  setupAdmin2faCloud,
  verifyAdmin2faCloud,
} from '../services/cloudSyncService';
import type { AppDatabase, StaffUser } from '../domain/types';

interface Admin2faChallengeProps {
  pending2faToken?: string;
  needsEnrollment: boolean;
  maskedEmail: string;
  staffName?: string;
  onVerified: (result: {
    sessionToken: string;
    staff: StaffUser;
    db: AppDatabase;
  }) => void;
  onCancel: () => void;
}

export const Admin2faChallenge: React.FC<Admin2faChallengeProps> = ({
  pending2faToken,
  needsEnrollment,
  maskedEmail,
  staffName,
  onVerified,
  onCancel,
}) => {
  const [method, setMethod] = useState<'totp' | 'email' | 'recovery'>('totp');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpauthUri: string;
    maskedEmail: string;
  } | null>(null);
  const [loadingSetup, setLoadingSetup] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [emailSentInfo, setEmailSentInfo] = useState<{
    maskedEmail: string;
    devPreviewCode?: string;
  } | null>(null);
  const [sendingEmail, setSendingEmail] = useState(false);

  const [backupRecoveryCodes, setBackupRecoveryCodes] = useState<string[] | null>(null);
  const [verifiedPayload, setVerifiedPayload] = useState<{
    sessionToken: string;
    staff: StaffUser;
    db: AppDatabase;
  } | null>(null);

  useEffect(() => {
    if (!needsEnrollment) return;
    let active = true;
    setLoadingSetup(true);
    void setupAdmin2faCloud(pending2faToken).then((res) => {
      if (!active) return;
      setLoadingSetup(false);
      if (res.ok && res.data) {
        setSetupData({
          secret: res.data.secret,
          otpauthUri: res.data.otpauthUri,
          maskedEmail: res.data.maskedEmail,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [needsEnrollment, pending2faToken]);

  const handleLoadSetupManual = async () => {
    setError(null);
    setLoadingSetup(true);
    const res = await setupAdmin2faCloud(pending2faToken);
    setLoadingSetup(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'Não foi possível gerar o QR Code do autenticador.');
      return;
    }
    setSetupData({
      secret: res.data.secret,
      otpauthUri: res.data.otpauthUri,
      maskedEmail: res.data.maskedEmail,
    });
  };

  const handleSendEmailCode = async () => {
    setError(null);
    setSendingEmail(true);
    const res = await sendAdmin2faEmailCodeCloud(pending2faToken);
    setSendingEmail(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'Não foi possível enviar o código por e-mail.');
      return;
    }
    setEmailSentInfo({
      maskedEmail: res.data.maskedEmail,
      devPreviewCode: res.data.devPreviewCode,
    });
  };

  const handleCopySecret = async () => {
    if (!setupData?.secret) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setCopiedSecret(true);
      window.setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await verifyAdmin2faCloud(
      { code: code.trim(), method },
      pending2faToken
    );
    setBusy(false);

    if (!res.ok || !res.data) {
      setError(res.error || 'Código inválido. Verifique e tente novamente.');
      return;
    }

    const payload = {
      sessionToken: res.data.sessionToken,
      staff: res.data.staff,
      db: res.data.db,
    };

    if (res.data.recoveryCodes && res.data.recoveryCodes.length > 0) {
      setBackupRecoveryCodes(res.data.recoveryCodes);
      setVerifiedPayload(payload);
      return;
    }

    onVerified(payload);
  };

  if (backupRecoveryCodes && verifiedPayload) {
    return (
      <div className="rounded-3xl bg-white border border-amber-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-stone-900">
              Autenticação em 2 etapas ativada!
            </h3>
            <p className="text-xs text-stone-500">
              Guarde estes códigos de recuperação em local seguro. Cada código só funciona uma vez.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 bg-stone-50 border border-stone-200 rounded-2xl p-3 font-mono text-xs text-stone-800">
          {backupRecoveryCodes.map((rc) => (
            <div
              key={rc}
              className="px-2.5 py-1.5 rounded-xl bg-white border border-stone-200 text-center font-semibold tracking-wider"
            >
              {rc}
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onVerified(verifiedPayload)}
          className="w-full py-3 rounded-2xl bg-[#5D2B0D] text-white font-semibold text-sm hover:bg-[#4A2511] transition-colors"
        >
          Já salvei meus códigos — Entrar no Painel
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-3xl bg-white border border-stone-200 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div>
          <p className="text-[11px] uppercase tracking-wider font-semibold text-amber-800">
            Segurança Administrativa
          </p>
          <h3 className="text-base font-bold text-stone-900">
            Verificação em 2 etapas obrigatória
          </h3>
          <p className="text-xs text-stone-500 mt-0.5">
            {staffName ? `Olá, ${staffName}. ` : ''}
            Confirme sua identidade para liberar o painel da loja ({maskedEmail}).
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5 bg-stone-100 p-1 rounded-2xl">
        <button
          type="button"
          onClick={() => {
            setMethod('totp');
            setError(null);
            setCode('');
          }}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
            method === 'totp'
              ? 'bg-white text-[#5D2B0D] shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          Autenticador
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod('email');
            setError(null);
            setCode('');
          }}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
            method === 'email'
              ? 'bg-white text-[#5D2B0D] shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          E-mail
        </button>
        <button
          type="button"
          onClick={() => {
            setMethod('recovery');
            setError(null);
            setCode('');
          }}
          className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold transition-all ${
            method === 'recovery'
              ? 'bg-white text-[#5D2B0D] shadow-sm'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          Reserva
        </button>
      </div>

      {method === 'totp' && (
        <div className="space-y-3">
          {needsEnrollment && (
            <div className="rounded-2xl bg-[#FFFDF9] border border-amber-200/80 p-3.5 space-y-3">
              <p className="text-xs font-medium text-stone-700">
                Escaneie este QR Code no <strong>Google Authenticator</strong>,{' '}
                <strong>Authy</strong> ou gerenciador de senhas, e digite o código gerado abaixo:
              </p>

              {loadingSetup ? (
                <div className="flex items-center justify-center py-6 text-stone-500 text-xs gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Gerando chave 2FA segura...
                </div>
              ) : setupData ? (
                <div className="flex flex-col items-center gap-2.5">
                  <div className="p-2.5 bg-white rounded-2xl border border-stone-200">
                    <QRCodeSVG value={setupData.otpauthUri} size={148} />
                  </div>
                  <button
                    type="button"
                    onClick={handleCopySecret}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-[11px] font-mono text-stone-700 transition-colors"
                  >
                    {copiedSecret ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Chave copiada!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Chave manual: {setupData.secret.slice(0, 8)}...
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleLoadSetupManual}
                  className="text-xs font-semibold text-[#5D2B0D] underline"
                >
                  Gerar QR Code do autenticador
                </button>
              )}
            </div>
          )}

          {!needsEnrollment && (
            <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-2xl p-3">
              Abra seu app autenticador e informe o código de 6 dígitos para{' '}
              <strong>Senhor Pão PAY Admin</strong>.
            </p>
          )}
        </div>
      )}

      {method === 'email' && (
        <div className="rounded-2xl bg-stone-50 border border-stone-200 p-3.5 space-y-2.5">
          <p className="text-xs text-stone-600">
            Enviaremos um código único de 6 dígitos para <strong>{maskedEmail}</strong>.
          </p>
          <button
            type="button"
            disabled={sendingEmail}
            onClick={handleSendEmailCode}
            className="w-full py-2.5 rounded-xl bg-white border border-stone-300 hover:bg-stone-100 text-xs font-semibold text-[#5D2B0D] flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {sendingEmail ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Enviando código...
              </>
            ) : (
              <>
                <Mail className="w-3.5 h-3.5" />
                {emailSentInfo ? 'Reenviar código por e-mail' : 'Enviar código por e-mail'}
              </>
            )}
          </button>
          {emailSentInfo && (
            <p className="text-[11px] text-emerald-700 font-medium">
              Código enviado para {emailSentInfo.maskedEmail}.
              {emailSentInfo.devPreviewCode
                ? ` (Ambiente local: ${emailSentInfo.devPreviewCode})`
                : ''}
            </p>
          )}
        </div>
      )}

      {method === 'recovery' && (
        <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-2xl p-3">
          Informe um dos códigos de recuperação de 8 caracteres gerados quando você ativou o autenticador.
        </p>
      )}

      <form onSubmit={handleVerifySubmit} className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-stone-700 mb-1">
            {method === 'recovery' ? 'Código de recuperação' : 'Código de 6 dígitos'}
          </label>
          <input
            type="text"
            inputMode={method === 'recovery' ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder={method === 'recovery' ? 'EX: A1B2C3D4' : '000000'}
            maxLength={method === 'recovery' ? 16 : 6}
            className="w-full px-4 py-3 rounded-2xl border border-stone-300 bg-white text-center text-lg font-mono tracking-[0.35em] text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#5D2B0D]/25 focus:border-[#5D2B0D]"
          />
        </div>

        {error && (
          <div className="rounded-2xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-3 rounded-2xl border border-stone-200 text-xs font-semibold text-stone-600 hover:bg-stone-50"
          >
            Voltar
          </button>
          <button
            type="submit"
            disabled={busy || !code.trim()}
            className="flex-1 py-3 rounded-2xl bg-[#5D2B0D] text-white text-sm font-semibold hover:bg-[#4A2511] disabled:opacity-60 flex items-center justify-center gap-2 transition-colors"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Validando...
              </>
            ) : (
              'Confirmar e acessar'
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
