import { describe, it, expect } from "vitest";
import { predictionPoints, runsBucket } from "../server/scorecard.js";

describe("prediction scoring", () => {
  it("awards 10, 3, or 0", () => {
    expect(predictionPoints("11+", runsBucket(12))).toBe(10);
    expect(predictionPoints("6-10", runsBucket(12))).toBe(3);
    expect(predictionPoints("0-5", runsBucket(12))).toBe(0);
    expect(predictionPoints("0-5", runsBucket(5))).toBe(10);
    expect(predictionPoints("6-10", runsBucket(5))).toBe(3);
    expect(predictionPoints("11+", runsBucket(5))).toBe(0);
  });
});
