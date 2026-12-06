"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe, LockKeyhole, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { CourseMap } from "@/components/three/course-map";
import { useLocale, useSession } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { session, login } = useSession();
  const { t, locale, toggleLocale } = useLocale();
  const [slug, setSlug] = useState("riyadh-golf-club");
  const [email, setEmail] = useState("owner@riyadhgolf.sa");
  const [password, setPassword] = useState("TeeGrid!2026");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (session) {
      router.replace("/app");
    }
  }, [session, router]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await login(slug.trim(), email.trim(), password);
      router.replace("/app");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t("login.invalid"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-paper lg:grid-cols-[1.02fr_1fr]">
      <section className="paper-grain relative flex flex-col px-5 py-6 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TeeGrid home">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-paper-soft/60 px-3 text-xs font-semibold text-ink-soft transition hover:bg-paper-soft hover:text-ink"
            >
              <Globe className="size-3.5" />
              {t("shell.language")}
            </button>
            <Link
              href="/"
              className="hidden text-xs font-semibold text-ink-soft transition hover:text-ink sm:block"
            >
              {t("common.back")}
            </Link>
          </div>
        </div>

        <div className="my-auto flex w-full max-w-md flex-col py-14">
          <div className="mb-7">
            <p className="mb-3 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-moss">
              <span className="size-1.5 rounded-full bg-brass" />
              {t("login.eyebrow")}
            </p>
            <h1 className="font-display text-[2.9rem] leading-[0.98] tracking-[-0.045em] text-ink sm:text-[3.4rem]">
              {locale === "en" ? (
                <>
                  Welcome back to
                  <br />
                  <span className="italic text-pine">the club.</span>
                </>
              ) : (
                t("login.title")
              )}
            </h1>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-soft">
              {t("login.subtitle")}
            </p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <Field label={t("login.club")} required>
              <Input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                autoComplete="organization"
                required
              />
            </Field>
            <Field label={t("login.email")} required>
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
              />
            </Field>
            <Field label={t("login.password")} required>
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </Field>

            {error ? (
              <p className="rounded-xl border border-clay/20 bg-clay/8 px-3 py-2.5 text-xs font-medium text-clay">
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              size="lg"
              loading={submitting}
              className="group mt-2 w-full"
            >
              {submitting ? t("login.signingIn") : t("login.signIn")}
              {!submitting ? (
                <ArrowRight className="size-4 transition group-hover:translate-x-0.5 rtl:rotate-180" />
              ) : null}
            </Button>
          </form>

          <div className="mt-6 rounded-2xl border border-line bg-paper-soft/55 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-moss">
              Demo access
            </p>
            <p className="mt-1 text-xs leading-relaxed text-ink-soft">{t("login.demoHint")}</p>
          </div>

          <p className="mt-6 flex items-center gap-1.5 text-[11px] text-ink-soft/60">
            <LockKeyhole className="size-3" />
            {t("login.secure")}
          </p>
        </div>

        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft/40">
          TeeGrid · Riyadh · 2026
        </p>
      </section>

      <section className="relative hidden overflow-hidden pine-wash lg:block">
        <div className="absolute inset-0">
          <CourseMap
            variant="hero"
            showLegend={false}
            className="h-full min-h-[100vh] rounded-none border-0"
          />
        </div>
        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-paper/15 bg-pine-deep/40 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-paper/70 backdrop-blur">
            <Sparkles className="size-3 text-brass" />
            {t("landing.live")}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-paper/35">
            24.7136° N · 46.6753° E
          </span>
        </div>

        <div className="absolute inset-x-0 bottom-0 z-20 p-8">
          <div className="rounded-[1.75rem] border border-paper/12 bg-pine-deep/35 p-6 backdrop-blur-xl">
            <p className="max-w-md font-display text-2xl leading-snug tracking-[-0.02em] text-paper-soft">
              “The first club system that feels like it was designed for the people who actually
              run the club.”
            </p>
            <div className="mt-5 flex items-center justify-between gap-4 border-t border-paper/10 pt-4">
              <div>
                <p className="text-xs font-semibold text-paper-soft">Riyadh Golf Club</p>
                <p className="text-[10px] uppercase tracking-[0.14em] text-paper/40">
                  Championship · 18 holes
                </p>
              </div>
              <div className="flex gap-5 text-end">
                <div>
                  <p className="font-display text-xl text-brass-soft">144</p>
                  <p className="text-[9px] uppercase tracking-[0.14em] text-paper/40">Slots</p>
                </div>
                <div>
                  <p className="font-display text-xl text-brass-soft">1</p>
                  <p className="text-[9px] uppercase tracking-[0.14em] text-paper/40">
                    Source of truth
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
