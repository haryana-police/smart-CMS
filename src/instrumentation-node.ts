const globalForHrms = globalThis as unknown as {
  __hrmsSyncTimeout?: ReturnType<typeof setTimeout>;
  __hrmsSyncInterval?: ReturnType<typeof setInterval>;
  __investiqAutoStartAttempted?: boolean;
};

async function ensureInvestiqOnBoot(): Promise<void> {
  if (globalForHrms.__investiqAutoStartAttempted) return;
  globalForHrms.__investiqAutoStartAttempted = true;
  if (process.env.AI_INVESTIGATION_AUTOSTART === "false") return;
  try {
    const { resolveReachableInvestigationServer } = await import("@/lib/aiInvestigationProcess");
    const res = await resolveReachableInvestigationServer();
    if (res.started) {
      console.log(`[investiq:auto-start] Started AI-Investigation at ${res.serverUrl} (pid ${res.pid})`);
    }
  } catch (error) {
    console.warn(
      "[investiq:auto-start] Deferred:",
      error instanceof Error ? error.message : String(error)
    );
  }
}

function msUntilNext1201AM(): number {
  const now = new Date();
  const next = new Date(now);
  next.setHours(0, 1, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next.getTime() - now.getTime();
}

async function runLegacyPanipatFallback(): Promise<void> {
  if (process.env.CMS_HRMS_LEGACY_FALLBACK === "false") return;
  try {
    const { spawn } = await import("node:child_process");
    await new Promise<void>((resolve) => {
      const child = spawn(
        process.execPath,
        ["scripts/sync-hrms-panipat-district.mjs"],
        { cwd: process.cwd(), env: process.env, stdio: "inherit" },
      );
      child.once("error", (error) => {
        console.error("[hrms:auto-sync] Panipat fallback could not start:", error);
        resolve();
      });
      child.once("exit", (code) => {
        if (code === 0) {
          console.warn("[hrms:auto-sync] State-wide sync failed; legacy Panipat roster fallback completed.");
        } else {
          console.error(`[hrms:auto-sync] Panipat fallback exited with code ${code ?? "unknown"}.`);
        }
        resolve();
      });
    });
  } catch (error) {
    console.error("[hrms:auto-sync] Panipat fallback failed:", error);
  }
}

export async function registerNodeInstrumentation(): Promise<void> {
  await ensureInvestiqOnBoot();
  if (!process.env.HRMS_DATABASE_URL) return;
  if (globalForHrms.__hrmsSyncTimeout || globalForHrms.__hrmsSyncInterval) return;

  const runSync = async () => {
    try {
      const { syncHrmsPanipatUsers } = await import("@/lib/hrmsSync");
      const res = await syncHrmsPanipatUsers();
      console.log(`[hrms:auto-sync] Synced ${res.synced} users (remaining: ${res.remaining}) at ${res.syncedAt}`);
    } catch (error) {
      console.error("[hrms:auto-sync] Failed:", error);
      await runLegacyPanipatFallback();
    }
  };

  // Run once on server startup, then daily at 12:01 AM
  void runSync();

  const delayMs = msUntilNext1201AM();
  const oneDayMs = 24 * 60 * 60 * 1000;

  globalForHrms.__hrmsSyncTimeout = setTimeout(() => {
    void runSync();
    globalForHrms.__hrmsSyncInterval = setInterval(() => {
      void runSync();
    }, oneDayMs);
  }, delayMs);
}
