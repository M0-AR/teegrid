import { createHash } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { auditLog } from "../db/schema.js";

export type AuditInput = {
  tenantId: string;
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
};

export async function writeAudit(tx: Tx, input: AuditInput): Promise<void> {
  const [previous] = await tx
    .select({ hash: auditLog.hash })
    .from(auditLog)
    .where(eq(auditLog.tenantId, input.tenantId))
    .orderBy(desc(auditLog.id))
    .limit(1);

  const body = JSON.stringify({
    tenantId: input.tenantId,
    actorId: input.actorId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    at: new Date().toISOString(),
  });

  const hash = createHash("sha256")
    .update(`${previous?.hash ?? ""}${body}`)
    .digest("hex");

  await tx.insert(auditLog).values({
    tenantId: input.tenantId,
    actorId: input.actorId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    before: input.before ?? null,
    after: input.after ?? null,
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    prevHash: previous?.hash ?? null,
    hash,
  });
}
