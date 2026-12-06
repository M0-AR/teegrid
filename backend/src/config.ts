import { z } from "zod";

const insecureJwtSecret = "dev-jwt-secret-change-me-32-characters";
const insecureCookieSecret = "dev-cookie-secret-change-me-32-characters";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1).optional(),
    DATABASE_ADMIN_URL: z.string().min(1).optional(),
    APP_DB_PASSWORD: z.string().min(1).optional(),
    REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
    JWT_SECRET: z.string().min(32).default(insecureJwtSecret),
    COOKIE_SECRET: z.string().min(32).default(insecureCookieSecret),
    APP_ORIGIN: z.string().min(1).default("http://localhost:3000"),
    METRICS_TOKEN: z.string().min(16).optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV !== "production") {
      return;
    }

    if (value.JWT_SECRET === insecureJwtSecret) {
      context.addIssue({
        code: "custom",
        path: ["JWT_SECRET"],
        message: "Set a unique JWT_SECRET in production",
      });
    }

    if (value.COOKIE_SECRET === insecureCookieSecret) {
      context.addIssue({
        code: "custom",
        path: ["COOKIE_SECRET"],
        message: "Set a unique COOKIE_SECRET in production",
      });
    }
  });

export const config = schema.parse(process.env);

export const isProduction = config.NODE_ENV === "production";
