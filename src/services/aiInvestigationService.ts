import {
  AiInvestigationProcessError,
  findInvestiqRoot,
  resolveReachableInvestigationServer,
} from '@/lib/aiInvestigationProcess';
import {
  AiInvestigationConfigError,
  buildInvestigationSyncPayload,
  getInvestigationServerCandidates,
  getInvestigationUrls,
  signInvestigationToken,
} from '@/lib/aiInvestigationSso';
import { isFirVisibleToUser } from '@/lib/firIntegrity';
import { canReadCaseEvidence } from '@/services/evidenceCaseAccess';
import { readFirRecordById, readFirRecords } from '@/services/firRepository';
import { readEvidenceStore } from '@/services/processedEvidenceStore';
import type { UserSession } from '@/types';

export class AiInvestigationError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'AiInvestigationError';
    this.status = status;
  }
}

export interface LaunchAiInvestigationResult {
  ok: true;
  launchUrl: string;
  embedUrl: string;
  synced: boolean;
  syncedDocuments: number;
  caseId?: string;
}

/** Candidate server URLs when auto-detecting Test VM InvestiQ across NAT/Docker bridge. */
function buildServerUrlCandidates(primaryUrl: string): string[] {
  const explicit =
    process.env.AI_INVESTIGATION_URL ||
    process.env.AI_INVESTIGATION_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_AI_INVESTIGATION_URL;
  if (explicit || primaryUrl !== 'http://112.196.123.220:18093') {
    return [primaryUrl];
  }
  return [primaryUrl, 'http://host.docker.internal:8093', 'http://host.docker.internal:5175'];
}

