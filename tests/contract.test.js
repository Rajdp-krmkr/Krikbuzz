import { describe, it, expect } from "vitest";
import WebSocket from "ws";

// Integration tests run when KRIKBUZZ_INTEGRATION=1 and Postgres is up.
// Example: KRIKBUZZ_INTEGRATION=1 npx vitest run tests/contract.test.js
const runIntegration = process.env.KRIKBUZZ_INTEGRATION === "1";

describe.skipIf(!runIntegration)("contract & integration", () => {
  it("verifies health, auth, roles, replay, predictions, chat, and ask", async () => {
    const { start } = await import("../server/index.js");
    const server = await start({ port: 0, enableSimulator: false });
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      // Health
      const health = await fetch(`${base}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ status: "ok" });

      // Signup fan
      const email = `fan-${Date.now()}@example.com`;
      const signup = await fetch(`${base}/api/auth/signup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password: "password123", name: "Test Fan" }),
      });
      expect(signup.status).toBe(201);
      const created = await signup.json();
      expect(created.user.role).toBe("fan");
      expect(created.user.password_hash).toBeUndefined();

      // Fan forbidden from simulate
      const forbid = await fetch(`${base}/api/matches/demo/simulate`, {
        method: "POST",
        headers: { authorization: `Bearer ${created.token}` },
      });
      expect(forbid.status).toBe(403);

      // Matches list
      const matchesRes = await fetch(`${base}/api/matches`);
      expect(matchesRes.status).toBe(200);
      const matchesBody = await matchesRes.json();
      expect(matchesBody.matches.some((m) => m.id === "demo")).toBe(true);

      // Chat moderation 422
      const abusive = await fetch(`${base}/api/matches/demo/chat`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${created.token}`,
        },
        body: JSON.stringify({ text: "You idiot" }),
      });
      expect(abusive.status).toBe(422);

      // Ask contract
      const ask = await fetch(`${base}/api/matches/demo/ask`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: "What is the weather?" }),
      });
      expect(ask.status).toBe(200);
      const askBody = await ask.json();
      expect(typeof askBody.answer).toBe("string");

      // Chat rate limit: 5 messages allowed, 6th returns 429
      const chatUserEmail = `rate-${Date.now()}@example.com`;
      const chatSignup = await fetch(`${base}/api/auth/signup`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: chatUserEmail, password: "password123", name: "Rate Fan" }),
      });
      const { token: rateToken } = await chatSignup.json();
      const chatStatuses = [];
      for (let i = 0; i < 6; i += 1) {
        const res = await fetch(`${base}/api/matches/demo/chat`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${rateToken}`,
          },
          body: JSON.stringify({ text: `Come on India ${i + 1}!` }),
        });
        chatStatuses.push(res.status);
      }
      expect(chatStatuses.slice(0, 5).every((s) => s === 201)).toBe(true);
      expect(chatStatuses[5]).toBe(429);

      // Prediction duplicate 409 (future over) & locked over 409 (existing over)
      const predUrl = `${base}/api/matches/demo/predictions`;
      const authHeaders = {
        "content-type": "application/json",
        authorization: `Bearer ${created.token}`,
      };
      const firstPick = await fetch(predUrl, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ innings: 2, over: 20, bucket: "6-10" }),
      });
      expect(firstPick.status).toBe(201);
      const dupPick = await fetch(predUrl, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ innings: 2, over: 20, bucket: "11+" }),
      });
      expect(dupPick.status).toBe(409);

      const ballsRes = await fetch(`${base}/api/matches/demo/balls?since=0`);
      const { balls } = await ballsRes.json();
      if (balls.length > 0) {
        const lockedPick = await fetch(predUrl, {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            innings: balls[0].innings,
            over: balls[0].over,
            bucket: "0-5",
          }),
        });
        expect(lockedPick.status).toBe(409);
      }

      // WS reconnect replay: returns missed balls strictly after since in ascending seq order
      if (balls.length >= 2) {
        const since = balls[0].seq;
        const expectedSeqs = balls.slice(1).map((b) => b.seq);
        const replayed = await new Promise((resolve, reject) => {
          const port = server.address().port;
          const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${since}`);
          const got = [];
          const timer = setTimeout(() => {
            ws.close();
            resolve(got);
          }, 1500);
          ws.on("error", (err) => {
            clearTimeout(timer);
            reject(err);
          });
          ws.on("message", (raw) => {
            const msg = JSON.parse(String(raw));
            if (msg.type === "ball") {
              got.push(msg.seq);
              if (got.length >= expectedSeqs.length) {
                clearTimeout(timer);
                ws.close();
                resolve(got);
              }
            }
          });
        });
        expect(replayed).toEqual(expectedSeqs);
      }
    } finally {
      await server.shutdown();
    }
  });

  it("fans out a live ball to 50 concurrent WebSocket clients within 1s", async () => {
    const { start } = await import("../server/index.js");
    const server = await start({ port: 0, enableSimulator: false });
    const port = server.address().port;
    const base = `http://127.0.0.1:${port}`;
    try {
      const login = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: process.env.ADMIN_EMAIL || "admin@krikbuzz.local",
          password: process.env.ADMIN_PASSWORD,
        }),
      });
      const { token } = await login.json();

      const sockets = [];
      const received = [];
      const clients = 50;

      await Promise.all(
        Array.from({ length: clients }, () =>
          new Promise((resolve, reject) => {
            const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=999999`);
            sockets.push(ws);
            ws.once("open", resolve);
            ws.once("error", reject);
            ws.once("message", (raw) => {
              const msg = JSON.parse(String(raw));
              if (msg.type === "ball") received.push(Date.now());
            });
          })
        )
      );

      const started = Date.now();
      await fetch(`${base}/api/matches/demo/simulate`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ step: true }),
      });

      const deadline = started + 1000;
      while (received.length < clients && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 10));
      }

      for (const ws of sockets) ws.close();
      expect(received.length).toBe(clients);
      expect(Math.max(...received) - started).toBeLessThan(1000);
    } finally {
      await server.shutdown();
    }
  });
});
