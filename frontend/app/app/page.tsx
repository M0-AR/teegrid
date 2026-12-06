"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  Clock,
  ShoppingBag,
  Sparkles,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { AreaChart } from "@/components/charts";
import { useLocale, useSession } from "@/components/providers";
import { CourseMap, type CourseMarker } from "@/components/three/course-map";
import { Badge, BookingStatusBadge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, StatCard } from "@/components/ui/page";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import {
  formatCurrency,
  formatCurrencyCompact,
  formatDateLong,
  formatNumber,
  formatPct,
  formatTime,
  initials,
  todayIso,
} from "@/lib/format";
import type { Analytics, Bootstrap, TeeSheet } from "@/lib/types";

export default function DashboardPage() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const currency = tenant?.currency ?? "SAR";
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const today = todayIso(timeZone);

  const quickActions = [
    {
      label: t("dashboard.newBooking"),
      sub: t("dashboard.newBookingSub"),
      href: "/app/tee-sheet?new=1",
      icon: CalendarDays,
    },
    {
      label: t("dashboard.addCustomer"),
      sub: t("dashboard.addCustomerSub"),
      href: "/app/customers?new=1",
      icon: Users,
    },
    {
      label: t("dashboard.openPos"),
      sub: t("dashboard.openPosSub"),
      href: "/app/pos",
      icon: ShoppingBag,
    },
    {
      label: t("dashboard.viewReports"),
      sub: t("dashboard.viewReportsSub"),
      href: "/app/reports",
      icon: BarChart3,
    },
  ];

  const bootstrapQuery = useQuery({
    queryKey: ["bootstrap"],
    queryFn: () => api.get<Bootstrap>("/api/bootstrap"),
  });
  const analyticsQuery = useQuery({
    queryKey: ["analytics", "summary"],
    queryFn: () => api.get<Analytics>("/api/analytics/summary"),
  });
  const teeSheetQuery = useQuery({
    queryKey: ["tee-sheet", today],
    queryFn: () => api.get<TeeSheet>(`/api/tee-sheet?date=${today}`),
  });

  const markers = useMemo<CourseMarker[]>(
    () =>
      (teeSheetQuery.data?.slots ?? [])
        .filter((slot) => slot.booking)
        .slice(0, 10)
        .map((slot) => ({
          id: slot.booking!.id,
          label: slot.booking!.customerName ?? slot.booking!.ref,
          timeLabel: formatTime(slot.startTime, locale),
          status: slot.booking!.status === "checked_in" ? "checked_in" : "confirmed",
          players: slot.booking!.players.length,
          ref: slot.booking!.ref,
        })),
    [teeSheetQuery.data, locale],
  );

  const selected = markers.find((marker) => marker.id === selectedId) ?? markers[0] ?? null;
  const nextGroups = (teeSheetQuery.data?.slots ?? []).filter((slot) => slot.booking).slice(0, 5);
  const stats = teeSheetQuery.data?.stats;
  const occupancy = stats?.occupancyPct ?? analyticsQuery.data?.operations.occupancyPct ?? 0;
  const analytics = analyticsQuery.data;
  const topProducts = analytics?.topProducts ?? [];
  const maxProduct = Math.max(...topProducts.map((product) => product.revenueCents), 1);
  const greetingName = user?.name.split(" ")[0] ?? "there";
  const metrics = bootstrapQuery.data?.metrics;
  const todayOccupancy =
    metrics && metrics.todaySlots > 0
      ? (metrics.todayBookedSlots / metrics.todaySlots) * 100
      : occupancy;
  const yesterdayOccupancy =
    metrics && metrics.yesterdaySlots > 0
      ? (metrics.yesterdayBookedSlots / metrics.yesterdaySlots) * 100
      : 0;

  function percentTrend(current: number, previous: number) {
    if (previous === 0) {
      return current > 0 ? { value: t("dashboard.new"), positive: true } : undefined;
    }

    const delta = Number((((current - previous) / previous) * 100).toFixed(1));
    return {
      value: `${delta >= 0 ? "+" : ""}${formatNumber(delta, locale)}%`,
      positive: delta >= 0,
    };
  }

  function pointTrend(current: number, previous: number) {
    const delta = Number((current - previous).toFixed(1));
    return {
      value: `${delta >= 0 ? "+" : ""}${formatNumber(delta, locale)} ${t("dashboard.points")}`,
      positive: delta >= 0,
    };
  }

  if (bootstrapQuery.isError || teeSheetQuery.isError) {
    return (
      <ErrorState
        title="The club is out of reach"
        description="The API did not respond. Check that the backend is running on port 4000."
        action={
          <button
            type="button"
            onClick={() => {
              void bootstrapQuery.refetch();
              void teeSheetQuery.refetch();
            }}
            className={buttonClasses({ variant: "secondary" })}
          >
            Try again
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("dashboard.eyebrow")}
        title={
          locale === "en" ? (
            <>
              Good morning, <span className="italic text-pine">{greetingName}</span>.
            </>
          ) : (
            `${t("dashboard.title")}، ${greetingName}.`
          )
        }
        subtitle={`${t("dashboard.subtitle")} ${formatDateLong(today, locale, timeZone)}.`}
        actions={
          <>
            <div className="hidden items-center gap-2 rounded-2xl border border-line bg-paper-soft/60 px-3.5 py-2 text-xs font-semibold text-ink-soft sm:flex">
              <Clock className="size-3.5 text-brass" />
              {formatDateLong(today, locale, timeZone)}
            </div>
            <Link
              href="/app/tee-sheet"
              className={buttonClasses({ variant: "secondary", size: "sm", className: "h-10" })}
            >
              {t("dashboard.viewTeeSheet")}
              <ArrowUpRight className="size-3.5 rtl:rotate-90" />
            </Link>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {bootstrapQuery.isLoading ? (
          Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-36" />)
        ) : (
          <>
            <StatCard
              label={t("dashboard.revenueToday")}
              value={formatCurrencyCompact(
                metrics?.todayRevenueCents ?? 0,
                currency,
                locale,
              )}
              hint={t("common.today")}
              icon={<CircleDollarSign className="size-4" />}
              accent
              trend={percentTrend(
                metrics?.todayRevenueCents ?? 0,
                metrics?.yesterdayRevenueCents ?? 0,
              )}
            />
            <StatCard
              label={t("dashboard.bookingsToday")}
              value={formatNumber(metrics?.todayBookings ?? 0, locale)}
              hint={`${formatNumber(metrics?.todayBookedSlots ?? 0, locale)} / ${formatNumber(metrics?.todaySlots ?? 0, locale)} ${t("dashboard.slots")}`}
              icon={<CalendarDays className="size-4" />}
              trend={percentTrend(
                metrics?.todayBookings ?? 0,
                metrics?.yesterdayBookings ?? 0,
              )}
            />
            <StatCard
              label={t("dashboard.customers")}
              value={formatNumber(metrics?.customers ?? 0, locale)}
              hint={t("dashboard.lifetimeProfiles")}
              icon={<Users className="size-4" />}
              trend={
                (metrics?.newCustomers7d ?? 0) > 0
                  ? {
                      value: `${formatNumber(metrics?.newCustomers7d ?? 0, locale)} ${t("dashboard.new")}`,
                      positive: true,
                    }
                  : undefined
              }
            />
            <StatCard
              label={t("dashboard.occupancy")}
              value={formatPct(todayOccupancy, locale)}
              hint={`${formatNumber(stats?.openSlots ?? 0, locale)} ${t("dashboard.open")}`}
              icon={<BarChart3 className="size-4" />}
              trend={pointTrend(todayOccupancy, yesterdayOccupancy)}
            />
          </>
        )}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.75fr)]">
        <Card className="relative overflow-hidden p-2.5">
          <div className="relative">
            <CourseMap
              markers={markers}
              selectedId={selected?.id}
              onSelect={setSelectedId}
              className="min-h-[420px] sm:min-h-[520px]"
            />
            {selected ? (
              <div className="absolute end-4 top-16 z-20 hidden w-64 rounded-2xl border border-paper/12 bg-pine-deep/65 p-4 text-paper-soft shadow-lift backdrop-blur-xl sm:block">
                <div className="flex items-center justify-between">
                  <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-paper/45">
                    {t("dashboard.selectedGroup")}
                  </p>
                  <Badge tone="brass" className="border-brass/30 bg-brass/20 text-brass-soft">
                    {selected.timeLabel}
                  </Badge>
                </div>
                <p className="mt-2 truncate font-display text-xl tracking-[-0.02em]">
                  {selected.label}
                </p>
                <p className="mt-0.5 text-[11px] text-paper/55">
                  {selected.players} {t("dashboard.players")} · {selected.ref}
                </p>
                <div className="mt-4 flex items-center gap-2">
                  <div className="flex -space-x-1.5 rtl:space-x-reverse">
                    {Array.from({ length: Math.min(selected.players, 4) }).map((_, index) => (
                      <span
                        key={index}
                        className="grid size-6 place-items-center rounded-full border border-pine-deep bg-brass text-[8px] font-bold text-pine-deep"
                      >
                        {index + 1}
                      </span>
                    ))}
                  </div>
                  <span className="text-[10px] text-paper/50">
                    {selected.status === "checked_in" ? t("dashboard.checkedIn") : t("dashboard.confirmed")}
                  </span>
                </div>
                <Link
                  href={`/app/tee-sheet?date=${today}`}
                  className="mt-4 flex items-center justify-between rounded-xl border border-paper/10 bg-paper/5 px-3 py-2 text-[10px] font-semibold text-paper/70 transition hover:bg-paper/10"
                >
                  {t("tee.slotDetails")}
                  <ArrowUpRight className="size-3" />
                </Link>
              </div>
            ) : null}
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <CardHeader
              eyebrow={t("common.today")}
              title={t("tee.title")}
              description={`${formatNumber(stats?.bookedPlayers ?? 0, locale)} ${t("common.players").toLowerCase()} ${t("dashboard.onSheet")}.`}
              action={
                <Badge tone="pine" dot="bg-pine-soft">
                  {formatPct(occupancy, locale)}
                </Badge>
              }
            />
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-ink/7">
              <div
                className="h-full rounded-full bg-gradient-to-r from-pine to-brass transition-all duration-700"
                style={{ width: `${Math.min(occupancy, 100)}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-[10px] font-semibold text-ink-soft/60">
              <span>{formatNumber(stats?.slots ?? 0, locale)} {t("dashboard.slots")}</span>
              <span>{formatNumber(stats?.openSlots ?? 0, locale)} {t("dashboard.open")}</span>
            </div>

            <div className="mt-5 space-y-2">
              {nextGroups.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-3 text-xs text-ink-soft">
                  {t("dashboard.noBookings")}
                </p>
              ) : (
                nextGroups.map((slot) => (
                  <div
                    key={slot.id}
                    className="flex items-center gap-3 rounded-xl border border-transparent px-1 py-1.5 transition hover:border-line hover:bg-paper/40"
                  >
                    <span className="w-12 shrink-0 text-[11px] font-bold text-pine">
                      {formatTime(slot.startTime, locale)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">
                        {slot.booking?.customerName ?? slot.booking?.ref}
                      </p>
                      <p className="text-[10px] text-ink-soft/55">{slot.courseName}</p>
                    </div>
                    <span className="rounded-full bg-pine/7 px-2 py-1 text-[10px] font-bold text-pine">
                      {slot.booking?.players.length ?? 0}
                    </span>
                  </div>
                ))
              )}
            </div>
            <Link
              href="/app/tee-sheet"
              className="mt-4 flex items-center justify-between border-t border-line pt-3 text-[11px] font-semibold text-ink-soft transition hover:text-ink"
            >
              {t("dashboard.viewTeeSheet")}
              <ArrowUpRight className="size-3.5" />
            </Link>
          </Card>

          <Card className="p-4">
            <p className="px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-moss">
              {t("dashboard.quickActions")}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="group rounded-2xl border border-line bg-paper/40 p-3 transition hover:-translate-y-0.5 hover:border-pine/20 hover:bg-paper-soft hover:shadow-card"
                  >
                    <span className="grid size-8 place-items-center rounded-xl bg-pine/7 text-pine transition group-hover:bg-pine group-hover:text-brass-soft">
                      <Icon className="size-4" />
                    </span>
                    <p className="mt-2.5 text-[11px] font-semibold text-ink">{action.label}</p>
                    <p className="mt-0.5 text-[9px] leading-tight text-ink-soft/60">{action.sub}</p>
                  </Link>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <Card className="p-5 sm:p-6">
          <CardHeader
            eyebrow={t("dashboard.performance")}
            title={t("dashboard.performance")}
            description={t("dashboard.performanceSub")}
            action={
              <Link
                href="/app/reports"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft transition hover:text-ink"
              >
                {t("common.viewAll")}
                <ArrowUpRight className="size-3" />
              </Link>
            }
          />
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                {t("common.revenue")}
              </p>
              <p className="mt-1 font-display text-2xl tracking-[-0.03em] text-ink">
                {formatCurrencyCompact(analytics?.revenue.totalCents ?? 0, currency, locale)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                {t("common.bookings")}
              </p>
              <p className="mt-1 font-display text-2xl tracking-[-0.03em] text-ink">
                {formatNumber(analytics?.operations.bookings ?? 0, locale)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                {t("reports.players")}
              </p>
              <p className="mt-1 font-display text-2xl tracking-[-0.03em] text-ink">
                {formatNumber(analytics?.operations.players ?? 0, locale)}
              </p>
            </div>
          </div>
          {analyticsQuery.isLoading ? (
            <Skeleton className="mt-5 h-44" />
          ) : (
            <div className="mt-4">
              <AreaChart
                data={(analytics?.dailyRevenue ?? []).map((day) => ({
                  label: day.date,
                  value: day.revenueCents,
                }))}
                height={170}
              />
              <div className="mt-1 flex justify-between text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft/45">
                <span>{analytics?.range.from}</span>
                <span>{analytics?.range.to}</span>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5 sm:p-6">
          <CardHeader
            eyebrow={t("dashboard.last30Days")}
            title={t("dashboard.topProducts")}
            description={t("dashboard.topProductsSub")}
          />
          <div className="mt-5 space-y-4">
            {topProducts.length === 0 ? (
              <p className="text-xs text-ink-soft">{t("dashboard.noProductSales")}</p>
            ) : (
              topProducts.slice(0, 5).map((product, index) => (
                <div key={product.name}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="grid size-5 shrink-0 place-items-center rounded-md bg-pine/7 text-[9px] font-bold text-pine">
                        {index + 1}
                      </span>
                      <span className="truncate font-medium text-ink">{product.name}</span>
                    </span>
                    <span className="shrink-0 font-semibold text-ink">
                      {formatCurrency(product.revenueCents, currency, locale)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/6">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-pine to-moss"
                      style={{ width: `${(product.revenueCents / maxProduct) * 100}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="mt-6 rounded-2xl border border-brass/20 bg-brass/8 p-3.5">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#7b5b10]">
              <Sparkles className="size-3" /> {t("dashboard.managerNote")}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">
              {stats?.openSlots
                ? `${formatNumber(stats.openSlots, locale)} ${t("dashboard.managerNoteOpen")}`
                : t("dashboard.managerNoteFull")}
            </p>
            <Link
              href="/app/tee-sheet"
              className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-pine"
            >
              {t("dashboard.openSheet")} <ArrowUpRight className="size-3" />
            </Link>
          </div>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 pt-5 sm:px-6">
          <CardHeader
            eyebrow={t("common.history")}
            title={t("dashboard.recent")}
            description={t("dashboard.recentSub")}
            action={
              <Link
                href="/app/tee-sheet"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-soft transition hover:text-ink"
              >
                {t("common.viewAll")}
                <ArrowUpRight className="size-3" />
              </Link>
            }
          />
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("common.customer")}</th>
                <th>{t("common.date")}</th>
                <th>{t("common.status")}</th>
                <th className="text-end">{t("common.total")}</th>
              </tr>
            </thead>
            <tbody>
              {bootstrapQuery.isLoading ? (
                <tr>
                  <td colSpan={4}>
                    <Skeleton className="h-10 w-full" />
                  </td>
                </tr>
              ) : (bootstrapQuery.data?.recentBookings ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-ink-soft">
                    {t("dashboard.noBookings")}
                  </td>
                </tr>
              ) : (
                bootstrapQuery.data?.recentBookings.map((booking) => (
                  <tr key={booking.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-8 place-items-center rounded-full bg-pine/8 text-[10px] font-bold text-pine">
                          {initials(
                            [booking.customerFirst, booking.customerLast]
                              .filter(Boolean)
                              .join(" ") || booking.ref,
                          )}
                        </span>
                        <div>
                          <p className="font-semibold text-ink">
                            {[booking.customerFirst, booking.customerLast]
                              .filter(Boolean)
                              .join(" ") || "Guest"}
                          </p>
                          <p className="text-[10px] text-ink-soft/50">{booking.ref}</p>
                        </div>
                      </div>
                    </td>
                    <td className="text-ink-soft">
                      {formatDateLong(booking.playDate, locale, timeZone)} ·{" "}
                      {formatTime(booking.startTime, locale)}
                    </td>
                    <td>
                      <BookingStatusBadge status={booking.status} />
                    </td>
                    <td className="text-end font-semibold">
                      {formatCurrency(booking.totalCents, currency, locale)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
