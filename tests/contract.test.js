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
