import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../../db/client.js";
import { addDays, isValidTimeZone, todayInTimezone } from "../../lib/dates.js";
import { AppError, badRequest, conflict, notFound } from "../../lib/errors.js";
import {
  assertKnownFilters,
  assertOrganization,
  bodyAttributes,
  cents,
  collection,
  dateString,
  document,
  first,
  money,
  pageMeta,
  pagination,
  partnerAuthenticate,
  partnerOf,
  queryValue,
  relationship,
  relationshipId,
  resource,
  rows,
  timestampString,
  uuidArray,
} from "./common.js";

type HouseAccountRow = {
  id: string;
  tenant_id: string;
  holder_type: string;
  customer_id: string | null;
  family_account_id: string | null;
  holder_name: string;
  name: string | null;
  pos_account_id: string | null;
  currency_code: string;
  credit_limit_cents: number;
  activated_at: Date | null;
  fnb_minimum_cents: number;
  fnb_period_start: string | null;
  fnb_period_end: string | null;
  archived_at: Date | null;
  user_uuid: string | null;
  customer_email: string | null;
  member_no: string | null;
  customer_ref: string | null;
  player_type_name: string | null;
  transaction_sum_cents: number;
  payment_sum_cents: number;
  credits_cents: number;
  debits_cents: number;
  retail_credits_cents: number;
  retail_debits_cents: number;
  created_at: Date;
  updated_at: Date;
};

type TransactionRow = {
  id: string;
  house_account_id: string;
  amount_cents: number;
  pos_category: string;
  receipt_ref: string | null;
  occurred_at: Date;
  created_at: Date;
};

type PaymentRow = {
  id: string;
  house_account_id: string;
  family_account_id: string | null;
  amount_cents: number;
  state: string;
  origin: string;
  pos_category: string;
  is_family_account_payment: boolean;
  family_payment_id: string | null;
  automatic: boolean;
  statement_period: string | null;
  surcharged: boolean;
  surcharge_cents: number | null;
  note: string | null;
  cancellation_reason: string | null;
  cancelled_at: Date | null;
  paid_at: Date;
  created_at: Date;
};

type FamilyAccountRow = {
  id: string;
  tenant_id: string;
  name: string;
  primary_customer_id: string;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  member_customer_ids: string[] | null;
  house_account_ids: string[] | null;
};

const accountSelect = sql`
  ha.*,
  c.user_uuid,
  c.email as customer_email,
  c.member_no,
  c.ref as customer_ref,
  pt.name as player_type_name,
  coalesce((select sum(t.amount_cents)::int from house_account_transactions t
    where t.tenant_id = ha.tenant_id and t.house_account_id = ha.id), 0) as transaction_sum_cents,
  coalesce((select sum(p.amount_cents)::int from house_account_payments p
    where p.tenant_id = ha.tenant_id and p.house_account_id = ha.id and p.cancelled_at is null), 0) as payment_sum_cents,
  coalesce((select sum(t.amount_cents)::int from house_account_transactions t
    where t.tenant_id = ha.tenant_id and t.house_account_id = ha.id and t.amount_cents > 0), 0)
    + coalesce((select sum(p.amount_cents)::int from house_account_payments p
      where p.tenant_id = ha.tenant_id and p.house_account_id = ha.id and p.cancelled_at is null), 0) as credits_cents,
  coalesce((select sum(t.amount_cents)::int from house_account_transactions t
    where t.tenant_id = ha.tenant_id and t.house_account_id = ha.id and t.amount_cents < 0), 0) as debits_cents,
  coalesce((select sum(t.amount_cents)::int from house_account_transactions t
    where t.tenant_id = ha.tenant_id and t.house_account_id = ha.id and t.amount_cents > 0 and t.pos_category = 'retail'), 0)
    + coalesce((select sum(p.amount_cents)::int from house_account_payments p
      where p.tenant_id = ha.tenant_id and p.house_account_id = ha.id and p.cancelled_at is null and p.pos_category = 'retail'), 0) as retail_credits_cents,
  coalesce((select sum(t.amount_cents)::int from house_account_transactions t
    where t.tenant_id = ha.tenant_id and t.house_account_id = ha.id and t.amount_cents < 0 and t.pos_category = 'retail'), 0) as retail_debits_cents
`;

function rejectReservedHouseAccountAttributes(attributes: Record<string, unknown>): void {
  for (const key of ["financial_account", "fnb_spend"]) {
    if (key in attributes) {
      throw new AppError(422, "UNPROCESSABLE_ENTITY", `${key} cannot be set directly`);
    }
  }
}

function houseAccountCreditLimit(value: unknown): number {
  if (value === null) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "credit_limit cannot be null");
  }

  const limit = cents(value);

  if (limit < 0) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "credit_limit must be greater than or equal to 0");
  }

  return limit;
}

function isFnbDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function fnbSpendActive(row: HouseAccountRow, timezone: string): boolean {
  if (!row.fnb_period_start || !row.fnb_period_end) {
    return false;
  }

  const today = todayInTimezone(timezone);
  return row.fnb_period_start <= today && today <= row.fnb_period_end;
}

function assertFnbSupported(row: HouseAccountRow): void {
  if (row.holder_type === "tour_operator") {
    throw new AppError(
      422,
      "UNPROCESSABLE_ENTITY",
      "F&B Spend is not supported for tour operator house accounts",
    );
  }
}

function validateFnbAttributes(attributes: Record<string, unknown>): {
  minimumCents: number;
  start: string;
  end: string;
} {
  const minimum = Number(attributes.minimum_spend);

  if (
    attributes.minimum_spend === undefined ||
    attributes.minimum_spend === null ||
    !Number.isFinite(minimum)
  ) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "minimum_spend is required");
  }

  if (minimum < 0) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "minimum_spend must be greater than or equal to 0");
  }

  if (minimum > 21_000_000) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "minimum_spend cannot exceed 21,000,000.00");
  }

  if (Math.abs(minimum * 100 - Math.round(minimum * 100)) > 1e-7) {
    throw new AppError(
      422,
      "UNPROCESSABLE_ENTITY",
      "minimum_spend supports at most two decimal places",
    );
  }

  const { period_start_date: start, period_end_date: end } = attributes;

  if (!isFnbDate(start) || !isFnbDate(end)) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "Dates must use ISO 8601 format: YYYY-MM-DD");
  }

  if (end < start) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "period_end_date must be on or after period_start_date");
  }

  return { minimumCents: Math.round(minimum * 100), start, end };
}

function balanceCents(row: HouseAccountRow): number {
  return Number(row.transaction_sum_cents) + Number(row.payment_sum_cents);
}

function houseAccountResource(row: HouseAccountRow): Record<string, unknown> {
  return resource(
    "house_account",
    row.id,
    {
      holder_type: row.holder_type,
      customer_id: row.customer_id,
      user_uuid: row.user_uuid,
      holder_name: row.holder_name,
      name: row.name ?? row.holder_name,
      family_account_id: row.family_account_id,
      pos_account_id: row.pos_account_id,
      organization_uuid: row.tenant_id,
      currency_code: row.currency_code,
      credit_limit: money(row.credit_limit_cents),
      activated_at: timestampString(row.activated_at),
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
    },
    {
      organization: relationship("organization", row.tenant_id),
      family_account: relationship("family_account", row.family_account_id),
    },
  );
}

