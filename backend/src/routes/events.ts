import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../db/client.js";
import { writeAudit } from "../lib/audit.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{2}:\d{2}(:\d{2})?$/;
const eventTypes = ["tournament", "clinic", "league", "outing", "maintenance", "other"] as const;
const startTypes = ["tee_times", "shotgun", "crossover"] as const;
const eventStatuses = ["draft", "scheduled", "in_progress", "completed", "cancelled"] as const;

const listQuery = z.object({
  date: z.string().regex(datePattern).optional(),
  courseId: z.string().uuid().optional(),
  eventType: z.enum(eventTypes).optional(),
  status: z.enum(eventStatuses).optional(),
});

const createBody = z.object({
  name: z.string().min(1).max(160),
  date: z.string().regex(datePattern),
  startTime: z.string().regex(timePattern),
  endTime: z.string().regex(timePattern),
  courseId: z.string().uuid(),
  blockSlots: z.boolean().default(true),
  description: z.string().max(4000).nullable().optional(),
  eventType: z.enum(eventTypes).default("other"),
  startType: z.enum(startTypes).default("tee_times"),
  holes: z.union([z.literal(9), z.literal(18)]).default(18),
  nine: z.enum(["front", "back", "full"]).default("full"),
  format: z.string().max(40).default("normal"),
  capacity: z.number().int().min(1).max(2000).nullable().optional(),
  registrationRequired: z.boolean().default(false),
  registrationUrl: z.string().url().max(500).nullable().optional(),
  organizer: z.string().max(160).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  status: z.enum(eventStatuses).default("scheduled"),
  parentEventId: z.string().uuid().nullable().optional(),
});

const patchBody = z.object({
  name: z.string().min(1).max(160).optional(),
  description: z.string().max(4000).nullable().optional(),
  eventType: z.enum(eventTypes).optional(),
  startType: z.enum(startTypes).optional(),
  holes: z.union([z.literal(9), z.literal(18)]).optional(),
  nine: z.enum(["front", "back", "full"]).optional(),
  format: z.string().max(40).optional(),
  capacity: z.number().int().min(1).max(2000).nullable().optional(),
  registrationRequired: z.boolean().optional(),
  registrationUrl: z.string().url().max(500).nullable().optional(),
  organizer: z.string().max(160).nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  status: z.enum(eventStatuses).optional(),
});

const registrationBody = z.object({
  playerName: z.string().min(1).max(160),
  customerId: z.string().uuid().nullable().optional(),
  email: z.string().email().max(320).nullable().optional(),
  phone: z.string().max(40).nullable().optional(),
  handicap: z.number().min(-10).max(54).nullable().optional(),
  cart: z.boolean().default(false),
  notes: z.string().max(1000).nullable().optional(),
});

type EventRow = {
  id: string;
  course_id: string;
  name: string;
  starts_at: Date;
  ends_at: Date;
  status: string;
  created_at: Date;
  updated_at: Date;
};

