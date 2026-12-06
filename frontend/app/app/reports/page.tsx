"use client";

import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  CircleDollarSign,
  Flag,
  Percent,
  ReceiptText,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { AreaChart, BarChart, Donut } from "@/components/charts";
import { useLocale, useSession } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader, StatCard } from "@/components/ui/page";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import {
  addDaysIso,
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatNumber,
  formatPct,
  todayIso,
} from "@/lib/format";
import type { Analytics, TrialBalance } from "@/lib/types";

const paymentColors: Record<string, string> = {
  card: "#14523f",
  cash: "#c8a24a",
  apple_pay: "#b75c3b",
  stc_pay: "#5f9f7b",
  bank_transfer: "#7b8f7a",
  house_account: "#9b8ec4",
};

const ranges = [
  { id: "7", label: "7 days", days: 6 },
  { id: "30", label: "30 days", days: 29 },
  { id: "90", label: "90 days", days: 89 },
];

export default function ReportsPage() {
  const { t, locale } = useLocale();
  const { tenant } = useSession();
  const currency = tenant?.currency ?? "SAR";
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const today = todayIso(timeZone);

  const [to, setTo] = useState(today);
  const [from, setFrom] = useState(addDaysIso(today, -29));
  const [preset, setPreset] = useState("30");

  const analyticsQuery = useQuery({
    queryKey: ["analytics", "range", from, to],
    queryFn: () => api.get<Analytics>(`/api/analytics/summary?from=${from}&to=${to}`),
  });

  const trialQuery = useQuery({
    queryKey: ["trial-balance"],
    queryFn: () => api.get<TrialBalance>("/api/ledger/trial-balance"),
  });

  const analytics = analyticsQuery.data;
  const trial = trialQuery.data;

  const revenueSeries = useMemo(
    () =>
      (analytics?.dailyRevenue ?? []).map((point) => ({
        label: formatDate(point.date, locale, { day: "numeric", month: "short" }, timeZone),
        value: point.revenueCents / 100,
      })),
    [analytics, locale, timeZone],
  );

  const roundsSeries = useMemo(
    () =>
      (analytics?.dailyRounds ?? []).map((point) => ({
        label: formatDate(point.date, locale, { day: "numeric", month: "short" }, timeZone),
        value: point.players,
      })),
    [analytics, locale, timeZone],
  );

  const paymentSegments = useMemo(
    () =>
      (analytics?.paymentMix ?? []).map((entry) => ({
        label: t(`pos.${entry.method}`),
        value: entry.totalCents,
        color: paymentColors[entry.method] ?? "#7b8f7a",
      })),
    [analytics, t],
  );

  function applyPreset(days: number, id: string) {
    setPreset(id);
    setTo(today);
    setFrom(addDaysIso(today, -days));
  }

  if (analyticsQuery.isError) {
    return (
      <ErrorState
        title="The club numbers did not load"
        description="Check the API connection and try again."
        action={<Button onClick={() => void analyticsQuery.refetch()}>Try again</Button>}
      />
    );
  }

  const balanced = trial ? trial.totals.debitCents === trial.totals.creditCents : false;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Club intelligence"
        title={t("reports.title")}
        subtitle={t("reports.subtitle")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-line bg-paper-soft/60 p-1">
              {ranges.map((range) => (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => applyPreset(range.days, range.id)}
                  className={
                    preset === range.id
                      ? "h-8 rounded-lg bg-pine px-2.5 text-[10px] font-bold text-paper-soft"
                      : "h-8 rounded-lg px-2.5 text-[10px] font-semibold text-ink-soft transition hover:bg-ink/5"
                  }
                >
                  {range.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-line bg-paper-soft/60 p-1">
              <Input
                type="date"
                value={from}
                onChange={(event) => {
                  setFrom(event.target.value);
                  setPreset("custom");
                }}
                className="h-8 w-32 rounded-lg border-0 bg-transparent px-2 text-[10px] shadow-none focus:ring-0"
              />
              <span className="text-ink-soft/40">→</span>
              <Input
                type="date"
                value={to}
                onChange={(event) => {
                  setTo(event.target.value);
                  setPreset("custom");
                }}
                className="h-8 w-32 rounded-lg border-0 bg-transparent px-2 text-[10px] shadow-none focus:ring-0"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                void analyticsQuery.refetch();
                void trialQuery.refetch();
              }}
              className={buttonClasses({ variant: "secondary", size: "sm", className: "h-10" })}
            >
              Refresh
              <ArrowUpRight className="size-3.5" />
            </button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {analyticsQuery.isLoading ? (
          Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-32" />)
        ) : (
          <>
            <StatCard
              label={t("reports.revenue")}
              value={formatCurrencyCompact(analytics?.revenue.totalCents ?? 0, currency, locale)}
              hint={`${formatDate(from, locale, undefined, timeZone)} — ${formatDate(to, locale, undefined, timeZone)}`}
              icon={<CircleDollarSign className="size-4" />}
              accent
            />
            <StatCard
              label={t("reports.posRevenue")}
              value={formatCurrencyCompact(analytics?.revenue.posCents ?? 0, currency, locale)}
              hint={`${formatNumber(analytics?.operations.orders ?? 0, locale)} orders`}
              icon={<ReceiptText className="size-4" />}
            />
            <StatCard
              label={t("reports.bookingRevenue")}
              value={formatCurrencyCompact(analytics?.revenue.bookingCents ?? 0, currency, locale)}
              hint={`${formatNumber(analytics?.operations.bookings ?? 0, locale)} bookings`}
              icon={<Flag className="size-4" />}
            />
            <StatCard
              label={t("reports.rounds")}
              value={formatNumber(analytics?.operations.players ?? 0, locale)}
              hint={`${formatPct(analytics?.operations.occupancyPct ?? 0, locale)} ${t("reports.occupancy").toLowerCase()}`}
              icon={<Users className="size-4" />}
            />
          </>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.65fr)]">
        <Card className="p-5">
          <CardHeader
            eyebrow={t("reports.range")}
            title={t("reports.dailyRevenue")}
            description={`${formatCurrency(analytics?.revenue.totalCents ?? 0, currency, locale)} across ${formatNumber(
              analytics?.operations.orders ?? 0,
              locale,
            )} orders.`}
            action={
              <Badge tone="pine" dot="bg-pine-soft">
                {formatPct(analytics?.operations.occupancyPct ?? 0, locale)}
              </Badge>
            }
          />
          {analyticsQuery.isLoading ? (
            <Skeleton className="mt-5 h-48" />
          ) : (
            <>
              <div className="mt-5">
                <AreaChart data={revenueSeries} height={210} />
              </div>
              <div className="mt-3 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-soft/45">
                <span>{formatDate(from, locale, { day: "numeric", month: "short" }, timeZone)}</span>
                <span>{formatDate(to, locale, { day: "numeric", month: "short" }, timeZone)}</span>
              </div>
            </>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader
            eyebrow={t("reports.occupancy")}
            title={t("reports.paymentMix")}
            description="How the club got paid."
          />
          {analyticsQuery.isLoading ? (
            <Skeleton className="mt-6 h-48" />
          ) : (analytics?.paymentMix.length ?? 0) === 0 ? (
            <div className="mt-6 grid h-48 place-items-center rounded-2xl border border-dashed border-line text-xs text-ink-soft/60">
              No payments in this range.
            </div>
          ) : (
            <div className="mt-5 flex flex-col items-center gap-5">
              <Donut
                segments={paymentSegments}
                label={formatCurrencyCompact(analytics?.revenue.collectedCents ?? 0, currency, locale)}
                sublabel="Collected"
              />
              <div className="w-full space-y-2">
                {analytics?.paymentMix.map((entry) => (
                  <div key={entry.method} className="flex items-center gap-2 text-[10px]">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: paymentColors[entry.method] ?? "#7b8f7a" }}
                    />
                    <span className="min-w-0 flex-1 truncate capitalize text-ink-soft">
                      {t(`pos.${entry.method}`)}
                    </span>
                    <span className="font-semibold text-ink">
                      {formatCurrencyCompact(entry.totalCents, currency, locale)}
                    </span>
                    <span className="w-8 text-end text-ink-soft/45">{entry.orders}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5">
          <CardHeader
            eyebrow={t("reports.rounds")}
            title="Daily players"
            description={`${formatNumber(analytics?.operations.players ?? 0, locale)} players in range.`}
          />
          {analyticsQuery.isLoading ? (
            <Skeleton className="mt-5 h-36" />
          ) : (
            <div className="mt-5">
              <BarChart data={roundsSeries} height={156} />
              <div className="mt-3 flex items-center justify-between text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-soft/45">
                <span>{formatDate(from, locale, { day: "numeric", month: "short" }, timeZone)}</span>
                <span>{formatDate(to, locale, { day: "numeric", month: "short" }, timeZone)}</span>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader
            eyebrow="Revenue / round"
            title={t("reports.topProducts")}
            description="The shelf, ranked by revenue."
          />
          {analyticsQuery.isLoading ? (
            <div className="mt-5 space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-8" />
              ))}
            </div>
          ) : (analytics?.topProducts.length ?? 0) === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-line p-6 text-center text-xs text-ink-soft/55">
              No product sales in this range.
            </p>
          ) : (
            <div className="mt-5 space-y-3">
              {analytics?.topProducts.slice(0, 6).map((product, index) => {
                const max = Math.max(...(analytics?.topProducts.map((row) => row.revenueCents) ?? [1]), 1);
                return (
                  <div key={product.name}>
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="min-w-0 truncate font-medium text-ink">
                        <span className="me-1.5 text-[9px] font-bold text-ink-soft/35">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        {product.name}
                      </span>
                      <span className="shrink-0 font-semibold text-ink">
                        {formatCurrencyCompact(product.revenueCents, currency, locale)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/6">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-pine to-brass"
                        style={{ width: `${Math.max((product.revenueCents / max) * 100, 3)}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[9px] text-ink-soft/45">{product.qty} sold</p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <CardHeader
            eyebrow={t("reports.trialBalance")}
            title="Ledger health"
            description="Every transaction, both sides."
            action={
              balanced ? (
                <Badge tone="moss" dot="bg-moss">
                  {t("reports.balanced")}
                </Badge>
              ) : (
                <Badge tone="clay" dot="bg-clay">
                  Review needed
                </Badge>
              )
            }
          />
          {trialQuery.isLoading ? (
            <div className="mt-5 space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-9" />
              ))}
            </div>
          ) : trialQuery.isError ? (
            <p className="mt-6 rounded-xl border border-dashed border-line p-6 text-center text-xs text-ink-soft/55">
              The ledger could not be loaded.
            </p>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-line bg-paper/45 p-3">
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                    {t("reports.debit")}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {formatCurrency(trial?.totals.debitCents ?? 0, currency, locale)}
                  </p>
                </div>
                <div className="rounded-xl border border-line bg-paper/45 p-3">
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                    {t("reports.credit")}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink">
                    {formatCurrency(trial?.totals.creditCents ?? 0, currency, locale)}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-brass/20 bg-brass/8 p-3">
                {balanced ? (
                  <CheckCircle2 className="size-4 shrink-0 text-pine-soft" />
                ) : (
                  <Percent className="size-4 shrink-0 text-clay" />
                )}
                <p className="text-[10px] leading-relaxed text-ink-soft">
                  {balanced
                    ? "Debits and credits match. The double-entry ledger is in balance."
                    : "Debits and credits do not match. Inspect the ledger entries."}
                </p>
              </div>
            </>
          )}
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <CardHeader
            eyebrow="Double-entry"
            title={t("reports.trialBalance")}
            description="Account balances across the club ledger."
          />
          <Badge tone="outline">
            <CalendarDays className="size-3" />
            As of {formatDate(today, locale, { day: "numeric", month: "short", year: "numeric" }, timeZone)}
          </Badge>
        </div>
        {trialQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-11" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-start">
              <thead>
                <tr className="border-b border-line bg-paper-deep/25 text-[9px] font-bold uppercase tracking-[0.13em] text-moss">
                  <th className="px-5 py-2.5 text-start">{t("reports.account")}</th>
                  <th className="px-3 py-2.5 text-start">Type</th>
                  <th className="px-3 py-2.5 text-end">{t("reports.debit")}</th>
                  <th className="px-3 py-2.5 text-end">{t("reports.credit")}</th>
                  <th className="px-5 py-2.5 text-end">{t("reports.balance")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {trial?.accounts.map((account) => (
                  <tr key={account.code} className="text-xs transition hover:bg-paper/50">
                    <td className="px-5 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-ink-soft/45">{account.code}</span>
                        <span className="font-medium text-ink">{account.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone="outline">{account.type}</Badge>
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums text-ink-soft">
                      {formatCurrency(account.debitCents, currency, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end tabular-nums text-ink-soft">
                      {formatCurrency(account.creditCents, currency, locale)}
                    </td>
                    <td className="px-5 py-2.5 text-end font-semibold tabular-nums text-ink">
                      {formatCurrency(account.balanceCents, currency, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-paper-deep/30 text-xs font-semibold text-ink">
                  <td className="px-5 py-3" colSpan={2}>
                    {t("common.total")}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {formatCurrency(trial?.totals.debitCents ?? 0, currency, locale)}
                  </td>
                  <td className="px-3 py-3 text-end tabular-nums">
                    {formatCurrency(trial?.totals.creditCents ?? 0, currency, locale)}
                  </td>
                  <td className="px-5 py-3 text-end">
                    {balanced ? (
                      <Badge tone="moss" dot="bg-moss">
                        {t("reports.balanced")}
                      </Badge>
                    ) : (
                      <Badge tone="clay" dot="bg-clay">
                        Review
                      </Badge>
                    )}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
