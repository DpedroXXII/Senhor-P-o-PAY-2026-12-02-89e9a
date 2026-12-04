import React, { useMemo, useState } from 'react';
import { Bell, BellRing, CheckCheck, Coins, Megaphone, AlertCircle, Settings } from 'lucide-react';
import type { AppDatabase, NotificationItem } from '../../domain/types';
import { formatDateBR, formatDateTimeBR } from '../../domain/loyaltyDomain';
import { PageHeader, UiCard, UiEmptyState, UiSegmentedControl } from '../ui';
import { marcarTodasNotificacoesLidas, saveDatabase } from '../../services/loyaltyService';
import {
  markAllNotificationsReadCloud,
  markNotificationReadCloud,
} from '../../services/cloudSyncService';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '../../utils/pushBridge';

interface NotificacoesPageProps {
  db: AppDatabase;
  accountId: string;
  onDbChange: (nextDb: AppDatabase) => void;
  onDbHydrate?: (nextDb: AppDatabase) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

type NotifFilter = 'all' | 'pontos' | 'campanhas' | 'avisos';

export const NotificacoesPage: React.FC<NotificacoesPageProps> = ({
  db,
  accountId,
  onDbChange,
  onDbHydrate,
  onBack,
  onOpenSettings,
}) => {
  const [filter, setFilter] = useState<NotifFilter>('all');
  const [browserPerm, setBrowserPerm] = useState(() =>
    getBrowserNotificationPermission()
  );

  const allNotifications = useMemo(() => {
    return db.notifications
      .filter((n) => n.accountId === accountId)
      .sort((a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime());
  }, [db.notifications, accountId]);

  const mapCategory = (cat: NotificationItem['category']): 'pontos' | 'campanhas' | 'avisos' => {
    if (cat === 'pontos' || cat === 'resgate') return 'pontos';
    if (cat === 'bonus') return 'campanhas';
    return 'avisos';
  };

  const filtered = useMemo(() => {
    if (filter === 'all') return allNotifications;
    return allNotifications.filter((n) => mapCategory(n.category) === filter);
  }, [allNotifications, filter]);

  const groupedByDate = useMemo(() => {
    const groups: Record<string, NotificationItem[]> = {};
    for (const item of filtered) {
      const dayLabel = formatDateBR(item.createdAtIso);
      if (!groups[dayLabel]) groups[dayLabel] = [];
      groups[dayLabel].push(item);
    }
    return Object.entries(groups);
  }, [filtered]);

  const unreadCount = allNotifications.filter((n) => !n.read).length;

  const handleMarkAllRead = () => {
    const next = marcarTodasNotificacoesLidas(db, accountId);
    (onDbHydrate || onDbChange)(next);
    void markAllNotificationsReadCloud();
  };

  const handleMarkOneRead = (notificationId: string) => {
    const next: AppDatabase = {
      ...db,
      notifications: db.notifications.map((n) =>
        n.notificationId === notificationId ? { ...n, read: true } : n
      ),
    };
    saveDatabase(next);
    (onDbHydrate || onDbChange)(next);
    void markNotificationReadCloud(notificationId);
  };

  const handleEnableBrowserAlerts = async () => {
    const perm = await requestBrowserNotificationPermission();
    setBrowserPerm(perm);
  };

  const getIcon = (category: NotificationItem['category']) => {
    const mapped = mapCategory(category);
    if (mapped === 'pontos') return <Coins className="w-4 h-4 text-emerald-700" />;
    if (mapped === 'campanhas') return <Megaphone className="w-4 h-4 text-[#D80607]" />;
    return <AlertCircle className="w-4 h-4 text-[#D80607]" />;
  };

  return (
    <div className="relative z-10 min-h-screen bg-transparent text-[#3F120C] flex flex-col">
      <PageHeader
        title="Notificações"
        subtitle={
          unreadCount > 0
            ? `${unreadCount} ${unreadCount === 1 ? 'não lida' : 'não lidas'}`
            : 'Tudo em dia'
        }
        onBack={onBack}
        rightAction={
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-9 h-9 rounded-full bg-[#FFF9F0] hover:bg-white text-[#3F120C] flex items-center justify-center transition-colors shadow-xs cursor-pointer"
            title="Preferências de notificações"
            aria-label="Preferências de notificações"
          >
            <Settings className="w-4 h-4 text-[#D80607]" />
          </button>
        }
      />

      <main className="flex-1 w-full max-w-lg lg:max-w-4xl mx-auto px-4 sm:px-6 pt-5 pb-14 space-y-5">
        {browserPerm === 'default' && (
          <div className="rounded-2xl bg-[#FFFBF5] border border-[#ECCD99] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] text-[#D80607] flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#3F120C]">
                  Receber alertas em tempo real neste aparelho
                </p>
                <p className="text-[11px] text-[#5A2918] truncate">
                  Avisos instantâneos quando ganhar Pontos Pão ou bônus.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleEnableBrowserAlerts()}
              className="px-3.5 py-2 rounded-full bg-[#D80607] text-white text-[11px] font-bold shrink-0 hover:brightness-105 cursor-pointer"
            >
              Ativar
            </button>
          </div>
        )}

        <UiSegmentedControl
          value={filter}
          onChange={setFilter}
          options={[
            { id: 'all', label: 'Todas', badge: unreadCount },
            { id: 'pontos', label: 'Pontos' },
            { id: 'campanhas', label: 'Campanhas' },
            { id: 'avisos', label: 'Avisos' },
          ]}
        />

        {unreadCount > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FFFBF5] border border-[#ECCD99] text-xs font-extrabold text-[#D80607] hover:bg-[#FDF2E2] transition cursor-pointer"
            >
              <CheckCheck className="w-4 h-4" />
              Marcar todas como lidas
            </button>
          </div>
        )}

        {groupedByDate.length === 0 ? (
          <UiEmptyState
            icon={<Bell className="w-6 h-6" />}
            title="Nenhuma notificação nesta categoria"
            description="Você receberá avisos sempre que ganhar pontos, tiver bônus ou pontos próximos do vencimento."
          />
        ) : (
          <div className="space-y-5">
            {groupedByDate.map(([dateLabel, items]) => (
              <div key={dateLabel} className="space-y-2.5">
                <div className="inline-flex items-center rounded-full bg-[#FFFBF5]/95 backdrop-blur-xs border border-[#ECCD99] px-3.5 py-1 shadow-2xs">
                  <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[#7A0404]">
                    {dateLabel}
                  </h2>
                </div>
                <div className="space-y-2.5">
                  {items.map((notif) => (
                    <button
                      key={notif.notificationId}
                      type="button"
                      onClick={() => !notif.read && handleMarkOneRead(notif.notificationId)}
                      className="w-full text-left cursor-pointer block"
                    >
                      <UiCard
                        className={`transition-all ${
                          !notif.read
                            ? 'border-[#D80607]/45 bg-[#FFFBF5] ring-1 ring-[#D80607]/15'
                            : 'bg-[#FFFBF5]/94 opacity-90'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#FDF2E2] border border-[#ECCD99] flex items-center justify-center shrink-0 mt-0.5">
                            {getIcon(notif.category)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-display text-sm font-extrabold text-[#3F120C] truncate">
                                {notif.title}
                              </h3>
                              {!notif.read && (
                                <span className="w-2.5 h-2.5 rounded-full bg-[#D80607] shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-[#5A2918] mt-1 leading-relaxed">
                              {notif.message}
                            </p>
                            <p className="text-[10px] font-semibold text-[#7A4F38] mt-1.5">
                              {formatDateTimeBR(notif.createdAtIso)}
                            </p>
                          </div>
                        </div>
                      </UiCard>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
