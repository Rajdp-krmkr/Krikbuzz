import { complete, hasConfiguredLlm } from "./llm.js";
import { computeScorecard } from "./scorecard.js";
import { enrichScorecard } from "./balls.js";

const REFUSAL_MESSAGE = "I can only answer from this match's stored balls.";

const OUT_OF_SCOPE_PATTERNS = [
  /\bweather\b/i,
  /\brain\b/i,
  /\btoss\b/i,
  /\bpitch\b/i,
  /\battendance\b/i,
  /\bcrowd\b/i,
  /\bworld cup\b/i,
  /\bcareer\b/i,
  /\bipl\b/i,
  /\bnext match\b/i,
  /\bwho will win\b/i,
  /\bpredict\b/i,
  /\bhighest ever\b/i,
  /\bhead to head\b/i,
  /\bcoach\b/i,
  /\bempire|umpire\b/i,
];

export function numbersIn(text) {
  const matches = String(text ?? "").match(/\d+(?:\.\d+)?/g) || [];
  return matches.map(Number);
}

function collectAllowedNumbers(value, set = new Set()) {
  if (typeof value === "number" && Number.isFinite(value)) {
    set.add(value);
    set.add(Math.round(value));
  } else if (typeof value === "string") {
    for (const num of numbersIn(value)) {
      set.add(num);
    }
  } else if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, set);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectAllowedNumbers(item, set);
  }
  return set;
}

// Guardrail: reject any candidate answer containing a number not present in
// the computed facts object so the LLM can never fabricate stats.
export function answerFromFacts(question, facts, candidateText) {
  const cleanQuestion = String(question ?? "").trim();
  if (!cleanQuestion) return REFUSAL_MESSAGE;
  if (OUT_OF_SCOPE_PATTERNS.some((pattern) => pattern.test(cleanQuestion))) {
    return REFUSAL_MESSAGE;
  }

  const candidate = String(candidateText ?? "").trim();
  if (!candidate) return REFUSAL_MESSAGE;

  const allowed = collectAllowedNumbers(facts);
  const usedNumbers = numbersIn(candidate);
  for (const num of usedNumbers) {
    if (!allowed.has(num)) {
      return REFUSAL_MESSAGE;
    }
  }
  return candidate;
}

export function buildFacts(balls, match) {
  const ordered = [...balls].sort((a, b) => a.seq - b.seq);
  const base = computeScorecard(ordered);
  const card = match ? enrichScorecard(base, match) : base;

  const inningsBalls = ordered.filter((b) => b.innings === card.innings);
  const lastOverIndex = inningsBalls.length ? inningsBalls[inningsBalls.length - 1].over : null;
  const lastOverBalls =
    lastOverIndex === null ? [] : inningsBalls.filter((b) => b.over === lastOverIndex);
  const lastOverRuns = lastOverBalls.reduce((sum, b) => sum + (b.runs ?? 0), 0);
  const lastOverWickets = lastOverBalls.filter((b) => b.wicket).length;
  const extras = inningsBalls.reduce((sum, b) => sum + (b.extras ?? 0), 0);
  const fours = card.batting.reduce((sum, b) => sum + b.fours, 0);
  const sixes = card.batting.reduce((sum, b) => sum + b.sixes, 0);

  const topScorer = card.batting[0] || null;
  const bestBowler = [...card.bowling].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs || a.name.localeCompare(b.name)
  )[0] || null;

  return {
    title: match?.title || "Match",
    innings: card.innings,
    battingTeam: card.battingTeam,
    bowlingTeam: card.bowlingTeam,
    runs: card.runs,
    wickets: card.wickets,
    overs: card.overs,
    legalBalls: card.legalBalls,
    runRate: card.runRate,
    target: card.target,
    striker: card.striker,
    nonStriker: card.nonStriker,
    bowler: card.bowler,
    topScorer: topScorer?.name || null,
    topScorerRuns: topScorer?.runs ?? 0,
    topScorerBalls: topScorer?.balls ?? 0,
    bestBowler: bestBowler?.name || null,
    bestBowlerWickets: bestBowler?.wickets ?? 0,
    bestBowlerRuns: bestBowler?.runs ?? 0,
    bestBowlerOvers: bestBowler?.overs || "0.0",
    lastOverNumber: lastOverIndex === null ? 0 : lastOverIndex + 1,
    lastOverRuns,
    lastOverWickets,
    fours,
    sixes,
    extras,
    totalBallsRecorded: ordered.length,
    batting: card.batting,
    bowling: card.bowling,
  };
}

