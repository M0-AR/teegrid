"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

type Point = { label: string; value: number };

function linePath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0]!.x} ${points[0]!.y}`;

  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1]!;
    const controlX = (previous.x + point.x) / 2;
    return `${path} C ${controlX} ${previous.y}, ${controlX} ${point.y}, ${point.x} ${point.y}`;
  }, "");
}

export function AreaChart({
  data,
  className,
  color = "#14523f",
  height = 180,
  id,
}: {
  data: Point[];
  className?: string;
  color?: string;
  height?: number;
  id?: string;
}) {
  const generatedId = useId();
  const gradientId = `area-${(id ?? generatedId).replace(/[:]/g, "")}`;
  const width = 640;
  const padY = 18;
  const values = data.map((point) => point.value);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const step = data.length > 1 ? width / (data.length - 1) : width;

  const points = data.map((point, index) => ({
    x: data.length > 1 ? index * step : width / 2,
    y: padY + (1 - (point.value - min) / range) * (height - padY * 2),
  }));

  const line = linePath(points);
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;

  if (data.length === 0) {
    return (
      <div
        className={cn("grid place-items-center rounded-2xl border border-dashed border-line text-xs text-ink-soft", className)}
        style={{ height }}
      >
        No data yet
      </div>
    );
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("w-full overflow-visible", className)}
      style={{ height }}
      role="img"
      aria-label="Trend chart"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.26" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((fraction) => (
        <line
          key={fraction}
          x1="0"
          x2={width}
          y1={padY + fraction * (height - padY * 2)}
          y2={padY + fraction * (height - padY * 2)}
          stroke="rgba(19,34,27,0.07)"
          strokeDasharray="4 8"
        />
      ))}
      <path d={area} fill={`url(#${gradientId})`} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2.4"
        vectorEffect="non-scaling-stroke"
        strokeLinecap="round"
      />
      {points.length > 0 ? (
        <circle
          cx={points[points.length - 1]!.x}
          cy={points[points.length - 1]!.y}
          r="4"
          fill={color}
          stroke="#fbf8f1"
          strokeWidth="3"
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  );
}

export function BarChart({
  data,
  className,
  height = 150,
  color = "#14523f",
  highlightLast = true,
}: {
  data: Point[];
  className?: string;
  height?: number;
  color?: string;
  highlightLast?: boolean;
}) {
  const max = Math.max(...data.map((point) => point.value), 1);

  if (data.length === 0) {
    return (
      <div
        className={cn("grid place-items-center rounded-2xl border border-dashed border-line text-xs text-ink-soft", className)}
        style={{ height }}
      >
        No data yet
      </div>
    );
  }

  return (
    <div
      className={cn("flex items-end gap-1.5", className)}
      style={{ height }}
      role="img"
      aria-label="Bar chart"
    >
      {data.map((point, index) => {
        const isLast = index === data.length - 1;
        return (
          <div key={`${point.label}-${index}`} className="group relative flex h-full flex-1 items-end">
            <div
              className="w-full rounded-t-lg transition-all duration-300 group-hover:opacity-80"
              style={{
                height: `${Math.max((point.value / max) * 100, point.value > 0 ? 5 : 1.5)}%`,
                background:
                  isLast && highlightLast
                    ? "linear-gradient(180deg, #c8a24a, #a98537)"
                    : `linear-gradient(180deg, ${color}, ${color}bb)`,
              }}
            />
            <div className="pointer-events-none absolute bottom-full start-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg bg-pine-deep px-2 py-1 text-[10px] font-semibold text-paper-soft shadow-lg group-hover:block">
              {point.label}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Donut({
  segments,
  size = 164,
  thickness = 18,
  label,
  sublabel,
}: {
  segments: { value: number; color: string; label: string }[];
  size?: number;
  thickness?: number;
  label?: string;
  sublabel?: string;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(19,34,27,0.07)"
          strokeWidth={thickness}
        />
        {total > 0
          ? segments.map((segment) => {
              const length = (segment.value / total) * circumference;
              const strokeDasharray = `${Math.max(length - 3, 0)} ${circumference - Math.max(length - 3, 0)}`;
              const strokeDashoffset = -offset;
              offset += length;

              return (
                <circle
                  key={segment.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={thickness}
                  strokeLinecap="round"
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                />
              );
            })
          : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-2xl leading-none tracking-[-0.03em] text-ink">{label}</span>
        {sublabel ? (
          <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.14em] text-moss">
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}
