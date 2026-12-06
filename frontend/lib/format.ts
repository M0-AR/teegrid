export type Locale = "en" | "ar";

const localeTag = (locale: Locale) => (locale === "ar" ? "ar-SA-u-nu-latn" : "en-GB");

export function formatCurrency(
  cents: number,
  currency = "SAR",
  locale: Locale = "en",
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(localeTag(locale), {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    ...options,
  }).format(cents / 100);
}

export function formatCurrencyCompact(
  cents: number,
  currency = "SAR",
  locale: Locale = "en",
): string {
  const amount = cents / 100;

  if (Math.abs(amount) >= 1000) {
    return new Intl.NumberFormat(localeTag(locale), {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(amount);
  }

  return formatCurrency(cents, currency, locale);
}

export function formatNumber(value: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(localeTag(locale)).format(value);
}

export function formatPct(value: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(localeTag(locale), {
    style: "percent",
    maximumFractionDigits: 0,
  }).format(value / 100);
}

export function parseDate(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T12:00:00`);
  }

  return new Date(value);
}

export function formatDate(
  value: string | Date,
  locale: Locale = "en",
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
  timeZone = "Asia/Riyadh",
): string {
  const date = value instanceof Date ? value : parseDate(value);

  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone,
    ...options,
  }).format(date);
}

export function formatDateLong(
  value: string | Date,
  locale: Locale = "en",
  timeZone = "Asia/Riyadh",
): string {
  return formatDate(
    value,
    locale,
    {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    },
    timeZone,
  );
}

export function formatTime(value: string, locale: Locale = "en"): string {
  const [hoursPart, minutesPart] = value.split(":");
  const date = new Date();
  date.setHours(Number(hoursPart), Number(minutesPart), 0, 0);

  return new Intl.DateTimeFormat(localeTag(locale), {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatDateTime(
  value: string,
  locale: Locale = "en",
  timeZone = "Asia/Riyadh",
): string {
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function todayIso(timeZone = "Asia/Riyadh"): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(new Date());
}

export function addDaysIso(value: string, days: number): string {
  const date = parseDate(value);
  date.setDate(date.getDate() + days);
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function relativeDay(value: string, locale: Locale = "en", timeZone = "Asia/Riyadh"): string {
  const today = todayIso(timeZone);
  const next = addDaysIso(today, 1);
  const yesterday = addDaysIso(today, -1);

  if (value === today) return locale === "ar" ? "اليوم" : "Today";
  if (value === next) return locale === "ar" ? "غداً" : "Tomorrow";
  if (value === yesterday) return locale === "ar" ? "أمس" : "Yesterday";

  return formatDate(value, locale, { weekday: "short", day: "numeric", month: "short" }, timeZone);
}

export function truncate(value: string, length: number): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}
