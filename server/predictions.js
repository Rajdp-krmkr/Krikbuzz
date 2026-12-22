import { query } from "./db.js";
import { hasOverStarted } from "./balls.js";
import { runsBucket, predictionPoints } from "./scorecard.js";

const VALID_BUCKETS = new Set(["0-5", "6-10", "11+"]);

export async function createPrediction({ matchId, userId, innings, over, bucket }) {
  const parsedInnings = Number(innings);
  const parsedOver = Number(over);
  const cleanBucket = String(bucket ?? "").trim();

  if (![1, 2].includes(parsedInnings)) {
    const err = new Error("innings must be 1 or 2");
    err.status = 400;
    throw err;
  }
  if (!Number.isInteger(parsedOver) || parsedOver < 0 || parsedOver > 50) {
    const err = new Error("over must be a non-negative integer");
    err.status = 400;
    throw err;
  }
  if (!VALID_BUCKETS.has(cleanBucket)) {
    const err = new Error("bucket must be 0-5, 6-10, or 11+");
    err.status = 400;
    throw err;
  }

  const started = await hasOverStarted(matchId, parsedInnings, parsedOver);
  if (started) {
    const err = new Error("Predictions are locked once the over has started");
    err.status = 409;
    throw err;
  }

  try {
    const result = await query(
      `INSERT INTO predictions (match_id, user_id, innings, over, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, user_id, innings, over, bucket, points, created_at`,
      [matchId, userId, parsedInnings, parsedOver, cleanBucket]
    );
    const row = result.rows[0];
    return {
      id: String(row.id),
      matchId: row.match_id,
      userId: String(row.user_id),
      innings: Number(row.innings),
      over: Number(row.over),
      bucket: row.bucket,
      points: row.points === null ? null : Number(row.points),
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    };
  } catch (err) {
    if (err.code === "23505") {
      const conflict = new Error("You have already predicted this over");
      conflict.status = 409;
      throw conflict;
    }
    throw err;
  }
}

export async function getUserPredictions(matchId, userId) {
  const result = await query(
    `SELECT id, match_id, user_id, innings, over, bucket, points, created_at
     FROM predictions
     WHERE match_id = $1 AND user_id = $2
     ORDER BY innings DESC, over DESC`,
    [matchId, userId]
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    matchId: row.match_id,
    userId: String(row.user_id),
    innings: Number(row.innings),
    over: Number(row.over),
    bucket: row.bucket,
    points: row.points === null ? null : Number(row.points),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  }));
}

export async function scoreOver(matchId, innings, over) {
  const ballsRes = await query(
    `SELECT COALESCE(SUM(runs), 0) AS over_runs
     FROM balls
     WHERE match_id = $1 AND innings = $2 AND over = $3`,
    [matchId, innings, over]
  );
  const actualRuns = Number(ballsRes.rows[0].over_runs);
  const actualBucket = runsBucket(actualRuns);

  const pendingRes = await query(
    `SELECT id, bucket
     FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over = $3 AND points IS NULL`,
    [matchId, innings, over]
  );

  for (const row of pendingRes.rows) {
    const pts = predictionPoints(row.bucket, actualBucket);
    await query(`UPDATE predictions SET points = $2 WHERE id = $1`, [row.id, pts]);
  }

  return { actualRuns, actualBucket, scoredCount: pendingRes.rowCount };
}

export async function getPredictionCounts(matchId, innings, over) {
  const result = await query(
    `SELECT bucket, COUNT(*)::int AS count
     FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over = $3
     GROUP BY bucket`,
    [matchId, Number(innings), Number(over)]
  );
  const counts = { "0-5": 0, "6-10": 0, "11+": 0, total: 0 };
  for (const row of result.rows) {
    if (counts[row.bucket] !== undefined) {
      counts[row.bucket] = Number(row.count);
      counts.total += Number(row.count);
    }
  }
  return counts;
}

export async function getLeaderboard(matchId) {
  const result = await query(
    `SELECT u.id AS user_id,
            u.name AS name,
            COALESCE(SUM(p.points), 0) AS points,
            COUNT(p.id) FILTER (WHERE p.points = 10) AS exact_hits,
            COUNT(p.id) FILTER (WHERE p.points IS NOT NULL) AS scored_picks
     FROM predictions p
     JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1
     GROUP BY u.id, u.name
     ORDER BY points DESC, exact_hits DESC, u.name ASC`,
    [matchId]
  );
  return result.rows.map((row) => ({
    userId: String(row.user_id),
    name: row.name,
    points: Number(row.points),
    exactHits: Number(row.exact_hits),
    scoredPicks: Number(row.scored_picks),
  }));
}
