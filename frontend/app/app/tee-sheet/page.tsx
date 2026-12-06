"use client";

import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Ban,
  CalendarDays,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wand2,
} from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { useLocale, useSession, useToast } from "@/components/providers";
import { Badge, BookingStatusBadge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader, StatCard } from "@/components/ui/page";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/api";
import {
  addDaysIso,
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatNumber,
  formatPct,
  formatTime,
  initials,
  relativeDay,
  todayIso,
} from "@/lib/format";
import type {
  BookingDetail,
  CustomerRow,
  PlayerType,
  TeeSheet,
  TeeSlot,
} from "@/lib/types";

type PlayerDraft = { firstName: string; lastName: string; playerType: PlayerType };

const slotTone: Record<string, string> = {
  open: "bg-pine",
  booked: "bg-brass",
  checked_in: "bg-[#5f9f7b]",
  blocked: "bg-ink/30",
  event: "bg-clay",
  frozen: "bg-moss",
};

function slotLabel(slot: TeeSlot, t: (key: string) => string) {
  if (slot.booking?.status === "checked_in") return t("dashboard.checkedIn");
  if (slot.booking) return t("tee.booked");
  return t(`tee.${slot.status}`);
}

export default function TeeSheetPage() {
  return (
    <Suspense fallback={<TeeSheetFallback />}>
      <TeeSheetContent />
    </Suspense>
  );
}

function TeeSheetFallback() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-20" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-32" />
        ))}
      </div>
      <Skeleton className="h-24" />
      <Skeleton className="h-72" />
    </div>
  );
}

