import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../../db/client.js";
import { badRequest, notFound } from "../../lib/errors.js";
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
  optionalString,
  pagination,
  pageMeta,
  partnerAuthenticate,
  partnerOf,
  queryArray,
  queryValue,
  relationship,
  requiredString,
  resource,
  rows,
  textArray,
  timestampString,
  uuidArray,
} from "./common.js";

export type TenantRow = {
  id: string;
  slug: string;
  name: string;
  timezone: string;
  currency: string;
  locale: string;
  status: string;
  organization_type: "club" | "management_company";
  online_booking_enabled: boolean;
  tax_inclusive: boolean;
  default_player_type_id: string | null;
  created_at: Date;
  updated_at: Date;
};

type CourseRow = {
  id: string;
  tenant_id: string;
  name: string;
  holes: number;
  par: number | null;
  cart_mandatory: boolean;
  distance_m: number | null;
  online_booking_enabled: boolean;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type PlayerTypeRow = {
  id: string;
  tenant_id: string;
  name: string;
  code: string;
  default_player_role: string;
  booking_range: number;
  active: boolean;
  created_at: Date;
  updated_at: Date;
};

type ProductRow = {
  id: string;
  sku: string;
  name: string;
  category: string;
  price_cents: number;
  tax_rate_bps: number;
  bookable_holes: number | null;
  kit_lines: string[] | null;
  partner_state: string;
  active: boolean;
  course_ids: string[] | null;
  created_at: Date;
  updated_at: Date;
};

type PriceOverrideRow = {
  id: string;
  course_id: string | null;
  player_type_id: string | null;
  product_id: string | null;
  starts_at: Date | string | null;
  ends_at: Date | string | null;
  price_cents: number;
  created_at: Date;
  updated_at: Date;
};

type PromoRow = {
  id: string;
  code: string;
  state: string;
  start_date: string | null;
  end_date: string | null;
  translations: Record<string, unknown>;
  rules: unknown[];
  available_periods: unknown[];
  course_ids: string[];
  player_type_ids: string[];
  usage_count: number;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type DealRow = {
  id: string;
  name: string;
  deal_type: string;
  state: string;
  start_date: string | null;
  end_date: string | null;
  translations: Record<string, unknown>;
  rules: unknown[];
  available_periods: unknown[];
  course_ids: string[];
  player_type_ids: string[];
  created_at: Date;
  updated_at: Date;
};

export function tenantResource(row: TenantRow): Record<string, unknown> {
  return resource(
    "organization",
    row.id,
    {
      name: row.name,
      slug: row.slug,
      timezone: row.timezone,
      currency: row.currency,
      locale: row.locale,
      organization_type: row.organization_type,
      state: row.status,
      online_booking_enabled: row.online_booking_enabled,
      tax_inclusive: row.tax_inclusive,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      default_player_type: relationship("default_player_type", row.default_player_type_id),
    },
  );
}

function courseResource(row: CourseRow, organizationId: string | null): Record<string, unknown> {
  return resource(
    "course",
    row.id,
    {
      name: row.name,
      holes: row.holes,
      par: row.par,
      cart_mandatory: row.cart_mandatory,
      distance: row.distance_m,
      online_booking_enabled: row.online_booking_enabled,
      archived_at: timestampString(row.archived_at),
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    { organization: relationship("organization", organizationId ?? row.tenant_id) },
  );
}

function playerTypeResource(
  row: PlayerTypeRow,
  organizationId: string | null,
): Record<string, unknown> {
  return resource(
    "player_type",
    row.id,
    {
      name: row.name,
      code: row.code,
      default_player_role: row.default_player_role,
      booking_range: row.booking_range,
      active: row.active,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    { organization: relationship("organization", organizationId ?? row.tenant_id) },
  );
}

function productResource(
  row: ProductRow,
  organizationId: string | null,
): Record<string, unknown> {
  return resource(
    "product",
    row.id,
    {
      name: row.name,
      sku: row.sku,
      product_type: row.category,
      price: money(row.price_cents),
      tax_rate: row.tax_rate_bps / 100,
      bookable_holes: row.bookable_holes,
      state: row.partner_state,
      active: row.active,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      organization: relationship("organization", organizationId),
      courses: manyRelationship("course", row.course_ids ?? []),
      kit_lines: manyRelationship("product", row.kit_lines ?? []),
    },
  );
}

function priceOverrideResource(row: PriceOverrideRow, organizationId: string | null): Record<string, unknown> {
  return resource(
    "price_override",
    row.id,
    {
      price: priceString(row.price_cents),
      starts_at: timestampString(row.starts_at),
      ends_at: timestampString(row.ends_at),
      duration:
        row.starts_at && row.ends_at
          ? Math.max(
              0,
              Math.round(
                (new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime()) / 1000,
              ),
            )
          : null,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      organization: relationship("organization", organizationId),
      course: relationship("course", row.course_id),
      player_type: relationship("player_type", row.player_type_id),
      product: relationship("product", row.product_id),
    },
  );
}

function promoResource(row: PromoRow, organizationId: string | null): Record<string, unknown> {
  return resource(
    "promo_code",
    row.id,
    {
      code: row.code,
      state: row.state,
      course_ids: row.course_ids ?? [],
      player_type_ids: row.player_type_ids ?? [],
      start_date: dateString(row.start_date),
      end_date: dateString(row.end_date),
      translations: row.translations,
      rules: row.rules,
      available_periods: row.available_periods,
      usage_count: Number(row.usage_count ?? 0),
      archived_at: timestampString(row.archived_at),
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      organization: relationship("organization", organizationId),
      courses: manyRelationship("course", row.course_ids),
      player_types: manyRelationship("player_type", row.player_type_ids),
    },
  );
}

function priceString(centsValue: number): string {
  return (Number(centsValue) / 100).toFixed(2).replace(/0$/, "");
}

async function assertOverrideRelations(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  courseId: string,
  playerTypeId: string,
  productId: string,
): Promise<void> {
  const course = await first<{ id: string }>(
    tx,
    sql`select id from courses where tenant_id = ${tenantId} and id = ${courseId}`,
  );

  if (!course) {
    throw badRequest("Course must match club");
  }

  const playerType = await first<{ id: string }>(
    tx,
    sql`select id from player_types where tenant_id = ${tenantId} and id = ${playerTypeId}`,
  );

  if (!playerType) {
    throw badRequest("Affiliation type must match club");
  }

  const product = await first<{ id: string }>(
    tx,
    sql`select id from products where tenant_id = ${tenantId} and id = ${productId}`,
  );

  if (!product) {
    throw badRequest("Product must match club");
  }
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function validatePromoRules(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest("At least one rule is required");
  }

  const seen = new Set<string>();
  const normalized: Record<string, unknown>[] = [];

  for (const entry of value) {
    if (!entry || typeof entry !== "object") {
      throw badRequest("Invalid promo code rule");
    }

    const rule = entry as Record<string, unknown>;
    const productType = String(rule.product_type ?? "green_fee");
    const discountType = String(rule.discount_type ?? "percentage");
    const percentage = Number(
      rule.discount_value ??
        rule.percentage ??
        (rule.type === "percentage" ? rule.value : Number.NaN),
    );
    const productHoles =
      rule.product_holes === undefined || rule.product_holes === null
        ? null
        : Number(rule.product_holes);

    if (productType !== "green_fee" && productType !== "cart") {
      throw badRequest("Product type must be green_fee or cart");
    }

    if (discountType !== "percentage") {
      throw badRequest("Discount type must be percentage");
    }

    if (!Number.isFinite(percentage) || percentage <= 0 || percentage > 100) {
      throw badRequest("Percentage must be greater than 0 and no greater than 100");
    }

    if (productHoles !== null && (!Number.isInteger(productHoles) || productHoles <= 0)) {
      throw badRequest("product_holes must be a positive integer");
    }

    for (const key of [
      "usage_max",
      "usage_daily_max",
      "usage_weekly_max",
      "total_usage_limit",
      "daily_usage_limit",
      "weekly_usage_limit",
    ]) {
      if (rule[key] === undefined || rule[key] === null) {
        continue;
      }
      const limit = Number(rule[key]);
      if (!Number.isInteger(limit) || limit <= 0) {
        throw badRequest(`${key} must be a positive integer`);
      }
    }

    const key = `${productType}:${productHoles ?? "any"}`;
    if (seen.has(key)) {
      throw badRequest("Duplicate rules for the same product type and number of holes");
    }
    seen.add(key);

    normalized.push({
      ...rule,
      product_type: productType,
      discount_type: "percentage",
      discount_value: percentage,
      ...(productHoles === null ? {} : { product_holes: productHoles }),
    });
  }

  return normalized;
}

function validateAvailablePeriods(value: unknown): Record<string, unknown>[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw badRequest("available_periods must be an array");
  }

  const weekdays = new Set([
    "sunday",
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
  ]);
  const clock = /^([01]\d|2[0-3]):([0-5]\d)$/;

  return value.map((entry) => {
    if (!entry || typeof entry !== "object") {
      throw badRequest("Invalid available period");
    }

    const period = entry as Record<string, unknown>;
    const days = period.weekdays ?? period.days;
    let normalizedDays: string[] = [];

    if (days !== undefined && days !== null) {
      if (!Array.isArray(days)) {
        throw badRequest("Weekdays must be an array");
      }

      normalizedDays = days.map((day) => {
        const name = String(day).trim().toLowerCase();

        if (!weekdays.has(name)) {
          throw badRequest("Invalid weekday in available period");
        }

        return name;
      });
    }

    const start = period.start_time;
    const end = period.end_time;

    for (const time of [start, end]) {
      if (time !== undefined && time !== null && !clock.test(String(time))) {
        throw badRequest("Available period times must use HH:mm format");
      }
    }

    if (
      start !== undefined &&
      start !== null &&
      end !== undefined &&
      end !== null &&
      String(start) >= String(end)
    ) {
      throw badRequest("Available period end time must be after start time");
    }

    return {
      ...period,
      ...(normalizedDays.length > 0 ? { weekdays: normalizedDays } : {}),
      ...(start !== undefined ? { start_time: start } : {}),
      ...(end !== undefined ? { end_time: end } : {}),
    };
  });
}

function dealResource(row: DealRow, organizationId: string | null): Record<string, unknown> {
  return resource(
    "deal",
    row.id,
    {
      name: row.name,
      deal_type: row.deal_type,
      state: row.state,
      course_ids: row.course_ids ?? [],
      player_type_ids: row.player_type_ids ?? [],
      start_date: dateString(row.start_date),
      end_date: dateString(row.end_date),
      translations: row.translations,
      rules: row.rules,
      available_periods: row.available_periods,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      organization: relationship("organization", organizationId),
      courses: manyRelationship("course", row.course_ids),
      player_types: manyRelationship("player_type", row.player_type_ids),
    },
  );
}

const priceOverrideCreateBody = z.object({
  price: z.coerce.number().min(0),
  course_id: z.string().uuid(),
  player_type_id: z.string().uuid(),
  product_id: z.string().uuid(),
  starts_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))).nullable().optional(),
  ends_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))).nullable().optional(),
});

