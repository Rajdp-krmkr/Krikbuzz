import { complete, hasConfiguredLlm } from "./llm.js";

// Deterministic blocklist ensures obvious abuse is always blocked (HTTP 422)
// even when no LLM key is configured or during automated tests.
const BLOCKED_PATTERNS = [
  /\bidiot\b/i,
  /\bmoron\b/i,
  /\bstupid\b/i,
  /\bshut up\b/i,
  /\bkill yourself\b/i,
  /\bgo die\b/i,
  /\bf+u+c+k+/i,
  /\bb+i+t+c+h+/i,
  /\ba+s+s+h+o+l+e+/i,
  /\bslut\b/i,
  /\bwhore\b/i,
  /\bchutiya\b/i,
  /\bmadarchod\b/i,
  /\bbhenchod\b/i,
  /\bharami\b/i,
  /\bnigger\b/i,
  /\bfaggot\b/i,
  /\bretard\b/i,
];

export function matchesBlocklist(text) {
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(text));
}

export async function isAbusive(text, llmComplete = complete) {
  if (matchesBlocklist(text)) return true;

  if (!hasConfiguredLlm()) return false;

  const reply = await llmComplete({
    system:
      "You moderate live cricket fan chat. Reply with exactly one word: ALLOW or BLOCK. " +
      "Block hate speech, slurs, harassment, threats, spam scams, or severe profanity. " +
      "Allow enthusiastic banter, mild disappointment, and normal cricket talk.",
    prompt: `Message: ${text}`,
    maxTokens: 5,
  });

  if (!reply) return false;
  return reply.trim().toUpperCase().startsWith("BLOCK");
}
