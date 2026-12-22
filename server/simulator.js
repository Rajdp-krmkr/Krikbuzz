import { config } from "./config.js";
import { computeScorecard } from "./scorecard.js";
import { getBallsSince, getMatch, insertBall, resetMatch } from "./balls.js";
import { scoreOver, getLeaderboard } from "./predictions.js";
import { queueCommentary, queueInningsSummary, generateRunupLine } from "./commentary.js";

const TEAMS = {
  India: {
    batters: ["Rohit Sharma", "Yashasvi Jaiswal", "Virat Kohli", "Suryakumar Yadav", "Hardik Pandya", "Rishabh Pant", "Ravindra Jadeja", "Axar Patel", "Kuldeep Yadav", "Jasprit Bumrah", "Arshdeep Singh"],
    bowlers: ["Jasprit Bumrah", "Arshdeep Singh", "Hardik Pandya", "Kuldeep Yadav", "Ravindra Jadeja", "Axar Patel"],
  },
  Australia: {
    batters: ["Travis Head", "David Warner", "Mitchell Marsh", "Glenn Maxwell", "Marcus Stoinis", "Tim David", "Matthew Wade", "Pat Cummins", "Mitchell Starc", "Adam Zampa", "Josh Hazlewood"],
    bowlers: ["Mitchell Starc", "Josh Hazlewood", "Pat Cummins", "Adam Zampa", "Glenn Maxwell", "Marcus Stoinis"],
  },
};

function pickOutcome() {
  const r = Math.random();
  if (r < 0.04) return { legal: false, runs: 1, extras: 1, extraType: "wide", wicket: false };
  if (r < 0.06) return { legal: false, runs: 1, extras: 1, extraType: "no-ball", wicket: false };
  if (r < 0.115) return { legal: true, runs: 0, extras: 0, extraType: null, wicket: true };
  if (r < 0.36) return { legal: true, runs: 0, extras: 0, extraType: null, wicket: false };
  if (r < 0.65) return { legal: true, runs: 1, extras: 0, extraType: null, wicket: false };
  if (r < 0.77) return { legal: true, runs: 2, extras: 0, extraType: null, wicket: false };
  if (r < 0.79) return { legal: true, runs: 3, extras: 0, extraType: null, wicket: false };
  if (r < 0.92) return { legal: true, runs: 4, extras: 0, extraType: null, wicket: false };
  return { legal: true, runs: 6, extras: 0, extraType: null, wicket: false };
}

