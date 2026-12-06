import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone =
  | "neutral"
  | "pine"
  | "brass"
  | "clay"
  | "moss"
  | "outline";

const tones: Record<BadgeTone, string> = {
  neutral: "border-ink/10 bg-ink/5 text-ink-soft",
  pine: "border-pine/15 bg-pine/10 text-pine",
  brass: "border-brass/30 bg-brass/15 text-[#7b5b10]",
  clay: "border-clay/20 bg-clay/10 text-clay",
  moss: "border-moss/25 bg-mist/70 text-pine-soft",
  outline: "border-line-strong bg-transparent text-ink-soft",
};

export function Badge({
  children,
  tone = "neutral",
  dot,
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  dot?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide",
        tones[tone],
        className,
      )}
    >
      {dot ? <span className={cn("size-1.5 rounded-full", dot)} /> : null}
      {children}
    </span>
  );
}

export function BookingStatusBadge({
  status,
  labels,
}: {
  status: "confirmed" | "checked_in" | "cancelled" | "no_show";
  labels?: Partial<Record<"confirmed" | "checked_in" | "cancelled" | "no_show", string>>;
}) {
  const config = {
    confirmed: {
      tone: "pine" as const,
      dot: "bg-pine-soft",
      label: labels?.confirmed ?? "Confirmed",
    },
    checked_in: {
      tone: "moss" as const,
      dot: "bg-moss",
      label: labels?.checked_in ?? "Checked in",
    },
    cancelled: {
      tone: "clay" as const,
      dot: "bg-clay",
      label: labels?.cancelled ?? "Cancelled",
    },
    no_show: {
      tone: "neutral" as const,
      dot: "bg-ink/30",
      label: labels?.no_show ?? "No show",
    },
  }[status];

  return (
    <Badge tone={config.tone} dot={config.dot}>
      {config.label}
    </Badge>
  );
}
