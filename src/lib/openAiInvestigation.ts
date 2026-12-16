"use client";

export interface OpenAiInvestigationOptions {
  firId?: string;
  view?: string;
}

export interface OpenAiInvestigationResponse {
  ok: true;
  launchUrl: string;
  embedUrl?: string;
  synced: boolean;
  syncedDocuments: number;
  caseId?: string;
}

export function buildAiInvestigationRoute(
  opts: Pick<OpenAiInvestigationOptions, "firId" | "view"> = {}
): string {
  const params = new URLSearchParams();
  if (opts.firId) params.set("firId", opts.firId);
  if (opts.view) params.set("view", opts.view);
  const qs = params.toString();
  return qs ? `/ai-investigation?${qs}` : "/ai-investigation";
}

export async function requestAiInvestigationSession(
  opts: Pick<OpenAiInvestigationOptions, "firId" | "view"> = {}
): Promise<OpenAiInvestigationResponse> {
  const res = await fetch("/api/integrations/ai-investigation/launch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(opts.firId ? { firId: opts.firId } : {}),
      ...(opts.view ? { view: opts.view } : {}),
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || (!data?.embedUrl && !data?.launchUrl)) {
    throw new Error(
      typeof data?.error === "string" && data.error
        ? data.error
        : `Failed to connect to AI Investigation (HTTP ${res.status}).`
    );
  }

  return data as OpenAiInvestigationResponse;
}

export function openAiInvestigation(
  opts: OpenAiInvestigationOptions = {}
): void {
  const href = buildAiInvestigationRoute(opts);
  if (typeof window === "undefined") return;
  const opened = window.open(href, "_blank", "noopener,noreferrer");
  if (!opened) {
    window.location.assign(href);
  }
}
