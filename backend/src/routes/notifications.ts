import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withTenant } from "../db/client.js";
import { notFound } from "../lib/errors.js";
import { relayNotifications, relayOutbox } from "../lib/outbox.js";
import { authOf, authenticate, requireRole } from "../plugins/auth.js";

const listQuery = z.object({
  status: z.enum(["pending", "processing", "sent", "failed"]).optional(),
  channel: z.enum(["email", "sms"]).optional(),
});

export async function notificationRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/notifications", { preHandler: [authenticate] }, async (request) => {
    const auth = authOf(request);
    const query = listQuery.parse(request.query);

    return withTenant(auth.tenantId, async (tx) => {
      const filters = [sql`tenant_id = ${auth.tenantId}`];

      if (query.status) filters.push(sql`status = ${query.status}`);
      if (query.channel) filters.push(sql`channel = ${query.channel}`);

      const notifications = (await tx.execute(sql`
        select id, outbox_event_id, channel, recipient, template, subject, body,
          status, provider, attempts, next_attempt_at, last_error, sent_at,
          created_at, updated_at
        from notification_deliveries
        where ${sql.join(filters, sql` and `)}
        order by created_at desc
        limit 200
      `)) as unknown as Record<string, unknown>[];

      return { notifications };
    });
  });

  app.post(
    "/api/notifications/:id/retry",
    { preHandler: [authenticate, requireRole("owner", "manager", "assistant")] },
    async (request) => {
      const auth = authOf(request);
      const params = z.object({ id: z.string().uuid() }).parse(request.params);

      return withTenant(auth.tenantId, async (tx) => {
        const updated = (await tx.execute(sql`
          update notification_deliveries
          set status = 'pending', next_attempt_at = now(), last_error = null,
              locked_at = null, updated_at = now()
          where tenant_id = ${auth.tenantId} and id = ${params.id}
            and status in ('failed', 'sent')
          returning *
        `)) as unknown as Record<string, unknown>[];

        if (!updated[0]) {
          throw notFound("Retryable notification not found");
        }

        return { notification: updated[0] };
      });
    },
  );

  app.post(
    "/api/notifications/relay",
    { preHandler: [authenticate, requireRole("owner", "manager")] },
    async () => {
      const outbox = await relayOutbox();
      const delivered = await relayNotifications();

      return { outbox_events: outbox, notifications: delivered };
    },
  );
}
