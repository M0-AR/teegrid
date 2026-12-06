"use client";

import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  CalendarDays,
  Check,
  CircleDollarSign,
  Fingerprint,
  Globe,
  KeyRound,
  Languages,
  Layers,
  LockKeyhole,
  Play,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from "lucide-react";
import { AreaChart } from "@/components/charts";
import { Logo } from "@/components/logo";
import { CourseMap } from "@/components/three/course-map";
import { useLocale } from "@/components/providers";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const demoMarkers = [
  { id: "m1", label: "Al-Harbi group", timeLabel: "07:20", status: "checked_in" as const, players: 4, ref: "TG-8F21A0C4" },
  { id: "m2", label: "Al-Qahtani group", timeLabel: "08:00", status: "confirmed" as const, players: 3, ref: "TG-2B19CC41" },
  { id: "m3", label: "Riyadh Golf Society", timeLabel: "08:40", status: "confirmed" as const, players: 4, ref: "TG-61DA3E88" },
  { id: "m4", label: "Al-Otaibi group", timeLabel: "09:10", status: "checked_in" as const, players: 2, ref: "TG-90A1B7F2" },
  { id: "m5", label: "Corporate shotgun", timeLabel: "10:00", status: "confirmed" as const, players: 4, ref: "TG-C4E2D710" },
  { id: "m6", label: "Junior academy", timeLabel: "15:30", status: "confirmed" as const, players: 4, ref: "TG-7A44E2B9" },
];

const spark = [
  { label: "Mon", value: 4200 },
  { label: "Tue", value: 5100 },
  { label: "Wed", value: 4600 },
  { label: "Thu", value: 6800 },
  { label: "Fri", value: 8200 },
  { label: "Sat", value: 9400 },
  { label: "Sun", value: 7600 },
  { label: "Mon", value: 8900 },
  { label: "Tue", value: 9800 },
  { label: "Wed", value: 11200 },
  { label: "Thu", value: 10400 },
  { label: "Fri", value: 12800 },
];

const features = [
  {
    icon: CalendarDays,
    title: "A tee sheet that thinks",
    body: "Drag a group, block a slot, check in four players, and reflow the day — without ever losing the thread.",
    detail: "Live capacity · group check-in · waitlist",
  },
  {
    icon: ReceiptText,
    title: "One source of truth",
    body: "Every green fee, cart, coffee, and membership posts to a real double-entry ledger, not a spreadsheet.",
    detail: "POS · VAT · house accounts · trial balance",
  },
  {
    icon: Workflow,
    title: "A club that adapts",
    body: "Custom fields, automations, and per-manager workspaces make TeeGrid feel like it was built for your club.",
    detail: "Fields · workflows · layouts · Arabic RTL",
  },
];

const plans = [
  {
    name: "Fairway",
    price: "SAR 1,900",
    cadence: "/ month",
    body: "For nine-hole clubs and academies finding their rhythm.",
    features: ["Tee sheet & bookings", "POS + ledger", "Up to 1,500 customers", "2 team roles"],
  },
  {
    name: "Championship",
    price: "SAR 3,900",
    cadence: "/ month",
    body: "The full club operating system, composed for daily play.",
    features: [
      "Everything in Fairway",
      "3D live course map",
      "Custom fields & automations",
      "Per-manager workspaces",
      "Arabic & English",
    ],
    featured: true,
  },
  {
    name: "Portfolio",
    price: "Custom",
    cadence: "",
    body: "For management groups running multiple clubs and courses.",
    features: ["Multi-club rollups", "SSO & SCIM", "Advanced audit exports", "Dedicated success"],
  },
];

