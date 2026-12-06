import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { withTenant } from "../../db/client.js";
import { badRequest, conflict, notFound, unprocessable } from "../../lib/errors.js";
import { enqueueOutbox } from "../../lib/outbox.js";
import { offerWaitlistForSlot } from "../../lib/waitlist.js";
import {
  beginIdempotent,
  completeIdempotent,
  idempotencyRequest,
} from "../../lib/idempotency.js";
import {
  assertKnownFilters,
  assertOrganization,
  bodyAttributes,
  bodyRelationships,
  cents,
  collection,
  dateString,
  document,
  first,
  manyRelationship,
  money,
  pageMeta,
  pagination,
  partnerAuthenticate,
  partnerBookingReference,
  partnerOf,
  queryArray,
  queryValue,
  relationship,
  relationshipId,
  relationshipIds,
  resource,
  rows,
  teeTimeFormat,
  timeString,
  textArray,
  timestampString,
  uuidArray,
} from "./common.js";
import { customerResource } from "./customers.js";

type PromoOptionRow = DiscountSource & {
  id: string;
  code: string;
};

type DealOptionRow = DiscountSource & {
  id: string;
};

type RequestRow = {
  id: string;
  slot_id: string;
  linked_slot_id: string | null;
  holes: number;
  cart_count: number;
  note: string | null;
  tour_operator_id: string | null;
  status: string;
  expires_at: Date;
  created_at: Date;
  updated_at: Date;
  course_id: string;
  play_date: string | Date;
  start_time: string;
  capacity: number;
  price_cents: number;
  course_holes: number;
  occupied: number;
};

type RoundRequestRow = {
  id: string;
  reservation_request_id: string;
  customer_id: string | null;
  guest: { first_name?: string; last_name?: string } | null;
  player_type_id: string;
  green_fee_cents: number | null;
  cart_fee_cents: number | null;
  extras: unknown[];
  kits: unknown[];
  promo_codes: string[];
  deal_ids: string[];
  first_name: string | null;
  last_name: string | null;
  player_type_code: string;
  player_type_role: string;
};

