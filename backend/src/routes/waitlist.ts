import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant, type Tx } from "../db/client.js";
import { writeAudit } from "../lib/audit.js";
import { AppError, badRequest, conflict, notFound } from "../lib/errors.js";
import { bookingReference } from "../lib/ids.js";
import { enqueueOutbox } from "../lib/outbox.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{2}:\d{2}(:\d{2})?$/;

const listQuery = z.object({
  date: z.string().regex(datePattern).optional(),
  courseId: z.string().uuid().optional(),
  status: z.enum(["waiting", "offered", "converted", "expired", "cancelled"]).optional(),
});

const createBody = z.object({
  courseId: z.string().uuid(),
  date: z.string().regex(datePattern),
  earliestTime: z.string().regex(timePattern).default("00:00"),
  latestTime: z.string().regex(timePattern).default("23:59"),
  players: z.number().int().min(1).max(4).default(1),
  customerId: z.string().uuid().nullable().optional(),
  priority: z.number().int().min(0).max(100).default(0),
  note: z.string().max(500).nullable().optional(),
});

const offerBody = z.object({
  slotId: z.string().uuid(),
  expiresMinutes: z.number().int().min(5).max(240).default(30),
});

type WaitlistRow = {
  id: string;
  course_id: string;
  customer_id: string | null;
  play_date: string | Date;
  earliest_time: string;
  latest_time: string;
  players: number;
  priority: number;
  status: string;
  offered_slot_id: string | null;
  offer_expires_at: Date | null;
  booking_id: string | null;
  note: string | null;
  created_at: Date;
  updated_at: Date;
};

async function assertWaitlistEnabled(tx: Tx, tenantId: string): Promise<void> {
  const result = (await tx.execute(sql`
    select settings from tenants where id = ${tenantId}
  `)) as unknown as { settings: Record<string, unknown> | null }[];

  if (result[0]?.settings?.waitlistEnabled === false) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "Waitlist is not enabled for this organization",
    );
  }
}

