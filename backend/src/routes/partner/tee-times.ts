import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../../db/client.js";
import { AppError, badRequest, notFound } from "../../lib/errors.js";
import { isValidTimeZone, todayInTimezone } from "../../lib/dates.js";
import { buildTeeTimePlan, timeMinutes } from "../../lib/tee-time-plan.js";
import {
  assertKnownFilters,
  assertOrganization,
  uuidArray,
  collection,
  document,
  first,
  money,
  pageMeta,
  pagination,
  partnerAuthenticate,
  partnerOf,
  queryValue,
  relationship,
  resource,
  rows,
  teeTimeFormat,
  timestampString,
  timeString,
  dateString,
} from "./common.js";

type SlotRow = {
  id: string;
  course_id: string;
  course_name: string;
  course_holes: number;
  course_cart_mandatory: boolean;
  play_date: string | Date;
  start_time: string;
  capacity: number;
  status: string;
  price_cents: number;
  format: string;
  hole: number;
  event_id: string | null;
  notes: string | null;
  occupied: number;
};

type PlayerTypeRow = {
  id: string;
  name: string;
  code: string;
  booking_range: number;
};

type OverrideRow = {
  course_id: string;
  player_type_id: string;
  price_cents: number;
};

type CartRow = {
  course_id: string;
  price_cents: number;
};

type DealRow = {
  id: string;
  name: string;
  rules: unknown[];
  course_ids: string[];
  player_type_ids: string[];
};

type EventRow = {
  id: string;
  name: string;
  description: string | null;
  event_type: string;
  start_type: string;
  holes: number;
  nine: string;
  format: string;
  capacity: number | null;
  registration_required: boolean;
  registration_url: string | null;
  organizer: string | null;
  notes: string | null;
  starts_at: Date;
  ends_at: Date;
  status: string;
  created_at: Date;
  updated_at: Date;
};

type CourseRow = {
  id: string;
  name: string;
  holes: number;
  par: number | null;
  cart_mandatory: boolean;
  distance_m: number | null;
  online_booking_enabled: boolean;
  created_at: Date;
  updated_at: Date;
};

type PricingContext = {
  playerTypes: PlayerTypeRow[];
  overrides: OverrideRow[];
  carts: Map<string, number>;
  deals: DealRow[];
};

function requestedHoles(slot: SlotRow, holes: number | null): number {
  return holes ?? Number(slot.course_holes || 18);
}

function rateFor(
  slot: SlotRow,
  playerTypeId: string,
  overrides: OverrideRow[],
  cartPriceCents: number,
  deals: DealRow[],
  holes: number | null,
) {
  const override = overrides.find(
    (row) => row.course_id === slot.course_id && row.player_type_id === playerTypeId,
  );
  const actualHoles = requestedHoles(slot, holes);
  const baseGreenFee =
    actualHoles === 9 && Number(slot.course_holes) >= 18
      ? Math.round(Number(slot.price_cents) / 2)
      : Number(slot.price_cents);
  let greenFee = override?.price_cents ?? baseGreenFee;
  const applicableDeals = deals.filter(
    (deal) =>
      (deal.course_ids.length === 0 || deal.course_ids.includes(slot.course_id)) &&
      (deal.player_type_ids.length === 0 || deal.player_type_ids.includes(playerTypeId)),
  );
  let dealIds: string[] = [];

  if (applicableDeals.length > 0) {
    let discount = 0;
    for (const deal of applicableDeals) {
      for (const rule of deal.rules ?? []) {
        const entry = rule as {
          percentage?: number;
          value?: number;
          type?: string;
          product_type?: string;
        };

        if (entry.product_type && entry.product_type !== "green_fee") {
          continue;
        }

        if (entry.percentage) {
          discount = Math.max(discount, Number(entry.percentage));
        } else if (entry.type === "percentage" && entry.value) {
          discount = Math.max(discount, Number(entry.value));
        }
      }
    }
    greenFee = Math.round(greenFee * (1 - Math.min(100, discount) / 100));
    dealIds = applicableDeals.map((deal) => deal.id);
  }

  const halfCart = cartPriceCents > 0 ? Math.round(cartPriceCents / 2) : null;
  const subtotal =
    greenFee + (slot.course_cart_mandatory && cartPriceCents > 0 ? cartPriceCents : 0);

  return {
    player_type_id: playerTypeId,
    green_fee: money(greenFee),
    half_cart: halfCart === null ? null : money(halfCart),
    one_person_cart: cartPriceCents > 0 ? money(cartPriceCents) : null,
    subtotal: money(subtotal),
    ...(dealIds.length > 0
      ? { deals: dealIds.map((deal_id) => ({ deal_id, deal_type: "club" })) }
      : {}),
  };
}

