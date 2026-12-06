"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Users,
  UserRound,
} from "lucide-react";
import {
  Suspense,
  useDeferredValue,
  useMemo,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useLocale, useSession, useToast } from "@/components/providers";
import { Badge, BookingStatusBadge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader, StatCard } from "@/components/ui/page";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/api";
import {
  formatCurrency,
  formatCurrencyCompact,
  formatDate,
  formatNumber,
  formatTime,
  initials,
  titleCase,
} from "@/lib/format";
import type { CustomerDetail, CustomerRow } from "@/lib/types";

const PAGE_SIZE = 25;

export default function CustomersPage() {
  return (
    <Suspense fallback={<CustomersFallback />}>
      <CustomersContent />
    </Suspense>
  );
}

function CustomersFallback() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-20" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-32" />
        ))}
      </div>
      <Skeleton className="h-96" />
    </div>
  );
}

function CustomersContent() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const currency = tenant?.currency ?? "SAR";
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const role = user?.role ?? "viewer";
  const canEdit = ["owner", "manager", "assistant", "booking_agent"].includes(role);
  const canArchive = ["owner", "manager"].includes(role);

  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("id"));
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerDetail | null>(null);
  const [autoDismissed, setAutoDismissed] = useState(false);
  const wantsNew = searchParams.get("new") === "1";

  const listQuery = useQuery({
    queryKey: ["customers", "list", { q: deferredSearch, page }],
    queryFn: () =>
      api.get<{ customers: CustomerRow[]; total: number; page: number; pageSize: number }>(
        `/api/customers?page=${page}&pageSize=${PAGE_SIZE}&q=${encodeURIComponent(deferredSearch)}`,
      ),
  });

  const detailQuery = useQuery({
    queryKey: ["customer", selectedId],
    queryFn: () => api.get<CustomerDetail>(`/api/customers/${selectedId}`),
    enabled: selectedId !== null,
  });

  const archive = useMutation({
    mutationFn: (id: string) => api.delete<{ ok: boolean }>(`/api/customers/${id}`),
    onSuccess: () => {
      toast({ title: t("customers.archive") });
      setSelectedId(null);
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (error) => {
      toast({
        title: "Could not archive customer",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const rows = useMemo(() => listQuery.data?.customers ?? [], [listQuery.data]);
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const visibleRows = useMemo(() => {
    if (filter === "members") return rows.filter((row) => row.tags.includes("member") || row.memberNo);
    if (filter === "guests") return rows.filter((row) => !row.tags.includes("member") && !row.memberNo);
    return rows;
  }, [rows, filter]);

  const members = rows.filter((row) => row.tags.includes("member") || row.memberNo).length;
  const guests = rows.length - members;
  const rounds = rows.reduce((sum, row) => sum + row.rounds, 0);
  const lifetime = rows.reduce((sum, row) => sum + row.lifetimeCents, 0);

  const detail = detailQuery.data;
  const activeFormOpen = formOpen || (wantsNew && !autoDismissed);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
    setAutoDismissed(false);
  }

  function openEdit(customer: CustomerDetail) {
    setSelectedId(null);
    setEditing(customer);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setAutoDismissed(true);
    setEditing(null);
  }

  function handleSaved(id: string) {
    closeForm();
    setSelectedId(id);
    void queryClient.invalidateQueries({ queryKey: ["customers"] });
    void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
    void queryClient.invalidateQueries({ queryKey: ["customer", id] });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Club CRM"
        title={t("customers.title")}
        subtitle={t("customers.subtitle")}
        actions={
          <Button icon={<Plus className="size-4" />} onClick={openCreate}>
            {t("customers.add")}
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("customers.title")}
          value={formatNumber(total, locale)}
          hint="Lifetime profiles"
          icon={<Users className="size-4" />}
          accent
        />
        <StatCard
          label={t("customers.members")}
          value={formatNumber(members, locale)}
          hint={`${formatNumber(guests, locale)} ${t("customers.guests").toLowerCase()}`}
          icon={<UserRound className="size-4" />}
        />
        <StatCard
          label={t("customers.rounds")}
          value={formatNumber(rounds, locale)}
          hint="On this page"
          icon={<CalendarDays className="size-4" />}
        />
        <StatCard
          label={t("customers.lifetime")}
          value={formatCurrencyCompact(lifetime, currency, locale)}
          hint="On this page"
          icon={<Sparkles className="size-4" />}
        />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            value={filter}
            onChange={setFilter}
            items={[
              { id: "all", label: t("customers.all"), count: rows.length },
              { id: "members", label: t("customers.members"), count: members },
              { id: "guests", label: t("customers.guests"), count: guests },
            ]}
          />
          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-soft/40" />
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder={t("customers.search")}
              className="h-10 w-full rounded-xl border border-line bg-paper-soft/70 ps-10 pe-3 text-xs text-ink outline-none transition placeholder:text-ink-soft/40 focus:border-pine/30 focus:bg-paper-soft"
            />
          </div>
        </div>

        {listQuery.isError ? (
          <div className="p-6">
            <ErrorState
              title="The member book did not load"
              description="Check the API connection and try again."
              action={<Button onClick={() => void listQuery.refetch()}>Try again</Button>}
            />
          </div>
        ) : listQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 7 }).map((_, index) => (
              <Skeleton key={index} className="h-16" />
            ))}
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="p-8">
            <EmptyState
              icon={<UserRound className="size-7" />}
              title={t("customers.noResults")}
              description="Try a different search, or add the customer to the club book."
              action={
                <Button variant="secondary" onClick={openCreate}>
                  {t("customers.add")}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(220px,1.4fr)_minmax(180px,1fr)_minmax(160px,0.9fr)_90px_120px_90px_24px] items-center gap-3 border-b border-line bg-paper-deep/25 px-5 py-2.5 text-[9px] font-bold uppercase tracking-[0.13em] text-moss lg:grid">
              <span>Customer</span>
              <span>{t("customers.contact")}</span>
              <span>{t("customers.tags")}</span>
              <span>{t("common.rounds")}</span>
              <span>{t("customers.lifetime")}</span>
              <span>{t("common.joined")}</span>
              <span />
            </div>
            <div className="divide-y divide-line">
              {visibleRows.map((customer) => (
                <CustomerTableRow
                  key={customer.id}
                  customer={customer}
                  currency={currency}
                  locale={locale}
                  timeZone={timeZone}
                  onOpen={() => setSelectedId(customer.id)}
                />
              ))}
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-paper/40 px-4 py-3 text-[11px] text-ink-soft/60">
          <span>
            {total === 0
              ? "0 customers"
              : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${formatNumber(total, locale)}`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-soft transition hover:bg-paper-soft disabled:opacity-35"
              aria-label="Previous page"
            >
              <ChevronLeft className="size-3.5 rtl:rotate-180" />
            </button>
            <span className="px-2 text-[10px] font-semibold text-ink-soft">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-soft transition hover:bg-paper-soft disabled:opacity-35"
              aria-label="Next page"
            >
              <ChevronRight className="size-3.5 rtl:rotate-180" />
            </button>
          </div>
        </div>
      </Card>

      <Modal
        open={activeFormOpen}
        onClose={closeForm}
        title={editing ? t("customers.editTitle") : t("customers.newTitle")}
        description={
          editing
            ? `${editing.ref} · ${t("customers.memberSince")} ${formatDate(editing.createdAt, locale, undefined, timeZone)}`
            : "Create a profile the whole club can see."
        }
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={closeForm}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" form="customer-form">
              {editing ? t("common.save") : t("customers.save")}
            </Button>
          </>
        }
      >
        <CustomerForm
          key={editing?.id ?? "new"}
          customer={editing}
          onSaved={handleSaved}
        />
      </Modal>

      <Modal
        open={selectedId !== null && !activeFormOpen}
        onClose={() => setSelectedId(null)}
        title={detail ? `${detail.firstName} ${detail.lastName}` : t("customers.profile")}
        description={
          detail
            ? `${detail.ref} · ${t("customers.memberSince")} ${formatDate(detail.createdAt, locale, { month: "long", year: "numeric" }, timeZone)}`
            : undefined
        }
        size="lg"
        footer={
          detail ? (
            <>
              {canArchive ? (
                <Button
                  variant="ghost"
                  className="me-auto text-clay hover:bg-clay/8 hover:text-clay"
                  icon={<Archive className="size-4" />}
                  loading={archive.isPending}
                  onClick={() => {
                    if (!window.confirm(t("customers.archiveConfirm"))) return;
                    archive.mutate(detail.id);
                  }}
                >
                  {t("customers.archive")}
                </Button>
              ) : null}
              <Button variant="ghost" onClick={() => setSelectedId(null)}>
                {t("common.close")}
              </Button>
              {canEdit ? (
                <Button icon={<Pencil className="size-4" />} onClick={() => openEdit(detail)}>
                  {t("common.edit")}
                </Button>
              ) : null}
            </>
          ) : (
            <Button variant="ghost" onClick={() => setSelectedId(null)}>
              {t("common.close")}
            </Button>
          )
        }
      >
        {detailQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-24" />
            <Skeleton className="h-20" />
            <Skeleton className="h-40" />
          </div>
        ) : detailQuery.isError ? (
          <ErrorState
            title="Customer not found"
            description="This profile may have been archived."
            action={<Button onClick={() => void detailQuery.refetch()}>Try again</Button>}
          />
        ) : detail ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 rounded-2xl border border-line bg-paper/45 p-4 sm:flex-row sm:items-center">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-pine to-pine-soft font-display text-lg text-brass-soft">
                {initials(`${detail.firstName} ${detail.lastName}`)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {detail.tags.length > 0 ? (
                    detail.tags.map((tag) => (
                      <Badge key={tag} tone={tag === "member" ? "brass" : "neutral"}>
                        {titleCase(tag)}
                      </Badge>
                    ))
                  ) : (
                    <Badge tone="outline">No tags</Badge>
                  )}
                </div>
                <p className="mt-2 text-xs text-ink-soft/65">
                  {detail.memberNo ? `${t("customers.memberNo")} ${detail.memberNo}` : "Guest profile"}
                </p>
              </div>
              <Link
                href="/app/tee-sheet?new=1"
                className={buttonClasses({ variant: "secondary", size: "sm", className: "h-9" })}
              >
                {t("customers.book")}
                <CalendarDays className="size-3.5" />
              </Link>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <ContactRow
                icon={<Mail className="size-3.5" />}
                label={t("common.email")}
                value={detail.email ?? "—"}
                href={detail.email ? `mailto:${detail.email}` : undefined}
              />
              <ContactRow
                icon={<Phone className="size-3.5" />}
                label={t("common.phone")}
                value={detail.phone ?? "—"}
                href={detail.phone ? `tel:${detail.phone}` : undefined}
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat label={t("common.rounds")} value={formatNumber(detail.history.length, locale)} />
              <MiniStat label={t("customers.totalSpend")} value={formatCurrencyCompact(detail.lifetimeCents, currency, locale)} />
              <MiniStat
                label={t("customers.avgSpend")}
                value={formatCurrencyCompact(
                  detail.history.length > 0 ? Math.round(detail.lifetimeCents / detail.history.length) : 0,
                  currency,
                  locale,
                )}
              />
              <MiniStat
                label={t("customers.lastVisit")}
                value={
                  detail.history[0]
                    ? formatDate(detail.history[0].playDate, locale, { day: "numeric", month: "short" }, timeZone)
                    : "—"
                }
              />
            </div>

            {detail.notes ? (
              <div className="rounded-xl border border-brass/20 bg-brass/8 p-3.5">
                <p className="text-[9px] font-bold uppercase tracking-[0.13em] text-[#7b5b10]">
                  {t("common.notes")}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{detail.notes}</p>
              </div>
            ) : null}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[10px] font-bold uppercase tracking-[0.13em] text-moss">
                  {t("customers.history")}
                </p>
                <span className="text-[10px] text-ink-soft/50">{detail.history.length} rounds</span>
              </div>
              {detail.history.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line p-5 text-center text-xs text-ink-soft/55">
                  {t("customers.noHistory")}
                </p>
              ) : (
                <div className="divide-y divide-line overflow-hidden rounded-xl border border-line">
                  {detail.history.map((booking) => (
                    <div key={booking.id} className="flex items-center gap-3 bg-paper-soft/50 px-3 py-2.5">
                      <div className="w-16 shrink-0">
                        <p className="text-xs font-semibold text-ink">
                          {formatDate(booking.playDate, locale, { day: "numeric", month: "short" }, timeZone)}
                        </p>
                        <p className="text-[9px] text-ink-soft/50">{formatTime(booking.startTime, locale)}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono text-[10px] text-ink-soft/70">{booking.ref}</p>
                        <div className="mt-1">
                          <BookingStatusBadge status={booking.status} />
                        </div>
                      </div>
                      <p className="text-xs font-semibold text-ink">
                        {formatCurrency(booking.totalCents, currency, locale)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function CustomerTableRow({
  customer,
  currency,
  locale,
  timeZone,
  onOpen,
}: {
  customer: CustomerRow;
  currency: string;
  locale: "en" | "ar";
  timeZone: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-start transition hover:bg-paper/55 lg:grid-cols-[minmax(220px,1.4fr)_minmax(180px,1fr)_minmax(160px,0.9fr)_90px_120px_90px_24px] lg:px-5"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-pine/8 text-[11px] font-bold text-pine">
          {initials(`${customer.firstName} ${customer.lastName}`)}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-ink">
            {customer.firstName} {customer.lastName}
          </p>
          <p className="mt-0.5 text-[10px] text-ink-soft/50">{customer.ref}</p>
        </div>
      </div>

      <div className="hidden min-w-0 lg:block">
        <p className="truncate text-xs text-ink-soft">{customer.email ?? customer.phone ?? "—"}</p>
        {customer.email && customer.phone ? (
          <p className="mt-0.5 truncate text-[10px] text-ink-soft/45">{customer.phone}</p>
        ) : null}
      </div>

      <div className="hidden flex-wrap gap-1 lg:flex">
        {customer.tags.slice(0, 2).map((tag) => (
          <Badge key={tag} tone={tag === "member" ? "brass" : "neutral"}>
            {titleCase(tag)}
          </Badge>
        ))}
        {customer.tags.length > 2 ? <Badge tone="outline">+{customer.tags.length - 2}</Badge> : null}
        {customer.tags.length === 0 ? <span className="text-[10px] text-ink-soft/40">—</span> : null}
      </div>

      <p className="hidden text-xs font-semibold text-ink-soft lg:block">
        {formatNumber(customer.rounds, locale)}
      </p>
      <p className="hidden text-xs font-semibold text-ink lg:block">
        {formatCurrencyCompact(customer.lifetimeCents, currency, locale)}
      </p>
      <p className="hidden text-[10px] text-ink-soft/55 lg:block">
        {formatDate(customer.createdAt, locale, { month: "short", year: "numeric" }, timeZone)}
      </p>

      <div className="flex items-center gap-2 lg:justify-end">
        <span className="text-[10px] font-semibold text-ink-soft lg:hidden">
          {formatCurrencyCompact(customer.lifetimeCents, currency, locale)}
        </span>
        <ChevronRight className="size-4 text-ink-soft/25 transition group-hover:translate-x-0.5 rtl:rotate-180" />
      </div>
    </button>
  );
}

function ContactRow({
  icon,
  label,
  value,
  href,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  href?: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line bg-paper-soft/50 p-3">
      <span className="grid size-7 place-items-center rounded-lg bg-paper-deep text-ink-soft">{icon}</span>
      <div className="min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">{label}</p>
        {href ? (
          <a href={href} className="mt-0.5 block truncate text-xs font-medium text-ink hover:text-pine">
            {value}
          </a>
        ) : (
          <p className="mt-0.5 truncate text-xs font-medium text-ink-soft/60">{value}</p>
        )}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-paper/40 p-3">
      <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-ink">{value}</p>
    </div>
  );
}

function CustomerForm({
  customer,
  onSaved,
}: {
  customer: CustomerDetail | null;
  onSaved: (id: string) => void;
}) {
  const { t } = useLocale();
  const { toast } = useToast();
  const [firstName, setFirstName] = useState(customer?.firstName ?? "");
  const [lastName, setLastName] = useState(customer?.lastName ?? "");
  const [email, setEmail] = useState(customer?.email ?? "");
  const [phone, setPhone] = useState(customer?.phone ?? "");
  const [memberNo, setMemberNo] = useState(customer?.memberNo ?? "");
  const [tags, setTags] = useState((customer?.tags ?? []).join(", "));
  const [notes, setNotes] = useState(customer?.notes ?? "");
  const [marketingConsent, setMarketingConsent] = useState(customer?.marketingConsent ?? false);

  const save = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      customer
        ? api.patch<{ id: string }>(`/api/customers/${customer.id}`, payload)
        : api.post<{ id: string }>("/api/customers", payload),
    onSuccess: (result) => {
      toast({ title: customer ? t("customers.updated") : t("customers.created") });
      onSaved(result.id);
    },
    onError: (error) => {
      toast({
        title: "Could not save customer",
        description: error instanceof ApiError ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim() || null,
      phone: phone.trim() || null,
      memberNo: memberNo.trim() || null,
      tags: tags
        .split(",")
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
      notes: notes.trim() || null,
      marketingConsent,
    });
  }

  return (
    <form id="customer-form" onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("customers.firstName")} required>
          <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} required />
        </Field>
        <Field label={t("customers.lastName")} required>
          <Input value={lastName} onChange={(event) => setLastName(event.target.value)} required />
        </Field>
        <Field label={t("common.email")}>
          <Input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
          />
        </Field>
        <Field label={t("common.phone")}>
          <Input
            type="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="+966 5X XXX XXXX"
          />
        </Field>
        <Field label={t("customers.memberNo")}>
          <Input value={memberNo} onChange={(event) => setMemberNo(event.target.value)} />
        </Field>
        <Field label={t("customers.tags")} hint={t("customers.tagsHint")}>
          <Input
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="member, vip, corporate"
          />
        </Field>
      </div>

      <Field label={t("common.notes")}>
        <Textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={3}
          placeholder="Preferences, swing coach, favourite drinks…"
        />
      </Field>

      <label className="flex items-start gap-2.5 rounded-xl border border-line bg-paper/40 p-3">
        <input
          type="checkbox"
          checked={marketingConsent}
          onChange={(event) => setMarketingConsent(event.target.checked)}
          className="mt-0.5 size-4 rounded border-line accent-pine"
        />
        <span>
          <span className="block text-xs font-semibold text-ink">{t("customers.marketing")}</span>
          <span className="mt-0.5 block text-[10px] text-ink-soft/60">
            The club may send offers and event invitations.
          </span>
        </span>
      </label>

    </form>
  );
}
