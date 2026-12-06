"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  CalendarDays,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  Users,
  X,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Logo, LogoMark } from "@/components/logo";
import { buttonClasses } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useLocale, useSession } from "@/components/providers";
import { cn } from "@/lib/cn";
import { formatDateLong, initials, todayIso } from "@/lib/format";
import { roleLabels } from "@/lib/i18n";

const navGroups = [
  {
    label: "nav.operate",
    items: [
      { href: "/app", key: "nav.dashboard", icon: LayoutDashboard, exact: true },
      { href: "/app/tee-sheet", key: "nav.teeSheet", icon: CalendarDays },
      { href: "/app/customers", key: "nav.customers", icon: Users },
      { href: "/app/pos", key: "nav.pos", icon: ShoppingBag },
    ],
  },
  {
    label: "nav.grow",
    items: [{ href: "/app/reports", key: "nav.reports", icon: BarChart3 }],
  },
  {
    label: "nav.configure",
    items: [{ href: "/app/settings", key: "nav.settings", icon: Settings }],
  },
];

function pageTitle(pathname: string, t: (key: string) => string) {
  if (pathname === "/app") return t("nav.dashboard");
  if (pathname.startsWith("/app/tee-sheet")) return t("nav.teeSheet");
  if (pathname.startsWith("/app/customers")) return t("nav.customers");
  if (pathname.startsWith("/app/pos")) return t("nav.pos");
  if (pathname.startsWith("/app/reports")) return t("nav.reports");
  if (pathname.startsWith("/app/settings")) return t("nav.settings");
  return "TeeGrid";
}