export async function waitlistRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/waitlist", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      await assertWaitlistEnabled(tx, auth.tenantId);
      const filters = [sql`tenant_id = ${auth.tenantId}`];

      if (query.date) filters.push(sql`play_date = ${query.date}::date`);
      if (query.courseId) filters.push(sql`course_id = ${query.courseId}`);
      if (query.status) filters.push(sql`status = ${query.status}`);

      const result = (await tx.execute(sql`
        select id, course_id, customer_id, play_date, earliest_time, latest_time,
          players, priority, status, offered_slot_id, offer_expires_at, booking_id,
          note, created_at, updated_at
        from waitlist_entries
        where ${sql.join(filters, sql` and `)}
        order by play_date, earliest_time, priority desc, created_at
      `)) as unknown as WaitlistRow[];

      return { waitlist: result };
    });
  });

  app.post(
    "/api/waitlist",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = createBody.parse(request.body);

      if (body.latestTime < body.earliestTime) {
        throw badRequest("latestTime must be at or after earliestTime");
      }

      return withTenant(auth.tenantId, async (tx) => {
        await assertWaitlistEnabled(tx, auth.tenantId);
        const course = (await tx.execute(sql`
          select id from courses
          where tenant_id = ${auth.tenantId} and id = ${body.courseId} and archived_at is null
        `)) as unknown as { id: string }[];

        if (course.length === 0) {
          throw notFound("Course not found");
        }

        if (body.customerId) {
          const customer = (await tx.execute(sql`
            select id from customers
            where tenant_id = ${auth.tenantId} and id = ${body.customerId}
              and archived_at is null
          `)) as unknown as { id: string }[];

          if (customer.length === 0) {
            throw notFound("Customer not found");
          }
        }

        const inserted = (await tx.execute(sql`
          insert into waitlist_entries (
            tenant_id, course_id, customer_id, play_date, earliest_time, latest_time,
            players, priority, note
          ) values (
            ${auth.tenantId}, ${body.courseId}, ${body.customerId ?? null},
            ${body.date}::date, ${body.earliestTime}::time, ${body.latestTime}::time,
            ${body.players}, ${body.priority}, ${body.note ?? null}
          )
          returning *
        `)) as unknown as WaitlistRow[];

        const entry = inserted[0];

        if (!entry) {
          throw badRequest("Could not create waitlist entry");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "waitlist.create",
          entityType: "waitlist_entry",
          entityId: entry.id,
          after: entry as unknown as Record<string, unknown>,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send({ waitlist_entry: entry });
      });
    },
  );

  app.post(
    "/api/waitlist/:id/offer",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = offerBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        await assertWaitlistEnabled(tx, auth.tenantId);
        const entries = (await tx.execute(sql`
          select * from waitlist_entries
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          for update
        `)) as unknown as WaitlistRow[];
        const entry = entries[0];

        if (!entry) {
          throw notFound("Waitlist entry not found");
        }

        if (entry.status !== "waiting" && entry.status !== "offered") {
          throw conflict("Waitlist entry is not waiting", "WAITLIST_NOT_WAITING");
        }

        const slots = (await tx.execute(sql`
          select id, capacity, price_cents, status, start_time
          from tee_slots
          where tenant_id = ${auth.tenantId} and id = ${body.slotId}
            and course_id = ${entry.course_id}
            and play_date = ${entry.play_date}
          for update
        `)) as unknown as {
          id: string;
          capacity: number;
          price_cents: number;
          status: string;
          start_time: string;
        }[];
        const slot = slots[0];

        if (!slot || slot.status !== "open") {
          throw conflict("Tee time is not open", "SLOT_UNAVAILABLE");
        }

        if (slot.start_time < String(entry.earliest_time) || slot.start_time > String(entry.latest_time)) {
          throw conflict("Tee time is outside the requested window", "SLOT_OUTSIDE_WINDOW");
        }

        const occupied = (await tx.execute(sql`
          select count(*)::int as total from booking_players bp
          join bookings b on b.id = bp.booking_id
          where b.slot_id = ${slot.id} and b.status in ('confirmed', 'checked_in')
            and b.cancelled_at is null
        `)) as unknown as { total: number }[];

        if (Number(occupied[0]?.total ?? 0) + Number(entry.players) > Number(slot.capacity)) {
          throw conflict("Tee time does not have enough open spots", "SLOT_FULL");
        }

        const updated = (await tx.execute(sql`
          update waitlist_entries
          set status = 'offered', offered_slot_id = ${slot.id},
              offer_expires_at = now() + (${body.expiresMinutes} || ' minutes')::interval,
              updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          returning *
        `)) as unknown as WaitlistRow[];

        await enqueueOutbox(tx, {
          tenantId: auth.tenantId,
          eventType: "waitlist.offered",
          aggregateType: "waitlist_entry",
          aggregateId: params.id,
          payload: { slot_id: slot.id, expires_minutes: body.expiresMinutes },
        });

        return { waitlist_entry: updated[0] };
      });
    },
  );

  app.post(
    "/api/waitlist/:id/accept",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        await assertWaitlistEnabled(tx, auth.tenantId);
        const entries = (await tx.execute(sql`
          select * from waitlist_entries
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          for update
        `)) as unknown as WaitlistRow[];
        const entry = entries[0];

        if (!entry) {
          throw notFound("Waitlist entry not found");
        }

        if (entry.status !== "offered" || !entry.offered_slot_id) {
          throw conflict("Waitlist entry has no active offer", "WAITLIST_NOT_OFFERED");
        }

        if (
          entry.offer_expires_at &&
          new Date(entry.offer_expires_at).getTime() < Date.now()
        ) {
          await tx.execute(sql`
            update waitlist_entries set status = 'expired', updated_at = now()
            where tenant_id = ${auth.tenantId} and id = ${params.id}
          `);
          throw conflict("Waitlist offer has expired", "WAITLIST_OFFER_EXPIRED");
        }

        const slots = (await tx.execute(sql`
          select id, capacity, price_cents
          from tee_slots
          where tenant_id = ${auth.tenantId} and id = ${entry.offered_slot_id}
          for update
        `)) as unknown as { id: string; capacity: number; price_cents: number }[];
        const slot = slots[0];

        if (!slot) {
          throw conflict("Tee time is no longer available", "SLOT_UNAVAILABLE");
        }

        const occupied = (await tx.execute(sql`
          select count(*)::int as total from booking_players bp
          join bookings b on b.id = bp.booking_id
          where b.slot_id = ${slot.id} and b.status in ('confirmed', 'checked_in')
            and b.cancelled_at is null
        `)) as unknown as { total: number }[];

        if (Number(occupied[0]?.total ?? 0) + Number(entry.players) > Number(slot.capacity)) {
          throw conflict("Tee time does not have enough open spots", "SLOT_FULL");
        }

        const customer = entry.customer_id
          ? ((await tx.execute(sql`
              select first_name, last_name from customers
              where tenant_id = ${auth.tenantId} and id = ${entry.customer_id}
            `)) as unknown as { first_name: string; last_name: string }[])[0]
          : undefined;

        const inserted = (await tx.execute(sql`
          insert into bookings (
            tenant_id, slot_id, customer_id, booking_ref, status, source, total_cents, notes
          ) values (
            ${auth.tenantId}, ${slot.id}, ${entry.customer_id ?? null},
            ${bookingReference()}, 'confirmed', 'waitlist',
            ${Number(slot.price_cents) * Number(entry.players)}, ${entry.note ?? null}
          )
          returning id
        `)) as unknown as { id: string }[];
        const booking = inserted[0];

        if (!booking) {
          throw badRequest("Could not create booking");
        }

        for (let index = 0; index < Number(entry.players); index += 1) {
          await tx.execute(sql`
            insert into booking_players (
              tenant_id, booking_id, customer_id, first_name, last_name, player_type,
              green_fee_cents, price_cents
            ) values (
              ${auth.tenantId}, ${booking.id}, ${index === 0 ? entry.customer_id ?? null : null},
              ${customer?.first_name ?? "Waitlist"}, ${customer?.last_name ?? "Guest"},
              'public', ${slot.price_cents}, ${slot.price_cents}
            )
          `);
        }

        const updated = (await tx.execute(sql`
          update waitlist_entries
          set status = 'converted', booking_id = ${booking.id}, updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          returning *
        `)) as unknown as WaitlistRow[];

        await enqueueOutbox(tx, {
          tenantId: auth.tenantId,
          eventType: "waitlist.converted",
          aggregateType: "waitlist_entry",
          aggregateId: params.id,
          payload: { booking_id: booking.id, slot_id: slot.id },
        });

        return { waitlist_entry: updated[0], booking_id: booking.id };
      });
    },
  );

  app.delete(
    "/api/waitlist/:id",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request, reply) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        await assertWaitlistEnabled(tx, auth.tenantId);
        const updated = (await tx.execute(sql`
          update waitlist_entries
          set status = 'cancelled', updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id}
            and status in ('waiting', 'offered')
          returning id
        `)) as unknown as { id: string }[];

        if (updated.length === 0) {
          throw notFound("Waitlist entry not found");
        }

        return reply.code(204).send();
      });
    },
  );
}
