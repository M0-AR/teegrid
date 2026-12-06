"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Braces,
  Check,
  LayoutDashboard,
  ListChecks,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useLocale, useSession, useToast } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { ErrorState, Skeleton } from "@/components/ui/states";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { CustomField, Workflow, WorkspaceLayout } from "@/lib/types";

const entityLabels: Record<CustomField["entity"], string> = {
  customer: "Customer",
  booking: "Booking",
  course: "Course",
};

const fieldTypeLabels: Record<CustomField["fieldType"], string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  select: "Select",
  boolean: "Yes / no",
};

const entityOrder: CustomField["entity"][] = ["customer", "booking", "course"];

function canManageRole(role?: string) {
  return role === "owner" || role === "manager";
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-40" />
      ))}
    </div>
  );
}

export function FieldsTab() {
  const { t } = useLocale();
  const { user } = useSession();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = canManageRole(user?.role);

  const [editing, setEditing] = useState<CustomField | "new" | null>(null);
  const [deleting, setDeleting] = useState<CustomField | null>(null);

  const fieldsQuery = useQuery({
    queryKey: ["custom-fields"],
    queryFn: () => api.get<CustomField[]>("/api/custom-fields"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.patch<CustomField>(`/api/custom-fields/${id}`, { active }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-fields"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => {
      toast({
        title: "Could not update the field",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/custom-fields/${id}`),
    onSuccess: async () => {
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ["custom-fields"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({ title: "Field removed", description: "Existing records keep their stored values." });
    },
    onError: (error) => {
      toast({
        title: "Could not remove the field",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const fields = fieldsQuery.data ?? [];

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <CardHeader
            eyebrow="Make it yours"
            title={t("settings.fields")}
            description="Add the details your club actually tracks. Fields appear on customer, booking, and course records."
          />
          {canManage ? (
            <Button onClick={() => setEditing("new")} icon={<Plus className="size-4" />}>
              {t("settings.addField")}
            </Button>
          ) : (
            <Badge tone="outline">View only</Badge>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-[10px]">
          <Badge tone="moss">{fields.length} fields</Badge>
          <Badge tone="outline">{fields.filter((field) => field.active).length} active</Badge>
          <Badge tone="outline">{fields.filter((field) => field.required).length} required</Badge>
        </div>
      </Card>

      {fieldsQuery.isLoading ? (
        <ListSkeleton rows={4} />
      ) : fieldsQuery.isError ? (
        <ErrorState
          title="Custom fields did not load"
          description="Try again or check the API connection."
          action={<Button onClick={() => void fieldsQuery.refetch()}>Try again</Button>}
        />
      ) : fields.length === 0 ? (
        <Card className="p-10 text-center">
          <ListChecks className="mx-auto size-7 text-ink-soft/35" />
          <p className="mt-2 text-sm font-semibold text-ink">No custom fields yet</p>
          <p className="mt-1 text-xs text-ink-soft/60">
            Start with handicap, shirt size, or a preferred arrival time.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {entityOrder.map((entity) => {
            const items = fields.filter((field) => field.entity === entity);
            if (items.length === 0) return null;

            return (
              <section key={entity}>
                <div className="mb-2 flex items-center gap-2 px-1">
                  <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-moss">
                    {entityLabels[entity]}
                  </h3>
                  <span className="text-[10px] text-ink-soft/40">{items.length}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {items.map((field) => (
                    <Card key={field.id} className={cn("p-4", !field.active && "opacity-60")}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{field.label}</p>
                          <code className="mt-0.5 inline-block rounded-md bg-ink/5 px-1.5 py-0.5 text-[10px] text-ink-soft">
                            {field.key}
                          </code>
                        </div>
                        <Badge tone={field.active ? "moss" : "neutral"} dot={field.active ? "bg-moss" : "bg-ink/30"}>
                          {field.active ? t("common.active") : t("common.inactive")}
                        </Badge>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Badge tone="outline">{fieldTypeLabels[field.fieldType]}</Badge>
                        {field.required ? <Badge tone="brass">Required</Badge> : null}
                        {field.options.length > 0
                          ? field.options.slice(0, 4).map((option) => (
                              <Badge key={option} tone="neutral">
                                {option}
                              </Badge>
                            ))
                          : null}
                        {field.options.length > 4 ? (
                          <Badge tone="neutral">+{field.options.length - 4}</Badge>
                        ) : null}
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                        <button
                          type="button"
                          disabled={!canManage || toggleMutation.isPending}
                          onClick={() =>
                            toggleMutation.mutate({ id: field.id, active: !field.active })
                          }
                          className={cn(
                            "text-[10px] font-bold uppercase tracking-[0.1em] disabled:opacity-40",
                            field.active ? "text-ink-soft/50 hover:text-ink" : "text-pine hover:text-pine-deep",
                          )}
                        >
                          {field.active ? "Deactivate" : "Activate"}
                        </button>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setEditing(field)}
                            disabled={!canManage}
                            aria-label={`Edit ${field.label}`}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleting(field)}
                            disabled={!canManage}
                            aria-label={`Remove ${field.label}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {editing !== null ? (
        <FieldModal
          key={editing === "new" ? "new" : editing.id}
          field={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this custom field?"
        description={
          deleting
            ? `"${deleting.label}" will disappear from the ${entityLabels[deleting.entity].toLowerCase()} record.`
            : undefined
        }
        confirmLabel="Remove field"
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleting) deleteMutation.mutate(deleting.id);
        }}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function FieldModal({ field, onClose }: { field: CustomField | null; onClose: () => void }) {
  const { t } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [entity, setEntity] = useState<CustomField["entity"]>(field?.entity ?? "customer");
  const [key, setKey] = useState(field?.key ?? "");
  const [label, setLabel] = useState(field?.label ?? "");
  const [fieldType, setFieldType] = useState<CustomField["fieldType"]>(field?.fieldType ?? "text");
  const [options, setOptions] = useState(field?.options.join(", ") ?? "");
  const [required, setRequired] = useState(field?.required ?? false);
  const [active, setActive] = useState(field?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      field
        ? api.patch<CustomField>(`/api/custom-fields/${field.id}`, body)
        : api.post<CustomField>("/api/custom-fields", body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["custom-fields"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({
        title: field ? "Field updated" : "Field created",
        description: "The record layout is up to date.",
      });
      onClose();
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "Could not save the field.");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!label.trim()) {
      setError("A label is required.");
      return;
    }

    if (!/^[a-z][a-z0-9_]*$/.test(key)) {
      setError("The key must start with a lowercase letter and use only letters, numbers, and underscores.");
      return;
    }

    const parsedOptions =
      fieldType === "select"
        ? options
            .split(",")
            .map((option) => option.trim())
            .filter(Boolean)
        : [];

    mutation.mutate({
      ...(field ? {} : { entity }),
      ...(field ? {} : { key }),
      label: label.trim(),
      fieldType,
      options: parsedOptions,
      required,
      active,
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={field ? "Edit custom field" : t("settings.addField")}
      description="Fields are stored per club and appear on records instantly."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" form="field-form" loading={mutation.isPending} icon={<Check className="size-4" />}>
            {field ? t("common.update") : t("common.create")}
          </Button>
        </>
      }
    >
      <form id="field-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("settings.entityType")} required>
            <Select
              value={entity}
              onChange={(event) => setEntity(event.target.value as CustomField["entity"])}
              disabled={Boolean(field)}
            >
              {entityOrder.map((option) => (
                <option key={option} value={option}>
                  {entityLabels[option]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("settings.fieldType")} required>
            <Select
              value={fieldType}
              onChange={(event) => setFieldType(event.target.value as CustomField["fieldType"])}
            >
              {Object.entries(fieldTypeLabels).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("settings.fieldLabel")} required className="sm:col-span-2">
            <Input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="Handicap"
            />
          </Field>
          <Field
            label={t("settings.fieldKey")}
            required
            hint="Stable API key. Lowercase, no spaces."
            className="sm:col-span-2"
          >
            <Input
              value={key}
              onChange={(event) => setKey(event.target.value.toLowerCase())}
              placeholder="handicap"
              disabled={Boolean(field)}
              className="font-mono text-xs"
            />
          </Field>
          {fieldType === "select" ? (
            <Field
              label={t("settings.options")}
              hint={t("settings.fieldOptions")}
              className="sm:col-span-2"
            >
              <Input
                value={options}
                onChange={(event) => setOptions(event.target.value)}
                placeholder="S, M, L, XL"
              />
            </Field>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-4 rounded-2xl border border-line bg-paper-soft/50 p-3 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
              className="size-4 accent-[#14523f]"
            />
            {t("common.required")}
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="size-4 accent-[#14523f]"
            />
            {t("common.active")}
          </label>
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

function ruleSummary(rules: Record<string, unknown>[], limit = 3): string[] {
  return rules
    .flatMap((rule) =>
      Object.entries(rule).map(([key, value]) => {
        const text =
          typeof value === "string" || typeof value === "number" || typeof value === "boolean"
            ? String(value)
            : JSON.stringify(value);
        return `${key}: ${text}`;
      }),
    )
    .slice(0, limit);
}

export function WorkflowsTab() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = canManageRole(user?.role);

  const [editing, setEditing] = useState<Workflow | "new" | null>(null);
  const [deleting, setDeleting] = useState<Workflow | null>(null);

  const workflowsQuery = useQuery({
    queryKey: ["workflows"],
    queryFn: () => api.get<Workflow[]>("/api/workflows"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.patch<Workflow>(`/api/workflows/${id}`, { active }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["workflows"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => {
      toast({
        title: "Could not update the automation",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/workflows/${id}`),
    onSuccess: async () => {
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ["workflows"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({ title: "Automation removed" });
    },
    onError: (error) => {
      toast({
        title: "Could not remove the automation",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const workflows = workflowsQuery.data ?? [];

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <CardHeader
            eyebrow="Quiet operations"
            title={t("settings.workflows")}
            description="Listen for club events, check conditions, then notify the right people or create a task."
          />
          {canManage ? (
            <Button onClick={() => setEditing("new")} icon={<Plus className="size-4" />}>
              {t("settings.addWorkflow")}
            </Button>
          ) : (
            <Badge tone="outline">View only</Badge>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="moss">{workflows.length} automations</Badge>
          <Badge tone="outline">{workflows.filter((workflow) => workflow.active).length} running</Badge>
          <Badge tone="outline">{workflows.filter((workflow) => !workflow.active).length} paused</Badge>
        </div>
      </Card>

      {workflowsQuery.isLoading ? (
        <ListSkeleton rows={4} />
      ) : workflowsQuery.isError ? (
        <ErrorState
          title="Automations did not load"
          description="Try again or check the API connection."
          action={<Button onClick={() => void workflowsQuery.refetch()}>Try again</Button>}
        />
      ) : workflows.length === 0 ? (
        <Card className="p-10 text-center">
          <Wand2 className="mx-auto size-7 text-ink-soft/35" />
          <p className="mt-2 text-sm font-semibold text-ink">No automations yet</p>
          <p className="mt-1 text-xs text-ink-soft/60">
            Start with a VIP arrival brief or a rain-check follow-up.
          </p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {workflows.map((workflow) => (
            <Card key={workflow.id} className={cn("p-4", !workflow.active && "opacity-60")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{workflow.name}</p>
                  <code className="mt-1 inline-block rounded-md bg-pine/7 px-1.5 py-0.5 text-[10px] text-pine">
                    {workflow.trigger}
                  </code>
                </div>
                <Badge tone={workflow.active ? "moss" : "neutral"} dot={workflow.active ? "bg-moss" : "bg-ink/30"}>
                  {workflow.active ? "Running" : "Paused"}
                </Badge>
              </div>

              <div className="mt-3 space-y-2">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                    {t("settings.conditions")}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {ruleSummary(workflow.conditions).length > 0 ? (
                      ruleSummary(workflow.conditions).map((rule) => (
                        <span key={rule} className="rounded-md bg-ink/5 px-1.5 py-0.5 text-[9px] text-ink-soft">
                          {rule}
                        </span>
                      ))
                    ) : (
                      <span className="text-[10px] text-ink-soft/45">Always run</span>
                    )}
                  </div>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                    {t("settings.actions")}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {ruleSummary(workflow.actions, 2).map((rule) => (
                      <span key={rule} className="rounded-md bg-brass/10 px-1.5 py-0.5 text-[9px] text-[#7b5b10]">
                        {rule}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                <div className="flex items-center gap-2 text-[10px] text-ink-soft/45">
                  <span>v{workflow.version}</span>
                  <span>·</span>
                  <span>{formatDate(workflow.updatedAt, locale, { day: "numeric", month: "short" }, timeZone)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={!canManage || toggleMutation.isPending}
                    onClick={() =>
                      toggleMutation.mutate({ id: workflow.id, active: !workflow.active })
                    }
                    className="me-1 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft/50 transition hover:text-ink disabled:opacity-40"
                  >
                    {workflow.active ? "Pause" : "Run"}
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setEditing(workflow)}
                    disabled={!canManage}
                    aria-label={`Edit ${workflow.name}`}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleting(workflow)}
                    disabled={!canManage}
                    aria-label={`Remove ${workflow.name}`}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {editing !== null ? (
        <WorkflowModal
          key={editing === "new" ? "new" : editing.id}
          workflow={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this automation?"
        description={deleting ? `"${deleting.name}" will stop listening for club events.` : undefined}
        confirmLabel="Remove automation"
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleting) deleteMutation.mutate(deleting.id);
        }}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function WorkflowModal({ workflow, onClose }: { workflow: Workflow | null; onClose: () => void }) {
  const { t } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState(workflow?.name ?? "");
  const [trigger, setTrigger] = useState(workflow?.trigger ?? "booking.created");
  const [conditions, setConditions] = useState(
    workflow ? JSON.stringify(workflow.conditions, null, 2) : "[]",
  );
  const [actions, setActions] = useState(workflow ? JSON.stringify(workflow.actions, null, 2) : "[]");
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      workflow
        ? api.patch<Workflow>(`/api/workflows/${workflow.id}`, body)
        : api.post<Workflow>("/api/workflows", body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["workflows"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({
        title: workflow ? "Automation updated" : "Automation created",
        description: "The workflow engine picked up the change.",
      });
      onClose();
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "Could not save the automation.");
    },
  });

  function parseRules(text: string, label: string): Record<string, unknown>[] | null {
    try {
      const parsed: unknown = JSON.parse(text || "[]");
      if (
        !Array.isArray(parsed) ||
        parsed.some(
          (rule) => rule === null || typeof rule !== "object" || Array.isArray(rule),
        )
      ) {
        setError(`${label} must be a JSON array of objects.`);
        return null;
      }
      return parsed as Record<string, unknown>[];
    } catch {
      setError(`${label} is not valid JSON.`);
      return null;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim() || !trigger.trim()) {
      setError("A name and trigger are required.");
      return;
    }

    const parsedConditions = parseRules(conditions, "Conditions");
    if (!parsedConditions) return;
    const parsedActions = parseRules(actions, "Actions");
    if (!parsedActions) return;

    mutation.mutate({
      name: name.trim(),
      trigger: trigger.trim(),
      conditions: parsedConditions,
      actions: parsedActions,
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={workflow ? "Edit automation" : t("settings.addWorkflow")}
      description="Rules use small JSON objects. Keep conditions precise and actions safe."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form="workflow-form"
            loading={mutation.isPending}
            icon={<Check className="size-4" />}
          >
            {workflow ? t("common.update") : t("common.create")}
          </Button>
        </>
      }
    >
      <form id="workflow-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("settings.workflowName")} required>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="VIP arrival brief"
            />
          </Field>
          <Field label={t("settings.trigger")} required hint={t("settings.workflowTrigger")}>
            <Input
              list="workflow-trigger-options"
              value={trigger}
              onChange={(event) => setTrigger(event.target.value)}
              className="font-mono text-xs"
            />
            <datalist id="workflow-trigger-options">
              <option value="booking.created" />
              <option value="booking.cancelled" />
              <option value="booking.checked_in" />
              <option value="pos.order.paid" />
              <option value="customer.created" />
              <option value="membership.renewed" />
            </datalist>
          </Field>
        </div>

        <Field
          label={t("settings.conditions")}
          hint='Example: [{"field":"customer.tags","operator":"contains","value":"vip"}]'
        >
          <Textarea
            value={conditions}
            onChange={(event) => setConditions(event.target.value)}
            spellCheck={false}
            className="min-h-32 font-mono text-xs"
          />
        </Field>

        <Field
          label={t("settings.actions")}
          hint='Example: [{"type":"task","title":"Stage cart and range balls"}]'
        >
          <Textarea
            value={actions}
            onChange={(event) => setActions(event.target.value)}
            spellCheck={false}
            className="min-h-32 font-mono text-xs"
          />
        </Field>

        <div className="flex items-start gap-2.5 rounded-2xl border border-brass/20 bg-brass/8 p-3">
          <Braces className="mt-0.5 size-4 shrink-0 text-[#7b5b10]" />
          <p className="text-[11px] leading-relaxed text-ink-soft">
            The workflow engine validates every rule and bumps the version on save. Paused
            automations keep their configuration.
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

const widgetOptions = [
  "tee-sheet",
  "arrivals",
  "revenue",
  "occupancy",
  "pace",
  "weather",
  "membership",
  "ledger",
  "workflows",
  "customers",
];

const densityLabels: Record<string, string> = {
  comfortable: "Comfortable",
  executive: "Executive",
  compact: "Compact",
};

function layoutDetails(layout: WorkspaceLayout) {
  const density =
    typeof layout.layout.density === "string" ? layout.layout.density : "comfortable";
  const widgets = Array.isArray(layout.layout.widgets)
    ? layout.layout.widgets.filter((widget): widget is string => typeof widget === "string")
    : [];
  return { density, widgets };
}

export function WorkspacesTab() {
  const { t, locale } = useLocale();
  const { user, tenant } = useSession();
  const timeZone = tenant?.timezone ?? "Asia/Riyadh";
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = canManageRole(user?.role);

  const [editing, setEditing] = useState<WorkspaceLayout | "new" | null>(null);
  const [deleting, setDeleting] = useState<WorkspaceLayout | null>(null);

  const workspaceQuery = useQuery({
    queryKey: ["workspace"],
    queryFn: () => api.get<WorkspaceLayout[]>("/api/workspace"),
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => api.put<WorkspaceLayout>(`/api/workspace/${id}`, { isDefault: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      await queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      toast({ title: "Default workspace updated" });
    },
    onError: (error) => {
      toast({
        title: "Could not set the default",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/workspace/${id}`),
    onSuccess: async () => {
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({ title: "Workspace removed" });
    },
    onError: (error) => {
      toast({
        title: "Could not remove the workspace",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "error",
      });
    },
  });

  const layouts = workspaceQuery.data ?? [];

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <CardHeader
            eyebrow="Every manager, their own lens"
            title={t("settings.workspace")}
            description="Personal layouts change what each manager sees first. Shared layouts keep the whole club aligned."
          />
          <Button onClick={() => setEditing("new")} icon={<Plus className="size-4" />}>
            {t("settings.addLayout")}
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="moss">{layouts.length} layouts</Badge>
          <Badge tone="outline">{layouts.filter((layout) => layout.userId === null).length} shared</Badge>
          <Badge tone="outline">{layouts.filter((layout) => layout.userId === user?.id).length} personal</Badge>
        </div>
      </Card>

      {workspaceQuery.isLoading ? (
        <ListSkeleton rows={4} />
      ) : workspaceQuery.isError ? (
        <ErrorState
          title="Workspaces did not load"
          description="Try again or check the API connection."
          action={<Button onClick={() => void workspaceQuery.refetch()}>Try again</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {layouts.map((layout) => {
            const { density, widgets } = layoutDetails(layout);
            const own = layout.userId === user?.id;
            const editable = own || canManage;

            return (
              <Card key={layout.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate text-sm font-semibold text-ink">
                      {layout.name}
                      {layout.isDefault ? <Badge tone="brass">{t("settings.default")}</Badge> : null}
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink-soft/50">
                      {layout.userId === null ? "Shared across the club" : own ? "Personal to you" : "Personal layout"}
                    </p>
                  </div>
                  <Badge tone="outline">{densityLabels[density] ?? density}</Badge>
                </div>

                <div className="mt-3 flex min-h-12 flex-wrap content-start gap-1.5">
                  {widgets.length > 0 ? (
                    widgets.map((widget) => (
                      <span
                        key={widget}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper-soft/60 px-2 py-1 text-[9px] font-medium text-ink-soft"
                      >
                        <LayoutDashboard className="size-2.5 text-moss" />
                        {widget}
                      </span>
                    ))
                  ) : (
                    <span className="text-[10px] text-ink-soft/40">No widgets configured.</span>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
                  <span className="text-[10px] text-ink-soft/40">
                    {formatDate(layout.updatedAt, locale, { day: "numeric", month: "short" }, timeZone)}
                  </span>
                  <div className="flex items-center gap-1">
                    {!layout.isDefault ? (
                      <button
                        type="button"
                        disabled={!editable || defaultMutation.isPending}
                        onClick={() => defaultMutation.mutate(layout.id)}
                        className="me-1 text-[10px] font-bold uppercase tracking-[0.1em] text-ink-soft/50 transition hover:text-ink disabled:opacity-40"
                      >
                        Make default
                      </button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setEditing(layout)}
                      disabled={!editable}
                      aria-label={`Edit ${layout.name}`}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setDeleting(layout)}
                      disabled={!editable || layout.isDefault}
                      aria-label={`Remove ${layout.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {editing !== null ? (
        <WorkspaceModal
          key={editing === "new" ? "new" : editing.id}
          layout={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this workspace?"
        description={deleting ? `"${deleting.name}" will be removed from the club layouts.` : undefined}
        confirmLabel="Remove workspace"
        danger
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleting) deleteMutation.mutate(deleting.id);
        }}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function WorkspaceModal({
  layout,
  onClose,
}: {
  layout: WorkspaceLayout | null;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const initial = layout ? layoutDetails(layout) : { density: "comfortable", widgets: [] as string[] };
  const [name, setName] = useState(layout?.name ?? "");
  const [density, setDensity] = useState(initial.density);
  const [widgets, setWidgets] = useState<string[]>(initial.widgets);
  const [isDefault, setIsDefault] = useState(layout?.isDefault ?? false);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      layout
        ? api.put<WorkspaceLayout>(`/api/workspace/${layout.id}`, body)
        : api.post<WorkspaceLayout>("/api/workspace", body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["workspace"] });
      await queryClient.invalidateQueries({ queryKey: ["audit"] });
      toast({
        title: layout ? "Workspace updated" : "Workspace created",
        description: "The layout is ready for the next session.",
      });
      onClose();
    },
    onError: (cause) => {
      setError(cause instanceof Error ? cause.message : "Could not save the workspace.");
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("A workspace name is required.");
      return;
    }

    mutation.mutate({
      name: name.trim(),
      layout: { density, widgets },
      isDefault,
    });
  }

  function toggleWidget(widget: string) {
    setWidgets((current) =>
      current.includes(widget) ? current.filter((item) => item !== widget) : [...current, widget],
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={layout ? "Edit workspace" : t("settings.addLayout")}
      description="Choose the density and widgets this manager sees first."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            form="workspace-form"
            loading={mutation.isPending}
            icon={<Check className="size-4" />}
          >
            {layout ? t("common.update") : t("common.create")}
          </Button>
        </>
      }
    >
      <form id="workspace-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("settings.layoutName")} required>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Owner lens"
            />
          </Field>
          <Field label="Density" hint="How much information fits on screen.">
            <Select value={density} onChange={(event) => setDensity(event.target.value)}>
              {Object.entries(densityLabels).map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold tracking-wide text-ink-soft">Widgets</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {widgetOptions.map((widget) => {
              const active = widgets.includes(widget);
              return (
                <button
                  key={widget}
                  type="button"
                  onClick={() => toggleWidget(widget)}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-2.5 py-2 text-start text-[10px] font-semibold transition",
                    active
                      ? "border-pine/25 bg-pine/8 text-pine"
                      : "border-line bg-paper-soft/40 text-ink-soft hover:border-pine/20",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-4 place-items-center rounded border",
                      active ? "border-pine bg-pine text-paper-soft" : "border-line-strong",
                    )}
                  >
                    {active ? <Check className="size-2.5" /> : null}
                  </span>
                  {widget}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-paper-soft/50 p-3">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(event) => setIsDefault(event.target.checked)}
            className="mt-0.5 size-4 accent-[#14523f]"
          />
          <span>
            <span className="block text-xs font-semibold text-ink">{t("settings.default")}</span>
            <span className="mt-0.5 block text-[11px] text-ink-soft/65">
              Load this layout when the workspace opens.
            </span>
          </span>
        </label>

        <div className="flex items-start gap-2.5 rounded-2xl border border-brass/20 bg-brass/8 p-3">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-[#7b5b10]" />
          <p className="text-[11px] leading-relaxed text-ink-soft">
            Personal workspaces belong to the current manager. Owners and managers can edit shared
            layouts and set the club default.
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
