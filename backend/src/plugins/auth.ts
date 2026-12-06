import type { FastifyReply, FastifyRequest } from "fastify";
import type { UserRole } from "../db/schema.js";
import { unauthorized } from "../lib/errors.js";
import { verifyAccessToken, type AccessClaims } from "../lib/jwt.js";

declare module "fastify" {
  interface FastifyRequest {
    auth: AccessClaims | null;
  }
}

export function authOf(request: FastifyRequest): AccessClaims {
  if (!request.auth) {
    throw unauthorized();
  }

  return request.auth;
}

function tokenFromRequest(request: FastifyRequest): string | null {
  const header = request.headers.authorization;

  if (header?.startsWith("Bearer ")) {
    return header.slice(7);
  }

  return request.cookies?.teegrid_access ?? null;
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const token = tokenFromRequest(request);

  if (!token) {
    await reply.code(401).send({
      error: { code: "UNAUTHORIZED", message: "Authentication required" },
    });
    return;
  }

  try {
    request.auth = await verifyAccessToken(token);
  } catch {
    await reply.code(401).send({
      error: { code: "UNAUTHORIZED", message: "Your session has expired" },
    });
  }
}

export function requireRole(...roles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const auth = authOf(request);

    if (!roles.includes(auth.role)) {
      await reply.code(403).send({
        error: { code: "FORBIDDEN", message: "You do not have permission to do that" },
      });
    }
  };
}