export function createSimulator({ hub }) {
  const timers = new Map();
  const stateByMatch = new Map();

  function initialState(match) {
    return {
      innings: 1,
      over: 0,
      legalInOver: 0,
      totalLegal: 0,
      wickets: 0,
      runs: 0,
      target: null,
      strikerIdx: 0,
      nonStrikerIdx: 1,
      nextBatterIdx: 2,
      oversLimit: match.oversLimit || 20,
      teamA: match.teamA,
      teamB: match.teamB,
      pauseTicks: 0,
    };
  }

  async function hydrateState(matchId) {
    const match = await getMatch(matchId);
    if (!match) return null;
    const balls = await getBallsSince(matchId, 0);
    const state = initialState(match);
    if (!balls.length) return state;

    const card = computeScorecard(balls);
    state.innings = card.innings;
    state.totalLegal = card.legalBalls;
    state.over = Math.floor(card.legalBalls / 6);
    state.legalInOver = card.legalBalls % 6;
    state.wickets = card.wickets;
    state.runs = card.runs;
    state.target = card.target;
    state.nextBatterIdx = Math.min(10, 2 + card.wickets);
    state.strikerIdx = Math.min(10, card.wickets);
    state.nonStrikerIdx = Math.min(10, state.strikerIdx + 1);
    return state;
  }

  let runupCounter = 0;

  async function bowlOneBall(matchId, { withRunup = false } = {}) {
    let state = stateByMatch.get(matchId);
    if (!state) {
      state = await hydrateState(matchId);
      if (!state) return null;
      stateByMatch.set(matchId, state);
    }

    if (state.pauseTicks > 0) {
      state.pauseTicks -= 1;
      if (state.pauseTicks === 0 && state.shouldReset) {
        await resetMatch(matchId);
        const match = await getMatch(matchId);
        stateByMatch.set(matchId, initialState(match));
        hub.publishEvent(matchId, "match_reset", { type: "match_reset", matchId });
      }
      return null;
    }

    const battingTeam = state.innings === 1 ? state.teamA : state.teamB;
    const bowlingTeam = state.innings === 1 ? state.teamB : state.teamA;
    const batters = TEAMS[battingTeam]?.batters || TEAMS.India.batters;
    const bowlers = TEAMS[bowlingTeam]?.bowlers || TEAMS.Australia.bowlers;

    const batsman = batters[state.strikerIdx % batters.length];
    const bowler = bowlers[state.over % bowlers.length];

    if (withRunup && config.runupDelayMs > 0) {
      runupCounter += 1;
      const runupText = generateRunupLine({
        bowler,
        batsman,
        over: state.over,
        innings: state.innings,
        seed: runupCounter + state.totalLegal,
      });
      hub.publishEvent(matchId, "runup", {
        type: "runup",
        matchId,
        innings: state.innings,
        over: state.over,
        ballInOver: state.legalInOver + 1,
        bowler,
        batsman,
        text: runupText,
      });
      // Brief natural tension beat before the ball result lands.
      const jitter = Math.floor(Math.random() * 500);
      await new Promise((r) => setTimeout(r, config.runupDelayMs + jitter));
      if (!timers.get(matchId)?.active) return null;
    }

    const outcome = pickOutcome();
    const ballInOver = outcome.legal ? state.legalInOver + 1 : state.legalInOver;

    const ball = await insertBall(matchId, {
      innings: state.innings,
      over: state.over,
      ballInOver,
      legal: outcome.legal,
      runs: outcome.runs,
      extras: outcome.extras,
      extraType: outcome.extraType,
      wicket: outcome.wicket,
      batsman,
      bowler,
      commentary: "",
    });

    // Update in-memory simulation state after persisting.
    state.runs += outcome.runs;
    if (outcome.legal) {
      state.totalLegal += 1;
      state.legalInOver += 1;
    }
    if (outcome.wicket) {
      state.wickets += 1;
      state.strikerIdx = state.nextBatterIdx;
      state.nextBatterIdx = Math.min(10, state.nextBatterIdx + 1);
    } else if (outcome.legal && outcome.runs % 2 === 1) {
      [state.strikerIdx, state.nonStrikerIdx] = [state.nonStrikerIdx, state.strikerIdx];
    }

    const completedOver = outcome.legal && state.legalInOver === 6;
    const finishedOverIndex = state.over;
    if (completedOver) {
      state.over += 1;
      state.legalInOver = 0;
      [state.strikerIdx, state.nonStrikerIdx] = [state.nonStrikerIdx, state.strikerIdx];
    }

    // Fan out immediately on the wire before any AI/scoring work.
    hub.publishBall(matchId, ball);

    // Derive scorecard snapshot for commentary.
    const balls = await getBallsSince(matchId, 0);
    const scorecard = computeScorecard(balls);

    // Queue non-blocking AI commentary (returns promise settling on AI or fallback).
    const commentaryDone = queueCommentary({
      matchId,
      ball,
      scorecard,
      publishEvent: hub.publishEvent,
    });

    // Score predictions when an over completes.
    if (completedOver) {
      await scoreOver(matchId, state.innings, finishedOverIndex);
      const leaderboard = await getLeaderboard(matchId);
      hub.publishLeaderboard(matchId, leaderboard);
    }

    // Check innings / match completion.
    const allOut = state.wickets >= 10;
    const oversDone = state.over >= state.oversLimit;
    const chaseComplete = state.innings === 2 && state.target !== null && state.runs >= state.target;

    if (allOut || oversDone || chaseComplete) {
      if (!completedOver) {
        await scoreOver(matchId, state.innings, state.over);
        const leaderboard = await getLeaderboard(matchId);
        hub.publishLeaderboard(matchId, leaderboard);
      }

      queueInningsSummary({
        matchId,
        innings: state.innings,
        battingTeam,
        publishEvent: hub.publishEvent,
      });

      if (state.innings === 1) {
        state.innings = 2;
        state.target = state.runs + 1;
        state.over = 0;
        state.legalInOver = 0;
        state.totalLegal = 0;
        state.wickets = 0;
        state.runs = 0;
        state.strikerIdx = 0;
        state.nonStrikerIdx = 1;
        state.nextBatterIdx = 2;
        state.pauseTicks = 2;
      } else {
        // Loop forever: brief pause, then reset demo match.
        state.shouldReset = true;
        state.pauseTicks = 3;
      }
    }

    // Attach so the scheduler waits for AI/fallback commentary before starting the 3s countdown.
    Object.defineProperty(ball, "_commentaryDone", { value: commentaryDone, enumerable: false });
    return ball;
  }

  function start(matchId = "demo") {
    if (timers.has(matchId)) return false;
    timers.set(matchId, { active: true, timeout: null });

    if (config.simulatorMode === "broadcast") {
      // Optional slower watch-along mode: run-up -> ball -> wait for commentary -> pause.
      const scheduleNext = (delayMs) => {
        const entry = timers.get(matchId);
        if (!entry || !entry.active) return;
        entry.timeout = setTimeout(async () => {
          if (!timers.get(matchId)?.active) return;
          try {
            const ball = await bowlOneBall(matchId, { withRunup: true });
            if (ball?._commentaryDone) {
              await Promise.race([
                ball._commentaryDone,
                new Promise((r) => setTimeout(r, 8000)),
              ]);
            }
          } catch {
            // Keep simulator loop alive after transient errors.
          }
          scheduleNext(config.postCommentaryDelayMs);
        }, delayMs);
      };

      scheduleNext(500);
      console.log(
        `[simulator] Started for match "${matchId}" in broadcast mode (${config.postCommentaryDelayMs}ms after commentary/fallback).`
      );
      return true;
    }

    // Default fixed cadence (<= 3000ms per ball) — never blocks on LLM latency.
    const intervalMs = config.simulatorIntervalMs;
    const scheduleFixed = (delayMs) => {
      const entry = timers.get(matchId);
      if (!entry || !entry.active) return;
      entry.timeout = setTimeout(async () => {
        if (!timers.get(matchId)?.active) return;
        const started = Date.now();
        try {
          await bowlOneBall(matchId, { withRunup: false });
        } catch {
          // Keep simulator loop alive after transient errors.
        }
        const elapsed = Date.now() - started;
        scheduleFixed(Math.max(200, intervalMs - elapsed));
      }, delayMs);
    };

    scheduleFixed(500);
    console.log(
      `[simulator] Started for match "${matchId}" in fixed mode (${intervalMs}ms interval, non-blocking AI).`
    );
    return true;
  }

  function stop(matchId) {
    if (matchId) {
      const entry = timers.get(matchId);
      if (entry) {
        entry.active = false;
        if (entry.timeout) clearTimeout(entry.timeout);
      }
      timers.delete(matchId);
      return;
    }
    for (const entry of timers.values()) {
      entry.active = false;
      if (entry.timeout) clearTimeout(entry.timeout);
    }
    timers.clear();
  }

  return {
    start,
    stop,
    bowlOneBall,
    isRunning: (matchId) => timers.has(matchId),
  };
}
