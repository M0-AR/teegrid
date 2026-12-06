import { randomBytes, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { db } from "../../db/client.js";
import { hashToken } from "../../lib/ids.js";
import { signPartnerAccessToken } from "./common.js";

type ClientRow = {
  tenant_id: string;
  client_id: string;
  client_secret_hash: string;
};

type RefreshRow = {
  id: string;
  tenant_id: string;
  client_id: string;
  expires_at: Date;
  revoked_at: Date | null;
};

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function oauthError(
  reply: FastifyReply,
  status: number,
  error: string,
  description: string,
): FastifyReply {
  return reply
    .code(status)
    .header("cache-control", "no-store")
    .header("pragma", "no-cache")
    .send({ error, error_description: description });
}

export async function partnerAuthRoutes(app: FastifyInstance): Promise<void> {
  const tokenHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const grantType = String(body.grant_type ?? "");
    const clientId = String(body.client_id ?? "");
    const clientSecret = String(body.client_secret ?? "");
    const refreshToken = String(body.refresh_token ?? "");

    if (grantType !== "refresh_token" || !clientId || !clientSecret || !refreshToken) {
      return oauthError(
        reply,
        400,
        "invalid_request",
        "grant_type=refresh_token, client_id, client_secret and refresh_token are required",
      );
    }

    const clients = (await db.execute(
      sql`select tenant_id, client_id, client_secret_hash from teegrid_partner_client_lookup(${clientId})`,
    )) as unknown as ClientRow[];
    const client = clients[0];

    if (!client || !safeEqual(client.client_secret_hash, hashToken(clientSecret))) {
      reply.header("www-authenticate", 'Basic realm="oauth"');
      return oauthError(reply, 401, "invalid_client", "Invalid client credentials");
    }

    const tokenHash = hashToken(refreshToken);
    const refreshRows = (await db.execute(
      sql`select id, tenant_id, client_id, expires_at, revoked_at from teegrid_partner_refresh_lookup(${tokenHash})`,
    )) as unknown as RefreshRow[];
    const refresh = refreshRows[0];

    if (
      !refresh ||
      refresh.client_id !== client.client_id ||
      refresh.tenant_id !== client.tenant_id ||
      new Date(refresh.expires_at).getTime() <= Date.now()
    ) {
      return oauthError(
        reply,
        400,
        "invalid_grant",
        "Refresh token is invalid or expired",
      );
    }

    if (refresh.revoked_at) {
      await db.execute(
        sql`select teegrid_partner_refresh_revoke_client(${client.tenant_id}, ${client.client_id})`,
      );

      return oauthError(
        reply,
        400,
        "invalid_grant",
        "Refresh token is invalid or expired",
      );
    }

    const nextRefresh = randomBytes(48).toString("base64url");
    const nextHash = hashToken(nextRefresh);
    const expiresAt = new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000);
    const rotatedRows = (await db.execute(
      sql`select teegrid_partner_refresh_rotate(${tokenHash}, ${nextHash}, ${expiresAt.toISOString()}) as rotated`,
    )) as unknown as { rotated: boolean }[];

    if (!rotatedRows[0]?.rotated) {
      return oauthError(
        reply,
        400,
        "invalid_grant",
        "Refresh token is invalid or expired",
      );
    }

    const orgRows = (await db.execute(
      sql`select tenant_id from teegrid_partner_allowed_orgs(${client.client_id})`,
    )) as unknown as { tenant_id: string }[];

    const accessToken = await signPartnerAccessToken({
      sub: `partner:${client.client_id}`,
      tenantId: client.tenant_id,
      clientId: client.client_id,
      allowedTenantIds: orgRows.map((row) => row.tenant_id),
    });

    return reply
      .header("cache-control", "no-store")
      .header("pragma", "no-cache")
      .send({
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 7200,
        refresh_token: nextRefresh,
        scope: "partner",
        created_at: Math.floor(Date.now() / 1000),
      });
  };

  app.post("/oauth/token", tokenHandler);
  app.post("/partner_api/v2/oauth/token", tokenHandler);
}
