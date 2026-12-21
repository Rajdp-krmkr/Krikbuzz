import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";

describe("secret safety", () => {
  it("gitignores env files", () => {
    const gitignore = readFileSync(".gitignore", "utf8");
    expect(gitignore).toMatch(/^\.env$/m);
    expect(gitignore).toMatch(/^\.env\.\*$/m);
  });

  it("example env has placeholders only", () => {
    const example = readFileSync(".env.example", "utf8");
    expect(example).toContain("JWT_SECRET=");
    expect(example).toContain("LLM_API_KEY=");
    expect(example).not.toMatch(/sk-|AIza|gsk_/);
  });
});