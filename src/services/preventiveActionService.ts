import type { PreventiveActionRecord } from "@/types/preventiveAction";

const ENDPOINT = "/api/preventive-action";

export const PreventiveActionService = {
  async list(): Promise<PreventiveActionRecord[]> {
    const res = await fetch(ENDPOINT, { cache: "no-store" });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error || "Failed to load Preventive Action records.");
    }
    const data = (await res.json()) as { records?: PreventiveActionRecord[] };
    return Array.isArray(data.records) ? data.records : [];
  },

  async save(record: PreventiveActionRecord): Promise<PreventiveActionRecord> {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(record),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || "Failed to save Preventive Action record.");
    }
    return data.record as PreventiveActionRecord;
  },

  async remove(id: string): Promise<void> {
    const res = await fetch(`${ENDPOINT}?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || "Failed to delete Preventive Action record.");
    }
  },
};
