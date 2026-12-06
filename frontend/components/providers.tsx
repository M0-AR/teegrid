"use client";

import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, X, XCircle } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { api, ApiError } from "@/lib/api";
import { translate } from "@/lib/i18n";
import type { Locale } from "@/lib/format";
import type { Session, SessionUser, Tenant } from "@/lib/types";

type LocaleContextValue = {
  locale: Locale;
  dir: "ltr" | "rtl";
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  t: (key: string) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

const LOCALE_KEY = "teegrid-locale";
const localeListeners = new Set<() => void>();

function readLocale(): Locale {
  if (typeof window === "undefined") return "en";
  return window.localStorage.getItem(LOCALE_KEY) === "ar" ? "ar" : "en";
}

function subscribeLocale(listener: () => void) {
  localeListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === LOCALE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);

  return () => {
    localeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function writeLocale(locale: Locale) {
  window.localStorage.setItem(LOCALE_KEY, locale);
  localeListeners.forEach((listener) => listener());
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, readLocale, () => "en" as Locale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    writeLocale(next);
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      dir: locale === "ar" ? "rtl" : "ltr",
      setLocale,
      toggleLocale: () => setLocale(locale === "en" ? "ar" : "en"),
      t: (key: string) => translate(locale, key),
    }),
    [locale, setLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const context = useContext(LocaleContext);

  if (!context) {
    throw new Error("useLocale must be used inside LocaleProvider");
  }

  return context;
}

type SessionContextValue = {
  session: Session | null;
  user: SessionUser | null;
  tenant: Tenant | null;
  loading: boolean;
  login: (slug: string, email: string, password: string) => Promise<Session>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { locale, setLocale } = useLocale();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const initialised = useRef(false);

  const loadSession = useCallback(async () => {
    try {
      const next = await api.get<Session>("/api/auth/me");
      setSession(next);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        try {
          await api.post<Session>("/api/auth/refresh");
          const next = await api.get<Session>("/api/auth/me");
          setSession(next);
          return;
        } catch {
          setSession(null);
          return;
        }
      }

      setSession(null);
    }
  }, []);

  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;

    loadSession().finally(() => setLoading(false));
  }, [loadSession]);

  useEffect(() => {
    if (!session) return;

    const stored = window.localStorage.getItem("teegrid-locale");
    const tenantLocale = session.tenant.locale === "ar" ? "ar" : "en";

    if (!stored && tenantLocale !== locale) {
      setLocale(tenantLocale);
    }
  }, [session, locale, setLocale]);

  const login = useCallback(
    async (slug: string, email: string, password: string) => {
      const next = await api.post<Session>("/api/auth/login", { slug, email, password });
      setSession(next);
      queryClient.clear();
      return next;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      setSession(null);
      queryClient.clear();
    }
  }, [queryClient]);

  const value = useMemo<SessionContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      tenant: session?.tenant ?? null,
      loading,
      login,
      logout,
      refresh: loadSession,
    }),
    [session, loading, login, logout, loadSession],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);

  if (!context) {
    throw new Error("useSession must be used inside SessionProvider");
  }

  return context;
}

type ToastVariant = "success" | "error" | "info";
type ToastInput = { title: string; description?: string; variant?: ToastVariant };
type ToastItem = ToastInput & { id: number; variant: ToastVariant };

type ToastContextValue = {
  toast: (input: ToastInput) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (input: ToastInput) => {
      const id = nextId.current++;
      const item: ToastItem = { ...input, id, variant: input.variant ?? "success" };
      setItems((current) => [...current.slice(-2), item]);
      window.setTimeout(() => dismiss(id), 4500);
    },
    [dismiss],
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-[110] flex flex-col items-end gap-2 sm:inset-x-auto sm:end-6 sm:bottom-6">
        {items.map((item) => (
          <div
            key={item.id}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-paper-soft/95 p-4 shadow-lift backdrop-blur-xl animate-fade-up"
            role="status"
          >
            {item.variant === "success" ? (
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-pine-soft" />
            ) : item.variant === "error" ? (
              <XCircle className="mt-0.5 size-5 shrink-0 text-clay" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brass" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{item.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="rounded-full p-1 text-ink-soft transition hover:bg-ink/5 hover:text-ink"
              aria-label="Dismiss"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error("useToast must be used inside ToastProvider");
  }

  return context;
}

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider>
        <SessionProvider>
          <ToastProvider>{children}</ToastProvider>
        </SessionProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}