function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [query, setQuery] = useState("");

  const entries = useMemo(
    () => [
      ...navGroups.flatMap((group) =>
        group.items.map((item) => ({
          label: t(item.key),
          hint: t(group.label),
          href: item.href,
          icon: item.icon,
        })),
      ),
      {
        label: t("shell.newBooking"),
        hint: t("dashboard.quickActions"),
        href: "/app/tee-sheet?new=1",
        icon: Plus,
      },
      {
        label: t("customers.add"),
        hint: t("nav.customers"),
        href: "/app/customers?new=1",
        icon: Users,
      },
      {
        label: t("pos.newOrder"),
        hint: t("nav.pos"),
        href: "/app/pos",
        icon: ShoppingBag,
      },
    ],
    [t],
  );

  const filtered = entries.filter((entry) =>
    `${entry.label} ${entry.hint}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Modal open={open} onClose={onClose} size="md" className="sm:max-w-lg">
      <div className="-mx-5 -mt-5 sm:-mx-6 sm:-mt-6">
        <div className="flex items-center gap-3 border-b border-line px-5 py-4">
          <Search className="size-4 text-ink-soft" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("shell.search")}
            className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ink-soft/50"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-2 py-1 text-[10px] font-bold text-ink-soft"
          >
            ESC
          </button>
        </div>
        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-ink-soft">
              {t("common.noResults")}
            </p>
          ) : (
            filtered.map((entry) => {
              const Icon = entry.icon;
              return (
                <button
                  key={`${entry.href}-${entry.label}`}
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(entry.href);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition hover:bg-pine/6"
                >
                  <span className="grid size-8 place-items-center rounded-lg bg-pine/7 text-pine">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {entry.label}
                    </span>
                    <span className="block text-[11px] text-ink-soft/65">{entry.hint}</span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}

function Sidebar({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const { t, dir, locale } = useLocale();
  const { tenant, user, logout } = useSession();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const clubInitials = initials(tenant?.name ?? "TeeGrid");
  const brandPrimary = tenant?.brand?.primary ?? "#0b3b2e";
  const brandAccent = tenant?.brand?.accent ?? "#c8a24a";

  return (
    <>
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className={cn(
          "fixed inset-0 z-30 bg-pine-deep/40 backdrop-blur-sm transition lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <aside
        className={cn(
          "app-sidebar pine-wash flex w-[17.5rem] flex-col text-paper-soft shadow-2xl transition-transform duration-300 lg:translate-x-0",
          dir === "rtl"
            ? open
              ? "translate-x-0"
              : "translate-x-full"
            : open
              ? "translate-x-0"
              : "-translate-x-full",
        )}
        style={
          {
            "--brand": brandPrimary,
            "--brand-soft": brandPrimary,
            "--accent": brandAccent,
          } as CSSProperties
        }
      >
        <div className="flex items-center justify-between px-6 pt-6">
          <Link href="/app" onClick={onClose} aria-label="TeeGrid dashboard">
            <Logo light />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-paper/60 hover:bg-paper/10 hover:text-paper lg:hidden"
            aria-label="Close menu"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="mx-4 mt-5 rounded-2xl border border-paper/10 bg-paper/[0.06] p-3 backdrop-blur">
          <div className="flex items-center gap-3">
            <div
              className="grid size-10 shrink-0 place-items-center rounded-xl text-xs font-bold text-pine-deep"
              style={{ background: brandAccent }}
            >
              {clubInitials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-paper-soft">{tenant?.name}</p>
              <p className="text-[10px] uppercase tracking-[0.15em] text-paper/45">
                {t("shell.clubPro")}
              </p>
            </div>
            <span className="size-2 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.8)]" />
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 px-3 text-[9px] font-bold uppercase tracking-[0.22em] text-paper/35">
                {t(group.label)}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.exact
                    ? pathname === item.href
                    : pathname.startsWith(item.href);

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      className={cn(
                        "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition",
                        active
                          ? "bg-paper/10 text-paper-soft shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                          : "text-paper/60 hover:bg-paper/[0.06] hover:text-paper-soft",
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-[17px] transition",
                          active ? "text-brass-soft" : "text-paper/45 group-hover:text-paper/75",
                        )}
                      />
                      <span className="flex-1">{t(item.key)}</span>
                      {active ? <span className="size-1.5 rounded-full bg-brass" /> : null}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-paper/10 p-3">
          <div className="flex items-center gap-3 rounded-2xl p-2">
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-brass text-xs font-bold text-pine-deep">
              {initials(user?.name ?? "TG")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-paper-soft">{user?.name}</p>
              <p className="truncate text-[10px] text-paper/45">
                {roleLabels[locale][user?.role ?? "viewer"]}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setSigningOut(true);
                try {
                  await logout();
                  router.replace("/login");
                } finally {
                  setSigningOut(false);
                }
              }}
              disabled={signingOut}
              className="rounded-xl p-2 text-paper/50 transition hover:bg-paper/10 hover:text-paper"
              aria-label={t("shell.signOut")}
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

function Topbar({
  onMenu,
  onSearch,
}: {
  onMenu: () => void;
  onSearch: () => void;
}) {
  const pathname = usePathname();
  const { t, locale, toggleLocale } = useLocale();
  const { tenant, user } = useSession();
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";

  return (
    <header className="app-topbar border-b border-line/80 bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onMenu}
          className="grid size-10 place-items-center rounded-xl border border-line bg-paper-soft/70 text-ink-soft lg:hidden"
          aria-label={t("shell.menu")}
        >
          <Menu className="size-4" />
        </button>

        <div className="hidden min-w-0 items-center gap-2 sm:flex">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-moss">
            {tenant?.name}
          </span>
          <span className="text-ink/20">/</span>
          <span className="truncate text-[13px] font-semibold text-ink">
            {pageTitle(pathname, t)}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2">
          <button
            type="button"
            onClick={onSearch}
            className="hidden h-9 w-64 items-center gap-2 rounded-xl border border-line bg-paper-soft/65 px-3 text-xs text-ink-soft/60 transition hover:border-line-strong hover:bg-paper-soft md:flex"
          >
            <Search className="size-3.5" />
            <span className="flex-1 text-start">{t("shell.search")}</span>
            <span className="rounded-md border border-line px-1.5 py-0.5 text-[9px] font-bold">
              ⌘K
            </span>
          </button>

          <span className="hidden text-[11px] font-semibold text-ink-soft lg:block">
            {formatDateLong(todayIso(timeZone), locale, timeZone)}
          </span>

          <button
            type="button"
            onClick={toggleLocale}
            className="grid size-9 place-items-center rounded-xl border border-line bg-paper-soft/60 text-ink-soft transition hover:bg-paper-soft hover:text-ink"
            aria-label="Toggle language"
            title={t("shell.language")}
          >
            <Globe className="size-4" />
          </button>

          <button
            type="button"
            className="relative grid size-9 place-items-center rounded-xl border border-line bg-paper-soft/60 text-ink-soft transition hover:bg-paper-soft hover:text-ink"
            aria-label={t("shell.notifications")}
          >
            <Bell className="size-4" />
            <span className="absolute end-2 top-2 size-1.5 rounded-full bg-clay ring-2 ring-paper" />
          </button>

          <Link
            href="/app/tee-sheet?new=1"
            className={buttonClasses({ variant: "primary", size: "sm", className: "h-9" })}
          >
            <Plus className="size-3.5" />
            <span className="hidden sm:inline">{t("shell.newBooking")}</span>
          </Link>

          <div className="ms-1 grid size-9 place-items-center rounded-full bg-pine text-[11px] font-bold text-brass-soft">
            {initials(user?.name ?? "TG")}
          </div>
        </div>
      </div>
    </header>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, loading, tenant } = useSession();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    if (!loading && !session) {
      router.replace("/login");
    }
  }, [loading, session, router]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((current) => !current);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (loading || !tenant) {
    return (
      <div className="grid min-h-screen place-items-center pine-wash">
        <div className="flex flex-col items-center gap-5 text-paper-soft">
          <LogoMark className="size-12 animate-pulse-soft text-brass" />
          <p className="font-display text-lg tracking-[-0.02em]">Opening the club…</p>
          <div className="h-1 w-32 overflow-hidden rounded-full bg-paper/15">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-brass" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen bg-paper"
      style={
        {
          "--brand": tenant.brand?.primary ?? "#0b3b2e",
          "--brand-soft": tenant.brand?.primary ?? "#14523f",
          "--accent": tenant.brand?.accent ?? "#c8a24a",
          "--surface": tenant.brand?.surface ?? "#f7f3e9",
        } as CSSProperties
      }
    >
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="app-main">
        <Topbar onMenu={() => setMenuOpen(true)} onSearch={() => setCommandOpen(true)} />
        <main className="mx-auto max-w-[1500px] px-4 pb-20 pt-6 sm:px-6 lg:px-8 lg:pt-8">
          {children}
        </main>
      </div>
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />
    </div>
  );
}
