import { NextResponse } from "next/server";
import { apiAccess } from "@/lib/apiSecurity";
import { readFirRecordsCached } from "@/services/firRepository";
import { readComplaintsCached } from "@/services/complaintRepository";

export interface LinkSearchResultItem {
  id: string;
  kind: "FIR" | "COMPLAINT";
  number: string;
  firNumber?: string;
  cmsFirNumber?: string;
  complainantName: string;
  policeStation: string;
  district: string;
  date: string;
}

/**
 * Cross-station (Haryana-wide) read-only search strictly for linking Complaints & FIRs.
 * Supports optional ?district=...&policeStation=...&q=... filters and returns the list
 * of available districts & stations along with minimal non-sensitive summary fields.
 */
export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  const url = new URL(req.url);
  const type = (url.searchParams.get("type") || "FIR").toUpperCase();
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const districtFilter = (url.searchParams.get("district") || "").trim().toLowerCase();
  const stationFilter = (url.searchParams.get("policeStation") || "").trim().toLowerCase();
  const excludeId = (url.searchParams.get("excludeId") || "").trim();
  const limit = Math.min(100, Math.max(1, Number.parseInt(url.searchParams.get("limit") || "50", 10) || 50));

  try {
    const [allComplaints, allFirs] = await Promise.all([
      readComplaintsCached(),
      readFirRecordsCached(),
    ]);

    // Build case-insensitively deduplicated districts & stationsByDistrict map across Haryana
    const isAllPlaceholder = (v: string) => {
      const k = v.trim().toLowerCase();
      return !k || k === "all" || k === "all districts" || k === "all stations" || k === "all police stations";
    };
    const pickLabel = (existing: string | undefined, candidate: string) => {
      if (!existing) return candidate;
      const existingAllCaps = existing === existing.toUpperCase() && existing !== existing.toLowerCase();
      const candidateAllCaps = candidate === candidate.toUpperCase() && candidate !== candidate.toLowerCase();
      if (existingAllCaps && !candidateAllCaps) return candidate;
      return existing;
    };

    const districtByKey = new Map<string, string>();
    const allStationsByKey = new Map<string, string>();
    const stationsMap = new Map<string, Map<string, string>>();

    const addLocation = (d?: string, s?: string) => {
      const rawDist = String(d || "").trim();
      const rawStn = String(s || "").trim();
      const distValid = !isAllPlaceholder(rawDist);
      const stnValid = !isAllPlaceholder(rawStn);
      const dKey = rawDist.toLowerCase();
      const sKey = rawStn.toLowerCase();

      if (distValid) districtByKey.set(dKey, pickLabel(districtByKey.get(dKey), rawDist));
      if (stnValid) allStationsByKey.set(sKey, pickLabel(allStationsByKey.get(sKey), rawStn));
      if (distValid && stnValid) {
        let bucket = stationsMap.get(dKey);
        if (!bucket) {
          bucket = new Map<string, string>();
          stationsMap.set(dKey, bucket);
        }
        bucket.set(sKey, pickLabel(bucket.get(sKey), rawStn));
      }
    };
    for (const c of allComplaints) addLocation(c.district, c.policeStation);
    for (const f of allFirs) addLocation(f.district, f.policeStation);

    const districts = Array.from(districtByKey.values()).sort((a, b) => a.localeCompare(b));
    const stationsByDistrict: Record<string, string[]> = {};
    for (const [dKey, sMap] of stationsMap.entries()) {
      const label = districtByKey.get(dKey);
      if (label) {
        stationsByDistrict[label] = Array.from(sMap.values()).sort((a, b) => a.localeCompare(b));
      }
    }
    const allStations = Array.from(allStationsByKey.values()).sort((a, b) => a.localeCompare(b));

    if (type === "COMPLAINT") {
      const filtered = allComplaints.filter((c) => {
        if (excludeId && (c.id === excludeId || c.complaintNumber === excludeId)) return false;
        if (districtFilter && (c.district || "").trim().toLowerCase() !== districtFilter) return false;
        if (stationFilter && (c.policeStation || "").trim().toLowerCase() !== stationFilter) return false;
        if (!q) return true;
        return (
          (c.complaintNumber || "").toLowerCase().includes(q) ||
          (c.complainantName || "").toLowerCase().includes(q) ||
          (c.policeStation || "").toLowerCase().includes(q) ||
          (c.district || "").toLowerCase().includes(q) ||
          (c.createdAt || "").toLowerCase().includes(q)
        );
      });

      const items: LinkSearchResultItem[] = filtered.slice(0, limit).map((c) => ({
        id: c.id,
        kind: "COMPLAINT",
        number: c.complaintNumber,
        complainantName: c.complainantName || "",
        policeStation: c.policeStation || "",
        district: c.district || "",
        date: c.createdAt || "",
      }));

      return NextResponse.json({
        items,
        total: filtered.length,
        districts,
        stationsByDistrict,
        allStations,
      });
    }

    const filtered = allFirs.filter((f) => {
      if (excludeId && (f.id === excludeId || f.firNumber === excludeId)) return false;
      if (districtFilter && (f.district || "").trim().toLowerCase() !== districtFilter) return false;
      if (stationFilter && (f.policeStation || "").trim().toLowerCase() !== stationFilter) return false;
      if (!q) return true;
      return (
        (f.firNumber || "").toLowerCase().includes(q) ||
        (f.cmsFirNumber || "").toLowerCase().includes(q) ||
        (f.complainantName || "").toLowerCase().includes(q) ||
        (f.policeStation || "").toLowerCase().includes(q) ||
        (f.district || "").toLowerCase().includes(q) ||
        (f.firDate || "").toLowerCase().includes(q)
      );
    });

    const items: LinkSearchResultItem[] = filtered.slice(0, limit).map((f) => ({
      id: f.id,
      kind: "FIR",
      number: f.cmsFirNumber || f.firNumber,
      firNumber: f.firNumber,
      cmsFirNumber: f.cmsFirNumber,
      complainantName: f.complainantName || "",
      policeStation: f.policeStation || "",
      district: f.district || "",
      date: f.firDate || f.createdAt || "",
    }));

    return NextResponse.json({
      items,
      total: filtered.length,
      districts,
      stationsByDistrict,
      allStations,
    });
  } catch (err) {
    console.error("[GET /api/links/search] error:", err);
    return NextResponse.json({ error: "Cross-station link search failed." }, { status: 500 });
  }
}
