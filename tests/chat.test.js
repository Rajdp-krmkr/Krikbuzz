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

  it("blocks obvious English & Hindi slang, abbreviations, and obfuscation", () => {
    expect(matchesBlocklist("You are an idiot")).toBe(true);
    expect(matchesBlocklist("f u c k this umpire")).toBe(true);
    expect(matchesBlocklist("stfu bro")).toBe(true);
    expect(matchesBlocklist("kya chutiya bowling hai")).toBe(true);
    expect(matchesBlocklist("bsdk bhenchod")).toBe(true);
    expect(matchesBlocklist("m@d@rchod")).toBe(true);
    expect(matchesBlocklist("tera dimag kharab hai bewakoof")).toBe(true);
    expect(matchesBlocklist("What a classic cover drive from Kohli!")).toBe(false);
    expect(matchesBlocklist("Pass the ball to Bumrah, tough luck there!")).toBe(false);
    expect(matchesBlocklist("Ticket sale is live? Come on India!")).toBe(false);
  });
});