function effectivePlayerTypes(
  context: PricingContext,
  requestedPlayerTypes: string[],
  defaultPlayerTypeId: string | null,
  playerCount: number | null,
): PlayerTypeRow[] {
  const unresolved = requestedPlayerTypes.filter(
    (id) => !context.playerTypes.some((type) => type.id === id),
  );

  if (unresolved.length > 0) {
    throw badRequest(
      `Player type is invalid for this organization: ${unresolved.join(", ")}`,
    );
  }

  let selected =
    requestedPlayerTypes.length > 0
      ? requestedPlayerTypes.map(
          (id) => context.playerTypes.find((type) => type.id === id) as PlayerTypeRow,
        )
      : [];

  if (requestedPlayerTypes.length === 0) {
    const defaultType =
      context.playerTypes.find((type) => type.id === defaultPlayerTypeId) ??
      context.playerTypes.find((type) => type.code === "public") ??
      context.playerTypes[0];
    selected = defaultType ? [defaultType] : [];
  }

  const count = playerCount ?? (selected.length > 0 ? selected.length : 1);

  if (selected.length === 0) {
    return [];
  }

  if (selected.length > count) {
    return selected.slice(0, count);
  }

  while (selected.length < count) {
    selected.push(selected[selected.length - 1] as PlayerTypeRow);
  }

  return selected;
}

function serialize(
  slot: SlotRow,
  context: PricingContext | null,
  requestedPlayerTypes: string[],
  defaultPlayerTypeId: string | null,
  playerCount: number | null,
  holes: number | null,
  withPricing: boolean,
  includingEvents: boolean,
): Record<string, unknown> {
  const freeSlots =
    slot.status === "frozen"
      ? 0
      : Math.max(0, Number(slot.capacity) - Number(slot.occupied));
  const attributes: Record<string, unknown> = {
    blocked: slot.status !== "open",
    date: dateString(slot.play_date),
    hole: Number(slot.hole ?? 1),
    format: teeTimeFormat(slot.format),
    start_time: timeString(slot.start_time),
    free_slots: freeSlots,
  };

  if (includingEvents) {
    attributes.event_blocked = slot.status === "event";
  }

  if (withPricing && context) {
    const types = effectivePlayerTypes(
      context,
      requestedPlayerTypes,
      defaultPlayerTypeId,
      playerCount,
    );
    const cartPrice = context.carts.get(slot.course_id) ?? 0;
    const rates = types.map((type) =>
      rateFor(slot, type.id, context.overrides, cartPrice, context.deals, holes),
    );
    const restrictions: string[] = [];

    if (freeSlots <= 0) {
      restrictions.push("This tee time may no longer be available, please try again.");
    }

    if (types.length === 0) {
      restrictions.push("The following players don't have the right to play at that time.");
    }

    if (slot.course_cart_mandatory && cartPrice <= 0) {
      restrictions.push("This course has mandatory carts, but no cart price has been set.");
    }

    attributes.subtotal =
      restrictions.length > 0
        ? restrictions
        : money(
            rates.reduce(
              (sum, rate) => sum + Math.round(Number(rate.subtotal) * 100),
              0,
            ),
          );
    attributes.restrictions = restrictions;
    attributes.rates = rates;

  }

  return resource(
    "teetime",
    slot.id,
    attributes,
    {
      course: relationship("course", slot.course_id),
      event: slot.event_id ? relationship("event", slot.event_id) : { data: null },
    },
  );
}

