"use client";

import { useEffect } from "react";
import { containsEmoji, stripEmojis } from "@/lib/emojiFilter";

const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "tel",
  "email",
  "url",
  "password",
]);

function isSupportedTextField(
  el: EventTarget | null
): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) {
    return !el.readOnly && !el.disabled;
  }
  if (el instanceof HTMLInputElement) {
    const type = (el.getAttribute("type") || "text").toLowerCase();
    return TEXT_INPUT_TYPES.has(type) && !el.readOnly && !el.disabled;
  }
  return false;
}

function setNativeValueAndNotify(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
  caretPos: number | null,
  guardSet: WeakSet<EventTarget>
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) {
    setter.call(el, nextValue);
  } else {
    el.value = nextValue;
  }

  if (caretPos !== null && typeof el.setSelectionRange === "function") {
    try {
      el.setSelectionRange(caretPos, caretPos);
    } catch {
      // Some input types (e.g. email) do not support setSelectionRange
    }
  }

  guardSet.add(el);
  try {
    el.dispatchEvent(new Event("input", { bubbles: true }));
  } finally {
    guardSet.delete(el);
  }
}

export function GlobalEmojiBlocker() {
  useEffect(() => {
    const internalDispatchGuard = new WeakSet<EventTarget>();

    const handleBeforeInput = (event: InputEvent) => {
      const target = event.target;
      if (!isSupportedTextField(target)) return;
      if (!event.data || !containsEmoji(event.data)) return;

      event.preventDefault();
      const cleanedChunk = stripEmojis(event.data);
      if (!cleanedChunk) return;

      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      const nextValue =
        target.value.slice(0, start) + cleanedChunk + target.value.slice(end);
      const nextCaret = start + cleanedChunk.length;
      setNativeValueAndNotify(target, nextValue, nextCaret, internalDispatchGuard);
    };

    const handleInput = (event: Event) => {
      const target = event.target;
      if (!isSupportedTextField(target)) return;
      if (internalDispatchGuard.has(target)) return;
      if (!containsEmoji(target.value)) return;

      const start = target.selectionStart;
      const beforeCaret = start !== null ? target.value.slice(0, start) : null;
      const nextCaret =
        beforeCaret !== null ? stripEmojis(beforeCaret).length : null;
      const cleanedValue = stripEmojis(target.value);

      setNativeValueAndNotify(target, cleanedValue, nextCaret, internalDispatchGuard);
    };

    document.addEventListener("beforeinput", handleBeforeInput, true);
    document.addEventListener("input", handleInput, true);

    return () => {
      document.removeEventListener("beforeinput", handleBeforeInput, true);
      document.removeEventListener("input", handleInput, true);
    };
  }, []);

  return null;
}
