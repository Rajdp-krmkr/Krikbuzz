import { complete, hasConfiguredLlm } from "./llm.js";
import { computeScorecard } from "./scorecard.js";
import { getBallsForInnings, updateBallCommentary } from "./balls.js";

function pick(options, seed) {
  return options[Math.abs(seed) % options.length];
}

// Spoiler-free pre-ball broadcast lead-in shown before the delivery outcome is revealed.
export function generateRunupLine({ bowler, batsman, over = 0, innings = 1, seed = 0 }) {
  const baseLines = [
    `${bowler} turns at the top of his mark — steaming in to ${batsman}!`,
    `Chalo, next ball! ${bowler} sprints in to ${batsman}, stadium buzzing!`,
    `Eyes locked between ${bowler} and ${batsman}. Here comes the next delivery…`,
    `${bowler} runs in hard to ${batsman}. Tension building on every ball!`,
    `Crowd finds its voice as ${bowler} charges in to face ${batsman}.`,
    `All quiet for a split second… ${bowler} ready to deliver to ${batsman}!`,
    `${bowler} adjusts his grip and sets off toward ${batsman}. Dekhte hain kya hota hai!`,
    `Back to the mark, big breath — ${bowler} moving in briskly to ${batsman}!`,
  ];

  const deathLines = [
    `Death overs pressure! ${bowler} steaming in to ${batsman}, every run counts now!`,
    `High-voltage moment! ${bowler} charges in to ${batsman} — hearts racing!`,
  ];

  const powerplayLines = [
    `Powerplay energy! ${bowler} runs in sharply to ${batsman}, field up!`,
    `Early fireworks possible — ${bowler} strides in to ${batsman}!`,
  ];

  const chaseLines = [
    `Chase on! ${bowler} sets off to ${batsman}, crucial delivery coming up!`,
    `Under the lights in the chase — ${bowler} powering in to ${batsman}!`,
  ];

  let pool = baseLines;
  if (over >= 16) pool = [...baseLines, ...deathLines];
  else if (over < 6) pool = [...baseLines, ...powerplayLines];
  if (innings === 2) pool = [...pool, ...chaseLines];

  return pick(pool, seed);
}

export function fallbackCommentary(ball, scorecard) {
  const score = scorecard ? ` ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs}).` : "";
  const seed = Number(ball.seq || 0);

  if (ball.wicket) {
    return pick(
      [
        `OUT! ${ball.bowler} strikes! ${ball.batsman} has to walk back. What a breakthrough — stadium erupts!${score}`,
        `Wicket! Dhamaka delivery from ${ball.bowler} and ${ball.batsman} is gone! Big moment in the game.${score}`,
        `GONE! ${ball.bowler} gets the better of ${ball.batsman}. Kamaal ki bowling!${score}`,
      ],
      seed
    );
  }
  if (!ball.legal) {
    const label = ball.extraType === "no-ball" ? "No ball" : "Wide";
    return pick(
      [
        `${ball.bowler} strays and it's a ${label.toLowerCase()}! Free run for the batting side.${score}`,
        `${label} called! Pressure showing on ${ball.bowler}, ${ball.batsman} will happily take that extra.${score}`,
      ],
      seed
    );
  }
  if (ball.runs === 6) {
    return pick(
      [
        `SIX! Kya shot hai! ${ball.batsman} launches ${ball.bowler} straight over the ropes. Pure dhamaka!${score}`,
        `MASSIVE SIX! ${ball.batsman} connects cleanly off ${ball.bowler} — boundary ke paar, crowd goes wild!${score}`,
        `BOOM! ${ball.batsman} sends ${ball.bowler} sailing into the stands. Zabardast strike!${score}`,
      ],
      seed
    );
  }
  if (ball.runs === 4) {
    return pick(
      [
        `FOUR! Kadak timing from ${ball.batsman} off ${ball.bowler}. Races away to the rope!${score}`,
        `FOUR! Wah, what a crisp shot by ${ball.batsman}! ${ball.bowler} had no answer to that one.${score}`,
        `Cracked for FOUR! ${ball.batsman} finds the gap off ${ball.bowler}. Pure class!${score}`,
      ],
      seed
    );
  }
  if (ball.runs === 0) {
    return pick(
      [
        `Dot ball! Tight line from ${ball.bowler} to ${ball.batsman}. Pressure building nicely.${score}`,
        `No run! Shabaash, ${ball.bowler} keeps ${ball.batsman} quiet on that one.${score}`,
        `Good delivery by ${ball.bowler}, straight back with nothing taken. Tense stuff!${score}`,
      ],
      seed
    );
  }
  if (ball.runs === 1) {
    return pick(
      [
        `Smart single! ${ball.batsman} rotates the strike off ${ball.bowler}. Keeps the scoreboard ticking.${score}`,
        `Quick one taken by ${ball.batsman} off ${ball.bowler}. Good running between the wickets!${score}`,
      ],
      seed
    );
  }
  return pick(
    [
      `${ball.runs} runs! ${ball.batsman} works ${ball.bowler} into space and pushes hard for every run.${score}`,
      `Lovely placement by ${ball.batsman} off ${ball.bowler} — ${ball.runs} well-run!${score}`,
    ],
    seed
  );
}

export function queueCommentary({ matchId, ball, scorecard, publishEvent }) {
  // Never block publishBall; run commentary generation off the hot path.
  // Returns a promise that resolves when either AI or fallback commentary is persisted & broadcast.
  return new Promise((resolve) => {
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
            "You are an energetic, passionate Indian cricket broadcaster calling a live match. " +
            "Write 1 to 2 lively, human sentences (max 32 words) in mostly English, naturally sprinkling 1 light Hindi cricket phrase in English script (e.g., shabaash, zabardast, kamaal, dhamaka, kadak, wah, kya shot hai, boundary ke paar). " +
            "Bring real stadium energy. Use ONLY the provided ball data — never invent speeds, field positions, shot types you can't confirm, or extra stats.",
          prompt,
          maxTokens: 120,
        });

        if (generated) {
          text = generated.replace(/^["']|["']$/g, "").replace(/\s+/g, " ").trim();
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
      } finally {
        resolve(text);
      }
    });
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
