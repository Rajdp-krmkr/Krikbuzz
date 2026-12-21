import { createClient } from "redis";
import { config } from "./config.js";

const CHANNEL_PREFIX = "krikbuzz:";

export function createRedisBus({ onMessage }) {
  let publisher = null;
  let subscriber = null;
  let ready = false;

  async function start() {
    if (!config.redisUrl) {
      console.log("[redis] REDIS_URL not set; running single-instance hub.");
      return false;
    }

    try {
      publisher = createClient({ url: config.redisUrl });
      subscriber = createClient({ url: config.redisUrl });

      publisher.on("error", () => {});
      subscriber.on("error", () => {});

      await Promise.all([publisher.connect(), subscriber.connect()]);
      await subscriber.pSubscribe(`${CHANNEL_PREFIX}*`, (raw, channel) => {
        try {
          const parsed = JSON.parse(raw);
          const matchId = parsed.matchId;
          if (matchId && parsed.payload) {
            onMessage(matchId, parsed.payload);
          }
        } catch {
          // Ignore malformed pub/sub payloads.
        }
      });

      ready = true;
      console.log(`[redis] Pub/sub connected (${config.instanceId}).`);
      return true;
    } catch {
      console.log("[redis] Unavailable; falling back to single-instance hub.");
      await stop();
      return false;
    }
  }

  async function publish(matchId, eventName, payload) {
    if (!ready || !publisher) return false;
    try {
      await publisher.publish(
        `${CHANNEL_PREFIX}match:${matchId}:${eventName}`,
        JSON.stringify({ matchId, payload, origin: config.instanceId })
      );
      return true;
    } catch {
      return false;
    }
  }

  async function stop() {
    ready = false;
    const tasks = [];
    if (subscriber) {
      tasks.push(subscriber.quit().catch(() => {}));
      subscriber = null;
    }
    if (publisher) {
      tasks.push(publisher.quit().catch(() => {}));
      publisher = null;
    }
    await Promise.all(tasks);
  }

  return {
    start,
    publish,
    stop,
    isReady: () => ready,
  };
}
