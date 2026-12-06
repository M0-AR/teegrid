import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../db/client.js";
import { bookings, bookingPlayers, courses, customers, teeSlots } from "../db/schema.js";
import { todayInRiyadh } from "../lib/dates.js";
import { badRequest, notFound } from "../lib/errors.js";
import { writeAudit } from "../lib/audit.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^\d{2}:\d{2}(:\d{2})?$/;

const listQuery = z.object({
  date: z.string().regex(datePattern).optional(),
  courseId: z.string().uuid().optional(),
});

const generateBody = z.object({
  date: z.string().regex(datePattern),
  courseId: z.string().uuid(),
  startTime: z.string().regex(timePattern),
  endTime: z.string().regex(timePattern),
  intervalMinutes: z.number().int().min(5).max(60).default(10),
  priceCents: z.number().int().min(0).default(0),
});

const patchBody = z.object({
  status: z.enum(["open", "blocked", "event", "frozen"]).optional(),
  priceCents: z.number().int().min(0).optional(),
  notes: z.string().max(500).nullable().optional(),
});

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function toTime(value: number): string {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`;
}

export async function teeSheetRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/tee-sheet", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);
    const playDate = query.date ?? todayInRiyadh();

    return withTenant(auth.tenantId, async (tx) => {
      const courseRows = await tx
        .select()
        .from(courses)
        .where(and(eq(courses.tenantId, auth.tenantId), isNull(courses.archivedAt)))
        .orderBy(courses.sortOrder);

      const filters = [
        eq(teeSlots.tenantId, auth.tenantId),
        eq(teeSlots.playDate, playDate),
      ];

      if (query.courseId) {
        filters.push(eq(teeSlots.courseId, query.courseId));
      }

      const slotRows = await tx
        .select()
        .from(teeSlots)
        .where(and(...filters))
        .orderBy(asc(teeSlots.startTime), asc(teeSlots.courseId));

      const slotIds = slotRows.map((slot) => slot.id);
      const bookingRows =
        slotIds.length === 0
          ? []
          : await tx
              .select({
                id: bookings.id,
                slotId: bookings.slotId,
                ref: bookings.bookingRef,
                status: bookings.status,
                totalCents: bookings.totalCents,
                notes: bookings.notes,
                customerFirst: customers.firstName,
                customerLast: customers.lastName,
              })
              .from(bookings)
              .leftJoin(customers, eq(bookings.customerId, customers.id))
              .where(
                and(
                  eq(bookings.tenantId, auth.tenantId),
                  inArray(bookings.slotId, slotIds),
                  inArray(bookings.status, ["confirmed", "checked_in"]),
                ),
              );

      const bookingIds = bookingRows.map((booking) => booking.id);
      const playerRows =
        bookingIds.length === 0
          ? []
          : await tx
              .select()
              .from(bookingPlayers)
              .where(
                and(
                  eq(bookingPlayers.tenantId, auth.tenantId),
                  inArray(bookingPlayers.bookingId, bookingIds),
                ),
              );

      const playersByBooking = new Map<string, typeof playerRows>();
      for (const player of playerRows) {
        const existing = playersByBooking.get(player.bookingId) ?? [];
        existing.push(player);
        playersByBooking.set(player.bookingId, existing);
      }

      const bookingBySlot = new Map(bookingRows.map((booking) => [booking.slotId, booking]));
      const courseById = new Map(courseRows.map((course) => [course.id, course]));

      const slots = slotRows.map((slot) => {
        const booking = bookingBySlot.get(slot.id);
        const players = booking ? (playersByBooking.get(booking.id) ?? []) : [];

        return {
          id: slot.id,
          courseId: slot.courseId,
          courseName: courseById.get(slot.courseId)?.name ?? "Course",
          playDate: slot.playDate,
          startTime: slot.startTime,
          capacity: slot.capacity,
          status: slot.status,
          priceCents: slot.priceCents,
          notes: slot.notes,
          booking: booking
            ? {
                id: booking.id,
                ref: booking.ref,
                status: booking.status,
                totalCents: booking.totalCents,
                notes: booking.notes,
                customerName:
                  [booking.customerFirst, booking.customerLast].filter(Boolean).join(" ") || null,
                players: players.map((player) => ({
                  id: player.id,
                  firstName: player.firstName,
                  lastName: player.lastName,
                  playerType: player.playerType,
                  checkedInAt: player.checkedInAt,
                })),
              }
            : null,
        };
      });

      const totalPlayers = playerRows.length;
      const openSlots = slots.filter((slot) => slot.status === "open" && !slot.booking).length;
      const revenueCents = bookingRows.reduce((sum, booking) => sum + booking.totalCents, 0);

      return {
        date: playDate,
        courses: courseRows,
        slots,
        stats: {
          slots: slots.length,
          openSlots,
          bookedPlayers: totalPlayers,
          revenueCents,
          occupancyPct:
            slots.length === 0
              ? 0
              : Math.round(
                  (slots.filter((slot) => slot.booking).length / slots.length) * 100,
                ),
        },
      };
    });
  });

  app.post(
    "/api/tee-sheet/generate",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = generateBody.parse(request.body);
      const start = toMinutes(body.startTime);
      const end = toMinutes(body.endTime);

      if (start >= end) {
        throw badRequest("End time must be after start time");
      }

      const rows: (typeof teeSlots.$inferInsert)[] = [];

      for (let minutes = start; minutes < end; minutes += body.intervalMinutes) {
        rows.push({
          tenantId: auth.tenantId,
          courseId: body.courseId,
          playDate: body.date,
          startTime: toTime(minutes),
          capacity: 4,
          status: "open" as const,
          priceCents: body.priceCents,
        });
      }

      return withTenant(auth.tenantId, async (tx) => {
        const [course] = await tx
          .select({ id: courses.id })
          .from(courses)
          .where(and(eq(courses.tenantId, auth.tenantId), eq(courses.id, body.courseId)))
          .limit(1);

        if (!course) {
          throw notFound("Course not found");
        }

        const inserted = await tx
          .insert(teeSlots)
          .values(rows)
          .onConflictDoNothing()
          .returning({ id: teeSlots.id });

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "tee_sheet.generate",
          entityType: "tee_slot",
          after: { date: body.date, courseId: body.courseId, generated: inserted.length },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return reply.code(201).send({ generated: inserted.length });
      });
    },
  );

  app.patch(
    "/api/tee-sheet/slots/:id",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "starter")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = patchBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [updated] = await tx
          .update(teeSlots)
          .set({
            ...(body.status ? { status: body.status } : {}),
            ...(body.priceCents !== undefined ? { priceCents: body.priceCents } : {}),
            ...(body.notes !== undefined ? { notes: body.notes } : {}),
            updatedAt: new Date(),
          })
          .where(and(eq(teeSlots.tenantId, auth.tenantId), eq(teeSlots.id, params.id)))
          .returning();

        if (!updated) {
          throw notFound("Tee slot not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "tee_slot.update",
          entityType: "tee_slot",
          entityId: updated.id,
          after: { status: updated.status, priceCents: updated.priceCents },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return updated;
      });
    },
  );

  app.delete(
    "/api/tee-sheet/slots/:id",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const [booking] = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(
            and(
              eq(bookings.tenantId, auth.tenantId),
              eq(bookings.slotId, params.id),
              inArray(bookings.status, ["confirmed", "checked_in"]),
            ),
          )
          .limit(1);

        if (booking) {
          throw badRequest("Cancel the booking before deleting this tee time");
        }

        const [deleted] = await tx
          .delete(teeSlots)
          .where(and(eq(teeSlots.tenantId, auth.tenantId), eq(teeSlots.id, params.id)))
          .returning({ id: teeSlots.id });

        if (!deleted) {
          throw notFound("Tee slot not found");
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "tee_slot.delete",
          entityType: "tee_slot",
          entityId: deleted.id,
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return { ok: true };
      });
    },
  );
}
