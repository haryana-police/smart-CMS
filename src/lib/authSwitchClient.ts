"use client";

import type { UserSession } from "@/types";

export interface SwitchCandidate {
  id: string;
  username: string;
  name: string;
  meta: string;
  role: string;
  unit: string;
  district: string;
  kind: "OFFICER" | "DEMO";
}

export interface SwitchedFromInfo {
  username: string;
  name: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body?.error || "Request failed.");
  }
  return body as T;
}

export const authSwitchClient = {
  async switchCandidates(q = "", limit = 200): Promise<SwitchCandidate[]> {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    params.set("limit", String(limit));
    const data = await requestJson<{ candidates: SwitchCandidate[] }>(`/api/auth/switch-candidates?${params}`);
    return data.candidates || [];
  },

  switchUser(username: string): Promise<{ user: UserSession; switchFrom: SwitchedFromInfo }> {
    return requestJson<{ user: UserSession; switchFrom: SwitchedFromInfo }>("/api/auth/switch-user", {
      method: "POST",
      body: JSON.stringify({ username }),
    });
  },

  switchBack(): Promise<{ user: UserSession }> {
    return requestJson<{ user: UserSession }>("/api/auth/switch-back", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },

  fetchMe(): Promise<{ user: UserSession | null; switchFrom: SwitchedFromInfo | null }> {
    return requestJson<{ user: UserSession | null; switchFrom: SwitchedFromInfo | null }>("/api/auth/me");
  },

  logout(): Promise<{ success: boolean }> {
    return requestJson<{ success: boolean }>("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
    });
  },
};
