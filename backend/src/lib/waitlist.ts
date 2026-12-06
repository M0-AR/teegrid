import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";

export async function offerWaitlistForSlot(
  tx: Tx,
  tenantId: string,
  slotId: string,
  expiresMinutes = 30,
): Promise<void> {
  const slots = (await tx.execute(sql`
    select id, course_id, play_date, start_time
    from tee_slots
    where tenant_id = ${tenantId} and id = ${slotId}
  `)) as unknown as {
    id: string;
    course_id: string;
    play_date: string | Date;
    start_time: string;
  }[];

  const slot = slots[0];

  if (!slot) {
    return;
  }

  await tx.execute(sql`
    update waitlist_entries
    set status = 'offered', offered_slot_id = ${slot.id},
        offer_expires_at = now() + (${expiresMinutes} || ' minutes')::interval,
        updated_at = now()
    where id = (
      select id from waitlist_entries
      where tenant_id = ${tenantId}
        and course_id = ${slot.course_id}
        and play_date = ${slot.play_date}
        and status = 'waiting'
        and ${slot.start_time}::time between earliest_time and latest_time
      order by priority desc, created_at
      limit 1
      for update skip locked
    )
  `);
}