function balanceResource(row: HouseAccountRow): Record<string, unknown> {
  const current = balanceCents(row);
  const creditLimit = Number(row.credit_limit_cents);

  return resource(
    "house_account_balance",
    null,
    {
      name: row.name ?? row.holder_name,
      currency_code: row.currency_code,
      credit_limit: money(creditLimit),
      current_balance: money(current),
      available_credit: creditLimit === 0 ? null : money(creditLimit + current),
      credits_balance: money(row.credits_cents),
      debits_balance: money(row.debits_cents),
      retail_balance: money(Number(row.retail_credits_cents) + Number(row.retail_debits_cents)),
      retail_credits_balance: money(row.retail_credits_cents),
      retail_debits_balance: money(row.retail_debits_cents),
    },
    { house_account: relationship("house_account", row.id) },
  );
}

function transactionResource(
  row: TransactionRow,
  currencyCode: string,
): Record<string, unknown> {
  return resource(
    "house_account_transaction",
    null,
    {
      amount: money(row.amount_cents),
      pos_category: row.pos_category,
      occurred_at: timestampString(row.occurred_at),
      receipt_ref: row.receipt_ref,
      currency_code: currencyCode,
    },
    { house_account: relationship("house_account", row.house_account_id) },
  );
}

function familyTransactionResource(
  row: TransactionRow,
  familyId: string,
  customerId: string | null,
  currencyCode: string,
): Record<string, unknown> {
  return resource(
    "house_account_transaction",
    null,
    {
      house_account_id: row.house_account_id,
      customer_id: customerId,
      amount: money(row.amount_cents),
      pos_category: row.pos_category,
      receipt_ref: row.receipt_ref,
      currency_code: currencyCode,
      occurred_at: timestampString(row.occurred_at),
    },
    { family_account: relationship("family_account", familyId) },
  );
}

function paymentResource(row: PaymentRow): Record<string, unknown> {
  return resource(
    "house_account_payment",
    row.id,
    {
      amount: money(row.amount_cents),
      state: row.state,
      origin: row.origin,
      pos_category: row.pos_category,
      transaction_processed_time: timestampString(row.paid_at),
      is_family_account_payment: row.is_family_account_payment,
      automatic: row.automatic,
      statement_period: row.statement_period,
      surcharged: row.surcharged,
      surcharge_amount: row.surcharge_cents === null ? null : money(row.surcharge_cents),
      note: row.note,
      cancellation_reason: row.cancellation_reason,
      cancelled_at: timestampString(row.cancelled_at),
    },
    {
      house_account: relationship("house_account", row.house_account_id),
      ...(row.family_account_id
        ? { family_account: relationship("family_account", row.family_account_id) }
        : {}),
    },
  );
}

function familyResource(row: FamilyAccountRow): Record<string, unknown> {
  return resource(
    "family_account",
    row.id,
    {
      name: row.name,
      created_at: timestampString(row.created_at),
      updated_at: timestampString(row.updated_at),
      archived_at: timestampString(row.archived_at),
      primary_customer_id: row.primary_customer_id,
      member_customer_ids: row.member_customer_ids ?? [],
      house_account_ids: row.house_account_ids ?? [],
    },
    { organization: relationship("organization", row.tenant_id) },
  );
}

async function assertFamilyAccountsEnabled(
  tx: Parameters<typeof first>[0],
  tenantId: string,
): Promise<void> {
  const tenant = await first<{ settings: Record<string, unknown> | null }>(
    tx,
    sql`select settings from tenants where id = ${tenantId}`,
  );

  if (tenant?.settings?.familyAccountsEnabled === false) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Family accounts are not enabled for this organization",
    );
  }
}

const familySelect = sql`
  fa.*,
  coalesce((
    select array_agg(fam.customer_id) from family_account_members fam
    where fam.tenant_id = fa.tenant_id and fam.family_account_id = fa.id
  ), '{}') as member_customer_ids,
  coalesce((
    select array_agg(ha.id) from house_accounts ha
    where ha.tenant_id = fa.tenant_id and ha.family_account_id = fa.id
  ), '{}') as house_account_ids
`;

async function getAccount(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  id: string,
): Promise<HouseAccountRow | undefined> {
  const tenantIds = await accessibleTenantIds(tx, tenantId);

  return first<HouseAccountRow>(
    tx,
    sql`select ${accountSelect} from house_accounts ha
        left join customers c on c.id = ha.customer_id
        left join player_types pt on pt.id = c.default_player_type_id and pt.tenant_id = ha.tenant_id
        where ha.tenant_id = any(${uuidArray(tenantIds)}) and ha.id = ${id}`,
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

async function accessibleTenantIds(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
): Promise<string[]> {
  const tenant = await first<{ organization_type: string }>(
    tx,
    sql`select organization_type from tenants where id = ${tenantId}`,
  );

  if (tenant?.organization_type !== "management_company") {
    return [tenantId];
  }

  const clubs = await rows<{ id: string }>(
    tx,
    sql`select id from tenants where parent_organization_id = ${tenantId}`,
  );

  return [tenantId, ...clubs.map((club) => club.id)];
}

async function familyAccountsForMembers(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  familyId: string,
): Promise<HouseAccountRow[]> {
  const tenantIds = await accessibleTenantIds(tx, tenantId);

  return rows<HouseAccountRow>(
    tx,
    sql`select ${accountSelect} from house_accounts ha
        left join customers c on c.id = ha.customer_id
        left join player_types pt on pt.id = c.default_player_type_id and pt.tenant_id = ha.tenant_id
        where ha.tenant_id = any(${uuidArray(tenantIds)}) and ha.archived_at is null
          and (ha.family_account_id = ${familyId}
            or ha.customer_id in (
              select fam.customer_id from family_account_members fam
              where fam.tenant_id = any(${uuidArray(tenantIds)})
                and fam.family_account_id = ${familyId}
            ))`,
  );
}

async function validateFamilyMembers(
  tx: Parameters<typeof rows>[0],
  tenantId: string,
  customerIds: string[],
  excludeFamilyId: string | null,
): Promise<void> {
  const unique = [...new Set(customerIds)];

  if (unique.length === 0 || unique.some((id) => !z.string().uuid().safeParse(id).success)) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "Every member must be a valid customer UUID");
  }

  const customers = await rows<{ id: string }>(
    tx,
    sql`select id from customers
        where tenant_id = ${tenantId} and archived_at is null
          and id = any(${uuidArray(unique)})`,
  );

  if (customers.length !== unique.length) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "Customer not found");
  }

  const accounts = await rows<{ customer_id: string }>(
    tx,
    sql`select customer_id from house_accounts
        where tenant_id = ${tenantId} and archived_at is null
          and customer_id = any(${uuidArray(unique)})`,
  );

  if (new Set(accounts.map((account) => account.customer_id)).size !== unique.length) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "Every member must have a House Account");
  }

  const memberships = await rows<{ customer_id: string }>(
    tx,
    sql`select customer_id from family_account_members
        where tenant_id = ${tenantId} and customer_id = any(${uuidArray(unique)})
          ${excludeFamilyId ? sql`and family_account_id <> ${excludeFamilyId}` : sql``}`,
  );

  if (memberships.length > 0) {
    throw new AppError(422, "UNPROCESSABLE_ENTITY", "Customer already belongs to a family account");
  }
}

