import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant, type Tx } from "../db/client.js";
import {
  bookings,
  bookingPayments,
  bookingPlayers,
  courses,
  customers,
  teeSlots,
  tenants,
} from "../db/schema.js";
import { writeAudit } from "../lib/audit.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import {
  beginIdempotent,
  completeIdempotent,
  idempotencyRequest,
} from "../lib/idempotency.js";
import { bookingReference } from "../lib/ids.js";
import { enqueueOutbox } from "../lib/outbox.js";
import { offerWaitlistForSlot } from "../lib/waitlist.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const playerSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  customerId: z.string().uuid().nullable().optional(),
  playerType: z.enum(["member", "public", "guest", "junior", "senior"]).default("public"),
});

const createBody = z.object({
  slotId: z.string().uuid(),
  customerId: z.string().uuid().nullable().optional(),
  players: z.array(playerSchema).min(1).max(4),
  notes: z.string().max(500).nullable().optional(),
  source: z.string().max(40).default("staff"),
});

const listQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(["confirmed", "checked_in", "cancelled", "no_show"]).optional(),
  q: z.string().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

const statusBody = z.object({
  status: z.enum(["confirmed", "checked_in", "cancelled", "no_show"]),
  waiveFee: z.boolean().optional(),
});

const paymentBody = z.object({
  kind: z.enum(["deposit", "balance", "refund", "cancellation_fee", "no_show_fee"]),
  amountCents: z.number().int().positive(),
  status: z.enum(["recorded", "captured"]).default("captured"),
  provider: z.string().max(40).nullable().optional(),
  providerReference: z.string().max(120).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

const notesBody = z.object({
  notes: z.string().max(500).nullable(),
});

async function loadBooking(tx: Tx, tenantId: string, id: string) {
  const [row] = await tx
    .select({
      id: bookings.id,
      ref: bookings.bookingRef,
      status: bookings.status,
      source: bookings.source,
      notes: bookings.notes,
      totalCents: bookings.totalCents,
      paymentStatus: bookings.paymentStatus,
      depositCents: bookings.depositCents,
      paidAt: bookings.paidAt,
      createdAt: bookings.createdAt,
      slotId: teeSlots.id,
      playDate: teeSlots.playDate,
      startTime: teeSlots.startTime,
      capacity: teeSlots.capacity,
      courseId: courses.id,
      courseName: courses.name,
      customerId: customers.id,
      customerFirst: customers.firstName,
      customerLast: customers.lastName,
      customerEmail: customers.email,
      customerPhone: customers.phone,
    })
    .from(bookings)
    .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
    .innerJoin(courses, eq(teeSlots.courseId, courses.id))
    .leftJoin(customers, eq(bookings.customerId, customers.id))
    .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, id)))
    .limit(1);

  if (!row) {
    return null;
  }

  const players = await tx
    .select()
    .from(bookingPlayers)
    .where(and(eq(bookingPlayers.tenantId, tenantId), eq(bookingPlayers.bookingId, id)))
    .orderBy(asc(bookingPlayers.createdAt));

  return { ...row, players };
}

async function paymentSummary(tx: Tx, tenantId: string, bookingId: string) {
  const [row] = await tx
    .select({
      captured: sql<number>`coalesce(sum(case
        when status = 'captured' and kind in ('deposit', 'balance') then amount_cents
        when status = 'captured' and kind = 'refund' then -amount_cents
        else 0 end), 0)::int`,
      deposits: sql<number>`coalesce(sum(case
        when status = 'captured' and kind = 'deposit' then amount_cents
        else 0 end), 0)::int`,
      refunds: sql<number>`coalesce(sum(case
        when status = 'captured' and kind = 'refund' then amount_cents
        else 0 end), 0)::int`,
    })
    .from(bookingPayments)
    .where(
      and(
        eq(bookingPayments.tenantId, tenantId),
        eq(bookingPayments.bookingId, bookingId),
      ),
    );

  return {
    captured: Number(row?.captured ?? 0),
    deposits: Number(row?.deposits ?? 0),
    refunds: Number(row?.refunds ?? 0),
  };
}

