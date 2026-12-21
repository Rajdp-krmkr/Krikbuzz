import { query } from "./db.js";
import { isAbusive } from "./moderation.js";

const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

// In-memory sliding window per user per process.
// Multi-instance deployments should move this counter to Redis sorted sets.
const userWindows = new Map();

export function checkRateLimit(userId, now = Date.now()) {
  const key = String(userId);
  const cutoff = now - WINDOW_MS;
  const recent = (userWindows.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= MAX_MESSAGES) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000));
    userWindows.set(key, recent);
    return { allowed: false, retryAfterSec };
  }
  recent.push(now);
  userWindows.set(key, recent);
  return { allowed: true, retryAfterSec: 0 };
}

export function resetRateLimits() {
  userWindows.clear();
}

export async function getRecentChat(matchId, limit = 50) {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 100);
  const result = await query(
    `SELECT id, match_id, user_id, name, text, created_at
     FROM chat_messages
     WHERE match_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [matchId, safeLimit]
  );
  return result.rows
    .map((row) => ({
      id: String(row.id),
      matchId: row.match_id,
      userId: String(row.user_id),
      name: row.name,
      text: row.text,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    }))
    .reverse();
}

export async function postChatMessage({ matchId, user, text, publishChat }) {
  const cleaned = String(text ?? "").trim();
  if (!cleaned) {
    const err = new Error("Message text is required");
    err.status = 400;
    throw err;
  }
  if (cleaned.length > 280) {
    const err = new Error("Message must be 280 characters or fewer");
    err.status = 400;
    throw err;
  }

  const rate = checkRateLimit(user.id);
  if (!rate.allowed) {
    const err = new Error(`Rate limit exceeded: max ${MAX_MESSAGES} messages per 10 seconds`);
    err.status = 429;
    err.retryAfterSec = rate.retryAfterSec;
    throw err;
  }

  if (await isAbusive(cleaned)) {
    const err = new Error("Message blocked by moderation");
    err.status = 422;
    throw err;
  }

  const result = await query(
    `INSERT INTO chat_messages (match_id, user_id, name, text)
     VALUES ($1, $2, $3, $4)
     RETURNING id, match_id, user_id, name, text, created_at`,
    [matchId, user.id, user.name, cleaned]
  );
  const row = result.rows[0];
  const message = {
    type: "chat",
    id: String(row.id),
    matchId: row.match_id,
    userId: String(row.user_id),
    name: row.name,
    text: row.text,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };

  if (publishChat) {
    publishChat(matchId, message);
  }
  return message;
}
