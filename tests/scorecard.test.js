import { describe, it, expect } from "vitest";
import { computeScorecard, runsBucket, predictionPoints } from "../server/scorecard.js";

const balls = [
  { seq: 1, innings: 1, over: 0, legal: true, runs: 1, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
  { seq: 2, innings: 1, over: 0, legal: false, runs: 1, extras: 1, extraType: "wide", wicket: false, batsman: "Rohit", bowler: "Starc" },
  { seq: 3, innings: 1, over: 0, legal: true, runs: 4, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
  { seq: 4, innings: 1, over: 0, legal: true, runs: 0, extras: 0, wicket: true, batsman: "Rohit", bowler: "Starc" },
];

describe("scorecard", () => {
  it("counts legal balls only for overs and keeps extras in the total", () => {
    const card = computeScorecard(balls);
    expect(card.runs).toBe(6);
    expect(card.wickets).toBe(1);
    expect(card.legalBalls).toBe(3);
    expect(card.overs).toBe("0.3");
    expect(card.runRate).toBe(12);
  });

  it("scores prediction buckets", () => {
    expect(runsBucket(5)).toBe("0-5");
    expect(runsBucket(6)).toBe("6-10");
    expect(runsBucket(11)).toBe("11+");
    expect(predictionPoints("6-10", "6-10")).toBe(10);
    expect(predictionPoints("0-5", "6-10")).toBe(3);
    expect(predictionPoints("0-5", "11+")).toBe(0);
  });

  it("starts a new thisOver when ball.over advances, even after extras lengthen the prior over", () => {
    const longOverThenNext = [
      {
        seq: 1,
        innings: 1,
        over: 0,
        legal: false,
        runs: 1,
        extras: 1,
        extraType: "wide",
        wicket: false,
        batsman: "Rohit",
        bowler: "Starc",
      },
      ...Array.from({ length: 6 }, (_, index) => ({
        seq: 2 + index,
        innings: 1,
        over: 0,
        legal: true,
        runs: 1,
        extras: 0,
        wicket: false,
        batsman: "Rohit",
        bowler: "Starc",
      })),
      {
        seq: 8,
        innings: 1,
        over: 1,
        legal: true,
        runs: 4,
        extras: 0,
        wicket: false,
        batsman: "Rohit",
        bowler: "Hazlewood",
      },
    ];

    const card = computeScorecard(longOverThenNext);
    expect(card.overs).toBe("1.1");
    expect(card.thisOver).toEqual(["4"]);
  });
});