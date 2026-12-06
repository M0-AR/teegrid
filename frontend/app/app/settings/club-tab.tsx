"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Building2,
  Clock3,
  Coins,
  Globe2,
  Palette,
  Save,
  Sparkles,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useLocale, useSession, useToast } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/input";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { addDaysIso, formatDate, todayIso } from "@/lib/format";
import type { Tenant } from "@/lib/types";

const timezones = [
  "Asia/Riyadh",
  "Asia/Dubai",
  "Asia/Qatar",
  "Asia/Kuwait",
  "Europe/London",
  "America/New_York",
  "UTC",
];

const currencies = ["SAR", "AED", "QAR", "KWD", "USD", "GBP", "EUR"];

const brandPresets = [
  {
    name: "Riyadh dusk",
    primary: "#0E5A43",
    accent: "#D8B56A",
    surface: "#F7F5EF",
  },
  {
    name: "Desert sage",
    primary: "#3F5D4A",
    accent: "#C9A96E",
    surface: "#F3F1E8",
  },
  {
    name: "Coastal brass",
    primary: "#124E4A",
    accent: "#D4A857",
    surface: "#F5F3EB",
  },
];

function useSettingsQuery() {
  return useQuery({
    queryKey: ["settings"],
    queryFn: () => api.get<Tenant>("/api/settings"),
  });
}

function SettingsLoading() {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.55fr)]">
      <Skeleton className="h-[420px]" />
      <Skeleton className="h-[320px]" />
    </div>
  );
}

function SettingsError({ onRetry }: { onRetry: () => void }) {
  return (
    <ErrorState
      title="Settings could not be loaded"
      description="The club configuration service did not respond."
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}

export function ClubTab() {
  const query = useSettingsQuery();

  if (query.isLoading) return <SettingsLoading />;
  if (query.isError || !query.data) {
    return <SettingsError onRetry={() => void query.refetch()} />;
  }

  return <ClubForm key={query.data.id} tenant={query.data} />;
}

function Toggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition",
        checked ? "bg-pine" : "bg-ink/15",
        disabled && "opacity-45",
      )}
    >
      <span
        className={cn(
          "inline-block size-4 rounded-full bg-paper-soft shadow transition",
          checked ? "translate-x-6" : "translate-x-1",
        )}
      />
    </button>
  );
}

function SettingRow({
  icon,
  title,
  description,
  control,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  control: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line bg-paper-soft/50 p-3.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pine/7 text-pine">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft/70">{description}</p>
      </div>
      <div className="shrink-0 pt-1">{control}</div>
    </div>
  );
}

