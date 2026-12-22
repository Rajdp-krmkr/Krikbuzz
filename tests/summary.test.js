import { describe, it, expect } from "vitest";
import { fallbackHighlights, generateRunupLine } from "../server/commentary.js";

describe("innings summary", () => {
  it("returns 3 factual highlights from stored balls", () => {
    const balls = [
      { seq: 1, innings: 1, over: 0, legal: true, runs: 4, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
      { seq: 2, innings: 1, over: 0, legal: true, runs: 6, extras: 0, wicket: false, batsman: "Rohit", bowler: "Starc" },
      { seq: 3, innings: 1, over: 1, legal: true, runs: 0, extras: 0, wicket: true, batsman: "Rohit", bowler: "Hazlewood" },
    ];
    const highlights = fallbackHighlights(balls, 1);
    expect(highlights).toHaveLength(3);
    expect(highlights.join(" ")).toContain("Rohit");
    expect(highlights.join(" ")).toContain("Hazlewood");
    expect(highlights.join(" ")).toContain("Over 1");
  });

  it("generates spoiler-free run-up commentary naming bowler and batsman", () => {
    const line = generateRunupLine({
      bowler: "Hardik Pandya",
      batsman: "Virat Kohli",
      over: 17,
      innings: 2,
      seed: 3,
    });
    expect(line).toContain("Hardik Pandya");
    expect(line).toContain("Virat Kohli");
    expect(line).not.toMatch(/\b(SIX|FOUR|OUT|WICKET)\b/i);
  });
});
