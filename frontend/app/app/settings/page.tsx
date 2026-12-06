"use client";

import {
  Building2,
  ListChecks,
  Palette,
  Plug,
  ScrollText,
  Users,
  Wand2,
  LayoutDashboard,
} from "lucide-react";
import { useState } from "react";
import { useLocale, useSession } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { roleLabels } from "@/lib/i18n";
import { AuditTab } from "./audit-tab";
import { BrandingTab, ClubTab } from "./club-tab";
import { FieldsTab, WorkflowsTab, WorkspacesTab } from "./config-tabs";
import { IntegrationsTab } from "./integrations-tab";
import { TeamTab } from "./team-tab";

type TabId =
  | "club"
  | "branding"
  | "team"
  | "fields"
  | "workflows"
  | "workspace"
  | "audit"
  | "integrations";

export default function SettingsPage() {
  const { t, locale } = useLocale();
  const { user } = useSession();
  const [tab, setTab] = useState<TabId>("club");
  const canManage = user?.role === "owner" || user?.role === "manager";

  const tabLabel = (icon: React.ReactNode, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      {icon}
      {label}
    </span>
  );

  const tabs: TabItem[] = [
    { id: "club", label: tabLabel(<Building2 className="size-3.5" />, t("settings.club")) },
    { id: "branding", label: tabLabel(<Palette className="size-3.5" />, t("settings.branding")) },
    { id: "team", label: tabLabel(<Users className="size-3.5" />, t("settings.team")) },
    { id: "fields", label: tabLabel(<ListChecks className="size-3.5" />, t("settings.fields")) },
    { id: "workflows", label: tabLabel(<Wand2 className="size-3.5" />, t("settings.workflows")) },
    {
      id: "workspace",
      label: tabLabel(<LayoutDashboard className="size-3.5" />, t("settings.workspace")),
    },
    { id: "audit", label: tabLabel(<ScrollText className="size-3.5" />, t("settings.audit")) },
    { id: "integrations", label: tabLabel(<Plug className="size-3.5" />, t("settings.integrations")) },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Club configuration"
        title={t("settings.title")}
        subtitle={t("settings.subtitle")}
        actions={
          <>
            <Badge tone="outline">
              {user ? roleLabels[locale][user.role] ?? user.role : "Guest"}
            </Badge>
            <Badge tone={canManage ? "moss" : "neutral"} dot={canManage ? "bg-moss" : "bg-ink/25"}>
              {canManage ? "Full control" : "Read only"}
            </Badge>
          </>
        }
      />

      <Tabs items={tabs} value={tab} onChange={(next) => setTab(next as TabId)} />

      <div key={tab} className="animate-fade-up">
        {tab === "club" ? <ClubTab /> : null}
        {tab === "branding" ? <BrandingTab /> : null}
        {tab === "team" ? <TeamTab /> : null}
        {tab === "fields" ? <FieldsTab /> : null}
        {tab === "workflows" ? <WorkflowsTab /> : null}
        {tab === "workspace" ? <WorkspacesTab /> : null}
        {tab === "audit" ? <AuditTab /> : null}
        {tab === "integrations" ? <IntegrationsTab /> : null}
      </div>
    </div>
  );
}
