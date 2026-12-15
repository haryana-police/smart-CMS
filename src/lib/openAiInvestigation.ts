"use client";

export interface OpenAiInvestigationOptions {
  firId?: string;
  view?: string;
}

export interface OpenAiInvestigationResponse {
  ok: true;
  launchUrl: string;
  synced: boolean;
  syncedDocuments: number;
  caseId?: string;
  popupBlocked?: boolean;
}

export async function openAiInvestigation(
  opts: OpenAiInvestigationOptions = {}
): Promise<OpenAiInvestigationResponse> {
  const popup = typeof window !== "undefined" ? window.open("", "_blank") : null;
  if (popup) {
    try {
      popup.opener = null;
      popup.document.title = "Connecting to AI Investigation...";
      popup.document.body.innerHTML =
        '<div style="font-family:system-ui,-apple-system,sans-serif;padding:2rem;color:#0f172a;max-width:520px;margin:2rem auto;">' +
        '<h2 style="margin:0 0 0.5rem;font-size:1.25rem;">Connecting to AI Investigation (InvestiQ)…</h2>' +
        '<p style="color:#475569;margin:0;font-size:0.95rem;">Signing you in and syncing FIR records securely. Please wait…</p>' +
        "</div>";
    } catch {
      // Ignore cross-origin restrictions
    }
  }

  try {
    const res = await fetch("/api/integrations/ai-investigation/launch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(opts.firId ? { firId: opts.firId } : {}),
        ...(opts.view ? { view: opts.view } : {}),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.launchUrl) {
      throw new Error(
        typeof data?.error === "string" && data.error
          ? data.error
          : `Failed to launch AI Investigation (HTTP ${res.status}).`
      );
    }

    const url = String(data.launchUrl);
    if (!/^https?:\/\//i.test(url)) {
      throw new Error("Invalid AI Investigation launch URL returned by server.");
    }

    if (popup && !popup.closed) {
      popup.location.replace(url);
      return { ...data, popupBlocked: false };
    }

    const fallbackWin = typeof window !== "undefined" ? window.open(url, "_blank", "noopener,noreferrer") : null;
    return { ...data, popupBlocked: !fallbackWin };
  } catch (error) {
    if (popup && !popup.closed) {
      try {
        popup.close();
      } catch {
        // Ignore close failures
      }
    }
    throw error;
  }
}
