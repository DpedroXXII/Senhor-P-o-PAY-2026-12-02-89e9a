import { useCallback, useEffect, useRef, useState } from 'react';

export type AppRoute =
  | 'pontos-no-caixa'
  | 'indicacao'
  | 'vencimentos'
  | 'regulamento'
  | 'termos'
  | 'privacidade'
  | 'excluir-conta'
  | 'notificacoes'
  | 'ajuda'
  | 'atendente'
  | 'como-chegar'
  | 'avaliar-visita'
  | 'offline'
  | 'sem-permissao'
  | 'nao-encontrada';

export interface RouteStackItem {
  route: AppRoute;
  params?: Record<string, string>;
  scrollY: number;
}

const PATH_TO_ROUTE: Record<string, AppRoute> = {
  '/pontos-no-caixa': 'pontos-no-caixa',
  '/indicacao': 'indicacao',
  '/vencimentos': 'vencimentos',
  '/regulamento': 'regulamento',
  '/termos': 'termos',
  '/privacidade': 'privacidade',
  '/excluir-conta': 'excluir-conta',
  '/exclusao-conta': 'excluir-conta',
  '/delete-account': 'excluir-conta',
  '/notificacoes': 'notificacoes',
  '/ajuda': 'ajuda',
  '/como-chegar': 'como-chegar',
  '/avaliar-visita': 'avaliar-visita',
  '/offline': 'offline',
  '/403': 'sem-permissao',
  '/sem-permissao': 'sem-permissao',
  '/404': 'nao-encontrada',
  '/nao-encontrada': 'nao-encontrada',
};

const ROOT_PATHS = new Set([
  '/',
  '/index.html',
  '/inicio',
  '/carteira',
  '/cupons',
  '/perfil',
  '/entrar',
  '/login',
  '/cadastro',
]);

function resolveInitialStackFromLocation(): RouteStackItem[] {
  if (typeof window === 'undefined') return [];
  const rawPath = window.location.pathname || '/';
  const normalized =
    rawPath.length > 1 ? rawPath.replace(/\/+$/, '').toLowerCase() : '/';

  if (
    normalized === '/admin' ||
    normalized.startsWith('/admin/') ||
    normalized.endsWith('/admin')
  ) {
    return [
      {
        route: 'nao-encontrada',
        params: { path: rawPath },
        scrollY: 0,
      },
    ];
  }

  if (ROOT_PATHS.has(normalized)) {
    return [];
  }

  const mapped = PATH_TO_ROUTE[normalized];
  if (mapped) {
    return [
      {
        route: mapped,
        params: mapped === 'nao-encontrada' ? { path: rawPath } : undefined,
        scrollY: 0,
      },
    ];
  }

  return [
    {
      route: 'nao-encontrada',
      params: { path: rawPath },
      scrollY: 0,
    },
  ];
}

function resetUrlToRootIfNeeded() {
  if (typeof window === 'undefined') return;
  const path = window.location.pathname;
  if (path !== '/' && path !== '/index.html') {
    try {
      window.history.replaceState(null, '', '/');
    } catch {
      // ignore history errors in sandboxed frames
    }
  }
}

/**
 * Navegação em pilha leve para abrir páginas em tela cheia por cima das abas,
 * preservando a posição de rolagem ao voltar e resolvendo rotas via URL (incluindo 404 e offline).
 */
export function useRoute() {
  const [stack, setStack] = useState<RouteStackItem[]>(() =>
    resolveInitialStackFromLocation()
  );
  const scrollRestoringRef = useRef<number | null>(null);

  useEffect(() => {
    const handlePopState = () => {
      setStack(resolveInitialStackFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const currentItem = stack.length > 0 ? stack[stack.length - 1] : null;
  const currentRoute: AppRoute | null = currentItem?.route ?? null;
  const currentParams: Record<string, string> | undefined = currentItem?.params;

  const push = useCallback((route: AppRoute, params?: Record<string, string>) => {
    const currentScroll = typeof window !== 'undefined' ? window.scrollY : 0;
    setStack((prev) => {
      if (prev.length > 0) {
        const updatedPrev = [...prev];
        updatedPrev[updatedPrev.length - 1] = {
          ...updatedPrev[updatedPrev.length - 1],
          scrollY: currentScroll,
        };
        return [...updatedPrev, { route, params, scrollY: 0 }];
      }
      return [{ route, params, scrollY: currentScroll }];
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  const back = useCallback(() => {
    setStack((prev) => {
      if (prev.length === 0) {
        resetUrlToRootIfNeeded();
        return prev;
      }
      const popped = prev[prev.length - 1];
      const next = prev.slice(0, -1);
      if (next.length === 0) {
        resetUrlToRootIfNeeded();
      }
      const restoreTo =
        next.length > 0 ? next[next.length - 1].scrollY : popped.scrollY;
      scrollRestoringRef.current = restoreTo;
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          window.scrollTo({ top: restoreTo || 0, behavior: 'instant' });
        });
      }
      return next;
    });
  }, []);

  const replace = useCallback((route: AppRoute, params?: Record<string, string>) => {
    setStack((prev) => {
      const currentScroll =
        prev.length > 0
          ? prev[prev.length - 1].scrollY
          : typeof window !== 'undefined'
            ? window.scrollY
            : 0;
      const base = prev.slice(0, -1);
      return [...base, { route, params, scrollY: currentScroll }];
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  const clear = useCallback(() => {
    setStack([]);
    resetUrlToRootIfNeeded();
  }, []);

  return {
    route: currentRoute,
    params: currentParams,
    stack,
    hasOpenPage: stack.length > 0,
    push,
    back,
    replace,
    clear,
  };
}