function TeeSheetContent() {
  const { t, locale } = useLocale();
  const { tenant } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const currency = tenant?.currency ?? "SAR";
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const today = todayIso(timeZone);
  const requestedDate = searchParams.get("date") ?? "";
  const initialDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : today;

  const [date, setDate] = useState(initialDate);
  const [courseId, setCourseId] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [bookingSlot, setBookingSlot] = useState<TeeSlot | null>(null);
  const [autoDismissed, setAutoDismissed] = useState(false);
  const [detailSlot, setDetailSlot] = useState<TeeSlot | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [players, setPlayers] = useState<PlayerDraft[]>([
    { firstName: "", lastName: "", playerType: "public" },
  ]);
  const [customerId, setCustomerId] = useState("");
  const [notes, setNotes] = useState("");

  const teeSheetQuery = useQuery({
    queryKey: ["tee-sheet", date],
    queryFn: () => api.get<TeeSheet>(`/api/tee-sheet?date=${date}`),
  });

  const data = teeSheetQuery.data;
  const courses = useMemo(() => data?.courses ?? [], [data]);
  const slots = useMemo(() => data?.slots ?? [], [data]);
  const activeBookingSlot =
    bookingSlot ??
    (!autoDismissed && searchParams.get("new") === "1"
      ? slots.find((slot) => !slot.booking && slot.status === "open") ?? null
      : null);

  const customersQuery = useQuery({
    queryKey: ["customers", "picker"],
    queryFn: () => api.get<{ customers: CustomerRow[] }>("/api/customers?pageSize=100"),
    enabled: activeBookingSlot !== null,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["tee-sheet"] });
    void queryClient.invalidateQueries({ queryKey: ["analytics"] });
    void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    void queryClient.invalidateQueries({ queryKey: ["customers"] });
  };

  const createBooking = useMutation({
    mutationFn: (payload: {
      slotId: string;
      customerId?: string;
      players: PlayerDraft[];
      notes?: string;
    }) =>
      api.post<BookingDetail>(
        "/api/bookings",
        { ...payload, source: "staff" },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      ),
    onSuccess: (booking) => {
      toast({ title: "Tee time booked", description: `${booking.ref} · ${booking.customerFirst ?? "Guest"}` });
      setBookingSlot(null);
      setAutoDismissed(true);
      invalidate();
    },
    onError: (error) => {
      toast({
        title: "Booking failed",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "confirmed" | "checked_in" | "cancelled" | "no_show" }) =>
      api.patch<BookingDetail>(`/api/bookings/${id}/status`, { status }),
    onSuccess: (_, variables) => {
      toast({
        title: variables.status === "checked_in" ? "Group checked in" : "Booking updated",
      });
      setDetailSlot(null);
      invalidate();
    },
    onError: (error) => {
      toast({
        title: "Could not update booking",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const generateSlots = useMutation({
    mutationFn: (payload: {
      date: string;
      courseId: string;
      startTime: string;
      endTime: string;
      intervalMinutes: number;
      priceCents: number;
    }) => api.post<{ generated: number }>("/api/tee-sheet/generate", payload),
    onSuccess: (result) => {
      toast({ title: `${result.generated} tee times generated` });
      setGenerateOpen(false);
      invalidate();
    },
    onError: (error) => {
      toast({
        title: "Could not generate tee times",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const filtered = useMemo(() => {
    return slots.filter((slot) => {
      if (courseId !== "all" && slot.courseId !== courseId) return false;
      if (statusFilter === "booked" && !slot.booking) return false;
      if (statusFilter === "open" && (slot.booking || slot.status !== "open")) return false;
      if (statusFilter === "blocked" && slot.status !== "blocked") return false;
      if (search.trim()) {
        const haystack = [
          slot.booking?.customerName,
          slot.booking?.ref,
          slot.courseName,
          slot.startTime,
          ...(slot.booking?.players ?? []).flatMap((player) => [player.firstName, player.lastName]),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [slots, courseId, statusFilter, search]);

  const grouped = useMemo(() => {
    const groups = new Map<string, { name: string; slots: TeeSlot[] }>();
    for (const slot of filtered) {
      const group = groups.get(slot.courseId) ?? { name: slot.courseName, slots: [] };
      group.slots.push(slot);
      groups.set(slot.courseId, group);
    }
    return [...groups.values()];
  }, [filtered]);

  function openBooking(slot: TeeSlot) {
    setBookingSlot(slot);
    setCustomerId("");
    setNotes("");
    setPlayers([{ firstName: "", lastName: "", playerType: "public" }]);
  }

  function closeBooking() {
    setBookingSlot(null);
    setAutoDismissed(true);
  }

  function openNewBooking() {
    const nextOpen = slots.find((slot) => !slot.booking && slot.status === "open");
    if (nextOpen) {
      openBooking(nextOpen);
    } else {
      toast({ title: "No open tee times", description: "Choose another date or generate slots.", variant: "error" });
    }
  }

  function selectCustomer(value: string) {
    setCustomerId(value);
    const customer = customersQuery.data?.customers.find((row) => row.id === value);
    if (!customer) return;
    setPlayers((current) => {
      const next = [...current];
      const first = next[0];
      if (first) {
        next[0] = {
          ...first,
          firstName: first.firstName || customer.firstName,
          lastName: first.lastName || customer.lastName,
          playerType: customer.tags.includes("member") ? "member" : first.playerType,
        };
      }
      return next;
    });
  }

  function addPlayer() {
    if (!activeBookingSlot || players.length >= activeBookingSlot.capacity) return;
    setPlayers((current) => [...current, { firstName: "", lastName: "", playerType: "public" }]);
  }

  function removePlayer(index: number) {
    setPlayers((current) => current.filter((_, playerIndex) => playerIndex !== index));
  }

  function submitBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeBookingSlot) return;

    if (players.some((player) => !player.firstName.trim() || !player.lastName.trim())) {
      toast({ title: "Add a name for every player", variant: "error" });
      return;
    }

    createBooking.mutate({
      slotId: activeBookingSlot.id,
      ...(customerId ? { customerId } : {}),
      players,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
  }

  if (teeSheetQuery.isError) {
    return (
      <ErrorState
        title="The tee sheet did not load"
        description="Check the API connection and try again."
        action={<Button onClick={() => void teeSheetQuery.refetch()}>Try again</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Live operations"
        title={t("tee.title")}
        subtitle={t("tee.subtitle")}
        actions={
          <>
            <Button
              variant="secondary"
              icon={<Wand2 className="size-4" />}
              onClick={() => setGenerateOpen(true)}
            >
              {t("tee.generate")}
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={openNewBooking}>
              {t("tee.newBooking")}
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {teeSheetQuery.isLoading ? (
          Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-32" />)
        ) : (
          <>
            <StatCard
              label="Tee times"
              value={formatNumber(data?.stats.slots ?? 0, locale)}
              hint={`${formatNumber(data?.stats.openSlots ?? 0, locale)} open`}
              icon={<CalendarDays className="size-4" />}
              accent
            />
            <StatCard
              label={t("common.players")}
              value={formatNumber(data?.stats.bookedPlayers ?? 0, locale)}
              hint="Booked on this date"
              icon={<Users className="size-4" />}
            />
            <StatCard
              label={t("common.revenue")}
              value={formatCurrencyCompact(data?.stats.revenueCents ?? 0, currency, locale)}
              hint="Green fees & carts"
              icon={<Sparkles className="size-4" />}
            />
            <StatCard
              label={t("common.occupancy")}
              value={formatPct(data?.stats.occupancyPct ?? 0, locale)}
              hint={`${formatNumber(data?.stats.slots ?? 0, locale)} slots today`}
              icon={<CheckCheck className="size-4" />}
            />
          </>
        )}
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDate(addDaysIso(date, -1))}
                className="grid size-9 place-items-center rounded-xl border border-line bg-paper-soft/60 text-ink-soft transition hover:bg-paper-soft hover:text-ink"
                aria-label="Previous day"
              >
                <ChevronLeft className="size-4 rtl:rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setDate(today)}
                className={buttonClasses({
                  variant: date === today ? "primary" : "secondary",
                  size: "sm",
                  className: "h-9",
                })}
              >
                {t("common.today")}
              </button>
              <button
                type="button"
                onClick={() => setDate(addDaysIso(date, 1))}
                className="grid size-9 place-items-center rounded-xl border border-line bg-paper-soft/60 text-ink-soft transition hover:bg-paper-soft hover:text-ink"
                aria-label="Next day"
              >
                <ChevronRight className="size-4 rtl:rotate-180" />
              </button>
              <div className="ms-2 flex items-center gap-2 rounded-xl border border-line bg-paper-soft/60 px-3 py-2">
                <CalendarDays className="size-3.5 text-brass" />
                <input
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  className="bg-transparent text-xs font-semibold text-ink outline-none"
                />
              </div>
              <div className="ms-2 hidden sm:block">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                  {relativeDay(date, locale, timeZone)}
                </p>
                <p className="text-[11px] text-ink-soft/65">{formatDate(date, locale, { weekday: "long", day: "numeric", month: "long" }, timeZone)}</p>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-soft/40" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search group or reference"
                className="h-9 w-full rounded-xl border border-line bg-paper-soft/60 ps-9 pe-3 text-xs text-ink outline-none transition placeholder:text-ink-soft/40 focus:border-pine/30 focus:bg-paper-soft sm:w-64"
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs
              value={courseId}
              onChange={setCourseId}
              items={[
                { id: "all", label: t("tee.allCourses"), count: slots.length },
                ...courses.map((course) => ({
                  id: course.id,
                  label: course.name,
                  count: slots.filter((slot) => slot.courseId === course.id).length,
                })),
              ]}
            />
            <div className="no-scrollbar flex gap-1 overflow-x-auto">
              {[
                { id: "all", label: "All", count: slots.length },
                { id: "booked", label: "Booked", count: slots.filter((slot) => slot.booking).length },
                { id: "open", label: "Open", count: slots.filter((slot) => !slot.booking && slot.status === "open").length },
                { id: "blocked", label: "Blocked", count: slots.filter((slot) => slot.status === "blocked").length },
              ].map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  onClick={() => setStatusFilter(filter.id)}
                  className={
                    statusFilter === filter.id
                      ? "h-8 shrink-0 rounded-lg bg-pine px-2.5 text-[10px] font-bold text-paper-soft"
                      : "h-8 shrink-0 rounded-lg px-2.5 text-[10px] font-semibold text-ink-soft transition hover:bg-ink/5"
                  }
                >
                  {filter.label} <span className="opacity-50">{filter.count}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {teeSheetQuery.isLoading ? (
        <Card className="space-y-2 p-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-16" />
          ))}
        </Card>
      ) : grouped.length === 0 ? (
        <Card className="p-10 text-center">
          <CalendarDays className="mx-auto size-8 text-ink-soft/35" />
          <p className="mt-3 text-sm font-semibold text-ink">{t("tee.noSlots")}</p>
          <p className="mt-1 text-xs text-ink-soft/65">
            Generate a new run of tee times or change the filters.
          </p>
          <Button className="mt-4" variant="secondary" onClick={() => setGenerateOpen(true)}>
            {t("tee.generate")}
          </Button>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <Card key={group.name} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-line bg-paper-deep/30 px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2">
                  <span className="grid size-7 place-items-center rounded-lg bg-pine/8 text-pine">
                    <FlagIcon />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{group.name}</p>
                    <p className="text-[10px] text-ink-soft/50">
                      {group.slots.length} tee times · {formatDate(date, locale, { weekday: "short", day: "numeric", month: "short" }, timeZone)}
                    </p>
                  </div>
                </div>
                <Badge tone="outline">{formatPct(data?.stats.occupancyPct ?? 0, locale)} full</Badge>
              </div>

              <div className="divide-y divide-line">
                {group.slots.map((slot) => {
                  const booked = Boolean(slot.booking);
                  const actionable = booked || slot.status === "open";
                  const activate = () => {
                    if (booked) {
                      setDetailSlot(slot);
                    } else if (slot.status === "open") {
                      openBooking(slot);
                    }
                  };

                  return (
                    <div
                      key={slot.id}
                      role={actionable ? "button" : undefined}
                      tabIndex={actionable ? 0 : undefined}
                      aria-label={actionable ? `${formatTime(slot.startTime, locale)} · ${slotLabel(slot, t)}` : undefined}
                      onClick={actionable ? activate : undefined}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) {
                          return;
                        }

                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          activate();
                        }
                      }}
                      className="group flex cursor-pointer items-stretch gap-0 transition hover:bg-paper/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-pine/40"
                    >
                      <div className="flex w-20 shrink-0 flex-col items-center justify-center border-e border-line/70 px-2 py-3 sm:w-24">
                        <span className="text-sm font-bold tracking-[-0.01em] text-ink">
                          {formatTime(slot.startTime, locale)}
                        </span>
                        <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-soft/45">
                          {slot.capacity} max
                        </span>
                      </div>

                      <div className={`w-1 shrink-0 ${slotTone[slot.booking?.status ?? slot.status] ?? "bg-ink/20"}`} />

                      <div className="min-w-0 flex-1 px-3 py-3 sm:px-4">
                        {booked ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-semibold text-ink">
                                  {slot.booking?.customerName ?? slot.booking?.ref}
                                </p>
                                <BookingStatusBadge
                                  status={slot.booking?.status ?? "confirmed"}
                                  labels={{
                                    confirmed: t("dashboard.confirmed"),
                                    checked_in: t("dashboard.checkedIn"),
                                  }}
                                />
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-ink-soft/60">
                                <span>{slot.booking?.ref}</span>
                                <span className="flex items-center gap-1">
                                  <Users className="size-3" />
                                  {slot.booking?.players.length} {t("common.players").toLowerCase()}
                                </span>
                                {slot.booking?.players.slice(0, 3).map((player) => (
                                  <span
                                    key={player.id}
                                    className="rounded-full bg-ink/5 px-1.5 py-0.5 text-[9px] text-ink-soft"
                                  >
                                    {player.firstName} {player.lastName.charAt(0)}.
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <p className="me-1 text-xs font-semibold text-ink">
                                {formatCurrency(slot.booking?.totalCents ?? 0, currency, locale)}
                              </p>
                              {slot.booking?.status === "confirmed" ? (
                                <Button
                                  size="sm"
                                  variant="subtle"
                                  icon={<CheckCheck className="size-3.5" />}
                                  className="h-8"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    updateStatus.mutate({ id: slot.booking!.id, status: "checked_in" });
                                  }}
                                  loading={
                                    updateStatus.isPending &&
                                    updateStatus.variables?.id === slot.booking?.id &&
                                    updateStatus.variables?.status === "checked_in"
                                  }
                                >
                                  {t("tee.checkIn")}
                                </Button>
                              ) : (
                                <Badge tone="moss" dot="bg-[#5f9f7b]">
                                  {t("dashboard.checkedIn")}
                                </Badge>
                              )}
                              <ChevronRight className="size-4 text-ink-soft/30 transition group-hover:translate-x-0.5 rtl:rotate-180" />
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-semibold text-ink">
                                  {slotLabel(slot, t)}
                                </p>
                                {slot.status === "open" ? (
                                  <Badge tone="pine" dot="bg-pine-soft">
                                    {slot.capacity} {t("tee.spots")}
                                  </Badge>
                                ) : null}
                              </div>
                              <p className="mt-1 text-[10px] text-ink-soft/55">
                                {slot.notes ?? (slot.status === "open" ? "Ready for a new group" : "Not bookable")}
                              </p>
                            </div>
                            <div className="flex items-center gap-3">
                              <p className="text-xs font-semibold text-ink">
                                {formatCurrency(slot.priceCents, currency, locale)}
                              </p>
                              {slot.status === "open" ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  className="h-8"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    openBooking(slot);
                                  }}
                                >
                                  {t("tee.newBooking")}
                                </Button>
                              ) : (
                                <Badge tone="neutral">{t(`tee.${slot.status}`)}</Badge>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={activeBookingSlot !== null}
        onClose={closeBooking}
        title={t("tee.bookingTitle")}
        description={
          activeBookingSlot
            ? `${formatDate(activeBookingSlot.playDate, locale, { weekday: "long", day: "numeric", month: "long" }, timeZone)} · ${formatTime(activeBookingSlot.startTime, locale)} · ${activeBookingSlot.courseName}`
            : undefined
        }
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={closeBooking}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="booking-form"
              loading={createBooking.isPending}
              icon={<ArrowRight className="size-4 rtl:rotate-180" />}
            >
              {t("tee.confirmBooking")}
            </Button>
          </>
        }
      >
        {activeBookingSlot ? (
          <form id="booking-form" onSubmit={submitBooking} className="space-y-5">
            <div className="grid grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-paper/50 p-3 text-center rtl:divide-x-reverse">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">{t("common.time")}</p>
                <p className="mt-1 text-sm font-semibold text-ink">{formatTime(activeBookingSlot.startTime, locale)}</p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">{t("tee.spots")}</p>
                <p className="mt-1 text-sm font-semibold text-ink">{activeBookingSlot.capacity - players.length} left</p>
              </div>
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">{t("common.total")}</p>
                <p className="mt-1 text-sm font-semibold text-pine">
                  {formatCurrency(activeBookingSlot.priceCents * players.length, currency, locale)}
                </p>
              </div>
            </div>

            <Field label={t("tee.selectCustomer")} hint="Optional. Links the booking to a member profile.">
              <Select value={customerId} onChange={(event) => selectCustomer(event.target.value)}>
                <option value="">{t("tee.walkIn")}</option>
                {customersQuery.data?.customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.firstName} {customer.lastName} · {customer.ref}
                  </option>
                ))}
              </Select>
            </Field>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-semibold text-ink-soft">{t("common.players")}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8"
                  icon={<UserPlus className="size-3.5" />}
                  onClick={addPlayer}
                  disabled={players.length >= activeBookingSlot.capacity}
                >
                  {t("tee.addPlayer")}
                </Button>
              </div>
              <div className="space-y-2">
                {players.map((player, index) => (
                  <div
                    key={index}
                    className="grid grid-cols-[1fr_1fr_120px_auto] items-end gap-2 rounded-2xl border border-line bg-paper/35 p-3 max-sm:grid-cols-2"
                  >
                    <Field label={`${t("tee.firstName")} ${index + 1}`}>
                      <Input
                        value={player.firstName}
                        onChange={(event) =>
                          setPlayers((current) =>
                            current.map((row, rowIndex) =>
                              rowIndex === index ? { ...row, firstName: event.target.value } : row,
                            ),
                          )
                        }
                        required
                      />
                    </Field>
                    <Field label={t("tee.lastName")}>
                      <Input
                        value={player.lastName}
                        onChange={(event) =>
                          setPlayers((current) =>
                            current.map((row, rowIndex) =>
                              rowIndex === index ? { ...row, lastName: event.target.value } : row,
                            ),
                          )
                        }
                        required
                      />
                    </Field>
                    <Field label={t("tee.playerType")}>
                      <Select
                        value={player.playerType}
                        onChange={(event) =>
                          setPlayers((current) =>
                            current.map((row, rowIndex) =>
                              rowIndex === index
                                ? { ...row, playerType: event.target.value as PlayerType }
                                : row,
                            ),
                          )
                        }
                      >
                        <option value="public">{t("tee.public")}</option>
                        <option value="member">{t("tee.member")}</option>
                        <option value="guest">{t("tee.guest")}</option>
                        <option value="junior">{t("tee.junior")}</option>
                        <option value="senior">{t("tee.senior")}</option>
                      </Select>
                    </Field>
                    <button
                      type="button"
                      onClick={() => removePlayer(index)}
                      disabled={players.length === 1}
                      className="mb-0.5 grid size-9 place-items-center rounded-xl border border-line text-ink-soft transition hover:border-clay/30 hover:text-clay disabled:opacity-30"
                      aria-label={t("common.remove")}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <Field label={t("tee.customerNote")} hint={t("common.optional")}>
              <Textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                placeholder="Clubs rental, birthday, special requests…"
              />
            </Field>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={detailSlot !== null}
        onClose={() => setDetailSlot(null)}
        title={detailSlot?.booking?.customerName ?? detailSlot?.booking?.ref ?? t("tee.slotDetails")}
        description={
          detailSlot
            ? `${formatDate(detailSlot.playDate, locale, { weekday: "long", day: "numeric", month: "long" }, timeZone)} · ${formatTime(detailSlot.startTime, locale)} · ${detailSlot.courseName}`
            : undefined
        }
        size="md"
        footer={
          detailSlot?.booking ? (
            <>
              {detailSlot.booking.status !== "cancelled" ? (
                <Button
                  variant="ghost"
                  className="text-clay hover:bg-clay/8 hover:text-clay"
                  icon={<Ban className="size-4" />}
                  onClick={() => {
                    if (!window.confirm("Cancel this booking? The tee time will reopen.")) return;
                    updateStatus.mutate({ id: detailSlot.booking!.id, status: "cancelled" });
                  }}
                >
                  {t("tee.cancelBooking")}
                </Button>
              ) : null}
              {detailSlot.booking.status === "confirmed" ? (
                <Button
                  icon={<CheckCheck className="size-4" />}
                  loading={updateStatus.isPending}
                  onClick={() => updateStatus.mutate({ id: detailSlot.booking!.id, status: "checked_in" })}
                >
                  {t("tee.checkIn")}
                </Button>
              ) : null}
            </>
          ) : null
        }
      >
        {detailSlot?.booking ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-2xl border border-line bg-paper/45 p-4">
              <div>
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                  {t("tee.reference")}
                </p>
                <p className="mt-1 font-mono text-sm font-semibold text-ink">{detailSlot.booking.ref}</p>
              </div>
              <BookingStatusBadge status={detailSlot.booking.status} />
            </div>

            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                {t("common.players")}
              </p>
              <div className="space-y-2">
                {detailSlot.booking.players.map((player) => (
                  <div
                    key={player.id}
                    className="flex items-center gap-3 rounded-xl border border-line bg-paper-soft/50 p-2.5"
                  >
                    <span className="grid size-8 place-items-center rounded-full bg-pine text-[10px] font-bold text-brass-soft">
                      {initials(`${player.firstName} ${player.lastName}`)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">
                        {player.firstName} {player.lastName}
                      </p>
                      <p className="text-[10px] capitalize text-ink-soft/55">{player.playerType}</p>
                    </div>
                    {player.checkedInAt ? (
                      <Badge tone="moss" dot="bg-moss">
                        checked in
                      </Badge>
                    ) : (
                      <Badge tone="outline">expected</Badge>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-line bg-paper/40 p-3">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                  {t("common.total")}
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {formatCurrency(detailSlot.booking.totalCents, currency, locale)}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-paper/40 p-3">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                  {t("common.time")}
                </p>
                <p className="mt-1 text-sm font-semibold text-ink">
                  {formatTime(detailSlot.startTime, locale)}
                </p>
              </div>
            </div>

            {detailSlot.booking.notes ? (
              <div className="rounded-xl border border-brass/20 bg-brass/8 p-3">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-[#7b5b10]">
                  {t("common.notes")}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  {detailSlot.booking.notes}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <GenerateModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        courses={courses}
        date={date}
        timeZone={timeZone}
        loading={generateSlots.isPending}
        onSubmit={(payload) => generateSlots.mutate({ ...payload, date })}
      />
    </div>
  );
}

function FlagIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-4" aria-hidden="true">
      <path d="M6 21V4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 4.5c4-2 6.5 2 10 0v7c-3.5 2-6-2-10 0v-7Z" fill="currentColor" opacity="0.8" />
    </svg>
  );
}

function GenerateModal({
  open,
  onClose,
  courses,
  date,
  timeZone,
  loading,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  courses: { id: string; name: string }[];
  date: string;
  timeZone: string;
  loading: boolean;
  onSubmit: (payload: {
    courseId: string;
    startTime: string;
    endTime: string;
    intervalMinutes: number;
    priceCents: number;
  }) => void;
}) {
  const { t } = useLocale();
  const [courseId, setCourseId] = useState("");
  const [startTime, setStartTime] = useState("06:00");
  const [endTime, setEndTime] = useState("18:00");
  const [interval, setIntervalMinutes] = useState(10);
  const [price, setPrice] = useState("350");
  const selectedCourseId = courseId || courses[0]?.id || "";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("tee.generateTitle")}
      description={formatDate(date, "en", { weekday: "long", day: "numeric", month: "long", year: "numeric" }, timeZone)}
      size="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          <Button
            loading={loading}
            icon={<Wand2 className="size-4" />}
            onClick={() =>
              onSubmit({
                courseId: selectedCourseId,
                startTime,
                endTime,
                intervalMinutes: interval,
                priceCents: Math.round(Number(price) * 100),
              })
            }
          >
            {t("common.create")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("common.course")} className="sm:col-span-2">
          <Select value={selectedCourseId} onChange={(event) => setCourseId(event.target.value)}>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>{course.name}</option>
            ))}
          </Select>
        </Field>
        <Field label={t("tee.startTime")}>
          <Input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
        </Field>
        <Field label={t("tee.endTime")}>
          <Input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
        </Field>
        <Field label={t("tee.interval")}>
          <Input
            type="number"
            min={5}
            max={60}
            step={5}
            value={interval}
            onChange={(event) => setIntervalMinutes(Number(event.target.value))}
          />
        </Field>
        <Field label={`${t("tee.price")} (SAR)`}>
          <Input
            type="number"
            min={0}
            step={5}
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </Field>
      </div>
      <p className="mt-4 flex items-start gap-2 rounded-xl border border-brass/20 bg-brass/8 p-3 text-[11px] text-ink-soft">
        <Sparkles className="mt-0.5 size-3.5 shrink-0 text-brass" />
        Existing tee times are never overwritten. New slots appear alongside the current sheet.
      </p>
    </Modal>
  );
}
