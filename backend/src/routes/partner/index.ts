import { createHash } from "node:crypto";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { config } from "../../config.js";
import { AppError } from "../../lib/errors.js";
import { installPartnerParsers } from "./common.js";
import { partnerAuthRoutes } from "./auth.js";
import { partnerCatalogRoutes } from "./catalog.js";
import { partnerTeeTimeRoutes } from "./tee-times.js";
import { partnerReservationRoutes } from "./reservations.js";
import { partnerCustomerRoutes } from "./customers.js";
import { partnerAccountRoutes } from "./accounts.js";

const rateLimitRedis = new Redis(config.REDIS_URL, {
  lazyConnect: true,
  connectTimeout: 500,
  maxRetriesPerRequest: 1,
});
rateLimitRedis.on("error", () => undefined);

export async function partnerRoutes(app: FastifyInstance): Promise<void> {
  installPartnerParsers(app);
  app.decorateRequest("partner", null);

  app.addHook("onRequest", async (request, reply) => {
    if (
      !request.url.startsWith("/partner_api/v2") ||
      request.url.startsWith("/partner_api/v2/oauth/token")
    ) {
      return;
    }

    const accept = request.headers.accept ?? "";

    if (
      accept.includes("application/vnd.api+json") ||
      accept.includes("application/json")
    ) {
      return;
    }

    return reply.code(403).type("text/html").send("");
  });

  await app.register(rateLimit, {
    global: true,
    max: 200,
    timeWindow: "1 minute",
    hook: "onRequest",
    redis: rateLimitRedis,
    nameSpace: "teegrid-partner-rate:",
    skipOnError: true,
    keyGenerator: (request) => {
      const authorization = request.headers.authorization;

      if (authorization?.startsWith("Bearer ")) {
        return `token:${createHash("sha256").update(authorization.slice(7)).digest("hex")}`;
      }

      return `ip:${request.ip}`;
    },
    errorResponseBuilder: (_request, context) =>
      new AppError(
        429,
        "TOO_MANY_REQUESTS",
        `Rate limit exceeded. Retry in ${context.after}.`,
      ),
  });

  await app.register(partnerAuthRoutes);
  await app.register(partnerCatalogRoutes);
  await app.register(partnerTeeTimeRoutes);
  await app.register(partnerReservationRoutes);
  await app.register(partnerCustomerRoutes);
  await app.register(partnerAccountRoutes);
}
