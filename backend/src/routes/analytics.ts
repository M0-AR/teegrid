import { and, asc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../db/client.js";
import {
  bookings,
  bookingPlayers,
  ledgerAccounts,
  ledgerEntries,
  posOrderItems,
  posOrders,
  teeSlots,
} from "../db/schema.js";
import { addDays, todayInRiyadh } from "../lib/dates.js";
import { badRequest } from "../lib/errors.js";
import { authOf, authenticate } from "../plugins/auth.js";

const summaryQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function analyticsRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/analytics/summary", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = summaryQuery.parse(request.query);
    const to = query.to ?? todayInRiyadh();
    const from = query.from ?? addDays(to, -29);

    if (from > to) {
      throw badRequest("From date must be before to date");
    }

    return withTenant(auth.tenantId, async (tx) => {
      const [posStats] = await tx
        .select({
          orders: sql<number>`count(*)::int`,
          revenueCents: sql<number>`coalesce(sum(${posOrders.subtotalCents}), 0)::int`,
          taxCents: sql<number>`coalesce(sum(${posOrders.taxCents}), 0)::int`,
          collectedCents: sql<number>`coalesce(sum(${posOrders.totalCents}), 0)::int`,
        })
        .from(posOrders)
        .where(
          and(
            eq(posOrders.tenantId, auth.tenantId),
            eq(posOrders.status, "paid"),
            sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date between ${from} and ${to}`,
          ),
        );

      const [bookingStats] = await tx
        .select({
          bookings: sql<number>`count(*)::int`,
          bookingRevenueCents: sql<number>`coalesce(sum(${bookings.totalCents}), 0)::int`,
        })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .where(
          and(
            eq(bookings.tenantId, auth.tenantId),
            sql`${teeSlots.playDate} between ${from} and ${to}`,
            sql`${bookings.status} in ('confirmed', 'checked_in')`,
          ),
        );

      const [playerStats] = await tx
        .select({ players: sql<number>`count(*)::int` })
        .from(bookingPlayers)
        .innerJoin(bookings, eq(bookingPlayers.bookingId, bookings.id))
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .where(
          and(
            eq(bookingPlayers.tenantId, auth.tenantId),
            sql`${teeSlots.playDate} between ${from} and ${to}`,
            sql`${bookings.status} in ('confirmed', 'checked_in')`,
          ),
        );

      const [slotStats] = await tx
        .select({ slots: sql<number>`count(*)::int` })
        .from(teeSlots)
        .where(
          and(
            eq(teeSlots.tenantId, auth.tenantId),
            sql`${teeSlots.playDate} between ${from} and ${to}`,
          ),
        );

      const [bookedSlotStats] = await tx
        .select({ bookedSlots: sql<number>`count(distinct ${bookings.slotId})::int` })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .where(
          and(
            eq(bookings.tenantId, auth.tenantId),
            sql`${teeSlots.playDate} between ${from} and ${to}`,
            sql`${bookings.status} in ('confirmed', 'checked_in')`,
          ),
        );

      const dailyRevenue = await tx
        .select({
          date: sql<string>`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date::text`,
          revenueCents: sql<number>`coalesce(sum(${posOrders.subtotalCents}), 0)::int`,
          orders: sql<number>`count(*)::int`,
        })
        .from(posOrders)
        .where(
          and(
            eq(posOrders.tenantId, auth.tenantId),
            eq(posOrders.status, "paid"),
            sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date between ${from} and ${to}`,
          ),
        )
        .groupBy(sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date`)
        .orderBy(asc(sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date`));

      const dailyRounds = await tx
        .select({
          date: sql<string>`${teeSlots.playDate}::text`,
          players: sql<number>`count(${bookingPlayers.id})::int`,
        })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .leftJoin(bookingPlayers, eq(bookingPlayers.bookingId, bookings.id))
        .where(
          and(
            eq(bookings.tenantId, auth.tenantId),
            sql`${teeSlots.playDate} between ${from} and ${to}`,
            sql`${bookings.status} in ('confirmed', 'checked_in')`,
          ),
        )
        .groupBy(teeSlots.playDate)
        .orderBy(asc(teeSlots.playDate));

      const topProducts = await tx
        .select({
          name: posOrderItems.name,
          qty: sql<number>`coalesce(sum(${posOrderItems.qty}), 0)::int`,
          revenueCents: sql<number>`coalesce(sum(${posOrderItems.lineTotalCents}), 0)::int`,
        })
        .from(posOrderItems)
        .innerJoin(posOrders, eq(posOrderItems.orderId, posOrders.id))
        .where(
          and(
            eq(posOrderItems.tenantId, auth.tenantId),
            eq(posOrders.status, "paid"),
            sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date between ${from} and ${to}`,
          ),
        )
        .groupBy(posOrderItems.name)
        .orderBy(sql`sum(${posOrderItems.lineTotalCents}) desc`)
        .limit(8);

      const paymentMix = await tx
        .select({
          method: posOrders.paymentMethod,
          totalCents: sql<number>`coalesce(sum(${posOrders.totalCents}), 0)::int`,
          orders: sql<number>`count(*)::int`,
        })
        .from(posOrders)
        .where(
          and(
            eq(posOrders.tenantId, auth.tenantId),
            eq(posOrders.status, "paid"),
            sql`(${posOrders.createdAt} at time zone 'Asia/Riyadh')::date between ${from} and ${to}`,
          ),
        )
        .groupBy(posOrders.paymentMethod)
        .orderBy(sql`sum(${posOrders.totalCents}) desc`);

      const slots = slotStats?.slots ?? 0;

      return {
        range: { from, to },
        revenue: {
          posCents: posStats?.revenueCents ?? 0,
          taxCents: posStats?.taxCents ?? 0,
          collectedCents: posStats?.collectedCents ?? 0,
          bookingCents: bookingStats?.bookingRevenueCents ?? 0,
          totalCents:
            (posStats?.revenueCents ?? 0) + (bookingStats?.bookingRevenueCents ?? 0),
        },
        operations: {
          orders: posStats?.orders ?? 0,
          bookings: bookingStats?.bookings ?? 0,
          players: playerStats?.players ?? 0,
          slots,
          bookedSlots: bookedSlotStats?.bookedSlots ?? 0,
          occupancyPct:
            slots === 0
              ? 0
              : Math.round(((bookedSlotStats?.bookedSlots ?? 0) / slots) * 100),
        },
        dailyRevenue,
        dailyRounds,
        topProducts,
        paymentMix,
      };
    });
  });

  app.get("/api/ledger/trial-balance", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      const rows = await tx
        .select({
          code: ledgerAccounts.code,
          name: ledgerAccounts.name,
          type: ledgerAccounts.type,
          normalBalance: ledgerAccounts.normalBalance,
          debitCents: sql<number>`coalesce(sum(${ledgerEntries.debitCents}), 0)::int`,
          creditCents: sql<number>`coalesce(sum(${ledgerEntries.creditCents}), 0)::int`,
        })
        .from(ledgerAccounts)
        .leftJoin(
          ledgerEntries,
          and(
            eq(ledgerEntries.accountId, ledgerAccounts.id),
            eq(ledgerEntries.tenantId, auth.tenantId),
          ),
        )
        .where(eq(ledgerAccounts.tenantId, auth.tenantId))
        .groupBy(
          ledgerAccounts.code,
          ledgerAccounts.name,
          ledgerAccounts.type,
          ledgerAccounts.normalBalance,
        )
        .orderBy(asc(ledgerAccounts.code));

      return {
        accounts: rows.map((row) => ({
          ...row,
          balanceCents:
            row.normalBalance === "debit"
              ? row.debitCents - row.creditCents
              : row.creditCents - row.debitCents,
        })),
        totals: {
          debitCents: rows.reduce((sum, row) => sum + row.debitCents, 0),
          creditCents: rows.reduce((sum, row) => sum + row.creditCents, 0),
        },
      };
    });
  });
}
