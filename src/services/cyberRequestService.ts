"use client";

import type { CyberRequest, RequestCellType } from "@/types/cyberRequest";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || "Cyber cell request could not be saved.");
  return body as T;
}

export const cyberRequestService = {
  async list(params: { firId?: string; complaintId?: string; cellType?: RequestCellType } = {}): Promise<CyberRequest[]> {
    const query = new URLSearchParams();
    if (params.firId) query.set("firId", params.firId);
    if (params.complaintId) query.set("complaintId", params.complaintId);
    if (params.cellType) query.set("cellType", params.cellType);
    const result = await requestJson<{ requests: CyberRequest[] }>(`/api/cyber-requests${query.size ? `?${query}` : ""}`);
    return result.requests || [];
  },

  create(input: Partial<CyberRequest>): Promise<CyberRequest> {
    return requestJson<{ request: CyberRequest }>("/api/cyber-requests", { method: "POST", body: JSON.stringify(input) }).then((result) => result.request);
  },

  update(id: string, patch: Record<string, unknown>): Promise<CyberRequest> {
    return requestJson<{ request: CyberRequest }>(`/api/cyber-requests/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }).then((result) => result.request);
  },
};