export async function partnerAccountRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/partner_api/v2/organizations/:id/house_accounts",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, ["holder_type"]);
      const holderType = queryValue(request, "filter[holder_type]");
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const tenantIds = await accessibleTenantIds(tx, params.id);
        const filters = [
          sql`ha.tenant_id = any(${uuidArray(tenantIds)})`,
          sql`ha.archived_at is null`,
        ];

        if (holderType) {
          filters.push(sql`ha.holder_type = ${holderType}`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from house_accounts ha where ${where}`,
        );
        const accounts = await rows<HouseAccountRow>(
          tx,
          sql`select ${accountSelect} from house_accounts ha
              left join customers c on c.id = ha.customer_id
              left join player_types pt on pt.id = c.default_player_type_id and pt.tenant_id = ha.tenant_id
              where ${where} order by ha.holder_name limit ${pageSize} offset ${offset}`,
        );

        return collection(accounts.map(houseAccountResource), pageMeta(page, pageSize, total?.total ?? 0));
      });
    },
  );

  app.get(
    "/partner_api/v2/house_accounts/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        return document(houseAccountResource(account));
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/house_accounts",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      rejectReservedHouseAccountAttributes(attributes);
      const rawCustomerId = relationshipId(request.body, "customer") ?? attributes.customer_id;
      const parsedCustomerId = z.string().uuid().safeParse(rawCustomerId);

      if (!parsedCustomerId.success) {
        throw new AppError(422, "UNPROCESSABLE_ENTITY", "customer_id is required");
      }

      const customerId = parsedCustomerId.data;
      const creditLimit = attributes.credit_limit === undefined ? 0 : houseAccountCreditLimit(attributes.credit_limit);

      return withTenant(partner.tenantId, async (tx) => {
        const tenant = await first<{ currency: string }>(
          tx,
          sql`select currency from tenants where id = ${partner.tenantId}`,
        );
        const customer = await first<{ id: string; first_name: string; last_name: string }>(
          tx,
          sql`select id, first_name, last_name from customers
              where tenant_id = ${partner.tenantId} and id = ${customerId} and archived_at is null`,
        );

        if (!customer) {
          throw new AppError(422, "UNPROCESSABLE_ENTITY", "Customer not found");
        }

        const existing = await first<{ id: string }>(
          tx,
          sql`select id from house_accounts
              where tenant_id = ${partner.tenantId} and customer_id = ${customerId} and archived_at is null`,
        );

        if (existing) {
          throw conflict("Customer already has a house account");
        }

        const customerName = `${customer.first_name} ${customer.last_name}`.trim();
        const name = String(attributes.name ?? customerName).trim() || customerName;
        const holderName = String(attributes.holder_name ?? name).trim() || customerName;

        const account = await first<HouseAccountRow>(
          tx,
          sql`
            insert into house_accounts (
              tenant_id, holder_type, customer_id, holder_name, name, pos_account_id,
              currency_code, credit_limit_cents, activated_at, fnb_minimum_cents,
              fnb_period_start, fnb_period_end
            ) values (
              ${partner.tenantId}, ${attributes.holder_type ?? "customer"}, ${customerId},
              ${holderName}, ${name}, ${attributes.pos_account_id ?? null},
              ${attributes.currency_code ?? tenant?.currency ?? "SAR"}, ${creditLimit},
              ${attributes.activated_at ? String(attributes.activated_at) : new Date().toISOString()}, ${cents(attributes.minimum_spend ?? 0)},
              ${attributes.period_start_date ?? null}, ${attributes.period_end_date ?? null}
            ) returning *, null::uuid as user_uuid, 0::int as transaction_sum_cents,
              0::int as payment_sum_cents, 0::int as credits_cents, 0::int as debits_cents,
              0::int as retail_credits_cents, 0::int as retail_debits_cents
          `,
        );

        if (!account) {
          throw badRequest("Could not create house account");
        }

        await tx.execute(
          sql`update customers set house_account_id = ${account.id}, updated_at = now()
              where tenant_id = ${partner.tenantId} and id = ${customerId}`,
        );

        return reply.code(201).send(document(houseAccountResource(account)));
      });
    },
  );

  app.patch(
    "/partner_api/v2/house_accounts/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const attributes = bodyAttributes(request.body);
      rejectReservedHouseAccountAttributes(attributes);

      if ("customer_id" in attributes || relationshipId(request.body, "customer")) {
        throw new AppError(422, "UNPROCESSABLE_ENTITY", "customer_id cannot be changed");
      }

      for (const key of ["holder_name", "pos_account_id", "currency_code", "activated_at"]) {
        if (key in attributes) {
          throw new AppError(422, "UNPROCESSABLE_ENTITY", `${key} cannot be changed`);
        }
      }

      const creditLimit =
        attributes.credit_limit !== undefined
          ? houseAccountCreditLimit(attributes.credit_limit)
          : null;

      return withTenant(partner.tenantId, async (tx) => {
        const current = await getAccount(tx, partner.tenantId, params.id);

        if (!current) {
          throw notFound("House account not found");
        }

        await tx.execute(
          sql`
            update house_accounts set
              name = ${attributes.name ?? current.name},
              credit_limit_cents = ${creditLimit ?? current.credit_limit_cents},
              updated_at = now()
            where tenant_id = ${partner.tenantId} and id = ${params.id}
          `,
        );

        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        return document(houseAccountResource(account));
      });
    },
  );

  app.get(
    "/partner_api/v2/house_accounts/:id/balance",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        return document(balanceResource(account));
      });
    },
  );

  app.get(
    "/partner_api/v2/house_accounts/:id/transactions",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertKnownFilters(request, ["occurred_from", "occurred_to", "pos_category"]);
      const from = queryValue(request, "filter[occurred_from]");
      const to = queryValue(request, "filter[occurred_to]");
      const category = queryValue(request, "filter[pos_category]");
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        const timezone = await tenantTimezone(tx, account.tenant_id);
        const filters = [
          sql`tenant_id = ${account.tenant_id}`,
          sql`house_account_id = ${params.id}`,
        ];

        if (from) {
          filters.push(sql`occurred_at >= (${from}::timestamp at time zone ${timezone})`);
        }
        if (to) {
          filters.push(
            sql`occurred_at < ((${to}::date + 1)::timestamp at time zone ${timezone})`,
          );
        }
        if (category) filters.push(sql`pos_category = ${category}`);

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from house_account_transactions where ${where}`,
        );
        const transactions = await rows<TransactionRow>(
          tx,
          sql`select * from house_account_transactions where ${where}
              order by occurred_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(
          transactions.map((row) => transactionResource(row, account.currency_code)),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/house_accounts/:id/statements",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertKnownFilters(request, ["year", "month"]);
      const yearValue = queryValue(request, "filter[year]");
      const monthValue = queryValue(request, "filter[month]");
      const { page, pageSize, offset } = pagination(request);
      const year = yearValue === undefined ? null : Number(yearValue);
      const month = monthValue === undefined ? null : Number(monthValue);

      if (year !== null && (!Number.isInteger(year) || year < 1900)) {
        throw badRequest("filter[year] must be an integer greater than or equal to 1900");
      }

      if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) {
        throw badRequest("filter[month] must be an integer from 1 through 12");
      }

      return withTenant(partner.tenantId, async (tx) => {
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        const timezone = await tenantTimezone(tx, account.tenant_id);
        const filters = [
          sql`tenant_id = ${account.tenant_id}`,
          sql`house_account_id = ${params.id}`,
        ];
        type MonthEntry = {
          year: number;
          month: number;
          credits: number;
          debits: number;
          fnb_credits: number;
          fnb_debits: number;
          retail_credits: number;
          retail_debits: number;
        };

        const months = await rows<MonthEntry>(
          tx,
          sql`
            select extract(year from (occurred_at at time zone ${timezone}))::int as year,
              extract(month from (occurred_at at time zone ${timezone}))::int as month,
              coalesce(sum(case when amount_cents > 0 then amount_cents else 0 end), 0)::int as credits,
              coalesce(sum(case when amount_cents < 0 then amount_cents else 0 end), 0)::int as debits,
              coalesce(sum(case when amount_cents > 0 and pos_category = 'fnb' then amount_cents else 0 end), 0)::int as fnb_credits,
              coalesce(sum(case when amount_cents < 0 and pos_category = 'fnb' then amount_cents else 0 end), 0)::int as fnb_debits,
              coalesce(sum(case when amount_cents > 0 and pos_category = 'retail' then amount_cents else 0 end), 0)::int as retail_credits,
              coalesce(sum(case when amount_cents < 0 and pos_category = 'retail' then amount_cents else 0 end), 0)::int as retail_debits
            from house_account_transactions
            where ${sql.join(filters, sql` and `)}
            group by 1, 2 order by 1 desc, 2 desc
          `,
        );

        const payments = await rows<{
          year: number;
          month: number;
          credits: number;
          fnb_credits: number;
          retail_credits: number;
        }>(
          tx,
          sql`
            select extract(year from (paid_at at time zone ${timezone}))::int as year,
              extract(month from (paid_at at time zone ${timezone}))::int as month,
              coalesce(sum(amount_cents), 0)::int as credits,
              coalesce(sum(case when pos_category = 'fnb' then amount_cents else 0 end), 0)::int as fnb_credits,
              coalesce(sum(case when pos_category = 'retail' then amount_cents else 0 end), 0)::int as retail_credits
            from house_account_payments
            where ${sql.join(filters, sql` and `)} and cancelled_at is null
            group by 1, 2
          `,
        );

        for (const payment of payments) {
          const existing = months.find(
            (entry) =>
              Number(entry.year) === Number(payment.year) &&
              Number(entry.month) === Number(payment.month),
          );

          if (existing) {
            existing.credits = Number(existing.credits) + Number(payment.credits);
            existing.fnb_credits = Number(existing.fnb_credits) + Number(payment.fnb_credits);
            existing.retail_credits =
              Number(existing.retail_credits) + Number(payment.retail_credits);
          } else {
            months.push({
              year: Number(payment.year),
              month: Number(payment.month),
              credits: Number(payment.credits),
              debits: 0,
              fnb_credits: Number(payment.fnb_credits),
              fnb_debits: 0,
              retail_credits: Number(payment.retail_credits),
              retail_debits: 0,
            });
          }
        }

        months.sort(
          (left, right) =>
            Number(right.year) - Number(left.year) || Number(right.month) - Number(left.month),
        );

        let running = balanceCents(account);
        const allStatements = months.flatMap((monthEntry) => {
          const ending = running;
          const starting = ending - (Number(monthEntry.credits) + Number(monthEntry.debits));
          running = starting;

          if (
            (year !== null && Number(monthEntry.year) !== year) ||
            (month !== null && Number(monthEntry.month) !== month)
          ) {
            return [];
          }

          return [resource(
            "house_account_statement",
            null,
            {
              from_housekeeper: false,
              tour_operator_id: null,
              user_id: account.user_uuid,
              year: Number(monthEntry.year),
              month: Number(monthEntry.month),
              holder_email: account.customer_email,
              holder_id: account.customer_id,
              holder_name: account.holder_name,
              holder_type: account.holder_type,
              member_no: account.member_no,
              ref: account.customer_ref,
              player_type_name: account.player_type_name,
              starting_balance: money(starting),
              ending_balance: money(ending),
              credits_balance: money(monthEntry.credits),
              debits_balance: money(monthEntry.debits),
              fnb_credits_balance: money(monthEntry.fnb_credits),
              fnb_debits_balance: money(monthEntry.fnb_debits),
              retail_credits_balance: money(monthEntry.retail_credits),
              retail_debits_balance: money(monthEntry.retail_debits),
              processing_fees: 0,
            },
            { house_account: relationship("house_account", account.id) },
          )];
        });

        return collection(
          allStatements.slice(offset, offset + pageSize),
          pageMeta(page, pageSize, allStatements.length),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/house_accounts/:id/payments",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from house_account_payments
              where tenant_id = ${account.tenant_id} and house_account_id = ${params.id}
                and cancelled_at is null`,
        );
        const payments = await rows<PaymentRow>(
          tx,
          sql`select * from house_account_payments where tenant_id = ${account.tenant_id}
              and house_account_id = ${params.id} and cancelled_at is null
              order by paid_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(payments.map(paymentResource), pageMeta(page, pageSize, total?.total ?? 0));
      });
    },
  );

  app.get(
    "/partner_api/v2/house_accounts/:id/fnb_spend",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        assertFnbSupported(account);
        const timezone = await tenantTimezone(tx, account.tenant_id);

        const spent = await first<{ spent: number }>(
          tx,
          sql`select coalesce(-sum(amount_cents), 0)::int as spent from house_account_transactions
              where tenant_id = ${partner.tenantId} and house_account_id = ${params.id} and pos_category = 'fnb'
                and (${account.fnb_period_start}::date is null or occurred_at >= (${account.fnb_period_start}::timestamp at time zone ${timezone}))
                and (${account.fnb_period_end}::date is null or occurred_at < (((${account.fnb_period_end}::date + 1)::timestamp) at time zone ${timezone}))`,
        );
        const current = spent?.spent ?? 0;

        return document(
          resource(
            "house_account_fnb_spend",
            null,
            {
              holder_type: account.holder_type,
              minimum_spend: money(account.fnb_minimum_cents),
              current_spend: money(current),
              remaining_spend: money(account.fnb_minimum_cents - current),
              currency_code: account.currency_code,
              period_start_date: dateString(account.fnb_period_start),
              period_end_date: dateString(account.fnb_period_end),
              met: current >= account.fnb_minimum_cents,
              active: fnbSpendActive(account, timezone),
            },
            { house_account: relationship("house_account", account.id) },
          ),
        );
      });
    },
  );

  app.patch(
    "/partner_api/v2/house_accounts/:id/fnb_spend",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const attributes = bodyAttributes(request.body);
      const validated = validateFnbAttributes(attributes);

      return withTenant(partner.tenantId, async (tx) => {
        const existing = await getAccount(tx, partner.tenantId, params.id);

        if (!existing) {
          throw notFound("House account not found");
        }

        assertFnbSupported(existing);
        const timezone = await tenantTimezone(tx, existing.tenant_id);

        await tx.execute(
          sql`update house_accounts set
                fnb_minimum_cents = ${validated.minimumCents},
                fnb_period_start = ${validated.start},
                fnb_period_end = ${validated.end},
                updated_at = now()
              where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );
        const account = await getAccount(tx, partner.tenantId, params.id);

        if (!account) {
          throw notFound("House account not found");
        }

        const spent = await first<{ spent: number }>(
          tx,
          sql`select coalesce(-sum(amount_cents), 0)::int as spent from house_account_transactions
              where tenant_id = ${partner.tenantId} and house_account_id = ${params.id} and pos_category = 'fnb'
                and occurred_at >= (${validated.start}::timestamp at time zone ${timezone})
                and occurred_at < (((${validated.end}::date + 1)::timestamp) at time zone ${timezone})`,
        );
        const current = spent?.spent ?? 0;

        return document(
          resource(
            "house_account_fnb_spend",
            null,
            {
              holder_type: account.holder_type,
              minimum_spend: money(account.fnb_minimum_cents),
              current_spend: money(current),
              remaining_spend: money(account.fnb_minimum_cents - current),
              currency_code: account.currency_code,
              period_start_date: dateString(account.fnb_period_start),
              period_end_date: dateString(account.fnb_period_end),
              met: current >= account.fnb_minimum_cents,
              active: fnbSpendActive(account, timezone),
            },
            { house_account: relationship("house_account", account.id) },
          ),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/family_accounts",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, []);
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, params.id);
        const tenantIds = await accessibleTenantIds(tx, params.id);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from family_accounts
              where tenant_id = any(${uuidArray(tenantIds)}) and archived_at is null`,
        );
        const families = await rows<FamilyAccountRow>(
          tx,
          sql`select ${familySelect} from family_accounts fa
              where fa.tenant_id = any(${uuidArray(tenantIds)}) and fa.archived_at is null
              order by fa.name limit ${pageSize} offset ${offset}`,
        );

        return collection(
          families.map(familyResource),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/family_accounts/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        const tenantIds = await accessibleTenantIds(tx, partner.tenantId);
        const family = await first<FamilyAccountRow>(
          tx,
          sql`select ${familySelect} from family_accounts fa
              where fa.tenant_id = any(${uuidArray(tenantIds)}) and fa.id = ${params.id}`,
        );

        if (!family) {
          throw notFound("Family account not found");
        }

        return document(familyResource(family));
      });
    },
  );

  app.post(
    "/partner_api/v2/organizations/:id/family_accounts",
    { preHandler: [partnerAuthenticate] },
    async (request, reply) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      const attributes = bodyAttributes(request.body);
      const primaryCustomerId =
        relationshipId(request.body, "primary_customer") ??
        (attributes.primary_customer_id as string | undefined);
      const memberIds = Array.isArray(attributes.member_customer_ids)
        ? (attributes.member_customer_ids as string[])
        : [];
      const name = String(attributes.name ?? "").trim();

      if (!name) {
        throw new AppError(422, "UNPROCESSABLE_ENTITY", "name is required");
      }

      if (!primaryCustomerId || !z.string().uuid().safeParse(primaryCustomerId).success) {
        throw new AppError(422, "UNPROCESSABLE_ENTITY", "primary_customer_id is required");
      }

      const allMembers = [...new Set([primaryCustomerId, ...memberIds])];

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        await validateFamilyMembers(tx, partner.tenantId, allMembers, null);

        const family = await first<{ id: string }>(
          tx,
          sql`insert into family_accounts (tenant_id, name, primary_customer_id)
              values (${partner.tenantId}, ${name}, ${primaryCustomerId}) returning id`,
        );

        if (!family) {
          throw badRequest("Could not create family account");
        }

        for (const customerId of allMembers) {
          await tx.execute(
            sql`insert into family_account_members (tenant_id, family_account_id, customer_id)
                values (${partner.tenantId}, ${family.id}, ${customerId})`,
          );
          await tx.execute(
            sql`update customers set family_account_primary_customer_id = ${primaryCustomerId}, updated_at = now()
                where tenant_id = ${partner.tenantId} and id = ${customerId}`,
          );
          await tx.execute(
            sql`update house_accounts set family_account_id = ${family.id}, updated_at = now()
                where tenant_id = ${partner.tenantId} and customer_id = ${customerId}`,
          );
        }

        const created = await first<FamilyAccountRow>(
          tx,
          sql`select ${familySelect} from family_accounts fa where fa.id = ${family.id}`,
        );

        return reply.code(201).send(document(familyResource(created as FamilyAccountRow)));
      });
    },
  );

  app.patch(
    "/partner_api/v2/family_accounts/:id",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const attributes = bodyAttributes(request.body);

      if ("archived" in attributes || "archived_at" in attributes) {
        throw new AppError(422, "UNPROCESSABLE_ENTITY", "Family accounts cannot be archived");
      }

      const requestedPrimary =
        relationshipId(request.body, "primary_customer") ?? attributes.primary_customer_id;

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        const family = await first<{
          id: string;
          primary_customer_id: string;
          archived_at: Date | null;
        }>(
          tx,
          sql`select id, primary_customer_id, archived_at from family_accounts
              where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (!family) {
          throw notFound("Family account not found");
        }

        if (family.archived_at) {
          throw new AppError(422, "UNPROCESSABLE_ENTITY", "Family account is archived");
        }

        if (requestedPrimary && requestedPrimary !== family.primary_customer_id) {
          throw new AppError(
            422,
            "UNPROCESSABLE_ENTITY",
            "primary_customer_id cannot be changed",
          );
        }

        const name =
          attributes.name === undefined ? null : String(attributes.name ?? "").trim();

        if (name === "") {
          throw new AppError(422, "UNPROCESSABLE_ENTITY", "name cannot be blank");
        }

        await tx.execute(
          sql`update family_accounts set
                name = ${name ?? sql`name`},
                updated_at = now()
              where tenant_id = ${partner.tenantId} and id = ${params.id}`,
        );

        if (Array.isArray(attributes.member_customer_ids)) {
          const requestedMembers = [
            ...new Set([
              family.primary_customer_id,
              ...(attributes.member_customer_ids as string[]),
            ]),
          ];

          if (!requestedMembers.includes(family.primary_customer_id)) {
            throw new AppError(
              422,
              "UNPROCESSABLE_ENTITY",
              "The primary customer is always a member",
            );
          }

          await validateFamilyMembers(
            tx,
            partner.tenantId,
            requestedMembers,
            params.id,
          );

          const currentMembers = await rows<{ customer_id: string }>(
            tx,
            sql`select customer_id from family_account_members
                where tenant_id = ${partner.tenantId} and family_account_id = ${params.id}`,
          );
          const current = new Set(currentMembers.map((member) => member.customer_id));
          const requested = new Set(requestedMembers);
          const removed = [...current].filter((id) => !requested.has(id));
          const added = requestedMembers.filter((id) => !current.has(id));

          if (removed.length > 0) {
            await tx.execute(
              sql`delete from family_account_members
                  where tenant_id = ${partner.tenantId} and family_account_id = ${params.id}
                    and customer_id = any(${uuidArray(removed)})`,
            );
            await tx.execute(
              sql`update house_accounts set family_account_id = null, updated_at = now()
                  where tenant_id = ${partner.tenantId} and customer_id = any(${uuidArray(removed)})`,
            );
            await tx.execute(
              sql`update customers set family_account_primary_customer_id = null, updated_at = now()
                  where tenant_id = ${partner.tenantId} and id = any(${uuidArray(removed)})`,
            );
          }

          for (const customerId of added) {
            await tx.execute(
              sql`insert into family_account_members (tenant_id, family_account_id, customer_id)
                  values (${partner.tenantId}, ${params.id}, ${customerId})`,
            );
            await tx.execute(
              sql`update customers set family_account_primary_customer_id = ${family.primary_customer_id},
                    updated_at = now()
                  where tenant_id = ${partner.tenantId} and id = ${customerId}`,
            );
            await tx.execute(
              sql`update house_accounts set family_account_id = ${params.id}, updated_at = now()
                  where tenant_id = ${partner.tenantId} and customer_id = ${customerId}`,
            );
          }
        }

        const updated = await first<FamilyAccountRow>(
          tx,
          sql`select ${familySelect} from family_accounts fa where fa.id = ${params.id}`,
        );

        return document(familyResource(updated as FamilyAccountRow));
      });
    },
  );

  app.get(
    "/partner_api/v2/family_accounts/:id/balance",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        const accounts = await familyAccountsForMembers(tx, partner.tenantId, params.id);

        if (accounts.length === 0) {
          throw notFound("Family account not found");
        }

        const current = accounts.reduce((sum, account) => sum + balanceCents(account), 0);
        const creditLimit = accounts.reduce(
          (sum, account) => sum + Number(account.credit_limit_cents),
          0,
        );

        return document(
          resource(
            "family_account_balance",
            null,
            {
              currency_code: accounts[0]?.currency_code ?? "SAR",
              credit_limit: money(creditLimit),
              current_balance: money(current),
              available_credit: creditLimit === 0 ? null : money(creditLimit + current),
              members: accounts.map((account) => ({
                house_account_id: account.id,
                customer_id: account.customer_id,
                current_balance: money(balanceCents(account)),
                credit_limit: money(account.credit_limit_cents),
              })),
            },
            { family_account: relationship("family_account", params.id) },
          ),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/family_accounts/:familyId/transactions",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z
        .object({ id: z.string().uuid(), familyId: z.string().uuid() })
        .parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, [
        "occurred_from",
        "occurred_to",
        "pos_category",
        "house_account_id",
      ]);
      const occurredFrom = queryValue(request, "filter[occurred_from]");
      const occurredTo = queryValue(request, "filter[occurred_to]");
      const posCategory = queryValue(request, "filter[pos_category]");
      const houseAccountId = queryValue(request, "filter[house_account_id]");
      const { page, pageSize, offset } = pagination(request);

      for (const value of [occurredFrom, occurredTo]) {
        if (value && !isFnbDate(value)) {
          throw badRequest("Dates must use ISO 8601 format: YYYY-MM-DD");
        }
      }

      if (posCategory && posCategory !== "retail" && posCategory !== "fnb") {
        throw badRequest("filter[pos_category] must be retail or fnb");
      }

      if (houseAccountId && !z.string().uuid().safeParse(houseAccountId).success) {
        throw badRequest("filter[house_account_id] must be a valid UUID");
      }

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        const accounts = await familyAccountsForMembers(tx, partner.tenantId, params.familyId);
        const ids = accounts.map((account) => account.id);

        if (ids.length === 0) {
          throw notFound("Family account not found");
        }

        const timezone = await tenantTimezone(tx, accounts[0]?.tenant_id ?? partner.tenantId);
        const accountById = new Map(accounts.map((account) => [account.id, account]));
        const accountTenantIds = [...new Set(accounts.map((account) => account.tenant_id))];
        const filters = [
          sql`t.tenant_id = any(${uuidArray(accountTenantIds)})`,
          sql`t.house_account_id = any(${uuidArray(ids)})`,
          sql`t.occurred_at >= now() - interval '24 months'`,
        ];

        if (occurredFrom) {
          filters.push(
            sql`t.occurred_at >= (${occurredFrom}::timestamp at time zone ${timezone})`,
          );
        }

        if (occurredTo) {
          filters.push(
            sql`t.occurred_at < ((${occurredTo}::date + 1)::timestamp at time zone ${timezone})`,
          );
        }

        if (posCategory) {
          filters.push(sql`t.pos_category = ${posCategory}`);
        }

        if (houseAccountId) {
          filters.push(sql`t.house_account_id = ${houseAccountId}`);
        }

        const where = sql.join(filters, sql` and `);
        const total = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from house_account_transactions t where ${where}`,
        );
        const transactions = await rows<TransactionRow>(
          tx,
          sql`select t.* from house_account_transactions t
              where ${where} order by t.occurred_at desc limit ${pageSize} offset ${offset}`,
        );

        return collection(
          transactions.map((row) => {
            const account = accountById.get(row.house_account_id);
            return familyTransactionResource(
              row,
              params.familyId,
              account?.customer_id ?? null,
              account?.currency_code ?? "SAR",
            );
          }),
          pageMeta(page, pageSize, total?.total ?? 0),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/family_accounts/:id/payments",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertKnownFilters(request, []);
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        const accounts = await familyAccountsForMembers(tx, partner.tenantId, params.id);
        const ids = accounts.map((account) => account.id);
        const currency = accounts[0]?.currency_code ?? "SAR";

        if (ids.length === 0) {
          throw notFound("Family account not found");
        }

        const accountTenantIds = [...new Set(accounts.map((account) => account.tenant_id))];
        const payments = await rows<PaymentRow>(
          tx,
          sql`select * from house_account_payments
              where tenant_id = any(${uuidArray(accountTenantIds)})
                and house_account_id = any(${uuidArray(ids)})
                and cancelled_at is null
              order by paid_at desc, created_at desc`,
        );

        const groups = new Map<string, PaymentRow[]>();
        for (const payment of payments) {
          const key = payment.family_payment_id ?? payment.id;
          const group = groups.get(key);
          if (group) {
            group.push(payment);
          } else {
            groups.set(key, [payment]);
          }
        }

        const grouped = [...groups.values()];
        const pageRows = grouped.slice(offset, offset + pageSize);

        return collection(
          pageRows.map((group) => {
            const row = group[0] as PaymentRow;
            const isFamily = group.some((entry) => entry.is_family_account_payment) ||
              row.family_payment_id !== null;

            return resource(
              "family_account_payment",
              row.family_payment_id ?? row.id,
              {
                amount: money(
                  group.reduce((sum, entry) => sum + Number(entry.amount_cents), 0),
                ),
                cancelled_at: timestampString(row.cancelled_at),
                created_at: timestampString(row.created_at),
                currency_code: currency,
                failed_at: null,
                paid_at: timestampString(row.paid_at),
                source: isFamily ? "family_account" : "house_account",
                state: row.state,
                automatic: row.automatic,
                is_family_account_payment: isFamily,
                lines: group.map((entry) => ({
                  house_account_id: entry.house_account_id,
                  amount: money(entry.amount_cents),
                })),
              },
              {
                family_account: relationship("family_account", params.id),
                ...(isFamily
                  ? {}
                  : { house_account: relationship("house_account", row.house_account_id) }),
              },
            );
          }),
          pageMeta(page, pageSize, grouped.length),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/family_accounts/:id/statements",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertKnownFilters(request, ["year", "month"]);
      const yearValue = queryValue(request, "filter[year]");
      const monthValue = queryValue(request, "filter[month]");
      const { page, pageSize, offset } = pagination(request);
      const year = yearValue === undefined ? null : Number(yearValue);
      const month = monthValue === undefined ? null : Number(monthValue);

      if ((year === null) !== (month === null)) {
        throw badRequest("filter[year] and filter[month] must be provided together");
      }

      if (year !== null && (!Number.isInteger(year) || year < 1970)) {
        throw badRequest("filter[year] must be an integer greater than or equal to 1970");
      }

      if (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) {
        throw badRequest("filter[month] must be an integer from 1 through 12");
      }

      return withTenant(partner.tenantId, async (tx) => {
        await assertFamilyAccountsEnabled(tx, partner.tenantId);
        const accounts = await familyAccountsForMembers(tx, partner.tenantId, params.id);

        if (accounts.length === 0) {
          throw notFound("Family account not found");
        }

        const timezone = await tenantTimezone(tx, accounts[0]?.tenant_id ?? partner.tenantId);
        const accountTenantIds = [...new Set(accounts.map((account) => account.tenant_id))];
        const monthFormatter = new Intl.DateTimeFormat("en-CA", {
          timeZone: timezone,
          year: "numeric",
          month: "2-digit",
        });
        const ids = accounts.map((account) => account.id);
        const transactions = await rows<{
          house_account_id: string;
          amount_cents: number;
          occurred_at: Date;
        }>(
          tx,
          sql`select house_account_id, amount_cents, occurred_at
              from house_account_transactions
              where tenant_id = any(${uuidArray(accountTenantIds)})
                and house_account_id = any(${uuidArray(ids)})`,
        );
        const payments = await rows<{
          house_account_id: string;
          amount_cents: number;
          paid_at: Date;
        }>(
          tx,
          sql`select house_account_id, amount_cents, paid_at
              from house_account_payments
              where tenant_id = any(${uuidArray(accountTenantIds)})
                and house_account_id = any(${uuidArray(ids)})
                and cancelled_at is null`,
        );

        const monthly = new Map<
          string,
          Map<string, { credits: number; debits: number; net: number }>
        >();

        const addActivity = (
          houseAccountId: string,
          occurredAt: Date,
          amountCents: number,
        ): void => {
          const key = monthFormatter.format(new Date(occurredAt));
          const accountsMap = monthly.get(key) ?? new Map();
          const entry = accountsMap.get(houseAccountId) ?? { credits: 0, debits: 0, net: 0 };
          const amount = Number(amountCents);

          if (amount >= 0) {
            entry.credits += amount;
          } else {
            entry.debits += -amount;
          }

          entry.net += amount;
          accountsMap.set(houseAccountId, entry);
          monthly.set(key, accountsMap);
        };

        for (const transaction of transactions) {
          addActivity(transaction.house_account_id, transaction.occurred_at, transaction.amount_cents);
        }

        for (const payment of payments) {
          addActivity(payment.house_account_id, payment.paid_at, payment.amount_cents);
        }

        const balances = new Map(
          accounts.map((account) => [account.id, balanceCents(account)] as const),
        );
        const keys = [...monthly.keys()].sort().reverse();
        const filterKey =
          year !== null && month !== null
            ? `${year}-${String(month).padStart(2, "0")}`
            : null;
        const allStatements: Record<string, unknown>[] = [];

        for (const key of keys) {
          const monthActivity = monthly.get(key) ?? new Map();
          let totalStarting = 0;
          let totalEnding = 0;
          const members = accounts.map((account) => {
            const entry = monthActivity.get(account.id) ?? { credits: 0, debits: 0, net: 0 };
            const current = balances.get(account.id) ?? 0;
            const ending = current;
            const starting = ending - entry.net;
            balances.set(account.id, starting);
            totalStarting += starting;
            totalEnding += ending;

            return {
              house_account_id: account.id,
              starting_balance: money(starting),
              ending_balance: money(ending),
            };
          });

          if (filterKey !== null && key !== filterKey) {
            continue;
          }

          const [statementYear, statementMonth] = key.split("-").map(Number);

          allStatements.push(
            resource(
              "family_account_statement",
              null,
              {
                year: statementYear,
                month: statementMonth,
                currency_code: accounts[0]?.currency_code ?? "SAR",
                starting_balance: money(totalStarting),
                ending_balance: money(totalEnding),
                members,
              },
              { family_account: relationship("family_account", params.id) },
            ),
          );
        }

        return collection(
          allStatements.slice(offset, offset + pageSize),
          pageMeta(page, pageSize, allStatements.length),
        );
      });
    },
  );

  app.get(
    "/partner_api/v2/organizations/:id/aging_report",
    { preHandler: [partnerAuthenticate] },
    async (request) => {
      const partner = partnerOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      assertOrganization(request, params.id);
      assertKnownFilters(request, ["cut_off_date", "type"]);
      const cutOffParam = queryValue(request, "filter[cut_off_date]");
      const holderType = queryValue(request, "filter[type]");
      const sortParam = queryValue(request, "sort") ?? "total";
      const sortDescending = sortParam.startsWith("-");
      const sortKey = sortDescending ? sortParam.slice(1) : sortParam;
      const sortFields: Record<string, string> = {
        total: "total",
        last_30: "last_30",
        over_30: "over_30",
        over_60: "over_60",
        over_90: "over_90",
        over_120: "over_120",
      };
      const sortField = sortFields[sortKey] ?? "total";
      const { page, pageSize, offset } = pagination(request);

      return withTenant(partner.tenantId, async (tx) => {
        const tenant = await first<{
          settings: Record<string, unknown> | null;
          organization_type: string;
          timezone: string;
        }>(
          tx,
          sql`select settings, organization_type, timezone from tenants where id = ${partner.tenantId}`,
        );

        const timezone =
          tenant?.timezone && isValidTimeZone(tenant.timezone)
            ? tenant.timezone
            : "Asia/Riyadh";
        const today = todayInTimezone(timezone);
        const cutOffDate = cutOffParam ?? addDays(today, -1);

        if (!isFnbDate(cutOffDate)) {
          throw badRequest("Invalid cut_off_date format.");
        }

        if (cutOffDate >= today) {
          throw badRequest("cut_off_date must be before today's date.");
        }

        if (tenant?.organization_type === "management_company") {
          throw badRequest("Organization must be a club.");
        }

        if (tenant?.settings?.agingReportEnabled === false) {
          throw new AppError(
            503,
            "SERVICE_UNAVAILABLE",
            "We're making improvements to this endpoint. It will be back up soon.",
          );
        }

        const normalizedHolderType = holderType?.trim().toLowerCase();
        const holderTypeFilter =
          normalizedHolderType === "all"
            ? null
            : normalizedHolderType === "customership" || normalizedHolderType === "customer"
              ? "customer"
              : normalizedHolderType === "reseller" ||
                  normalizedHolderType === "tour_operator"
                ? "tour_operator"
                : (holderType ?? null);
        const accountFilters = [
          sql`ha.tenant_id = ${partner.tenantId}`,
          sql`ha.archived_at is null`,
        ];

        if (holderTypeFilter) {
          accountFilters.push(sql`ha.holder_type = ${holderTypeFilter}`);
        }

        const accounts = await rows<{
          id: string;
          customer_id: string | null;
          customer_ref: string | null;
          holder_name: string;
          holder_type: string;
          pos_account_id: string | null;
          credit_limit_cents: number;
          member_no: string | null;
        }>(
          tx,
          sql`
            select ha.id, c.id as customer_id, c.ref as customer_ref,
              ha.holder_name, ha.holder_type, ha.pos_account_id,
              ha.credit_limit_cents, c.member_no
            from house_accounts ha
            left join customers c on c.id = ha.customer_id
            where ${sql.join(accountFilters, sql` and `)}
          `,
        );

        const allAccounts = await first<{ total: number }>(
          tx,
          sql`select count(*)::int as total from house_accounts
              where tenant_id = ${partner.tenantId} and archived_at is null`,
        );

        if ((allAccounts?.total ?? 0) === 0) {
          throw badRequest("No v2 house accounts found for this club");
        }
        const groupKeyFor = (account: (typeof accounts)[number]) =>
          account.customer_id ?? account.id;
        const groups = new Map<
          string,
          (typeof accounts)[number] & { account_ids: string[] }
        >();
        const groupByAccount = new Map<string, string>();

        for (const account of accounts) {
          const key = groupKeyFor(account);
          groupByAccount.set(account.id, key);
          const existing = groups.get(key);

          if (existing) {
            existing.credit_limit_cents += Number(account.credit_limit_cents);
            existing.account_ids.push(account.id);
          } else {
            groups.set(key, {
              ...account,
              credit_limit_cents: Number(account.credit_limit_cents),
              account_ids: [account.id],
            });
          }
        }

        const entries = await rows<{
          house_account_id: string;
          amount_cents: number;
          age_days: number;
        }>(
          tx,
          sql`
            select t.house_account_id, t.amount_cents,
              (${cutOffDate}::date - (t.occurred_at at time zone (${timezone})::text)::date)::int
                as age_days
            from house_account_transactions t
            join house_accounts ha on ha.id = t.house_account_id
            where t.tenant_id = ${partner.tenantId} and t.amount_cents < 0
              and ha.archived_at is null
              and (t.occurred_at at time zone (${timezone})::text)::date <= ${cutOffDate}::date
          `,
        );
        const payments = await rows<{ house_account_id: string; amount_cents: number }>(
          tx,
          sql`
            select p.house_account_id, p.amount_cents
            from house_account_payments p
            join house_accounts ha on ha.id = p.house_account_id
            where p.tenant_id = ${partner.tenantId} and p.cancelled_at is null
              and ha.archived_at is null
              and (p.paid_at at time zone (${timezone})::text)::date <= ${cutOffDate}::date
          `,
        );

        const chargesByAccount = new Map<
          string,
          { total: number; last30: number; over30: number; over60: number; over90: number; over120: number }
        >();

        for (const entry of entries) {
          const key = groupByAccount.get(entry.house_account_id) ?? entry.house_account_id;
          const value = chargesByAccount.get(key) ?? {
            total: 0,
            last30: 0,
            over30: 0,
            over60: 0,
            over90: 0,
            over120: 0,
          };
          const amount = -Number(entry.amount_cents);
          const days = Number(entry.age_days);
          value.total += amount;
          if (days <= 30) value.last30 += amount;
          else if (days <= 60) value.over30 += amount;
          else if (days <= 90) value.over60 += amount;
          else if (days <= 120) value.over90 += amount;
          else value.over120 += amount;
          chargesByAccount.set(key, value);
        }

        const depositsByAccount = new Map<string, number>();
        for (const payment of payments) {
          const key = groupByAccount.get(payment.house_account_id) ?? payment.house_account_id;
          depositsByAccount.set(
            key,
            (depositsByAccount.get(key) ?? 0) + Number(payment.amount_cents),
          );
        }

        const data = [...groups.entries()].map(([key, account]) => {
          const charges = chargesByAccount.get(key) ?? {
            total: 0,
            last30: 0,
            over30: 0,
            over60: 0,
            over90: 0,
            over120: 0,
          };
          const deposit = depositsByAccount.get(key) ?? 0;
          const holderTypeLabel =
            account.holder_type === "customer"
              ? "Customership"
              : account.holder_type === "tour_operator"
                ? "Reseller"
                : account.holder_type;

          return resource(
            "aging_report_entry",
            account.customer_id ?? account.id,
            {
              ref: account.customer_ref ?? account.id,
              holder_name: account.holder_name,
              holder_type: holderTypeLabel,
              holder_retail_id: account.pos_account_id,
              member_no: account.member_no,
              total: money(charges.total),
              deposit: money(deposit),
              owing: money(Math.max(0, charges.total - deposit)),
              last_30: money(charges.last30),
              over_30: money(charges.over30),
              over_60: money(charges.over60),
              over_90: money(charges.over90),
              over_120: money(charges.over120),
              credit_limit: money(account.credit_limit_cents),
            },
            { organization: relationship("organization", partner.tenantId) },
          );
        });

        const sorted = [...data].sort((left, right) => {
          const leftValue = Number(
            (left as { attributes: Record<string, unknown> }).attributes[sortField] ?? 0,
          );
          const rightValue = Number(
            (right as { attributes: Record<string, unknown> }).attributes[sortField] ?? 0,
          );
          return sortDescending ? rightValue - leftValue : leftValue - rightValue;
        });

        return collection(
          sorted.slice(offset, offset + pageSize),
          pageMeta(page, pageSize, sorted.length),
        );
      });
    },
  );
}
