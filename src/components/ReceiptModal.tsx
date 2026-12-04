import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCircle2, Share2, Star, X } from 'lucide-react';
import { formatBRL, formatDateTimeBR } from '../domain/loyaltyDomain';
import type { AppDatabase, LedgerEntry } from '../domain/types';

export function ReceiptModal({
  db,
  entry,
  onClose,
  onRateVisit,
}: {
  db: AppDatabase;
  entry: LedgerEntry | null;
  onClose: () => void;
  onRateVisit?: (entry: LedgerEntry) => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!entry) return null;

  const isPositive = entry.pointsDelta >= 0;
  const code = entry.cupomFiscal || entry.reservationId || entry.entryId;

  const handleShare = () => {
    const text = `Comprovante ${db.store.nome} (${code}) — ${entry.title}: ${
      isPositive ? '+' : ''
    }${entry.pointsDelta} pts em ${formatDateTimeBR(entry.createdAtIso)}.`;
    if (navigator.share) {
      navigator.share({ title: db.store.nome, text }).catch(() => {
        navigator.clipboard?.writeText(text).catch(() => {});
      });
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Comprovante ${code}`}
      className="fixed inset-0 z-[100] bg-[#3F120C]/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-t-[32px] sm:rounded-[32px] bg-[#FFFBF5] border border-[#ECCD99] overflow-hidden shadow-[0_24px_60px_rgba(181,4,4,0.22)] animate-modal-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] px-5 py-3.5 border-b-2 border-[#FFD100] flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-full bg-white/15 border border-white/20 text-white text-[10px] font-extrabold uppercase tracking-wider">
              COMPROVANTE
            </span>
            <span className="font-mono text-xs font-bold text-[#FFF4CC]">
              {code}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar comprovante"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] text-[#D80607] flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h2 className="mt-3 font-display text-lg font-extrabold text-[#3F120C] tracking-tight">
              {entry.title}
            </h2>
            <p className="text-xs font-medium text-[#5A2918] mt-1">
              {entry.description}
            </p>

            <span
              className={`mt-3 px-4 py-1.5 rounded-full text-sm font-extrabold tabular-nums ${
                isPositive
                  ? 'bg-[#047857] text-white'
                  : 'bg-[#3F120C] text-white'
              }`}
            >
              {isPositive ? '+' : ''}
              {entry.pointsDelta} pontos
            </span>
          </div>

          <div className="mt-5 rounded-2xl bg-[#FDF2E2] border border-[#ECCD99] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-[#5A2918]">Loja</span>
              <span className="font-extrabold text-[#3F120C]">{db.store.nome}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-[#5A2918]">Data & Horário</span>
              <span className="font-bold text-[#3F120C]">
                {formatDateTimeBR(entry.createdAtIso)}
              </span>
            </div>
            {typeof entry.purchaseTotalReais === 'number' && (
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[#5A2918]">Total da compra</span>
                <span className="font-extrabold text-[#3F120C]">
                  {formatBRL(entry.purchaseTotalReais)}
                </span>
              </div>
            )}
            {typeof entry.cashPaidReais === 'number' && (
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[#5A2918]">Pago em dinheiro</span>
                <span className="font-bold text-[#3F120C]">
                  {formatBRL(entry.cashPaidReais)}
                </span>
              </div>
            )}
            {typeof entry.pointsPaidReais === 'number' && entry.pointsPaidReais > 0 && (
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[#5A2918]">Desconto em pontos</span>
                <span className="font-bold text-[#047857]">
                  -{formatBRL(entry.pointsPaidReais)}
                </span>
              </div>
            )}
            {entry.attendantName && (
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-[#5A2918]">Atendente</span>
                <span className="font-bold text-[#3F120C]">{entry.attendantName}</span>
              </div>
            )}
          </div>

          {onRateVisit && (entry.type === 'acumulo' || entry.type === 'resgate') && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRateVisit(entry);
              }}
              className="mt-3 w-full h-10 rounded-full bg-gradient-to-b from-[#FFF4CC] to-[#FCE08B] hover:brightness-95 border border-[#EBC04D] text-[#9E0303] text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Star className="w-3.5 h-3.5 fill-[#FFD100] text-[#B50404]" />
              Avaliar esta visita à padaria
            </button>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FCE6C8] border border-[#ECCD99] text-xs font-extrabold text-[#4E160F] cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="h-11 rounded-full bg-gradient-to-b from-[#EC0908] via-[#D20506] to-[#A30303] border border-[#B50404] hover:brightness-105 text-xs font-extrabold text-white inline-flex items-center justify-center gap-1.5 shadow-[0_8px_18px_rgba(210,5,6,0.22)] cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
              {copied ? 'Copiado' : 'Compartilhar'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
