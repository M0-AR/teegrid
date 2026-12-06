"use client";

import {
  BookOpenCheck,
  Cable,
  CreditCard,
  Mail,
  MessageCircle,
  Store,
  Workflow,
  Zap,
} from "lucide-react";
import { useLocale } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";

const integrations = [
  {
    name: "Stripe",
    category: "Payments",
    description: "Card payments, saved cards, and pay-by-link for online tee times.",
    icon: CreditCard,
    status: "In design",
  },
  {
    name: "Lightspeed Retail",
    category: "Inventory",
    description: "Sync the pro shop catalogue, stock counts, and daily sales.",
    icon: Store,
    status: "Planned",
  },
  {
    name: "Mailchimp",
    category: "Marketing",
    description: "Send member newsletters and segment by rounds played or spend.",
    icon: Mail,
    status: "Planned",
  },
  {
    name: "WhatsApp Business",
    category: "Messaging",
    description: "Tee-time confirmations, arrival reminders, and weather alerts.",
    icon: MessageCircle,
    status: "In design",
  },
  {
    name: "QuickBooks",
    category: "Accounting",
    description: "Push the daily ledger summary and reconcile VAT automatically.",
    icon: BookOpenCheck,
    status: "Planned",
  },
  {
    name: "Zapier",
    category: "Automation",
    description: "Bridge club events into thousands of downstream tools.",
    icon: Zap,
    status: "Planned",
  },
];

export function IntegrationsTab() {
  const { t } = useLocale();

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <CardHeader
          eyebrow="Connected club"
          title={t("settings.integrations")}
          description={t("settings.integrationsSub")}
          action={<Badge tone="outline">{t("settings.comingSoon")}</Badge>}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="moss">{integrations.length} planned connectors</Badge>
          <Badge tone="outline">Per-club credentials</Badge>
          <Badge tone="outline">Audited connections</Badge>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {integrations.map((integration) => {
          const Icon = integration.icon;
          return (
            <Card key={integration.name} className="group relative overflow-hidden p-5">
              <div className="pointer-events-none absolute -end-10 -top-10 size-28 rounded-full bg-brass/10 blur-2xl transition group-hover:bg-brass/20" />
              <div className="relative flex items-start justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-2xl border border-line bg-paper-soft/70 text-pine">
                  <Icon className="size-4" />
                </span>
                <Badge tone={integration.status === "In design" ? "brass" : "neutral"}>
                  {integration.status}
                </Badge>
              </div>
              <p className="relative mt-4 text-sm font-semibold text-ink">{integration.name}</p>
              <p className="relative mt-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                {integration.category}
              </p>
              <p className="relative mt-2 min-h-10 text-[11px] leading-relaxed text-ink-soft/70">
                {integration.description}
              </p>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="flex items-start gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pine/7 text-pine">
            <Cable className="size-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-ink">Credentials stay per club</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft/65">
              Each connector stores its own encrypted credentials inside the club tenant boundary.
            </p>
          </div>
        </Card>
        <Card className="flex items-start gap-3 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-pine/7 text-pine">
            <Workflow className="size-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-ink">Events already flow</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-ink-soft/65">
              Automations can already notify the team. Connectors will extend those actions outward.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
