"use client";

import { useEffect, useState } from "react";
import { canCreateSit } from "@/lib/sitRoles";

/**
 * Returns whether the SIT navigation section should be shown for the given user.
 * - SIT creator/senior roles (DSP, ASP, SP, SUPER_ADMIN) always see it.
 * - All other roles (SHO, IO, MHC, MM, etc.) only see it once they are an active
 *   member of at least one SIT (checked silently via GET /api/sit?limit=1).
 */
export function useSitNavVisibility(
  user?: { id?: string | null; role?: string | null } | null,
): boolean {
  const isCreator = canCreateSit(user);
  const userId = user?.id || "";
  const [isMember, setIsMember] = useState(false);

  useEffect(() => {
    if (!userId || isCreator) {
      setIsMember(false);
      return;
    }

    const controller = new AbortController();
    fetch("/api/sit?limit=1", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = await res.json();
        return Number(data?.total || 0) > 0 || (Array.isArray(data?.sits) && data.sits.length > 0);
      })
      .then((hasSit) => {
        if (!controller.signal.aborted) setIsMember(hasSit);
      })
      .catch(() => {
        if (!controller.signal.aborted) setIsMember(false);
      });

    return () => controller.abort();
  }, [userId, isCreator]);

  return isCreator || isMember;
}
