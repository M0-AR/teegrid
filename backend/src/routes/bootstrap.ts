import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { withTenant } from "../db/client.js";
import {
  bookings,
  courses,
  customers,
  products,
  teeSlots,
  tenants,
  users,
} from "../db/schema.js";
import { addDays, todayInTimezone } from "../lib/dates.js";
import { authOf, authenticate } from "../plugins/auth.js";

export async function bootstrapRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/bootstrap", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);

    return withTenant(auth.tenantId, async (tx) => {
      const [tenant] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.id, auth.tenantId))
        .limit(1);

      const timeZone = tenant?.timezone ?? "Asia/Riyadh";
      const today = todayInTimezone(timeZone);
      const yesterday = addDays(today, -1);

      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, auth.sub))
        .limit(1);
      const courseRows = await tx
        .select()
        .from(courses)
        .where(eq(courses.tenantId, auth.tenantId))
        .orderBy(courses.sortOrder);

      const bookingStatsFor = async (date: string) => {
        const [stats] = await tx
          .select({
            bookings: sql<number>`count(*)::int`,
            revenueCents: sql<number>`coalesce(sum(${bookings.totalCents}), 0)::int`,
          })
          .from(bookings)
          .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
          .where(
            and(
              eq(bookings.tenantId, auth.tenantId),
              eq(teeSlots.playDate, date),
              inArray(bookings.status, ["confirmed", "checked_in"]),
            ),
          );

        return stats ?? { bookings: 0, revenueCents: 0 };
      };

      const slotStatsFor = async (date: string) => {
        const [stats] = await tx
          .select({
            total: sql<number>`count(*)::int`,
            booked: sql<number>`count(*) filter (where exists (
              select 1 from bookings b
              where b.slot_id = tee_slots.id
                and b.tenant_id = ${auth.tenantId}
                and b.status in ('confirmed', 'checked_in')
            ))::int`,
          })
          .from(teeSlots)
          .where(and(eq(teeSlots.tenantId, auth.tenantId), eq(teeSlots.playDate, date)));

        return stats ?? { total: 0, booked: 0 };
      };

      const todayBookingStats = await bookingStatsFor(today);
      const yesterdayBookingStats = await bookingStatsFor(yesterday);
      const todaySlotStats = await slotStatsFor(today);
      const yesterdaySlotStats = await slotStatsFor(yesterday);

      const [customerStats] = await tx
        .select({
          total: sql<number>`count(*)::int`,
          newThisWeek: sql<number>`count(*) filter (where ${customers.createdAt} >= now() - interval '7 days')::int`,
        })
        .from(customers)
        .where(eq(customers.tenantId, auth.tenantId));

      const [productStats] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(products)
        .where(and(eq(products.tenantId, auth.tenantId), eq(products.active, true)));

      const recentBookings = await tx
        .select({
          id: bookings.id,
          ref: bookings.bookingRef,
          status: bookings.status,
          totalCents: bookings.totalCents,
          createdAt: bookings.createdAt,
          playDate: teeSlots.playDate,
          startTime: teeSlots.startTime,
          customerFirst: customers.firstName,
          customerLast: customers.lastName,
        })
        .from(bookings)
        .innerJoin(teeSlots, eq(bookings.slotId, teeSlots.id))
        .leftJoin(customers, eq(bookings.customerId, customers.id))
        .where(eq(bookings.tenantId, auth.tenantId))
        .orderBy(desc(bookings.createdAt))
        .limit(6);

      return {
        date: today,
        tenant: tenant
          ? {
              id: tenant.id,
              name: tenant.name,
              slug: tenant.slug,
              timezone: tenant.timezone,
              currency: tenant.currency,
              locale: tenant.locale,
              brand: tenant.brand,
              settings: tenant.settings,
            }
          : null,
        user: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              role: user.role,
              avatarUrl: user.avatarUrl,
            }
          : null,
        courses: courseRows,
        metrics: {
          todayBookings: todayBookingStats.bookings,
          todayRevenueCents: todayBookingStats.revenueCents,
          yesterdayBookings: yesterdayBookingStats.bookings,
          yesterdayRevenueCents: yesterdayBookingStats.revenueCents,
          customers: customerStats?.total ?? 0,
          newCustomers7d: customerStats?.newThisWeek ?? 0,
          todaySlots: todaySlotStats.total,
          todayBookedSlots: todaySlotStats.booked,
          yesterdaySlots: yesterdaySlotStats.total,
          yesterdayBookedSlots: yesterdaySlotStats.booked,
          products: productStats?.total ?? 0,
        },
        recentBookings,
      };
    });
  });
}
