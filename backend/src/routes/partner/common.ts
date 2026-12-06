import { sql, type SQL } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { jwtVerify, SignJWT } from "jose";
import { ZodError } from "zod";
import { config } from "../../config.js";
import type { Tx } from "../../db/client.js";
import { AppError, badRequest, forbidden, unauthorized } from "../../lib/errors.js";
import { randomCode } from "../../lib/ids.js";

const secret = new TextEncoder().encode(config.JWT_SECRET);
const issuer = "teegrid-partner";
const audience = "teegrid-partner-api";

export type PartnerClaims = {
  sub: string;
  tenantId: string;
  clientId: string;
  allowedTenantIds?: string[];
};

declare module "fastify" {
  interface FastifyRequest {
    partner: PartnerClaims | null;
  }
}

export async function signPartnerAccessToken(claims: PartnerClaims): Promise<string> {
  return new SignJWT({ ...claims, type: "partner_access" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secret);
}

export async function verifyPartnerAccessToken(token: string): Promise<PartnerClaims> {
  const { payload } = await jwtVerify(token, secret, { issuer, audience });

  if (payload.type !== "partner_access") {
    throw new Error("Invalid partner token");
  }

  return payload as unknown as PartnerClaims;
}

export async function partnerAuthenticate(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const header = request.headers.authorization;
  const token = header?.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    await reply
      .code(401)
      .send(
        jsonApiError(
          401,
          "unauthorized",
          "Unauthorized: Access is denied due to invalid credentials.",
        ),
      );
    return;
  }

  try {
    const claims = await verifyPartnerAccessToken(token);
    const orgMatch = request.url.match(
      /^\/partner_api\/v2\/organizations\/([0-9a-fA-F-]{36})(?:[/?]|$)/,
    );
    const requestedOrg = orgMatch?.[1];

    if (
      requestedOrg &&
      requestedOrg !== claims.tenantId &&
      (claims.allowedTenantIds ?? []).includes(requestedOrg)
    ) {
      request.partner = { ...claims, tenantId: requestedOrg };
    } else {
      request.partner = claims;
    }
  } catch {
    await reply
      .code(401)
      .send(
        jsonApiError(
          401,
          "unauthorized",
          "Unauthorized: Access is denied due to invalid credentials.",
        ),
      );
  }
}

export function partnerOf(request: FastifyRequest): PartnerClaims {
  if (!request.partner) {
    throw unauthorized();
  }

  return request.partner;
}

export function assertOrganization(request: FastifyRequest, organizationId: string): void {
  const partner = partnerOf(request);

  if (organizationId !== partner.tenantId) {
    throw forbidden("Forbidden: You don't have permission to access this resource.");
  }
}

export function jsonApiError(
  status: number,
  code: string,
  detail: string | string[],
): { errors: { status: string; code: string; detail: string | string[] }[] } {
  return { errors: [{ status: String(status), code, detail }] };
}

export function installPartnerParsers(app: FastifyInstance): void {
  app.addHook("onRequest", async (request, reply) => {
    if (
      !request.url.startsWith("/partner_api/v2") ||
      request.url.startsWith("/partner_api/v2/oauth/token")
    ) {
      return;
    }

    const accept = request.headers.accept ?? "";

    if (
      !accept.includes("application/vnd.api+json") &&
      !accept.includes("application/json")
    ) {
      await reply.code(403).type("text/html").send("");
    }
  });

  app.addContentTypeParser(
    "application/vnd.api+json",
    { parseAs: "string" },
    (_request, body, done) => {
      const text = body as string;

      if (text.length === 0) {
        done(null, {});
        return;
      }

      try {
        done(null, JSON.parse(text));
      } catch (error) {
        done(error as Error);
      }
    },
  );

  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_request, body, done) => {
      const text = body as string;

      if (text.length === 0) {
        done(null, {});
        return;
      }

      try {
        done(null, Object.fromEntries(new URLSearchParams(text)));
      } catch (error) {
        done(error as Error);
      }
    },
  );

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      if (error.statusCode === 422 && error.code === "UNPROCESSABLE_ENTITY") {
        return reply.code(422).send({
          error: { message: error.message },
          errors: [{ message: error.message }],
        });
      }

      return reply
        .code(error.statusCode)
        .send(
          jsonApiError(
            error.statusCode,
            error.code.toLowerCase(),
            error.detail ?? error.message,
          ),
        );
    }

    if (error instanceof ZodError) {
      return reply
        .code(400)
        .send(jsonApiError(400, "bad_request", error.issues[0]?.message ?? "Invalid request"));
    }

    request.log.error(error);
    return reply.code(500).send(jsonApiError(500, "internal_error", "Something went wrong"));
  });
}

export function assertKnownFilters(
  request: FastifyRequest,
  allowed: readonly string[],
): void {
  const query = request.query as Record<string, unknown>;
  const allowedKeys = new Set(allowed.map((key) => `filter[${key}]`));

  for (const key of Object.keys(query)) {
    const normalized = key.endsWith("[]") ? key.slice(0, -2) : key;

    if (normalized.startsWith("filter[") && !allowedKeys.has(normalized)) {
      throw badRequest("Invalid filter params");
    }
  }
}