function ClubForm({ tenant }: { tenant: Tenant }) {
  const { t, locale } = useLocale();
  const { user, refresh } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = user?.role === "owner" || user?.role === "manager";

  const settings = tenant.settings ?? {};
  const [name, setName] = useState(tenant.name);
  const [timezone, setTimezone] = useState(tenant.timezone);
  const [currency, setCurrency] = useState(tenant.currency);
  const [tenantLocale, setTenantLocale] = useState<string>(tenant.locale === "ar" ? "ar" : "en");
  const [vat, setVat] = useState(String((settings.vatRateBps ?? 1500) / 100));
  const [bookingWindow, setBookingWindow] = useState(String(settings.bookingWindowDays ?? 14));
  const [requirePayment, setRequirePayment] = useState(Boolean(settings.requirePayment));
  const [enable3d, setEnable3d] = useState(settings.enable3d ?? true);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Tenant>("/api/settings", body),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["settings"], updated);
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      await refresh();
      toast({
        title: t("settings.saved"),
        description: "The club profile and operating rules are now live.",
      });
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "Could not save the club profile.");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const vatNumber = Number(vat);
    const windowNumber = Number(bookingWindow);

    if (!name.trim()) {
      setError("The club needs a name.");
      return;
    }

    if (!Number.isFinite(vatNumber) || vatNumber < 0 || vatNumber > 100) {
      setError("VAT must be between 0 and 100 percent.");
      return;
    }

    if (!Number.isInteger(windowNumber) || windowNumber < 1 || windowNumber > 365) {
      setError("The booking window must be between 1 and 365 days.");
      return;
    }

    mutation.mutate({
      name: name.trim(),
      timezone,
      currency,
      locale: tenantLocale,
      settings: {
        vatRateBps: Math.round(vatNumber * 100),
        bookingWindowDays: windowNumber,
        requirePayment,
        enable3d,
      },
    });
  }

  const windowEnd = formatDate(
    addDaysIso(todayIso(tenant.timezone), Number(bookingWindow) || 14),
    locale,
    { day: "numeric", month: "short" },
    tenant.timezone,
  );

  return (
    <form
      onSubmit={submit}
      className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,0.55fr)]"
    >
      <Card className="p-5">
        <CardHeader
          eyebrow="Club identity"
          title="How the club shows up"
          description="These details appear across the tee sheet, receipts, and booking site."
        />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label={t("settings.clubName")} required className="sm:col-span-2">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={!canManage}
              placeholder="Riyadh Golf Club"
            />
          </Field>
          <Field label={t("settings.timezone")} hint="All tee times and reports use this zone.">
            <Select
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              disabled={!canManage}
            >
              {timezones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("settings.currency")} hint="Stored amounts stay in minor units.">
            <Select
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              disabled={!canManage}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("settings.language")} hint="The default for new team members and the public site.">
            <Select
              value={tenantLocale}
              onChange={(event) => setTenantLocale(event.target.value)}
              disabled={!canManage}
            >
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </Select>
          </Field>
          <Field label="Club slug" hint="Permanent identifier for the club.">
            <Input value={tenant.slug} disabled />
          </Field>
          <Field label={t("settings.vat")} hint="Applied to POS line items at checkout.">
            <div className="relative">
              <Input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={vat}
                onChange={(event) => setVat(event.target.value)}
                disabled={!canManage}
                className="pe-8"
              />
              <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-ink-soft/50">
                %
              </span>
            </div>
          </Field>
          <Field label={t("settings.bookingWindow")} hint="How far ahead the booking site opens.">
            <Input
              type="number"
              min={1}
              max={365}
              value={bookingWindow}
              onChange={(event) => setBookingWindow(event.target.value)}
              disabled={!canManage}
            />
          </Field>
        </div>

        <div className="mt-5 space-y-2">
          <SettingRow
            icon={<Coins className="size-4" />}
            title={t("settings.requirePayment")}
            description="Take payment before confirming a tee time on the public site."
            control={
              <Toggle
                checked={requirePayment}
                onChange={setRequirePayment}
                disabled={!canManage}
              />
            }
          />
          <SettingRow
            icon={<Sparkles className="size-4" />}
            title={t("settings.enable3d")}
            description="Show the living 3D course map on the dashboard and booking experience."
            control={
              <Toggle checked={enable3d} onChange={setEnable3d} disabled={!canManage} />
            }
          />
        </div>

        {error ? (
          <p className="mt-4 rounded-xl border border-clay/20 bg-clay/5 p-3 text-xs font-medium text-clay">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[11px] text-ink-soft/60">
            {canManage ? "Changes are audited with actor and timestamp." : "Only owners and managers can edit."}
          </p>
          {canManage ? (
            <Button type="submit" loading={mutation.isPending} icon={<Save className="size-4" />}>
              {t("settings.save")}
            </Button>
          ) : null}
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="relative overflow-hidden bg-pine p-5 text-paper-soft">
          <div className="pointer-events-none absolute -end-16 -top-20 size-56 rounded-full bg-brass/20 blur-3xl" />
          <div className="relative">
            <span className="grid size-12 place-items-center rounded-2xl bg-paper/10 font-display text-xl text-brass-soft">
              {name
                .split(" ")
                .map((part) => part[0])
                .join("")
                .slice(0, 2)
                .toUpperCase() || "TG"}
            </span>
            <p className="mt-4 font-display text-2xl leading-tight tracking-[-0.03em]">
              {name || "Your club"}
            </p>
            <p className="mt-1 text-[11px] uppercase tracking-[0.16em] text-paper/45">
              {tenant.slug}
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl border border-paper/10 bg-paper/5 p-2.5">
                <p className="text-paper/40">Timezone</p>
                <p className="mt-0.5 font-semibold">{timezone}</p>
              </div>
              <div className="rounded-xl border border-paper/10 bg-paper/5 p-2.5">
                <p className="text-paper/40">Currency</p>
                <p className="mt-0.5 font-semibold">{currency}</p>
              </div>
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <CardHeader
            eyebrow="Operating brief"
            title="What these rules change"
            description="A quick read of the live configuration."
          />
          <div className="mt-4 space-y-3 text-[11px]">
            <div className="flex items-start gap-2.5">
              <Clock3 className="mt-0.5 size-4 shrink-0 text-moss" />
              <p className="text-ink-soft">
                Tee times open <span className="font-semibold text-ink">{bookingWindow} days</span> ahead,
                through <span className="font-semibold text-ink">{windowEnd}</span>.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-moss" />
              <p className="text-ink-soft">
                VAT is charged at{" "}
                <span className="font-semibold text-ink">{vat || "0"}%</span> on taxable products.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Globe2 className="mt-0.5 size-4 shrink-0 text-moss" />
              <p className="text-ink-soft">
                Public booking language defaults to{" "}
                <span className="font-semibold text-ink">{tenantLocale === "ar" ? "Arabic" : "English"}</span>.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Building2 className="mt-0.5 size-4 shrink-0 text-moss" />
              <p className="text-ink-soft">
                3D course map is{" "}
                <span className="font-semibold text-ink">{enable3d ? "enabled" : "hidden"}</span> for this club.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </form>
  );
}

