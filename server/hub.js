import { WebSocketServer, WebSocket } from "ws";
import { getBallsSince } from "./balls.js";
import { createRedisBus } from "./redisBus.js";

export function createHub() {
  // Map<matchId, Set<clientState>>
  const rooms = new Map();
  let wss = null;
  let heartbeat = null;

  const redisBus = createRedisBus({
    onMessage: (matchId, payload) => {
      fanOutLocal(matchId, payload);
    },
  });

  function sendJson(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  function fanOutLocal(matchId, payload) {
    const clients = rooms.get(matchId);
    if (!clients || clients.size === 0) return;

    const encoded = JSON.stringify(payload);
    for (const client of clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.replaying) {
        // Buffer live events while replay from Postgres is in flight so
        // missed balls always arrive in strict seq order before live ones.
        client.buffer.push(payload);
      } else {
        client.ws.send(encoded);
      }
    }
  }

  function publishEvent(matchId, eventName, payload) {
    // If Redis pub/sub is connected, Redis delivers to every instance (including this one).
    // If Redis is down or unconfigured, fan out locally immediately.
    if (redisBus.isReady()) {
      void redisBus.publish(matchId, eventName, payload);
    } else {
      fanOutLocal(matchId, payload);
    }
  }

  function publishBall(matchId, ball) {
    publishEvent(matchId, "ball", {
      type: "ball",
      ...ball,
    });
  }

  function publishChat(matchId, chatMessage) {
    publishEvent(matchId, "chat", {
      type: "chat",
      ...chatMessage,
    });
  }

  function publishLeaderboard(matchId, leaderboard) {
    publishEvent(matchId, "leaderboard", {
      type: "leaderboard",
      matchId,
      leaderboard,
    });
  }

  function addClient(matchId, client) {
    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(client);
  }

  function removeClient(matchId, client) {
    const clients = rooms.get(matchId);
    if (!clients) return;
    clients.delete(client);
    if (clients.size === 0) rooms.delete(matchId);
  }

  async function attach(server) {
    await redisBus.start();

    wss = new WebSocketServer({ server, path: "/ws" });

    wss.on("connection", async (ws, req) => {
      const url = new URL(req.url || "/ws", "http://127.0.0.1");
      const matchId = url.searchParams.get("matchId") || "demo";
      const rawSince = Number(url.searchParams.get("since") || 0);
      const since = Number.isFinite(rawSince) ? Math.max(0, Math.floor(rawSince)) : 0;

      const client = {
        ws,
        replaying: true,
        buffer: [],
        alive: true,
      };

      ws.on("pong", () => {
        client.alive = true;
      });

      // Step 1: Subscribe immediately and buffer any live balls during DB replay.
      addClient(matchId, client);

      const cleanup = () => removeClient(matchId, client);
      ws.on("close", cleanup);
      ws.on("error", cleanup);

      try {
        // Step 2: Replay every stored ball with seq > since in ascending order.
        const missed = await getBallsSince(matchId, since);
        const sentSeqs = new Set();
        let maxSentSeq = since;

        for (const ball of missed) {
          if (ws.readyState !== WebSocket.OPEN) break;
          sendJson(ws, { type: "ball", ...ball });
          sentSeqs.add(ball.seq);
          if (ball.seq > maxSentSeq) maxSentSeq = ball.seq;
        }

        // Step 3: Flush buffered live events, de-duplicating balls by seq.
        const buffered = client.buffer;
        client.buffer = [];
        client.replaying = false;

        for (const payload of buffered) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (payload.type === "ball") {
            if (sentSeqs.has(payload.seq) || payload.seq <= maxSentSeq) continue;
            sentSeqs.add(payload.seq);
            if (payload.seq > maxSentSeq) maxSentSeq = payload.seq;
          }
          sendJson(ws, payload);
        }
      } catch {
        client.replaying = false;
        client.buffer = [];
        sendJson(ws, { type: "error", message: "Failed to replay missed deliveries" });
      }
    });

    heartbeat = setInterval(() => {
      if (!wss) return;
      for (const clients of rooms.values()) {
        for (const client of clients) {
          if (!client.alive) {
            client.ws.terminate();
            continue;
          }
          client.alive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30_000);
  }

  async function close() {
    if (heartbeat) {
      clearInterval(heartbeat);
      heartbeat = null;
    }
    if (wss) {
      await new Promise((resolve) => wss.close(resolve));
      wss = null;
    }
    await redisBus.stop();
  }

  return {
    attach,
    close,
    publishBall,
    publishChat,
    publishLeaderboard,
    publishEvent,
    clientCount: (matchId) => rooms.get(matchId)?.size || 0,
  };
}