export function queryValue(request: FastifyRequest, key: string): string | undefined {
  const value = (request.query as Record<string, unknown>)[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export function queryArray(request: FastifyRequest, key: string): string[] {
  const query = request.query as Record<string, unknown>;
  const value = query[key] ?? query[`${key}[]`];

  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }

  if (typeof value === "string") {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

export function queryArrayOnly(request: FastifyRequest, key: string): string[] {
  const value = (request.query as Record<string, unknown>)[key];

  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string");
  }

  return [];
}

export function pagination(request: FastifyRequest): { page: number; pageSize: number; offset: number } {
  const page = Math.max(1, Number(queryValue(request, "page[number]") ?? 1) || 1);
  const rawSize = queryValue(request, "page[size]");
  const parsedSize = rawSize === undefined ? 25 : Number(rawSize);
  const pageSize =
    parsedSize === 0
      ? 100
      : Math.min(100, Math.max(1, Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 25));

  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function pageMeta(page: number, pageSize: number, total: number) {
  return {
    page,
    page_size: pageSize,
    total,
    total_pages: Math.max(0, Math.ceil(total / pageSize)),
  };
}

export function resource(
  type: string,
  id: string | null,
  attributes: Record<string, unknown>,
  relationships?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    type,
    id,
    attributes,
    ...(relationships ? { relationships } : {}),
  };
}

export function relationship(type: string, id: string | null | undefined): { data: unknown } {
  return { data: id ? { type, id } : null };
}

export function manyRelationship(
  type: string,
  ids: (string | null | undefined)[],
): { data: { type: string; id: string }[] } {
  return {
    data: ids.filter((id): id is string => Boolean(id)).map((id) => ({ type, id })),
  };
}

export function document(data: unknown, included?: unknown[]): Record<string, unknown> {
  return { data, ...(included && included.length > 0 ? { included } : {}) };
}

export function collection(
  data: unknown[],
  meta?: Record<string, unknown>,
  included?: unknown[],
): Record<string, unknown> {
  return { data, ...(meta ? { meta } : {}), ...(included && included.length > 0 ? { included } : {}) };
}

export async function rows<T>(tx: Tx, statement: SQL): Promise<T[]> {
  return (await tx.execute(statement)) as unknown as T[];
}

export async function first<T>(tx: Tx, statement: SQL): Promise<T | undefined> {
  const result = await rows<T>(tx, statement);
  return result[0];
}

export function money(cents: number | null | undefined): number {
  return Number(((cents ?? 0) / 100).toFixed(2));
}

export function cents(value: unknown): number {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? Math.round(number * 100) : 0;
}

export function dateString(value: unknown): string | null {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return String(value).slice(0, 10);
}

export function timestampString(
  value: unknown,
  timeZone = "America/New_York",
): string | null {
  if (!value) {
    return null;
  }

  const parsed =
    value instanceof Date
      ? value
      : new Date(
          (String(value).includes("T")
            ? String(value)
            : String(value).replace(" ", "T")
          ).replace(/([+-]\d{2})$/, "$1:00"),
        );

  if (Number.isNaN(parsed.getTime())) {
    return String(value);
  }

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(parsed);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value ?? "00";
  const offsetPart = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  })
    .formatToParts(parsed)
    .find((entry) => entry.type === "timeZoneName")?.value;
  const offset =
    !offsetPart || offsetPart === "GMT"
      ? "+00:00"
      : offsetPart.replace("GMT", "").replace(/^([+-]\d{2})$/, "$1:00");

  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part(
    "minute",
  )}:${part("second")}.${String(parsed.getUTCMilliseconds()).padStart(3, "0")}${offset}`;
}

export function timeString(value: unknown): string {
  return String(value ?? "").slice(0, 5);
}

export function teeTimeFormat(value: unknown): string {
  const format = typeof value === "string" && value.length > 0 ? value : "normal";
  return format === "standard" ? "normal" : format;
}

export function bodyData(body: unknown): Record<string, unknown> {
  const payload = body as { data?: unknown } | undefined;
  return (payload?.data ?? {}) as Record<string, unknown>;
}

export function bodyAttributes(body: unknown): Record<string, unknown> {
  return (bodyData(body).attributes ?? {}) as Record<string, unknown>;
}

export function bodyRelationships(body: unknown): Record<string, unknown> {
  return (bodyData(body).relationships ?? {}) as Record<string, unknown>;
}

export function relationshipId(body: unknown, name: string): string | null {
  const relationship = bodyRelationships(body)[name] as
    | { data?: { id?: string } | null }
    | undefined;

  return relationship?.data?.id ?? null;
}

export function relationshipIds(body: unknown, name: string): string[] {
  const relationship = bodyRelationships(body)[name] as
    | { data?: { id?: string }[] | { id?: string } | null }
    | undefined;
  const data = relationship?.data;

  if (Array.isArray(data)) {
    return data.map((entry) => entry.id).filter((id): id is string => Boolean(id));
  }

  return data?.id ? [data.id] : [];
}

export function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw badRequest(`${field} is required`);
  }

  return value.trim();
}

export function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function partnerBookingReference(): string {
  return `${randomCode(4)}-${randomCode(4)}`;
}

export function sqlFilters(parts: SQL[]): SQL {
  return sql.join(parts, sql` and `);
}

export function uuidArray(values: string[]): SQL {
  return sql`string_to_array(${values.join(",")}, ',')::uuid[]`;
}

export function textArray(values: string[]): SQL {
  return sql`string_to_array(${values.join(",")}, ',')::text[]`;
}
