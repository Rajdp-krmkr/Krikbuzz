import { query, withClient } from "./db.js";
import { computeScorecard } from "./scorecard.js";

function mapBall(row) {
  return {
    seq: Number(row.seq),
    matchId: row.match_id,
    innings: Number(row.innings),
    over: Number(row.over),
    ballInOver: Number(row.ball_in_over),
    legal: Boolean(row.legal),
    runs: Number(row.runs),
    extras: Number(row.extras),
    extraType: row.extra_type || null,
    wicket: Boolean(row.wicket),
    batsman: row.batsman,
    bowler: row.bowler,
    commentary: row.commentary || "",
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}

export async function getMatch(matchId) {
  const result = await query(
    `SELECT id, title, status, team_a, team_b, batting_team, bowling_team, venue, overs_limit, created_at
     FROM matches
     WHERE id = $1`,
    [matchId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    teamA: row.team_a,
    teamB: row.team_b,
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    venue: row.venue,
    oversLimit: Number(row.overs_limit),
  };
}

export async function listMatches() {
  const result = await query(
    `SELECT id, title, status, team_a, team_b, batting_team, bowling_team, venue, overs_limit
     FROM matches
     ORDER BY created_at ASC`
  );
  const matches = [];
  for (const row of result.rows) {
    const balls = await getBallsSince(row.id, 0);
    const scorecard = enrichScorecard(computeScorecard(balls), {
      teamA: row.team_a,
      teamB: row.team_b,
    });
    matches.push({
      id: row.id,
      title: row.title,
      status: row.status,
      teamA: row.team_a,
      teamB: row.team_b,
      battingTeam: scorecard.battingTeam,
      bowlingTeam: scorecard.bowlingTeam,
      venue: row.venue,
      oversLimit: Number(row.overs_limit),
      scorecard,
    });
  }
  return matches;
}

export function enrichScorecard(scorecard, match) {
  const isSecond = scorecard.innings === 2;
  return {
    ...scorecard,
    battingTeam: isSecond ? match.teamB : match.teamA,
    bowlingTeam: isSecond ? match.teamA : match.teamB,
  };
}

export async function getBallsSince(matchId, since = 0) {
  const safeSince = Number.isFinite(Number(since)) ? Math.max(0, Math.floor(Number(since))) : 0;
  const result = await query(
    `SELECT match_id, seq, innings, over, ball_in_over, legal, runs, extras, extra_type,
            wicket, batsman, bowler, commentary, created_at
     FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC`,
    [matchId, safeSince]
  );
  return result.rows.map(mapBall);
}

export async function getBallsForInnings(matchId, innings) {
  const result = await query(
    `SELECT match_id, seq, innings, over, ball_in_over, legal, runs, extras, extra_type,
            wicket, batsman, bowler, commentary, created_at
     FROM balls
     WHERE match_id = $1 AND innings = $2
     ORDER BY seq ASC`,
    [matchId, innings]
  );
  return result.rows.map(mapBall);
}

// Allocate seq inside a transaction locking the match row so two writers
// can never emit the same sequence number for a match.
export async function insertBall(matchId, ball) {
  return withClient(async (client) => {
    await client.query("BEGIN");
    try {
      const lock = await client.query(`SELECT id FROM matches WHERE id = $1 FOR UPDATE`, [matchId]);
      if (lock.rowCount === 0) {
        const err = new Error(`Match not found: ${matchId}`);
        err.status = 404;
        throw err;
      }

      const maxRes = await client.query(
        `SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = $1`,
        [matchId]
      );
      const seq = Number(maxRes.rows[0].max_seq) + 1;

      const insertRes = await client.query(
        `INSERT INTO balls (
           match_id, seq, innings, over, ball_in_over, legal, runs, extras, extra_type,
           wicket, batsman, bowler, commentary
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING match_id, seq, innings, over, ball_in_over, legal, runs, extras, extra_type,
                   wicket, batsman, bowler, commentary, created_at`,
        [
          matchId,
          seq,
          ball.innings,
          ball.over,
          ball.ballInOver ?? 0,
          Boolean(ball.legal),
          ball.runs ?? 0,
          ball.extras ?? 0,
          ball.extraType ?? null,
          Boolean(ball.wicket),
          ball.batsman,
          ball.bowler,
          ball.commentary ?? "",
        ]
      );

      await client.query("COMMIT");
      return mapBall(insertRes.rows[0]);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  });
}

export async function updateBallCommentary(matchId, seq, commentary) {
  await query(
    `UPDATE balls SET commentary = $3 WHERE match_id = $1 AND seq = $2`,
    [matchId, seq, commentary]
  );
}

export async function hasOverStarted(matchId, innings, over) {
  const result = await query(
    `SELECT 1 FROM balls WHERE match_id = $1 AND innings = $2 AND over = $3 LIMIT 1`,
    [matchId, innings, over]
  );
  return result.rowCount > 0;
}

export async function resetMatch(matchId) {
  return withClient(async (client) => {
    await client.query("BEGIN");
    try {
      await client.query(`DELETE FROM balls WHERE match_id = $1`, [matchId]);
      await client.query(`DELETE FROM predictions WHERE match_id = $1`, [matchId]);
      await client.query(
        `UPDATE matches SET batting_team = team_a, bowling_team = team_b, status = 'live' WHERE id = $1`,
        [matchId]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  });
}