function deterministicAnswer(question, facts) {
  if (!facts.totalBallsRecorded) {
    return "No deliveries have been bowled yet in this match.";
  }
  const q = question.toLowerCase();
  if (/top scorer|highest scorer|most runs|leading batter|who.*batting best/.test(q)) {
    return facts.topScorer
      ? `${facts.topScorer} is the top scorer with ${facts.topScorerRuns} runs off ${facts.topScorerBalls} balls.`
      : REFUSAL_MESSAGE;
  }
  if (/best bowler|most wickets|leading bowler|who.*wickets/.test(q)) {
    return facts.bestBowler
      ? `${facts.bestBowler} has the best bowling figures with ${facts.bestBowlerWickets}/${facts.bestBowlerRuns} in ${facts.bestBowlerOvers} overs.`
      : REFUSAL_MESSAGE;
  }
  if (/run rate|crr|scoring rate/.test(q)) {
    return `The current run rate is ${facts.runRate} at ${facts.runs}/${facts.wickets} (${facts.overs} overs).`;
  }
  if (/last over|current over|this over/.test(q)) {
    return `Over ${facts.lastOverNumber} has ${facts.lastOverRuns} runs and ${facts.lastOverWickets} wicket${facts.lastOverWickets === 1 ? "" : "s"}.`;
  }
  if (/boundar|four|six/.test(q)) {
    return `This innings has ${facts.fours} fours and ${facts.sixes} sixes.`;
  }
  if (/extra|wide|no.?ball/.test(q)) {
    return `There have been ${facts.extras} extras in this innings.`;
  }
  if (/target|chase|need/.test(q)) {
    return facts.target
      ? `The target is ${facts.target}. Current score is ${facts.runs}/${facts.wickets} (${facts.overs} overs).`
      : `First innings is in progress at ${facts.runs}/${facts.wickets} (${facts.overs} overs), so no target is set yet.`;
  }
  if (/who.*creases|striker|batting now|current batter|bowler/.test(q)) {
    const batters = [facts.striker, facts.nonStriker].filter(Boolean).join(" and ") || "not yet set";
    return `Current batters: ${batters}. Current bowler: ${facts.bowler || "not yet set"}. Score: ${facts.runs}/${facts.wickets} (${facts.overs} overs).`;
  }
  if (/score|wicket|over/.test(q)) {
    return `${facts.battingTeam || "Batting side"} is ${facts.runs}/${facts.wickets} in ${facts.overs} overs (RR ${facts.runRate}).`;
  }
  return REFUSAL_MESSAGE;
}

export async function askMatch(question, balls, match) {
  const cleanQuestion = String(question ?? "").trim();
  if (!cleanQuestion) {
    const err = new Error("question is required");
    err.status = 400;
    throw err;
  }

  if (OUT_OF_SCOPE_PATTERNS.some((pattern) => pattern.test(cleanQuestion))) {
    return { answer: REFUSAL_MESSAGE, grounded: true };
  }

  const facts = buildFacts(balls, match);
  if (!facts.totalBallsRecorded) {
    return { answer: "No deliveries have been bowled yet in this match.", grounded: true };
  }

  if (hasConfiguredLlm()) {
    const llmAnswer = await complete({
      system:
        "You answer questions about a live cricket match using ONLY the JSON facts provided. " +
        "Keep answers to 1-2 short sentences. Never invent or calculate any new number. " +
        `If the facts cannot answer the question, reply exactly: "${REFUSAL_MESSAGE}"`,
      prompt: `Facts:\n${JSON.stringify(facts)}\n\nQuestion: ${cleanQuestion}`,
      maxTokens: 90,
    });

    if (llmAnswer) {
      return {
        answer: answerFromFacts(cleanQuestion, facts, llmAnswer),
        grounded: true,
      };
    }
  }

  const fallback = deterministicAnswer(cleanQuestion, facts);
  return {
    answer: answerFromFacts(cleanQuestion, facts, fallback),
    grounded: true,
  };
}
