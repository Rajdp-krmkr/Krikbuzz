import http from "node:http";
import { config, assertConfig } from "./config.js";
import { runMigrations, closePool } from "./db.js";
import { seedDatabase } from "./seed.js";
import { createHub } from "./hub.js";
import { createSimulator } from "./simulator.js";
import { createApp } from "./app.js";

export async function start({
  port = config.port,
  enableSimulator = config.simulatorEnabled,
  migrateAndSeed = true,
} = {}) {
  assertConfig();

  if (migrateAndSeed) {
    await runMigrations();
    await seedDatabase();
  }

  const hub = createHub();
  const simulator = createSimulator({ hub });
  const app = createApp({ hub, simulator });
  const server = http.createServer(app);

  await hub.attach(server);

  await new Promise((resolve) => {
    server.listen(port, "0.0.0.0", resolve);
  });

  if (enableSimulator) {
    simulator.start("demo");
  }

  const addr = server.address();
  console.log(`[krikbuzz] (${config.instanceId}) listening on http://localhost:${addr.port}`);

  const originalClose = server.close.bind(server);
  server.shutdown = async () => {
    simulator.stop();
    await hub.close();
    await new Promise((resolve) => originalClose(resolve));
    await closePool();
  };

  return server;
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith("index.js");
if (isDirectRun) {
  start().catch((err) => {
    console.error("[krikbuzz] Fatal boot error:", err.message);
    process.exit(1);
  });
}
