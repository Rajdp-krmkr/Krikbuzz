import express from "express";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { authRequired, adminRequired, signupHandler, loginHandler } from "./auth.js";
import { getBallsSince, getMatch, listMatches, enrichScorecard } from "./balls.js";
import { computeScorecard } from "./scorecard.js";
import {
  createPrediction,
  getLeaderboard,
  getUserPredictions,
  getPredictionCounts,
} from "./predictions.js";
import { getRecentChat, postChatMessage } from "./chat.js";
import { askMatch } from "./ask.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = join(__dirname, "..", "client", "dist");

export function createApp({ hub, simulator }) {
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  // Health contract
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Auth contract
  app.post("/api/auth/signup", signupHandler);
  app.post("/api/auth/login", loginHandler);

  // Matches & balls replay contract
  app.get("/api/matches", async (_req, res, next) => {
    try {
      const matches = await listMatches();
      res.json({ matches });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/matches/:id/balls", async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const since = Number(req.query.since ?? 0);
      const balls = await getBallsSince(req.params.id, since);
      res.json({ balls });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/matches/:id/scorecard", async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const balls = await getBallsSince(req.params.id, 0);
      const scorecard = enrichScorecard(computeScorecard(balls), match);
      res.json({ scorecard });
    } catch (err) {
      next(err);
    }
  });

  // Predictions & leaderboard contract
  app.post("/api/matches/:id/predictions", authRequired, async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const prediction = await createPrediction({
        matchId: req.params.id,
        userId: req.user.id,
        innings: req.body?.innings,
        over: req.body?.over,
        bucket: req.body?.bucket,
      });
      const counts = await getPredictionCounts(
        req.params.id,
        prediction.innings,
        prediction.over
      );
      hub.publishEvent(req.params.id, "prediction_votes", {
        type: "prediction_votes",
        matchId: req.params.id,
        innings: prediction.innings,
        over: prediction.over,
        counts,
      });
      res.status(201).json({ prediction, counts });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/matches/:id/predictions/summary", async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const innings = Number(req.query.innings ?? 1);
      const over = Number(req.query.over ?? 0);
      if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 0) {
        return res.status(400).json({ error: "Valid innings and over are required" });
      }
      const counts = await getPredictionCounts(req.params.id, innings, over);
      res.json({ innings, over, counts });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/matches/:id/predictions/me", authRequired, async (req, res, next) => {
    try {
      const predictions = await getUserPredictions(req.params.id, req.user.id);
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/matches/:id/leaderboard", async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const leaderboard = await getLeaderboard(req.params.id);
      res.json({ leaderboard });
    } catch (err) {
      next(err);
    }
  });

  // Fan chat contract
  app.get("/api/matches/:id/chat", async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const messages = await getRecentChat(req.params.id, req.query.limit);
      res.json({ messages });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/matches/:id/chat", authRequired, async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const message = await postChatMessage({
        matchId: req.params.id,
        user: req.user,
        text: req.body?.text,
        publishChat: hub.publishChat,
      });
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  });

  // Grounded AI Q&A contract
  app.post("/api/matches/:id/ask", async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const balls = await getBallsSince(req.params.id, 0);
      const result = await askMatch(req.body?.question, balls, match);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Admin-only simulator control contract
  app.post("/api/matches/:id/simulate", authRequired, adminRequired, async (req, res, next) => {
    try {
      const match = await getMatch(req.params.id);
      if (!match) return res.status(404).json({ error: "Match not found" });
      const alreadyRunning = simulator.isRunning(req.params.id);
      if (!alreadyRunning) {
        simulator.start(req.params.id);
      }
      const ball = req.body?.step ? await simulator.bowlOneBall(req.params.id) : null;
      res.json({
        status: "running",
        matchId: req.params.id,
        alreadyRunning,
        ...(ball ? { ball } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  // Serve built React client in production.
  if (existsSync(CLIENT_DIST)) {
    app.use(express.static(CLIENT_DIST));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/ws")) return next();
      res.sendFile(join(CLIENT_DIST, "index.html"));
    });
  }

  // Error handler
  app.use((err, _req, res, _next) => {
    const status = err.status || 500;
    if (status === 429 && err.retryAfterSec) {
      res.setHeader("Retry-After", String(err.retryAfterSec));
    }
    res.status(status).json({
      error: status >= 500 ? "Internal server error" : err.message,
    });
  });

  return app;
}
