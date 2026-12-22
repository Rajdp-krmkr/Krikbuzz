import { complete, hasConfiguredLlm } from "./llm.js";

// Normalize obfuscations like "f@ck", "f u c k", "chutttiiyaa", "b$dk".
function normalizeText(raw) {
  const lower = String(raw ?? "")
    .toLowerCase()
    .replace(/@/g, "a")
    .replace(/4/g, "a")
    .replace(/0/g, "o")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/\$/g, "s")
    .replace(/5/g, "s")
    .replace(/7/g, "t")
    .replace(/[._\-*]+/g, " ");

  const collapsedRepeats = lower.replace(/(.)\1{2,}/g, "$1$1");
  const squashedSpaces = collapsedRepeats.replace(/\b(?:[a-z]\s+){1,}[a-z]\b/g, (m) =>
    m.replace(/\s+/g, "")
  );

  return `${lower} ${collapsedRepeats} ${squashedSpaces}`;
}

// Deterministic blocklist ensures English & Hindi/Hinglish abuse, slang, and
// common obfuscations are always blocked (HTTP 422), even without an LLM key.
const BLOCKED_PATTERNS = [
  // English profanity, insults & abbreviations
  /\b(fuck|fuk|fck|fking|fk|motherfucker|mf)\w*/i,
  /\b(shit|bullshit|shitty|sht)\b/i,
  /\b(bitch|biatch|btch)\w*/i,
  /\b(asshole|arsehole|dumbass|jackass|fatass)\b/i,
  /\b(bastard|dick|dickhead|cock|cunt|pussy|prick|wanker|twat|slut|whore|hoe|douche|douchebag|jerk|scum|scumbag)\w*/i,
  /\b(idiot|moron|stupid|dumb|loser|pathetic|trash|garbage|clown|fool|freak|creep|weirdo|worthless|useless|brainless)\b/i,
  /\b(stfu|gtfo|wtf|kys)\b/i,
  /\b(shut up|kill yourself|go die|drop dead|i will kill|beat you up|f off|piss off|screw you)\b/i,
  /\b(nigger|nigga|faggot|fag|retard|retarded|spastic|chink|paki)\b/i,
  /\b(scam|scammer|fraud|cheater|match fixer|fixing)\b/i,

  // Hindi / Hinglish slang, abuses & abbreviations (Roman script)
  /\b(mc|bc|bkl|mkc|bkc|bsdk|bhosdike|bhosdi|bhosda|bhosd|bhsdk)\b/i,
  /\b(chut|chutiya|chutiye|chutya|chutia|chutiyapa)\w*/i,
  /\b(gand|gaand|gandu|gaandu|gandwa|gandfat)\w*/i,
  /\b(madarchod|maderchod|madar\s*chod|madarcho)\w*/i,
  /\b(bhenchod|behenchod|bhainchod|bhen\s*chod|behen\s*chod|bcod)\w*/i,
  /\b(lauda|laude|lawda|lawde|loda|lode|lodu|lund|lnd)\w*/i,
  /\b(chod|chodu|chodna|chudai|chud)\w*/i,
  /\b(randi|raand|randwa|chinal|chinaal|dalla|dalle|kotha|bhadwa|bhadwe|bhadva|bhadve)\w*/i,
  /\b(harami|haramkhor|haramzade|haramzada|kamina|kamine|kameena|kameene)\w*/i,
  /\b(kutta|kutte|kutiya|kutia|suar|suwar|saala|saale|ullu|gadha|gadhe|jhantu|jhaatu|tatti|tatte)\b/i,
  /\b(bewakoof|bewkoof|nalayak|pagal|chhapri|chapri|bikhari|bhikhari|chomu|pappu|fattu|nikamma|gobar)\b/i,
  /\b(teri maa|teri behen|terimaa|teribehen|maa ki|behen ki|maaki|behenki|baap ka|aukat|chal hatt|dafa ho|bhaag yaha se|niche gir)\b/i,

  // Common Devanagari Hindi abuses
  /(चूतिया|मादरचोद|बहनचोद|भोसड़ीके|गांडू|लौड़ा|रंडी|हरामी|कमीना|कुत्ता|साला|बेवकूफ)/,
];

export function matchesBlocklist(text) {
  const normalized = normalizeText(text);
  return BLOCKED_PATTERNS.some((pattern) => pattern.test(normalized));
}

export async function isAbusive(text, llmComplete = complete) {
  if (matchesBlocklist(text)) return true;

  if (!hasConfiguredLlm()) return false;

  const reply = await llmComplete({
    system:
      "You are a STRICT moderator for a live Indian cricket fan chat. " +
      "Reply with exactly one word: ALLOW or BLOCK. " +
      "BLOCK ANY of the following in English OR Hindi/Hinglish (including abbreviations, slang, leetspeak, or spaced letters): " +
      "profanity, swear words, sexual remarks, slurs, insults, body-shaming, harassment, bullying, threats, toxic personal attacks, hate speech, or spam/scams. " +
      "When in doubt about whether a message contains slang or disrespect toward a player or user, reply BLOCK. " +
      "ALLOW only clean cricket enthusiasm, cheers, match analysis, and respectful mild disappointment (e.g., 'Dropped catch, tough luck!').",
    prompt: `Message: ${text}`,
    maxTokens: 16,
  });

  if (!reply) return false;
  return reply.trim().toUpperCase().startsWith("BLOCK");
}
