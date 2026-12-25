/**
 * Deterministic, offline, non-AI extractor that builds concise Brief Facts
 * from full FIR content (`firContentText` / `incidentDetails`) when the
 * officer has not manually filled the dedicated `briefFacts` field.
 */

const BOILERPLATE_PATTERNS: RegExp[] = [
  /^(?:सेवा\s*में|प्रति|श्रीमान\s*थाना\s*प्रभारी|माननीय\s*थाना\s*प्रभारी|थाना\s*प्रभारी|थानाध्यक्ष|महोदय|महोदया|सविनय\s*निवेदन\s*है\s*कि|निवेदन\s*है\s*कि|प्रार्थी\s*का\s*नाम)[^\n।.]*[।.,:]?\s*/iu,
  /^(?:to,?\s*(?:the\s*)?(?:sho|station\s*house\s*officer|incharge|inspector)|respected\s*(?:sir|madam)|sir\/madam|subject\s*:|sub\s*:)[^\n.]*[.,:]?\s*/iu,
];

const KEYWORD_PRIORITY =
  /(?:बाबत|बारे|देरी\s*का\s*कारण|शिकायत\s*(?:प्राप्ति|तिथि)|दिनांक|तारीख|घटना|चोरी|धोखाधड़ी|ठगी|मारपीट|हमला|हत्या|लापता|गुम|अपहरण|छीन|लूट|डकैती|दहेज|आरोपी|बरामद|रुपये|रुपए|cash|rs\.?|₹|stolen|theft|fraud|cheat|missing|kidnap|murder|robber|snatch|assault|accused|delay|dated|reason\s*of\s*delay)/iu;

function truncateAtWordBoundary(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,;:\-–—]+$/, "").trim()}...`;
}

export function extractBriefFactsFromFirContent(rawText: string, maxChars = 320): string {
  if (!rawText || typeof rawText !== "string") return "";

  let text = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\t+/g, " ")
    .replace(/[ ]{2,}/g, " ")
    .trim();

  if (!text) return "";

  // Strip common leading greeting/header lines iteratively (max 3 passes)
  for (let i = 0; i < 3; i++) {
    let changed = false;
    for (const pattern of BOILERPLATE_PATTERNS) {
      const next = text.replace(pattern, "").trim();
      if (next.length > 0 && next.length < text.length) {
        text = next;
        changed = true;
      }
    }
    if (!changed) break;
  }

  // Split into sentence-like chunks (supporting Hindi danda `।`, newline, and period)
  const chunks = text
    .split(/(?:[।]|(?:\.\s+)|\n+)+/)
    .map((c) => c.replace(/\s+/g, " ").trim())
    .filter((c) => c.length >= 8);

  if (chunks.length === 0) {
    return truncateAtWordBoundary(text, maxChars);
  }

  // Pick high-signal sentences first while keeping original reading order
  const keyIndices = new Set<number>();
  chunks.forEach((chunk, idx) => {
    if (KEYWORD_PRIORITY.test(chunk)) {
      keyIndices.add(idx);
    }
  });

  const orderedParts: string[] = [];
  if (keyIndices.size > 0) {
    chunks.forEach((chunk, idx) => {
      if (keyIndices.has(idx)) orderedParts.push(chunk);
    });
  } else {
    orderedParts.push(...chunks);
  }

  const combined = orderedParts.join(" ").replace(/\s+/g, " ").trim();
  return truncateAtWordBoundary(combined || text, maxChars);
}

/**
 * Resolves Brief Facts for a single FIR record:
 * 1. Dedicated `briefFacts` field if filled
 * 2. Deterministic rule-based summary extracted from `firContentText` or `incidentDetails`
 * 3. Only returns "Brief facts are not filled" if ALL content fields are genuinely empty
 */
export function resolveFirBriefFacts(fir: {
  briefFacts?: string | null;
  firContentText?: string | null;
  incidentDetails?: string | null;
}): string {
  const direct = typeof fir.briefFacts === "string" ? fir.briefFacts.trim() : "";
  if (direct) return direct;

  const fullContent =
    (typeof fir.firContentText === "string" && fir.firContentText.trim()) ||
    (typeof fir.incidentDetails === "string" && fir.incidentDetails.trim()) ||
    "";

  if (fullContent) {
    const extracted = extractBriefFactsFromFirContent(fullContent, 320);
    if (extracted) return extracted;
  }

  return "Brief facts are not filled";
}
