import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppDatabase, AppTab, LedgerEntry, StaffUser } from './domain/types';
import {
  getEffectiveNow,
  saldoDoMembro,
} from './domain/loyaltyDomain';
import {
  atualizarAppConfig,
  loadDatabase,
  marcarTodasNotificacoesLidas,
  resetSeedData,
  saveDatabase,
} from './services/loyaltyService';
import {
  fetchCloudBootstrap,
  getStoredRefreshToken,
  logoutCloud,
  markAllNotificationsReadCloud,
  markNotificationReadCloud,
  refreshSessionCloud,
  registerPushTokenCloud,
  resetDemoCloud,
  subscribeNotificationStream,
  syncStateToCloud,
  unregisterPushTokenCloud,
  verifyBiometricSessionCloud,
} from './services/cloudSyncService';
import { useRoute } from './navigation/useRoute';
import {
  configureNativeStatusBar,
  subscribeAndroidBackButton,
} from './utils/androidBridge';
import {
  clearRegisteredNativePushToken,
  initNativePushNotifications,
  isNotificationAllowedByPrefs,
  showBrowserNotification,
} from './utils/pushBridge';

import { AppShell } from './components/AppShell';
import { BakeryPageBackground } from './components/BrandAssets';
import { AppSplashScreen } from './components/AppSplashScreen';
import { BiometricGateScreen } from './components/BiometricGateScreen';
import { OnboardingView } from './components/OnboardingView';
import { AuthView } from './components/AuthView';
import {
  readPersistedSession,
  writePersistedSession,
} from './utils/authFlowHelpers';
import {
  maskEmailForBiometricCard,
  readBiometricPrefs,
  shouldShowBiometricGate,
  writeBiometricPrefs,
} from './utils/biometricHelpers';
import { CarteiraView } from './components/CarteiraView';
import { ResgatarView } from './components/ResgatarView';
import { PerfilView } from './components/PerfilView';
import { SettingsView } from './components/SettingsView';
import { QrCodeModal } from './components/QrCodeModal';
import { ReceiptModal } from './components/ReceiptModal';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { StaffModeView } from './components/StaffModeView';
import { AdminPanelView } from './components/AdminPanelView';
import {
  ForceUpdateScreen,
  ForbiddenScreen,
  MaintenanceScreen,
  NotFoundScreen,
  OfflineBanner,
  OfflineFullScreen,
  AppErrorBoundary,
  SessionExpiredScreen,
} from './components/SpecialStates';

