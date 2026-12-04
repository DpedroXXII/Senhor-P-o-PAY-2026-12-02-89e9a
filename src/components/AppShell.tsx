import React, { useState } from 'react';
import {
  Bell,
  MoreVertical,
  RotateCcw,
  HelpCircle,
  Coins,
  MapPin,
  Tag,
  User,
  Settings,
  Menu,
  ChevronLeft,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AppTab } from '../domain/types';
import { AppRoute } from '../navigation/useRoute';
import {
  SENHOR_PAO_LOGO_URL,
  SenhorPaoWarmParchmentBg,
} from './BrandAssets';

interface AppShellProps {
  children: React.ReactNode;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  onOpenQr: () => void;
  onOpenNotifications: () => void;
  unreadNotificationsCount: number;
  onResetDemoData?: () => void;
  onNavigatePage?: (route: AppRoute) => void;
  greetingName?: string;
  availableDiscountPercent?: number;
}

interface NavItemConfig {
  id: AppTab;
  label: string;
  renderIcon: (isActive: boolean) => React.ReactNode;
}

/**
 * Ícone assinatura Senhor Pão (Chapéu de Chef + Bigode) fiel ao menu de referência.
 */
function ChefMustacheIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 34 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.0"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9.4 16.5V14.4C6.2 13.8 4.4 11.3 5.1 8.4C5.7 5.7 8.5 4.3 11.2 5.4C12.4 3.1 14.8 2.0 17.0 2.0C19.2 2.0 21.6 3.1 22.8 5.4C25.5 4.3 28.3 5.7 28.9 8.4C29.6 11.3 27.8 13.8 24.6 14.4V16.5" />
      <path d="M8.8 16.7C11.8 15.8 22.2 15.8 25.2 16.7C25.6 17.9 25.2 18.9 24.2 19.3C21.0 18.5 13.0 18.5 9.8 19.3C8.8 18.9 8.4 17.9 8.8 16.7Z" />
      <path d="M17.0 22.4C14.8 20.8 11.8 20.6 9.6 22.0C7.9 23.1 6.4 23.0 5.4 21.8C4.8 23.5 6.2 26.0 9.2 26.4C12.3 26.8 15.0 25.3 17.0 23.6C19.0 25.3 21.7 26.8 24.8 26.4C27.8 26.0 29.2 23.5 28.6 21.8C27.6 23.0 26.1 23.1 24.4 22.0C22.2 20.6 19.2 20.8 17.0 22.4Z" />
    </svg>
  );
}

/**
 * Ramo de trigo decorativo sutil nas laterais internas da pílula creme do menu.
 */
function NavWheatWatermark({ side }: { side: 'left' | 'right' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 36 60"
      fill="currentColor"
      className={`pointer-events-none select-none absolute top-1/2 -translate-y-1/2 h-[50px] w-6 text-[#EAD1AE]/55 ${
        side === 'left' ? 'left-2' : 'right-2 -scale-x-100'
      }`}
    >
      <path d="M22 54 C14 40 12 24 17 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="13" cy="45" rx="3.2" ry="6.2" transform="rotate(-38 13 45)" />
      <ellipse cx="20" cy="43" rx="3.0" ry="5.8" transform="rotate(24 20 43)" />
      <ellipse cx="10.5" cy="34" rx="3.1" ry="6.0" transform="rotate(-36 10.5 34)" />
      <ellipse cx="18.2" cy="32" rx="2.9" ry="5.6" transform="rotate(22 18.2 32)" />
      <ellipse cx="10" cy="23" rx="2.8" ry="5.4" transform="rotate(-30 10 23)" />
      <ellipse cx="17.5" cy="21" rx="2.7" ry="5.0" transform="rotate(20 17.5 21)" />
      <ellipse cx="13" cy="12" rx="2.3" ry="4.5" transform="rotate(-14 13 12)" />
    </svg>
  );
}

const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'resgatar',
    label: 'Cupons',
    renderIcon: (isActive) => (
      <Tag
        className="w-[22px] h-[22px] -scale-x-100"
        strokeWidth={2.2}
        fill={isActive ? 'currentColor' : 'none'}
      />
    ),
  },
  {
    id: 'carteira',
    label: 'Início',
    renderIcon: () => <ChefMustacheIcon className="w-[28px] h-[27px]" />,
  },
  {
    id: 'perfil',
    label: 'Perfil',
    renderIcon: (isActive) => (
      <User
        className="w-[22px] h-[22px]"
        strokeWidth={2.2}
        fill={isActive ? 'currentColor' : 'none'}
      />
    ),
  },
];

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 18 || hour < 5) return 'Boa noite';
  if (hour >= 12) return 'Boa tarde';
  return 'Bom dia';
}

