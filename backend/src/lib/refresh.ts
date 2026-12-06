import { and, eq, isNull } from "drizzle-orm";
import type { Tx } from "../db/client.js";
import { refreshTokens } from "../db/schema.js";
import { hashToken, newRefreshToken } from "./ids.js";

const refreshTtlMs = 30 * 24 * 60 * 60 * 1000;

export async function issueRefreshToken(
  tx: Tx,
  tenantId: string,
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = newRefreshToken();
  const expiresAt = new Date(Date.now() + refreshTtlMs);

  await tx.insert(refreshTokens).values({
    tenantId,
    userId,
    tokenHash: hashToken(token),
    expiresAt,
  });

  return { token, expiresAt };
}

export async function revokeRefreshToken(tx: Tx, token: string): Promise<void> {
  await tx
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(refreshTokens.tokenHash, hashToken(token)), isNull(refreshTokens.revokedAt)));
}