async function pricingContext(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  withOverrides: boolean,
  withDeals: boolean,
): Promise<{ context: PricingContext; defaultPlayerTypeId: string | null }> {
  const playerTypes = await rows<PlayerTypeRow>(
    tx,
    sql`select id, name, code, booking_range from player_types where tenant_id = ${tenantId} and active = true order by name`,
  );

  const tenant = await first<{
    default_player_type_id: string | null;
    settings: Record<string, unknown> | null;
  }>(
    tx,
    sql`select default_player_type_id, settings from tenants where id = ${tenantId}`,
  );
  const overridesEnabled = tenant?.settings?.priceOverridesEnabled !== false;

  const overrides = withOverrides && overridesEnabled
    ? await rows<OverrideRow>(
        tx,
        sql`select course_id, player_type_id, price_cents from price_overrides
            where tenant_id = ${tenantId} and course_id is not null and player_type_id is not null
              and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at >= now())`,
      )
    : [];

  const cartRows = await rows<CartRow>(
    tx,
    sql`select pc.course_id, min(p.price_cents)::int as price_cents
        from products p
        join product_courses pc on pc.product_id = p.id
        where p.tenant_id = ${tenantId} and p.category = 'cart' and p.active = true
          and p.partner_state = 'active'
        group by pc.course_id`,
  );

  const deals = withDeals
    ? await rows<DealRow>(
        tx,
        sql`select id, name, rules, course_ids, player_type_ids from deals
            where tenant_id = ${tenantId} and state = 'enabled'
              and (start_date is null or start_date <= current_date)
              and (end_date is null or end_date >= current_date)`,
      )
    : [];

  return {
    context: {
      playerTypes,
      overrides,
      carts: new Map(cartRows.map((row) => [row.course_id, row.price_cents])),
      deals,
    },
    defaultPlayerTypeId: tenant?.default_player_type_id ?? null,
  };
}

function queryArrayOnly(request: Parameters<typeof queryValue>[0], key: string): string[] {
  const value = (request.query as Record<string, unknown>)[`${key}[]`];

  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }

  return [];
}

