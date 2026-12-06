"use client";

import dynamic from "next/dynamic";
import { Compass, Flag, TreePine } from "lucide-react";
import { useMemo, type CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { useHasWebGL, useInView, useReducedMotion } from "@/lib/use-3d";

export type CourseMarker = {
  id: string;
  label: string;
  timeLabel: string;
  status: "confirmed" | "checked_in";
  players: number;
  ref: string;
};

const Scene = dynamic(
  () => import("./course-scene").then((module) => module.CourseScene),
  {
    ssr: false,
    loading: () => <MapLoading />,
  },
);

function MapLoading() {
  return (
    <div className="absolute inset-0 grid place-items-center">
      <div className="flex flex-col items-center gap-3">
        <span className="relative flex size-10 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-brass/25" />
          <span className="relative size-2.5 rounded-full bg-brass" />
        </span>
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-paper/45">
          Shaping the course
        </span>
      </div>
    </div>
  );
}

function CourseFallback({
  markers,
  selectedId,
  onSelect,
}: {
  markers: CourseMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const points = useMemo(
    () =>
      markers.slice(0, 10).map((marker, index, list) => {
        const t = list.length <= 1 ? 0.5 : index / (list.length - 1);
        return {
          marker,
          left: 18 + t * 64,
          top: 58 + Math.sin(t * Math.PI * 2.3) * 11 + (index % 2 === 0 ? 4 : -4),
        };
      }),
    [markers],
  );

  return (
    <div className="absolute inset-0">
      <svg
        viewBox="0 0 640 420"
        className="absolute inset-0 h-full w-full"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="fallbackGlow" cx="60%" cy="24%" r="80%">
            <stop offset="0%" stopColor="#1c5a43" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#07271f" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="islandTop" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2e6e52" />
            <stop offset="100%" stopColor="#194c3a" />
          </linearGradient>
        </defs>
        <rect width="640" height="420" fill="url(#fallbackGlow)" />
        <g transform="translate(320 235)">
          <path
            d="M-250 60 L-210 -95 L-50 -145 L150 -120 L240 -10 L205 115 L60 160 L-130 150 Z"
            fill="#0a3026"
            opacity="0.92"
          />
          <path
            d="M-235 48 L-198 -83 L-48 -130 L142 -107 L226 -8 L192 102 L56 145 L-122 136 Z"
            fill="url(#islandTop)"
          />
          <path
            d="M-190 20 C-115 -48 -80 74 -5 16 C70 -42 100 30 170 -26"
            fill="none"
            stroke="#7fb072"
            strokeWidth="30"
            strokeLinecap="round"
            opacity="0.95"
          />
          <ellipse cx="170" cy="-26" rx="34" ry="27" fill="#8fc47f" />
          <ellipse cx="-115" cy="95" rx="42" ry="24" fill="#205f5c" opacity="0.9" />
          <circle cx="135" cy="48" r="15" fill="#d8c49a" />
          <circle cx="-15" cy="-45" r="12" fill="#d8c49a" />
          <g transform="translate(-200 -40)">
            <rect x="-28" y="-12" width="56" height="30" rx="6" fill="#d8cbb0" />
            <path d="M-34 -12 L0 -32 L34 -12 Z" fill="#7a4b34" />
          </g>
          {[
            [-210, -90],
            [-160, -112],
            [-70, -127],
            [40, -120],
            [140, -98],
            [205, -55],
            [218, 40],
            [175, 100],
            [100, 128],
            [10, 140],
            [-90, 132],
            [-170, 105],
          ].map(([x, y], index) => (
            <g key={index} transform={`translate(${x} ${y})`}>
              <rect x="-2" y="0" width="4" height="12" fill="#6f5136" />
              <circle cx="0" cy="-4" r="10" fill={index % 2 ? "#25694d" : "#1c5a43"} />
            </g>
          ))}
          <g transform="translate(170 -26)">
            <line x1="0" y1="0" x2="0" y2="-38" stroke="#f0e6ce" strokeWidth="2" />
            <path d="M0 -38 L25 -30 L0 -21 Z" fill="#c8a24a" />
          </g>
        </g>
      </svg>

      {points.map(({ marker, left, top }) => {
        const selected = marker.id === selectedId;

        return (
          <button
            key={marker.id}
            type="button"
            onClick={() => onSelect?.(marker.id)}
            className="group absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${left}%`, top: `${top}%` }}
            aria-label={`${marker.timeLabel} · ${marker.label}`}
          >
            <span
              className={cn(
                "relative grid size-4 place-items-center rounded-full border-2 transition",
                selected
                  ? "scale-125 border-brass bg-brass shadow-[0_0_0_5px_rgba(200,162,74,0.22)]"
                  : marker.status === "checked_in"
                    ? "border-[#8fd0a8] bg-[#8fd0a8]"
                    : "border-paper bg-paper",
              )}
            >
              <span className="size-1.5 rounded-full bg-pine-deep" />
            </span>
            <span className="pointer-events-none absolute start-1/2 top-5 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-paper/15 bg-pine-deep/95 px-2 py-1 text-[10px] font-semibold text-paper-soft shadow-lg group-hover:block">
              {marker.timeLabel} · {marker.players}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function CourseMap({
  markers = [],
  selectedId,
  onSelect,
  className,
  variant = "panel",
  showLegend = true,
}: {
  markers?: CourseMarker[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  className?: string;
  variant?: "panel" | "hero";
  showLegend?: boolean;
}) {
  const reduced = useReducedMotion();
  const webgl = useHasWebGL();
  const { ref, inView } = useInView<HTMLDivElement>();
  const use3d = webgl === true && !reduced;

  return (
    <div
      ref={ref}
      className={cn(
        "relative isolate overflow-hidden rounded-[2rem] border border-paper/10 pine-wash",
        variant === "hero" ? "min-h-[420px] sm:min-h-[520px]" : "min-h-[320px] sm:min-h-[400px]",
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={
          {
            backgroundImage:
              "radial-gradient(circle at 50% 45%, rgba(103,165,124,0.18), transparent 55%), radial-gradient(circle at 20% 80%, rgba(200,162,74,0.12), transparent 45%)",
          } as CSSProperties
        }
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-5">
        <div className="flex items-center gap-2 rounded-full border border-paper/10 bg-pine-deep/35 px-3 py-1.5 backdrop-blur">
          <span className="relative flex size-2">
            <span className="absolute inset-0 animate-ping rounded-full bg-emerald-300/60" />
            <span className="relative size-2 rounded-full bg-emerald-300" />
          </span>
          <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-paper/70">
            Live course
          </span>
        </div>
        <div className="hidden items-center gap-2 rounded-full border border-paper/10 bg-pine-deep/35 px-3 py-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-paper/55 backdrop-blur sm:flex">
          <Compass className="size-3 text-brass" />
          Riyadh · Hole 9
        </div>
      </div>

      <div className="absolute inset-0">
        {use3d ? (
          <Scene
            markers={markers}
            selectedId={selectedId}
            onSelect={onSelect}
            interactive={Boolean(onSelect)}
            active={inView}
          />
        ) : (
          <CourseFallback markers={markers} selectedId={selectedId} onSelect={onSelect} />
        )}
      </div>

      {showLegend ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-end justify-between gap-3 bg-gradient-to-t from-pine-deep/75 to-transparent p-5 pt-16">
          <div className="flex flex-wrap gap-3 text-[10px] font-semibold text-paper/65">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-paper" />
              Confirmed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[#8fd0a8]" />
              On course
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-brass" />
              Selected
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-paper/40">
            <TreePine className="size-3" />
            {markers.length} groups
            <Flag className="ms-2 size-3 text-brass" />
          </div>
        </div>
      ) : null}
    </div>
  );
}
