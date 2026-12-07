import test from "node:test";
import assert from "node:assert/strict";
import { containsEmoji, stripEmojis } from "../src/lib/emojiFilter.ts";

test("stripEmojis removes common, flag, keycap, and ZWJ emojis", () => {
  assert.equal(stripEmojis("Hello 😀🔥 World"), "Hello  World");
  assert.equal(stripEmojis("Test 👨‍👩‍👧‍👦 Family"), "Test  Family");
  assert.equal(stripEmojis("India 🇮🇳 Police 🚔"), "India  Police ");
  assert.equal(stripEmojis("Option 1️⃣ and #️⃣"), "Option  and ");
  assert.equal(stripEmojis("Heart ❤️"), "Heart ");
});

test("stripEmojis preserves English, Hindi Devanagari, digits, and punctuation", () => {
  assert.equal(stripEmojis("रामेश्वर दास"), "रामेश्वर दास");
  assert.equal(stripEmojis("थाना चांदनी बाग, सेक्टर 29 (पानीपत)"), "थाना चांदनी बाग, सेक्टर 29 (पानीपत)");
  assert.equal(stripEmojis("GD-0042/28-03-2026 #123 *abc*"), "GD-0042/28-03-2026 #123 *abc*");
  assert.equal(stripEmojis("9812000000"), "9812000000");
});

test("containsEmoji detects emojis accurately without false positives", () => {
  assert.equal(containsEmoji("abc 😀"), true);
  assert.equal(containsEmoji("रामेश्वर दास"), false);
  assert.equal(containsEmoji("1234567890 #*"), false);
});
