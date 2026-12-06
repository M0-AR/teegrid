import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { badRequest, conflict, unprocessable } from "./errors.js";
import { first } from "../routes/partner/common.js";

export type IdempotencyRequest = {
  key: string;
  fingerprint: string;
};

export type IdempotencyOutcome =
  | { kind: "new" }
  | { kind: "replay"; status: number; body: unknown };

const PENDING_TTL = sql`interval '24 hours'`;

function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(
        Object.entries(item as Record<string, unknown>).sort(([left], [right]) =>
          left.localeCompare(right),
        ),
      );
    }

    return item;
  });
}

export function requestFingerprint(method: string, route: string, body: unknown): string {
  return createHash("sha256")
    .update(`${method.toUpperCase()}\n${route}\n${stableStringify(body ?? null)}`)
    .digest("hex");
}

export function idempotencyRequest(
  headers: Record<string, string | string[] | undefined>,
  method: string,
  route: string,
  body: unknown,
): IdempotencyRequest | null {
  const raw = headers["idempotency-key"];

  if (raw === undefined) {
    return null;
  }

  const key = Array.isArray(raw) ? raw[0] : raw;

  if (!key || key.length > 255 || /[\u0000-\u001f\u007f]/.test(key)) {
    throw badRequest("Idempotency-Key must be 1-255 printable characters");
  }

  return { key, fingerprint: requestFingerprint(method, route, body) };
}

export async function beginIdempotent(
  tx: Tx,
  tenantId: string,
  request: IdempotencyRequest | null,
): Promise<IdempotencyOutcome> {
  if (!request) {
    return { kind: "new" };
  }

  await tx.execute(
    sql`
      delete from idempotency_keys
      where tenant_id = ${tenantId}
        and key = ${request.key}
        and response_body is null
        and created_at < now() - ${PENDING_TTL}
    `,
  );

  const inserted = await first<{ id: string }>(
    tx,
    sql`
      insert into idempotency_keys (tenant_id, key, request_hash)
      values (${tenantId}, ${request.key}, ${request.fingerprint})
      on conflict (tenant_id, key) do nothing
      returning id
    `,
  );

  if (inserted) {
    return { kind: "new" };
  }

  const existing = await first<{
    request_hash: string;
    response_status: number | null;
    response_body: unknown;
  }>(
    tx,
    sql`
      select request_hash, response_status, response_body
      from idempotency_keys
      where tenant_id = ${tenantId} and key = ${request.key}
    `,
  );

  if (!existing) {
    return { kind: "new" };
  }

  if (existing.request_hash !== request.fingerprint) {
    throw unprocessable("Idempotency-Key was already used with a different request payload");
  }

  if (existing.response_body !== null) {
    return {
      kind: "replay",
      status: existing.response_status ?? 200,
      body: existing.response_body,
    };
  }

  throw conflict(
    "A request with this Idempotency-Key is still being processed",
    "IDEMPOTENCY_KEY_IN_PROGRESS",
  );
}

export async function completeIdempotent(
  tx: Tx,
  tenantId: string,
  request: IdempotencyRequest | null,
  status: number,
  body: unknown,
): Promise<void> {
  if (!request) {
    return;
  }

  await tx.execute(
    sql`
      update idempotency_keys
      set response_status = ${status}, response_body = ${JSON.stringify(body)}::jsonb
      where tenant_id = ${tenantId} and key = ${request.key}
    `,
  );
}
