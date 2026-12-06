import { sql } from "drizzle-orm";
import { db, type Tx } from "../db/client.js";

export type OutboxInput = {
  tenantId: string;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload?: Record<string, unknown>;
};

export async function enqueueOutbox(tx: Tx, input: OutboxInput): Promise<void> {
  await tx.execute(sql`
    insert into outbox_events (
      tenant_id, event_type, aggregate_type, aggregate_id, payload
    ) values (
      ${input.tenantId}, ${input.eventType}, ${input.aggregateType},
      ${input.aggregateId}, ${JSON.stringify(input.payload ?? {})}::jsonb
    )
  `);
}

export async function relayOutbox(limit = 20): Promise<number> {
  let sent = 0;

  for (let index = 0; index < limit; index += 1) {
    const claimed = (await db.execute(sql`
      select * from teegrid_outbox_claim(1)
    `)) as unknown as {
      id: string;
      tenant_id: string;
      event_type: string;
      aggregate_type: string;
      aggregate_id: string;
      payload: Record<string, unknown>;
    }[];

    const event = claimed[0];

    if (!event) {
      break;
    }

    await db.execute(sql`select teegrid_notification_enqueue_from_outbox(${event.id})`);
    await db.execute(sql`select teegrid_outbox_mark_sent(${event.id})`);
    sent += 1;
  }

  return sent;
}

export async function relayNotifications(limit = 20): Promise<number> {
  let sent = 0;

  for (let index = 0; index < limit; index += 1) {
    const claimed = (await db.execute(sql`
      select * from teegrid_notification_claim(1)
    `)) as unknown as {
      id: string;
      tenant_id: string;
      channel: string;
      recipient: string;
      template: string;
      subject: string | null;
      body: string;
      attempts: number;
    }[];

    const notification = claimed[0];

    if (!notification) {
      break;
    }

    try {
      await db.execute(sql`select teegrid_notification_mark_sent(${notification.id})`);
      sent += 1;
    } catch (error) {
      await db.execute(
        sql`select teegrid_notification_mark_failed(${notification.id}, ${String(error)})`,
      );
    }
  }

  return sent;
}
