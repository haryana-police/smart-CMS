"use client";

import { useEffect, useState } from "react";
import { canUseMyFiles } from "@/lib/myFilesAuth";

export interface MyFileOption {
  id: string;
  firNumber: string;
  fileName: string;
  notes: string;
  ownerName?: string;
}

/**
 * Loads the current user's private My Files list for FIR workspace dropdowns.
 * Only fires for IO (ENQUIRY_OFFICER) and Dev Admin (SUPER_ADMIN) — zero network
 * calls and zero visibility for SHO, DSP, ASP, SP, or other roles.
 */
export function useMyFilesOptions(
  user?: { id?: string | null; role?: string | null } | null,
): MyFileOption[] {
  const allowed = canUseMyFiles(user);
  const userId = user?.id || "";
  const [items, setItems] = useState<MyFileOption[]>([]);

  useEffect(() => {
    if (!allowed || !userId) {
      setItems([]);
      return;
    }
    const controller = new AbortController();
    fetch("/api/fir/my-files", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data.files) ? data.files : [];
      })
      .then((list) => {
        if (!controller.signal.aborted) setItems(list);
      })
      .catch(() => {
        if (!controller.signal.aborted) setItems([]);
      });
    return () => controller.abort();
  }, [allowed, userId]);

  return items;
}
