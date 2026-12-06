import { createHash } from "node:crypto";
import { Redis } from "ioredis";
import { config } from "../config.js";
import { AppError } from "./errors.js";

const windowMs = 60_000;
const maxAttempts = 10;

const redis = new Redis(config.REDIS_URL, {
  lazyConnect: true,
  connectTimeout: 400,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: () => null,
});
redis.on("error", () => undefined);

const memory = new Map<string, { count: number; resetAt: number }>();

function reject(): never {
  throw new AppError(
    429,
    "TOO_MANY_REQUESTS",
    "Too many sign-in attempts. Try again in a minute.",
  );
}

export async function enforceLoginRateLimit(key: string): Promise<void> {
  const hashed = createHash("sha256").update(key).digest("hex");
  const redisKey = `teegrid:login:${hashed}`;

  try {
    if (redis.status === "wait") {
      await redis.connect();
    }

    const count = await redis.incr(redisKey);

    if (count === 1) {
      await redis.pexpire(redisKey, windowMs);
    }

    if (count > maxAttempts) {
      reject();
    }

    return;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
  }

  const now = Date.now();
  const entry = memory.get(hashed);

  if (!entry || entry.resetAt <= now) {
    memory.set(hashed, { count: 1, resetAt: now + windowMs });
    return;
  }

  entry.count += 1;

  if (entry.count > maxAttempts) {
    reject();
  }

  if (memory.size > 10_000) {
    for (const [entryKey, value] of memory) {
      if (value.resetAt <= now) {
        memory.delete(entryKey);
      }
    }
  }
}
