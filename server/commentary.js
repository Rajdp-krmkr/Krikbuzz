import { complete, hasConfiguredLlm } from "./llm.js";
import { computeScorecard } from "./scorecard.js";
import { getBallsForInnings, updateBallCommentary } from "./balls.js";

export function fallbackCommentary(ball, scorecard) {
  const score = scorecard ? ` ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs}).` : "";
  if (ball.wicket) {
    return `OUT! ${ball.bowler} gets ${ball.batsman}!${score}`;
  }
  if (!ball.legal) {
    const label = ball.extraType === "no-ball" ? "No ball" : "Wide";
    return `${ball.bowler} to ${ball.batsman}, ${label}, ${ball.runs} run${ball.runs === 1 ? "" : "s"}.${score}`;
  }
  if (ball.runs === 6) return `${ball.bowler} to ${ball.batsman}, SIX! Over the ropes.${score}`;
  if (ball.runs === 4) return `${ball.bowler} to ${ball.batsman}, FOUR! Crisp boundary.${score}`;
  if (ball.runs === 0) return `${ball.bowler} to ${ball.batsman}, dot ball.${score}`;
  return `${ball.bowler} to ${ball.batsman}, ${ball.runs} run${ball.runs === 1 ? "" : "s"}.${score}`;
}

export function queueCommentary({ matchId, ball, scorecard, publishEvent }) {
  // Never block publishBall; run commentary generation off the hot path.
  setImmediate(async () => {
    let text = fallbackCommentary(ball, scorecard);

    if (hasConfiguredLlm()) {
      const prompt = [
        `Ball: innings ${ball.innings}, over ${ball.over}.${ball.ballInOver}`,
        `Bowler: ${ball.bowler}, Batsman: ${ball.batsman}`,
        `Runs: ${ball.runs}, Extras: ${ball.extras}${ball.extraType ? ` (${ball.extraType})` : ""}, Legal: ${ball.legal}, Wicket: ${ball.wicket}`,
        `Current score: ${scorecard.runs}/${scorecard.wickets} in ${scorecard.overs} overs`,
      ].join("\n");

      const generated = await complete({
        system:
          "Write exactly one crisp line of live cricket commentary (max 20 words) using ONLY the ball data provided. Do not invent names, speeds, or stats.",
        prompt,
        maxTokens: 45,
      });

      if (generated) {
        text = generated.replace(/^["']|["']$/g, "").split("\n")[0].trim();
      }
    }

    try {
      await updateBallCommentary(matchId, ball.seq, text);
      if (publishEvent) {
        publishEvent(matchId, "commentary", {
          type: "commentary",
          matchId,
          seq: ball.seq,
          commentary: text,
        });
      }
    } catch {
      // Non-fatal: ball is already persisted and delivered.
    }
  });
}

export function fallbackHighlights(balls, innings = 1) {
  const inningsBalls = balls.filter((b) => b.innings === innings);
  if (!inningsBalls.length) {
    return [
      "No legal deliveries recorded in this innings.",
      "Bowling figures unavailable.",
      "Highest over unavailable.",
    ];
  }

  const card = computeScorecard(inningsBalls);
  const topBatter = card.batting[0];
  const bestBowler = [...card.bowling].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs || a.name.localeCompare(b.name)
  )[0];

  const overTotals = new Map();
  for (const ball of inningsBalls) {
    overTotals.set(ball.over, (overTotals.get(ball.over) || 0) + (ball.runs ?? 0));
  }
  const bestOver = [...overTotals.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];

  return [
    topBatter
      ? `Top score: ${topBatter.name} with ${topBatter.runs} (${topBatter.balls} balls).`
      : "No batting highlights recorded.",
    bestBowler
      ? `Best bowling: ${bestBowler.name} ${bestBowler.wickets}/${bestBowler.runs} (${bestBowler.overs} ov).`
      : "No bowling highlights recorded.",
    bestOver
      ? `Biggest over: Over ${bestOver[0] + 1} produced ${bestOver[1]} runs.`
      : "No over highlights recorded.",
  ];
}

export function queueInningsSummary({ matchId, innings, battingTeam, publishEvent }) {
  setImmediate(async () => {
    try {
      const inningsBalls = await getBallsForInnings(matchId, innings);
      if (!inningsBalls.length) return;
      const card = computeScorecard(inningsBalls);
      const baseHighlights = fallbackHighlights(inningsBalls, innings);
      let summary = `${battingTeam || "Batting side"} finished on ${card.runs}/${card.wickets} in ${card.overs} overs (RR ${card.runRate}).`;
      let highlights = baseHighlights;

      if (hasConfiguredLlm()) {
        const raw = await complete({
          system:
            "Summarize this cricket innings in 1 short sentence followed by 3 bullet highlights using ONLY the provided facts. Do not invent numbers.",
          prompt: `${summary}\nFacts:\n- ${baseHighlights.join("\n- ")}`,
          maxTokens: 140,
        });
        if (raw) {
          const lines = raw
            .split("\n")
            .map((line) => line.replace(/^[-*•\d.]+\s*/, "").trim())
            .filter(Boolean);
          if (lines.length >= 4) {
            summary = lines[0];
            highlights = lines.slice(1, 4);
          }
        }
      }

      if (publishEvent) {
        publishEvent(matchId, "innings_summary", {
          type: "innings_summary",
          matchId,
          innings,
          summary,
          highlights: highlights.slice(0, 3),
        });
      }
    } catch {
      // Non-fatal bonus summary.
    }
  });
}