import { PontosNoCaixaPage } from './components/pages/PontosNoCaixaPage';
import { IndicacaoPage } from './components/pages/IndicacaoPage';
import { PontosVencerPage } from './components/pages/PontosVencerPage';
import { DocumentosLegaisPage } from './components/pages/DocumentosLegaisPage';
import { NotificacoesPage } from './components/pages/NotificacoesPage';
import { AjudaContatoPage } from './components/pages/AjudaContatoPage';
import { ComoChegarPage } from './components/pages/ComoChegarPage';
import { AvaliarVisitaPage } from './components/pages/AvaliarVisitaPage';
import { ExcluirContaPage } from './components/pages/ExcluirContaPage';
import { APP_CONFIG } from './config/env';

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());

  const [currentAccountId, setCurrentAccountId] = useState<string | null>(() => {
    const saved = readPersistedSession();
    if (!saved) return null;
    const exists = db.accounts.some(
      (a) => a.accountId === saved.accountId && !a.excluida
    );
    return exists ? saved.accountId : null;
  });

  const [activeMemberId, setActiveMemberId] = useState<string | null>(() => {
    const saved = readPersistedSession();
    if (!saved) return null;
    const holder = db.members.find(
      (m) =>
        m.accountId === saved.accountId &&
        m.memberId === saved.memberId &&
        m.isTitular &&
        !m.removido
    );
    return holder?.memberId || null;
  });

  const [activeStaffSession, setActiveStaffSession] = useState<StaffUser | null>(null);
  const [staffWorkspace, setStaffWorkspace] = useState<'admin' | 'cashier'>('admin');

  const [activeTab, setActiveTabState] = useState<AppTab>(() => {
    try {
      const saved = localStorage.getItem('senhor_pao_active_tab');
      if (
        saved === 'carteira' ||
        saved === 'resgatar' ||
        saved === 'historico' ||
        saved === 'perfil' ||
        saved === 'configuracoes'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'carteira';
  });

  const TAB_ORDER: Record<AppTab, number> = {
    resgatar: 0,
    historico: 0,
    carteira: 1,
    perfil: 2,
    configuracoes: 3,
  };

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [tabDirection, setTabDirection] = useState<number>(1);
  const prevTabRef = useRef<AppTab>(activeTab);

  const setActiveTab = (tab: AppTab) => {
    const prevOrder = TAB_ORDER[prevTabRef.current] ?? 1;
    const nextOrder = TAB_ORDER[tab] ?? 1;
    if (nextOrder !== prevOrder) {
      setTabDirection(nextOrder > prevOrder ? 1 : -1);
    }
    prevTabRef.current = tab;
    setActiveTabState(tab);
    try {
      localStorage.setItem('senhor_pao_active_tab', tab);
    } catch {
      // ignore storage errors
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<LedgerEntry | null>(null);
  const [ratingCupom, setRatingCupom] = useState<string | undefined>(undefined);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);

  const { route, params, push, back, replace, clear } = useRoute();

  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const search = new URLSearchParams(window.location.search);
    if (search.get('autostart') === '1') return false;
    return true;
  });

  const [biometricStepResolved, setBiometricStepResolved] = useState<boolean>(
    () => {
      if (typeof window === 'undefined') return true;
      const search = new URLSearchParams(window.location.search);
      if (search.get('autostart') === '1') return true;
      return !readBiometricPrefs().enabled;
    }
  );

  const isDirectSystemRoute =
    route === 'nao-encontrada' ||
    route === 'offline' ||
    route === 'sem-permissao' ||
    route === 'privacidade' ||
    route === 'termos' ||
    route === 'regulamento' ||
    route === 'excluir-conta';

  const handleDbHydrate = useCallback((nextDb: AppDatabase) => {
    saveDatabase(nextDb);
    setDb(nextDb);
  }, []);

  const handleDbChange = (nextDb: AppDatabase) => {
    saveDatabase(nextDb);
    setDb(nextDb);
    void syncStateToCloud(nextDb);
  };

  const handleStaffLogout = useCallback(() => {
    void logoutCloud();
    clear();
    writePersistedSession(null);
    setActiveStaffSession(null);
    setCurrentAccountId(null);
    setActiveMemberId(null);
  }, [clear]);

  useEffect(() => {
    let active = true;
    let inFlight = false;

    const syncFromCloud = () => {
      if (!active || inFlight) return;
      inFlight = true;
      void fetchCloudBootstrap()
        .then((res) => {
          if (!active || !res.ok || !res.data) return;
          if (res.data.authenticated && res.data.db) {
            saveDatabase(res.data.db);
            setDb(res.data.db);
            const authInfo = res.data.auth;
            if (
              authInfo &&
              (authInfo.role === 'admin' ||
                authInfo.role === 'gerente' ||
                authInfo.role === 'atendente')
            ) {
              const staffRole = authInfo.role;
              setActiveStaffSession((prev) => {
                if (prev) return prev;
                const matched = authInfo.staffId
                  ? res.data!.db!.staff.find(
                      (s) => s.staffId === authInfo.staffId
                    )
                  : undefined;
                return (
                  matched || {
                    staffId: authInfo.staffId || authInfo.email || 'staff-session',
                    storeId: res.data!.db!.store.storeId,
                    nome: authInfo.email || 'Equipe Senhor Pão',
                    login: authInfo.email || staffRole,
                    senha: '',
                    role: staffRole,
                    ativo: true,
                    criadoEmIso: new Date().toISOString(),
                  }
                );
              });
              setStaffWorkspace((prev) =>
                staffRole === 'atendente' ? 'cashier' : prev
              );
            }
            return;
          }
          if (!res.data.authenticated && getStoredRefreshToken()) {
            void refreshSessionCloud().then((refreshed) => {
              if (!active || !refreshed.ok || !refreshed.data?.db) return;
              saveDatabase(refreshed.data.db);
              setDb(refreshed.data.db);
              if (refreshed.data.kind === 'cliente' && refreshed.data.accountId) {
                setCurrentAccountId(refreshed.data.accountId);
                if (refreshed.data.memberId) {
                  setActiveMemberId(refreshed.data.memberId);
                }
              }
            });
          }
          setDb((prev) => {
            const merged: AppDatabase = {
              ...prev,
              store: res.data!.store,
              programRules: res.data!.programRules,
              appConfig: {
                ...prev.appConfig,
                maintenanceMode: res.data!.appConfig.maintenanceMode,
                forceUpdate: res.data!.appConfig.forceUpdate,
                simulatedNowIso: res.data!.appConfig.simulatedNowIso,
              },
            };
            saveDatabase(merged);
            return merged;
          });
        })
        .finally(() => {
          inFlight = false;
        });
    };

    syncFromCloud();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncFromCloud();
      }
    };

    window.addEventListener('focus', syncFromCloud);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncFromCloud();
      }
    }, 20_000);

    return () => {
      active = false;
      window.removeEventListener('focus', syncFromCloud);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    configureNativeStatusBar();
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Registro automático de Push Notifications (FCM) no Android/iOS quando o cliente está logado
  useEffect(() => {
    if (!currentAccountId) return;
    let cleanup: (() => void) | undefined;
    let cancelled = false;

    void initNativePushNotifications({
      onTokenRegistered: async (token, platform) => {
        if (cancelled) return;
        await registerPushTokenCloud(token, platform);
      },
      onForegroundNotification: () => {
        void fetchCloudBootstrap().then((res) => {
          if (!cancelled && res.ok && res.data?.authenticated && res.data.db) {
            saveDatabase(res.data.db);
            setDb(res.data.db);
          }
        });
      },
      onNotificationTapped: () => {
        push('notificacoes');
      },
    }).then((dispose) => {
      if (cancelled) {
        dispose();
      } else {
        cleanup = dispose;
      }
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [currentAccountId, push]);

  // Stream SSE em tempo real para notificações na Web / PWA / Android WebView
  useEffect(() => {
    if (!currentAccountId) return;
    const unsubscribe = subscribeNotificationStream((notif) => {
      let shouldNotifyUser = false;
      setDb((prev) => {
        const alreadyExists = prev.notifications.some(
          (n) => n.notificationId === notif.notificationId
        );
        if (alreadyExists) return prev;
        const acc = prev.accounts.find((a) => a.accountId === currentAccountId);
        shouldNotifyUser = acc
          ? isNotificationAllowedByPrefs(notif.category, acc.notificacoes)
          : true;
        const next: AppDatabase = {
          ...prev,
          notifications: [notif, ...prev.notifications],
        };
        saveDatabase(next);
        return next;
      });
      if (shouldNotifyUser) {
        void showBrowserNotification({
          title: notif.title,
          body: notif.message,
          data: { notificationId: notif.notificationId },
        });
      }
    });
    return () => {
      unsubscribe();
    };
  }, [currentAccountId]);

  // Sincronização em tempo real entre abas
  useEffect(() => {
    const handleStorage = () => {
      setDb(loadDatabase());
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Rolar suavemente para o topo ao trocar de rota empilhada
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [route]);

  // Tratamento do botão Voltar do Android WebView
  useEffect(() => {
    return subscribeAndroidBackButton(
      () => ({
        qrModalOpen: isQrModalOpen,
        hasSelectedTransaction: selectedReceipt !== null,
        hasOpenPage: route !== null || isNotificationsOpen,
        activeTab: isSettingsOpen ? 'configuracoes' : activeTab,
      }),
      {
        onCloseQrModal: () => setIsQrModalOpen(false),
        onCloseReceiptModal: () => setSelectedReceipt(null),
        onClosePage: () => {
          if (isNotificationsOpen) {
            setIsNotificationsOpen(false);
          } else if (route !== null) {
            back();
          }
        },
        onBackFromSettings: () => {
          setIsSettingsOpen(false);
          setActiveTab('perfil');
        },
        onGoHomeTab: () => setActiveTab('carteira'),
      }
    );
  }, [
    isQrModalOpen,
    selectedReceipt,
    route,
    isSettingsOpen,
    isNotificationsOpen,
    activeTab,
    back,
  ]);

  const currentAccount = useMemo(
    () =>
      db.accounts.find((a) => a.accountId === currentAccountId && !a.excluida) ||
      null,
    [db.accounts, currentAccountId]
  );

  const holderMember = useMemo(
    () =>
      currentAccount
        ? db.members.find(
            (m) =>
              m.accountId === currentAccount.accountId &&
              m.isTitular &&
              !m.removido
          ) || null
        : null,
    [db.members, currentAccount]
  );

  const activeMember = useMemo(
    () =>
      (activeMemberId &&
        holderMember &&
        holderMember.memberId === activeMemberId &&
        holderMember) ||
      holderMember ||
      null,
    [activeMemberId, holderMember]
  );

  const activeMemberBalance = useMemo(() => {
    if (!activeMember) return null;
    return saldoDoMembro({
      memberId: activeMember.memberId,
      lots: db.lots,
      reservations: db.reservations,
      debtPoints: db.memberDebts[activeMember.memberId] || 0,
      now: getEffectiveNow(db),
      rules: db.programRules,
    });
  }, [activeMember, db]);

  const accountNotifications = useMemo(
    () =>
      currentAccount
        ? db.notifications
            .filter((n) => n.accountId === currentAccount.accountId)
            .sort(
              (a, b) =>
                new Date(b.createdAtIso).getTime() -
                new Date(a.createdAtIso).getTime()
            )
        : [],
    [db.notifications, currentAccount]
  );

  const unreadCount = useMemo(
    () => accountNotifications.filter((n) => !n.read).length,
    [accountNotifications]
  );

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const handleResetDemo = () => {
    void resetDemoCloud().then((res) => {
      if (res.ok && res.data?.db) {
        saveDatabase(res.data.db);
        setDb(res.data.db);
      }
    });
    const fresh = resetSeedData();
    setDb(fresh);
    const firstAcc = fresh.accounts.find((a) => !a.excluida);
    const holder = fresh.members.find(
      (m) => m.accountId === firstAcc?.accountId && m.isTitular
    );
    const nextAccId = firstAcc?.accountId || null;
    const nextMemId = holder?.memberId || null;
    setCurrentAccountId(nextAccId);
    setActiveMemberId(nextMemId);
    if (nextAccId && nextMemId) {
      writePersistedSession({ accountId: nextAccId, memberId: nextMemId });
    } else {
      writePersistedSession(null);
    }
    clear();
    setIsSettingsOpen(false);
  };

  const handleReconnect = (): boolean => {
    const browserOnline =
      typeof navigator === 'undefined' ? true : navigator.onLine;
    setIsOffline(!browserOnline);
    if (browserOnline) {
      if (db.appConfig.offline) {
        handleDbChange(atualizarAppConfig(db, { offline: false }));
      }
      if (route === 'offline') {
        clear();
      }
      return true;
    }
    return false;
  };

  const handleGoHome = () => {
    clear();
    setIsSettingsOpen(false);
    setActiveTab('carteira');
  };

  // Telas Globais Especiais
  if (db.appConfig.maintenanceMode) {
    return (
      <MaintenanceScreen
        store={db.store}
        onExit={() =>
          handleDbChange(atualizarAppConfig(db, { maintenanceMode: false }))
        }
      />
    );
  }

  if (db.appConfig.forceUpdate) {
    return (
      <ForceUpdateScreen
        onExit={() =>
          handleDbChange(atualizarAppConfig(db, { forceUpdate: false }))
        }
      />
    );
  }

  if (sessionExpired) {
    return (
      <SessionExpiredScreen
        onRelogin={() => {
          setSessionExpired(false);
          writePersistedSession(null);
          setCurrentAccountId(null);
          setActiveMemberId(null);
        }}
      />
    );
  }

  const showOfflineBanner =
    (isOffline || db.appConfig.offline) && route !== 'offline';

  const pageTransition = {
    duration: 0.24,
    ease: [0.22, 1, 0.36, 1] as const,
  };

  const tabVariants = {
    enter: (dir: number) => ({
      opacity: 0,
      x: dir >= 0 ? 22 : -22,
      y: 4,
    }),
    center: {
      opacity: 1,
      x: 0,
      y: 0,
    },
    exit: (dir: number) => ({
      opacity: 0,
      x: dir >= 0 ? -18 : 18,
      y: -2,
    }),
  };

  const renderPreAuthScreen = (): {
    key: string;
    node: React.ReactNode;
    isStack?: boolean;
  } | null => {
    // Páginas de sistema (funcionam tanto autenticado quanto deslogado)
    if (route === 'offline') {
      return {
        key: 'system-offline',
        isStack: true,
        node: (
          <OfflineFullScreen
            lastPoints={activeMemberBalance?.availablePoints}
            member={activeMember}
            store={db.store}
            onRetry={handleReconnect}
            onContinueOffline={handleGoHome}
          />
        ),
      };
    }

    if (route === 'nao-encontrada') {
      return {
        key: `system-404-${params?.path || ''}`,
        isStack: true,
        node: (
          <NotFoundScreen
            attemptedPath={params?.path}
            onGoHome={handleGoHome}
            onOpenCoupons={
              currentAccount
                ? () => {
                    clear();
                    setIsSettingsOpen(false);
                    setActiveTab('resgatar');
                  }
                : undefined
            }
            onOpenHelp={currentAccount ? () => replace('ajuda') : undefined}
            onOpenLocation={
              currentAccount ? () => replace('como-chegar') : undefined
            }
          />
        ),
      };
    }

    if (route === 'sem-permissao') {
      return {
        key: 'system-403',
        isStack: true,
        node: (
          <ForbiddenScreen
            requiredRoleLabel={params?.role || 'Equipe autorizada'}
            onBack={handleGoHome}
            onAuthenticate={handleStaffLogout}
          />
        ),
      };
    }

    // Documentos legais podem ser abertos mesmo durante o cadastro/login
    if (
      route === 'regulamento' ||
      route === 'termos' ||
      route === 'privacidade'
    ) {
      return {
        key: `legal-${route}`,
        isStack: true,
        node: (
          <DocumentosLegaisPage
            db={db}
            account={currentAccount}
            docType={route}
            onBack={back}
            onChangeDoc={(nextRoute) => replace(nextRoute)}
          />
        ),
      };
    }

    if (route === 'excluir-conta') {
      return {
        key: 'public-delete-account',
        isStack: true,
        node: (
          <ExcluirContaPage
            db={db}
            onBack={back}
            onOpenPrivacy={() => replace('privacidade')}
          />
        ),
      };
    }

    // Sessão autenticada de Equipe (Atendente / Gerente / Admin) detectada automaticamente no login
    if (activeStaffSession) {
      const canAccessAdmin =
        activeStaffSession.role === 'admin' ||
        activeStaffSession.role === 'gerente';

      if (canAccessAdmin && staffWorkspace === 'admin') {
        return {
          key: 'authenticated-admin-panel',
          isStack: true,
          node: (
            <AdminPanelView
              db={db}
              initialStaff={activeStaffSession}
              onDbChange={handleDbChange}
              onDbHydrate={handleDbHydrate}
              onClose={handleStaffLogout}
              onLogout={handleStaffLogout}
              onOpenCashierMode={() => setStaffWorkspace('cashier')}
            />
          ),
        };
      }

      return {
        key: 'authenticated-staff-mode',
        isStack: true,
        node: (
          <StaffModeView
            db={db}
            initialStaff={activeStaffSession}
            onDbChange={handleDbChange}
            onDbHydrate={handleDbHydrate}
            onClose={
              canAccessAdmin
                ? () => setStaffWorkspace('admin')
                : handleStaffLogout
            }
            onLogout={handleStaffLogout}
            showBackToAdmin={canAccessAdmin}
          />
        ),
      };
    }

    // 1. Onboarding no primeiro acesso
    if (!db.appConfig.onboardingDone) {
      return {
        key: 'onboarding',
        node: (
          <OnboardingView
            rules={db.programRules}
            onComplete={() =>
              handleDbChange(atualizarAppConfig(db, { onboardingDone: true }))
            }
          />
        ),
      };
    }

    // 1.5 Verificação biométrica via Capacitor Biometric Auth logo após o splash
    const biometricPrefs = readBiometricPrefs();
    const showBiometricGate =
      !showSplash &&
      shouldShowBiometricGate({
        biometricEnabled: biometricPrefs.enabled,
        isDirectSystemRoute,
        biometricStepResolved,
      });

    if (showBiometricGate) {
      const preferredAccount =
        currentAccount ||
        (biometricPrefs.lastAccountId
          ? db.accounts.find(
              (a) =>
                a.accountId === biometricPrefs.lastAccountId && !a.excluida
            ) || null
          : null) ||
        db.accounts.find((a) => !a.excluida) ||
        null;

      const preferredHolder = preferredAccount
        ? db.members.find(
            (m) =>
              m.accountId === preferredAccount.accountId &&
              m.isTitular &&
              !m.removido
          ) || null
        : null;

      return {
        key: 'biometric-gate',
        node: (
          <BiometricGateScreen
            memberName={
              biometricPrefs.lastMemberName || preferredHolder?.nome
            }
            emailMasked={
              biometricPrefs.lastEmailMasked ||
              (preferredAccount
                ? maskEmailForBiometricCard(preferredAccount.email)
                : undefined)
            }
            hasSavedAccount={Boolean(
              currentAccount || biometricPrefs.lastAccountId
            )}
            onSuccess={() => {
              setBiometricStepResolved(true);
              if (getStoredRefreshToken()) {
                void verifyBiometricSessionCloud().then((res) => {
                  if (res.ok && res.data?.db && res.data.accountId && res.data.memberId) {
                    saveDatabase(res.data.db);
                    setDb(res.data.db);
                    writePersistedSession({
                      accountId: res.data.accountId,
                      memberId: res.data.memberId,
                    });
                    setCurrentAccountId(res.data.accountId);
                    setActiveMemberId(res.data.memberId);
                  }
                });
              }
              if (preferredAccount && preferredHolder) {
                writePersistedSession({
                  accountId: preferredAccount.accountId,
                  memberId: preferredHolder.memberId,
                });
                writeBiometricPrefs({
                  ...biometricPrefs,
                  lastAccountId: preferredAccount.accountId,
                  lastMemberId: preferredHolder.memberId,
                  lastMemberName: preferredHolder.nome,
                  lastEmailMasked: maskEmailForBiometricCard(
                    preferredAccount.email
                  ),
                });
                setCurrentAccountId(preferredAccount.accountId);
                setActiveMemberId(preferredHolder.memberId);
              }
            }}
            onUsePassword={() => {
              setBiometricStepResolved(true);
              writePersistedSession(null);
              setCurrentAccountId(null);
              setActiveMemberId(null);
            }}
          />
        ),
      };
    }

    // 2. Autenticação se não houver titular logado
    if (!currentAccount || !activeMember || !holderMember) {
      return {
        key: 'auth',
        node: (
          <AuthView
            db={db}
            onDbChange={handleDbChange}
            onAuthenticated={(nextDb, accId, memId) => {
              handleDbHydrate(nextDb);
              setActiveStaffSession(null);
              writePersistedSession({ accountId: accId, memberId: memId });
              const loggedAcc = nextDb.accounts.find(
                (a) => a.accountId === accId
              );
              const loggedMem = nextDb.members.find(
                (m) => m.memberId === memId
              );
              if (loggedAcc && loggedMem) {
                const currentBio = readBiometricPrefs();
                writeBiometricPrefs({
                  ...currentBio,
                  lastAccountId: accId,
                  lastMemberId: memId,
                  lastMemberName: loggedMem.nome,
                  lastEmailMasked: maskEmailForBiometricCard(loggedAcc.email),
                });
              }
              setBiometricStepResolved(true);
              setCurrentAccountId(accId);
              setActiveMemberId(memId);
              setActiveTab('carteira');
            }}
            onStaffAuthenticated={(nextDb, staff) => {
              handleDbHydrate(nextDb);
              writePersistedSession(null);
              setCurrentAccountId(null);
              setActiveMemberId(null);
              setBiometricStepResolved(true);
              setStaffWorkspace(
                staff.role === 'admin' || staff.role === 'gerente'
                  ? 'admin'
                  : 'cashier'
              );
              setActiveStaffSession(staff);
            }}
            onOpenLegalRoute={(docRoute) => push(docRoute)}
            onOpenBiometricGate={
              biometricPrefs.enabled
                ? () => setBiometricStepResolved(false)
                : undefined
            }
          />
        ),
      };
    }

    return null;
  };

  const splashOverlay = (
    <AnimatePresence>
      {showSplash && !isDirectSystemRoute && (
        <motion.div
          key="app-splash-overlay"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02 }}
          transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50"
        >
          <AppSplashScreen onComplete={handleSplashComplete} />
        </motion.div>
      )}
    </AnimatePresence>
  );

  const preAuthScreen = renderPreAuthScreen();
  if (preAuthScreen) {
    return (
      <AppErrorBoundary>
        <BakeryPageBackground />
        {splashOverlay}
        {showOfflineBanner && (
          <OfflineBanner
            onRetry={handleReconnect}
            onOpenOfflinePage={() => push('offline')}
          />
        )}
        <div className="relative z-10 min-h-screen overflow-x-clip bg-transparent">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={preAuthScreen.key}
              initial={{
                opacity: 0,
                x: preAuthScreen.isStack ? 26 : 0,
                y: preAuthScreen.isStack ? 0 : 12,
              }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{
                opacity: 0,
                x: preAuthScreen.isStack ? -18 : 0,
                y: preAuthScreen.isStack ? 0 : -10,
              }}
              transition={pageTransition}
            >
              {preAuthScreen.node}
            </motion.div>
          </AnimatePresence>
        </div>
      </AppErrorBoundary>
    );
  }

  if (!currentAccount || !activeMember || !holderMember) {
    return null;
  }

  // 3. Páginas empilhadas (useRoute) quando autenticado
  const renderStackPage = () => {
    switch (route) {
      case 'pontos-no-caixa':
        return (
          <PontosNoCaixaPage
            db={db}
            activeMember={activeMember}
            onDbChange={handleDbChange}
            onSelectEntry={(entry) => setSelectedReceipt(entry)}
            onBack={back}
          />
        );
      case 'indicacao':
        return (
          <IndicacaoPage
            db={db}
            accountId={currentAccount.accountId}
            onDbChange={handleDbChange}
            onBack={back}
          />
        );
      case 'vencimentos':
        return (
          <PontosVencerPage
            db={db}
            activeMember={activeMember}
            onDbChange={handleDbChange}
            onBack={back}
            onNavigate={(r) => push(r)}
          />
        );
      case 'notificacoes':
        return (
          <NotificacoesPage
            db={db}
            accountId={currentAccount.accountId}
            onDbChange={handleDbChange}
            onDbHydrate={handleDbHydrate}
            onBack={back}
            onOpenSettings={() => {
              clear();
              setActiveTab('perfil');
              setIsSettingsOpen(true);
            }}
          />
        );
      case 'ajuda':
        return (
          <AjudaContatoPage
            db={db}
            onBack={back}
            onNavigate={(r) => push(r)}
          />
        );
      case 'como-chegar':
        return (
          <ComoChegarPage
            db={db}
            onBack={back}
            onNavigate={(r) => push(r)}
          />
        );
      case 'avaliar-visita':
        return (
          <AvaliarVisitaPage
            db={db}
            activeMember={activeMember}
            initialCupomFiscal={ratingCupom}
            onDbChange={handleDbChange}
            onDbHydrate={handleDbHydrate}
            onBack={back}
          />
        );
      default:
        return null;
    }
  };

  const activeStackPage = renderStackPage();

  const renderTabContent = () => {
    if (
      activeTab === 'configuracoes' ||
      (activeTab === 'perfil' && isSettingsOpen)
    ) {
      return (
        <SettingsView
          db={db}
          account={currentAccount}
          holderMember={holderMember}
          onDbChange={handleDbChange}
          onBack={() => {
            setIsSettingsOpen(false);
            setActiveTab('perfil');
          }}
          onAccountDeleted={() => {
            const existingPushToken = clearRegisteredNativePushToken();
            if (existingPushToken) {
              void unregisterPushTokenCloud(existingPushToken);
            }
            void logoutCloud();
            setIsSettingsOpen(false);
            clear();
            writePersistedSession(null);
            setCurrentAccountId(null);
            setActiveMemberId(null);
          }}
          onNavigatePage={(r) => push(r)}
        />
      );
    }

    switch (activeTab) {
      case 'carteira':
        return (
          <CarteiraView
            db={db}
            activeMember={activeMember}
            onOpenQr={() => setIsQrModalOpen(true)}
            onNavigateTab={(tab) => {
              setIsSettingsOpen(false);
              setActiveTab(tab);
            }}
            onSelectEntry={(entry) => setSelectedReceipt(entry)}
            onNavigatePage={(r) => push(r)}
            onOpenNotifications={() => setIsNotificationsOpen(true)}
            unreadNotificationsCount={unreadCount}
            onDbChange={handleDbChange}
            onDbHydrate={handleDbHydrate}
          />
        );
      case 'resgatar':
      case 'historico':
        return (
          <ResgatarView
            db={db}
            activeMember={activeMember}
            onDbChange={handleDbChange}
            onDbHydrate={handleDbHydrate}
            onNavigatePage={(r) => push(r)}
          />
        );
      case 'perfil':
        return (
          <PerfilView
            db={db}
            account={currentAccount}
            holderMember={holderMember}
            onDbChange={handleDbChange}
            onOpenSettings={() => {
              setIsSettingsOpen(false);
              setActiveTab('configuracoes');
            }}
            onLogout={() => {
              const existingPushToken = clearRegisteredNativePushToken();
              if (existingPushToken) {
                void unregisterPushTokenCloud(existingPushToken).finally(() => {
                  void logoutCloud();
                });
              } else {
                void logoutCloud();
              }
              clear();
              writePersistedSession(null);
              setCurrentAccountId(null);
              setActiveMemberId(null);
            }}
            onNavigatePage={(r) => push(r)}
          />
        );
      default:
        return null;
    }
  };

  const effectiveTab: AppTab =
    activeTab === 'perfil' && isSettingsOpen
      ? 'configuracoes'
      : activeTab === 'historico'
      ? 'resgatar'
      : activeTab;

  return (
    <AppErrorBoundary>
      <BakeryPageBackground />
      {splashOverlay}
      {showOfflineBanner && (
        <OfflineBanner
          onRetry={handleReconnect}
          onOpenOfflinePage={() => push('offline')}
        />
      )}

      <div className="relative z-10 min-h-screen overflow-x-clip bg-transparent">
        <AnimatePresence mode="wait" initial={false}>
          {activeStackPage ? (
            <motion.div
              key={`stack-${route}`}
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
              transition={pageTransition}
            >
              {activeStackPage}
            </motion.div>
          ) : (
            <motion.div
              key="main-app-shell"
              initial={{ opacity: 0, x: -14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={pageTransition}
            >
              <AppShell
                activeTab={effectiveTab}
                setActiveTab={(tab) => {
                  setIsSettingsOpen(false);
                  setActiveTab(tab);
                }}
                onOpenQr={() => setIsQrModalOpen(true)}
                onOpenNotifications={() => setIsNotificationsOpen(true)}
                unreadNotificationsCount={unreadCount}
                onResetDemoData={
                  APP_CONFIG.showDemoHelpers ? handleResetDemo : undefined
                }
                onNavigatePage={(r) => push(r)}
                greetingName={activeMember.nome}
                availableDiscountPercent={(() => {
                  const bal = saldoDoMembro({
                    memberId: activeMember.memberId,
                    lots: db.lots,
                    reservations: db.reservations,
                    debtPoints: db.memberDebts[activeMember.memberId] || 0,
                    now: getEffectiveNow(db),
                    rules: db.programRules,
                  });
                  return Math.min(
                    db.programRules.resgateTetoPercentual,
                    Math.max(0, Math.floor(Math.max(0, bal.availablePoints) / 10))
                  );
                })()}
              >
                <AnimatePresence mode="wait" initial={false} custom={tabDirection}>
                  <motion.div
                    key={effectiveTab}
                    custom={tabDirection}
                    variants={tabVariants}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={pageTransition}
                  >
                    {renderTabContent()}
                  </motion.div>
                </AnimatePresence>
              </AppShell>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <QrCodeModal
        open={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        db={db}
        member={activeMember}
        onOpenPontosNoCaixa={() => push('pontos-no-caixa')}
      />

      <ReceiptModal
        db={db}
        entry={selectedReceipt}
        onClose={() => setSelectedReceipt(null)}
        onRateVisit={(entry) => {
          setRatingCupom(entry.cupomFiscal);
          push('avaliar-visita');
        }}
      />

      <NotificationsDrawer
        isOpen={isNotificationsOpen}
        notifications={accountNotifications}
        onClose={() => setIsNotificationsOpen(false)}
        onMarkRead={(id) => {
          const next: AppDatabase = {
            ...db,
            notifications: db.notifications.map((n) =>
              n.notificationId === id ? { ...n, read: true } : n
            ),
          };
          handleDbChange(next);
          void markNotificationReadCloud(id);
        }}
        onMarkAllRead={() => {
          handleDbChange(
            marcarTodasNotificacoesLidas(db, currentAccount.accountId)
          );
          void markAllNotificationsReadCloud();
        }}
        onViewAllPage={() => push('notificacoes')}
      />
    </AppErrorBoundary>
  );
}
