import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { collectDefaultMetrics, Counter, Histogram, Registry } from "prom-client";
import { ZodError } from "zod";
import { config, isProduction } from "./config.js";
import { db } from "./db/client.js";
import { AppError } from "./lib/errors.js";
import { analyticsRoutes } from "./routes/analytics.js";
import { authRoutes } from "./routes/auth.js";
import { bookingRoutes } from "./routes/bookings.js";
import { bootstrapRoutes } from "./routes/bootstrap.js";
import { customerRoutes } from "./routes/customers.js";
import { eventRoutes } from "./routes/events.js";
import { partnerRoutes } from "./routes/partner/index.js";
import { posRoutes } from "./routes/pos.js";
import { notificationRoutes } from "./routes/notifications.js";
import { settingsRoutes } from "./routes/settings.js";
import { subscriptionRoutes } from "./routes/subscriptions.js";
import { teeSheetRoutes } from "./routes/tee-sheet.js";
import { waitlistRoutes } from "./routes/waitlist.js";

const metrics = new Registry();
collectDefaultMetrics({ register: metrics });

const httpRequests = new Counter({
  name: "teegrid_http_requests_total",
  help: "Total HTTP requests by method, route, and status.",
  labelNames: ["method", "route", "status"],
  registers: [metrics],
});

const httpRequestDuration = new Histogram({
  name: "teegrid_http_request_duration_seconds",
  help: "HTTP request duration in seconds by method, route, and status.",
  labelNames: ["method", "route", "status"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metrics],
});

function metricsAuthorized(request: FastifyRequest): boolean {
  if (!config.METRICS_TOKEN) {
    return !isProduction;
  }

  const provided = Buffer.from(request.headers.authorization ?? "");
  const expected = Buffer.from(`Bearer ${config.METRICS_TOKEN}`);

  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "req.headers['x-api-key']",
          "res.headers['set-cookie']",
          "body.password",
          "body.client_secret",
          "body.refresh_token",
          "body.access_token",
        ],
        censor: "[REDACTED]",
      },
      ...(isProduction ? {} : { transport: { target: "pino-pretty" } }),
    },
    trustProxy: true,
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, {
    origin: [config.APP_ORIGIN],
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });
  await app.register(cookie, { secret: config.COOKIE_SECRET });
  await app.register(swagger, {
    openapi: {
      info: {
        title: "TeeGrid API",
        description: "The living operating system for modern golf clubs.",
        version: "0.1.0",
      },
      servers: [{ url: "http://localhost:4000" }],
    },
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.decorateRequest("auth", null);

  app.addHook("onResponse", async (request, reply) => {
    const route = request.routeOptions.url ?? "unmatched";
    const labels = {
      method: request.method,
      route,
      status: String(reply.statusCode),
    };

    httpRequests.inc(labels);
    httpRequestDuration.observe(labels, reply.elapsedTime / 1000);
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: { code: error.code, message: error.message },
      });
    }

    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: error.issues[0]?.message ?? "Invalid request",
          issues: error.issues,
        },
      });
    }

    const fastifyError = error as { validation?: unknown; message?: string };

    if (fastifyError.validation) {
      return reply.code(400).send({
        error: { code: "VALIDATION_ERROR", message: fastifyError.message ?? "Invalid request" },
      });
    }

    request.log.error(error);
    return reply.code(500).send({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong" },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: { code: "NOT_FOUND", message: `Route ${request.method} ${request.url} not found` },
    });
  });

  app.get("/healthz", async () => ({ status: "ok" }));

  app.get("/readyz", async (_request, reply) => {
    try {
      await db.execute(sql`select 1`);
      return { status: "ok" };
    } catch {
      return reply.code(503).send({ status: "unavailable" });
    }
  });

  app.get("/metrics", async (request, reply) => {
    if (!metricsAuthorized(request)) {
      return reply.code(404).send({
        error: { code: "NOT_FOUND", message: "Route GET /metrics not found" },
      });
    }

    reply.header("content-type", metrics.contentType);
    return metrics.metrics();
  });

  await app.register(authRoutes);
  await app.register(bootstrapRoutes);
  await app.register(teeSheetRoutes);
  await app.register(eventRoutes);
  await app.register(bookingRoutes);
  await app.register(customerRoutes);
  await app.register(posRoutes);
  await app.register(analyticsRoutes);
  await app.register(settingsRoutes);
  await app.register(notificationRoutes);
  await app.register(subscriptionRoutes);
  await app.register(waitlistRoutes);
  await app.register(partnerRoutes);

  return app;
}
