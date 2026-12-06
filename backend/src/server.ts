import { buildApp } from "./app.js";
import { config } from "./config.js";
import { closeDb } from "./db/client.js";
import { relayNotifications, relayOutbox } from "./lib/outbox.js";

const app = await buildApp();

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, "shutting down");
  clearInterval(outboxTimer);
  await app.close();
  await closeDb();
  process.exit(0);
}

const outboxTimer = setInterval(() => {
  void relayOutbox()
    .then(() => relayNotifications())
    .catch((error) => app.log.error({ error }, "outbox relay failed"));
}, 30_000);
outboxTimer.unref();

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

try {
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