export function BrandingTab() {
  const query = useSettingsQuery();

  if (query.isLoading) return <SettingsLoading />;
  if (query.isError || !query.data) {
    return <SettingsError onRetry={() => void query.refetch()} />;
  }

  return <BrandingForm key={`${query.data.id}-${query.data.updatedAt ?? ""}`} tenant={query.data} />;
}

function BrandingForm({ tenant }: { tenant: Tenant }) {
  const { t } = useLocale();
  const { user, refresh } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = user?.role === "owner" || user?.role === "manager";

  const [primary, setPrimary] = useState(tenant.brand.primary ?? "#0E5A43");
  const [accent, setAccent] = useState(tenant.brand.accent ?? "#D8B56A");
  const [surface, setSurface] = useState(tenant.brand.surface ?? "#F7F5EF");
  const [logoUrl, setLogoUrl] = useState(tenant.brand.logoUrl ?? "");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.patch<Tenant>("/api/settings", body),
    onSuccess: async (updated) => {
      queryClient.setQueryData(["settings"], updated);
      await refresh();
      toast({ title: t("settings.saved"), description: "Brand tokens updated for the club." });
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "Could not save the brand.");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    for (const [label, value] of [
      ["Primary", primary],
      ["Accent", accent],
      ["Surface", surface],
    ] as const) {
      if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
        setError(`${label} colour must be a six-digit hex value.`);
        return;
      }
    }

    mutation.mutate({ brand: { primary, accent, surface, logoUrl: logoUrl.trim() } });
  }

  function applyPreset(preset: (typeof brandPresets)[number]) {
    setPrimary(preset.primary);
    setAccent(preset.accent);
    setSurface(preset.surface);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.7fr)]">
      <Card className="p-5">
        <CardHeader
          eyebrow="Identity"
          title={t("settings.branding")}
          description="Set the palette the club uses across its digital surfaces and printed receipts."
        />

        <div className="mt-5 grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { label: t("settings.brandPrimary"), value: primary, set: setPrimary },
              { label: t("settings.brandAccent"), value: accent, set: setAccent },
              { label: t("settings.brandSurface"), value: surface, set: setSurface },
            ].map((swatch) => (
              <Field key={swatch.label} label={swatch.label}>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={swatch.value}
                    onChange={(event) => swatch.set(event.target.value.toUpperCase())}
                    disabled={!canManage}
                    className="size-11 shrink-0 cursor-pointer rounded-xl border border-line bg-paper-soft p-1"
                    aria-label={`${swatch.label} picker`}
                  />
                  <Input
                    value={swatch.value}
                    onChange={(event) => swatch.set(event.target.value.toUpperCase())}
                    disabled={!canManage}
                    className="font-mono text-[11px] uppercase"
                  />
                </div>
              </Field>
            ))}
          </div>

          <Field
            label={t("settings.logoUrl")}
            hint="A square or wide SVG/PNG works best. Leave empty to use the monogram."
          >
            <Input
              value={logoUrl}
              onChange={(event) => setLogoUrl(event.target.value)}
              disabled={!canManage}
              placeholder="https://club.example.com/logo.svg"
            />
          </Field>

          <div>
            <p className="mb-2 text-xs font-semibold tracking-wide text-ink-soft">Curated palettes</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {brandPresets.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  disabled={!canManage}
                  className="flex items-center gap-2.5 rounded-xl border border-line bg-paper-soft/50 p-2.5 text-start transition hover:border-pine/25 hover:bg-paper-soft disabled:opacity-50"
                >
                  <span className="flex shrink-0 -space-x-1">
                    {[preset.primary, preset.accent, preset.surface].map((color) => (
                      <span
                        key={color}
                        className="size-4 rounded-full border border-paper-soft"
                        style={{ background: color }}
                      />
                    ))}
                  </span>
                  <span className="text-[10px] font-semibold text-ink">{preset.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {error ? (
          <p className="mt-4 rounded-xl border border-clay/20 bg-clay/5 p-3 text-xs font-medium text-clay">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-[11px] text-ink-soft/60">
            {canManage ? "The public booking site picks these up automatically." : "Only owners and managers can edit."}
          </p>
          {canManage ? (
            <Button type="submit" loading={mutation.isPending} icon={<Save className="size-4" />}>
              {t("settings.save")}
            </Button>
          ) : null}
        </div>
      </Card>

      <div className="space-y-4">
        <Card
          className="overflow-hidden p-0"
          style={{ background: surface, borderColor: `${primary}22` }}
        >
          <div className="flex items-center justify-between px-5 py-4" style={{ background: primary }}>
            <div className="flex items-center gap-2">
              <span
                className="grid size-8 place-items-center rounded-lg font-display text-sm"
                style={{ background: accent, color: primary }}
              >
                {tenant.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="text-xs font-semibold" style={{ color: surface }}>
                {tenant.name}
              </span>
            </div>
            <span
              className="rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wider"
              style={{ background: `${surface}25`, color: surface }}
            >
              Live
            </span>
          </div>
          <div className="space-y-3 p-5">
            <p className="font-display text-2xl leading-none" style={{ color: primary }}>
              Twilight nine
            </p>
            <p className="text-[11px] leading-relaxed" style={{ color: `${primary}99` }}>
              A warm preview of how the club palette lands on the booking surface.
            </p>
            <div className="flex items-center gap-2">
              <span
                className="rounded-lg px-3 py-2 text-[10px] font-bold"
                style={{ background: primary, color: surface }}
              >
                Book a tee time
              </span>
              <span
                className="rounded-lg border px-3 py-2 text-[10px] font-bold"
                style={{ borderColor: `${primary}33`, color: primary }}
              >
                View course
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2">
              {[t("settings.brandPrimary"), t("settings.brandAccent"), t("settings.brandSurface")].map(
                (label, index) => (
                  <div
                    key={label}
                    className="rounded-lg border p-2"
                    style={{ borderColor: `${primary}1f`, background: `${surface}80` }}
                  >
                    <span
                      className="block h-1.5 w-6 rounded-full"
                      style={{ background: [primary, accent, `${primary}55`][index] }}
                    />
                    <p className="mt-1.5 text-[8px] font-bold uppercase tracking-wider" style={{ color: `${primary}80` }}>
                      {label}
                    </p>
                  </div>
                ),
              )}
            </div>
          </div>
        </Card>

        <Card className="p-5">
          <CardHeader
            eyebrow="Custom by design"
            title="Every club, its own identity"
            description="Brand tokens are stored per tenant, so each club can feel completely different."
          />
          <div className="mt-4 flex items-start gap-2.5 text-[11px] text-ink-soft">
            <Palette className="mt-0.5 size-4 shrink-0 text-moss" />
            <p>
              Use the palette picker or paste exact hex values. The monogram fallback keeps the club
              recognisable even before a logo is uploaded.
            </p>
          </div>
        </Card>
      </div>
    </form>
  );
}