export default function LandingPage() {
  const { t, locale, toggleLocale } = useLocale();

  return (
    <main className="paper-grain hero-wash min-h-screen overflow-hidden">
      <header className="relative z-30 mx-auto flex max-w-[1440px] items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link href="/" aria-label="TeeGrid home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-8 text-xs font-semibold text-ink-soft lg:flex">
          <a href="#platform" className="transition hover:text-ink">
            Platform
          </a>
          <a href="#operations" className="transition hover:text-ink">
            Operations
          </a>
          <a href="#pricing" className="transition hover:text-ink">
            Pricing
          </a>
          <a href="#security" className="transition hover:text-ink">
            Security
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleLocale}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-paper-soft/55 px-3 text-xs font-semibold text-ink-soft backdrop-blur transition hover:bg-paper-soft hover:text-ink"
          >
            <Globe className="size-3.5" />
            {t("shell.language")}
          </button>
          <Link href="/login" className={buttonClasses({ variant: "ghost", size: "sm" })}>
            {t("landing.signIn")}
          </Link>
          <Link
            href="/login"
            className={buttonClasses({ variant: "primary", size: "sm", className: "hidden sm:inline-flex" })}
          >
            {t("landing.demo")}
            <ArrowRight className="size-3.5 rtl:rotate-180" />
          </Link>
        </div>
      </header>

      <section className="relative mx-auto max-w-[1440px] px-5 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-14">
        <div className="grid-lines pointer-events-none absolute inset-0 -z-10" />
        <div className="grid items-center gap-12 lg:grid-cols-[1.04fr_0.96fr]">
          <div className="relative z-10 stagger">
            <div className="inline-flex items-center gap-2 rounded-full border border-pine/12 bg-paper-soft/70 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-pine backdrop-blur">
              <Sparkles className="size-3 text-brass" />
              The 2026 club operating system
            </div>
            <h1 className="mt-6 max-w-[13ch] font-display text-[3.2rem] leading-[0.94] tracking-[-0.05em] text-ink sm:text-[4.4rem] xl:text-[5.5rem]">
              Run the whole club from one{" "}
              <span className="relative italic text-pine">
                living
                <svg
                  viewBox="0 0 240 18"
                  className="absolute -bottom-1 left-0 w-full text-brass/60"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 12C58 4 146 2 237 9"
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>{" "}
              surface.
            </h1>
            <p className="mt-6 max-w-xl text-[15px] leading-relaxed text-ink-soft">
              Tee sheet, point of sale, members, and a real double-entry ledger — composed into one
              calm, beautiful system your team will actually love.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/login" className={buttonClasses({ size: "lg", className: "group" })}>
                {t("landing.cta")}
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5 rtl:rotate-180" />
              </Link>
              <Link
                href="/login"
                className={buttonClasses({ variant: "secondary", size: "lg", className: "gap-2.5" })}
              >
                <span className="grid size-7 place-items-center rounded-full bg-pine text-paper">
                  <Play className="size-3 fill-current" />
                </span>
                {t("landing.secondary")}
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-line pt-5 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft/55">
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-pine" /> Double-entry ledger
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-pine" /> Arabic-first · RTL
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Check className="size-3.5 text-pine" /> Per-manager workspaces
              </span>
            </div>
          </div>

          <div className="relative z-10 animate-fade-up">
            <div className="absolute -inset-8 -z-10 rounded-[3rem] bg-brass/10 blur-3xl" />
            <CourseMap
              variant="hero"
              markers={demoMarkers}
              showLegend={false}
              className="shadow-lift"
            />
            <div className="absolute -start-4 bottom-10 z-20 hidden rounded-2xl border border-line bg-paper-soft/95 p-3.5 shadow-lift backdrop-blur sm:block">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-xl bg-pine/8 text-pine">
                  <Users className="size-4" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                    On the course
                  </p>
                  <p className="text-sm font-semibold text-ink">6 groups · 21 players</p>
                </div>
              </div>
            </div>
            <div className="absolute -end-3 top-16 z-20 hidden rounded-2xl border border-paper/10 bg-pine-deep/80 p-3.5 text-paper-soft shadow-lift backdrop-blur sm:block">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-xl bg-brass/15 text-brass-soft">
                  <CircleDollarSign className="size-4" />
                </span>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-paper/45">
                    POS · synced
                  </p>
                  <p className="text-sm font-semibold">Every sale posts to the ledger</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="ticker-mask border-y border-line bg-paper-soft/45">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-8 gap-y-2 px-5 py-3.5 text-[10px] font-bold uppercase tracking-[0.18em] text-ink-soft/55 sm:px-8 lg:px-12">
          <span>Tee sheet</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>Point of sale</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>CRM</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>Double-entry ledger</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>Automations</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>Custom fields</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>3D course map</span>
          <span className="size-1 rounded-full bg-brass" />
          <span>Arabic RTL</span>
        </div>
      </div>

      <section id="platform" className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-moss">
              The platform
            </p>
            <h2 className="mt-3 max-w-2xl font-display text-4xl leading-[1.02] tracking-[-0.04em] text-ink sm:text-5xl">
              Everything the club touches.
              <br />
              <span className="italic text-pine">Nothing it doesn’t.</span>
            </h2>
          </div>
          <p className="max-w-sm text-sm leading-relaxed text-ink-soft">
            {t("landing.proof")} Three surfaces, one calm operating rhythm — from the first tee time
            to the last receipt.
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {features.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <Card
                key={feature.title}
                className="group relative overflow-hidden p-6 transition duration-300 hover:-translate-y-1 hover:shadow-lift"
              >
                <div className="pointer-events-none absolute -end-10 -top-10 size-36 rounded-full bg-brass/8 blur-2xl transition group-hover:bg-brass/14" />
                <div className="flex items-center justify-between">
                  <span className="grid size-11 place-items-center rounded-2xl bg-pine text-brass-soft shadow-[0_14px_30px_-18px_rgba(11,59,46,0.9)]">
                    <Icon className="size-5" />
                  </span>
                  <span className="font-display text-4xl italic text-ink/8">0{index + 1}</span>
                </div>
                <h3 className="mt-6 font-display text-2xl tracking-[-0.02em] text-ink">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{feature.body}</p>
                <p className="mt-5 border-t border-line pt-3 text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                  {feature.detail}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      <section id="operations" className="relative overflow-hidden bg-paper-deep/55 py-20 lg:py-28">
        <div className="mx-auto grid max-w-[1440px] items-center gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:px-12">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-moss">
              Live operations
            </p>
            <h2 className="mt-3 font-display text-4xl leading-[1.02] tracking-[-0.04em] text-ink sm:text-5xl">
              A morning brief
              <br />
              <span className="italic text-pine">the whole team can read.</span>
            </h2>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-ink-soft">
              Revenue, rounds, occupancy, and the next group on the tee — composed into one glance.
              The manager sees the club. The starter sees the next four groups. The owner sees the
              truth.
            </p>
            <div className="mt-7 space-y-3">
              {[
                { icon: Layers, title: "Per-manager workspaces", body: "Each role gets the layout it needs." },
                { icon: BarChart3, title: "A real financial pulse", body: "Revenue, VAT, and trial balance in one ledger." },
                { icon: Workflow, title: "Automations that wait for you", body: "VIP arrivals and rain checks, handled." },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl border border-line bg-paper-soft/70 text-pine">
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">{item.title}</p>
                      <p className="text-xs text-ink-soft/75">{item.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="relative">
            <div className="absolute -inset-6 -z-10 rounded-[3rem] bg-pine/5 blur-2xl" />
            <Card className="overflow-hidden p-0 shadow-lift">
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <span className="size-2 rounded-full bg-clay/60" />
                  <span className="size-2 rounded-full bg-brass/70" />
                  <span className="size-2 rounded-full bg-moss/60" />
                  <span className="ms-2 text-[10px] font-bold uppercase tracking-[0.14em] text-moss">
                    Today · Riyadh Golf Club
                  </span>
                </div>
                <span className="rounded-full bg-pine/8 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-pine">
                  Live
                </span>
              </div>
              <div className="grid grid-cols-3 divide-x divide-line border-b border-line rtl:divide-x-reverse">
                {[
                  { label: "Revenue", value: "SAR 12,480", hint: "+18% vs last week" },
                  { label: "Rounds", value: "96", hint: "72% occupancy" },
                  { label: "Open tee times", value: "12", hint: "Next 18:10" },
                ].map((stat) => (
                  <div key={stat.label} className="p-4">
                    <p className="text-[9px] font-bold uppercase tracking-[0.12em] text-moss">
                      {stat.label}
                    </p>
                    <p className="mt-1 font-display text-xl tracking-[-0.02em] text-ink">
                      {stat.value}
                    </p>
                    <p className="mt-0.5 text-[9px] text-ink-soft/60">{stat.hint}</p>
                  </div>
                ))}
              </div>
              <div className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-ink">Revenue · last 12 days</p>
                  <p className="text-[10px] font-bold text-pine">+24.6%</p>
                </div>
                <AreaChart data={spark} height={150} className="mt-3" />
              </div>
              <div className="border-t border-line px-5 py-4">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.12em] text-moss">
                  <span>Next groups</span>
                  <span>Players</span>
                </div>
                {[
                  ["08:10", "Al-Harbi group", "4"],
                  ["08:20", "Riyadh Golf Society", "3"],
                  ["08:30", "Al-Qahtani group", "4"],
                ].map(([time, name, players]) => (
                  <div
                    key={time}
                    className="mt-2 flex items-center gap-3 border-t border-line/70 pt-2 text-xs"
                  >
                    <span className="w-10 font-semibold text-pine">{time}</span>
                    <span className="flex-1 truncate text-ink">{name}</span>
                    <span className="rounded-full bg-mist/70 px-2 py-0.5 text-[10px] font-semibold text-pine-soft">
                      {players}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1440px] px-5 py-20 sm:px-8 lg:px-12 lg:py-28">
        <div className="relative overflow-hidden rounded-[2.5rem] pine-wash p-6 shadow-lift sm:p-10 lg:p-14">
          <div className="grid items-center gap-10 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-brass-soft/80">
                The living course
              </p>
              <h2 className="mt-3 font-display text-4xl leading-[1.02] tracking-[-0.04em] text-paper-soft sm:text-5xl">
                See the course
                <br />
                <span className="italic text-brass-soft">breathe.</span>
              </h2>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-paper/60">
                A live, low-poly map turns the tee sheet into something the whole team can read at a
                glance. Click a group, see the players, check them in — without leaving the room.
              </p>
              <div className="mt-7 flex flex-wrap gap-4 text-[10px] font-bold uppercase tracking-[0.12em] text-paper/45">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-paper" /> Confirmed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#8fd0a8]" /> On course
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-brass" /> Selected
                </span>
              </div>
            </div>
            <CourseMap
              variant="hero"
              markers={demoMarkers}
              showLegend={false}
              className="border-paper/10 bg-pine-deep/40"
            />
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-moss">Pricing</p>
          <h2 className="mx-auto mt-3 max-w-2xl font-display text-4xl leading-[1.02] tracking-[-0.04em] text-ink sm:text-5xl">
            {t("landing.pricing")}
          </h2>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-ink-soft">
            No per-booking fees. No surprise modules. A calm, all-in-one platform that grows with
            the club.
          </p>
        </div>
        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {plans.map((plan) => (
            <Card
              key={plan.name}
              className={
                plan.featured
                  ? "relative overflow-hidden border-pine/25 bg-pine p-6 text-paper-soft shadow-lift lg:-mt-3 lg:mb-3"
                  : "relative overflow-hidden p-6"
              }
            >
              {plan.featured ? (
                <>
                  <div className="pointer-events-none absolute -end-17 -top-17 size-48 rounded-full bg-brass/20 blur-3xl" />
                  <span className="absolute end-5 top-5 rounded-full bg-brass px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-pine-deep">
                    Most loved
                  </span>
                </>
              ) : null}
              <p
                className={
                  plan.featured
                    ? "text-[10px] font-bold uppercase tracking-[0.16em] text-brass-soft"
                    : "text-[10px] font-bold uppercase tracking-[0.16em] text-moss"
                }
              >
                {plan.name}
              </p>
              <div className="mt-4 flex items-baseline gap-1">
                <p
                  className={
                    plan.featured
                      ? "font-display text-4xl tracking-[-0.04em] text-paper-soft"
                      : "font-display text-4xl tracking-[-0.04em] text-ink"
                  }
                >
                  {plan.price}
                </p>
                <span
                  className={
                    plan.featured ? "text-xs text-paper/45" : "text-xs text-ink-soft/60"
                  }
                >
                  {plan.cadence}
                </span>
              </div>
              <p
                className={
                  plan.featured
                    ? "mt-3 text-xs leading-relaxed text-paper/60"
                    : "mt-3 text-xs leading-relaxed text-ink-soft"
                }
              >
                {plan.body}
              </p>
              <ul className="mt-6 space-y-2.5">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-xs">
                    <Check
                      className={
                        plan.featured
                          ? "mt-0.5 size-3.5 shrink-0 text-brass-soft"
                          : "mt-0.5 size-3.5 shrink-0 text-pine"
                      }
                    />
                    <span className={plan.featured ? "text-paper/75" : "text-ink-soft"}>
                      {feature}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                href="/login"
                className={buttonClasses({
                  variant: plan.featured ? "brass" : "secondary",
                  className: "mt-7 w-full",
                })}
              >
                {plan.featured ? "Enter the demo club" : "Talk to us"}
              </Link>
            </Card>
          ))}
        </div>
      </section>

      <section id="security" className="mx-auto max-w-[1440px] px-5 pb-20 sm:px-8 lg:px-12">
        <div className="rounded-[2rem] border border-line bg-paper-soft/60 p-6 sm:p-8">
          <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
            <div>
              <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-moss">
                <ShieldCheck className="size-3.5 text-pine" />
                Security
              </p>
              <h2 className="mt-3 font-display text-3xl leading-[1.05] tracking-[-0.03em] text-ink">
                {t("landing.security")}
              </h2>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { icon: LockKeyhole, title: "Row-level isolation", body: "Every query is scoped to one club. Fail-closed by default." },
                { icon: Fingerprint, title: "Rotating sessions", body: "Short-lived access tokens, single-use refresh tokens." },
                { icon: KeyRound, title: "Role-aware by design", body: "Seven roles from owner to limited viewer." },
                { icon: Boxes, title: "Append-only audit", body: "A hash-chained record of every meaningful change." },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-pine/7 text-pine">
                      <Icon className="size-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-ink-soft/75">{item.body}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1440px] px-5 pb-20 sm:px-8 lg:px-12">
        <div className="relative overflow-hidden rounded-[2.5rem] bg-pine px-6 py-14 text-center shadow-lift sm:px-10 lg:py-20">
          <div className="pointer-events-none absolute -left-20 top-0 size-80 rounded-full bg-brass/15 blur-3xl" />
          <div className="pointer-events-none absolute -right-16 bottom-0 size-80 rounded-full bg-moss/20 blur-3xl" />
          <Sparkles className="mx-auto size-6 text-brass" />
          <h2 className="mx-auto mt-5 max-w-2xl font-display text-4xl leading-[1.02] tracking-[-0.04em] text-paper-soft sm:text-5xl">
            Give the club a surface
            <br />
            <span className="italic text-brass-soft">it deserves.</span>
          </h2>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-paper/60">
            Open the demo club and walk the whole day — tee sheet, shop, members, and ledger.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/login" className={buttonClasses({ variant: "brass", size: "lg" })}>
              {t("landing.cta")}
              <ArrowRight className="size-4 rtl:rotate-180" />
            </Link>
            <Link
              href="/login"
              className={buttonClasses({
                variant: "secondary",
                size: "lg",
                className: "border-paper/20 bg-paper/5 text-paper-soft hover:bg-paper/10",
              })}
            >
              <Languages className="size-4" />
              العربية
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-line bg-paper-soft/40">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-6 px-5 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <Logo />
          <p className="max-w-sm text-xs leading-relaxed text-ink-soft/60">
            TeeGrid is the living operating system for modern golf clubs. Designed in Riyadh for
            clubs everywhere.
          </p>
          <div className="flex gap-5 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-soft/50">
            <a href="#platform" className="hover:text-ink">Platform</a>
            <a href="#pricing" className="hover:text-ink">Pricing</a>
            <a href="#security" className="hover:text-ink">Security</a>
            <Link href="/login" className="hover:text-ink">
              {locale === "en" ? "Sign in" : "دخول"}
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
