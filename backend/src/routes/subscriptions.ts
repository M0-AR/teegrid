import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant, type Tx } from "../db/client.js";
import { writeAudit } from "../lib/audit.js";
import { badRequest, notFound } from "../lib/errors.js";
import { enqueueOutbox } from "../lib/outbox.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const statuses = ["trialing", "active", "past_due", "paused", "cancelled", "expired"] as const;
const intervals = ["month", "year", "one_time"] as const;

const listQuery = z.object({
  customerId: z.string().uuid().optional(),
  status: z.enum(statuses).optional(),
});

const createBody = z.object({
  customerId: z.string().uuid(),
  planName: z.string().min(1).max(120),
  planCode: z.string().max(60).nullable().optional(),
  status: z.enum(statuses).default("active"),
  startsOn: z.string().regex(datePattern),
  endsOn: z.string().regex(datePattern).nullable().optional(),
  trialEndsOn: z.string().regex(datePattern).nullable().optional(),
  nextBillingOn: z.string().regex(datePattern).nullable().optional(),
  priceCents: z.number().int().min(0).default(0),
  currency: z.string().min(3).max(3).default("SAR"),
  billingInterval: z.enum(intervals).default("month"),
  cancelAtPeriodEnd: z.boolean().default(false),
  entitlements: z.record(z.string(), z.unknown()).default({}),
});

const patchBody = z.object({
  status: z.enum(statuses).optional(),
  endsOn: z.string().regex(datePattern).nullable().optional(),
  nextBillingOn: z.string().regex(datePattern).nullable().optional(),
  trialEndsOn: z.string().regex(datePattern).nullable().optional(),
  cancelAtPeriodEnd: z.boolean().optional(),
  entitlements: z.record(z.string(), z.unknown()).optional(),
});

const runBillingBody = z.object({
  asOf: z.string().regex(datePattern).optional(),
});

const payBody = z.object({
  paymentReference: z.string().max(120).nullable().optional(),
});

type SubscriptionRow = {
  id: string;
  customer_id: string;
  plan_name: string;
  plan_code: string | null;
  status: string;
  starts_on: string;
  ends_on: string | null;
  trial_ends_on: string | null;
  next_billing_on: string | null;
  price_cents: number;
  currency: string;
  billing_interval: string;
  cancel_at_period_end: boolean;
  entitlements: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
};

function advancePeriod(date: string, interval: string): string | null {
  if (interval === "one_time") {
    return null;
  }

  const value = new Date(`${date}T12:00:00Z`);

  if (interval === "year") {
    value.setUTCFullYear(value.getUTCFullYear() + 1);
  } else {
    value.setUTCMonth(value.getUTCMonth() + 1);
  }

  return value.toISOString().slice(0, 10);
}

async function resolveEntitlements(
  tx: Tx,
  tenantId: string,
  customerId: string,
  asOf: string,
): Promise<Record<string, unknown>> {
  const subscriptions = (await tx.execute(sql`
    select entitlements
    from subscriptions
    where tenant_id = ${tenantId} and customer_id = ${customerId}
      and status in ('trialing', 'active')
      and starts_on <= ${asOf}::date
      and (ends_on is null or ends_on >= ${asOf}::date)
    order by starts_on desc, created_at desc
  `)) as unknown as { entitlements: Record<string, unknown> | null }[];

  const resolved: Record<string, unknown> = {};

  for (const subscription of subscriptions.reverse()) {
    Object.assign(resolved, subscription.entitlements ?? {});
  }

  return resolved;
}

