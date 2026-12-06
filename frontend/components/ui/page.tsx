import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { Card } from "./card";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-moss">
            <span className="inline-block size-1.5 rounded-full bg-brass" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-4xl leading-[0.98] tracking-[-0.035em] text-ink sm:text-[2.75rem]">
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  trend,
  className,
  accent = false,
}: {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  trend?: { value: string; positive?: boolean };
  className?: string;
  accent?: boolean;
}) {
  return (
    <Card
      className={cn(
        "relative overflow-hidden p-5",
        accent && "border-pine/20 bg-pine text-paper-soft",
        className,
      )}
    >
      {accent ? (
        <div className="pointer-events-none absolute -end-12 -top-14 size-40 rounded-full bg-brass/20 blur-2xl" />
      ) : null}
      <div className="flex items-start justify-between gap-3">
        <p
          className={cn(
            "text-[11px] font-bold uppercase tracking-[0.14em]",
            accent ? "text-paper/55" : "text-moss",
          )}
        >
          {label}
        </p>
        {icon ? (
          <span
            className={cn(
              "grid size-8 place-items-center rounded-xl",
              accent ? "bg-paper/10 text-brass-soft" : "bg-pine/7 text-pine",
            )}
          >
            {icon}
          </span>
        ) : null}
      </div>
      <p
        className={cn(
          "mt-3 font-display text-[2rem] leading-none tracking-[-0.03em]",
          accent ? "text-paper-soft" : "text-ink",
        )}
      >
        {value}
      </p>
      <div className="mt-3 flex items-center gap-2">
        {trend ? (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[11px] font-bold",
              trend.positive ? "text-pine-soft" : "text-clay",
              accent && "text-brass-soft",
            )}
          >
            {trend.positive ? (
              <ArrowUpRight className="size-3" />
            ) : (
              <ArrowDownRight className="size-3" />
            )}
            {trend.value}
          </span>
        ) : null}
        {hint ? (
          <span
            className={cn(
              "text-[11px] leading-none",
              accent ? "text-paper/55" : "text-ink-soft/65",
            )}
          >
            {hint}
          </span>
        ) : null}
      </div>
    </Card>
  );
}
