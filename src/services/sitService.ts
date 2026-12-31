import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { ensureSitTables } from "@/lib/sitSchema";
import {
  buildSitChangeDiff,
  buildSitPeriodKey,
  canAddSitNote,
  canCreateSit,
  canManageSit,
  formatSitNumber,
  isSitHeadUser,
  isSitSeniorOfficer,
} from "@/lib/sitRoles";
import { isFirVisibleToUser, stationMatches } from "@/lib/firIntegrity";
import { normalizeOfficerRole } from "@/lib/officerRoles";
import { formatPoliceRank, sortOfficersByRankAndName } from "@/lib/complaintFormatters";
import { readFirRecordsCached } from "@/services/firRepository";
import { getMainFIRStatus, type FIRItem, type UserSession } from "@/types";
import type { Prisma } from "@prisma/client";
import type {
  SitEntryLinkType,
  SitFirEntryLinkInfo,
  SitFirOption,
  SitFirOptionResponse,
  SitFirSummary,
  SitLinkedContextResponse,
  SitLinkedFirCandidate,
  SitListResponse,
  SitMemberInfo,
  SitNotificationInfo,
  SitOfficerOption,
  SitOptionsResponse,
  SitReportInfo,
  SitStationOption,
  SitSummary,
  SitTimelineEntryInfo,
} from "@/types/sit";

export class SitServiceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "SitServiceError";
    this.status = status;
  }
}

/** Shared route-error responder so every SIT endpoint reports consistently. */
export function sitErrorResponse(error: unknown): Response {
  if (error instanceof SitServiceError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error("[sit] request failed:", error);
  return Response.json({ error: "SIT request failed." }, { status: 503 });
}

export interface SitMemberInput {
  userId?: string;
  name?: string;
  rank?: string;
  pno?: string;
  isHead?: boolean;
}

export interface SitCreateInput {
  title?: string;
  purpose?: string;
  firIds: string[];
  members: SitMemberInput[];
}

export interface SitUpdateInput {
  title?: string | null;
  purpose?: string | null;
  firIds?: string[];
  members?: SitMemberInput[];
  action?: "close" | "reopen";
}

type SitWithRelations = {
  id: string;
  sitNumber: string;
  title: string | null;
  purpose: string | null;
  status: string;
  district: string | null;
  createdById: string;
  createdByName: string;
  createdByRole: string | null;
  createdByStation: string | null;
  createdAt: Date;
  updatedAt: Date;
  closedAt: Date | null;
  closedById: string | null;
  closedByName: string | null;
  firs: Array<{ id: string; firId: string; firNumber: string | null; addedAt: Date }>;
  members: Array<{
    id: string;
    userId: string | null;
    name: string;
    rank: string | null;
    pno: string | null;
    role: string | null;
    policeStation: string | null;
    policeStationId: string | null;
    district: string | null;
    isCustom: boolean;
    addedAt: Date;
  }>;
};

interface ResolvedMemberRow {
  userId: string | null;
  name: string;
  rank: string | null;
  pno: string | null;
  role: string | null;
  policeStation: string | null;
  policeStationId: string | null;
  district: string | null;
  isCustom: boolean;
  isHead: boolean;
}

interface RawTimelineRow {
  id: string;
  sitId: string;
  eventType: string;
  title: string;
  details: string | null;
  actorId: string | null;
  actorName: string;
  actorRole: string | null;
  createdAt: Date;
}

interface RawReportRow {
  id: string;
  sitId: string;
  reportNumber: string;
  subject: string;
  summary: string;
  findings: string | null;
  recommendations: string | null;
  status: string;
  submittedById: string;
  submittedByName: string;
  submittedByRank: string | null;
  submittedByRole: string | null;
  submittedToId: string;
  submittedToName: string;
  createdAt: Date;
}

interface RawNotificationRow {
  id: string;
  sitId: string;
  sitNumber: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
}

function makeId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

function formatMemberTimelineLine(member: {
  name: string;
  rank?: string | null;
  policeStation?: string | null;
}): string {
  const rank = member.rank ? formatPoliceRank(member.rank) : "";
  const fullName = `${rank ? `${rank} ` : ""}${member.name}`.trim();
  const station = String(member.policeStation || "").trim();
  return `• ${fullName}${station ? ` · ${station}` : ""}`;
}

function cleanText(value: string | null | undefined, maxLength: number): string | null {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, maxLength) : null;
}

function isAspRank(rank?: string | null): boolean {
  const value = String(rank || "").toUpperCase().replace(/[^A-Z]+/g, "_");
  return value.startsWith("ASP") || value.includes("ADDITIONAL_SP") || value.includes("ADDL_SP");
}

function istPeriod(now = new Date()): { month: string; year: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value || String(now.getFullYear());
  const month = parts.find((part) => part.type === "month")?.value || String(now.getMonth() + 1).padStart(2, "0");
  return { month, year };
}

function toStationOption(unit: { id: string; code: string; name: string; district: string }): SitStationOption {
  return { id: unit.id, code: unit.code, name: unit.name, district: unit.district };
}

function firStatusFilterKey(fir: FIRItem): string {
  return getMainFIRStatus(fir) === "Completed" ? "COMPLETED" : String(fir.status || "").toUpperCase();
}

function firImportant(fir: FIRItem): boolean {
  return Boolean(fir.isHeinous || fir.isHeinousCrime || fir.isSensitive || fir.isSensitiveFIR);
}

function summarizeFir(fir: FIRItem): SitFirSummary {
  return {
    id: fir.id,
    firNumber: fir.firNumber || "",
    firDate: fir.firDate,
    policeStation: fir.policeStation,
    district: fir.district,
    complainantName: fir.complainantName,
    actsAndSections: fir.actsAndSections,
    status: fir.status,
    important: firImportant(fir),
  };
}

