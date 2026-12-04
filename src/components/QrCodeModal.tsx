import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Barcode, Ticket, X } from 'lucide-react';
import type { AppDatabase, Member } from '../domain/types';
import { BarcodeSVG, DynamicMemberQr } from './BrandAssets';
import { UiCountdown } from './ui';

export function QrCodeModal({
  open,
  db,
  member,
  onClose,
  onOpenPontosNoCaixa,
}: {
  open: boolean;
  db: AppDatabase;
  member: Member;
  onClose: () => void;
  onOpenPontosNoCaixa?: () => void;
}) {
  const activeReservations = db.reservations.filter(
    (r) => r.memberId === member.memberId && r.status === 'ativa'
  );
  const activeVoucher = activeReservations[0] || null;
  const [mode, setMode] = useState<'voucher' | 'card'>(activeVoucher ? 'voucher' : 'card');

  useEffect(() => {
    if (open) {
      setMode(activeVoucher ? 'voucher' : 'card');
    }
  }, [open, activeVoucher?.reservationId]);

  if (!open) return null;

  const showingVoucher = mode === 'voucher' && activeVoucher !== null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Meu Código de Barras no caixa"
      className="fixed inset-0 z-[100] bg-[#3F120C]/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-[30px] bg-[#FFFBF5] border border-[#ECCD99] overflow-hidden shadow-[0_24px_60px_rgba(181,4,4,0.22)] animate-modal-pop text-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Faixa superior Vermelho Oficial + Amarelo Ouro */}
        <div className="bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] px-5 py-3.5 border-b-2 border-[#FFD100] flex items-center justify-between text-white">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-white text-xs font-extrabold">
            {showingVoucher ? <Ticket className="w-3.5 h-3.5 text-[#FFD100]" /> : <Barcode className="w-3.5 h-3.5 text-[#FFD100]" />}
            {showingVoucher ? 'Cupom único no caixa' : 'Passe de balcão'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Código de Barras"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <h2 className="font-display text-xl font-extrabold text-[#3F120C]">
              {member.nome}
            </h2>
            <p className="text-xs font-medium text-[#5A2918] mt-0.5">
              {showingVoucher
                ? `Mostre este código único ao atendente para validar seu desconto (${activeVoucher.pointsReserved} pts)`
                : `Mostre ao atendente da ${db.store.nome} para pontuar ou usar desconto`}
            </p>
          </div>

          {activeVoucher && (
            <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-full bg-[#FDF2E2] border border-[#ECCD99]">
              <button
                type="button"
                onClick={() => setMode('voucher')}
                className={`py-2 px-2.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  showingVoucher
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-xs'
                    : 'text-[#4E160F] hover:text-[#D80607]'
                }`}
              >
                Cupom ({activeVoucher.code})
              </button>
              <button
                type="button"
                onClick={() => setMode('card')}
                className={`py-2 px-2.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  !showingVoucher
                    ? 'bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] text-white shadow-xs'
                    : 'text-[#4E160F] hover:text-[#D80607]'
                }`}
              >
                Cartão ({member.codigoCartao})
              </button>
            </div>
          )}

          {showingVoucher ? (
            <div className="flex flex-col items-center gap-2.5 w-full">
              <div className="relative w-full px-4 py-4 bg-white rounded-2xl border border-[#ECCD99] shadow-xs flex justify-center">
                <span className="pointer-events-none absolute top-2 left-2 w-4 h-4 border-t-[3px] border-l-[3px] border-[#D80607] rounded-tl-md" />
                <span className="pointer-events-none absolute top-2 right-2 w-4 h-4 border-t-[3px] border-r-[3px] border-[#D80607] rounded-tr-md" />
                <span className="pointer-events-none absolute bottom-2 left-2 w-4 h-4 border-b-[3px] border-l-[3px] border-[#D80607] rounded-bl-md" />
                <span className="pointer-events-none absolute bottom-2 right-2 w-4 h-4 border-b-[3px] border-r-[3px] border-[#D80607] rounded-br-md" />
                <BarcodeSVG value={activeVoucher.code} height={88} fgColor="#000000" bgColor="#FFFFFF" />
              </div>
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold">
                <UiCountdown
                  targetIso={activeVoucher.expiresAtIso}
                  nowOverrideIso={db.appConfig.simulatedNowIso}
                  prefix="Uso único • Expira em "
                />
              </span>
            </div>
          ) : (
            <DynamicMemberQr
              memberId={member.memberId}
              codigoCartao={member.codigoCartao}
              windowSeconds={db.programRules.qrDinamicoSegundos}
              size={172}
            />
          )}

          {onOpenPontosNoCaixa && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPontosNoCaixa();
              }}
              className="w-full h-12 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[0_10px_24px_rgba(210,5,6,0.26)] cursor-pointer"
            >
              <span>Simular desconto e usar pontos no caixa</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