export async function subscriptionRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/subscriptions", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      const filters = [sql`tenant_id = ${auth.tenantId}`];

      if (query.customerId) filters.push(sql`customer_id = ${query.customerId}`);
      if (query.status) filters.push(sql`status = ${query.status}`);

      const subscriptions = (await tx.execute(sql`
        select id, customer_id, plan_name, plan_code, status, starts_on, ends_on,
          trial_ends_on, next_billing_on, price_cents, currency, billing_interval,
          cancel_at_period_end, entitlements, created_at, updated_at
        from subscriptions
        where ${sql.join(filters, sql` and `)}
        order by starts_on desc, created_at desc
      `)) as unknown as SubscriptionRow[];

      return { subscriptions };
    });
  });

  app.get(
    "/api/customers/:id/entitlements",
    { preHandler: [authenticate] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const query = z.object({ asOf: z.string().regex(datePattern).optional() }).parse(request.query);
      const asOf = query.asOf ?? new Date().toISOString().slice(0, 10);

      return withTenant(auth.tenantId, async (tx) => {
        const customer = (await tx.execute(sql`
          select id from customers
          where tenant_id = ${auth.tenantId} and id = ${params.id} and archived_at is null
        `)) as unknown as { id: string }[];

        if (customer.length === 0) {
          throw notFound("Customer not found");
        }

        return {
          customer_id: params.id,
          as_of: asOf,
          entitlements: await resolveEntitlements(tx, auth.tenantId, params.id, asOf),
        };
      });
    },
  );

  app.post(
    "/api/subscriptions",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = createBody.parse(request.body);

      if (body.endsOn && body.endsOn < body.startsOn) {
        throw badRequest("endsOn must be at or after startsOn");
      }

      if (body.trialEndsOn && body.trialEndsOn < body.startsOn) {
        throw badRequest("trialEndsOn must be at or after startsOn");
      }

      return withTenant(auth.tenantId, async (tx) => {
        const customer = (await tx.execute(sql`
          select id from customers
          where tenant_id = ${auth.tenantId} and id = ${body.customerId} and archived_at is null
        `)) as unknown as { id: string }[];

        if (customer.length === 0) {
          throw notFound("Customer not found");
        }

        const computedNext =
          body.nextBillingOn ??
          (body.billingInterval === "one_time"
            ? null
            : advancePeriod(body.startsOn, body.billingInterval));

        const inserted = (await tx.execute(sql`
          insert into subscriptions (
            tenant_id, customer_id, plan_name, plan_code, status, starts_on, ends_on,
            trial_ends_on, next_billing_on, price_cents, currency, billing_interval,
            cancel_at_period_end, entitlements
          ) values (
            ${auth.tenantId}, ${body.customerId}, ${body.planName}, ${body.planCode ?? null},
            ${body.status}, ${body.startsOn}::date, ${body.endsOn ?? null}::date,
            ${body.trialEndsOn ?? null}::date, ${computedNext}::date, ${body.priceCents},
            ${body.currency.toUpperCase()}, ${body.billingInterval},
            ${body.cancelAtPeriodEnd}, ${JSON.stringify(body.entitlements)}::jsonb
          )
          returning *
        `)) as unknown as SubscriptionRow[];
        const subscription = inserted[0];

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "subscription.create",
          entityType: "subscription",
          entityId: String(subscription?.id ?? ""),
          after: subscription ?? null,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send({ subscription });
      });
    },
  );

  app.patch(
    "/api/subscriptions/:id",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = patchBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const existing = (await tx.execute(sql`
          select * from subscriptions where tenant_id = ${auth.tenantId} and id = ${params.id}
        `)) as unknown as SubscriptionRow[];

        if (existing.length === 0) {
          throw notFound("Subscription not found");
        }

        const updated = (await tx.execute(sql`
          update subscriptions set
            status = ${body.status ?? sql`status`},
            ends_on = ${body.endsOn === undefined ? sql`ends_on` : sql`${body.endsOn}::date`},
            next_billing_on = ${
              body.nextBillingOn === undefined
                ? sql`next_billing_on`
                : sql`${body.nextBillingOn}::date`
            },
            trial_ends_on = ${
              body.trialEndsOn === undefined
                ? sql`trial_ends_on`
                : sql`${body.trialEndsOn}::date`
            },
            cancel_at_period_end = coalesce(${body.cancelAtPeriodEnd ?? null}, cancel_at_period_end),
            cancelled_at = case
              when ${body.status ?? null} = 'cancelled' then coalesce(cancelled_at, now())
              else cancelled_at
            end,
            ended_at = case
              when ${body.status ?? null} in ('cancelled', 'expired') then coalesce(ended_at, now())
              else ended_at
            end,
            entitlements = ${
              body.entitlements === undefined
                ? sql`entitlements`
                : sql`${JSON.stringify(body.entitlements)}::jsonb`
            },
            updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          returning *
        `)) as unknown as SubscriptionRow[];

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "subscription.update",
          entityType: "subscription",
          entityId: params.id,
          before: existing[0] ?? null,
          after: updated[0] ?? null,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { subscription: updated[0] };
      });
    },
  );

  app.get(
    "/api/subscriptions/:id/invoices",
    { preHandler: [authenticate] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const invoices = (await tx.execute(sql`
          select id, subscription_id, customer_id, invoice_number, period_start,
            period_end, due_on, amount_cents, currency, status, line_items,
            issued_at, paid_at, payment_reference, created_at, updated_at
          from subscription_invoices
          where tenant_id = ${auth.tenantId} and subscription_id = ${params.id}
          order by issued_at desc
        `)) as unknown as Record<string, unknown>[];

        return { invoices };
      });
    },
  );

  app.post(
    "/api/subscriptions/run-billing",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const body = runBillingBody.parse(request.body ?? {});
      const asOf = body.asOf ?? new Date().toISOString().slice(0, 10);

      return withTenant(auth.tenantId, async (tx) => {
        const due = (await tx.execute(sql`
          select id, customer_id, plan_name, price_cents, currency,
            billing_interval, next_billing_on
          from subscriptions
          where tenant_id = ${auth.tenantId}
            and status = 'active'
            and next_billing_on is not null
            and next_billing_on <= ${asOf}::date
            and (trial_ends_on is null or trial_ends_on < ${asOf}::date)
            and (ends_on is null or ends_on >= ${asOf}::date)
          order by next_billing_on
          for update skip locked
        `)) as unknown as {
          id: string;
          customer_id: string;
          plan_name: string;
          price_cents: number;
          currency: string;
          billing_interval: string;
          next_billing_on: string;
        }[];

        const invoices: Record<string, unknown>[] = [];

        for (const subscription of due) {
          const periodStart = subscription.next_billing_on;
          const periodEnd = advancePeriod(periodStart, subscription.billing_interval);

          if (!periodEnd) {
            continue;
          }

          const inserted = (await tx.execute(sql`
            insert into subscription_invoices (
              tenant_id, subscription_id, customer_id, invoice_number,
              period_start, period_end, due_on, amount_cents, currency, line_items
            ) values (
              ${auth.tenantId}, ${subscription.id}, ${subscription.customer_id},
              'INV-' || to_char(now(), 'YYYYMMDD') || '-' ||
                upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
              ${periodStart}::date, ${periodEnd}::date, ${periodStart}::date,
              ${subscription.price_cents}, ${subscription.currency},
              ${JSON.stringify([{ description: subscription.plan_name, amount_cents: subscription.price_cents }])}::jsonb
            )
            returning *
          `)) as unknown as { id: string }[];
          const invoice = inserted[0];

          if (!invoice) {
            continue;
          }

          await tx.execute(sql`
            update subscriptions
            set next_billing_on = ${periodEnd}::date, updated_at = now()
            where tenant_id = ${auth.tenantId} and id = ${subscription.id}
          `);

          await enqueueOutbox(tx, {
            tenantId: auth.tenantId,
            eventType: "subscription.invoice_issued",
            aggregateType: "subscription_invoice",
            aggregateId: invoice.id,
            payload: { subscription_id: subscription.id },
          });

          invoices.push(invoice);
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "subscription.billing_run",
          entityType: "subscription_invoice",
          entityId: null,
          after: { as_of: asOf, invoice_count: invoices.length },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { as_of: asOf, invoices };
      });
    },
  );

  app.patch(
    "/api/subscription-invoices/:id/pay",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = payBody.parse(request.body ?? {});

      return withTenant(auth.tenantId, async (tx) => {
        const updated = (await tx.execute(sql`
          update subscription_invoices
          set status = 'paid', paid_at = now(), payment_reference = ${body.paymentReference ?? null},
              updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id} and status = 'open'
          returning *
        `)) as unknown as Record<string, unknown>[];

        if (updated.length === 0) {
          throw notFound("Open invoice not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "subscription_invoice.pay",
          entityType: "subscription_invoice",
          entityId: params.id,
          after: updated[0] ?? null,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { invoice: updated[0] };
      });
    },
  );
}
