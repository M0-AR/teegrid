import { and, eq, isNull } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant, db } from "../db/client.js";
import {
  refreshTokens,
  tenants,
  users,
  type TenantBrand,
  type UserRole,
} from "../db/schema.js";
import { isProduction } from "../config.js";
import { unauthorized } from "../lib/errors.js";
import { hashToken } from "../lib/ids.js";
import { signAccessToken } from "../lib/jwt.js";
import { enforceLoginRateLimit } from "../lib/login-rate-limit.js";
import { verifyPassword } from "../lib/password.js";
import { issueRefreshToken, revokeRefreshToken } from "../lib/refresh.js";
import { writeAudit } from "../lib/audit.js";
import { authOf, authenticate } from "../plugins/auth.js";

const loginSchema = z.object({
  slug: z.string().min(1).max(80),
  email: z.string().email(),
  password: z.string().min(1).max(200),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

type LoginRow = {
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  tenant_timezone: string;
  tenant_currency: string;
  tenant_locale: string;
  tenant_brand: TenantBrand;
  user_id: string;
  user_name: string;
  user_role: UserRole;
  user_status: string;
  user_password_hash: string;
};

type RefreshRow = {
  token_id: string;
  tenant_id: string;
  user_id: string;
  expires_at: string;
  revoked_at: string | null;
  tenant_name: string;
  tenant_slug: string;
  tenant_timezone: string;
  tenant_currency: string;
  tenant_locale: string;
  tenant_brand: TenantBrand;
  user_name: string;
  user_email: string;
  user_role: UserRole;
  user_status: string;
};

const cookieBase = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax" as const,
  path: "/",
};

function setSessionCookies(
  reply: FastifyReply,
  accessToken: string,
  refreshToken: string,
): void {
  reply.setCookie("teegrid_access", accessToken, { ...cookieBase, maxAge: 15 * 60 });
  reply.setCookie("teegrid_refresh", refreshToken, { ...cookieBase, maxAge: 30 * 24 * 60 * 60 });
}

function clearSessionCookies(reply: FastifyReply): void {
  reply.clearCookie("teegrid_access", { path: "/" });
  reply.clearCookie("teegrid_refresh", { path: "/" });
}

function sessionPayload(row: {
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  tenant_timezone: string;
  tenant_currency: string;
  tenant_locale: string;
  tenant_brand: TenantBrand;
  user_id: string;
  user_name: string;
  user_role: UserRole;
}, email: string) {
  return {
    tenant: {
      id: row.tenant_id,
      name: row.tenant_name,
      slug: row.tenant_slug,
      timezone: row.tenant_timezone,
      currency: row.tenant_currency,
      locale: row.tenant_locale,
      brand: row.tenant_brand,
    },
    user: {
      id: row.user_id,
      name: row.user_name,
      email,
      role: row.user_role,
    },
  };
}

async function refreshCookieToken(request: FastifyRequest, bodyToken?: string): Promise<string | null> {
  return bodyToken ?? request.cookies?.teegrid_refresh ?? null;
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post("/api/auth/login", async (request, reply) => {
    const body = loginSchema.parse(request.body);
    await enforceLoginRateLimit(`${request.ip}:${body.slug}:${body.email.toLowerCase()}`);
    const rows = (await db.execute(sql`
      select * from teegrid_login_lookup(${body.slug}, ${body.email})
    `)) as unknown as LoginRow[];
    const row = rows[0];

    if (!row) {
      throw unauthorized("Email or password is incorrect");
    }

    const valid = await verifyPassword(body.password, row.user_password_hash);

    if (!valid) {
      throw unauthorized("Email or password is incorrect");
    }

    if (row.user_status !== "active") {
      throw unauthorized("This account is not active");
    }

    const { token, expiresAt } = await withTenant(row.tenant_id, async (tx) => {
      await tx
        .update(users)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(users.id, row.user_id));

      const issued = await issueRefreshToken(tx, row.tenant_id, row.user_id);

      await writeAudit(tx, {
        tenantId: row.tenant_id,
        actorId: row.user_id,
        action: "auth.login",
        entityType: "user",
        entityId: row.user_id,
        ip: request.ip,
        userAgent: request.headers["user-agent"] ?? null,
      });

      return issued;
    });

    const accessToken = await signAccessToken({
      sub: row.user_id,
      tenantId: row.tenant_id,
      role: row.user_role,
      email: body.email,
      name: row.user_name,
    });

    setSessionCookies(reply, accessToken, token);
    reply.header("cache-control", "no-store");

    return {
      ...sessionPayload(row, body.email),
      accessToken,
      refreshExpiresAt: expiresAt.toISOString(),
    };
  });

  app.post("/api/auth/refresh", async (request, reply) => {
    const body = refreshSchema.parse(request.body ?? {});
    const token = await refreshCookieToken(request, body.refreshToken);

    if (!token) {
      throw unauthorized("Refresh token is required");
    }

    const rows = (await db.execute(sql`
      select * from teegrid_refresh_lookup(${hashToken(token)})
    `)) as unknown as RefreshRow[];
    const row = rows[0];

    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      clearSessionCookies(reply);
      throw unauthorized("Your session has expired");
    }

    if (row.revoked_at) {
      await withTenant(row.tenant_id, async (tx) => {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(refreshTokens.userId, row.user_id),
              isNull(refreshTokens.revokedAt),
            ),
          );
      });

      clearSessionCookies(reply);
      throw unauthorized("Your session has expired");
    }

    if (row.user_status !== "active") {
      clearSessionCookies(reply);
      throw unauthorized("This account is not active");
    }

    const issued = await withTenant(row.tenant_id, async (tx) => {
      const [revoked] = await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.id, row.token_id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });

      if (!revoked) {
        throw unauthorized("This refresh token has already been used");
      }

      return issueRefreshToken(tx, row.tenant_id, row.user_id);
    });

    const accessToken = await signAccessToken({
      sub: row.user_id,
      tenantId: row.tenant_id,
      role: row.user_role,
      email: row.user_email,
      name: row.user_name,
    });

    setSessionCookies(reply, accessToken, issued.token);
    reply.header("cache-control", "no-store");

    return {
      ...sessionPayload(row, row.user_email),
      accessToken,
      refreshExpiresAt: issued.expiresAt.toISOString(),
    };
  });

  app.get("/api/auth/me", { preHandler: [authenticate] }, async (request, reply) => {
    const auth = authOf(request);
    reply.header("cache-control", "no-store");

    return withTenant(auth.tenantId, async (tx) => {
      const [tenant] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.id, auth.tenantId))
        .limit(1);
      const [user] = await tx
        .select()
        .from(users)
        .where(eq(users.id, auth.sub))
        .limit(1);

      if (!tenant || !user) {
        throw unauthorized("Session is no longer valid");
      }

      return {
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          timezone: tenant.timezone,
          currency: tenant.currency,
          locale: tenant.locale,
          brand: tenant.brand,
          settings: tenant.settings,
        },
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatarUrl: user.avatarUrl,
        },
      };
    });
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = await refreshCookieToken(request);

    if (token) {
      const rows = (await db.execute(sql`
        select tenant_id from teegrid_refresh_lookup(${hashToken(token)})
      `)) as unknown as { tenant_id: string }[];
      const row = rows[0];

      if (row) {
        await withTenant(row.tenant_id, async (tx) => {
          await revokeRefreshToken(tx, token);
        });
      }
    }

    clearSessionCookies(reply);
    return { ok: true };
  });
}