type ReservationRow = {
  id: string;
  booking_ref: string;
  status: string;
  source: string;
  medium: string;
  holes: number;
  cart_count: number;
  notes: string | null;
  total_cents: number;
  customer_id: string | null;
  booker_customer_id: string | null;
  slot_id: string;
  course_id: string;
  play_date: string | Date;
  start_time: string;
  linked_group_id: string | null;
  tour_operator_id: string | null;
  cancelled_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type ReturnSlotRow = {
  id: string;
  course_id: string;
  play_date: string | Date;
  start_time: string;
  capacity: number;
};

type PlayerRow = {
  id: string;
  booking_id: string;
  customer_id: string | null;
  first_name: string;
  last_name: string;
  player_type: string;
  player_type_id: string | null;
  green_fee_cents: number;
  cart_fee_cents: number;
  price_cents: number;
  paid: boolean;
  round_state: string;
  extras: unknown[];
  kits: unknown[];
  promo_codes: string[];
  deal_ids: string[];
  checked_in_at: Date | null;
  cancelled_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

function bookingPlayerType(code: string, role: string): string {
  const value = (code || role || "public").toLowerCase();
  return ["member", "public", "guest", "junior", "senior"].includes(value) ? value : "public";
}

function roundResource(row: PlayerRow, organizationId: string | null): Record<string, unknown> {
  return resource(
    "round",
    row.id,
    {
      state: row.round_state,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
      cancelled_at: timestampString(row.cancelled_at),
      price: money(row.price_cents),
      paid: row.paid,
      guest: row.customer_id
        ? null
        : { first_name: row.first_name, last_name: row.last_name },
      extras: productLineIds(row.extras),
      kits: productLineIds(row.kits),
      rates: {
        green_fee: row.green_fee_cents === 0 ? null : money(row.green_fee_cents),
        cart_fee: row.cart_fee_cents === 0 ? null : money(row.cart_fee_cents),
        extra_fee: money(productLinesTotal(row.extras)),
        kit_fee: money(productLinesTotal(row.kits)),
        subtotal: null,
      },
      promo_codes: row.promo_codes ?? [],
    },
    {
      organization: relationship("organization", organizationId),
      reservation: relationship("reservation", row.booking_id),
      player_type: relationship("player_type", row.player_type_id),
      customer: relationship("customer", row.customer_id),
    },
  );
}

function reservationResource(
  row: ReservationRow,
  rounds: PlayerRow[],
  organizationId: string | null,
  linkedIds: string[] = [],
): Record<string, unknown> {
  return resource(
    "reservation",
    row.id,
    {
      booking_reference: row.booking_ref,
      cart_count: Number(row.cart_count),
      holes: Number(row.holes),
      note: row.notes,
      state: row.status,
      source: row.source,
      medium: row.medium,
      cancelled_at: timestampString(row.cancelled_at),
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      teetime: relationship("teetime", row.slot_id),
      organization: relationship("organization", organizationId),
      booker: relationship("customer", row.booker_customer_id ?? row.customer_id),
      tour_operator: relationship("tour_operator", row.tour_operator_id),
      rounds: manyRelationship(
        "round",
        rounds.map((round) => round.id),
      ),
      linked_reservations: manyRelationship("reservation", linkedIds),
    },
  );
}

async function loadRequest(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  id: string,
): Promise<RequestRow | undefined> {
  return first<RequestRow>(
    tx,
    sql`
      select r.*, s.course_id, s.play_date, s.start_time, s.capacity, s.price_cents,
        c.holes as course_holes,
        (
          select count(*)::int from booking_players bp
          join bookings b on b.id = bp.booking_id
          where b.slot_id = s.id and b.status in ('confirmed', 'checked_in')
            and b.cancelled_at is null
        ) as occupied
      from reservation_requests r
      join tee_slots s on s.id = r.slot_id
      join courses c on c.id = s.course_id
      where r.tenant_id = ${tenantId} and r.id = ${id}
    `,
  );
}

async function loadRoundRequests(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  requestId: string,
): Promise<RoundRequestRow[]> {
  return rows<RoundRequestRow>(
    tx,
    sql`
      select rr.*, c.first_name, c.last_name, pt.code as player_type_code,
        pt.default_player_role as player_type_role
      from round_requests rr
      left join customers c on c.id = rr.customer_id
      join player_types pt on pt.id = rr.player_type_id
      where rr.tenant_id = ${tenantId} and rr.reservation_request_id = ${requestId}
      order by rr.created_at
    `,
  );
}

async function loadReservation(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  id: string,
): Promise<ReservationRow | undefined> {
  return first<ReservationRow>(
    tx,
    sql`
      select b.*, b.booking_ref, s.course_id, s.play_date, s.start_time
      from bookings b
      left join tee_slots s on s.id = b.slot_id
      where b.tenant_id = ${tenantId} and b.id = ${id}
    `,
  );
}

async function loadPromoOptions(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  promoIds: string[],
  playDate: string | Date | null,
  exclude?: { bookingId: string; linkedGroupId: string | null },
): Promise<PromoOptionRow[]> {
  if (promoIds.length === 0) {
    return [];
  }

  const promos = await rows<PromoOptionRow>(
    tx,
    sql`select id, code, rules, available_periods, course_ids, player_type_ids,
          start_date, end_date, usage_count
        from promo_codes where tenant_id = ${tenantId}
          and id = any(${uuidArray(promoIds)})
          and state = 'enabled' and archived_at is null
        order by id
        for update`,
  );

  if (promos.length === 0) {
    return promos;
  }

  const date = dateString(playDate);

  if (!date) {
    return promos;
  }

  const excludeBookingId = exclude?.bookingId ?? null;
  const excludeGroupId = exclude?.linkedGroupId ?? null;
  const counts = await rows<{
    promo_id: string;
    daily_count: number;
    weekly_count: number;
  }>(
    tx,
    sql`
      select u.promo_id,
        (count(distinct coalesce(b.linked_group_id, b.id))
          filter (where s.play_date = ${date}::date))::int as daily_count,
        (count(distinct coalesce(b.linked_group_id, b.id)))::int as weekly_count
      from bookings b
      join tee_slots s on s.id = b.slot_id and s.tenant_id = b.tenant_id
      join booking_players bp on bp.booking_id = b.id and bp.tenant_id = b.tenant_id
      cross join lateral unnest(bp.promo_codes) as u(promo_id)
      where b.tenant_id = ${tenantId}
        and b.status in ('confirmed', 'checked_in')
        and b.cancelled_at is null
        and u.promo_id = any(${textArray(promoIds)})
        and s.play_date >= date_trunc('week', ${date}::date)::date
        and s.play_date < (date_trunc('week', ${date}::date) + interval '7 days')::date
        and (
          coalesce(${excludeGroupId}::uuid, ${excludeBookingId}::uuid) is null
          or coalesce(b.linked_group_id, b.id) <>
            coalesce(${excludeGroupId}::uuid, ${excludeBookingId}::uuid)
        )
      group by u.promo_id
    `,
  );
  const countsByPromo = new Map(
    counts.map((count) => [count.promo_id, count]),
  );

  return promos.map((promo) => {
    const count = countsByPromo.get(promo.id);

    return {
      ...promo,
      usage_daily_count: Number(count?.daily_count ?? 0),
      usage_weekly_count: Number(count?.weekly_count ?? 0),
    };
  });
}

async function loadPlayers(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  bookingId: string,
): Promise<PlayerRow[]> {
  return rows<PlayerRow>(
    tx,
    sql`select * from booking_players where tenant_id = ${tenantId} and booking_id = ${bookingId} order by created_at`,
  );
}

async function reservationDocument(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  id: string,
  includes: Set<string> = new Set(),
) {
  const reservation = await loadReservation(tx, tenantId, id);

  if (!reservation) {
    throw notFound("Reservation not found");
  }

  const players = await loadPlayers(tx, tenantId, reservation.id);
  const linkedIds = reservation.linked_group_id
    ? (
        await rows<{ id: string }>(
          tx,
          sql`select id from bookings
              where tenant_id = ${tenantId} and linked_group_id = ${reservation.linked_group_id}
                and id <> ${reservation.id}`,
        )
      ).map((row) => row.id)
    : [];
  const included = players.map((player) => roundResource(player, tenantId));
  const teetime = await first<{
    id: string;
    course_id: string;
    play_date: string | Date;
    start_time: string;
    capacity: number;
    status: string;
    price_cents: number;
    format: string;
    hole: number;
  }>(
    tx,
    sql`select id, course_id, play_date, start_time, capacity, status, price_cents, format, hole
        from tee_slots where tenant_id = ${tenantId} and id = ${reservation.slot_id}`,
  );

  if (includes.has("rounds.customer")) {
    const customerIds = [
      ...new Set(
        players
          .map((player) => player.customer_id)
          .filter((customerId): customerId is string => Boolean(customerId)),
      ),
    ];

    if (customerIds.length > 0) {
      const customers = await rows<Parameters<typeof customerResource>[0]>(
        tx,
        sql`select * from customers where tenant_id = ${tenantId}
            and id = any(${uuidArray(customerIds)})`,
      );

      for (const customer of customers) {
        included.push(customerResource(customer, tenantId));
      }
    }
  }

  if (includes.has("rounds.player_type")) {
    const typeIds = [
      ...new Set(
        players
          .map((player) => player.player_type_id)
          .filter((typeId): typeId is string => Boolean(typeId)),
      ),
    ];

    if (typeIds.length > 0) {
      const types = await rows<{
        id: string;
        name: string;
        code: string;
        default_player_role: string;
        booking_range: number;
        active: boolean;
        created_at: Date;
        updated_at: Date;
      }>(
        tx,
        sql`select id, name, code, default_player_role, booking_range, active,
              created_at, updated_at
            from player_types where tenant_id = ${tenantId}
              and id = any(${uuidArray(typeIds)})`,
      );

      for (const type of types) {
        included.push(
          resource(
            "player_type",
            type.id,
            {
              name: type.name,
              code: type.code,
              default_player_role: type.default_player_role,
              booking_range: Number(type.booking_range),
              active: type.active,
              created_at: timestampString(type.created_at),
              updated_at: timestampString(type.updated_at),
            },
            { organization: relationship("organization", tenantId) },
          ),
        );
      }
    }
  }

  if (includes.has("linked_reservations")) {
    for (const linkedId of linkedIds) {
      const linked = await loadReservation(tx, tenantId, linkedId);

      if (!linked) {
        continue;
      }

      const linkedPlayers = await loadPlayers(tx, tenantId, linked.id);
      included.push(
        reservationResource(linked, linkedPlayers, tenantId),
      );
    }
  }

  if (teetime) {
    const booked = await first<{ total: number }>(
      tx,
      sql`
        select count(*)::int as total from booking_players bp
        join bookings b on b.id = bp.booking_id
        where b.slot_id = ${teetime.id}
          and b.status in ('confirmed', 'checked_in')
          and b.cancelled_at is null
      `,
    );

    included.push(
      resource(
        "teetime",
        teetime.id,
        {
          blocked: teetime.status !== "open",
          date: dateString(teetime.play_date),
          hole: Number(teetime.hole ?? 1),
          format: teeTimeFormat(teetime.format),
          start_time: timeString(teetime.start_time),
          free_slots: Math.max(
            0,
            Number(teetime.capacity) - (booked?.total ?? 0),
          ),
        },
        { course: relationship("course", teetime.course_id), event: { data: null } },
      ),
    );
  }

  return document(reservationResource(reservation, players, tenantId, linkedIds), included);
}

type ProductLine = {
  id: string;
  name: string;
  price_cents: number;
  price: number;
};

function productLineIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((entry) => {
      if (typeof entry === "string") {
        return entry;
      }

      if (!entry || typeof entry !== "object") {
        return "";
      }

      const line = entry as { id?: unknown; uuid?: unknown };
      return String(line.id ?? line.uuid ?? "");
    })
    .filter(Boolean);
}

function productLinesTotal(value: unknown): number {
  if (!Array.isArray(value)) {
    return 0;
  }

  return value.reduce((sum, entry) => {
    if (!entry || typeof entry !== "object") {
      return sum;
    }

    const line = entry as { price_cents?: unknown; price?: unknown };
    const centsValue = Number(line.price_cents);

    if (Number.isFinite(centsValue)) {
      return sum + centsValue;
    }

    const priceValue = Number(line.price);
    return sum + (Number.isFinite(priceValue) ? Math.round(priceValue * 100) : 0);
  }, 0);
}

async function resolveProductLines(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  courseId: string,
  playerTypeId: string,
  values: unknown,
): Promise<ProductLine[]> {
  if (!Array.isArray(values) || values.length === 0) {
    return [];
  }

  const entries = values
    .map((value) => {
      if (typeof value === "string") {
        return { id: value, priceCents: undefined };
      }

      if (!value || typeof value !== "object") {
        return { id: "", priceCents: undefined };
      }

      const entry = value as { id?: unknown; uuid?: unknown; price?: unknown; price_cents?: unknown };
      const priceValue = Number(entry.price_cents);

      return {
        id: String(entry.id ?? entry.uuid ?? ""),
        priceCents: Number.isFinite(priceValue)
          ? priceValue
          : Number.isFinite(Number(entry.price))
            ? Math.round(Number(entry.price) * 100)
            : undefined,
      };
    })
    .filter((entry) => entry.id.length > 0);

  if (entries.length === 0) {
    return [];
  }

  const ids = entries.map((entry) => entry.id);
  const products = await rows<{ id: string; name: string; price_cents: number }>(
    tx,
    sql`
      select p.id, p.name,
        coalesce((
          select po.price_cents from price_overrides po
          where po.tenant_id = p.tenant_id and po.product_id = p.id
            and (po.course_id is null or po.course_id = ${courseId})
            and (po.player_type_id is null or po.player_type_id = ${playerTypeId})
            and (po.starts_at is null or po.starts_at <= now())
            and (po.ends_at is null or po.ends_at >= now())
          order by po.created_at desc limit 1
        ), p.price_cents)::int as price_cents
      from products p
      where p.tenant_id = ${tenantId} and p.active = true and p.id = any(${uuidArray(ids)})
    `,
  );

  return products.map((product) => {
    const override = entries.find((entry) => entry.id === product.id)?.priceCents;
    const priceCents = override ?? Number(product.price_cents);

    return {
      id: product.id,
      name: product.name,
      price_cents: priceCents,
      price: money(priceCents),
    };
  });
}

async function cartProductFor(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  courseId: string,
  playerTypeId: string,
): Promise<ProductLine | undefined> {
  const product = await first<{ id: string; name: string; price_cents: number }>(
    tx,
    sql`
      select p.id, p.name,
        coalesce((
          select po.price_cents from price_overrides po
          where po.tenant_id = p.tenant_id and po.product_id = p.id
            and (po.course_id is null or po.course_id = ${courseId})
            and (po.player_type_id is null or po.player_type_id = ${playerTypeId})
            and (po.starts_at is null or po.starts_at <= now())
            and (po.ends_at is null or po.ends_at >= now())
          order by po.created_at desc limit 1
        ), p.price_cents)::int as price_cents
      from products p
      join product_courses pc on pc.product_id = p.id and pc.course_id = ${courseId}
      where p.tenant_id = ${tenantId} and p.active = true and p.category = 'cart'
      order by p.price_cents limit 1
    `,
  );

  if (!product) {
    return undefined;
  }

  return {
    id: product.id,
    name: product.name,
    price_cents: Number(product.price_cents),
    price: money(product.price_cents),
  };
}

type EligibilityRule = {
  product_type?: string;
  discount_type?: string;
  discount_value?: number;
  percentage?: number;
  value?: number;
  type?: string;
  product_holes?: number;
  usage_max?: number;
  total_usage_limit?: number;
  usage_daily_max?: number;
  daily_usage_limit?: number;
  usage_weekly_max?: number;
  weekly_usage_limit?: number;
};

type DiscountRules = {
  green: number;
  cart: number;
};

type DiscountSource = {
  rules: unknown[];
  course_ids: string[];
  player_type_ids: string[];
  start_date: string | null;
  end_date: string | null;
  available_periods: unknown[];
  usage_count?: number;
  usage_daily_count?: number;
  usage_weekly_count?: number;
};

function ruleProductType(rule: EligibilityRule): string {
  return rule.product_type ?? "green_fee";
}

function rulePercentage(rule: EligibilityRule): number | null {
  const value =
    rule.discount_value ??
    rule.percentage ??
    (rule.type === "percentage" ? rule.value : undefined);
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function applicableRules(rules: unknown[], holes: number): EligibilityRule[] {
  return (rules ?? [])
    .filter(
      (entry): entry is EligibilityRule =>
        Boolean(entry) && typeof entry === "object" && !Array.isArray(entry),
    )
    .filter(
      (rule) =>
        rule.product_holes === undefined ||
        rule.product_holes === null ||
        Number(rule.product_holes) === holes,
    );
}

function discountForRules(rules: unknown[], holes: number): DiscountRules {
  const result: DiscountRules = { green: 0, cart: 0 };

  for (const rule of applicableRules(rules, holes)) {
    const percentage = rulePercentage(rule);

    if (percentage === null) {
      continue;
    }

    if (ruleProductType(rule) === "cart") {
      result.cart = Math.max(result.cart, percentage);
    } else {
      result.green = Math.max(result.green, percentage);
    }
  }

  result.green = Math.min(100, result.green);
  result.cart = Math.min(100, result.cart);
  return result;
}

const weekdayNames = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

function playWeekday(playDate: string | Date): string {
  const value =
    playDate instanceof Date
      ? playDate
      : new Date(`${String(playDate).slice(0, 10)}T00:00:00Z`);

  return Number.isNaN(value.getTime()) ? "" : weekdayNames[value.getUTCDay()] ?? "";
}

function normalizeTime(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  const match = /^(\d{1,2}):(\d{2})/.exec(String(value));
  return match ? `${match[1].padStart(2, "0")}:${match[2]}` : null;
}

function periodApplies(
  periods: unknown[],
  playDate: string | Date,
  startTime: unknown,
): boolean {
  if (!Array.isArray(periods) || periods.length === 0) {
    return true;
  }

  const weekday = playWeekday(playDate);
  const time = normalizeTime(startTime);

  return periods.some((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return false;
    }

    const period = entry as Record<string, unknown>;
    const dayValue =
      period.days_of_week ??
      period.weekday ??
      period.day ??
      period.weekdays ??
      period.days;
    const days =
      dayValue === undefined || dayValue === null
        ? null
        : (Array.isArray(dayValue) ? dayValue : [dayValue]).map((value) =>
            String(value).toLowerCase(),
          );

    if (days && days.length > 0 && !days.includes(weekday)) {
      return false;
    }

    const start = normalizeTime(period.from ?? period.start_time ?? period.start);
    const end = normalizeTime(period.to ?? period.end_time ?? period.end);

    if (start && time && time < start) {
      return false;
    }

    if (end && time && time > end) {
      return false;
    }

    return true;
  });
}

function assertDiscountEligibility(
  source: DiscountSource,
  request: RequestRow,
  playerTypeId: string,
  label: string,
): void {
  const playDate = dateString(request.play_date);
  const holes = Number(request.holes);

  if (source.start_date && playDate && playDate < source.start_date) {
    throw badRequest(`${label} is not valid for this date`);
  }

  if (source.end_date && playDate && playDate > source.end_date) {
    throw badRequest(`${label} is not valid for this date`);
  }

  if (source.course_ids.length > 0 && !source.course_ids.includes(request.course_id)) {
    throw badRequest(`${label} is not valid for this course`);
  }

  if (
    source.player_type_ids.length > 0 &&
    !source.player_type_ids.includes(playerTypeId)
  ) {
    throw badRequest(`${label} is not valid for this player type`);
  }

  if (!periodApplies(source.available_periods, request.play_date, request.start_time)) {
    throw badRequest(`${label} is not valid for this time`);
  }

  const rules = applicableRules(source.rules, holes);

  if (rules.length === 0) {
    throw badRequest(`${label} is not valid for this round`);
  }

  const limits = rules
    .map((rule) => Number(rule.usage_max ?? rule.total_usage_limit))
    .filter((limit) => Number.isInteger(limit) && limit > 0);

  if (
    limits.length > 0 &&
    source.usage_count !== undefined &&
    Number(source.usage_count) >= Math.min(...limits)
  ) {
    throw badRequest(`${label} has reached its usage limit`);
  }

  const dailyLimits = rules
    .map((rule) => Number(rule.usage_daily_max ?? rule.daily_usage_limit))
    .filter((limit) => Number.isInteger(limit) && limit > 0);

  if (
    dailyLimits.length > 0 &&
    source.usage_daily_count !== undefined &&
    Number(source.usage_daily_count) >= Math.min(...dailyLimits)
  ) {
    throw badRequest(`${label} has reached its daily usage limit`);
  }

  const weeklyLimits = rules
    .map((rule) => Number(rule.usage_weekly_max ?? rule.weekly_usage_limit))
    .filter((limit) => Number.isInteger(limit) && limit > 0);

  if (
    weeklyLimits.length > 0 &&
    source.usage_weekly_count !== undefined &&
    Number(source.usage_weekly_count) >= Math.min(...weeklyLimits)
  ) {
    throw badRequest(`${label} has reached its weekly usage limit`);
  }
}

async function defaultGreenFeeFor(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  slotId: string,
  courseId: string,
  playerTypeId: string,
): Promise<number> {
  const row = await first<{ price_cents: number }>(
    tx,
    sql`
      select coalesce((
        select po.price_cents from price_overrides po
        where po.tenant_id = ${tenantId} and po.course_id = ${courseId}
          and po.player_type_id = ${playerTypeId}
          and (po.starts_at is null or po.starts_at <= now())
          and (po.ends_at is null or po.ends_at >= now())
        order by po.created_at desc limit 1
      ), s.price_cents)::int as price_cents
      from tee_slots s
      where s.tenant_id = ${tenantId} and s.id = ${slotId}
    `,
  );

  return Number(row?.price_cents ?? 0);
}

async function findReturnSlot(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  request: RequestRow,
  players: number,
): Promise<ReturnSlotRow | undefined> {
  if (request.linked_slot_id) {
    return first<ReturnSlotRow>(
      tx,
      sql`select id, course_id, play_date, start_time, capacity from tee_slots
          where tenant_id = ${tenantId} and id = ${request.linked_slot_id}
            and status = 'open' for update`,
    );
  }

  if (Number(request.course_holes) > 9 || Number(request.holes) < 18) {
    return undefined;
  }

  const pairing = await first<{ return_course_id: string }>(
    tx,
    sql`select return_course_id from course_pairings
        where tenant_id = ${tenantId} and course_id = ${request.course_id}
          and active = true`,
  );
  const returnCourseId = pairing?.return_course_id ?? request.course_id;

  return first<ReturnSlotRow>(
    tx,
    sql`
      select s.id, s.course_id, s.play_date, s.start_time, s.capacity
      from tee_slots s
      where s.tenant_id = ${tenantId} and s.course_id = ${returnCourseId}
        and s.play_date = ${request.play_date}::date
        and s.start_time >= ${request.start_time}::time + interval '2 hours'
        and s.status = 'open'
        and s.capacity - (
          select count(*) from booking_players bp
          join bookings b on b.id = bp.booking_id
          where b.slot_id = s.id and b.status in ('confirmed', 'checked_in')
            and b.cancelled_at is null
        ) >= ${players}
      order by s.start_time
      limit 1
      for update of s
    `,
  );
}

export async function partnerReservationRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    "/partner_api/v2/organizations/:id/reservation_requests",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const teetimeId = relationshipId(request.body, "teetime");
      const linkedTeetimeId = relationshipId(request.body, "linked_teetime");

      if (!teetimeId) {
        throw badRequest("teetime relationship is required");
      }

      const idempotency = idempotencyRequest(
        request.headers,
        request.method,
        request.routeOptions.url ?? request.url,
        request.body,
      );

      return withTenant(partner.tenantId, async (tx) => {
        const outcome = await beginIdempotent(tx, partner.tenantId, idempotency);

        if (outcome.kind === "replay") {
          return reply
            .header("idempotent-replay", "true")
            .code(outcome.status)
            .send(outcome.body);
        }

        const slot = await first<{ id: string; capacity: number; price_cents: number; course_id: string }>(
          tx,
          sql`select id, capacity, price_cents, course_id from tee_slots where tenant_id = ${partner.tenantId} and id = ${teetimeId}`,
        );

        if (!slot) {
          throw notFound("Tee time not found");
        }

        if (linkedTeetimeId) {
          const linked = await first<{ id: string }>(
            tx,
            sql`select id from tee_slots where tenant_id = ${partner.tenantId} and id = ${linkedTeetimeId}`,
          );
          if (!linked) {
            throw notFound("Linked tee time not found");
          }
        }

        const row = await first<RequestRow>(
          tx,
          sql`
            insert into reservation_requests (tenant_id, slot_id, linked_slot_id, holes, cart_count, note, tour_operator_id)
            values (
              ${partner.tenantId}, ${teetimeId}, ${linkedTeetimeId ?? null},
              ${Number(attributes.holes ?? 18)}, ${Number(attributes.cart_count ?? 0)},
              ${attributes.note ?? null}, ${relationshipId(request.body, "tour_operator")}
            ) returning *, ${slot.course_id}::uuid as course_id,
              current_date as play_date, '00:00'::time as start_time, ${slot.capacity} as capacity,
              ${slot.price_cents} as price_cents, 0 as occupied
          `,
        );

        if (!row) {
          throw badRequest("Could not create reservation request");
        }

        const result = document(
          resource(
            "reservation_request",
            row.id,
            {
              holes: Number(row.holes),
              note: row.note,
              cart_count: Number(row.cart_count),
              state: row.status,
              created_at: timestampString(row.created_at),
              updated_at: timestampString(row.updated_at),
            },
            {
              round_requests: { data: [] },
              organization: relationship("organization", partner.tenantId),
              teetime: relationship("teetime", row.slot_id),
              linked_teetime: relationship("teetime", row.linked_slot_id),
              tour_operator: relationship("tour_operator", row.tour_operator_id),
            },
          ),
        );
        await completeIdempotent(tx, partner.tenantId, idempotency, 201, result);

        return reply.code(201).send(result);
      });
    },
  );

  app.get(
    "/partner_api/v2/reservation_requests/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const row = await loadRequest(tx, partner.tenantId, params.id);

        if (!row) {
          throw notFound("Reservation request not found");
        }

        const rounds = await loadRoundRequests(tx, partner.tenantId, row.id);

        return document(
          resource(
            "reservation_request",
            row.id,
            {
              holes: Number(row.holes),
              note: row.note,
              cart_count: Number(row.cart_count),
              state: row.status,
              created_at: timestampString(row.created_at),
              updated_at: timestampString(row.updated_at),
            },
            {
              round_requests: manyRelationship(
                "round_request",
                rounds.map((round) => round.id),
              ),
              organization: relationship("organization", partner.tenantId),
              teetime: relationship("teetime", row.slot_id),
              linked_teetime: relationship("teetime", row.linked_slot_id),
              tour_operator: relationship("tour_operator", row.tour_operator_id),
            },
          ),
        );
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/round_requests",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const requestId = relationshipId(request.body, "reservation_request");
      const customerId = relationshipId(request.body, "customer");
      const playerTypeId = relationshipId(request.body, "player_type");

      if (Object.keys(attributes).length === 0) {
        throw badRequest("param is missing or the value is empty: attributes");
      }

      if (!requestId) {
        throw badRequest("reservation_request relationship is required");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const reservationRequest = await loadRequest(tx, partner.tenantId, requestId);

        if (!reservationRequest) {
          throw notFound("Reservation request not found");
        }

        if (reservationRequest.status !== "open") {
          throw notFound("The requested entity was not found.");
        }

        const playerType = playerTypeId
          ? await first<{ id: string; code: string; default_player_role: string }>(
              tx,
              sql`select id, code, default_player_role from player_types
                  where tenant_id = ${partner.tenantId} and id = ${playerTypeId}`,
            )
          : (await first<{ id: string; code: string; default_player_role: string }>(
              tx,
              sql`select id, code, default_player_role from player_types
                  where tenant_id = ${partner.tenantId}
                    and id = (select default_player_type_id from tenants where id = ${partner.tenantId})`,
            )) ??
            (await first<{ id: string; code: string; default_player_role: string }>(
              tx,
              sql`select id, code, default_player_role from player_types
                  where tenant_id = ${partner.tenantId} and active = true order by name limit 1`,
            ));

        if (!playerType) {
          throw badRequest(
            playerTypeId
              ? "Player type is invalid for this organization."
              : "player_type relationship is required",
          );
        }

        const customer = customerId
          ? await first<{ id: string; first_name: string; last_name: string }>(
              tx,
              sql`select id, first_name, last_name from customers where tenant_id = ${partner.tenantId} and id = ${customerId}`,
            )
          : undefined;

        if (customerId && !customer) {
          throw notFound("Customer not found");
        }

        const override = await first<{ price_cents: number }>(
          tx,
          sql`select price_cents from price_overrides
              where tenant_id = ${partner.tenantId} and course_id = ${reservationRequest.course_id}
                and player_type_id = ${playerType.id}
                and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())
              order by created_at desc limit 1`,
        );

        const promoIds = Array.isArray(attributes.promo_codes)
          ? [...new Set(attributes.promo_codes.map(String))]
          : [];
        const dealIds = Array.isArray(attributes.deals)
          ? [...new Set(attributes.deals.map(String))]
          : [];

        if (promoIds.length > 0 && dealIds.length > 0) {
          throw unprocessable("Promo Codes and Deals cannot be applied to the same round");
        }

        if (promoIds.some((id) => !z.string().uuid().safeParse(id).success)) {
          throw unprocessable("Promo code is invalid or unavailable");
        }

        if (dealIds.some((id) => !z.string().uuid().safeParse(id).success)) {
          throw unprocessable("Deal is invalid or unavailable");
        }

        const promos = await loadPromoOptions(
          tx,
          partner.tenantId,
          promoIds,
          reservationRequest.play_date,
        );
        const dealRows =
          dealIds.length === 0
            ? []
            : await rows<DealOptionRow>(
                tx,
                sql`select id, rules, available_periods, course_ids, player_type_ids,
                      start_date, end_date
                    from deals where tenant_id = ${partner.tenantId}
                      and id = any(${uuidArray(dealIds)}) and state = 'enabled'`,
              );

        if (promos.length !== promoIds.length) {
          throw unprocessable("Promo code is invalid or unavailable");
        }

        if (dealRows.length !== dealIds.length) {
          throw unprocessable("Deal is invalid or unavailable");
        }

        for (const promo of promos) {
          assertDiscountEligibility(promo, reservationRequest, playerType.id, "Promo code");
        }

        for (const deal of dealRows) {
          assertDiscountEligibility(deal, reservationRequest, playerType.id, "Deal");
        }

        const base = override?.price_cents ?? reservationRequest.price_cents;
        const combinedRules = [
          ...promos.flatMap((promo) => promo.rules ?? []),
          ...dealRows.flatMap((deal) => deal.rules ?? []),
        ];
        const discount = discountForRules(combinedRules, Number(reservationRequest.holes));

        if (dealRows.length > 0 && discount.green > 0 && attributes.green_fee !== undefined) {
          throw unprocessable("Cannot override a fee covered by an applied deal");
        }

        if (dealRows.length > 0 && discount.cart > 0 && attributes.cart_fee !== undefined) {
          throw unprocessable("Cannot override a fee covered by an applied deal");
        }

        const defaultGreenFee = Math.round(base * (1 - discount.green / 100));
        const suppliedGreenFee =
          attributes.green_fee !== undefined ? cents(attributes.green_fee) : null;
        const suppliedCartFee =
          attributes.cart_fee !== undefined ? cents(attributes.cart_fee) : null;
        const greenFee =
          suppliedGreenFee === null
            ? defaultGreenFee
            : promos.length > 0
              ? Math.round(suppliedGreenFee * (1 - discount.green / 100))
              : suppliedGreenFee;
        const cartFee =
          suppliedCartFee === null
            ? 0
            : promos.length > 0
              ? Math.round(suppliedCartFee * (1 - discount.cart / 100))
              : suppliedCartFee;
        const extras = await resolveProductLines(
          tx,
          partner.tenantId,
          reservationRequest.course_id,
          playerType.id,
          attributes.extras,
        );
        const kits = await resolveProductLines(
          tx,
          partner.tenantId,
          reservationRequest.course_id,
          playerType.id,
          attributes.kits,
        );

        const row = await first<RoundRequestRow>(
          tx,
          sql`
            insert into round_requests (
              tenant_id, reservation_request_id, customer_id, guest, player_type_id,
              green_fee_cents, cart_fee_cents, extras, kits, promo_codes, deal_ids
            ) values (
              ${partner.tenantId}, ${requestId}, ${customerId},
              ${attributes.guest ? JSON.stringify(attributes.guest) : null}::jsonb,
              ${playerType.id}, ${greenFee}, ${cartFee},
              ${JSON.stringify(extras)}::jsonb, ${JSON.stringify(kits)}::jsonb,
              ${textArray(promoIds)}, ${uuidArray(dealIds)}
            )
            returning *, ${customer?.first_name ?? null}::text as first_name,
              ${customer?.last_name ?? null}::text as last_name,
              ${playerType.code}::text as player_type_code,
              ${playerType.default_player_role}::text as player_type_role
          `,
        );

        if (!row) {
          throw badRequest("Could not create round request");
        }

        return reply.code(201).send(
          document(
            resource(
              "round_request",
              row.id,
              {
                guest: row.guest,
                first_name: row.first_name,
                last_name: row.last_name,
                cart_fee: row.cart_fee_cents === null ? null : money(row.cart_fee_cents),
                green_fee: row.green_fee_cents === null ? null : money(row.green_fee_cents),
                extras: productLineIds(row.extras),
                kits: productLineIds(row.kits),
                promo_codes: row.promo_codes ?? [],
                deals: row.deal_ids ?? [],
              },
              {
                reservation_request: relationship("reservation_request", requestId),
                player_type: relationship("player_type", playerType.id),
                customer: relationship("customer", customerId),
              },
            ),
          ),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/round_requests/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const row = await first<RoundRequestRow>(
          tx,
          sql`
            select rr.*, c.first_name, c.last_name, pt.code as player_type_code,
              pt.default_player_role as player_type_role
            from round_requests rr
            left join customers c on c.id = rr.customer_id
            join player_types pt on pt.id = rr.player_type_id
            where rr.tenant_id = ${partner.tenantId} and rr.id = ${params.id}
          `,
        );

        if (!row) {
          throw notFound("Round request not found");
        }

        return document(
          resource(
            "round_request",
            row.id,
            {
              guest: row.guest,
              first_name: row.first_name,
              last_name: row.last_name,
              cart_fee: row.cart_fee_cents === null ? null : money(row.cart_fee_cents),
              green_fee: row.green_fee_cents === null ? null : money(row.green_fee_cents),
              extras: productLineIds(row.extras),
              kits: productLineIds(row.kits),
              promo_codes: row.promo_codes ?? [],
              deals: row.deal_ids ?? [],
            },
            {
              reservation_request: relationship("reservation_request", row.reservation_request_id),
              player_type: relationship("player_type", row.player_type_id),
              customer: relationship("customer", row.customer_id),
            },
          ),
        );
      });
    },
  );

  app.delete(
    "/partner_api/v2/round_requests/:id",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const deleted = await first<{ id: string }>(
          tx,
          sql`delete from round_requests where tenant_id = ${partner.tenantId} and id = ${params.id} returning id`,
        );

        if (!deleted) {
          throw notFound("Round request not found");
        }

        return reply.code(204).send();
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/reservations",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const requestId = relationshipId(request.body, "reservation_request");

      if (!requestId) {
        throw badRequest("reservation_request relationship is required");
      }

      const idempotency = idempotencyRequest(
        request.headers,
        request.method,
        request.routeOptions.url ?? request.url,
        request.body,
      );

      return withTenant(partner.tenantId, async (tx) => {
        const outcome = await beginIdempotent(tx, partner.tenantId, idempotency);

        if (outcome.kind === "replay") {
          return reply
            .header("idempotent-replay", "true")
            .code(outcome.status)
            .send(outcome.body);
        }

        const reservationRequest = await first<RequestRow>(
          tx,
          sql`
            select r.*, s.course_id, s.play_date, s.start_time, s.capacity, s.price_cents,
              c.holes as course_holes
            from reservation_requests r
            join tee_slots s on s.id = r.slot_id
            join courses c on c.id = s.course_id
            where r.tenant_id = ${partner.tenantId} and r.id = ${requestId}
            for update of r, s
          `,
        );

        if (!reservationRequest) {
          throw notFound("Reservation request not found");
        }

        if (reservationRequest.status !== "open") {
          throw notFound("The requested entity was not found.");
        }

        if (new Date(reservationRequest.expires_at).getTime() <= Date.now()) {
          throw conflict("Reservation request has expired", "REQUEST_EXPIRED");
        }

        const rounds = await loadRoundRequests(tx, partner.tenantId, requestId);

        if (rounds.length === 0 || rounds.length > 4) {
          throw badRequest("Invalid round request count");
        }

        const promoIdsForRounds = [
          ...new Set(rounds.flatMap((round) => round.promo_codes ?? [])),
        ];
        const dealIdsForRounds = [
          ...new Set(rounds.flatMap((round) => round.deal_ids ?? [])),
        ];

        for (const round of rounds) {
          if ((round.promo_codes?.length ?? 0) > 0 && (round.deal_ids?.length ?? 0) > 0) {
            throw unprocessable("Promo Codes and Deals cannot be applied to the same round");
          }
        }

        const confirmPromos = await loadPromoOptions(
          tx,
          partner.tenantId,
          promoIdsForRounds,
          reservationRequest.play_date,
        );
        const confirmDeals =
          dealIdsForRounds.length === 0
            ? []
            : await rows<DealOptionRow>(
                tx,
                sql`select id, rules, available_periods, course_ids, player_type_ids,
                      start_date, end_date
                    from deals where tenant_id = ${partner.tenantId}
                      and id = any(${uuidArray(dealIdsForRounds)}) and state = 'enabled'`,
              );

        if (confirmPromos.length !== promoIdsForRounds.length) {
          throw unprocessable("Promo code is invalid or unavailable");
        }

        if (confirmDeals.length !== dealIdsForRounds.length) {
          throw unprocessable("Deal is invalid or unavailable");
        }

        for (const round of rounds) {
          for (const promoId of round.promo_codes ?? []) {
            const promo = confirmPromos.find((option) => option.id === promoId);

            if (promo) {
              assertDiscountEligibility(promo, reservationRequest, round.player_type_id, "Promo code");
            }
          }

          for (const dealId of round.deal_ids ?? []) {
            const deal = confirmDeals.find((option) => option.id === dealId);

            if (deal) {
              assertDiscountEligibility(deal, reservationRequest, round.player_type_id, "Deal");
            }
          }
        }

        const occupied = await first<{ total: number }>(
          tx,
          sql`
            select count(*)::int as total from booking_players bp
            join bookings b on b.id = bp.booking_id
            where b.slot_id = ${reservationRequest.slot_id} and b.status in ('confirmed', 'checked_in')
              and b.cancelled_at is null
          `,
        );

        if ((occupied?.total ?? 0) + rounds.length > reservationRequest.capacity) {
          throw conflict("This tee time does not have enough open spots", "SLOT_FULL");
        }

        const returnSlot = await findReturnSlot(
          tx,
          partner.tenantId,
          reservationRequest,
          rounds.length,
        );

        if (
          Number(reservationRequest.course_holes) <= 9 &&
          Number(reservationRequest.holes) >= 18 &&
          !returnSlot
        ) {
          throw conflict(
            "No linked tee time is available for the back nine",
            "LINKED_SLOT_UNAVAILABLE",
          );
        }

        if (returnSlot) {
          const returnOccupied = await first<{ total: number }>(
            tx,
            sql`
              select count(*)::int as total from booking_players bp
              join bookings b on b.id = bp.booking_id
              where b.slot_id = ${returnSlot.id}
                and b.status in ('confirmed', 'checked_in')
                and b.cancelled_at is null
            `,
          );

          if (
            (returnOccupied?.total ?? 0) + rounds.length >
            Number(returnSlot.capacity)
          ) {
            throw conflict("This tee time does not have enough open spots", "SLOT_FULL");
          }
        }

        const linkedGroupId = returnSlot ? randomUUID() : null;
        const bookerCustomerId = rounds.find((round) => round.customer_id)?.customer_id ?? null;
        const requestedCartCount = Math.max(0, Number(reservationRequest.cart_count ?? 0));
        const cartProduct =
          requestedCartCount > 0 && rounds[0]
            ? await cartProductFor(
                tx,
                partner.tenantId,
                reservationRequest.course_id,
                rounds[0].player_type_id,
              )
            : undefined;
        const cartCount = cartProduct
          ? Math.min(requestedCartCount, rounds.length)
          : 0;
        const pricedRounds = rounds.map((round, index) => {
          const greenFee = round.green_fee_cents ?? reservationRequest.price_cents;
          const cartFee =
            round.cart_fee_cents && round.cart_fee_cents > 0
              ? round.cart_fee_cents
              : cartProduct && index < cartCount
                ? cartProduct.price_cents
                : 0;
          const extraFee = productLinesTotal(round.extras);
          const kitFee = productLinesTotal(round.kits);

          return {
            round,
            greenFee,
            cartFee,
            price: greenFee + cartFee + extraFee + kitFee,
          };
        });
        const totalCents = pricedRounds.reduce((sum, round) => sum + round.price, 0);
        const booking = await first<ReservationRow>(
          tx,
          sql`
            insert into bookings (
              tenant_id, slot_id, customer_id, booker_customer_id, booking_ref, status, source, notes,
              total_cents, holes, cart_count, medium, reservation_request_id, linked_group_id,
              tour_operator_id
            ) values (
              ${partner.tenantId}, ${reservationRequest.slot_id}, ${bookerCustomerId}, ${bookerCustomerId},
              ${partnerBookingReference()}, 'confirmed', 'partner',
              ${reservationRequest.note}, ${totalCents},
              ${reservationRequest.holes}, ${cartCount}, 'partner_api',
              ${reservationRequest.id}, ${linkedGroupId}, ${reservationRequest.tour_operator_id}
            )
            returning *, ${reservationRequest.course_id}::uuid as course_id,
              ${reservationRequest.play_date} as play_date, ${reservationRequest.start_time} as start_time
          `,
        );

        if (!booking) {
          throw badRequest("Could not create reservation");
        }

        await enqueueOutbox(tx, {
          tenantId: partner.tenantId,
          eventType: "booking.confirmed",
          aggregateType: "booking",
          aggregateId: booking.id,
          payload: {
            booking_ref: booking.booking_ref,
            slot_id: reservationRequest.slot_id,
            player_count: rounds.length,
            linked_group_id: linkedGroupId,
          },
        });

        for (const priced of pricedRounds) {
          const round = priced.round;
          const firstName = round.first_name ?? round.guest?.first_name ?? "Guest";
          const lastName = round.last_name ?? round.guest?.last_name ?? "Player";

          await tx.execute(
            sql`
              insert into booking_players (
                tenant_id, booking_id, customer_id, first_name, last_name, player_type,
                green_fee_cents, cart_fee_cents, player_type_id, price_cents, round_state,
                extras, kits, promo_codes, deal_ids
              ) values (
                ${partner.tenantId}, ${booking.id}, ${round.customer_id}, ${firstName}, ${lastName},
                ${bookingPlayerType(round.player_type_code, round.player_type_role)},
                ${priced.greenFee}, ${priced.cartFee}, ${round.player_type_id}, ${priced.price},
                'reserved', ${JSON.stringify(round.extras ?? [])}::jsonb,
                ${JSON.stringify(round.kits ?? [])}::jsonb, ${textArray(round.promo_codes ?? [])},
                ${uuidArray(round.deal_ids ?? [])}
              )
            `,
          );
        }

        if (returnSlot && linkedGroupId) {
          const linked = await first<ReservationRow>(
            tx,
            sql`
              insert into bookings (
                tenant_id, slot_id, customer_id, booker_customer_id, booking_ref, status, source, notes,
                total_cents, holes, cart_count, medium, reservation_request_id, linked_group_id,
                is_linked_return, tour_operator_id
              ) values (
                ${partner.tenantId}, ${returnSlot.id}, ${bookerCustomerId}, ${bookerCustomerId},
                ${partnerBookingReference()}, 'confirmed', 'partner',
                ${reservationRequest.note}, 0,
                9, 0, 'partner_api',
                ${reservationRequest.id}, ${linkedGroupId}, true, ${reservationRequest.tour_operator_id}
              )
              returning *, ${returnSlot.course_id}::uuid as course_id,
                ${returnSlot.play_date} as play_date, ${returnSlot.start_time} as start_time
            `,
          );

          if (linked) {
            for (const priced of pricedRounds) {
              const round = priced.round;

              await tx.execute(
                sql`
                  insert into booking_players (
                    tenant_id, booking_id, customer_id, first_name, last_name, player_type,
                    green_fee_cents, cart_fee_cents, player_type_id, price_cents, round_state,
                    extras, kits, promo_codes, deal_ids
                  ) values (
                    ${partner.tenantId}, ${linked.id}, ${round.customer_id},
                    ${round.first_name ?? round.guest?.first_name ?? "Guest"},
                    ${round.last_name ?? round.guest?.last_name ?? "Player"},
                    ${bookingPlayerType(round.player_type_code, round.player_type_role)},
                    ${priced.greenFee}, ${priced.cartFee}, ${round.player_type_id}, ${priced.price},
                    'reserved', ${JSON.stringify(round.extras ?? [])}::jsonb,
                    ${JSON.stringify(round.kits ?? [])}::jsonb, ${textArray(round.promo_codes ?? [])},
                    ${uuidArray(round.deal_ids ?? [])}
                  )
                `,
              );
            }
          }
        }

        if (promoIdsForRounds.length > 0) {
          await tx.execute(
            sql`update promo_codes set usage_count = usage_count + 1, updated_at = now()
                where tenant_id = ${partner.tenantId}
                  and id = any(${uuidArray(promoIdsForRounds)})`,
          );
        }

        await tx.execute(
          sql`update reservation_requests set status = 'converted', updated_at = now() where tenant_id = ${partner.tenantId} and id = ${requestId}`,
        );

        const result = await reservationDocument(tx, partner.tenantId, booking.id);
        await completeIdempotent(tx, partner.tenantId, idempotency, 201, result);

        return reply.code(201).send(result);
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/reservations",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, [
        "booking_reference",
        "course",
        "customer",
        "date",
        "from_date",
        "updated_since",
      ]);
      const date = queryValue(request, "filter[date]");
      const updatedSince = queryValue(request, "filter[updated_since]");
      const bookingReference = queryValue(request, "filter[booking_reference]");
      const courseId = queryValue(request, "filter[course]");
      const fromDate = queryValue(request, "filter[from_date]");
      const customerIds = queryArray(request, "filter[customer]");
      const includes = new Set(
        (queryValue(request, "include") ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      );
      const { page, pageSize, offset } = pagination(request);
      const isIsoDate = (value: string) => {
        const parsed = new Date(`${value}T00:00:00Z`);
        return (
          /^\d{4}-\d{2}-\d{2}$/.test(value) &&
          !Number.isNaN(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === value
        );
      };

      for (const value of [date, fromDate]) {
        if (value && !isIsoDate(value)) {
          throw badRequest("Invalid date. Expected format: yyyy-mm-dd");
        }
      }

      if (updatedSince && Number.isNaN(new Date(updatedSince).getTime())) {
        throw badRequest("updated_since must be a valid datetime");
      }

      if (courseId && !z.string().uuid().safeParse(courseId).success) {
        throw badRequest("filter[course] must be a valid UUID");
      }

      if (customerIds.some((id) => !z.string().uuid().safeParse(id).success)) {
        throw badRequest("filter[customer] must contain valid UUIDs");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const filters = [
          sql`b.tenant_id = ${params.id}`,
          sql`b.is_linked_return = false`,
        ];

        if (date) {
          filters.push(sql`s.play_date = ${date}`);
        }

        if (updatedSince) {
          filters.push(sql`b.updated_at >= ${updatedSince}::timestamptz`);
        }

        if (bookingReference) {
          filters.push(sql`b.booking_ref = ${bookingReference}`);
        }

        if (fromDate) {
          filters.push(sql`s.play_date >= ${fromDate}`);
        }

        if (courseId) {
          filters.push(sql`s.course_id = ${courseId}::uuid`);
        }

        if (customerIds.length > 0) {
          filters.push(sql`exists (
            select 1 from booking_players bp
            where bp.booking_id = b.id and bp.customer_id = any(${uuidArray(customerIds)})
          )`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from bookings b left join tee_slots s on s.id = b.slot_id where ${where}`,
        );
        const reservations = await rows<ReservationRow>(
          tx,
          sql`
            select b.*, s.course_id, s.play_date, s.start_time
            from bookings b left join tee_slots s on s.id = b.slot_id
            where ${where}
            order by b.created_at asc
            limit ${pageSize} offset ${offset}
          `,
        );

        const data = [];
        const seenIncluded = new Set<string>();
        const included: Record<string, unknown>[] = [];

        for (const reservation of reservations) {
          const document = await reservationDocument(
            tx,
            partner.tenantId,
            reservation.id,
            includes,
          );
          data.push(document.data as Record<string, unknown>);

          for (const entry of (document.included as Record<string, unknown>[]) ?? []) {
            const key = `${entry.type}:${entry.id}`;

            if (!seenIncluded.has(key)) {
              seenIncluded.add(key);
              included.push(entry);
            }
          }
        }

        return collection(
          data,
          pageMeta(page, pageSize, total?.total ?? 0),
          included.length > 0 ? included : undefined,
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/reservations/:reservationId",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z
        .object({ id: z.string().uuid(), reservationId: z.string().uuid() })
        .parse(request.params);
      assertOrganization(request, params.id);
      const includes = new Set(
        (queryValue(request, "include") ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      );

      return withTenant(partner.tenantId, async (tx) =>
        reservationDocument(tx, partner.tenantId, params.reservationId, includes),
      );
    },
  );

  app.put(
    "/partner_api/v2/organizations/:id/reservations/:reservationId",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z
        .object({ id: z.string().uuid(), reservationId: z.string().uuid() })
        .parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const relationships = bodyRelationships(request.body);
      const tourOperatorProvided = "tour_operator" in relationships;
      const tourOperatorId = relationshipId(request.body, "tour_operator");

      return withTenant(partner.tenantId, async (tx) => {
        const existing = await loadReservation(tx, partner.tenantId, params.reservationId);

        if (!existing) {
          throw notFound("Reservation not found");
        }

        const teetimeId = relationshipId(request.body, "teetime");
        let slotId = existing.slot_id;

        if (teetimeId && teetimeId !== existing.slot_id) {
          const target = await first<{ id: string; capacity: number }>(
            tx,
            sql`select id, capacity from tee_slots
                where tenant_id = ${partner.tenantId} and id = ${teetimeId}
                for update`,
          );

          if (target) {
            const occupied = await first<{ total: number }>(
              tx,
              sql`select count(*)::int as total from booking_players bp
                  join bookings b on b.id = bp.booking_id
                  where b.slot_id = ${teetimeId} and b.status in ('confirmed', 'checked_in') and b.cancelled_at is null`,
            );
            const currentRounds = await first<{ total: number }>(
              tx,
              sql`select count(*)::int as total from booking_players
                  where tenant_id = ${partner.tenantId} and booking_id = ${params.reservationId}`,
            );

            if ((occupied?.total ?? 0) + (currentRounds?.total ?? 0) > target.capacity) {
              throw conflict("This tee time does not have enough open spots", "SLOT_FULL");
            }

            slotId = target.id;
          }
        }

        await tx.execute(
          sql`
            update bookings set
              slot_id = ${slotId},
              notes = ${attributes.note !== undefined ? attributes.note : existing.notes},
              holes = ${attributes.holes !== undefined ? Number(attributes.holes) : existing.holes},
              tour_operator_id = ${tourOperatorProvided ? tourOperatorId : existing.tour_operator_id},
              updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${params.reservationId}
          `,
        );

        return reservationDocument(tx, partner.tenantId, params.reservationId);
      });
    },
  );

  app.delete(
    "/partner_api/v2/organizations/:id/reservations/:reservationId",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z
        .object({ id: z.string().uuid(), reservationId: z.string().uuid() })
        .parse(request.params);
      assertOrganization(request, params.id);

      return withTenant(partner.tenantId, async (tx) => {
        const existing = await loadReservation(tx, partner.tenantId, params.reservationId);

        if (!existing) {
          throw notFound("Reservation not found");
        }

        const ids = existing.linked_group_id
          ? (
              await rows<{ id: string }>(
                tx,
                sql`select id from bookings
                    where tenant_id = ${partner.tenantId}
                      and (id = ${params.reservationId} or linked_group_id = ${existing.linked_group_id})`,
              )
            ).map((row) => row.id)
          : [params.reservationId];

        await tx.execute(
          sql`update bookings set cancelled_at = now(), updated_at = now()
              where tenant_id = ${partner.tenantId} and id = any(${uuidArray(ids)})`,
        );

        await tx.execute(
          sql`update booking_players set round_state = 'cancelled', cancelled_at = now(), updated_at = now()
              where tenant_id = ${partner.tenantId} and booking_id = any(${uuidArray(ids)})`,
        );

        for (const id of ids) {
          await enqueueOutbox(tx, {
            tenantId: partner.tenantId,
            eventType: "booking.cancelled",
            aggregateType: "booking",
            aggregateId: id,
            payload: { linked_group_id: existing.linked_group_id },
          });
        }

        const releasedSlots = await rows<{ id: string }>(
          tx,
          sql`select distinct slot_id as id from bookings
              where tenant_id = ${partner.tenantId} and id = any(${uuidArray(ids)})`,
        );

        for (const slot of releasedSlots) {
          await offerWaitlistForSlot(tx, partner.tenantId, slot.id);
        }

        return reply.code(204).send();
      });
    },
  );

  const listRoundsHandler = async (request: FastifyRequest) => {
    const partner = partnerOf(request);
    const params = z
      .object({ id: z.string().uuid(), reservationId: z.string().uuid().optional() })
      .parse(request.params);
    assertOrganization(request, params.id);
    const reservationId =
      params.reservationId ?? queryValue(request, "filter[reservation]");
    const { page, pageSize, offset } = pagination(request);

    return withTenant(partner.tenantId, async (tx) => {
      let players: PlayerRow[];
      let total: number;

      if (reservationId) {
        const all = await loadPlayers(tx, partner.tenantId, reservationId);
        total = all.length;
        players = all.slice(offset, offset + pageSize);
      } else {
        const count = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from booking_players bp
              join bookings b on b.id = bp.booking_id
              where bp.tenant_id = ${partner.tenantId} and b.source = 'partner'`,
        );
        total = count?.total ?? 0;
        players = await rows<PlayerRow>(
          tx,
          sql`select bp.* from booking_players bp join bookings b on b.id = bp.booking_id
              where bp.tenant_id = ${partner.tenantId} and b.source = 'partner'
              order by bp.created_at desc limit ${pageSize} offset ${offset}`,
        );
      }

      return collection(
        players.map((player) => roundResource(player, partner.tenantId)),
        pageMeta(page, pageSize, total),
      );
    });
  };

  const showRoundHandler = async (request: FastifyRequest) => {
    const partner = partnerOf(request);
    const params = z
      .object({
        id: z.string().uuid(),
        reservationId: z.string().uuid().optional(),
        roundId: z.string().uuid(),
      })
      .parse(request.params);
    assertOrganization(request, params.id);

    return withTenant(partner.tenantId, async (tx) => {
      const player = await first<PlayerRow>(
        tx,
        sql`select * from booking_players where tenant_id = ${partner.tenantId} and id = ${params.roundId}`,
      );

      if (!player || (params.reservationId && player.booking_id !== params.reservationId)) {
        throw notFound("Round not found");
      }

      return document(roundResource(player, partner.tenantId));
    });
  };

  const addRoundHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const partner = partnerOf(request);
    const params = z
      .object({ id: z.string().uuid(), reservationId: z.string().uuid().optional() })
      .parse(request.params);
    assertOrganization(request, params.id);
    const attributes = bodyAttributes(request.body);
    const relationshipReservationId = relationshipId(request.body, "reservation");
    const reservationId = params.reservationId ?? relationshipReservationId;

    if (!reservationId) {
      throw badRequest("reservation relationship is required");
    }

    if (
      params.reservationId &&
      relationshipReservationId &&
      params.reservationId !== relationshipReservationId
    ) {
      throw badRequest("reservation relationship does not match the route reservation");
    }

    const customerId =
      relationshipId(request.body, "customership") ??
      relationshipId(request.body, "customer");
    const playerTypeId = relationshipId(request.body, "player_type");

    return withTenant(partner.tenantId, async (tx) => {
      const reservation = await loadReservation(tx, partner.tenantId, reservationId);

      if (!reservation) {
        throw notFound("Reservation not found");
      }

      const capacity = await first<{ slot_id: string; capacity: number }>(
        tx,
        sql`select s.id as slot_id, s.capacity from tee_slots s
            join bookings b on b.slot_id = s.id
            where b.tenant_id = ${partner.tenantId} and b.id = ${reservationId}
            for update of s`,
      );
      const occupied = capacity
        ? await first<{ total: number }>(
            tx,
            sql`select count(*)::int as total from booking_players bp
                join bookings b on b.id = bp.booking_id
                where b.tenant_id = ${partner.tenantId} and b.slot_id = ${capacity.slot_id}
                  and b.status in ('confirmed', 'checked_in') and b.cancelled_at is null`,
          )
        : undefined;

      if (
        capacity &&
        (occupied?.total ?? 0) + 1 > Number(capacity.capacity)
      ) {
        throw conflict("This tee time does not have enough open spots", "SLOT_FULL");
      }

      const customer = customerId
        ? await first<{ first_name: string; last_name: string }>(
            tx,
            sql`select first_name, last_name from customers where tenant_id = ${partner.tenantId} and id = ${customerId}`,
          )
        : undefined;


      const playerType = playerTypeId
        ? await first<{ id: string; code: string; default_player_role: string }>(
            tx,
            sql`select id, code, default_player_role from player_types where tenant_id = ${partner.tenantId} and id = ${playerTypeId}`,
          )
        : await first<{ id: string; code: string; default_player_role: string }>(
            tx,
            sql`select id, code, default_player_role from player_types where tenant_id = ${partner.tenantId} and active = true order by name limit 1`,
          );

      if (!playerType) {
        if (playerTypeId) {
          throw notFound("Player type not found");
        }
        throw badRequest("No player type configured");
      }

      const guest = (attributes.guest ?? {}) as {
        first_name?: string;
        last_name?: string;
      };
      const promoInput = attributes.promo_codes;
      const dealInput = attributes.deals ?? attributes.deal_ids;
      const promoIds = Array.isArray(promoInput)
        ? [...new Set(promoInput.map(String))]
        : [];
      const dealIds = Array.isArray(dealInput)
        ? [...new Set(dealInput.map(String))]
        : [];

      if (promoIds.length > 0 && dealIds.length > 0) {
        throw unprocessable("Promo Codes and Deals cannot be applied to the same round");
      }

      const addPromos = await loadPromoOptions(
        tx,
        partner.tenantId,
        promoIds,
        reservation.play_date,
        { bookingId: reservation.id, linkedGroupId: reservation.linked_group_id },
      );
      const addDeals =
        dealIds.length > 0
          ? await rows<DealOptionRow>(
              tx,
              sql`select id, rules, available_periods, course_ids, player_type_ids,
                    start_date, end_date
                  from deals where tenant_id = ${partner.tenantId}
                    and id = any(${uuidArray(dealIds)}) and state = 'enabled'`,
            )
          : [];

      if (addPromos.length !== promoIds.length) {
        throw unprocessable("Promo code is invalid or unavailable");
      }

      if (addDeals.length !== dealIds.length) {
        throw unprocessable("Deal is invalid or unavailable");
      }

      const eligibilityRequest = {
        ...reservation,
        holes: Number(reservation.holes),
      } as unknown as RequestRow;

      for (const promo of addPromos) {
        assertDiscountEligibility(promo, eligibilityRequest, playerType.id, "Promo code");
      }

      for (const deal of addDeals) {
        assertDiscountEligibility(deal, eligibilityRequest, playerType.id, "Deal");
      }

      const addDiscount = discountForRules(
        [...addPromos.flatMap((promo) => promo.rules ?? []), ...addDeals.flatMap((deal) => deal.rules ?? [])],
        Number(reservation.holes),
      );

      if (addDeals.length > 0 && addDiscount.green > 0 && attributes.green_fee !== undefined) {
        throw unprocessable("Cannot override a fee covered by an applied deal");
      }

      if (addDeals.length > 0 && addDiscount.cart > 0 && attributes.cart_fee !== undefined) {
        throw unprocessable("Cannot override a fee covered by an applied deal");
      }

      const defaultGreenFee = await defaultGreenFeeFor(
        tx,
        partner.tenantId,
        reservation.slot_id,
        reservation.course_id,
        playerType.id,
      );
      const baseGreenFee =
        attributes.green_fee !== undefined
          ? cents(attributes.green_fee)
          : defaultGreenFee;
      const baseCartFee =
        attributes.cart_fee !== undefined ? cents(attributes.cart_fee) : 0;
      const greenFee = Math.round(baseGreenFee * (1 - addDiscount.green / 100));
      const cartFee = Math.round(baseCartFee * (1 - addDiscount.cart / 100));
      const extras = await resolveProductLines(
        tx,
        partner.tenantId,
        reservation.course_id,
        playerType.id,
        attributes.extra_lines ?? attributes.extras,
      );
      const kits = await resolveProductLines(
        tx,
        partner.tenantId,
        reservation.course_id,
        playerType.id,
        attributes.kits,
      );
      const price = greenFee + cartFee + productLinesTotal(extras) + productLinesTotal(kits);

      const player = await first<PlayerRow>(
        tx,
        sql`
          insert into booking_players (
            tenant_id, booking_id, customer_id, first_name, last_name, player_type,
            green_fee_cents, cart_fee_cents, player_type_id, price_cents, round_state,
            extras, kits, promo_codes, deal_ids
          ) values (
            ${partner.tenantId}, ${reservationId}, ${customerId},
            ${customer?.first_name ?? guest.first_name ?? "Guest"},
            ${customer?.last_name ?? guest.last_name ?? "Player"},
            ${bookingPlayerType(playerType.code, playerType.default_player_role)},
            ${greenFee}, ${cartFee}, ${playerType.id}, ${price}, 'reserved',
            ${JSON.stringify(extras)}::jsonb, ${JSON.stringify(kits)}::jsonb,
            ${textArray(promoIds)}, ${uuidArray(dealIds)}
          ) returning *
        `,
      );

      if (!player) {
        throw badRequest("Could not add round");
      }

      await tx.execute(
        sql`update bookings set updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${reservationId}`,
      );

      return reply.code(201).send(
        await reservationDocument(tx, partner.tenantId, reservationId),
      );
    });
  };

  const updateRoundHandler = async (request: FastifyRequest) => {
    const partner = partnerOf(request);
    const params = z
      .object({
        id: z.string().uuid(),
        reservationId: z.string().uuid().optional(),
        roundId: z.string().uuid(),
      })
      .parse(request.params);
    assertOrganization(request, params.id);
    const attributes = bodyAttributes(request.body);

    return withTenant(partner.tenantId, async (tx) => {
      const current = await first<PlayerRow>(
        tx,
        sql`select * from booking_players where tenant_id = ${partner.tenantId} and id = ${params.roundId}`,
      );

      if (!current || (params.reservationId && current.booking_id !== params.reservationId)) {
        throw notFound("Round not found");
      }

      const guest = (attributes.guest ?? {}) as {
        first_name?: string;
        last_name?: string;
      };
      const customerId =
        relationshipId(request.body, "customership") ??
        relationshipId(request.body, "customer");
      const customer = customerId
        ? await first<{ first_name: string; last_name: string }>(
            tx,
            sql`select first_name, last_name from customers where tenant_id = ${partner.tenantId} and id = ${customerId}`,
          )
        : undefined;


      const nextCustomerId = customer ? customerId : current.customer_id;
      const requestedPlayerTypeId = relationshipId(request.body, "player_type");
      const playerType = requestedPlayerTypeId
        ? await first<{ id: string; code: string; default_player_role: string }>(
            tx,
            sql`select id, code, default_player_role from player_types
                where tenant_id = ${partner.tenantId} and id = ${requestedPlayerTypeId}`,
          )
        : undefined;


      const reservation = await loadReservation(tx, partner.tenantId, current.booking_id);

      if (!reservation) {
        throw notFound("Reservation not found");
      }

      const nextPlayerTypeId = playerType?.id ?? current.player_type_id;

      if (!nextPlayerTypeId) {
        throw unprocessable("Round has no player type");
      }

      const promoInput = attributes.promo_codes;
      const dealInput = attributes.deals ?? attributes.deal_ids;
      const promoIds = Array.isArray(promoInput)
        ? promoInput.map((entry) => String(entry))
        : undefined;
      const dealIds = Array.isArray(dealInput)
        ? dealInput.map((entry) => String(entry))
        : undefined;

      if ((promoIds?.length ?? 0) > 0 && (dealIds?.length ?? 0) > 0) {
        throw unprocessable("Promo Codes and Deals cannot be applied to the same round");
      }

      const roundDiscounts =
        promoIds === undefined && dealIds === undefined
          ? null
          : { promo: promoIds ?? [], deal: dealIds ?? [] };
      const updatePromos = await loadPromoOptions(
        tx,
        partner.tenantId,
        roundDiscounts?.promo ?? [],
        reservation.play_date,
        { bookingId: reservation.id, linkedGroupId: reservation.linked_group_id },
      );
      const updateDeals =
        roundDiscounts && roundDiscounts.deal.length > 0
          ? await rows<DealOptionRow>(
              tx,
              sql`select id, rules, available_periods, course_ids, player_type_ids,
                    start_date, end_date
                  from deals where tenant_id = ${partner.tenantId}
                    and id = any(${uuidArray(roundDiscounts.deal)}) and state = 'enabled'`,
            )
          : [];

      if (roundDiscounts && updatePromos.length !== roundDiscounts.promo.length) {
        throw unprocessable("Promo code is invalid or unavailable");
      }

      if (roundDiscounts && updateDeals.length !== roundDiscounts.deal.length) {
        throw unprocessable("Deal is invalid or unavailable");
      }

      const eligibilityRequest = {
        ...reservation,
        holes: Number(reservation.holes),
      } as unknown as RequestRow;

      for (const promo of updatePromos) {
        assertDiscountEligibility(promo, eligibilityRequest, nextPlayerTypeId, "Promo code");
      }

      for (const deal of updateDeals) {
        assertDiscountEligibility(deal, eligibilityRequest, nextPlayerTypeId, "Deal");
      }

      const combinedRules = [
        ...updatePromos.flatMap((promo) => promo.rules ?? []),
        ...updateDeals.flatMap((deal) => deal.rules ?? []),
      ];
      const roundDiscount = discountForRules(combinedRules, Number(reservation.holes));

      if (updateDeals.length > 0 && roundDiscount.green > 0 && attributes.green_fee !== undefined) {
        throw unprocessable("Cannot override a fee covered by an applied deal");
      }

      if (updateDeals.length > 0 && roundDiscount.cart > 0 && attributes.cart_fee !== undefined) {
        throw unprocessable("Cannot override a fee covered by an applied deal");
      }

      const defaultGreenFee = nextPlayerTypeId
        ? await defaultGreenFeeFor(
            tx,
            partner.tenantId,
            reservation.slot_id,
            reservation.course_id,
            nextPlayerTypeId,
          )
        : current.green_fee_cents;
      const baseGreenFee =
        attributes.green_fee !== undefined
          ? cents(attributes.green_fee)
          : requestedPlayerTypeId
            ? defaultGreenFee
            : current.green_fee_cents;
      const baseCartFee =
        attributes.cart_fee !== undefined
          ? cents(attributes.cart_fee)
          : current.cart_fee_cents;
      const greenFee = Math.round(baseGreenFee * (1 - roundDiscount.green / 100));
      const cartFee = Math.round(baseCartFee * (1 - roundDiscount.cart / 100));
      const extrasInput = attributes.extra_lines ?? attributes.extras;
      const extras =
        extrasInput !== undefined
          ? await resolveProductLines(
              tx,
              partner.tenantId,
              reservation.course_id,
              nextPlayerTypeId,
              extrasInput,
            )
          : (current.extras ?? []);
      const kits =
        attributes.kits !== undefined
          ? await resolveProductLines(
              tx,
              partner.tenantId,
              reservation.course_id,
              nextPlayerTypeId,
              attributes.kits,
            )
          : (current.kits ?? []);
      const price = greenFee + cartFee + productLinesTotal(extras) + productLinesTotal(kits);

      const player = await first<PlayerRow>(
        tx,
        sql`
          update booking_players set
            customer_id = ${nextCustomerId},
            first_name = ${customer?.first_name ?? guest.first_name ?? current.first_name},
            last_name = ${customer?.last_name ?? guest.last_name ?? current.last_name},
            player_type_id = ${nextPlayerTypeId},
            player_type = ${
              playerType
                ? bookingPlayerType(playerType.code, playerType.default_player_role)
                : current.player_type
            },
            price_cents = ${price},
            green_fee_cents = ${greenFee},
            cart_fee_cents = ${cartFee},
            extras = ${JSON.stringify(extras)}::jsonb,
            kits = ${JSON.stringify(kits)}::jsonb,
            promo_codes = ${
              promoIds !== undefined
                ? textArray(promoIds)
                : textArray(current.promo_codes ?? [])
            },
            deal_ids = ${
              dealIds !== undefined ? uuidArray(dealIds) : uuidArray(current.deal_ids ?? [])
            },
            updated_at = now()
          where tenant_id = ${partner.tenantId} and id = ${params.roundId}
          returning *
        `,
      );

      if (!player) {
        throw notFound("Round not found");
      }

      await tx.execute(
        sql`update bookings set updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${current.booking_id}`,
      );

      return reservationDocument(tx, partner.tenantId, current.booking_id);
    });
  };

  const deleteRoundHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const partner = partnerOf(request);
    const params = z
      .object({
        id: z.string().uuid(),
        reservationId: z.string().uuid().optional(),
        roundId: z.string().uuid(),
      })
      .parse(request.params);
    assertOrganization(request, params.id);

    return withTenant(partner.tenantId, async (tx) => {
      const current = await first<{ booking_id: string }>(
        tx,
        sql`select booking_id from booking_players where tenant_id = ${partner.tenantId} and id = ${params.roundId}`,
      );

      if (!current || (params.reservationId && current.booking_id !== params.reservationId)) {
        throw notFound("Round not found");
      }

      await tx.execute(
        sql`delete from booking_players where tenant_id = ${partner.tenantId} and id = ${params.roundId}`,
      );
      await tx.execute(
        sql`update bookings set updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${current.booking_id}`,
      );

      return reply.send(await reservationDocument(tx, partner.tenantId, current.booking_id));
    });
  };

  app.get(
    "/partner_api/v2/organizations/:id/reservations/rounds",
    { preHandler: [partnerAuthenticate] },
    listRoundsHandler,
  );
  app.get(
    "/partner_api/v2/organizations/:id/reservations/:reservationId/rounds",
    { preHandler: [partnerAuthenticate] },
    listRoundsHandler,
  );
  app.get(
    "/partner_api/v2/organizations/:id/reservations/rounds/:roundId",
    { preHandler: [partnerAuthenticate] },
    showRoundHandler,
  );
  app.get(
    "/partner_api/v2/organizations/:id/reservations/:reservationId/rounds/:roundId",
    { preHandler: [partnerAuthenticate] },
    showRoundHandler,
  );
  app.post(
    "/partner_api/v2/organizations/:id/reservations/rounds",
    { preHandler: [partnerAuthenticate] },
    addRoundHandler,
  );
  app.post(
    "/partner_api/v2/organizations/:id/reservations/:reservationId/rounds",
    { preHandler: [partnerAuthenticate] },
    addRoundHandler,
  );
  app.put(
    "/partner_api/v2/organizations/:id/reservations/rounds/:roundId",
    { preHandler: [partnerAuthenticate] },
    updateRoundHandler,
  );
  app.put(
    "/partner_api/v2/organizations/:id/reservations/:reservationId/rounds/:roundId",
    { preHandler: [partnerAuthenticate] },
    updateRoundHandler,
  );
  app.delete(
    "/partner_api/v2/organizations/:id/reservations/rounds/:roundId",
    { preHandler: [partnerAuthenticate] },
    deleteRoundHandler,
  );
  app.delete(
    "/partner_api/v2/organizations/:id/reservations/:reservationId/rounds/:roundId",
    { preHandler: [partnerAuthenticate] },
    deleteRoundHandler,
  );

  app.post(
    "/partner_api/v2/organizations/:id/check_ins",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const roundIds = relationshipIds(request.body, "rounds");

      if (roundIds.length === 0) {
        throw badRequest("rounds relationship is required");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const players = await rows<PlayerRow>(
          tx,
          sql`select * from booking_players where tenant_id = ${partner.tenantId} and id = any(${uuidArray(roundIds)})`,
        );

        if (players.length !== roundIds.length) {
          throw notFound("One or more rounds were not found");
        }

        if (
          players.some(
            (player) =>
              player.checked_in_at !== null ||
              ["arrived", "checked_in", "completed", "cancelled"].includes(
                player.round_state,
              ),
          )
        ) {
          throw badRequest("one or more rounds is already checked in");
        }

        if (players.some((player) => !player.paid)) {
          throw badRequest("rounds must be paid to be checked in");
        }

        const byBooking = new Map<string, string[]>();
        for (const player of players) {
          const list = byBooking.get(player.booking_id) ?? [];
          list.push(player.id);
          byBooking.set(player.booking_id, list);
        }

        const bookingId = players[0]?.booking_id;

        if (!bookingId) {
          throw badRequest("Rounds must belong to a reservation");
        }

        await tx.execute(
          sql`update booking_players set checked_in_at = now(), round_state = 'arrived', updated_at = now()
              where tenant_id = ${partner.tenantId} and id = any(${uuidArray(roundIds)})`,
        );

        let checkIn: { id: string; created_at: Date } | undefined;

        for (const [id, playerIds] of byBooking) {
          const created = await first<{ id: string; created_at: Date }>(
            tx,
            sql`insert into check_ins (tenant_id, booking_id, player_ids)
                values (${partner.tenantId}, ${id}, ${uuidArray(playerIds)}) returning id, created_at`,
          );
          checkIn ??= created ?? undefined;
        }

        void checkIn;
        return reply.code(201).send();
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/payment_confirmations",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const roundIds = relationshipIds(request.body, "rounds");

      if (roundIds.length === 0) {
        throw badRequest("rounds relationship is required");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const players = await rows<PlayerRow>(
          tx,
          sql`select * from booking_players where tenant_id = ${partner.tenantId} and id = any(${uuidArray(roundIds)})`,
        );

        if (players.length !== roundIds.length) {
          throw notFound("One or more rounds were not found");
        }

        if (players.some((player) => player.paid)) {
          throw badRequest("Round already paid");
        }

        const summed = players.reduce((sum, player) => sum + player.price_cents, 0);
        const amount = cents(attributes.amount);

        if (Math.abs(summed - amount) > 1) {
          throw badRequest("Price does not match with summed amount");
        }

        await tx.execute(
          sql`update booking_players set paid = true, round_state = 'paid'
              where tenant_id = ${partner.tenantId} and id = any(${uuidArray(roundIds)})`,
        );
        const confirmation = await first<{ id: string; amount_cents: number; reference: string | null }>(
          tx,
          sql`
            insert into payment_confirmations (tenant_id, amount_cents, reference, player_ids)
            values (${partner.tenantId}, ${amount}, ${attributes.reference ?? null}, ${uuidArray(roundIds)})
            returning id, amount_cents, reference
          `,
        );

        return reply.code(201).send(
          document(
            resource(
              "payment_confirmation",
              confirmation?.id ?? null,
              {
                amount: money(confirmation?.amount_cents ?? amount),
                reference: confirmation?.reference ?? null,
              },
              { rounds: manyRelationship("round", roundIds) },
            ),
          ),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/payment_confirmations/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const confirmation = await first<{
          id: string;
          amount_cents: number;
          reference: string | null;
          player_ids: string[];
        }>(
          tx,
          sql`select id, amount_cents, reference, player_ids from payment_confirmations
              where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (!confirmation) {
          throw notFound("Payment confirmation not found");
        }

        return document(
          resource(
            "payment_confirmation",
            confirmation.id,
            {
              amount: money(confirmation.amount_cents),
              reference: confirmation.reference,
            },
            { rounds: manyRelationship("round", confirmation.player_ids ?? []) },
          ),
        );
      });
    },
  );
}