/** Fetch across fallback URLs only when a network error occurs and no explicit URL was forced. */
async function fetchWithFallback(
  candidates: string[],
  buildPath: string,
  init: RequestInit
): Promise<{ response: Response; baseUrl: string }> {
  let lastError: unknown;
  for (const baseUrl of candidates) {
    try {
      const response = await fetch(`${baseUrl}${buildPath}`, init);
      return { response, baseUrl };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export async function launchAiInvestigation(
  user: UserSession,
  opts?: { firId?: string; view?: string; req?: Request }
): Promise<LaunchAiInvestigationResult> {
  let publicUrl: string;
  let serverUrl: string;
  try {
    ({ publicUrl, serverUrl } = getInvestigationUrls(opts?.req));
  } catch (error) {
    if (error instanceof AiInvestigationConfigError) {
      throw new AiInvestigationError(error.message, error.status);
    }
    throw error;
  }

  const candidateList = getInvestigationServerCandidates(opts?.req, {
    hasLocalInvestiqDir: Boolean(findInvestiqRoot()),
  });
  let serverCandidates = candidateList.length > 0 ? candidateList : buildServerUrlCandidates(serverUrl);
  const firId = opts?.firId ? String(opts.firId).trim() : '';
  const view = opts?.view ? String(opts.view).trim() : '';
  let syncedDocuments = 0;

  try {
    const resolved = await resolveReachableInvestigationServer({
      req: opts?.req,
      candidateUrls: serverCandidates,
    });
    serverUrl = resolved.serverUrl;
    serverCandidates = [serverUrl, ...serverCandidates.filter((c) => c !== serverUrl)];
  } catch (error) {
    if (error instanceof AiInvestigationProcessError) {
      throw new AiInvestigationError(error.message, error.status);
    }
    throw error;
  }

  if (firId) {
    type FirByIdFn = typeof readFirRecordById;
    const byIdFn = readFirRecordById as FirByIdFn | undefined;
    const fir =
      typeof byIdFn === 'function'
        ? await byIdFn(firId)
        : (await readFirRecords()).find((record) => record.id === firId);
    if (!fir || !isFirVisibleToUser(user, fir)) {
      throw new AiInvestigationError('FIR not found or access denied.', 403);
    }

    const caseIds = new Set([fir.id, fir.sourceComplaintId].filter(Boolean));
    const store = await readEvidenceStore();
    const candidates = store.filter((record) => record.caseId && caseIds.has(record.caseId));
    const accessFlags = await Promise.all(candidates.map((record) => canReadCaseEvidence(user, record)));
    const evidence = candidates.filter((_, idx) => accessFlags[idx]);

    let telecomStore = null;
    try {
      const mod = await import('@/services/telecomService');
      if (mod?.telecomService && typeof mod.telecomService.getStore === 'function') {
        telecomStore = await mod.telecomService.getStore();
      }
    } catch {
      telecomStore = null;
    }

    const { caseData, files } = buildInvestigationSyncPayload(fir, evidence, process.cwd(), telecomStore);

    let syncToken: string;
    try {
      syncToken = signInvestigationToken(user, 'cms-sync');
    } catch (error) {
      if (error instanceof AiInvestigationConfigError) {
        throw new AiInvestigationError(error.message, error.status);
      }
      throw error;
    }

    let syncResponse: Response;
    let activeServerUrl = serverUrl;
    try {
      ({ response: syncResponse, baseUrl: activeServerUrl } = await fetchWithFallback(
        serverCandidates,
        '/api/integrations/cms/sync-fir',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CMS-Sync-Token': syncToken,
          },
          body: JSON.stringify({ caseData }),
          ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? { signal: AbortSignal.timeout(15_000) }
            : {}),
        }
      ));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new AiInvestigationError(
        `Could not reach AI Investigation server at ${serverUrl} (${detail}). Ensure InvestiQ is running and AI_INVESTIGATION_URL is configured.`,
        502
      );
    }

    if (!syncResponse.ok) {
      let detail = `AI Investigation sync failed (HTTP ${syncResponse.status}).`;
      try {
        const body = await syncResponse.json();
        if (body && typeof body.error === 'string') detail = body.error;
      } catch {
        // Keep status message
      }
      throw new AiInvestigationError(detail, syncResponse.status >= 400 ? syncResponse.status : 502);
    }

    const syncJson = (await syncResponse.json()) as { missingDocIds?: string[] };
    const missingSet = new Set(Array.isArray(syncJson.missingDocIds) ? syncJson.missingDocIds : []);

    for (const file of files) {
      if (!missingSet.has(file.docId)) continue;
      const fileSyncToken = signInvestigationToken(user, 'cms-sync');
      let uploadResponse: Response;
      try {
        uploadResponse = await fetch(
          `${activeServerUrl}/api/integrations/cms/sync-file/${encodeURIComponent(fir.id)}/${encodeURIComponent(file.docId)}`,
          {
            method: 'PUT',
            headers: {
              'X-CMS-Sync-Token': fileSyncToken,
              'X-File-Name': encodeURIComponent(file.name),
              'Content-Type': file.mimeType || 'application/octet-stream',
            },
            body: new Uint8Array(file.buffer),
            ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? { signal: AbortSignal.timeout(30_000) }
              : {}),
          }
        );
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new AiInvestigationError(
          `Lost connection to AI Investigation while syncing document "${file.name}" (${detail}).`,
          502
        );
      }
      if (!uploadResponse.ok) {
        throw new AiInvestigationError(
          `Failed to sync document "${file.name}" to AI Investigation (HTTP ${uploadResponse.status}).`,
          502
        );
      }
      syncedDocuments += 1;
    }
  } else {
    let healthRes: Response;
    let activeHealthUrl = serverUrl;
    try {
      ({ response: healthRes, baseUrl: activeHealthUrl } = await fetchWithFallback(
        serverCandidates,
        '/api/health',
        {
          method: 'GET',
          ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
            ? { signal: AbortSignal.timeout(3_000) }
            : {}),
        }
      ));
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new AiInvestigationError(
        `AI Investigation server is not running at ${serverUrl} (${detail}). Ensure ${serverUrl} or configured AI_INVESTIGATION_URL is reachable.`,
        502
      );
    }
    if (!healthRes.ok) {
      throw new AiInvestigationError(
        `AI Investigation server at ${activeHealthUrl} returned HTTP ${healthRes.status}.`,
        502
      );
    }
  }

  let ssoToken: string;
  try {
    ssoToken = signInvestigationToken(user, 'cms-sso', firId ? { targetCaseId: firId } : undefined);
  } catch (error) {
    if (error instanceof AiInvestigationConfigError) {
      throw new AiInvestigationError(error.message, error.status);
    }
    throw error;
  }

  const hashParams = new URLSearchParams();
  hashParams.set('cmsSso', ssoToken);
  if (firId) hashParams.set('caseId', firId);
  if (view) hashParams.set('view', view);

  const hash = hashParams.toString();

  return {
    ok: true,
    launchUrl: `${publicUrl}/#${hash}`,
    embedUrl: `/api/ai-investigation-app/index.html#${hash}`,
    synced: Boolean(firId),
    syncedDocuments,
    ...(firId ? { caseId: firId } : {}),
  };
}
