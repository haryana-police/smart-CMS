"use client";

import { useEffect, useState } from "react";

export type TransferredIoPendingItem = {
  id: string;
  label: string;
  sublabel: string;
  status: string;
  transferredOfficer: {
    id: string;
    name: string;
    rank: string;
    pno: string;
  } | null;
};

/**
 * Load the transferred/retired IO queue for the selected stations. Callers use
 * the returned IDs to mark individual rows; the queue is no longer rendered as
 * a global banner.
 */
export function useTransferredIoPending(
  mode: "fir" | "complaints",
  policeStation?: string | string[],
): TransferredIoPendingItem[] {
  const [pending, setPending] = useState<TransferredIoPendingItem[]>([]);

  const selectedStations = (Array.isArray(policeStation) ? policeStation : [policeStation])
    .map((station) => String(station || "").trim())
    .filter((station) => station && !station.toLowerCase().startsWith("all stations"));
  const stationFilter = selectedStations.length
    ? `?${selectedStations
        .map((station) => `policeStation=${encodeURIComponent(station)}`)
        .join("&")}`
    : "";
  const endpoint =
    mode === "fir" ? "/api/fir/transferred-io" : "/api/complaints/transferred-io";

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    fetch(`${endpoint}${stationFilter}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled) return;
        const raw = mode === "fir" ? (data.pendingFirs || []) : (data.pendingComplaints || []);
        setPending(
          raw.map((item: any) => ({
            id: String(item.id || ""),
            label: String(
              mode === "fir" ? `FIR ${item.firNumber || item.id}` : item.complaintNumber || item.id,
            ),
            sublabel: String(
              mode === "fir" ? item.policeStation || "" : item.subject || "",
            ),
            status: String(item.status || ""),
            transferredOfficer: item.transferredOfficer || null,
          })),
        );
      })
      .catch(() => {
        if (!cancelled) setPending([]);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [endpoint, stationFilter, mode]);

  return pending;
}
