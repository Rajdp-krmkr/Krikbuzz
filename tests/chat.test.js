import { describe, it, expect, beforeEach } from "vitest";
import { checkRateLimit, resetRateLimits } from "../server/chat.js";
import { matchesBlocklist } from "../server/moderation.js";

describe("chat rate limit and moderation", () => {
  beforeEach(() => {
    resetRateLimits();
  });

  it("allows 5 messages per 10 seconds and blocks the 6th", () => {
    const now = 1_000_000;
    for (let i = 0; i < 5; i += 1) {
      expect(checkRateLimit("user-1", now + i * 100).allowed).toBe(true);
    }
    expect(checkRateLimit("user-1", now + 600).allowed).toBe(false);
    // After 10 seconds pass, window resets.
    expect(checkRateLimit("user-1", now + 10_001).allowed).toBe(true);
  });

  it("blocks obvious abuse deterministically", () => {
    expect(matchesBlocklist("You are an idiot")).toBe(true);
    expect(matchesBlocklist("What a cover drive from Kohli!")).toBe(false);
  });
});