const priceOverrideBody = z.object({
  price: z.coerce.number().min(0),
  course_id: z.string().uuid().nullable().optional(),
  player_type_id: z.string().uuid().nullable().optional(),
  product_id: z.string().uuid().nullable().optional(),
  starts_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))).nullable().optional(),
  ends_at: z.string().refine((value) => !Number.isNaN(Date.parse(value))).nullable().optional(),
});

export async function partnerCatalogRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/partner_api/v2/organizations",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      assertKnownFilters(request, []);
      const { page, pageSize } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const organizations = await rows<TenantRow>(
          tx,
          sql`select id, slug, name, timezone, currency, locale, status,
                organization_type, online_booking_enabled, tax_inclusive,
                default_player_type_id, created_at, updated_at
              from teegrid_partner_allowed_org_rows(${partner.clientId})`,
        );

        if (organizations.length === 0) {
          throw notFound("Organization not found");
        }

        const offset = (page - 1) * pageSize;

        return collection(
          organizations
            .slice(offset, offset + pageSize)
            .map((organization) => tenantResource(organization)),
          pageMeta(page, pageSize, organizations.length),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);

      return withTenant(partner.tenantId, async (tx) => {
        const tenant = await first<TenantRow>(
          tx,
          sql`select * from tenants where id = ${params.id}`,
        );

        if (!tenant) {
          throw notFound("Organization not found");
        }

        return document(tenantResource(tenant));
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/courses",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, []);
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const tenant = await first<{ organization_type: string }>(
          tx,
          sql`select organization_type from tenants where id = ${params.id}`,
        );

        if (tenant?.organization_type === "management_company") {
          return collection([], pageMeta(page, pageSize, 0));
        }

        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from courses
              where tenant_id = ${params.id} and archived_at is null`,
        );
        const courses = await rows<CourseRow>(
          tx,
          sql`select * from courses where tenant_id = ${params.id} and archived_at is null
              order by sort_order, name limit ${pageSize} offset ${offset}`,
        );

        return collection(
          courses.map((course) => courseResource(course, params.id)),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/courses/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const course = await first<CourseRow>(
          tx,
          sql`select * from courses where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (!course) {
          throw notFound("Course not found");
        }

        return document(courseResource(course, partner.tenantId));
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/player_types",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, []);
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from player_types where tenant_id = ${params.id}`,
        );
        const types = await rows<PlayerTypeRow>(
          tx,
          sql`select * from player_types where tenant_id = ${params.id}
              order by created_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(
          types.map((type) => playerTypeResource(type, params.id)),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/player_types/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const type = await first<PlayerTypeRow>(
          tx,
          sql`select * from player_types where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (!type) {
          throw notFound("Player type not found");
        }

        return document(playerTypeResource(type, partner.tenantId));
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/products",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, ["product_type", "course", "bookable_holes"]);
      const productTypes = queryArray(request, "filter[product_type]");
      const courseIds = queryArray(request, "filter[course]");
      const bookableHoles = queryArray(request, "filter[bookable_holes]");
      const includes = queryArray(request, "include");
      const includesCourses = includes.includes("courses");
      const includesKitLines = includes.includes("kit_lines");
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const filters = [sql`p.tenant_id = ${params.id}`];

        if (productTypes.length > 0) {
          filters.push(sql`p.category = any(${textArray(productTypes)})`);
        }

        if (courseIds.length > 0) {
          filters.push(sql`exists (
            select 1 from product_courses pc
            where pc.tenant_id = p.tenant_id and pc.product_id = p.id
              and pc.course_id = any(${uuidArray(courseIds)})
          )`);
        }

        if (bookableHoles.length > 0) {
          filters.push(sql`p.bookable_holes::text = any(${textArray(bookableHoles)})`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from products p where ${where}`,
        );
        const products = await rows<ProductRow>(
          tx,
          sql`
            select p.*, coalesce(array_agg(pc.course_id) filter (where pc.course_id is not null), '{}') as course_ids
            from products p
            left join product_courses pc on pc.tenant_id = p.tenant_id and pc.product_id = p.id
            where ${where}
            group by p.id
            order by p.created_at, p.id
            limit ${pageSize} offset ${offset}
          `,
        );

        let included: unknown[] | undefined;

        if (includesCourses && products.length > 0) {
          const ids = new Set(products.flatMap((product) => product.course_ids ?? []));
          const courses = await rows<CourseRow>(
            tx,
            sql`select * from courses where tenant_id = ${params.id}
                and id = any(${uuidArray([...ids])})`,
          );
          included = courses.map((course) => courseResource(course, params.id));
        }

        if (includesKitLines && products.length > 0) {
          const ids = new Set(products.flatMap((product) => product.kit_lines ?? []));
          if (ids.size > 0) {
            const kitProducts = await rows<ProductRow>(
              tx,
              sql`
                select p.*, '{}'::uuid[] as course_ids
                from products p
                where p.tenant_id = ${params.id} and p.id = any(${uuidArray([...ids])})
              `,
            );
            included = [
              ...(included ?? []),
              ...kitProducts.map((product) => productResource(product, params.id)),
            ];
          }
        }

        return collection(
          products.map((product) => productResource(product, params.id)),
          pageMeta(page, pageSize, total?.total ?? 0),
          included,
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/products/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const includes = queryArray(request, "include");
      const includesCourses = includes.includes("courses");
      const includesKitLines = includes.includes("kit_lines");

      return withTenant(partner.tenantId, async (tx) => {
        const product = await first<ProductRow>(
          tx,
          sql`
            select p.*, coalesce(array_agg(pc.course_id) filter (where pc.course_id is not null), '{}') as course_ids
            from products p
            left join product_courses pc on pc.tenant_id = p.tenant_id and pc.product_id = p.id
            where p.tenant_id = ${partner.tenantId} and p.id = ${params.id}
            group by p.id
          `,
        );

        if (!product) {
          throw notFound("Product not found");
        }

        let included: unknown[] | undefined;

        if (includesCourses && (product.course_ids ?? []).length > 0) {
          const courses = await rows<CourseRow>(
            tx,
            sql`select * from courses where tenant_id = ${partner.tenantId}
                and id = any(${uuidArray(product.course_ids ?? [])})`,
          );
          included = courses.map((course) => courseResource(course, partner.tenantId));
        }

        if (includesKitLines && (product.kit_lines ?? []).length > 0) {
          const kitProducts = await rows<ProductRow>(
            tx,
            sql`
              select p.*, '{}'::uuid[] as course_ids
              from products p
              where p.tenant_id = ${partner.tenantId}
                and p.id = any(${uuidArray(product.kit_lines ?? [])})
            `,
          );
          included = [
            ...(included ?? []),
            ...kitProducts.map((kitProduct) => productResource(kitProduct, partner.tenantId)),
          ];
        }

        return document(productResource(product, partner.tenantId), included);
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/price_overrides",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, []);
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from price_overrides where tenant_id = ${params.id}`,
        );
        const overrides = await rows<PriceOverrideRow>(
          tx,
          sql`select * from price_overrides where tenant_id = ${params.id}
              order by created_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(
          overrides.map((row) => priceOverrideResource(row, params.id)),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/price_overrides/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const override = await first<PriceOverrideRow>(
          tx,
          sql`select * from price_overrides where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (!override) {
          throw notFound("Price override not found");
        }

        return document(priceOverrideResource(override, partner.tenantId));
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/price_overrides",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const relationships = bodyRelationships(request.body);
      const relationshipValue = (name: string) =>
        (relationships[name] as { data?: { id?: string } | null } | undefined)?.data?.id;
      const body = priceOverrideCreateBody.parse({
        ...attributes,
        course_id: relationshipValue("course") ?? attributes.course_id,
        player_type_id: relationshipValue("player_type") ?? attributes.player_type_id,
        product_id: relationshipValue("product") ?? attributes.product_id,
      });

      return withTenant(partner.tenantId, async (tx) => {
        await assertOverrideRelations(
          tx,
          partner.tenantId,
          body.course_id,
          body.player_type_id,
          body.product_id,
        );

        const override = await first<PriceOverrideRow>(
          tx,
          sql`
            insert into price_overrides (
              tenant_id, course_id, player_type_id, product_id, starts_at, ends_at, price_cents
            ) values (
              ${partner.tenantId},
              ${body.course_id ?? null},
              ${body.player_type_id ?? null},
              ${body.product_id ?? null},
              ${body.starts_at ?? null},
              ${body.ends_at ?? null},
              ${cents(body.price)}
            ) returning *
          `,
        );

        if (!override) {
          throw badRequest("Could not create price override");
        }

        return reply.code(201).send(document(priceOverrideResource(override, partner.tenantId)));
      });
    },
  );

  app.route({
    method: ["PUT", "PATCH"],
    url: "/partner_api/v2/price_overrides/:id",
    preHandler: [partnerAuthenticate],
    handler: async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const attributes = bodyAttributes(request.body);
      const relationships = bodyRelationships(request.body);
      const relationshipValue = (name: string) =>
        (relationships[name] as { data?: { id?: string } | null } | undefined)?.data?.id;
      const body = priceOverrideBody.partial().parse({
        ...attributes,
        course_id: relationshipValue("course") ?? attributes.course_id,
        player_type_id: relationshipValue("player_type") ?? attributes.player_type_id,
        product_id: relationshipValue("product") ?? attributes.product_id,
      });

      return withTenant(partner.tenantId, async (tx) => {
        const current = await first<PriceOverrideRow>(
          tx,
          sql`select * from price_overrides where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (!current) {
          throw notFound("Price override not found");
        }

        for (const key of ["course_id", "player_type_id", "product_id"] as const) {
          if (body[key] === null) {
            throw badRequest(`${key.replace("_id", "").replaceAll("_", " ")} is required`);
          }
        }

        await assertOverrideRelations(
          tx,
          partner.tenantId,
          body.course_id ?? current.course_id ?? "",
          body.player_type_id ?? current.player_type_id ?? "",
          body.product_id ?? current.product_id ?? "",
        );

        const override = await first<PriceOverrideRow>(
          tx,
          sql`
            update price_overrides set
              course_id = ${body.course_id !== undefined ? body.course_id : current.course_id},
              player_type_id = ${body.player_type_id !== undefined ? body.player_type_id : current.player_type_id},
              product_id = ${body.product_id !== undefined ? body.product_id : current.product_id},
              starts_at = ${body.starts_at !== undefined ? body.starts_at : current.starts_at},
              ends_at = ${body.ends_at !== undefined ? body.ends_at : current.ends_at},
              price_cents = ${body.price !== undefined ? cents(body.price) : current.price_cents},
              updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${params.id}
            returning *
          `,
        );

        if (!override) {
          throw notFound("Price override not found");
        }

        return document(priceOverrideResource(override, partner.tenantId));
      });
    },
  });

  app.delete(
    "/partner_api/v2/price_overrides/:id",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const deleted = await first<{ id: string }>(
          tx,
          sql`delete from price_overrides where tenant_id = ${partner.tenantId} and id = ${params.id} returning id`,
        );

        if (!deleted) {
          throw notFound("Price override not found");
        }

        return reply.code(204).send();
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/promo_codes",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, [
        "course",
        "course_id",
        "player_type",
        "player_type_id",
        "product_type",
        "start_date",
        "end_date",
      ]);
      const courseId = queryValue(request, "filter[course_id]") ?? queryValue(request, "filter[course]");
      const playerTypeId =
        queryValue(request, "filter[player_type_id]") ?? queryValue(request, "filter[player_type]");
      const productType = queryValue(request, "filter[product_type]");
      const startDate = queryValue(request, "filter[start_date]");
      const endDate = queryValue(request, "filter[end_date]");
      const { page, pageSize, offset } = pagination(request);

      if (productType && productType !== "green_fee" && productType !== "cart") {
        throw badRequest("Invalid product_type");
      }

      for (const value of [startDate, endDate]) {
        if (value && !isIsoDate(value)) {
          throw badRequest("Invalid date. Expected format: yyyy-mm-dd");
        }
      }

      return withTenant(partner.tenantId, async (tx) => {
        if (courseId) {
          const course = z.string().uuid().safeParse(courseId).success
            ? await first<{ id: string }>(
                tx,
                sql`select id from courses where tenant_id = ${params.id} and id = ${courseId}`,
              )
            : undefined;

          if (!course) {
            throw badRequest("One or more courses are not accessible through the organization");
          }
        }

        if (playerTypeId) {
          const playerType = z.string().uuid().safeParse(playerTypeId).success
            ? await first<{ id: string }>(
                tx,
                sql`select id from player_types where tenant_id = ${params.id} and id = ${playerTypeId}`,
              )
            : undefined;

          if (!playerType) {
            throw badRequest("One or more player types are not accessible through the organization");
          }
        }

        const filters = [
          sql`p.tenant_id = ${params.id}`,
          sql`p.archived_at is null`,
          sql`(p.end_date is null or p.end_date >= current_date)`,
        ];

        if (courseId) {
          filters.push(sql`(cardinality(p.course_ids) = 0 or ${courseId} = any(p.course_ids))`);
        }

        if (playerTypeId) {
          filters.push(sql`(cardinality(p.player_type_ids) = 0 or ${playerTypeId} = any(p.player_type_ids))`);
        }

        if (productType) {
          filters.push(sql`exists (
            select 1 from jsonb_array_elements(p.rules) as rule
            where rule->>'product_type' = ${productType}
               or rule->>'type' = ${productType}
          )`);
        }

        if (startDate) {
          filters.push(sql`(p.start_date is null or p.start_date >= ${startDate})`);
        }

        if (endDate) {
          filters.push(sql`(p.end_date is null or p.end_date <= ${endDate})`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from promo_codes p where ${where}`,
        );
        const promos = await rows<PromoRow>(
          tx,
          sql`select p.* from promo_codes p where ${where}
              order by p.created_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(
          promos.map((row) => promoResource(row, params.id)),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/promo_codes",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const relationships = bodyRelationships(request.body);
      const code = requiredString(attributes.code, "code").trim().toUpperCase();
      const courseIds = (
        (relationships.courses as { data?: { id: string }[] } | undefined)?.data ??
        (Array.isArray(attributes.course_ids)
          ? (attributes.course_ids as string[]).map((id) => ({ id }))
          : [])
      ).map((entry) => entry.id);
      const playerTypeIds = (
        (relationships.player_types as { data?: { id: string }[] } | undefined)?.data ??
        (Array.isArray(attributes.player_type_ids)
          ? (attributes.player_type_ids as string[]).map((id) => ({ id }))
          : [])
      ).map((entry) => entry.id);
      const startDate = optionalString(attributes.start_date);
      const endDate = optionalString(attributes.end_date);
      const state = optionalString(attributes.state) ?? "enabled";
      const rules = validatePromoRules(attributes.rules);
      const availablePeriods = validateAvailablePeriods(attributes.available_periods);

      if (!/^[A-Z0-9]{6,20}$/.test(code)) {
        throw badRequest("Code must be 6-20 alphanumeric characters");
      }

      if (courseIds.length === 0) {
        throw badRequest("At least one course is required");
      }

      if (state !== "enabled" && state !== "disabled") {
        throw badRequest("State must be enabled or disabled");
      }

      if (attributes.usage_count !== undefined) {
        throw badRequest("usage_count is read-only");
      }

      for (const value of [startDate, endDate]) {
        if (value && !isIsoDate(value)) {
          throw badRequest("Invalid date. Expected format: yyyy-mm-dd");
        }
      }

      if (startDate && endDate && endDate < startDate) {
        throw badRequest("End date must be on or after start date");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const existing = await first<{ id: string }>(
          tx,
          sql`select id from promo_codes
              where tenant_id = ${partner.tenantId} and upper(code) = ${code}
              limit 1`,
        );

        if (existing) {
          throw badRequest("Code has already been taken");
        }

        const courses = await rows<{ id: string }>(
          tx,
          sql`select id from courses
              where tenant_id = ${partner.tenantId} and id = any(${uuidArray(courseIds)})`,
        );

        if (courses.length !== new Set(courseIds).size) {
          throw badRequest("One or more courses are not accessible through the organization");
        }

        if (playerTypeIds.length > 0) {
          const playerTypes = await rows<{ id: string }>(
            tx,
            sql`select id from player_types
                where tenant_id = ${partner.tenantId} and id = any(${uuidArray(playerTypeIds)})`,
          );

          if (playerTypes.length !== new Set(playerTypeIds).size) {
            throw badRequest("One or more player types are not accessible through the organization");
          }
        }

        const promo = await first<PromoRow>(
          tx,
          sql`
            insert into promo_codes (
              tenant_id, code, state, start_date, end_date, translations, rules,
              available_periods, course_ids, player_type_ids
            ) values (
              ${partner.tenantId}, ${code}, ${state},
              ${startDate}, ${endDate},
              ${JSON.stringify(attributes.translations ?? {})}::jsonb,
              ${JSON.stringify(rules)}::jsonb,
              ${JSON.stringify(availablePeriods)}::jsonb,
              ${uuidArray(courseIds)}, ${uuidArray(playerTypeIds)}
            ) returning *
          `,
        );

        if (!promo) {
          throw badRequest("Could not create promo code");
        }

        return reply.code(201).send(document(promoResource(promo, partner.tenantId)));
      });
    },
  );

  app.delete(
    "/partner_api/v2/promo_codes/:id",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const deleted = await first<{ id: string }>(
          tx,
          sql`update promo_codes set archived_at = now(), state = 'archived', updated_at = now()
              where tenant_id = ${partner.tenantId} and id = ${params.id} returning id`,
        );

        if (!deleted) {
          throw notFound("Promo code not found");
        }

        return reply.code(204).send();
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/deals",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, [
        "course",
        "course_id",
        "player_type",
        "player_type_id",
        "product_type",
        "start_date",
        "end_date",
      ]);
      const courseId = queryValue(request, "filter[course]") ?? queryValue(request, "filter[course_id]");
      const playerTypeId =
        queryValue(request, "filter[player_type]") ?? queryValue(request, "filter[player_type_id]");
      const productType = queryValue(request, "filter[product_type]");
      const startDate = queryValue(request, "filter[start_date]");
      const endDate = queryValue(request, "filter[end_date]");
      const { page, pageSize, offset } = pagination(request);

      if (productType && productType !== "green_fee" && productType !== "cart") {
        throw badRequest("Invalid product_type");
      }

      for (const value of [startDate, endDate]) {
        if (value && !isIsoDate(value)) {
          throw badRequest("Invalid date. Expected format: yyyy-mm-dd");
        }
      }

      return withTenant(partner.tenantId, async (tx) => {
        const filters = [
          sql`d.tenant_id = ${params.id}`,
          sql`d.state = 'enabled'`,
          sql`(d.end_date is null or d.end_date >= current_date)`,
        ];

        if (courseId) {
          filters.push(sql`(cardinality(d.course_ids) = 0 or ${courseId} = any(d.course_ids))`);
        }

        if (playerTypeId) {
          filters.push(sql`(cardinality(d.player_type_ids) = 0 or ${playerTypeId} = any(d.player_type_ids))`);
        }

        if (productType) {
          filters.push(sql`exists (
            select 1 from jsonb_array_elements(d.rules) as rule
            where rule->>'product_type' = ${productType}
               or rule->>'type' = ${productType}
          )`);
        }

        if (startDate) {
          filters.push(sql`(d.start_date is null or d.start_date >= ${startDate})`);
        }

        if (endDate) {
          filters.push(sql`(d.end_date is null or d.end_date <= ${endDate})`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from deals d where ${where}`,
        );
        const deals = await rows<DealRow>(
          tx,
          sql`select d.* from deals d where ${where}
              order by d.created_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(
          deals.map((row) => dealResource(row, params.id)),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/deals/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const deal = await first<DealRow>(
          tx,
          sql`select * from deals
              where tenant_id = ${partner.tenantId} and id = ${params.id}
                and state = 'enabled'
                and (end_date is null or end_date >= current_date)`,
        );

        if (!deal) {
          throw notFound("Deal not found");
        }

        return document(dealResource(deal, partner.tenantId));
      });
    },
  );
}
