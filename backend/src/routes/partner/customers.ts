import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../../db/client.js";
import { isValidTimeZone, todayInTimezone } from "../../lib/dates.js";
import { badRequest, forbidden, notFound } from "../../lib/errors.js";
import {
  assertKnownFilters,
  assertOrganization,
  bodyAttributes,
  bodyData,
  bodyRelationships,
  collection,
  dateString,
  document,
  first,
  manyRelationship,
  money,
  pageMeta,
  pagination,
  partnerAuthenticate,
  partnerOf,
  queryArray,
  queryValue,
  relationship,
  resource,
  rows,
  textArray,
  timestampString,
  uuidArray,
} from "./common.js";
import { tenantResource, type TenantRow } from "./catalog.js";

const GATED_CUSTOMER_FIELDS = [
  "gender",
  "date_of_birth",
  "email",
  "phone",
  "address",
  "tags",
  "extended_data",
] as const;

type CustomerRow = {
  id: string;
  ref: string;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  member_no: string | null;
  tags: string[];
  notes: string | null;
  marketing_consent: boolean;
  date_of_birth: string | null;
  gender: number | null;
  bag_number: string | null;
  activation_state: string;
  prefers_to_be_hidden: boolean;
  default_player_type_id: string | null;
  address: Record<string, unknown> | null;
  fnb_spend: Record<string, unknown> | null;
  tenant_currency: string;
  tenant_timezone: string;
  extended_data: Record<string, unknown>;
  integrators: unknown[];
  user_uuid: string;
  house_account_id: string | null;
  family_account_primary_customer_id: string | null;
  family_account_id: string | null;
  subscription_ids: string[] | null;
  archived_at: Date | null;
  fnb_spend_cents: number;
  created_at: Date;
  updated_at: Date;
};

async function customerSharedFields(
  tx: Parameters<typeof first>[0],
  tenantId: string,
  clientId: string,
): Promise<Set<string>> {
  const row = await first<{ shared_fields: string[] }>(
    tx,
    sql`select shared_fields from oauth_clients
        where tenant_id = ${tenantId} and client_id = ${clientId}`,
  );

  return new Set(row?.shared_fields ?? []);
}

function assertSharedAttributes(
  attributes: Record<string, unknown>,
  shared: Set<string>,
): void {
  for (const field of GATED_CUSTOMER_FIELDS) {
    if (attributes[field] !== undefined && !shared.has(field)) {
      throw forbidden("Unauthorized field.");
    }
  }
}

function fnbSpendResource(row: CustomerRow): Record<string, unknown> | null {
  const value = row.fnb_spend;

  if (!value || typeof value !== "object") {
    return null;
  }

  const minimum = Number(value.minimum_spend_cents ?? value.minimum ?? 0);
  const current = Number(value.current_spend_cents ?? value.current ?? 0);

  if (!Number.isFinite(minimum) || minimum <= 0) {
    return null;
  }

  const start = typeof value.period_start_date === "string" ? value.period_start_date : null;
  const end = typeof value.period_end_date === "string" ? value.period_end_date : null;
  const timezone =
    row.tenant_timezone && isValidTimeZone(row.tenant_timezone)
      ? row.tenant_timezone
      : "Asia/Riyadh";
  const today = todayInTimezone(timezone);

  return {
    minimum_spend_cents: minimum,
    current_spend_cents: current,
    remaining_spend_cents: minimum - current,
    currency_code: row.tenant_currency ?? "SAR",
    period_start_date: start,
    period_end_date: end,
    met: current >= minimum,
    active: (!start || start <= today) && (!end || end >= today),
  };
}

function addressId(value: Record<string, unknown> | null): string | null {
  const id = value?.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

function addressAttributes(value: Record<string, unknown> | null): Record<string, unknown> {
  if (!value) {
    return {};
  }

  const attributes = { ...value };
  delete attributes.id;
  return attributes;
}

function withAddressId(
  value: Record<string, unknown> | null | undefined,
  fallback?: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!value) {
    return null;
  }

  return {
    ...value,
    id:
      typeof value.id === "string" && value.id.length > 0
        ? value.id
        : addressId(fallback ?? null) ?? randomUUID(),
  };
}