// Raw PostgreSQL helpers for isHead / SitTimelineEntry / SitReport / SitNotification
// so runtime works cleanly even if the Windows Prisma DLL is locked by `next dev`.
async function loadHeadMemberIds(sitIds: string[]): Promise<Set<string>> {
  if (!sitIds.length) return new Set();
  try {
    const rows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "SitMember"
      WHERE "isHead" = true AND "sitId" = ANY(${sitIds}::text[])
    `;
    return new Set(rows.map((r) => r.id));
  } catch {
    return new Set();
  }
}

async function setMemberHeadFlags(sitId: string, headUserId: string | null, headMemberId?: string | null): Promise<void> {
  await prisma.$executeRaw`UPDATE "SitMember" SET "isHead" = false WHERE "sitId" = ${sitId}`;
  if (headMemberId) {
    await prisma.$executeRaw`UPDATE "SitMember" SET "isHead" = true WHERE "sitId" = ${sitId} AND "id" = ${headMemberId}`;
  } else if (headUserId) {
    await prisma.$executeRaw`UPDATE "SitMember" SET "isHead" = true WHERE "sitId" = ${sitId} AND "userId" = ${headUserId}`;
  }
}

async function insertTimelineEntry(entry: {
  sitId: string;
  eventType: string;
  title: string;
  details?: string | null;
  actorId?: string | null;
  actorName: string;
  actorRole?: string | null;
}): Promise<SitTimelineEntryInfo> {
  const id = makeId("sit_tl");
  const now = new Date();
  await prisma.$executeRaw`
    INSERT INTO "SitTimelineEntry" ("id", "sitId", "eventType", "title", "details", "actorId", "actorName", "actorRole", "createdAt")
    VALUES (${id}, ${entry.sitId}, ${entry.eventType}, ${entry.title.slice(0, 200)}, ${entry.details ? entry.details.slice(0, 4000) : null}, ${entry.actorId || null}, ${entry.actorName.slice(0, 150)}, ${entry.actorRole || null}, (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC'))
  `;
  return {
    id,
    eventType: entry.eventType,
    title: entry.title.slice(0, 200),
    details: entry.details ? entry.details.slice(0, 4000) : null,
    actorId: entry.actorId || null,
    actorName: entry.actorName.slice(0, 150),
    actorRole: entry.actorRole || null,
    createdAt: now.toISOString(),
  };
}

async function loadTimeline(sitId: string): Promise<SitTimelineEntryInfo[]> {
  try {
    const rows = await prisma.$queryRaw<RawTimelineRow[]>`
      SELECT "id", "sitId", "eventType", "title", "details", "actorId", "actorName", "actorRole", "createdAt"
      FROM "SitTimelineEntry"
      WHERE "sitId" = ${sitId}
      ORDER BY "createdAt" DESC
    `;
    return rows.map((row) => ({
      id: row.id,
      eventType: row.eventType,
      title: row.title,
      details: row.details,
      actorId: row.actorId,
      actorName: row.actorName,
      actorRole: row.actorRole,
      createdAt: new Date(row.createdAt).toISOString(),
    }));
  } catch {
    return [];
  }
}

async function loadReports(sitId: string): Promise<SitReportInfo[]> {
  try {
    const rows = await prisma.$queryRaw<RawReportRow[]>`
      SELECT "id", "sitId", "reportNumber", "subject", "summary", "findings", "recommendations",
             "status", "submittedById", "submittedByName", "submittedByRank", "submittedByRole",
             "submittedToId", "submittedToName", "createdAt"
      FROM "SitReport"
      WHERE "sitId" = ${sitId}
      ORDER BY "createdAt" DESC
    `;
    return rows.map((row) => ({
      id: row.id,
      reportNumber: row.reportNumber,
      subject: row.subject,
      summary: row.summary,
      findings: row.findings,
      recommendations: row.recommendations,
      status: row.status,
      submittedById: row.submittedById,
      submittedByName: row.submittedByName,
      submittedByRank: row.submittedByRank,
      submittedByRole: row.submittedByRole,
      submittedToId: row.submittedToId,
      submittedToName: row.submittedToName,
      createdAt: new Date(row.createdAt).toISOString(),
    }));
  } catch {
    return [];
  }
}

async function loadCountsBySit(sitIds: string[]): Promise<{
  timelineCounts: Map<string, number>;
  reportCounts: Map<string, number>;
}> {
  const timelineCounts = new Map<string, number>();
  const reportCounts = new Map<string, number>();
  if (!sitIds.length) return { timelineCounts, reportCounts };
  try {
    const [tlRows, rptRows] = await Promise.all([
      prisma.$queryRaw<Array<{ sitId: string; count: bigint }>>`
        SELECT "sitId", COUNT(*)::bigint AS count FROM "SitTimelineEntry"
        WHERE "sitId" = ANY(${sitIds}::text[])
        GROUP BY "sitId"
      `,
      prisma.$queryRaw<Array<{ sitId: string; count: bigint }>>`
        SELECT "sitId", COUNT(*)::bigint AS count FROM "SitReport"
        WHERE "sitId" = ANY(${sitIds}::text[])
        GROUP BY "sitId"
      `,
    ]);
    for (const row of tlRows) timelineCounts.set(row.sitId, Number(row.count));
    for (const row of rptRows) reportCounts.set(row.sitId, Number(row.count));
  } catch {
    /* ignore count lookup failure */
  }
  return { timelineCounts, reportCounts };
}

async function pushSitNotification(entry: {
  sitId: string;
  sitNumber: string;
  recipientUserId: string;
  type: string;
  title: string;
  message: string;
}): Promise<void> {
  if (!entry.recipientUserId || entry.recipientUserId === "cms_developer_admin") return;
  try {
    const id = makeId("sit_ntf");
    const nowIso = new Date().toISOString();
    await prisma.$executeRaw`
      INSERT INTO "SitNotification" ("id", "sitId", "sitNumber", "recipientUserId", "type", "title", "message", "isRead", "createdAt")
      VALUES (${id}, ${entry.sitId}, ${entry.sitNumber}, ${entry.recipientUserId}, ${entry.type}, ${entry.title.slice(0, 180)}, ${entry.message.slice(0, 600)}, false, (${nowIso}::timestamptz AT TIME ZONE 'UTC'))
    `;
  } catch (error) {
    console.error("[sit] notification write failed:", error);
  }
}

export async function listSitNotificationsForUser(user: UserSession): Promise<SitNotificationInfo[]> {
  if (!user?.id) return [];
  await ensureSitTables();
  try {
    const rows = await prisma.$queryRaw<RawNotificationRow[]>`
      SELECT "id", "sitId", "sitNumber", "type", "title", "message", "isRead", "createdAt"
      FROM "SitNotification"
      WHERE "recipientUserId" = ${user.id}
      ORDER BY "createdAt" DESC
      LIMIT 40
    `;
    return rows.map((row) => ({
      id: row.id,
      sitId: row.sitId,
      sitNumber: row.sitNumber,
      type: row.type,
      title: row.title,
      message: row.message,
      unread: !row.isRead,
      createdAt: new Date(row.createdAt).toISOString(),
    }));
  } catch (error) {
    console.error("[sit] notification read failed:", error);
    return [];
  }
}

export async function markSitNotificationsRead(user: UserSession, ids?: string[]): Promise<number> {
  if (!user?.id) return 0;
  await ensureSitTables();
  try {
    if (ids && ids.length) {
      const updated = await prisma.$executeRaw`
        UPDATE "SitNotification"
        SET "isRead" = true
        WHERE "recipientUserId" = ${user.id} AND "isRead" = false AND "id" = ANY(${ids}::text[])
      `;
      return Number(updated);
    }
    const updated = await prisma.$executeRaw`
      UPDATE "SitNotification"
      SET "isRead" = true
      WHERE "recipientUserId" = ${user.id} AND "isRead" = false
    `;
    return Number(updated);
  } catch {
    return 0;
  }
}

/**
 * Police stations from which this user may pick SIT members.
 */
export async function getSitStationScope(user: UserSession): Promise<SitStationOption[]> {
  const role = String(user.role || "").trim().toUpperCase();
  const district = String(user.district || "").trim();
  const select = { id: true, code: true, name: true, district: true } as const;

  if (role === "SUPER_ADMIN") {
    const units = await prisma.policeUnit.findMany({
      where: { type: "POLICE_STATION" },
      select,
      orderBy: [{ district: "asc" }, { name: "asc" }],
    });
    return units.map(toStationOption);
  }
  if (!district) return [];

  const districtWide =
    role === "SP_DISTRICT" ||
    role === "SP" ||
    role === "ASP_HQ" ||
    role === "ASP" ||
    (role === "DSP_SUBDIV" && (isAspRank(user.rank) || !(user.jurisdictionUnits && user.jurisdictionUnits.length)));

  if (districtWide) {
    const units = await prisma.policeUnit.findMany({
      where: { type: "POLICE_STATION", district: { equals: district, mode: "insensitive" } },
      select,
      orderBy: { name: "asc" },
    });
    return units.map(toStationOption);
  }

  if (role === "DSP_SUBDIV") {
    const allowedNames = new Set((user.jurisdictionUnits || []).map((name) => name.trim().toLowerCase()).filter(Boolean));
    if (!allowedNames.size) return [];
    const units = await prisma.policeUnit.findMany({
      where: { type: "POLICE_STATION", district: { equals: district, mode: "insensitive" } },
      select,
      orderBy: { name: "asc" },
    });
    return units.filter((unit) => allowedNames.has(unit.name.trim().toLowerCase())).map(toStationOption);
  }

  if (role === "SHO") {
    const unit = await prisma.policeUnit.findFirst({
      where: {
        type: "POLICE_STATION",
        name: { equals: String(user.stationName || "").trim(), mode: "insensitive" },
        district: { equals: district, mode: "insensitive" },
      },
      select,
    });
    return unit ? [toStationOption(unit)] : [];
  }

  return [];
}

function mapMember(member: SitWithRelations["members"][number], headIds: Set<string>): SitMemberInfo {
  return {
    id: member.id,
    userId: member.userId,
    name: member.name,
    rank: member.rank,
    pno: member.pno,
    role: member.role,
    policeStation: member.policeStation,
    policeStationId: member.policeStationId,
    district: member.district,
    isCustom: member.isCustom,
    isHead: headIds.has(member.id),
    addedAt: member.addedAt.toISOString(),
  };
}

function mapSit(
  sit: SitWithRelations,
  firIndex: Map<string, FIRItem>,
  user: UserSession,
  headIds: Set<string>,
  extra?: {
    timeline?: SitTimelineEntryInfo[];
    reports?: SitReportInfo[];
    timelineCount?: number;
    reportCount?: number;
  },
): SitSummary {
  const members = sit.members
    .map((member) => mapMember(member, headIds))
    .sort((a, b) => Number(b.isHead) - Number(a.isHead));
  return {
    id: sit.id,
    sitNumber: sit.sitNumber,
    title: sit.title,
    purpose: sit.purpose,
    status: sit.status === "CLOSED" ? "CLOSED" : "ACTIVE",
    district: sit.district,
    createdById: sit.createdById,
    createdByName: sit.createdByName,
    createdByRole: sit.createdByRole,
    createdByStation: sit.createdByStation,
    createdAt: sit.createdAt.toISOString(),
    updatedAt: sit.updatedAt.toISOString(),
    closedAt: sit.closedAt ? sit.closedAt.toISOString() : null,
    closedByName: sit.closedByName,
    firs: sit.firs.map((row) => {
      const fir = firIndex.get(row.firId);
      if (!fir) {
        return {
          id: row.firId,
          firNumber: row.firNumber || row.firId,
          missing: true,
        };
      }
      return summarizeFir(fir);
    }),
    members,
    timeline: extra?.timeline,
    reports: extra?.reports,
    timelineCount: extra?.timelineCount ?? extra?.timeline?.length ?? 0,
    reportCount: extra?.reportCount ?? extra?.reports?.length ?? 0,
    canManage: canManageSit(user, sit),
    isHead: isSitHeadUser(user, members),
    canAddNote: canAddSitNote(user, { createdById: sit.createdById, status: sit.status, members }),
  };
}

async function loadFirIndex(): Promise<Map<string, FIRItem>> {
  const records = await readFirRecordsCached();
  return new Map(records.map((fir) => [fir.id, fir]));
}

function sitVisibleToUser(
  user: UserSession,
  sit: SitWithRelations,
  firIndex: Map<string, FIRItem>,
): boolean {
  if (String(user.role || "").trim().toUpperCase() === "SUPER_ADMIN") return true;
  if (sit.createdById === user.id) return true;
  if (sit.members.some((member) => member.userId === user.id)) return true;
  // Non-senior officers (including SHO, IO, MHC) can only see a SIT if they
  // are explicitly added as a member or created it.
  if (!isSitSeniorOfficer(user)) return false;
  return sit.firs.some((row) => {
    const fir = firIndex.get(row.firId);
    return Boolean(fir && isFirVisibleToUser(user, fir));
  });
}

async function resolveSitFirRows(
  user: UserSession,
  firIds: string[],
  existingRows: Array<{ firId: string; firNumber: string | null }> = [],
  firIndex?: Map<string, FIRItem>,
): Promise<Array<{ firId: string; firNumber: string | null }>> {
  const uniqueIds = Array.from(new Set(firIds.map((id) => String(id || "").trim()).filter(Boolean)));
  if (!uniqueIds.length) throw new SitServiceError("Select at least one FIR.");
  const index = firIndex ?? (await loadFirIndex());
  const existing = new Map(existingRows.map((row) => [row.firId, row]));
  const rows: Array<{ firId: string; firNumber: string | null }> = [];
  for (const id of uniqueIds) {
    const fir = index.get(id);
    if (!fir) {
      const previous = existing.get(id);
      if (previous) {
        rows.push({ firId: id, firNumber: previous.firNumber });
        continue;
      }
      throw new SitServiceError("One of the selected FIRs no longer exists.");
    }
    if (!isFirVisibleToUser(user, fir)) {
      throw new SitServiceError("One of the selected FIRs is outside your scope.", 403);
    }
    rows.push({ firId: id, firNumber: fir.firNumber || null });
  }
  return rows;
}

async function resolveSitMembers(
  user: UserSession,
  inputs: SitMemberInput[],
  existingMembers: SitWithRelations["members"] = [],
): Promise<ResolvedMemberRow[]> {
  if (!inputs.length) throw new SitServiceError("Add at least one SIT member.");
  const stations = await getSitStationScope(user);
  const stationIds = new Set(stations.map((station) => station.id));
  const existingByUser = new Map(
    existingMembers
      .filter((member) => !member.isCustom && member.userId)
      .map((member) => [member.userId as string, member]),
  );

  const requestedRosterIds = Array.from(
    new Set(inputs.map((input) => String(input.userId || "").trim()).filter(Boolean)),
  );
  const newRosterIds = requestedRosterIds.filter((id) => !existingByUser.has(id));
  const accounts = newRosterIds.length
    ? await prisma.user.findMany({
        where: { id: { in: newRosterIds } },
        select: {
          id: true,
          pno: true,
          fullName: true,
          rank: true,
          role: true,
          status: true,
          unit: { select: { id: true, name: true, district: true } },
        },
      })
    : [];
  const accountById = new Map(accounts.map((account) => [account.id, account]));

  const seenRoster = new Set<string>();
  const seenCustom = new Set<string>();
  const resolved: ResolvedMemberRow[] = [];
  let headAssigned = false;

  for (const input of inputs) {
    const wantsHead = Boolean(input.isHead) && !headAssigned;
    const userId = String(input.userId || "").trim();
    if (userId) {
      if (seenRoster.has(userId)) continue;
      seenRoster.add(userId);
      const existing = existingByUser.get(userId);
      if (existing) {
        if (wantsHead) headAssigned = true;
        resolved.push({
          userId,
          name: existing.name,
          rank: existing.rank,
          pno: existing.pno,
          role: existing.role,
          policeStation: existing.policeStation,
          policeStationId: existing.policeStationId,
          district: existing.district,
          isCustom: false,
          isHead: wantsHead,
        });
        continue;
      }
      const account = accountById.get(userId);
      if (!account) throw new SitServiceError("A selected officer could not be found.");
      if (account.status !== "ACTIVE") throw new SitServiceError("A selected officer is not active.");
      const normalizedRole = normalizeOfficerRole(account.role);
      if (normalizedRole !== "ENQUIRY_OFFICER" && normalizedRole !== "SHO") {
        throw new SitServiceError("Only Investigating Officers (IO) or Station House Officers (SHO) can be added from the roster.");
      }
      if (!stationIds.has(account.unit.id)) {
        throw new SitServiceError("A selected officer is outside your jurisdiction.", 403);
      }
      if (wantsHead) headAssigned = true;
      resolved.push({
        userId,
        name: account.fullName,
        rank: account.rank,
        pno: account.pno,
        role: normalizedRole,
        policeStation: account.unit.name,
        policeStationId: account.unit.id,
        district: account.unit.district,
        isCustom: false,
        isHead: wantsHead,
      });
      continue;
    }

    const name = cleanText(input.name, 150);
    if (!name) throw new SitServiceError("Each custom member needs a name.");
    const rank = cleanText(input.rank, 100);
    const pno = cleanText(input.pno, 100);
    const customKey = [name.toLowerCase(), rank || "", pno || ""].join("|");
    if (seenCustom.has(customKey)) continue;
    seenCustom.add(customKey);
    // Custom (non-roster) members have no user account so they cannot submit reports as Head.
    resolved.push({
      userId: null,
      name,
      rank,
      pno,
      role: null,
      policeStation: null,
      policeStationId: null,
      district: null,
      isCustom: true,
      isHead: false,
    });
  }

  if (!resolved.length) throw new SitServiceError("Add at least one SIT member.");
  return resolved;
}

async function recordSitAudit(
  user: UserSession,
  action: string,
  sitId: string,
  details: Record<string, unknown>,
): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: user.id === "cms_developer_admin" ? null : user.id,
        userPno: user.pno || null,
        userRole: user.role || null,
        action,
        entityName: "Sit",
        entityId: sitId,
        details: JSON.stringify(details),
      },
    });
  } catch (error) {
    console.error("[sit] audit write failed:", error);
  }
}

export async function listSits(
  user: UserSession,
  options: { search?: string; status?: string; page?: number; limit?: number } = {},
): Promise<SitListResponse> {
  await ensureSitTables();
  const sits = (await prisma.sit.findMany({
    include: { firs: true, members: true },
    orderBy: { createdAt: "desc" },
  })) as SitWithRelations[];
  const firIndex = await loadFirIndex();
  const search = String(options.search || "").trim().toLowerCase();
  const status = String(options.status || "").trim().toUpperCase();

  const matchingSearch = sits.filter((sit) => {
    if (!sitVisibleToUser(user, sit, firIndex)) return false;
    if (!search) return true;
    const haystack = [
      sit.sitNumber,
      sit.title || "",
      sit.purpose || "",
      sit.createdByName,
      sit.district || "",
      ...sit.firs.map((row) => `${row.firNumber || ""} ${firIndex.get(row.firId)?.policeStation || ""} ${firIndex.get(row.firId)?.complainantName || ""}`),
      ...sit.members.map((member) => `${member.name} ${member.rank || ""} ${member.pno || ""} ${member.policeStation || ""}`),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(search);
  });

  const activeCount = matchingSearch.filter((sit) => sit.status === "ACTIVE").length;
  const closedCount = matchingSearch.filter((sit) => sit.status === "CLOSED").length;

  const filtered = matchingSearch.filter((sit) => !status || status === "ALL" || sit.status === status);

  const limit = Math.min(100, Math.max(1, Number(options.limit) || 10));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(Math.max(1, Number(options.page) || 1), totalPages);
  const pageRows = filtered.slice((page - 1) * limit, page * limit);

  const sitIds = pageRows.map((sit) => sit.id);
  const [headIds, { timelineCounts, reportCounts }] = await Promise.all([
    loadHeadMemberIds(sitIds),
    loadCountsBySit(sitIds),
  ]);

  return {
    sits: pageRows.map((sit) =>
      mapSit(sit, firIndex, user, headIds, {
        timelineCount: timelineCounts.get(sit.id) || 0,
        reportCount: reportCounts.get(sit.id) || 0,
      }),
    ),
    total,
    activeCount,
    closedCount,
    page,
    limit,
    totalPages,
  };
}

export async function getSit(user: UserSession, id: string): Promise<SitSummary> {
  await ensureSitTables();
  const sit = (await prisma.sit.findUnique({
    where: { id },
    include: { firs: true, members: true },
  })) as SitWithRelations | null;
  if (!sit) throw new SitServiceError("SIT not found.", 404);
  const firIndex = await loadFirIndex();
  if (!sitVisibleToUser(user, sit, firIndex)) {
    throw new SitServiceError("You do not have access to this SIT.", 403);
  }
  const [headIds, timeline, reports] = await Promise.all([
    loadHeadMemberIds([sit.id]),
    loadTimeline(sit.id),
    loadReports(sit.id),
  ]);
  return mapSit(sit, firIndex, user, headIds, { timeline, reports });
}

export async function createSit(user: UserSession, input: SitCreateInput): Promise<SitSummary> {
  if (!canCreateSit(user)) throw new SitServiceError("You are not allowed to create a SIT.", 403);
  await ensureSitTables();

  const firIndex = await loadFirIndex();
  const firRows = await resolveSitFirRows(user, input.firIds, [], firIndex);
  const memberRows = await resolveSitMembers(user, input.members);
  const headRow = memberRows.find((m) => m.isHead) || null;
  const title = cleanText(input.title, 200);
  const purpose = cleanText(input.purpose, 4000);
  const firstFir = firRows.length ? firIndex.get(firRows[0].firId) : null;
  const district =
    user.district && user.district !== "All Districts"
      ? user.district
      : firstFir?.district || null;

  const period = istPeriod();
  const periodKey = buildSitPeriodKey(district, user.role, period.month, period.year);
  const created = (await prisma.$transaction(async (tx) => {
    const counter = await tx.sitCounter.upsert({
      where: { periodKey },
      update: { lastNumber: { increment: 1 } },
      create: { periodKey, lastNumber: 1 },
    });
    return tx.sit.create({
      data: {
        sitNumber: formatSitNumber(counter.lastNumber, period.month, period.year, district, user.role),
        title,
        purpose,
        status: "ACTIVE",
        district,
        createdById: user.id,
        createdByName: user.name,
        createdByRole: user.roleDisplay || user.role || null,
        createdByStation: user.stationName || null,
        firs: { create: firRows },
        members: {
          create: memberRows.map(({ isHead: _isHead, ...rest }) => rest),
        },
      },
      include: { firs: true, members: true },
    });
  })) as SitWithRelations;

  await setMemberHeadFlags(created.id, headRow?.userId || null);

  // Timeline entry on creation
  const firLabels = firRows.map((r) => r.firNumber || r.firId).join(", ");
  const memberLines = memberRows.map((m) => formatMemberTimelineLine(m)).join("\n");
  await insertTimelineEntry({
    sitId: created.id,
    eventType: "CREATED",
    title: `SIT ${created.sitNumber} constituted`,
    details: [
      title ? `Title: ${title}` : null,
      `FIRs: ${firLabels}`,
      `Members:\n${memberLines}`,
      headRow ? `SIT Head: ${formatMemberTimelineLine(headRow).replace(/^•\s*/, "")}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
    actorId: user.id,
    actorName: user.name,
    actorRole: user.roleDisplay || user.role || null,
  });

  // Notify every newly added roster member (with special message for SIT Head)
  for (const member of memberRows) {
    if (!member.userId) continue;
    if (member.isHead) {
      await pushSitNotification({
        sitId: created.id,
        sitNumber: created.sitNumber,
        recipientUserId: member.userId,
        type: "HEAD_ASSIGNED",
        title: `Assigned as SIT Head: ${created.sitNumber}`,
        message: `${user.name} added you as Head of ${title || created.sitNumber} (${firRows.length} FIR${firRows.length === 1 ? "" : "s"}). You can submit reports to the senior officer.`,
      });
    } else {
      await pushSitNotification({
        sitId: created.id,
        sitNumber: created.sitNumber,
        recipientUserId: member.userId,
        type: "MEMBER_ADDED",
        title: `Added to SIT: ${created.sitNumber}`,
        message: `${user.name} added you as a member of ${title || created.sitNumber} (${firRows.length} FIR${firRows.length === 1 ? "" : "s"}).`,
      });
    }
  }

  await recordSitAudit(user, "SIT_CREATE", created.id, {
    sitNumber: created.sitNumber,
    title,
    addedFirs: firRows.map((r) => r.firNumber || r.firId),
    addedMembers: memberRows.map((m) => m.name),
    sitHead: headRow?.name || null,
  });

  const [headIds, timeline, reports] = await Promise.all([
    loadHeadMemberIds([created.id]),
    loadTimeline(created.id),
    loadReports(created.id),
  ]);
  return mapSit(created, firIndex, user, headIds, { timeline, reports });
}

export async function updateSit(
  user: UserSession,
  id: string,
  input: SitUpdateInput,
): Promise<SitSummary> {
  await ensureSitTables();
  const existing = (await prisma.sit.findUnique({
    where: { id },
    include: { firs: true, members: true },
  })) as SitWithRelations | null;
  if (!existing) throw new SitServiceError("SIT not found.", 404);
  if (!canManageSit(user, existing)) {
    throw new SitServiceError("Only the SIT creator or Developer Admin can manage this SIT.", 403);
  }

  const action = input.action;
  if (action && action !== "close" && action !== "reopen") {
    throw new SitServiceError("Unknown SIT action.");
  }
  if (action === "close" && existing.status === "CLOSED") {
    throw new SitServiceError("This SIT is already closed.");
  }
  if (action === "reopen" && existing.status === "ACTIVE") {
    throw new SitServiceError("This SIT is already active.");
  }
  if (existing.status === "CLOSED" && action !== "reopen") {
    throw new SitServiceError("Reopen this SIT before editing it.", 409);
  }

  const prevHeadIds = await loadHeadMemberIds([existing.id]);
  const prevMembersWithHead = existing.members.map((m) => ({
    ...m,
    isHead: prevHeadIds.has(m.id),
  }));

  const data: Prisma.SitUpdateInput = {};
  if (input.title !== undefined) data.title = cleanText(input.title, 200);
  if (input.purpose !== undefined) data.purpose = cleanText(input.purpose, 4000);

  let nextFirRows: Array<{ firId: string; firNumber: string | null }> = existing.firs;
  let nextMemberRows: ResolvedMemberRow[] = prevMembersWithHead.map((m) => ({
    userId: m.userId,
    name: m.name,
    rank: m.rank,
    pno: m.pno,
    role: m.role,
    policeStation: m.policeStation,
    policeStationId: m.policeStationId,
    district: m.district,
    isCustom: m.isCustom,
    isHead: m.isHead,
  }));

  if (input.firIds !== undefined) {
    const firIndex = await loadFirIndex();
    nextFirRows = await resolveSitFirRows(user, input.firIds, existing.firs, firIndex);
  }
  if (input.members !== undefined) {
    nextMemberRows = await resolveSitMembers(user, input.members, existing.members);
  }

  if (action === "close") {
    data.status = "CLOSED";
    data.closedAt = new Date();
    data.closedById = user.id;
    data.closedByName = user.name;
  }
  if (action === "reopen") {
    data.status = "ACTIVE";
    data.closedAt = null;
    data.closedById = null;
    data.closedByName = null;
  }

  const diff = buildSitChangeDiff(existing.firs, nextFirRows, prevMembersWithHead, nextMemberRows);

  // History-preserving sync for FIRs and Members (only delete removed / insert added)
  await prisma.$transaction(async (tx) => {
    if (input.firIds !== undefined) {
      const nextFirIdSet = new Set(nextFirRows.map((r) => r.firId));
      const existingFirIdSet = new Set(existing.firs.map((r) => r.firId));
      const toRemoveFirIds = existing.firs.filter((r) => !nextFirIdSet.has(r.firId)).map((r) => r.id);
      const toAddFirs = nextFirRows.filter((r) => !existingFirIdSet.has(r.firId));
      if (toRemoveFirIds.length) {
        await tx.sitFir.deleteMany({ where: { id: { in: toRemoveFirIds } } });
      }
      if (toAddFirs.length) {
        await tx.sitFir.createMany({
          data: toAddFirs.map((r) => ({ sitId: existing.id, firId: r.firId, firNumber: r.firNumber })),
        });
      }
    }

    if (input.members !== undefined) {
      const memberKey = (m: { userId: string | null; name: string; pno: string | null }) =>
        m.userId ? `u:${m.userId}` : `c:${m.name.trim().toLowerCase()}|${(m.pno || "").trim().toLowerCase()}`;
      const nextKeys = new Set(nextMemberRows.map(memberKey));
      const existingKeys = new Set(existing.members.map(memberKey));
      const toRemoveMemberIds = existing.members.filter((m) => !nextKeys.has(memberKey(m))).map((m) => m.id);
      const toAddMembers = nextMemberRows.filter((m) => !existingKeys.has(memberKey(m)));
      if (toRemoveMemberIds.length) {
        await tx.sitMember.deleteMany({ where: { id: { in: toRemoveMemberIds } } });
      }
      if (toAddMembers.length) {
        await tx.sitMember.createMany({
          data: toAddMembers.map(({ isHead: _isHead, ...rest }) => ({ ...rest, sitId: existing.id })),
        });
      }
    }

    await tx.sit.update({ where: { id }, data });
  });

  if (input.members !== undefined) {
    await setMemberHeadFlags(id, diff.nextHeadUserId);
  }

  // Record timeline entries & notifications
  const actorRole = user.roleDisplay || user.role || null;
  if (action === "close") {
    await insertTimelineEntry({
      sitId: id,
      eventType: "CLOSED",
      title: `SIT ${existing.sitNumber} closed`,
      actorId: user.id,
      actorName: user.name,
      actorRole,
    });
    for (const member of existing.members) {
      if (!member.userId) continue;
      await pushSitNotification({
        sitId: id,
        sitNumber: existing.sitNumber,
        recipientUserId: member.userId,
        type: "SIT_CLOSED",
        title: `SIT Closed: ${existing.sitNumber}`,
        message: `${user.name} closed ${existing.title || existing.sitNumber}.`,
      });
    }
  } else if (action === "reopen") {
    await insertTimelineEntry({
      sitId: id,
      eventType: "REOPENED",
      title: `SIT ${existing.sitNumber} reopened`,
      actorId: user.id,
      actorName: user.name,
      actorRole,
    });
  } else {
    if (diff.addedFirs.length) {
      await insertTimelineEntry({
        sitId: id,
        eventType: "FIR_ADDED",
        title: `Added ${diff.addedFirs.length} FIR${diff.addedFirs.length === 1 ? "" : "s"}`,
        details: diff.addedFirs.join(", "),
        actorId: user.id,
        actorName: user.name,
        actorRole,
      });
    }
    if (diff.removedFirs.length) {
      await insertTimelineEntry({
        sitId: id,
        eventType: "FIR_REMOVED",
        title: `Removed ${diff.removedFirs.length} FIR${diff.removedFirs.length === 1 ? "" : "s"}`,
        details: diff.removedFirs.join(", "),
        actorId: user.id,
        actorName: user.name,
        actorRole,
      });
    }
    if (diff.addedMembers.length) {
      await insertTimelineEntry({
        sitId: id,
        eventType: "MEMBER_ADDED",
        title: `Added ${diff.addedMembers.length} member${diff.addedMembers.length === 1 ? "" : "s"}`,
        details: diff.addedMembers.map((m) => formatMemberTimelineLine(m)).join("\n"),
        actorId: user.id,
        actorName: user.name,
        actorRole,
      });
      for (const member of diff.addedMembers) {
        if (!member.userId) continue;
        await pushSitNotification({
          sitId: id,
          sitNumber: existing.sitNumber,
          recipientUserId: member.userId,
          type: member.isHead ? "HEAD_ASSIGNED" : "MEMBER_ADDED",
          title: member.isHead
            ? `Assigned as SIT Head: ${existing.sitNumber}`
            : `Added to SIT: ${existing.sitNumber}`,
          message: member.isHead
            ? `${user.name} added you as Head of ${existing.title || existing.sitNumber}.`
            : `${user.name} added you as a member of ${existing.title || existing.sitNumber}.`,
        });
      }
    }
    if (diff.removedMembers.length) {
      await insertTimelineEntry({
        sitId: id,
        eventType: "MEMBER_REMOVED",
        title: `Removed ${diff.removedMembers.length} member${diff.removedMembers.length === 1 ? "" : "s"}`,
        details: diff.removedMembers.map((m) => formatMemberTimelineLine(m)).join("\n"),
        actorId: user.id,
        actorName: user.name,
        actorRole,
      });
    }
    if (diff.headChanged) {
      const nextHeadLabel = diff.nextHeadName
        ? formatMemberTimelineLine({
            name: diff.nextHeadName,
            rank: diff.nextHeadRank,
            policeStation: diff.nextHeadStation,
          }).replace(/^•\s*/, "")
        : null;
      const prevHeadLabel = diff.previousHeadName
        ? formatMemberTimelineLine({
            name: diff.previousHeadName,
            rank: diff.previousHeadRank,
            policeStation: diff.previousHeadStation,
          }).replace(/^•\s*/, "")
        : null;
      await insertTimelineEntry({
        sitId: id,
        eventType: "HEAD_ASSIGNED",
        title: nextHeadLabel ? `SIT Head set to ${nextHeadLabel}` : "SIT Head removed",
        details: prevHeadLabel ? `Previous Head: ${prevHeadLabel}` : null,
        actorId: user.id,
        actorName: user.name,
        actorRole,
      });
      // Notify existing member who was newly promoted to Head (if not already notified via addedMembers)
      const wasJustAdded = diff.addedMembers.some((m) => m.userId && m.userId === diff.nextHeadUserId);
      if (diff.nextHeadUserId && !wasJustAdded) {
        await pushSitNotification({
          sitId: id,
          sitNumber: existing.sitNumber,
          recipientUserId: diff.nextHeadUserId,
          type: "HEAD_ASSIGNED",
          title: `Designated as SIT Head: ${existing.sitNumber}`,
          message: `${user.name} designated you as Head of ${existing.title || existing.sitNumber}. You can submit reports to the senior officer.`,
        });
      }
    }
    if (
      !diff.addedFirs.length &&
      !diff.removedFirs.length &&
      !diff.addedMembers.length &&
      !diff.removedMembers.length &&
      !diff.headChanged
    ) {
      await insertTimelineEntry({
        sitId: id,
        eventType: "UPDATED",
        title: "SIT details updated",
        actorId: user.id,
        actorName: user.name,
        actorRole,
      });
    }
  }

  await recordSitAudit(
    user,
    action === "close" ? "SIT_CLOSE" : action === "reopen" ? "SIT_REOPEN" : "SIT_UPDATE",
    id,
    {
      sitNumber: existing.sitNumber,
      addedFirs: diff.addedFirs,
      removedFirs: diff.removedFirs,
      addedMembers: diff.addedMembers.map((m) => m.name),
      removedMembers: diff.removedMembers.map((m) => m.name),
      headChanged: diff.headChanged,
      previousHead: diff.previousHeadName,
      nextHead: diff.nextHeadName,
    },
  );

  return getSit(user, id);
}

export async function addSitTimelineNote(
  user: UserSession,
  sitId: string,
  input: { title: string; details?: string | null },
): Promise<SitTimelineEntryInfo> {
  await ensureSitTables();
  const sit = (await prisma.sit.findUnique({
    where: { id: sitId },
    include: { members: true },
  })) as { id: string; sitNumber: string; status: string; createdById: string; members: SitWithRelations["members"] } | null;
  if (!sit) throw new SitServiceError("SIT not found.", 404);
  if (!canAddSitNote(user, sit)) {
    throw new SitServiceError(
      sit.status === "CLOSED"
        ? "Cannot add timeline updates to a closed SIT."
        : "Only SIT members, the SIT Head, or the creator can add timeline notes.",
      sit.status === "CLOSED" ? 409 : 403,
    );
  }
  const title = cleanText(input.title, 200);
  if (!title) throw new SitServiceError("Enter a brief title for the update.");
  const details = cleanText(input.details, 4000);
  const entry = await insertTimelineEntry({
    sitId: sit.id,
    eventType: "NOTE",
    title,
    details,
    actorId: user.id,
    actorName: user.name,
    actorRole: user.roleDisplay || user.role || null,
  });
  await recordSitAudit(user, "SIT_TIMELINE_NOTE", sit.id, { sitNumber: sit.sitNumber, title });
  return entry;
}

export async function submitSitReport(
  user: UserSession,
  sitId: string,
  input: {
    subject: string;
    summary: string;
    findings?: string | null;
    recommendations?: string | null;
    targetFirIds?: string[];
  },
): Promise<SitReportInfo> {
  await ensureSitTables();
  const sit = (await prisma.sit.findUnique({
    where: { id: sitId },
    include: { members: true },
  })) as SitWithRelations | null;
  if (!sit) throw new SitServiceError("SIT not found.", 404);
  if (sit.status === "CLOSED") {
    throw new SitServiceError("Cannot submit a report for a closed SIT.", 409);
  }
  const headIds = await loadHeadMemberIds([sit.id]);
  const membersWithHead = sit.members.map((m) => ({ userId: m.userId, isHead: headIds.has(m.id) }));
  if (!isSitHeadUser(user, membersWithHead)) {
    throw new SitServiceError("Only the designated SIT Head can submit reports to the senior officer.", 403);
  }

  const subject = cleanText(input.subject, 200);
  const summary = cleanText(input.summary, 4000);
  if (!subject) throw new SitServiceError("Report subject is required.");
  if (!summary) throw new SitServiceError("Report summary is required.");
  const findings = cleanText(input.findings, 4000);
  const recommendations = cleanText(input.recommendations, 4000);

  const countRows = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*)::bigint AS count FROM "SitReport" WHERE "sitId" = ${sit.id}
  `;
  const seq = Number(countRows[0]?.count || 0) + 1;
  const reportNumber = `RPT-${String(seq).padStart(3, "0")}`;
  const id = makeId("sit_rpt");
  const now = new Date();

  await prisma.$executeRaw`
    INSERT INTO "SitReport" (
      "id", "sitId", "reportNumber", "subject", "summary", "findings", "recommendations",
      "status", "submittedById", "submittedByName", "submittedByRank", "submittedByRole",
      "submittedToId", "submittedToName", "createdAt"
    ) VALUES (
      ${id}, ${sit.id}, ${reportNumber}, ${subject}, ${summary}, ${findings}, ${recommendations},
      'SUBMITTED', ${user.id}, ${user.name}, ${user.rank || null}, ${user.roleDisplay || user.role || null},
      ${sit.createdById}, ${sit.createdByName}, (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    )
  `;

  await insertTimelineEntry({
    sitId: sit.id,
    eventType: "REPORT_SUBMITTED",
    title: `Report ${reportNumber} submitted to ${sit.createdByName}`,
    details: `${subject}\n${summary}`,
    actorId: user.id,
    actorName: user.name,
    actorRole: user.roleDisplay || user.role || null,
  });

  await pushSitNotification({
    sitId: sit.id,
    sitNumber: sit.sitNumber,
    recipientUserId: sit.createdById,
    type: "REPORT_SUBMITTED",
    title: `SIT Report ${reportNumber}: ${sit.sitNumber}`,
    message: `SIT Head ${user.name} submitted "${subject}" for your review.`,
  });

  await recordSitAudit(user, "SIT_REPORT_SUBMIT", sit.id, {
    sitNumber: sit.sitNumber,
    reportNumber,
    subject,
    submittedTo: sit.createdByName,
    linkedFirCount: Array.isArray(input.targetFirIds) ? input.targetFirIds.length : 0,
  });

  // Optionally link this SIT Progress Report to selected clubbed FIRs
  if (Array.isArray(input.targetFirIds) && input.targetFirIds.length > 0) {
    await saveSitEntryLinks(user, {
      sitId: sit.id,
      sourceFirId: null,
      entryType: "SIT_REPORT",
      entryId: id,
      entryTitle: `${reportNumber}: ${subject}`,
      entrySnippet: summary.slice(0, 220),
      targetFirIds: input.targetFirIds,
    }).catch((err) => console.error("[sit] report link write failed:", err));
  }

  return {
    id,
    reportNumber,
    subject,
    summary,
    findings,
    recommendations,
    status: "SUBMITTED",
    submittedById: user.id,
    submittedByName: user.name,
    submittedByRank: user.rank || null,
    submittedByRole: user.roleDisplay || user.role || null,
    submittedToId: sit.createdById,
    submittedToName: sit.createdByName,
    createdAt: now.toISOString(),
  };
}

export async function deleteSit(user: UserSession, id: string): Promise<{ ok: true }> {
  await ensureSitTables();
  const sit = await prisma.sit.findUnique({
    where: { id },
    include: { firs: true, members: true },
  });
  if (!sit) throw new SitServiceError("SIT not found.", 404);
  if (!canManageSit(user, sit)) {
    throw new SitServiceError("Only the SIT creator or Developer Admin can delete this SIT.", 403);
  }
  await prisma.sit.delete({ where: { id } });
  await recordSitAudit(user, "SIT_DELETE", sit.id, {
    sitNumber: sit.sitNumber,
    firs: sit.firs.map((f) => f.firNumber || f.firId),
    members: sit.members.map((m) => m.name),
  });
  return { ok: true };
}

export async function getSitMemberOptions(
  user: UserSession,
  stationId?: string | null,
): Promise<SitOptionsResponse> {
  if (!canCreateSit(user)) throw new SitServiceError("You are not allowed to add SIT members.", 403);
  await ensureSitTables();

  const stations = await getSitStationScope(user);
  let officers: SitOfficerOption[] = [];
  const requestedStation = String(stationId || "").trim();
  if (requestedStation) {
    const station = stations.find((item) => item.id === requestedStation);
    if (!station) throw new SitServiceError("That police station is outside your jurisdiction.", 403);
    const rows = await prisma.user.findMany({
      where: { status: "ACTIVE", unitId: station.id },
      select: {
        id: true,
        fullName: true,
        rank: true,
        role: true,
        pno: true,
        beltNumber: true,
        unit: { select: { id: true, name: true, district: true } },
      },
    });
    officers = rows
      .filter((row) => {
        const normalizedRole = normalizeOfficerRole(row.role);
        return normalizedRole === "ENQUIRY_OFFICER" || normalizedRole === "SHO";
      })
      .map((row) => {
        const normalizedRole = normalizeOfficerRole(row.role);
        return {
          id: row.id,
          name: row.fullName,
          rank: row.rank,
          pno: row.pno,
          beltNumber: row.beltNumber || row.pno,
          role: normalizedRole,
          roleDisplay:
            normalizedRole === "SHO"
              ? "Station House Officer (SHO)"
              : "Investigating Officer (IO)",
          stationId: row.unit.id,
          stationName: row.unit.name,
          district: row.unit.district,
        };
      });
    officers = sortOfficersByRankAndName(officers);
  }
  return { stations, officers };
}

export async function getSitFirOptions(
  user: UserSession,
  options: {
    search?: string;
    stationId?: string;
    year?: string;
    status?: string;
    important?: boolean;
    dateFrom?: string;
    dateTo?: string;
    page?: number;
    limit?: number;
  },
): Promise<SitFirOptionResponse> {
  if (!canCreateSit(user)) throw new SitServiceError("You are not allowed to select FIRs.", 403);
  await ensureSitTables();

  let station: SitStationOption | null = null;
  const stationId = String(options.stationId || "").trim();
  if (stationId) {
    const stations = await getSitStationScope(user);
    station = stations.find((item) => item.id === stationId) || null;
    if (!station) throw new SitServiceError("That police station is outside your jurisdiction.", 403);
  }

  const allVisible = (await readFirRecordsCached()).filter((fir) => isFirVisibleToUser(user, fir));
  const availableYears = Array.from(
    new Set(
      allVisible
        .map((fir) => Number(fir.firYear) || (fir.firDate ? new Date(fir.firDate).getFullYear() : 0))
        .filter((y) => y > 1990 && y < 2100),
    ),
  ).sort((a, b) => b - a);

  const normalizeIsoDay = (value?: string | null): string => {
    const s = String(value || "").trim();
    if (!s) return "";
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return "";
  };

  const yearFilter = Number(options.year || 0);
  const statusFilter = String(options.status || "").trim().toUpperCase();
  const importantOnly = Boolean(options.important);
  const dateFrom = normalizeIsoDay(options.dateFrom);
  const dateTo = normalizeIsoDay(options.dateTo);
  const search = String(options.search || "").trim().toLowerCase();

  const filtered = allVisible.filter((fir) => {
    if (station && !stationMatches(station.name, station.district, fir.policeStation, fir.district)) return false;
    if (yearFilter > 0) {
      const y = Number(fir.firYear) || (fir.firDate ? new Date(fir.firDate).getFullYear() : 0);
      if (y !== yearFilter) return false;
    }
    if (statusFilter && statusFilter !== "ALL") {
      if (firStatusFilterKey(fir) !== statusFilter) return false;
    }
    if (importantOnly && !firImportant(fir)) return false;
    if (dateFrom || dateTo) {
      const firDay = normalizeIsoDay(fir.firDate);
      if (!firDay) return false;
      if (dateFrom && firDay < dateFrom) return false;
      if (dateTo && firDay > dateTo) return false;
    }
    return true;
  });

  const sorted = filtered.sort((a, b) => {
    const yearDiff = (Number(b.firYear) || 0) - (Number(a.firYear) || 0);
    if (yearDiff) return yearDiff;
    return String(b.firNumber || "").localeCompare(String(a.firNumber || ""), undefined, { numeric: true });
  });

  const matching = search
    ? sorted.filter((fir) => {
        const haystack = [
          fir.firNumber,
          fir.complainantName,
          fir.actsAndSections,
          fir.policeStation,
          fir.district,
          fir.assignedIoName,
          fir.complainantMobile,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(search);
      })
    : sorted;

  const limit = Math.min(100, Math.max(1, Number(options.limit) || 30));
  const total = matching.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(Math.max(1, Number(options.page) || 1), totalPages);
  const pageRows = matching.slice((page - 1) * limit, page * limit);

  const memberships = pageRows.length
    ? await prisma.sitFir.findMany({
        where: { firId: { in: pageRows.map((fir) => fir.id) }, sit: { status: "ACTIVE" } },
        select: {
          firId: true,
          sit: { select: { id: true, sitNumber: true, title: true } },
        },
      })
    : [];
  const activeByFir = new Map<string, SitFirOption["activeSits"]>();
  for (const membership of memberships) {
    const list = activeByFir.get(membership.firId) || [];
    list.push({
      id: membership.sit.id,
      sitNumber: membership.sit.sitNumber,
      title: membership.sit.title,
    });
    activeByFir.set(membership.firId, list);
  }

  return {
    records: pageRows.map((fir) => ({
      ...summarizeFir(fir),
      activeSits: activeByFir.get(fir.id) || [],
    })),
    total,
    page,
    limit,
    totalPages,
    availableYears,
  };
}

interface RawEntryLinkRow {
  id: string;
  sitId: string;
  sourceFirId: string | null;
  targetFirId: string;
  entryType: string;
  entryId: string;
  entryTitle: string | null;
  entrySnippet: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
}

export async function getSitLinkedContextForFir(
  user: UserSession,
  firId: string,
): Promise<SitLinkedContextResponse> {
  const cleanFirId = String(firId || "").trim();
  if (!cleanFirId) {
    return { activeSits: [], candidateFirs: [], incomingLinks: [] };
  }
  await ensureSitTables();

  const sitLinks = await prisma.sitFir.findMany({
    where: { firId: cleanFirId, sit: { status: "ACTIVE" } },
    select: {
      sit: {
        select: {
          id: true,
          sitNumber: true,
          title: true,
          createdById: true,
          firs: { select: { firId: true, firNumber: true } },
          members: { select: { id: true, userId: true } },
        },
      },
    },
  });

  const sitIds = sitLinks.map((row) => row.sit.id);
  const headMemberIds = sitIds.length ? await loadHeadMemberIds(sitIds) : new Set<string>();
  const firIndex = await loadFirIndex();

  const activeSits: SitLinkedContextResponse["activeSits"] = [];
  const candidateMap = new Map<string, SitLinkedFirCandidate>();
  const roleUpper = String(user.role || "").trim().toUpperCase();
  const isSuper = roleUpper === "SUPER_ADMIN";

  for (const row of sitLinks) {
    const s = row.sit;
    const isMember = s.members.some((m) => m.userId && m.userId === user.id);
    const isHead = s.members.some((m) => m.userId && m.userId === user.id && headMemberIds.has(m.id));
    const isCreator = s.createdById === user.id;
    // Only show cross-FIR linking candidates to SIT Head/Members/Creator/SuperAdmin
    if (!isSuper && !isCreator && !isMember) continue;

    activeSits.push({
      id: s.id,
      sitNumber: s.sitNumber,
      title: s.title,
      isHead,
      isMember,
    });

    for (const f of s.firs) {
      if (f.firId === cleanFirId) continue;
      if (candidateMap.has(f.firId)) continue;
      const firRec = firIndex.get(f.firId);
      candidateMap.set(f.firId, {
        id: f.firId,
        firNumber: firRec?.firNumber || f.firNumber || f.firId,
        policeStation: firRec?.policeStation,
        sitId: s.id,
        sitNumber: s.sitNumber,
      });
    }
  }

  let incomingRows: RawEntryLinkRow[] = [];
  try {
    incomingRows = await prisma.$queryRaw<RawEntryLinkRow[]>`
      SELECT "id", "sitId", "sourceFirId", "targetFirId", "entryType", "entryId",
             "entryTitle", "entrySnippet", "createdById", "createdByName", "createdAt"
      FROM "SitFirEntryLink"
      WHERE "targetFirId" = ${cleanFirId}
      ORDER BY "createdAt" DESC
    `;
  } catch {
    incomingRows = [];
  }

  const allSitIdsForLinks = Array.from(new Set(incomingRows.map((r) => r.sitId)));
  const sitNumberById = new Map<string, string>();
  if (allSitIdsForLinks.length) {
    const sitRows = await prisma.sit.findMany({
      where: { id: { in: allSitIdsForLinks } },
      select: { id: true, sitNumber: true },
    });
    for (const s of sitRows) sitNumberById.set(s.id, s.sitNumber);
  }

  const incomingLinks: SitFirEntryLinkInfo[] = incomingRows.map((r) => ({
    id: r.id,
    sitId: r.sitId,
    sitNumber: sitNumberById.get(r.sitId) || "",
    sourceFirId: r.sourceFirId,
    sourceFirNumber: r.sourceFirId ? firIndex.get(r.sourceFirId)?.firNumber || r.sourceFirId : null,
    targetFirId: r.targetFirId,
    entryType: r.entryType as SitEntryLinkType,
    entryId: r.entryId,
    entryTitle: r.entryTitle,
    entrySnippet: r.entrySnippet,
    createdById: r.createdById,
    createdByName: r.createdByName,
    createdAt: new Date(r.createdAt).toISOString(),
  }));

  return {
    activeSits,
    candidateFirs: Array.from(candidateMap.values()),
    incomingLinks,
  };
}

export async function saveSitEntryLinks(
  user: UserSession,
  input: {
    sitId?: string | null;
    sourceFirId?: string | null;
    entryType: SitEntryLinkType;
    entryId: string;
    entryTitle?: string | null;
    entrySnippet?: string | null;
    targetFirIds: string[];
  },
): Promise<{ ok: true; linkedCount: number }> {
  await ensureSitTables();
  const uniqueTargets = Array.from(
    new Set(
      (input.targetFirIds || [])
        .map((id) => String(id || "").trim())
        .filter((id) => id && id !== input.sourceFirId),
    ),
  );
  if (!uniqueTargets.length) return { ok: true, linkedCount: 0 };

  const sourceFirId = input.sourceFirId ? String(input.sourceFirId).trim() : null;
  const entryId = String(input.entryId || "").trim();
  if (!entryId) throw new SitServiceError("Entry ID is required to link FIRs.");

  // Find an active SIT the user belongs to (or created) that contains source/target FIRs
  const possibleSits = await prisma.sit.findMany({
    where: {
      status: "ACTIVE",
      ...(input.sitId ? { id: input.sitId } : {}),
    },
    include: { firs: true, members: true },
  });

  const isSuper = String(user.role || "").trim().toUpperCase() === "SUPER_ADMIN";
  const authorizedSits = possibleSits.filter(
    (s) =>
      isSuper ||
      s.createdById === user.id ||
      s.members.some((m) => m.userId && m.userId === user.id),
  );
  if (!authorizedSits.length) {
    throw new SitServiceError("Only active SIT Head, members, or creator can link FIR entries.", 403);
  }

  const firIndex = await loadFirIndex();
  const nowIso = new Date().toISOString();
  let linkedCount = 0;
  const linkedFirNumbers: string[] = [];
  let chosenSit: (typeof authorizedSits)[number] | null = null;

  for (const targetFirId of uniqueTargets) {
    const matchingSit = authorizedSits.find(
      (s) =>
        (!sourceFirId || s.firs.some((f) => f.firId === sourceFirId)) &&
        s.firs.some((f) => f.firId === targetFirId),
    );
    if (!matchingSit) continue;
    chosenSit = chosenSit || matchingSit;

    const id = makeId("sit_lnk");
    await prisma.$executeRaw`
      INSERT INTO "SitFirEntryLink" (
        "id", "sitId", "sourceFirId", "targetFirId", "entryType", "entryId",
        "entryTitle", "entrySnippet", "createdById", "createdByName", "createdAt"
      ) VALUES (
        ${id}, ${matchingSit.id}, ${sourceFirId}, ${targetFirId}, ${input.entryType}, ${entryId},
        ${cleanText(input.entryTitle, 200)}, ${cleanText(input.entrySnippet, 400)},
        ${user.id}, ${user.name}, (${nowIso}::timestamptz AT TIME ZONE 'UTC')
      )
      ON CONFLICT ("entryType", "entryId", "targetFirId") DO UPDATE
      SET "entryTitle" = EXCLUDED."entryTitle",
          "entrySnippet" = EXCLUDED."entrySnippet"
    `;
    linkedCount += 1;
    linkedFirNumbers.push(firIndex.get(targetFirId)?.firNumber || targetFirId);
  }

  if (linkedCount > 0 && chosenSit) {
    const label =
      input.entryType === "CASE_DIARY"
        ? "Case Diary"
        : input.entryType === "FINAL_REPORT"
          ? "Final Report"
          : "SIT Report";
    await insertTimelineEntry({
      sitId: chosenSit.id,
      eventType: "UPDATED",
      title: `${label} linked to ${linkedCount} FIR${linkedCount === 1 ? "" : "s"}`,
      details: [
        input.entryTitle ? `Entry: ${input.entryTitle}` : null,
        sourceFirId ? `From: ${firIndex.get(sourceFirId)?.firNumber || sourceFirId}` : null,
        `Linked to: ${linkedFirNumbers.join(", ")}`,
      ]
        .filter(Boolean)
        .join("\n"),
      actorId: user.id,
      actorName: user.name,
      actorRole: user.roleDisplay || user.role || null,
    });
    await recordSitAudit(user, "SIT_ENTRY_LINK", chosenSit.id, {
      sitNumber: chosenSit.sitNumber,
      entryType: input.entryType,
      entryId,
      sourceFirId,
      linkedFirs: linkedFirNumbers,
    });
  }

  return { ok: true, linkedCount };
}
