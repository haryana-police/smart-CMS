/**
 * Strips Unicode emoji sequences (pictographs, flags, keycaps, ZWJ emoji chains)
 * while preserving English, Hindi/Devanagari, digits, and standard punctuation.
 */
const EMOJI_SEQUENCE_REGEX =
  /(?:[\u{1F1E6}-\u{1F1FF}]{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|\uFE0F|\u20E3)/gu;

export function stripEmojis(value: string): string {
  if (!value) return value;
  return value.replace(EMOJI_SEQUENCE_REGEX, "");
}

export function containsEmoji(value: string): boolean {
  if (!value) return false;
  EMOJI_SEQUENCE_REGEX.lastIndex = 0;
  return EMOJI_SEQUENCE_REGEX.test(value);
}
