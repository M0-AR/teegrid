"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  KeyRound,
  Mail,
  MoreHorizontal,
  Plus,
  ShieldCheck,
  UserPlus,
  UserRoundX,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useLocale, useSession, useToast } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { roleLabels } from "@/lib/i18n";
import type { TeamMember, UserRole } from "@/lib/types";

const allRoles: UserRole[] = [
  "owner",
  "manager",
  "assistant",
  "booking_agent",
  "starter",
  "viewer",
  "limited_viewer",
];

const statusTone = {
  active: "moss",
  invited: "brass",
  disabled: "neutral",
} as const;

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function TeamTab() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = user?.role === "owner" || user?.role === "manager";
  const isOwner = user?.role === "owner";

  const [addOpen, setAddOpen] = useState(false);
  const [disabling, setDisabling] = useState<TeamMember | null>(null);

  const teamQuery = useQuery({
    queryKey: ["team"],
    queryFn: () => api.get<TeamMember[]>("/api/team"),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api.patch<TeamMember>(`/api/team/${id}`, body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["team"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({ title: "Team updated", description: "The change is live and audited." });
    },
    onError: (error) => {
      toast({
        title: "Could not update the team",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/team/${id}`),
    onSuccess: async () => {
      setDisabling(null);
      await queryClient.invalidateQueries({ queryKey: ["team"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({ title: "Account disabled", description: "The member can no longer sign in." });
    },
    onError: (error) => {
      toast({
        title: "Could not disable this account",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const members = teamQuery.data ?? [];
  const counts = {
    active: members.filter((member) => member.status === "active").length,
    disabled: members.filter((member) => member.status === "disabled").length,
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">Team members</p>
          <p className="mt-2 font-display text-3xl tracking-[-0.03em] text-ink">{members.length}</p>
          <p className="mt-1 text-[11px] text-ink-soft/60">Across every club role</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">Active now</p>
          <p className="mt-2 font-display text-3xl tracking-[-0.03em] text-ink">{counts.active}</p>
          <p className="mt-1 text-[11px] text-ink-soft/60">Able to sign in today</p>
        </Card>
        <Card className="p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">Access review</p>
          <p className="mt-2 flex items-center gap-2 font-display text-3xl tracking-[-0.03em] text-ink">
            {counts.disabled}
            <ShieldCheck className="size-5 text-pine-soft" />
          </p>
          <p className="mt-1 text-[11px] text-ink-soft/60">Disabled accounts retained for audit</p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <CardHeader
            eyebrow="People"
            title={t("settings.team")}
            description="Role-based access for the whole club. Every change is audited."
          />
          {canManage ? (
            <Button onClick={() => setAddOpen(true)} icon={<UserPlus className="size-4" />}>
              {t("settings.addMember")}
            </Button>
          ) : (
            <Badge tone="outline">View only</Badge>
          )}
        </div>

        {teamQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-14" />
            ))}
          </div>
        ) : teamQuery.isError ? (
          <div className="p-4">
            <ErrorState
              title="The team did not load"
              description="Check your access level or try again."
              action={<Button onClick={() => void teamQuery.refetch()}>Try again</Button>}
            />
          </div>
        ) : members.length === 0 ? (
          <p className="p-10 text-center text-sm text-ink-soft/60">No team members yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-start">
              <thead>
                <tr className="border-b border-line bg-paper-deep/25 text-[9px] font-bold uppercase tracking-[0.13em] text-moss">
                  <th className="px-5 py-3 text-start">Member</th>
                  <th className="px-3 py-3 text-start">{t("settings.role")}</th>
                  <th className="px-3 py-3 text-start">{t("common.status")}</th>
                  <th className="px-3 py-3 text-start">{t("settings.lastLogin")}</th>
                  <th className="px-5 py-3 text-end">{t("common.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {members.map((member) => {
                  const isSelf = member.id === user?.id;
                  const locked = !canManage || isSelf || (member.role === "owner" && !isOwner);
                  const roleOptions = isOwner ? allRoles : allRoles.filter((role) => role !== "owner");

                  return (
                    <tr key={member.id} className="text-sm transition hover:bg-paper/50">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pine/8 text-xs font-bold text-pine">
                            {initials(member.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-semibold text-ink">
                              {member.name}
                              {isSelf ? <Badge tone="outline">You</Badge> : null}
                            </p>
                            <p className="truncate text-[11px] text-ink-soft/65">{member.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Select
                          value={member.role}
                          disabled={locked || updateMutation.isPending}
                          onChange={(event) =>
                            updateMutation.mutate({
                              id: member.id,
                              body: { role: event.target.value },
                            })
                          }
                          className="h-9 w-40 rounded-xl text-xs"
                        >
                          {roleOptions.includes(member.role) ? null : (
                            <option value={member.role}>{roleLabels[locale][member.role]}</option>
                          )}
                          {roleOptions.map((role) => (
                            <option key={role} value={role}>
                              {roleLabels[locale][role]}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={statusTone[member.status]} dot={member.status === "active" ? "bg-moss" : "bg-ink/30"}>
                          {t(`settings.${member.status}`)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-[11px] text-ink-soft/70">
                        {member.lastLoginAt
                          ? formatDate(member.lastLoginAt, locale, {
                              day: "numeric",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            }, timeZone)
                          : "Never"}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {canManage && !isSelf && member.status === "disabled" ? (
                            <Button
                              variant="subtle"
                              size="sm"
                              loading={updateMutation.isPending}
                              onClick={() =>
                                updateMutation.mutate({ id: member.id, body: { status: "active" } })
                              }
                            >
                              Reactivate
                            </Button>
                          ) : null}
                          {canManage && !isSelf && member.status !== "disabled" ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={member.role === "owner" && !isOwner}
                              onClick={() => setDisabling(member)}
                              aria-label={`Disable ${member.name}`}
                            >
                              <UserRoundX className="size-4" />
                            </Button>
                          ) : (
                            <span className="grid size-10 place-items-center text-ink-soft/25">
                              <MoreHorizontal className="size-4" />
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {addOpen ? (
        <AddMemberModal
          roles={isOwner ? allRoles : allRoles.filter((role) => role !== "owner")}
          onClose={() => setAddOpen(false)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(disabling)}
        title="Disable this account?"
        description={
          disabling
            ? `${disabling.name} will be signed out and blocked from signing in. Their history stays intact.`
            : undefined
        }
        confirmLabel="Disable account"
        danger
        loading={disableMutation.isPending}
        onConfirm={() => {
          if (disabling) disableMutation.mutate(disabling.id);
        }}
        onClose={() => setDisabling(null)}
      />
    </div>
  );
}

function AddMemberModal({ roles, onClose }: { roles: UserRole[]; onClose: () => void }) {
  const { t, locale } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>(roles.includes("assistant") ? "assistant" : roles[0] ?? "viewer");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<TeamMember>("/api/team", body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["team"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({ title: "Team member added", description: "Share the temporary password securely." });
      onClose();
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "Could not add this team member.");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim() || !email.trim()) {
      setError("A name and email are required.");
      return;
    }

    if (password.length < 8) {
      setError("The temporary password must be at least eight characters.");
      return;
    }

    mutation.mutate({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      role,
      password,
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t("settings.newMember")}
      description="Create a secure login for a club teammate."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="add-member-form" loading={mutation.isPending} icon={<Plus className="size-4" />}>
            {t("settings.createMember")}
          </Button>
        </>
      }
    >
      <form id="add-member-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("common.name")} required>
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Aisha Al-Qahtani" />
          </Field>
          <Field label={t("settings.role")} required>
            <Select value={role} onChange={(event) => setRole(event.target.value as UserRole)}>
              {roles.map((option) => (
                <option key={option} value={option}>
                  {roleLabels[locale][option]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("common.email")} required className="sm:col-span-2">
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@club.sa"
            />
          </Field>
          <Field
            label={t("settings.password")}
            required
            hint="At least eight characters. The member can change it later."
            className="sm:col-span-2"
          >
            <div className="flex gap-2">
              <Input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Temporary password"
              />
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => {
                  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
                  const bytes = crypto.getRandomValues(new Uint8Array(16));
                  setPassword(
                    Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join(""),
                  );
                }}
                aria-label="Suggest a password"
                title="Suggest a password"
              >
                <KeyRound className="size-4" />
              </Button>
            </div>
          </Field>
        </div>

        <div className="flex items-start gap-2.5 rounded-2xl border border-brass/20 bg-brass/8 p-3">
          <Mail className="mt-0.5 size-4 shrink-0 text-[#7b5b10]" />
          <p className="text-[11px] leading-relaxed text-ink-soft">
            Email delivery is not connected in this demo. Share the temporary password with the
            teammate through a secure channel.
          </p>
        </div>

        {error ? (
          <p className="rounded-xl border border-clay/20 bg-clay/5 p-3 text-xs font-medium text-clay">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