function integratorsResource(value: unknown): Record<string, unknown> {
  const entries = Array.isArray(value) ? value : [];
  const data: Record<string, unknown>[] = [];

  for (const entry of entries) {
    if (typeof entry === "string") {
      data.push({ id: entry, type: "integration", attributes: { integration: null } });
      continue;
    }

    if (!entry || typeof entry !== "object") {
      continue;
    }

    const record = entry as { id?: unknown; integration?: unknown };
    const id = record.id === undefined ? null : String(record.id);

    if (!id) {
      continue;
    }

    data.push({
      id,
      type: "integration",
      attributes: { integration: record.integration ?? null },
    });
  }

  return { data };
}

export function customerResource(
  row: CustomerRow,
  organizationId: string | null,
  includeExtendedData = false,
  sharedFields: Set<string> = new Set(GATED_CUSTOMER_FIELDS),
): Record<string, unknown> {
  const can = (field: (typeof GATED_CUSTOMER_FIELDS)[number]) => sharedFields.has(field);

  return resource(
    "customer",
    row.id,
    {
      ref: row.ref,
      first_name: row.first_name,
      last_name: row.last_name,
      ...(can("email") ? { email: row.email } : {}),
      ...(can("phone") ? { phone: row.phone } : {}),
      member_no: row.member_no,
      ...(can("tags") ? { tags: row.tags ?? [] } : {}),
      notes: row.notes,
      marketing_consent: row.marketing_consent,
      ...(can("date_of_birth") ? { date_of_birth: dateString(row.date_of_birth) } : {}),
      ...(can("gender") ? { gender: row.gender } : {}),
      bag_number: row.bag_number,
      activation_state: row.activation_state,
      prefers_to_be_hidden: row.prefers_to_be_hidden,
      ...(includeExtendedData && can("extended_data")
        ? { extended_data: row.extended_data ?? {} }
        : {}),
      integrators: integratorsResource(row.integrators),
      fnb_spend: fnbSpendResource(row),
      user_uuid: row.user_uuid,
      default_player_type_id: row.default_player_type_id,
      house_account_id: row.house_account_id,
      family_account_primary_customer_id: row.family_account_primary_customer_id,
      archived_at: timestampString(row.archived_at),
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      ...(can("address")
        ? { address: relationship("address", addressId(row.address)) }
        : {}),
      organization: relationship("organization", organizationId),
      subscriptions: manyRelationship("subscription", row.subscription_ids ?? []),
      player_types: {
        data: row.default_player_type_id
          ? [{ type: "player_type", id: row.default_player_type_id }]
          : [],
      },
    },
  );
}

const customerSelect = sql`
  c.*,
  (select t.currency from tenants t where t.id = c.tenant_id) as tenant_currency,
  (select t.timezone from tenants t where t.id = c.tenant_id) as tenant_timezone,
  coalesce((
    select -sum(t.amount_cents)::int from house_account_transactions t
    where t.tenant_id = c.tenant_id and t.house_account_id = c.house_account_id and t.pos_category = 'fnb'
  ), 0) as fnb_spend_cents,
  (
    select fa.id from family_accounts fa
    where fa.tenant_id = c.tenant_id
      and (
        fa.primary_customer_id = c.id
        or exists (
          select 1 from family_account_members fam
          where fam.tenant_id = c.tenant_id and fam.family_account_id = fa.id and fam.customer_id = c.id
        )
      )
    limit 1
  ) as family_account_id,
  coalesce((
    select array_agg(s.id order by s.created_at desc)
    from subscriptions s
    where s.tenant_id = c.tenant_id and s.customer_id = c.id
  ), '{}'::uuid[]) as subscription_ids
`;

function genderCode(value: unknown): number | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === "number") {
    return value;
  }
  const normalized = String(value).toLowerCase();
  if (["male", "m", "1"].includes(normalized)) {
    return 1;
  }
  if (["female", "f", "2"].includes(normalized)) {
    return 2;
  }
  if (["other", "0"].includes(normalized)) {
    return 0;
  }
  return null;
}

