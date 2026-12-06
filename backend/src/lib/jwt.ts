import { jwtVerify, SignJWT } from "jose";
import { config } from "../config.js";
import type { UserRole } from "../db/schema.js";

const secret = new TextEncoder().encode(config.JWT_SECRET);
const issuer = "teegrid";
const audience = "teegrid-web";

export type AccessClaims = {
  sub: string;
  tenantId: string;
  role: UserRole;
  email: string;
  name: string;
};

export async function signAccessToken(claims: AccessClaims): Promise<string> {
  return new SignJWT({ ...claims, type: "access" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, secret, { issuer, audience });

  if (payload.type !== "access") {
    throw new Error("Invalid token type");
  }

  return payload as unknown as AccessClaims;
}