async function refreshPaymentStatus(tx: Tx, tenantId: string, bookingId: string, totalCents: number) {
  const summary = await paymentSummary(tx, tenantId, bookingId);
  let status = "unpaid";

  if (summary.refunds > 0 && summary.captured <= 0) {
    status = "refunded";
  } else if (summary.captured >= totalCents && totalCents > 0) {
    status = "paid";
  } else if (summary.captured > 0) {
    status = "deposit_paid";
  }

  await tx
    .update(bookings)
    .set({
      paymentStatus: status,
      depositCents: Math.max(0, summary.deposits - summary.refunds),
      paidAt: status === "paid" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(and(eq(bookings.tenantId, tenantId), eq(bookings.id, bookingId)));

  return summary;
}

async function cancellationPolicy(
  tx: Tx,
  tenantId: string,
  booking: { slotId: string; totalCents: number },
) {
  const [tenant] = await tx
    .select({ settings: tenants.settings, timezone: tenants.timezone })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const settings = tenant?.settings ?? {};
  const [timing] = await tx
    .select({
      startsAt: sql<Date>`(${teeSlots.playDate}::timestamp + ${teeSlots.startTime}) at time zone ${tenant?.timezone ?? "UTC"}`,
    })
    .from(teeSlots)
    .where(eq(teeSlots.id, booking.slotId))
    .limit(1);
  const windowHours = Number(settings.cancellationWindowHours ?? 0);
  const startsAt = timing?.startsAt ? new Date(timing.startsAt) : new Date();
  const deadline = new Date(startsAt.getTime() - windowHours * 60 * 60 * 1000);
  const withinWindow = Date.now() > deadline.getTime();
  const feeCents = withinWindow ? Number(settings.noShowFeeCents ?? 0) : 0;
  const depositPercentBps = Number(settings.depositPercentBps ?? 0);

  return {
    startsAt: startsAt.toISOString(),
    cancellationWindowHours: windowHours,
    freeCancellationDeadline: deadline.toISOString(),
    withinWindow,
    feeCents,
    noShowFeeCents: Number(settings.noShowFeeCents ?? 0),
    depositPercentBps,
    depositDueCents: Math.round((booking.totalCents * depositPercentBps) / 10000),
  };
}

export async function bookingRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/bookings", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      const filters = [eq(bookings.tenantId, auth.tenantId)];

      if (query.date) {
        filters.push(eq(teeSlots.playDate, query.date));
      }

      if (query.status) {
        filters.push(eq(bookings.status, query.status));
      }

      if (query.q) {
        filters.push(
          or(
            ilike(bookings.bookingRef, `%${query.q}%`),
            ilike(customers.firstName, `%${query.q}%`),
            ilike(customers.lastName, `%${query.q}%`),
          ) as ReturnType<typeof eq>,
        );
      }

      const rows = await tx
        .select({
          id: bookings.id,
          ref: bookings.bookingRef,
          status: bookings.status,
          source: bookings.source,
          totalCents: bookings.totalCents,
          createdAt: bookings.createdAt,
          playDate: teeSlots.playDate,
          startTime: teeSlots.startTime,
          courseName: courses.name,
          customerName: sql<string>`coalesce(${customers.firstName} || ' ' || ${customers.lastName}, 'Guest')`,
          playerCount: sql<number>`(
            select count(*)::int from booking_players bp where bp.booking_id = ${sql.raw('"bookings"."id"')}
          )`,
        })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .innerJoin(courses, eq(teeSlots.courseId, courses.id))
        .leftJoin(customers, eq(bookings.customerId, customers.id))
        .where(and(...filters))
        .orderBy(desc(bookings.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize);

      const [totalRow] = await tx
        .select({ total: count() })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .leftJoin(customers, eq(bookings.customerId, customers.id))
        .where(and(...filters));

      return {
        bookings: rows,
        total: Number(totalRow?.total ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  });

  app.get("/api/bookings/:id", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const params = z.object({ id: z.string().uuid() }).parse(request.params);

    return withTenant(auth.tenantId, async (tx) => {
      const booking = await loadBooking(tx, auth.tenantId, params.id);

      if (!booking) {
        throw notFound("Booking not found");
      }

      return booking;
    });
  });

  app.post(
    "/api/bookings",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request, reply) => {
      const auth = authOf(request);
      const body = createBody.parse(request.body);
      const idempotency = idempotencyRequest(
        request.headers,
        request.method,
        request.routeOptions.url ?? request.url,
        body,
      );

      return withTenant(auth.tenantId, async (tx) => {
        const outcome = await beginIdempotent(tx, auth.tenantId, idempotency);

        if (outcome.kind === "replay") {
          return reply
            .header("idempotent-replay", "true")
            .code(outcome.status)
            .send(outcome.body);
        }

        const [slot] = await tx
          .select()
          .from(teeSlots)
          .where(and(eq(teeSlots.tenantId, auth.tenantId), eq(teeSlots.id, body.slotId)))
          .limit(1)
          .for("update");

        if (!slot) {
          throw notFound("Tee time not found");
        }

        if (slot.status !== "open") {
          throw conflict("This tee time is not open for booking", "SLOT_CLOSED");
        }

        if (body.customerId) {
          const [customer] = await tx
            .select({ id: customers.id })
            .from(customers)
            .where(and(eq(customers.tenantId, auth.tenantId), eq(customers.id, body.customerId)))
            .limit(1);

          if (!customer) {
            throw notFound("Customer not found");
          }
        }

        const [occupied] = await tx
          .select({ players: sql<number>`count(*)::int` })
          .from(bookingPlayers)
          .innerJoin(bookings, eq(bookingPlayers.bookingId, bookings.id))
          .where(
            and(
              eq(bookingPlayers.tenantId, auth.tenantId),
              eq(bookings.slotId, slot.id),
              inArray(bookings.status, ["confirmed", "checked_in"]),
            ),
          );

        if ((occupied?.players ?? 0) + body.players.length > slot.capacity) {
          throw conflict("This tee time does not have enough open spots", "SLOT_FULL");
        }

        const [booking] = await tx
          .insert(bookings)
          .values({
            tenantId: auth.tenantId,
            slotId: slot.id,
            customerId: body.customerId ?? null,
            bookingRef: bookingReference(),
            status: "confirmed",
            source: body.source,
            notes: body.notes ?? null,
            totalCents: slot.priceCents * body.players.length,
            createdBy: auth.sub,
          })
          .returning();

        await tx.insert(bookingPlayers).values(
          body.players.map((player, index) => ({
            tenantId: auth.tenantId,
            bookingId: booking.id,
            customerId:
              player.customerId ?? (index === 0 ? (body.customerId ?? null) : null),
            firstName: player.firstName,
            lastName: player.lastName,
            playerType: player.playerType,
            greenFeeCents: slot.priceCents,
          })),
        );

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "booking.create",
          entityType: "booking",
          entityId: booking.id,
          after: { ref: booking.bookingRef, slotId: slot.id, players: body.players.length },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        await enqueueOutbox(tx, {
          tenantId: auth.tenantId,
          eventType: "booking.confirmed",
          aggregateType: "booking",
          aggregateId: booking.id,
          payload: {
            booking_ref: booking.bookingRef,
            slot_id: slot.id,
            player_count: body.players.length,
          },
        });

        const created = await loadBooking(tx, auth.tenantId, booking.id);
        await completeIdempotent(tx, auth.tenantId, idempotency, 201, created);

        return reply.code(201).send(created);
      });
    },
  );

  app.patch(
    "/api/bookings/:id/status",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "starter", "booking_agent")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = statusBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const existing = await loadBooking(tx, auth.tenantId, params.id);

        if (!existing) {
          throw notFound("Booking not found");
        }

        if (existing.status === "cancelled" && body.status !== "cancelled") {
          throw badRequest("Cancelled bookings cannot be reopened");
        }

        await tx
          .update(bookings)
          .set({
            status: body.status,
            cancelledAt: body.status === "cancelled" ? new Date() : null,
            updatedAt: new Date(),
          })
          .where(and(eq(bookings.tenantId, auth.tenantId), eq(bookings.id, params.id)));

        if (body.status === "checked_in") {
          await tx
            .update(bookingPlayers)
            .set({ checkedInAt: new Date() })
            .where(
              and(
                eq(bookingPlayers.tenantId, auth.tenantId),
                eq(bookingPlayers.bookingId, params.id),
              ),
            );
        }

        if (body.status === "cancelled") {
          await enqueueOutbox(tx, {
            tenantId: auth.tenantId,
            eventType: "booking.cancelled",
            aggregateType: "booking",
            aggregateId: params.id,
            payload: { booking_ref: existing.ref, slot_id: existing.slotId },
          });
          await offerWaitlistForSlot(tx, auth.tenantId, existing.slotId);
        }

        if (
          !body.waiveFee &&
          (body.status === "cancelled" || body.status === "no_show")
        ) {
          const policy = await cancellationPolicy(tx, auth.tenantId, existing);
          const feeCents =
            body.status === "no_show" ? policy.noShowFeeCents : policy.feeCents;
          const feeKind = body.status === "no_show" ? "no_show_fee" : "cancellation_fee";

          if (feeCents > 0) {
            const [existingFee] = await tx
              .select({ id: bookingPayments.id })
              .from(bookingPayments)
              .where(
                and(
                  eq(bookingPayments.tenantId, auth.tenantId),
                  eq(bookingPayments.bookingId, params.id),
                  eq(bookingPayments.kind, feeKind),
                  eq(bookingPayments.status, "recorded"),
                ),
              )
              .limit(1);

            if (!existingFee) {
              await tx.insert(bookingPayments).values({
                tenantId: auth.tenantId,
                bookingId: params.id,
                kind: feeKind,
                amountCents: feeCents,
                status: "recorded",
                notes: "Automatically assessed by the cancellation policy",
                createdBy: auth.sub,
              });
              await enqueueOutbox(tx, {
                tenantId: auth.tenantId,
                eventType: "booking.fee_assessed",
                aggregateType: "booking",
                aggregateId: params.id,
                payload: { booking_ref: existing.ref, kind: feeKind, amount_cents: feeCents },
              });
            }
          }
        }

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "booking.status",
          entityType: "booking",
          entityId: params.id,
          before: { status: existing.status },
          after: { status: body.status },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return loadBooking(tx, auth.tenantId, params.id);
      });
    },
  );

  app.patch(
    "/api/bookings/:id/notes",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "starter")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = notesBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const existing = await loadBooking(tx, auth.tenantId, params.id);

        if (!existing) {
          throw notFound("Booking not found");
        }

        await tx
          .update(bookings)
          .set({ notes: body.notes, updatedAt: new Date() })
          .where(and(eq(bookings.tenantId, auth.tenantId), eq(bookings.id, params.id)));

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "booking.notes",
          entityType: "booking",
          entityId: params.id,
          before: { notes: existing.notes },
          after: { notes: body.notes },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        return loadBooking(tx, auth.tenantId, params.id);
      });
    },
  );
  app.get(
    "/api/bookings/:id/payments",
    { preHandler: [authenticate] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const booking = await loadBooking(tx, auth.tenantId, params.id);

        if (!booking) {
          throw notFound("Booking not found");
        }

        const payments = await tx
          .select()
          .from(bookingPayments)
          .where(
            and(
              eq(bookingPayments.tenantId, auth.tenantId),
              eq(bookingPayments.bookingId, params.id),
            ),
          )
          .orderBy(asc(bookingPayments.createdAt));

        return {
          bookingId: params.id,
          paymentStatus: booking.paymentStatus,
          depositCents: booking.depositCents,
          paidAt: booking.paidAt,
          totalCents: booking.totalCents,
          payments,
        };
      });
    },
  );

  app.post(
    "/api/bookings/:id/payments",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant", "booking_agent")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);
      const body = paymentBody.parse(request.body);

      return withTenant(auth.tenantId, async (tx) => {
        const [locked] = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(and(eq(bookings.tenantId, auth.tenantId), eq(bookings.id, params.id)))
          .limit(1)
          .for("update");

        if (!locked) {
          throw notFound("Booking not found");
        }

        const booking = await loadBooking(tx, auth.tenantId, params.id);

        if (!booking) {
          throw notFound("Booking not found");
        }

        if (body.providerReference) {
          const [duplicate] = await tx
            .select({ id: bookingPayments.id })
            .from(bookingPayments)
            .where(
              and(
                eq(bookingPayments.tenantId, auth.tenantId),
                eq(bookingPayments.providerReference, body.providerReference),
              ),
            )
            .limit(1);

          if (duplicate) {
            throw conflict("This provider reference was already recorded", "PAYMENT_DUPLICATE");
          }
        }

        const before = await paymentSummary(tx, auth.tenantId, params.id);

        if (body.kind === "refund" && body.amountCents > before.captured) {
          throw badRequest("Refund exceeds the captured amount");
        }

        const [payment] = await tx
          .insert(bookingPayments)
          .values({
            tenantId: auth.tenantId,
            bookingId: params.id,
            kind: body.kind,
            amountCents: body.amountCents,
            status: body.status,
            provider: body.provider ?? null,
            providerReference: body.providerReference ?? null,
            notes: body.notes ?? null,
            createdBy: auth.sub,
            capturedAt: body.status === "captured" ? new Date() : null,
          })
          .returning();

        const summary = await refreshPaymentStatus(
          tx,
          auth.tenantId,
          params.id,
          booking.totalCents,
        );

        await enqueueOutbox(tx, {
          tenantId: auth.tenantId,
          eventType: "booking.payment_recorded",
          aggregateType: "booking",
          aggregateId: params.id,
          payload: {
            booking_ref: booking.ref,
            kind: body.kind,
            amount_cents: body.amountCents,
            status: body.status,
          },
        });

        await writeAudit(tx, {
          tenantId: auth.tenantId,
          actorId: auth.sub,
          action: "booking.payment",
          entityType: "booking",
          entityId: params.id,
          after: {
            kind: body.kind,
            amount_cents: body.amountCents,
            status: body.status,
            provider_reference: body.providerReference ?? null,
          },
          ip: request.ip,
          userAgent: request.headers["user-agent"] ?? null,
        });

        const updated = await loadBooking(tx, auth.tenantId, params.id);

        return {
          payment,
          summary,
          booking: updated,
        };
      });
    },
  );

  app.get(
    "/api/bookings/:id/cancellation-policy",
    { preHandler: [authenticate] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const booking = await loadBooking(tx, auth.tenantId, params.id);

        if (!booking) {
          throw notFound("Booking not found");
        }

        return cancellationPolicy(tx, auth.tenantId, booking);
      });
    },
  );

}