function customerValues(attributes: Record<string, unknown>, partial: boolean) {
  return {
    first_name: attributes.first_name !== undefined ? String(attributes.first_name) : undefined,
    last_name: attributes.last_name !== undefined ? String(attributes.last_name) : undefined,
    email: attributes.email !== undefined ? (attributes.email as string | null) : undefined,
    phone: attributes.phone !== undefined ? (attributes.phone as string | null) : undefined,
    member_no: attributes.member_no !== undefined ? (attributes.member_no as string | null) : undefined,
    tags: attributes.tags !== undefined ? (attributes.tags as string[]) : undefined,
    notes: attributes.notes !== undefined ? (attributes.notes as string | null) : undefined,
    marketing_consent:
      attributes.marketing_consent !== undefined
        ? Boolean(attributes.marketing_consent)
        : undefined,
    date_of_birth:
      attributes.date_of_birth !== undefined
        ? (attributes.date_of_birth as string | null)
        : undefined,
    gender: genderCode(attributes.gender),
    bag_number:
      attributes.bag_number !== undefined ? (attributes.bag_number as string | null) : undefined,
    activation_state:
      attributes.activation_state !== undefined
        ? String(attributes.activation_state)
        : undefined,
    prefers_to_be_hidden:
      attributes.prefers_to_be_hidden !== undefined
        ? Boolean(attributes.prefers_to_be_hidden)
        : undefined,
    extended_data:
      attributes.extended_data !== undefined
        ? (attributes.extended_data as Record<string, unknown>)
        : undefined,
    integrators:
      attributes.integrators !== undefined ? (attributes.integrators as unknown[]) : undefined,
    address:
      attributes.address !== undefined
        ? (attributes.address as Record<string, unknown> | null)
        : undefined,
    fnb_spend:
      attributes.fnb_spend !== undefined
        ? (attributes.fnb_spend as Record<string, unknown> | null)
        : undefined,
    partial,
  };
}

const placeholderEmailDomains = new Set([
  "example.com",
  "example.org",
  "example.net",
  "test.com",
  "localhost",
]);

function normalizeEmail(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  const email = String(value).trim();
  return email.length === 0 ? null : email;
}

function normalizePhone(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  const phone = String(value).trim();
  return phone.length === 0 ? null : phone;
}

function assertValidEmail(value: string | null | undefined): void {
  if (!value) {
    return;
  }

  const domain = value.split("@").pop()?.toLowerCase() ?? "";
  const valid =
    /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) &&
    !placeholderEmailDomains.has(domain) &&
    !domain.endsWith(".test") &&
    !domain.endsWith(".invalid") &&
    !domain.endsWith(".localhost");

  if (!valid) {
    throw badRequest(
      "This doesn't seem like a valid email domain. Double check and try again.",
    );
  }
}

function playerTypeRelationshipId(
  relationships: Record<string, unknown>,
): string | null | undefined {
  const relationship = relationships.player_type ?? relationships.default_player_type;

  if (relationship === undefined) {
    return undefined;
  }

  const data = (relationship as { data?: { id?: string } | null } | null)?.data;
  return data?.id ?? null;
}

async function appendCustomerIncludes(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  customers: CustomerRow[],
  includes: Set<string>,
  included?: Record<string, unknown>[],
  sharedFields: Set<string> = new Set(GATED_CUSTOMER_FIELDS),
): Promise<Record<string, unknown>[] | undefined> {
  const result = included ?? [];

  if (includes.has("organization")) {
    const tenant = await first<TenantRow>(
      tx,
      sql`select * from tenants where id = ${tenantId}`,
    );

    if (tenant) {
      result.push(tenantResource(tenant));
    }
  }

  if (includes.has("address") && sharedFields.has("address")) {
    for (const customer of customers) {
      if (!customer.address) {
        continue;
      }

      result.push(
        resource(
          "address",
          addressId(customer.address) ?? customer.id,
          addressAttributes(customer.address as Record<string, unknown>),
          { customer: relationship("customer", customer.id) },
        ),
      );
    }
  }

  if (includes.has("subscriptions") && customers.length > 0) {
    const customerIds = customers.map((customer) => customer.id);
    const subscriptions = await rows<{
      id: string;
      customer_id: string;
      plan_name: string;
      status: string;
      starts_on: string | Date;
      ends_on: string | Date | null;
      price_cents: number;
      billing_interval: string;
      entitlements: Record<string, unknown>;
      created_at: Date;
      updated_at: Date;
    }>(
      tx,
      sql`select id, customer_id, plan_name, status, starts_on, ends_on,
            price_cents, billing_interval, entitlements, created_at, updated_at
          from subscriptions
          where tenant_id = ${tenantId}
            and customer_id = any(${uuidArray(customerIds)})
          order by starts_on desc, created_at desc`,
    );

    for (const subscription of subscriptions) {
      result.push(
        resource(
          "subscription",
          subscription.id,
          {
            plan_name: subscription.plan_name,
            status: subscription.status,
            starts_on: dateString(subscription.starts_on),
            ends_on: dateString(subscription.ends_on),
            price: money(subscription.price_cents),
            billing_interval: subscription.billing_interval,
            entitlements: subscription.entitlements ?? {},
            created_at: timestampString(subscription.created_at),
            updated_at: timestampString(subscription.updated_at),
          },
          { customer: relationship("customer", subscription.customer_id) },
        ),
      );
    }
  }

  return result.length > 0 ? result : undefined;
}

