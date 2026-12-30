"use client";

import { useEffect, useRef } from "react";

export interface UseAutoRefreshOptions {
  /** Pause auto-refresh when false (e.g. while a modal or form dialog is open). */
  enabled?: boolean;
  /** Background polling interval in ms (default: 45000). */
  intervalMs?: number;
  /** Minimum gap in ms between automatic refreshes (default: 5000). */
  minGapMs?: number;
}

/**
 * Silently triggers `onRefresh` on tab visibility/focus and on a periodic
 * interval while the tab is visible and `enabled` is true. Pauses briefly
 * while the user is actively typing so inputs/filters are never disrupted.
 */
export function useAutoRefresh(
  onRefresh: () => void | Promise<unknown>,
  { enabled = true, intervalMs = 45_000, minGapMs = 5_000 }: UseAutoRefreshOptions = {}
) {
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;

  const lastRunAtRef = useRef(0);
  const lastTypingAtRef = useRef(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const markTyping = () => {
      lastTypingAtRef.current = Date.now();
    };

    const runRefresh = async () => {
      if (document.visibilityState !== "visible") return;
      if (inFlightRef.current) return;
      const now = Date.now();
      if (now - lastRunAtRef.current < minGapMs) return;
      if (now - lastTypingAtRef.current < 3_000) return;

      inFlightRef.current = true;
      lastRunAtRef.current = now;
      try {
        await callbackRef.current();
      } catch {
        // Silent background sync must never surface disruptive errors or clear UI state.
      } finally {
        inFlightRef.current = false;
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void runRefresh();
      }
    };

    document.addEventListener("input", markTyping, { capture: true, passive: true });
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    const timer = window.setInterval(() => {
      void runRefresh();
    }, intervalMs);

    return () => {
      document.removeEventListener("input", markTyping, { capture: true });
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.clearInterval(timer);
    };
  }, [enabled, intervalMs, minGapMs]);
}