type RegistrationRow = {
  id: string;
  event_id: string;
  customer_id: string | null;
  player_name: string;
  email: string | null;
  phone: string | null;
  handicap: number | null;
  cart: boolean;
  status: string;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
};

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/events", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      const tenantRows = (await tx.execute(sql`
        select timezone from tenants where id = ${auth.tenantId}
      `)) as unknown as { timezone: string }[];
      const timezone = tenantRows[0]?.timezone ?? "UTC";
      const filters = [sql`tenant_id = ${auth.tenantId}`];

      if (query.date) {
        filters.push(
          sql`(starts_at at time zone ${timezone})::date = ${query.date}::date`,
        );
      }

      if (query.courseId) {
        filters.push(sql`course_id = ${query.courseId}`);
      }

      if (query.eventType) {
        filters.push(sql`event_type = ${query.eventType}`);
      }

      if (query.status) {
        filters.push(sql`status = ${query.status}`);
      }

      const result = (await tx.execute(sql`
        select e.*,
          (select count(*)::int from event_registrations r
            where r.tenant_id = e.tenant_id and r.event_id = e.id
              and r.status = 'registered') as registration_count
        from events e
        where ${sql.join(filters, sql` and `)}
        order by starts_at
      `)) as unknown as EventRow[];

      return { events: result };
    });
  });

  app.get("/api/events/:id", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);

    return withTenant(auth.tenantId, async (tx) => {
      const events = (await tx.execute(sql`
        select e.*,
          (select count(*)::int from event_registrations r
            where r.tenant_id = e.tenant_id and r.event_id = e.id
              and r.status = 'registered') as registration_count
        from events e
        where e.tenant_id = ${auth.tenantId} and e.id = ${params.id}
      `)) as unknown as EventRow[];

      if (!events[0]) {
        throw notFound("Event not found");
      }

      return { event: events[0] };
    });
  });

  app.post(
    "/api/events",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = createBody.parse(request.body);

      if (body.endTime <= body.startTime) {
        throw badRequest("endTime must be after startTime");
      }

      return withTenant(auth.tenantId, async (tx) => {
        const course = (await tx.execute(sql`
          select id from courses
          where tenant_id = ${auth.tenantId} and id = ${body.courseId}
            and archived_at is null
        `)) as unknown as { id: string }[];

        if (course.length === 0) {
          throw notFound("Course not found");
        }

        if (body.parentEventId) {
          const parent = (await tx.execute(sql`
            select id from events
            where tenant_id = ${auth.tenantId} and id = ${body.parentEventId}
          `)) as unknown as { id: string }[];

          if (parent.length === 0) {
            throw notFound("Parent event not found");
          }
        }

        const tenantRows = (await tx.execute(sql`
          select timezone from tenants where id = ${auth.tenantId}
        `)) as unknown as { timezone: string }[];
        const timezone = tenantRows[0]?.timezone ?? "UTC";

        if (body.blockSlots) {
          const booked = (await tx.execute(sql`
            select count(*)::int as total
            from tee_slots s
            join bookings b on b.slot_id = s.id
            where s.tenant_id = ${auth.tenantId} and s.course_id = ${body.courseId}
              and s.play_date = ${body.date}::date
              and s.start_time >= ${body.startTime}::time
              and s.start_time < ${body.endTime}::time
              and b.status in ('confirmed', 'checked_in') and b.cancelled_at is null
          `)) as unknown as { total: number }[];

          if (Number(booked[0]?.total ?? 0) > 0) {
            throw conflict("Event window overlaps confirmed bookings", "SLOT_OCCUPIED");
          }
        }

        const inserted = (await tx.execute(sql`
          insert into events (
            tenant_id, course_id, name, starts_at, ends_at, description, event_type,
            start_type, holes, nine, format, parent_event_id, capacity,
            registration_required, registration_url, organizer, notes, status
          ) values (
            ${auth.tenantId}, ${body.courseId}, ${body.name},
            timezone(${timezone}, ${body.date}::date + ${body.startTime}::time),
            timezone(${timezone}, ${body.date}::date + ${body.endTime}::time),
            ${body.description ?? null}, ${body.eventType}, ${body.startType},
            ${body.holes}, ${body.nine}, ${body.format}, ${body.parentEventId ?? null},
            ${body.capacity ?? null}, ${body.registrationRequired},
            ${body.registrationUrl ?? null}, ${body.organizer ?? null},
            ${body.notes ?? null}, ${body.status}
          )
          returning *
        `)) as unknown as EventRow[];

        const event = inserted[0];

        if (!event) {
          throw badRequest("Could not create event");
        }

        if (body.blockSlots) {
          await tx.execute(sql`
            update tee_slots set status = 'event', event_id = ${event.id}, updated_at = now()
            where tenant_id = ${auth.tenantId} and course_id = ${body.courseId}
              and play_date = ${body.date}::date
              and start_time >= ${body.startTime}::time
              and start_time < ${body.endTime}::time
          `);
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "event.create",
          entityType: "event",
          entityId: event.id,
          after: event,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send({ event });
      });
    },
  );

  app.patch(
    "/api/events/:id",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = patchBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const existing = (await tx.execute(sql`
          select * from events where tenant_id = ${auth.tenantId} and id = ${params.id}
        `)) as unknown as EventRow[];

        if (!existing[0]) {
          throw notFound("Event not found");
        }

        const updated = (await tx.execute(sql`
          update events set
            name = ${body.name ?? sql`name`},
            description = ${body.description === undefined ? sql`description` : body.description},
            event_type = ${body.eventType ?? sql`event_type`},
            start_type = ${body.startType ?? sql`start_type`},
            holes = ${body.holes ?? sql`holes`},
            nine = ${body.nine ?? sql`nine`},
            format = ${body.format ?? sql`format`},
            capacity = ${body.capacity === undefined ? sql`capacity` : body.capacity},
            registration_required = ${body.registrationRequired ?? sql`registration_required`},
            registration_url = ${
              body.registrationUrl === undefined ? sql`registration_url` : body.registrationUrl
            },
            organizer = ${body.organizer === undefined ? sql`organizer` : body.organizer},
            notes = ${body.notes === undefined ? sql`notes` : body.notes},
            status = ${body.status ?? sql`status`},
            updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          returning *
        `)) as unknown as EventRow[];

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "event.update",
          entityType: "event",
          entityId: params.id,
          before: existing[0],
          after: updated[0] ?? null,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { event: updated[0] };
      });
    },
  );

  app.get(
    "/api/events/:id/registrations",
    { preHandler: [authenticate] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const registrations = (await tx.execute(sql`
          select id, event_id, customer_id, player_name, email, phone, handicap,
            cart, status, notes, created_at, updated_at
          from event_registrations
          where tenant_id = ${auth.tenantId} and event_id = ${params.id}
          order by created_at
        `)) as unknown as RegistrationRow[];

        return { registrations };
      });
    },
  );

  app.post(
    "/api/events/:id/registrations",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request, reply) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = registrationBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const events = (await tx.execute(sql`
          select id, capacity, status, registration_required
          from events
          where tenant_id = ${auth.tenantId} and id = ${params.id}
          for update
        `)) as unknown as {
          id: string;
          capacity: number | null;
          status: string;
          registration_required: boolean;
        }[];
        const event = events[0];

        if (!event) {
          throw notFound("Event not found");
        }

        if (event.status === "cancelled" || event.status === "completed") {
          throw conflict("Event is not accepting registrations", "EVENT_CLOSED");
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

        if (event.capacity) {
          const registered = (await tx.execute(sql`
            select count(*)::int as total from event_registrations
            where tenant_id = ${auth.tenantId} and event_id = ${params.id}
              and status = 'registered'
          `)) as unknown as { total: number }[];

          if (Number(registered[0]?.total ?? 0) >= Number(event.capacity)) {
            throw conflict("Event is full", "EVENT_FULL");
          }
        }

        const inserted = (await tx.execute(sql`
          insert into event_registrations (
            tenant_id, event_id, customer_id, player_name, email, phone,
            handicap, cart, notes
          ) values (
            ${auth.tenantId}, ${params.id}, ${body.customerId ?? null},
            ${body.playerName}, ${body.email ?? null}, ${body.phone ?? null},
            ${body.handicap ?? null}, ${body.cart}, ${body.notes ?? null}
          )
          returning *
        `)) as unknown as RegistrationRow[];

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "event.registration_create",
          entityType: "event_registration",
          entityId: String(inserted[0]?.id ?? ""),
          after: inserted[0] ?? null,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send({ registration: inserted[0] });
      });
    },
  );

  app.delete(
    "/api/events/:id/registrations/:registrationId",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request) => {
      const auth = authOf(request);
      const params = z
        .object({ id: z.string().uuid(), registrationId: z.string().uuid() })
        .parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const updated = (await tx.execute(sql`
          update event_registrations
          set status = 'cancelled', updated_at = now()
          where tenant_id = ${auth.tenantId} and event_id = ${params.id}
            and id = ${params.registrationId} and status = 'registered'
          returning *
        `)) as unknown as RegistrationRow[];

        if (!updated[0]) {
          throw notFound("Registration not found");
        }

        return { registration: updated[0] };
      });
    },
  );

  app.delete(
    "/api/events/:id",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request, reply) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const events = (await tx.execute(sql`
          select id from events where tenant_id = ${auth.tenantId} and id = ${params.id}
        `)) as unknown as { id: string }[];

        if (events.length === 0) {
          throw notFound("Event not found");
        }

        await tx.execute(sql`
          update tee_slots set status = 'open', event_id = null, updated_at = now()
          where tenant_id = ${auth.tenantId} and event_id = ${params.id}
        `);
        await tx.execute(sql`
          delete from events where tenant_id = ${auth.tenantId} and id = ${params.id}
        `);

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "event.delete",
          entityType: "event",
          entityId: params.id,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(204).send();
      });
    },
  );
}
