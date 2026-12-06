import { and, count, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../db/client.js";
import { bookings, customers, teeSlots } from "../db/schema.js";
import { writeAudit } from "../lib/audit.js";
import { notFound } from "../lib/errors.js";
import { booleanQuery } from "../lib/query.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const listQuery = z.object({
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  includeArchived: booleanQuery,
});

const createBody = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  email: z.string().email().nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  memberNo: z.string().max(40).nullable().optional(),
  tags: z.array(z.string().max(40)).max(20).default([]),
  notes: z.string().max(2000).nullable().optional(),
  marketingConsent: z.boolean().default(false),
});

const patchBody = createBody.partial();

export async function customerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/customers", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      const filters = [eq(customers.tenantId, auth.tenantId)];

      if (!query.includeArchived) {
        filters.push(isNull(customers.archivedAt));
      }

      if (query.q) {
        const term = `%${query.q}%`;
        filters.push(
          or(
            ilike(customers.firstName, term),
            ilike(customers.lastName, term),
            ilike(customers.email, term),
            ilike(customers.phone, term),
            ilike(customers.ref, term),
          ) as ReturnType<typeof eq>,
        );
      }

      const rows = await tx
        .select({
          id: customers.id,
          ref: customers.ref,
          firstName: customers.firstName,
          lastName: customers.lastName,
          email: customers.email,
          phone: customers.phone,
          memberNo: customers.memberNo,
          tags: customers.tags,
          marketingConsent: customers.marketingConsent,
          archivedAt: customers.archivedAt,
          createdAt: customers.createdAt,
          rounds: sql<number>`(
            select count(*)::int from bookings b where b.customer_id = ${sql.raw('"customers"."id"')}
              and b.status in ('confirmed', 'checked_in')
          )`,
          lifetimeCents: sql<number>`(
            select coalesce(sum(b.total_cents), 0)::int from bookings b
              where b.customer_id = ${sql.raw('"customers"."id"')} and b.status in ('confirmed', 'checked_in')
          )`,
        })
        .from(customers)
        .where(and(...filters))
        .orderBy(desc(customers.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);

      const [totalRow] = await tx
        .select({ total: count() })
        .from(customers)
        .where(and(...filters));

      return {
        customers: rows,
        total: Number(totalRow?.total ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  });

  app.get("/api/customers/:id", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);

    return withTenant(auth.tenantId, async (tx) => {
      const [customer] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.tenantId, auth.tenantId), eq(customers.id, params.id)))
        .limit(1);

      if (!customer) {
        throw notFound("Customer not found");
      }

      const history = await tx
        .select({
          id: bookings.id,
          ref: bookings.bookingRef,
          status: bookings.status,
          totalCents: bookings.totalCents,
          playDate: teeSlots.playDate,
          startTime: teeSlots.startTime,
        })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .where(and(eq(bookings.tenantId, auth.tenantId), eq(bookings.customerId, customer.id)))
        .orderBy(desc(teeSlots.playDate), desc(teeSlots.startTime))
        .limit(20);

      const lifetimeCents = history.reduce((sum, booking) => sum + booking.totalCents, 0);

      return { ...customer, history, lifetimeCents };
    });
  });

  app.post(
    "/api/customers",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = createBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [customer] = await tx
          .insert(customers)
          .values({
            tenantId: auth.tenantId,
            firstName: body.firstName,
            lastName: body.lastName,
            email: body.email ?? null,
            phone: body.phone ?? null,
            memberNo: body.memberNo ?? null,
            tags: body.tags,
            notes: body.notes ?? null,
            marketingConsent: body.marketingConsent,
          })
          .returning();

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "customer.create",
          entityType: "customer",
          entityId: customer.id,
          after: { ref: customer.ref, name: `${customer.firstName} ${customer.lastName}` },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send(customer);
      });
    },
  );

  app.patch(
    "/api/customers/:id",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = patchBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.tenantId, auth.tenantId), eq(customers.id, params.id)))
          .limit(1);

        if (!existing) {
          throw notFound("Customer not found");
        }

        const [updated] = await tx
          .update(customers)
          .set({
            ...(body.firstName !== undefined ? { firstName: body.firstName } : {}),
            ...(body.lastName !== undefined ? { lastName: body.lastName } : {}),
            ...(body.email !== undefined ? { email: body.email } : {}),
            ...(body.phone !== undefined ? { phone: body.phone } : {}),
            ...(body.memberNo !== undefined ? { memberNo: body.memberNo } : {}),
            ...(body.tags !== undefined ? { tags: body.tags } : {}),
            ...(body.notes !== undefined ? { notes: body.notes } : {}),
            ...(body.marketingConsent !== undefined
              ? { marketingConsent: body.marketingConsent }
              : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(customers.tenantId, auth.tenantId), eq(customers.id, params.id)))
          .returning();

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "customer.update",
          entityType: "customer",
          entityId: params.id,
          before: { firstName: existing.firstName, lastName: existing.lastName },
          after: { firstName: updated.firstName, lastName: updated.lastName },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );

  app.delete(
    "/api/customers/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const [archived] = await tx
          .update(customers)
          .set({ archivedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(customers.tenantId, auth.tenantId), eq(customers.id, params.id)))
          .returning({ id: customers.id });

        if (!archived) {
          throw notFound("Customer not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "customer.archive",
          entityType: "customer",
          entityId: params.id,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { ok: true };
      });
    },
  );
}