function daysBetween(from: string, to: string): number {
  const start = new Date(`${from}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

function eventResource(row: EventRow): Record<string, unknown> {
  return resource(
    "event",
    row.id,
    {
      name: row.name,
      description: row.description,
      event_type: row.event_type,
      start_type: row.start_type,
      holes: row.holes,
      nine: row.nine,
      format: row.format,
      capacity: row.capacity,
      registration_required: row.registration_required,
      registration_url: row.registration_url,
      organizer: row.organizer,
      notes: row.notes,
      starts_at: timestampString(row.starts_at),
      ends_at: timestampString(row.ends_at),
      status: row.status,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {},
  );
}

function courseResource(course: CourseRow, organizationId: string): Record<string, unknown> {
  return resource(
    "course",
    course.id,
    {
      name: course.name,
      holes: Number(course.holes),
      par: course.par === null ? null : Number(course.par),
      cart_mandatory: course.cart_mandatory,
      distance: course.distance_m === null ? null : Number(course.distance_m),
      online_booking_enabled: course.online_booking_enabled,
      created_at: timestampString(course.created_at),
      updated_at: timestampString(course.updated_at),
    },
    { organization: relationship("organization", organizationId) },
  );
}

async function loadSlot(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  id: string,
): Promise<SlotRow | undefined> {
  return first<SlotRow>(
    tx,
    sql`
      select s.*, c.name as course_name, c.holes as course_holes,
        c.cart_mandatory as course_cart_mandatory,
        (
          select count(*)::int from booking_players bp
          join bookings b on b.id = bp.booking_id
          where b.slot_id = s.id and b.status in ('confirmed', 'checked_in') and b.cancelled_at is null
        ) as occupied
      from tee_slots s
      join courses c on c.id = s.course_id
      where s.tenant_id = ${tenantId} and s.id = ${id}
    `,
  );
}

async function tenantTimezone(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
): Promise<string> {
  const tenant = await first<{ timezone: string }>(
    tx,
    sql`select timezone from tenants where id = ${tenantId}`,
  );

  return tenant?.timezone && isValidTimeZone(tenant.timezone)
    ? tenant.timezone
    : "Asia/Riyadh";
}

export async function partnerTeeTimeRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/partner_api/v2/organizations/:id/teetimes",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, [
        "course",
        "date",
        "including_blocked",
        "including_events",
      ]);
      const rawDate = queryValue(request, "filter[date]");

      if (rawDate !== undefined) {
        const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
          ? new Date(`${rawDate}T00:00:00Z`)
          : null;

        if (
          !parsedDate ||
          Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 10) !== rawDate
        ) {
          throw badRequest("Invalid date. Expected format: yyyy-mm-dd HH:MM:SS");
        }
      }

      const courseId = queryValue(request, "filter[course]");

      if (courseId && !z.string().uuid().safeParse(courseId).success) {
        throw badRequest("filter[course] must be a valid UUID");
      }

      const includingBlocked = queryValue(request, "filter[including_blocked]") === "true";
      const includingEvents = queryValue(request, "filter[including_events]") === "true";
      const requestedTypes = queryArrayOnly(request, "custom_params[player_types]");
      const withPricing = queryValue(request, "custom_params[with_pricing]") === "true";
      const withOverrides = queryValue(request, "custom_params[with_overrides]") === "true";
      const withDeals = queryValue(request, "custom_params[with_deals]") === "true";
      const holesValue = Number(queryValue(request, "custom_params[holes]"));
      const holes = holesValue === 9 || holesValue === 18 ? holesValue : null;
      const countValue = Number(queryValue(request, "custom_params[player_count]"));
      const playerCount =
        Number.isInteger(countValue) && countValue > 0 ? countValue : null;
      const includes = new Set(
        (queryValue(request, "include") ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      );
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const timezone = await tenantTimezone(tx, partner.tenantId);
        const today = todayInTimezone(timezone);
        const date = rawDate ?? today;

        if (date < today) {
          throw new AppError(
            422,
            "unprocessable_entity",
            "You cannot request tee times on a past date.",
            ["You cannot request tee times on a past date."],
          );
        }

        if (courseId) {
          const course = await first<{ id: string }>(
            tx,
            sql`select id from courses where tenant_id = ${partner.tenantId} and id = ${courseId} and archived_at is null`,
          );

          if (!course) {
            throw notFound("Course not found");
          }
        }

        const filters = [sql`s.tenant_id = ${params.id}`, sql`s.play_date = ${date}`];

        if (courseId) {
          filters.push(sql`s.course_id = ${courseId}`);
        }

        if (!includingBlocked) {
          filters.push(
            includingEvents
              ? sql`(s.status = 'open' or s.status = 'event')`
              : sql`s.status = 'open'`,
          );
        }

        if (!includingEvents) {
          filters.push(sql`s.status <> 'event'`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from tee_slots s where ${where}`,
        );
        const slots = await rows<SlotRow>(
          tx,
          sql`
            select s.*, c.name as course_name, c.holes as course_holes,
              c.cart_mandatory as course_cart_mandatory,
              (
                select count(*)::int from booking_players bp
                join bookings b on b.id = bp.booking_id
                where b.slot_id = s.id and b.status in ('confirmed', 'checked_in') and b.cancelled_at is null
              ) as occupied
            from tee_slots s
            join courses c on c.id = s.course_id
            where ${where} and c.archived_at is null
            order by s.start_time, s.hole
            limit ${pageSize} offset ${offset}
          `,
        );

        const pricing = await pricingContext(
          tx,
          partner.tenantId,
          withOverrides,
          withDeals,
        );
        const context: PricingContext = pricing.context;
        const defaultPlayerTypeId = pricing.defaultPlayerTypeId;
        const types = effectivePlayerTypes(
          context,
          requestedTypes,
          defaultPlayerTypeId,
          playerCount,
        );
        const advanceDays = daysBetween(today, date);

        if (types.length > 0 && advanceDays > 0) {
          const blockedTypes = types.filter(
            (type) => advanceDays > Number(type.booking_range),
          );

          if (blockedTypes.length > 0) {
            const message = `The selected player type cannot book this far in advance: ${blockedTypes
              .map((type) => type.name)
              .join(", ")}.`;

            throw new AppError(
              422,
              "unprocessable_entity",
              message,
              [message],
            );
          }
        }

        let included: unknown[] | undefined;

        if (includes.has("course") && slots.length > 0) {
          const courseIds = [...new Set(slots.map((slot) => slot.course_id))];
          const courses = await rows<CourseRow>(
            tx,
            sql`select id, name, holes, par, cart_mandatory, distance_m,
                  online_booking_enabled, created_at, updated_at
                from courses
                where tenant_id = ${partner.tenantId} and id = any(${uuidArray(courseIds)})`,
          );
          included = courses.map((course) => courseResource(course, partner.tenantId));
        }

        if (includes.has("event") && slots.length > 0) {
          const eventIds = [
            ...new Set(
              slots
                .map((slot) => slot.event_id)
                .filter((id): id is string => Boolean(id)),
            ),
          ];

          if (eventIds.length > 0) {
            const events = await rows<EventRow>(
              tx,
              sql`select id, name, description, event_type, start_type, holes, nine,
                    format, capacity, registration_required, registration_url, organizer,
                    notes, starts_at, ends_at, status, created_at, updated_at
                  from events
                  where tenant_id = ${partner.tenantId} and id = any(${uuidArray(eventIds)})`,
            );
            included = [...(included ?? []), ...events.map(eventResource)];
          }
        }

        return collection(
          slots.map((slot) =>
            serialize(
              slot,
              context,
              requestedTypes,
              defaultPlayerTypeId,
              playerCount,
              holes,
              withPricing,
              includingEvents,
            ),
          ),
          pageMeta(page, pageSize, total?.total ?? 0),
          included,
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/teetimes/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const requestedTypes = queryArrayOnly(request, "custom_params[player_types]");
      const withPricing = queryValue(request, "custom_params[with_pricing]") === "true";
      const withOverrides = queryValue(request, "custom_params[with_overrides]") === "true";
      const withDeals = queryValue(request, "custom_params[with_deals]") === "true";
      const holesValue = Number(queryValue(request, "custom_params[holes]"));
      const holes = holesValue === 9 || holesValue === 18 ? holesValue : null;
      const countValue = Number(queryValue(request, "custom_params[player_count]"));
      const playerCount =
        Number.isInteger(countValue) && countValue > 0 ? countValue : null;
      const includes = new Set(
        (queryValue(request, "include") ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      );

      return withTenant(partner.tenantId, async (tx) => {
        const slot = await loadSlot(tx, partner.tenantId, params.id);

        if (!slot) {
          throw notFound("Tee time not found");
        }

        let context: PricingContext | null = null;
        let defaultPlayerTypeId: string | null = null;

        if (withPricing) {
          const pricing = await pricingContext(
            tx,
            partner.tenantId,
            withOverrides,
            withDeals,
          );
          context = pricing.context;
          defaultPlayerTypeId = pricing.defaultPlayerTypeId;
        }

        let included: unknown[] | undefined;

        if (includes.has("course")) {
          const course = await first<CourseRow>(
            tx,
            sql`select id, name, holes, par, cart_mandatory, distance_m,
                  online_booking_enabled, created_at, updated_at
                from courses where tenant_id = ${partner.tenantId} and id = ${slot.course_id}`,
          );

          if (course) {
            included = [courseResource(course, partner.tenantId)];
          }
        }

        if (includes.has("event") && slot.event_id) {
          const event = await first<EventRow>(
            tx,
            sql`select id, name, description, event_type, start_type, holes, nine,
                  format, capacity, registration_required, registration_url, organizer,
                  notes, starts_at, ends_at, status, created_at, updated_at
                from events where tenant_id = ${partner.tenantId} and id = ${slot.event_id}`,
          );

          if (event) {
            included = [...(included ?? []), eventResource(event)];
          }
        }

        return document(
          serialize(
            slot,
            context,
            requestedTypes,
            defaultPlayerTypeId,
            playerCount,
            holes,
            withPricing,
            includes.has("event"),
          ),
          included,
        );
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/teetimes",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const rejected = (message: string): AppError =>
        new AppError(422, "UNPROCESSABLE_ENTITY", message);
      const payload = (request.body ?? {}) as {
        selector?: {
          course_id?: string;
          format?: string;
          start_date?: string;
          end_date?: string;
          times?: string[];
          start_time?: string;
          end_time?: string;
          interval?: number;
          interval_minutes?: number;
          foursomes_per_hole?: number;
          crossover_foursomes?: number;
          front_back?: boolean;
          recurring?: string;
          weekdays?: string[];
        };
      };
      const selector = payload.selector;
      const courseId = selector?.course_id;
      const datetime = (value: string): { date: Date; text: string } | null => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          return null;
        }

        const parsed = new Date(`${value}T00:00:00Z`);

        return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value
          ? null
          : { date: parsed, text: value };
      };
      if (!courseId) {
        throw rejected("Course not found for course_id");
      }

      if (!z.string().uuid().safeParse(courseId).success) {
        throw rejected("Course not found for course_id");
      }

      if (!selector?.start_date) {
        throw rejected("invalid date / time");
      }

      const startDate = datetime(selector.start_date);

      if (!startDate) {
        throw rejected("invalid date / time");
      }

      const endDate = selector.end_date ? datetime(selector.end_date) : startDate;

      if (!endDate || endDate.date.getTime() < startDate.date.getTime()) {
        throw rejected("invalid date / time");
      }

      const format = selector.format ?? "standard";

      if (!["standard", "shotgun", "crossover"].includes(format)) {
        throw rejected("Value for format must be standard, shotgun, or crossover");
      }

      const recurring = selector.recurring ?? "never";

      if (!["never", "everyday", "weekly"].includes(recurring)) {
        throw rejected("Value for recurring must be never, everyday, or weekly");
      }

      if (recurring === "weekly" && (selector.weekdays ?? []).length === 0) {
        throw rejected("Weekdays must be provided for weekly recurring generation");
      }

      const dates: string[] = [];
      const dayMs = 24 * 60 * 60 * 1000;

      for (
        let cursor = startDate.date.getTime();
        cursor <= endDate.date.getTime();
        cursor += dayMs
      ) {
        const day = new Date(cursor);
        const weekday = day.getUTCDay();
        const weekdayName = [
          "sunday",
          "monday",
          "tuesday",
          "wednesday",
          "thursday",
          "friday",
          "saturday",
        ][weekday];

        if (recurring === "never" && cursor !== startDate.date.getTime()) {
          break;
        }

        if (
          recurring === "weekly" &&
          !(selector.weekdays ?? [])
            .map((entry) => String(entry).trim().toLowerCase())
            .includes(weekdayName)
        ) {
          continue;
        }

        dates.push(day.toISOString().slice(0, 10));
      }

      const startTime = selector.start_time ?? "00:00";
      const endTime = selector.end_time ?? "24:00";
      const startMinutes = timeMinutes(startTime);
      const endMinutes = endTime === "24:00" ? 24 * 60 : timeMinutes(endTime);

      if (startMinutes === null || endMinutes === null) {
        throw rejected("invalid date / time");
      }

      if (startMinutes > endMinutes) {
        throw rejected("invalid date / time");
      }

      const interval = Number(selector.interval ?? selector.interval_minutes ?? 9);

      if (!Number.isInteger(interval) || interval <= 0) {
        throw rejected("invalid date / time");
      }

      let times: string[] = [];
      let holes: number[] = [];

      if (format === "standard") {
        times = (selector.times ?? []).map((entry) => String(entry));

        if (times.length === 0) {
          throw rejected(
            "Missing times parameter. Times array must be provided for the standard format",
          );
        }

        if (times.some((entry) => timeMinutes(entry) === null)) {
          throw rejected("invalid date / time");
        }

        if (times.length > 160) {
          throw rejected("Number of teetimes exceeds the limit of 160 per day");
        }

        holes = times.map(() => 1);
      }

      return withTenant(partner.tenantId, async (tx) => {
        const timezone = await tenantTimezone(tx, partner.tenantId);
        const today = todayInTimezone(timezone);
        const maxDate = new Date(`${today}T00:00:00Z`);
        maxDate.setUTCFullYear(maxDate.getUTCFullYear() + 2);

        if (startDate.text < today) {
          throw rejected("Can only create teetimes in the future");
        }

        if (startDate.date.getTime() > maxDate.getTime()) {
          throw rejected("Cannot create teetimes for more than 2 years in advance");
        }

        const course = await first<{ id: string; holes: number }>(
          tx,
          sql`select id, holes from courses where tenant_id = ${partner.tenantId} and id = ${courseId} and archived_at is null`,
        );

        if (!course) {
          throw rejected("Course not found for course_id");
        }

        if (format === "shotgun") {
          const foursomes = Number(selector.foursomes_per_hole ?? 1);

          if (![1, 2, 3].includes(foursomes)) {
            throw rejected("Value for foursomes_per_hole can only be 1, 2, 3");
          }

          const courseHoles = Number(course.holes ?? 18);
          const total = courseHoles * foursomes;

          if (total > 160) {
            throw rejected("Number of teetimes exceeds the limit of 160 per day");
          }

          const plan = buildTeeTimePlan({
            format,
            startMinutes,
            interval,
            courseHoles,
            foursomesPerHole: foursomes,
          });
          times = plan.times;
          holes = plan.holes;
        } else if (format === "crossover") {
          const total = Number(selector.crossover_foursomes ?? 30);

          if (!Number.isInteger(total) || total <= 0) {
            throw rejected("invalid date / time");
          }

          if (total > 160) {
            throw rejected("Number of teetimes exceeds the limit of 160 per day");
          }

          const plan = buildTeeTimePlan({
            format,
            startMinutes,
            interval,
            courseHoles: Number(course.holes ?? 18),
            crossoverFoursomes: total,
            frontBack: selector.front_back === true,
          });
          times = plan.times;
          holes = plan.holes;
        }

        if (format !== "shotgun" && new Set(times).size !== times.length) {
          throw rejected("Teetimes overlap with existing teetimes on this date");
        }

        if (times.some((entry) => (timeMinutes(entry) ?? 24 * 60) >= 24 * 60)) {
          throw rejected("invalid date / time");
        }

        for (const date of dates) {
          const existing = await first<{ total: number }>(
            tx,
            sql`select count(*)::int as total from tee_slots
                where tenant_id = ${partner.tenantId} and course_id = ${courseId}
                  and play_date = ${date}::date`,
          );

          if ((existing?.total ?? 0) > 0) {
            throw rejected("There are already teetimes for this date on this course");
          }
        }

        for (const date of dates) {
          for (const [index, time] of times.entries()) {
            await tx.execute(
              sql`
                insert into tee_slots (tenant_id, course_id, play_date, start_time, capacity, status, price_cents, format, hole)
                values (${partner.tenantId}, ${courseId}, ${date}::date, ${time}::time, 4, 'open', 0, ${format}, ${holes[index] ?? 1})
              `,
            );
          }
        }

        return reply.code(202).send({});
      });
    },
  );

  app.delete(
    "/partner_api/v2/organizations/:id/teetimes",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const courseId = queryValue(request, "course_id");
      const date = queryValue(request, "date");

      if (!courseId || !date) {
        throw badRequest("course_id and date are required");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const active = await first<{ booking_ref: string }>(
          tx,
          sql`
            select b.booking_ref
            from bookings b
            join tee_slots s on s.id = b.slot_id
            where b.tenant_id = ${partner.tenantId} and s.course_id = ${courseId}
              and s.play_date = ${date} and b.status in ('confirmed', 'checked_in') and b.cancelled_at is null
            order by b.created_at
            limit 1
          `,
        );

        if (active) {
          throw badRequest(
            `Cannot delete teetimes because booking ${active.booking_ref} is still active`,
          );
        }

        await tx.execute(
          sql`delete from tee_slots where tenant_id = ${partner.tenantId} and course_id = ${courseId} and play_date = ${date}`,
        );

        return reply.code(200).send();
      });
    },
  );
}
