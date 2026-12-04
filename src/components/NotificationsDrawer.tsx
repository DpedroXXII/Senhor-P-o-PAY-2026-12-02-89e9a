import React from 'react';
import { X, Bell, CheckCheck, Sparkles, Gift, RotateCcw, ArrowUpRight } from 'lucide-react';
import type { NotificationItem } from '../domain/types';
import { formatDateTimeBR } from '../domain/loyaltyDomain';

interface NotificationsDrawerProps {
  isOpen: boolean;
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onViewAllPage?: () => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  isOpen,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onViewAllPage,
}) => {
  if (!isOpen) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  const getIcon = (category: NotificationItem['category']) => {
    switch (category) {
      case 'pontos':
        return <Sparkles className="w-4 h-4 text-emerald-600" />;
      case 'bonus':
        return <Gift className="w-4 h-4 text-[#B50404]" />;
      case 'resgate':
        return <RotateCcw className="w-4 h-4 text-[#D80607]" />;
      default:
        return <Bell className="w-4 h-4 text-[#D80607]" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#3F120C]/55 backdrop-blur-xs flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FFF6E8] h-full shadow-2xl flex flex-col border-l border-[#ECCD99]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 bg-gradient-to-r from-[#EC0908] via-[#CD0506] to-[#9E0303] text-white border-b-2 border-[#FFD100] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#FFF9F0] text-[#D80607] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm font-extrabold text-white truncate">Notificações</h3>
              <p className="text-[11px] text-[#FFF4CC]">
                {unreadCount > 0 ? `${unreadCount} não lida(s)` : 'Tudo em dia'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onViewAllPage && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewAllPage();
                }}
                className="px-3 py-1.5 rounded-full bg-[#FFF9F0] hover:bg-white text-[11px] font-extrabold text-[#3F120C] flex items-center gap-1 cursor-pointer"
              >
                Ver todas
                <ArrowUpRight className="w-3.5 h-3.5 text-[#D80607]" />
              </button>
            )}
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Ler todas
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar notificações"
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="text-center py-12 text-xs text-[#5A2918]">
              Nenhuma notificação por enquanto.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.notificationId}
                onClick={() => onMarkRead(n.notificationId)}
                className={`p-3.5 rounded-[22px] border transition cursor-pointer ${
                  n.read
                    ? 'bg-[#FFFBF5]/80 border-[#ECCD99] text-[#5A2918]'
                    : 'bg-[#FFFBF5] border-[#D80607]/40 shadow-[0_8px_20px_rgba(181,4,4,0.08)] text-[#3F120C]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] shrink-0 mt-0.5">
                    {getIcon(n.category)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-xs font-extrabold">{n.title}</h4>
                      {!n.read && (
                        <span className="w-2 h-2 rounded-full bg-[#D80607] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs mt-1 leading-relaxed">{n.message}</p>
                    <span className="block text-[10px] opacity-75 mt-1.5">
                      {formatDateTimeBR(n.createdAtIso)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