export const AppShell: React.FC<AppShellProps> = ({
  children,
  activeTab,
  setActiveTab,
  onOpenNotifications,
  unreadNotificationsCount,
  onResetDemoData,
  onNavigatePage,
  greetingName,
}) => {
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const isHomeTab = activeTab === 'carteira';
  const isCouponsTab = activeTab === 'resgatar' || activeTab === 'historico';
  const usesParchmentCanvas = true;
  const greeting = getTimeGreeting();
  const firstName = (greetingName || 'Cliente').split(' ')[0];

  const renderQuickDropdown = (align: 'left' | 'right') =>
    showMoreMenu && (
      <>
        <div
          className="fixed inset-0 z-40"
          onClick={() => setShowMoreMenu(false)}
        />
        <div
          className={`absolute ${
            align === 'left' ? 'left-0' : 'right-0'
          } mt-2 w-64 bg-[#FFFBF5] text-[#3F120C] rounded-2xl shadow-2xl border border-[#F0D3A0] py-2 z-50 text-xs`}
        >
          <div className="px-3.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#D80607]">
            Menu Senhor Pão
          </div>
          <button
            type="button"
            onClick={() => {
              setShowMoreMenu(false);
              onOpenNotifications();
            }}
            className="w-full px-3.5 py-2.5 text-left font-bold text-[#3F120C] hover:bg-[#FFF4CC] flex items-center justify-between gap-2.5 cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Bell className="w-4 h-4 text-[#E30613]" />
              Notificações
            </span>
            {unreadNotificationsCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#E30613] text-white text-[10px] font-bold">
                {unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowMoreMenu(false);
              setActiveTab('configuracoes');
            }}
            className="w-full px-3.5 py-2.5 text-left font-bold text-[#3F120C] hover:bg-[#FFF4CC] flex items-center gap-2.5 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-[#E30613]" />
            Ajustes da Conta
          </button>

          {onNavigatePage && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  onNavigatePage('pontos-no-caixa');
                }}
                className="w-full px-3.5 py-2.5 text-left font-bold text-[#3F120C] hover:bg-[#FFF4CC] flex items-center gap-2.5 cursor-pointer"
              >
                <Coins className="w-4 h-4 text-[#E30613]" />
                Pontos no Caixa
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  onNavigatePage('como-chegar');
                }}
                className="w-full px-3.5 py-2.5 text-left font-bold text-[#3F120C] hover:bg-[#FFF4CC] flex items-center gap-2.5 cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-[#E30613]" />
                Nossa Loja e Horários
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  onNavigatePage('ajuda');
                }}
                className="w-full px-3.5 py-2.5 text-left font-bold text-[#3F120C] hover:bg-[#FFF4CC] flex items-center gap-2.5 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-[#E30613]" />
                Ajuda e Contato
              </button>
            </>
          )}

          {onResetDemoData && (
            <>
              <div className="my-1 border-t border-[#F7E5D0]" />
              <button
                type="button"
                onClick={() => {
                  setShowMoreMenu(false);
                  onResetDemoData();
                }}
                className="w-full px-3.5 py-2 text-left font-semibold text-[#7A4F38] hover:text-red-700 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar dados de demonstração
              </button>
            </>
          )}
        </div>
      </>
    );

  return (
    <div className="min-h-screen bg-transparent text-[#3F120C] flex flex-col font-sans selection:bg-[#E30613] selection:text-white overflow-x-clip">
      {/* Fundo pergaminho creme unificado em todas as abas */}
      {usesParchmentCanvas && <SenhorPaoWarmParchmentBg />}

      {/* Cabeçalho minimalista sobre pergaminho com a Logo Oficial Senhor Pão */}
      <header className="relative z-20 w-full overflow-visible text-[#5A0A08]">
        <div
          className={`relative z-20 max-w-lg lg:max-w-5xl w-full mx-auto px-4 sm:px-6 pt-3 ${
            isHomeTab
              ? 'pb-3 sm:pb-5'
              : 'pb-2 sm:pb-3'
          }`}
        >
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="justify-self-start relative">
              {isHomeTab ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowMoreMenu((prev) => !prev)}
                    className="relative w-11 h-11 rounded-full text-[#B50404] hover:bg-[#FFD100]/25 flex items-center justify-center transition cursor-pointer"
                    title="Abrir menu"
                    aria-label="Abrir menu"
                  >
                    <Menu className="w-6 h-6" strokeWidth={2.3} />
                    {unreadNotificationsCount > 0 && (
                      <span className="absolute top-2 right-2 w-2.5 h-2.5 rounded-full bg-[#E30613] ring-2 ring-[#FCF0DF]" />
                    )}
                  </button>
                  {renderQuickDropdown('left')}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setActiveTab(activeTab === 'configuracoes' ? 'perfil' : 'carteira')
                  }
                  className="w-11 h-11 rounded-full text-[#B50404] hover:bg-[#FFD100]/25 flex items-center justify-center transition cursor-pointer"
                  title={
                    activeTab === 'configuracoes'
                      ? 'Voltar para Perfil'
                      : 'Voltar para Início'
                  }
                  aria-label={
                    activeTab === 'configuracoes'
                      ? 'Voltar para Perfil'
                      : 'Voltar para Início'
                  }
                >
                  <ChevronLeft className="w-6 h-6" strokeWidth={2.5} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('carteira')}
              className="justify-self-center flex flex-col items-center justify-center focus:outline-none cursor-pointer group"
              aria-label="Ir para o Início — Senhor Pão"
            >
              <img
                src={SENHOR_PAO_LOGO_URL}
                alt="Senhor Pão — Panificadora e Confeitaria"
                className="h-14 sm:h-16 w-auto object-contain mx-auto select-none drop-shadow-[0_4px_12px_rgba(181,4,4,0.22)] group-hover:scale-[1.02] transition-transform"
              />
            </button>

            <div className="justify-self-end flex items-center gap-1.5">
              {isHomeTab ? (
                <button
                  type="button"
                  onClick={() =>
                    onNavigatePage
                      ? onNavigatePage('como-chegar')
                      : setActiveTab('configuracoes')
                  }
                  className="w-11 h-11 rounded-full text-[#B50404] hover:bg-[#FFD100]/25 flex items-center justify-center transition cursor-pointer"
                  title="Nossa Loja e Horários"
                  aria-label="Nossa Loja e Horários"
                >
                  <MapPin className="w-[22px] h-[22px]" strokeWidth={2.2} />
                </button>
              ) : isCouponsTab ? (
                <div className="w-11 h-11" aria-hidden="true" />
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setActiveTab('configuracoes')}
                    className={`relative w-11 h-11 rounded-full flex items-center justify-center transition cursor-pointer ${
                      activeTab === 'configuracoes'
                        ? 'bg-gradient-to-b from-[#EC0908] to-[#B50404] text-white shadow-[0_6px_14px_rgba(216,6,7,0.26)] ring-2 ring-[#FFD100]/70'
                        : 'bg-[#FDF2E2] hover:bg-[#FFF4CC] text-[#B50404] border border-[#ECCD99]'
                    }`}
                    title="Ajustes"
                    aria-label="Abrir Ajustes"
                  >
                    <Settings className="w-[19px] h-[19px]" strokeWidth={2.2} />
                    {unreadNotificationsCount > 0 && activeTab !== 'configuracoes' && (
                      <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-[#E30613] ring-2 ring-[#FDF2E2]" />
                    )}
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowMoreMenu((prev) => !prev)}
                      className="relative w-11 h-11 rounded-full bg-[#FDF2E2] hover:bg-[#FFF4CC] border border-[#ECCD99] text-[#B50404] flex items-center justify-center transition cursor-pointer"
                      title="Mais opções"
                      aria-label="Mais opções"
                    >
                      <MoreVertical className="w-[18px] h-[18px]" strokeWidth={2.2} />
                    </button>
                    {renderQuickDropdown('right')}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Saudação Principal da Main Page */}
          {isHomeTab && (
            <div className="mt-3 sm:mt-4 max-w-xl">
              <h1 className="font-display text-[28px] sm:text-[34px] font-extrabold text-[#7A0404] tracking-[-0.025em] leading-tight">
                {greeting}, {firstName}!
              </h1>
              <p className="mt-1 text-[13.5px] sm:text-[15px] font-medium text-[#5A2918] leading-snug">
                Continue acumulando pontos para ganhar recompensas incríveis!
              </p>
            </div>
          )}
        </div>
      </header>

      {/* Área Principal de Conteúdo */}
      <main
        className={`relative z-20 flex-1 w-full mx-auto px-4 sm:px-6 ${
          isHomeTab
            ? 'max-w-lg lg:max-w-5xl pt-1 pb-8'
            : 'max-w-lg lg:max-w-4xl pt-1 pb-8'
        }`}
      >
        {children}
      </main>

      {/* Rodapé leve nas cores oficiais da logo */}
      <footer className="relative z-10 w-full pt-1 pb-28">
        <div className="max-w-lg lg:max-w-5xl mx-auto px-6 py-3 flex items-center justify-center sm:justify-start">
          <div className="inline-flex flex-col items-center sm:items-start rounded-2xl px-4 py-2 bg-transparent">
            <p className="font-script text-2xl sm:text-[26px] font-bold leading-none text-[#D80607]">
              Sempre uma delícia para você!
            </p>
            <svg
              aria-hidden="true"
              viewBox="0 0 180 14"
              className="w-28 h-2.5 mt-1 text-[#FFD100]"
              fill="none"
            >
              <path
                d="M6 10 C58 4, 118 3, 174 7"
                stroke="currentColor"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </footer>

      {/* Barra de Navegação Inferior Flutuante nas cores oficiais da Logo (Vermelho #E30613 + Amarelo Ouro #FFD100) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 pointer-events-none px-4 pb-[calc(env(safe-area-inset-bottom,0px)+14px)] pt-2">
        <AnimatePresence>
          <motion.nav
            key="floating-bottom-nav"
            initial={{ y: 28, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 22, opacity: 0, scale: 0.97 }}
            transition={{
              type: 'spring',
              stiffness: 340,
              damping: 30,
              mass: 0.9,
            }}
            aria-label="Navegação principal"
            className="pointer-events-auto relative max-w-[432px] mx-auto rounded-[28px] p-1.5 overflow-hidden bg-[#FFF9F0]/78 backdrop-blur-md backdrop-saturate-150 border border-[#F2CE91]/75 ring-1 ring-white/65 shadow-[0_14px_34px_-6px_rgba(140,8,8,0.18),0_6px_16px_-4px_rgba(227,6,19,0.12),inset_0_1px_1px_rgba(255,255,255,0.85)]"
          >
            <div className="relative z-10 flex items-center justify-between gap-1.5">
              <NavWheatWatermark side="left" />
              <NavWheatWatermark side="right" />

              {NAV_ITEMS.map((item) => {
                const isActive =
                  item.id === 'perfil'
                    ? activeTab === 'perfil' || activeTab === 'configuracoes'
                    : item.id === 'resgatar'
                    ? activeTab === 'resgatar' || activeTab === 'historico'
                    : activeTab === item.id;
                const isLogoRedActivePill = isActive && item.id === 'carteira';

                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                    aria-current={isActive ? 'page' : undefined}
                    className="relative z-10 flex-1 flex flex-col items-center justify-center py-2 px-2 rounded-[22px] select-none cursor-pointer focus:outline-none min-h-[58px]"
                  >
                    {isActive && (
                      <motion.div
                        layoutId="senhor-pao-bottom-nav-highlight"
                        transition={{
                          type: 'spring',
                          stiffness: 380,
                          damping: 32,
                          mass: 0.85,
                        }}
                        className={`absolute inset-0 rounded-[22px] overflow-hidden ${
                          isLogoRedActivePill
                            ? 'border border-[#B50404]/70 shadow-[inset_0_1.5px_2px_rgba(255,228,160,0.45),inset_0_-3px_6px_rgba(120,2,2,0.45),0_6px_16px_rgba(227,6,19,0.34)]'
                            : 'bg-[#FFFDF9]/95 border border-[#F2CE91]/85 shadow-[0_6px_14px_rgba(181,4,4,0.10),inset_0_1px_1px_rgba(255,255,255,0.92)]'
                        }`}
                        style={
                          isLogoRedActivePill
                            ? {
                                background:
                                  'linear-gradient(180deg, #EC0908 0%, #D20506 54%, #A80303 100%)',
                              }
                            : undefined
                        }
                      >
                        {isLogoRedActivePill && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-3 top-[2px] h-[40%] rounded-full bg-gradient-to-b from-white/32 via-white/10 to-transparent"
                          />
                        )}
                      </motion.div>
                    )}

                    <motion.div
                      animate={{
                        scale: isActive ? 1.05 : 1,
                        y: isActive ? -1 : 0,
                      }}
                      transition={{
                        type: 'spring',
                        stiffness: 400,
                        damping: 28,
                      }}
                      className={`relative z-10 flex items-center justify-center transition-colors duration-150 ${
                        isLogoRedActivePill
                          ? 'text-[#FFD100] drop-shadow-[0_1px_2px_rgba(120,2,2,0.42)]'
                          : isActive
                          ? 'text-[#D80607]'
                          : 'text-[#5A1008] hover:text-[#D80607]'
                      }`}
                    >
                      {item.renderIcon(isActive)}
                    </motion.div>

                    <span
                      className={`relative z-10 text-[12px] leading-tight mt-0.5 tracking-[-0.01em] transition-colors duration-150 ${
                        isLogoRedActivePill
                          ? 'text-white font-bold drop-shadow-[0_1px_2px_rgba(120,2,2,0.38)]'
                          : isActive
                          ? 'text-[#D80607] font-bold'
                          : 'text-[#5A1008] font-semibold'
                      }`}
                    >
                      {item.label}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </motion.nav>
        </AnimatePresence>
      </div>
    </div>
  );
};