export async function partnerCustomerRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/partner_api/v2/organizations/:id/customers",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, [
        "archived",
        "default_player_role",
        "email",
        "first_name",
        "last_name",
        "phone",
        "player_types",
        "updated_since",
      ]);
      const archived = queryValue(request, "filter[archived]");
      const firstName = queryValue(request, "filter[first_name]");
      const lastName = queryValue(request, "filter[last_name]");
      const defaultPlayerRole = queryValue(request, "filter[default_player_role]");
      const playerTypeIds = queryArray(request, "filter[player_types]");
      const email = queryValue(request, "filter[email]");
      const phone = queryValue(request, "filter[phone]");
      const updatedSince = queryValue(request, "filter[updated_since]");
      const includes = new Set(
        (queryValue(request, "include") ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      );
      const { page, pageSize, offset } = pagination(request);

      if (
        defaultPlayerRole !== undefined &&
        defaultPlayerRole !== "member" &&
        defaultPlayerRole !== "public"
      ) {
        throw badRequest(
          "The provided default_player_role must be either member or public",
        );
      }

      if (updatedSince && Number.isNaN(new Date(updatedSince).getTime())) {
        throw badRequest("updated_since must be a valid datetime");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const shared = await customerSharedFields(tx, partner.tenantId, partner.clientId);

        if (email && !shared.has("email")) {
          throw forbidden("Unauthorized filter.");
        }

        if (phone && !shared.has("phone")) {
          throw forbidden("Unauthorized filter.");
        }

        if (playerTypeIds.length > 0) {
          const found = await rows<{ id: string }>(
            tx,
            sql`select id from player_types
                where tenant_id = ${partner.tenantId} and id = any(${uuidArray(playerTypeIds)})`,
          );

          if (found.length !== new Set(playerTypeIds).size) {
            throw badRequest("One or more player types do not exist for that club");
          }
        }

        const filters = [sql`c.tenant_id = ${params.id}`];

        if (archived === "true") {
          filters.push(sql`c.archived_at is not null`);
        } else if (archived === "false") {
          filters.push(sql`c.archived_at is null`);
        }

        if (firstName) {
          filters.push(sql`lower(c.first_name) = lower(${firstName})`);
        }

        if (lastName) {
          filters.push(sql`lower(c.last_name) = lower(${lastName})`);
        }

        if (defaultPlayerRole) {
          filters.push(
            sql`exists (
              select 1 from player_types pt
              where pt.tenant_id = c.tenant_id
                and pt.id = c.default_player_type_id
                and pt.default_player_role = ${defaultPlayerRole}
            )`,
          );
        }

        if (playerTypeIds.length > 0) {
          filters.push(sql`c.default_player_type_id = any(${uuidArray(playerTypeIds)})`);
        }

        if (email) {
          filters.push(sql`lower(c.email) = lower(${email})`);
        }

        if (phone) {
          filters.push(sql`c.phone = ${phone}`);
        }

        if (updatedSince) {
          filters.push(sql`c.updated_at >= ${updatedSince}::timestamptz`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from customers c where ${where}`,
        );
        const customers = await rows<CustomerRow>(
          tx,
          sql`select ${customerSelect} from customers c where ${where}
              order by c.last_name, c.first_name, c.updated_at desc
              limit ${pageSize} offset ${offset}`,
        );

        let included: Record<string, unknown>[] | undefined;

        if (includes.has("player_types") && customers.length > 0) {
          const ids = [
            ...new Set(
              customers
                .map((row) => row.default_player_type_id)
                .filter((id): id is string => Boolean(id)),
            ),
          ];

          if (ids.length > 0) {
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
                  from player_types
                  where tenant_id = ${partner.tenantId} and id = any(${uuidArray(ids)})
                  order by created_at desc`,
            );
            included = types.map((type) =>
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
                { organization: relationship("organization", partner.tenantId) },
              ),
            );
          }
        }

        included = await appendCustomerIncludes(
          tx,
          partner.tenantId,
          customers,
          includes,
          included,
          shared,
        );

        return collection(
          customers.map((row) =>
            customerResource(row, params.id, includes.has("extended_data"), shared),
          ),
          pageMeta(page, pageSize, total?.total ?? 0),
          included,
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/customers/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const organizationId = queryValue(request, "organization_id");

      if (!organizationId || organizationId !== partner.tenantId) {
        throw notFound("Not found");
      }

      const includes = new Set(
        (queryValue(request, "include") ?? "")
          .split(",")
          .map((entry) => entry.trim())
          .filter(Boolean),
      );

      return withTenant(partner.tenantId, async (tx) => {
        const shared = await customerSharedFields(tx, partner.tenantId, partner.clientId);
        const customer = await first<CustomerRow>(
          tx,
          sql`select ${customerSelect} from customers c where c.tenant_id = ${partner.tenantId} and c.id = ${params.id}`,
        );

        if (!customer) {
          throw notFound("Customer not found");
        }

        let included: Record<string, unknown>[] | undefined;

        if (includes.has("player_types") && customer.default_player_type_id) {
          const type = await first<{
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
                from player_types
                where tenant_id = ${partner.tenantId} and id = ${customer.default_player_type_id}`,
          );

          if (type) {
            included = [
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
                { organization: relationship("organization", partner.tenantId) },
              ),
            ];
          }
        }

        included = await appendCustomerIncludes(
          tx,
          partner.tenantId,
          [customer],
          includes,
          included,
          shared,
        );

        return document(
          customerResource(customer, partner.tenantId, includes.has("extended_data"), shared),
          included,
        );
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/customers",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const data = bodyData(request.body);

      if (data.type !== "customer") {
        throw badRequest("Type must be customer");
      }

      const attributes = bodyAttributes(request.body);
      const relationships = bodyRelationships(request.body);
      const firstName =
        typeof attributes.first_name === "string" ? attributes.first_name.trim() : "";
      const lastName =
        typeof attributes.last_name === "string" ? attributes.last_name.trim() : "";

      const email = normalizeEmail(attributes.email);
      const phone = normalizePhone(attributes.phone);
      const problems: string[] = [];

      if (lastName.length === 0) {
        problems.push("Last name can't be blank");
      }

      if (!email && !phone) {
        problems.push("You need to enter either an email, a phone or a username");
      }

      if (problems.length > 0) {
        throw badRequest(problems.join(", "));
      }

      assertValidEmail(email);
      const requestedPlayerTypeId = playerTypeRelationshipId(relationships);

      return withTenant(partner.tenantId, async (tx) => {
        const organization = await first<{
          organization_type: string;
          default_player_type_id: string | null;
        }>(
          tx,
          sql`select organization_type, default_player_type_id from tenants where id = ${partner.tenantId}`,
        );

        if (organization?.organization_type === "management_company") {
          throw badRequest("Customers can only be created for a club.");
        }

        const shared = await customerSharedFields(tx, partner.tenantId, partner.clientId);
        assertSharedAttributes(attributes, shared);

        if (requestedPlayerTypeId) {
          const playerType = await first<{ id: string }>(
            tx,
            sql`select id from player_types
                where tenant_id = ${partner.tenantId} and id = ${requestedPlayerTypeId}`,
          );

          if (!playerType) {
            throw badRequest("Player type is invalid for this organization.");
          }
        }

        let defaultPlayerTypeId = requestedPlayerTypeId;

        if (defaultPlayerTypeId === undefined) {
          defaultPlayerTypeId = organization?.default_player_type_id ?? null;
        }

        const existing = email
          ? await first<{ id: string }>(
              tx,
              sql`select id from customers where tenant_id = ${partner.tenantId}
                  and email = ${email} and archived_at is null`,
            )
          : await first<{ id: string }>(
              tx,
              sql`select id from customers
                  where tenant_id = ${partner.tenantId} and archived_at is null
                    and lower(first_name) = lower(${firstName})
                    and lower(last_name) = lower(${lastName})
                    and phone = ${phone}`,
            );

        if (existing) {
          throw badRequest("User is already customer of the club");
        }

        const person = await first<{
          id: string;
          email: string | null;
          phone: string | null;
          first_name: string | null;
          last_name: string | null;
          date_of_birth: string | null;
          gender: number | null;
        }>(
          tx,
          sql`
            select p.id, p.email, p.phone, p.first_name, p.last_name,
              p.date_of_birth, p.gender
            from people p
            where p.id = teegrid_person_find_or_create(
              ${email ?? null}::citext,
              ${phone ?? null},
              ${firstName || null},
              ${lastName || null},
              ${attributes.date_of_birth ?? null}::date,
              ${genderCode(attributes.gender) ?? null}::smallint
            )
          `,
        );

        if (!person) {
          throw badRequest("Could not create customer");
        }

        const canonicalEmail = person.email ?? email;
        const canonicalPhone = person.phone ?? phone;
        const canonicalFirst = person.first_name ?? firstName;
        const canonicalLast = person.last_name ?? lastName;
        const canonicalDob = person.date_of_birth ?? attributes.date_of_birth ?? null;
        const canonicalGender = person.gender ?? genderCode(attributes.gender) ?? null;

        if (canonicalEmail && canonicalEmail !== email) {
          const duplicate = await first<{ id: string }>(
            tx,
            sql`select id from customers where tenant_id = ${partner.tenantId}
                and email = ${canonicalEmail} and archived_at is null`,
          );

          if (duplicate) {
            throw badRequest("User is already customer of the club");
          }
        }

        const customer = await first<CustomerRow>(
          tx,
          sql`
            insert into customers (
              tenant_id, person_id, first_name, last_name, email, phone, member_no, tags, notes,
              marketing_consent, date_of_birth, gender, bag_number, activation_state,
              prefers_to_be_hidden, default_player_type_id, address, fnb_spend,
              extended_data, integrators
            ) values (
              ${partner.tenantId}, ${person.id}, ${canonicalFirst}, ${canonicalLast},
              ${canonicalEmail ?? null}, ${canonicalPhone ?? null},
              ${attributes.member_no ?? null}, ${textArray((attributes.tags as string[] | undefined) ?? [])},
              ${attributes.notes ?? null}, ${Boolean(attributes.marketing_consent ?? false)},
              ${canonicalDob}, ${canonicalGender},
              ${attributes.bag_number ?? null}, ${attributes.activation_state ?? "pending"},
              ${Boolean(attributes.prefers_to_be_hidden ?? false)}, ${defaultPlayerTypeId ?? null},
              ${attributes.address ? JSON.stringify(withAddressId(attributes.address as Record<string, unknown>)) : null}::jsonb,
              ${attributes.fnb_spend ? JSON.stringify(attributes.fnb_spend) : null}::jsonb,
              ${JSON.stringify(attributes.extended_data ?? {})}::jsonb,
              ${JSON.stringify(attributes.integrators ?? [])}::jsonb
            )
            returning *
          `,
        );

        if (!customer) {
          throw badRequest("Could not create customer");
        }

        const created = await first<CustomerRow>(
          tx,
          sql`select ${customerSelect} from customers c where c.tenant_id = ${partner.tenantId} and c.id = ${customer.id}`,
        );

        return reply
          .header("Location", `/partner_api/v2/customers/${customer.id}`)
          .code(201)
          .send(document(customerResource(created ?? customer, partner.tenantId, false, shared)));
      });
    },
  );

  app.patch(
    "/partner_api/v2/customers/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const organizationId = queryValue(request, "organization_id");

      if (!organizationId || organizationId !== partner.tenantId) {
        throw notFound("Not found");
      }

      const data = bodyData(request.body);

      if (data.type !== "customer") {
        throw badRequest("Type must be customer");
      }

      if (data.id !== params.id) {
        throw badRequest("ID does not match route");
      }

      const attributes = bodyAttributes(request.body);

      if (Object.keys(attributes).length === 0) {
        throw badRequest("param is missing or the value is empty: attributes");
      }

      const values = customerValues(attributes, true);

      if (values.last_name !== undefined && values.last_name.trim().length === 0) {
        throw badRequest("Last name can't be blank");
      }

      const email = normalizeEmail(values.email);
      const phone = normalizePhone(values.phone);
      assertValidEmail(email);
      const relationships = bodyRelationships(request.body);
      const playerTypeId = playerTypeRelationshipId(relationships);

      return withTenant(partner.tenantId, async (tx) => {
        const existing = await first<CustomerRow>(
          tx,
          sql`select ${customerSelect} from customers c where c.tenant_id = ${partner.tenantId} and c.id = ${params.id}`,
        );

        if (!existing) {
          throw notFound("Customer not found");
        }

        const shared = await customerSharedFields(tx, partner.tenantId, partner.clientId);
        assertSharedAttributes(attributes, shared);

        const nextEmail = values.email !== undefined ? email : existing.email;
        const nextPhone = values.phone !== undefined ? phone : existing.phone;

        if (!nextEmail && !nextPhone) {
          throw badRequest("You need to enter either an email, a phone or a username");
        }

        if (
          existing.activation_state === "active" &&
          existing.email &&
          values.email !== undefined &&
          (nextEmail ?? "").toLowerCase() !== existing.email.toLowerCase()
        ) {
          throw badRequest("Cannot update email for an active user");
        }

        if (playerTypeId) {
          const playerType = await first<{ id: string }>(
            tx,
            sql`select id from player_types
                where tenant_id = ${partner.tenantId} and id = ${playerTypeId}`,
          );

          if (!playerType) {
            throw badRequest("Player type is invalid for this organization.");
          }
        }

        const customer = await first<CustomerRow>(
          tx,
          sql`
            update customers set
              first_name = ${values.first_name ?? existing.first_name},
              last_name = ${values.last_name ?? existing.last_name},
              email = ${values.email !== undefined ? nextEmail : existing.email},
              phone = ${values.phone !== undefined ? nextPhone : existing.phone},
              member_no = ${values.member_no !== undefined ? values.member_no : existing.member_no},
              tags = ${textArray(values.tags !== undefined ? values.tags : existing.tags)},
              notes = ${values.notes !== undefined ? values.notes : existing.notes},
              marketing_consent = ${values.marketing_consent ?? existing.marketing_consent},
              date_of_birth = ${values.date_of_birth !== undefined ? values.date_of_birth : existing.date_of_birth},
              gender = ${values.gender !== undefined ? values.gender : existing.gender},
              bag_number = ${values.bag_number !== undefined ? values.bag_number : existing.bag_number},
              activation_state = ${values.activation_state ?? existing.activation_state},
              prefers_to_be_hidden = ${values.prefers_to_be_hidden ?? existing.prefers_to_be_hidden},
              default_player_type_id = ${playerTypeId !== undefined ? playerTypeId : existing.default_player_type_id},
              address = ${values.address !== undefined ? (values.address ? JSON.stringify(withAddressId(values.address, existing.address)) : null) : (existing.address ? JSON.stringify(existing.address) : null)}::jsonb,
              fnb_spend = ${values.fnb_spend !== undefined ? (values.fnb_spend ? JSON.stringify(values.fnb_spend) : null) : (existing.fnb_spend ? JSON.stringify(existing.fnb_spend) : null)}::jsonb,
              extended_data = ${JSON.stringify(values.extended_data ?? existing.extended_data)}::jsonb,
              integrators = ${JSON.stringify(values.integrators ?? existing.integrators)}::jsonb,
              updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${params.id}
            returning id
          `,
        );

        if (!customer) {
          throw notFound("Customer not found");
        }

        const updated = await first<CustomerRow>(
          tx,
          sql`select ${customerSelect} from customers c where c.tenant_id = ${partner.tenantId} and c.id = ${params.id}`,
        );

        return document(customerResource(updated ?? customer, partner.tenantId, false, shared));
      });
    },
  );
}
