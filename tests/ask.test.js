import { describe, it, expect } from "vitest";
import { answerFromFacts, numbersIn, buildFacts, askMatch } from "../server/ask.js";

describe("ask guardrail", () => {
  it("refuses answers that invent a number", () => {
    const facts = { runs: 42, wickets: 2, topScorer: "Rohit", topScorerRuns: 27 };
    const answer = answerFromFacts(
      "who is winning by 90 runs?",
      facts,
      "India is winning by 90 runs."
    );
    expect(answer).toMatch(/stored/i);
    expect(numbersIn(answer).includes(90)).toBe(false);
  });

  it("allows a grounded top scorer answer", () => {
    const facts = { runs: 42, wickets: 2, topScorer: "Rohit", topScorerRuns: 27 };
    const answer = answerFromFacts(
      "who is the top scorer?",
      facts,
      "Rohit is the top scorer with 27."
    );
    expect(answer).toContain("Rohit");
    expect(answer).toContain("27");
  });

  it("refuses out-of-scope questions such as weather", () => {
    const facts = { runs: 42, wickets: 2 };
    const answer = answerFromFacts("What is the weather in Mumbai?", facts, "It is sunny.");
    expect(answer).toMatch(/stored/i);
  });

  it("builds accurate facts from stored balls", () => {
    const balls = [
      { seq: 1, innings: 1, over: 0, legal: true, runs: 4, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
      { seq: 2, innings: 1, over: 0, legal: true, runs: 6, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
    ];
    const facts = buildFacts(balls, { title: "IND vs AUS", teamA: "India", teamB: "Australia" });
    expect(facts.runs).toBe(10);
    expect(facts.topScorer).toBe("Rohit");
    expect(facts.topScorerRuns).toBe(10);
    expect(facts.fours).toBe(1);
    expect(facts.sixes).toBe(1);
  });

  it("answers 'current RR' and 'RRR' accurately from stored balls", async () => {
    const balls = [
      { seq: 1, innings: 1, over: 0, legal: true, runs: 6, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
      { seq: 2, innings: 2, over: 0, legal: true, runs: 2, extras: 0, wicket: false, batsman: "Head", bowler: "Bumrah" },
    ];
    const match = { title: "IND vs AUS", teamA: "India", teamB: "Australia", oversLimit: 20 };
    const crr = await askMatch("current RR", balls, match);
    expect(crr.answer).toContain("12");
    expect(crr.answer).not.toMatch(/stored/i);

    const rrr = await askMatch("what is the RRR?", balls, match);
    expect(rrr.answer).toContain("5");
    expect(rrr.answer).toContain("119");
  });
});
