"use client";

import { useQuery } from "@tanstack/react-query";
import { Fingerprint, LockKeyhole, ScrollText, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useLocale, useSession } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { AuditEntry } from "@/lib/types";

const entityTypes = [
  "tenant",
  "user",
  "customer",
  "booking",
  "custom_field",
  "workflow",
  "workspace_layout",
  "pos_order",
  "ledger",
];

function actionTone(action: string) {
  if (action.includes("delete") || action.includes("disable")) return "clay" as const;
  if (action.includes("create")) return "moss" as const;
  if (action.includes("update")) return "brass" as const;
  return "outline" as const;
}

export function AuditTab() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const canView = user?.role === "owner" || user?.role === "manager";
  const [entityType, setEntityType] = useState("all");
  const [selected, setSelected] = useState<AuditEntry | null>(null);

  const auditQuery = useQuery({
    queryKey: ["audit", entityType],
    queryFn: () =>
      api.get<{ entries: AuditEntry[] }>(
        `/api/audit?limit=100${entityType === "all" ? "" : `&entityType=${entityType}`}`,
      ),
    enabled: canView,
  });

  if (!canView) {
    return (
      <Card className="p-10 text-center">
        <LockKeyhole className="mx-auto size-8 text-ink-soft/35" />
        <p className="mt-3 font-display text-xl text-ink">Audit access is restricted</p>
        <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-ink-soft/65">
          Only owners and managers can inspect the club audit trail. Ask an owner if you need
          access for a review.
        </p>
      </Card>
    );
  }

  const entries = auditQuery.data?.entries ?? [];
  const creates = entries.filter((entry) => entry.action.includes("create")).length;
  const changes = entries.filter((entry) => entry.action.includes("update")).length;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">Entries shown</p>
          <p className="mt-2 font-display text-3xl tracking-[-0.03em] text-ink">{entries.length}</p>
          <p className="mt-1 text-[11px] text-ink-soft/60">Newest first, capped at 100</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">Creates</p>
          <p className="mt-2 font-display text-3xl tracking-[-0.03em] text-ink">{creates}</p>
          <p className="mt-1 text-[11px] text-ink-soft/60">New records and configurations</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">Changes</p>
          <p className="mt-2 font-display text-3xl tracking-[-0.03em] text-ink">{changes}</p>
          <p className="mt-1 text-[11px] text-ink-soft/60">Updates across club data</p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <CardHeader
            eyebrow="Trust, written down"
            title={t("settings.auditLog")}
            description="Actor, action, entity, and before/after state for every sensitive change."
          />
          <div className="flex items-center gap-2">
            <Badge tone="moss" dot="bg-moss">
              Hash chained
            </Badge>
            <Select
              value={entityType}
              onChange={(event) => setEntityType(event.target.value)}
              className="h-9 w-44 rounded-xl text-xs"
              aria-label="Filter by entity"
            >
              <option value="all">All entities</option>
              {entityTypes.map((type) => (
                <option key={type} value={type}>
                  {type.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {auditQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        ) : auditQuery.isError ? (
          <div className="p-4">
            <ErrorState
              title="The audit trail did not load"
              description="Check the API connection and try again."
              action={<Button onClick={() => void auditQuery.refetch()}>Try again</Button>}
            />
          </div>
        ) : entries.length === 0 ? (
          <div className="p-10 text-center">
            <ScrollText className="mx-auto size-7 text-ink-soft/35" />
            <p className="mt-2 text-sm font-semibold text-ink">{t("settings.noAudit")}</p>
            <p className="mt-1 text-xs text-ink-soft/60">
              Sensitive changes will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-start">
              <thead>
                <tr className="border-b border-line bg-paper-deep/25 text-[9px] font-bold uppercase tracking-[0.13em] text-moss">
                  <th className="px-5 py-3 text-start">{t("settings.when")}</th>
                  <th className="px-3 py-3 text-start">{t("settings.actor")}</th>
                  <th className="px-3 py-3 text-start">Action</th>
                  <th className="px-3 py-3 text-start">{t("settings.entity")}</th>
                  <th className="px-5 py-3 text-end">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="cursor-pointer text-xs transition hover:bg-paper/50"
                    onClick={() => setSelected(entry)}
                  >
                    <td className="whitespace-nowrap px-5 py-3 text-ink-soft/70">
                      {formatDate(entry.createdAt, locale, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }, timeZone)}
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-mono text-[10px] text-ink-soft/55">
                        {entry.actorId ? entry.actorId.slice(0, 8) : "system"}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={actionTone(entry.action)}>{entry.action}</Badge>
                    </td>
                    <td className="px-3 py-3">
                      <span className="font-medium text-ink">{entry.entityType.replace(/_/g, " ")}</span>
                      {entry.entityId ? (
                        <span className="ms-2 font-mono text-[9px] text-ink-soft/40">
                          {entry.entityId.slice(0, 8)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3 text-end font-mono text-[10px] text-ink-soft/45">
                      {entry.ip ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="flex items-start gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pine/7 text-pine">
            <Fingerprint className="size-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-ink">Tamper-evident chain</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft/65">
              Each entry carries a hash linked to the previous one, making silent edits detectable.
            </p>
          </div>
        </Card>
        <Card className="flex items-start gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pine/7 text-pine">
            <ShieldCheck className="size-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-ink">Scoped to this club</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft/65">
              Row-level security prevents one club from ever reading another club’s trail.
            </p>
          </div>
        </Card>
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="lg"
        title={selected?.action}
        description={
          selected
            ? `${selected.entityType.replace(/_/g, " ")} · ${formatDate(selected.createdAt, locale, {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              }, timeZone)}`
            : undefined
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-paper/45 p-3">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">Actor</p>
                <p className="mt-1 font-mono text-[10px] text-ink">{selected.actorId ?? "system"}</p>
              </div>
              <div className="rounded-xl border border-line bg-paper/45 p-3">
                <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">Entity</p>
                <p className="mt-1 font-mono text-[10px] text-ink">
                  {selected.entityType} / {selected.entityId ?? "—"}
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                  Before
                </p>
                <pre className="max-h-64 overflow-auto rounded-xl border border-line bg-paper-deep/30 p-3 text-[10px] leading-relaxed text-ink-soft">
                  {selected.before ? JSON.stringify(selected.before, null, 2) : "null"}
                </pre>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                  After
                </p>
                <pre className="max-h-64 overflow-auto rounded-xl border border-line bg-paper-deep/30 p-3 text-[10px] leading-relaxed text-ink-soft">
                  {selected.after ? JSON.stringify(selected.after, null, 2) : "null"}
                </pre>
              </div>
            </div>

            <p className="text-[10px] text-ink-soft/45">
              User agent: {selected.userAgent ?? "unknown"}
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
