import { createHash, createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FIRDocumentItem, FIRItem, UserSession } from '@/types';
import type { UniversalEvidenceRecord } from '@/types/evidence';
import type { TelecomIntelligenceStore } from '@/types/telecom';

export type InvestigationTokenPurpose = 'cms-sso' | 'cms-sync';

export interface InvestigationSsoUserPayload {
  cmsUserId: string;
  pno: string;
  name: string;
  cmsRole: string;
  district: string;
  stationName: string;
  unitId?: string;
  jurisdictionUnits?: string[];
}

export interface SyncedInvestigationFile {
  docId: string;
  name: string;
  type: string;
  tags: string[];
  date: string;
  mimeType: string;
  buffer: Buffer;
  sha256: string;
}

export interface InvestigationTelecomPayload {
  files: Array<{
    id: string;
    originalFilename: string;
    category: string;
    operator: string;
    uploadedAt?: string;
    fileSizeBytes?: number;
  }>;
  callRecords: TelecomIntelligenceStore['callRecords'];
  ipdrRecords: TelecomIntelligenceStore['ipdrRecords'];
  towerDumpRecords: TelecomIntelligenceStore['towerDumpRecords'];
  towers: TelecomIntelligenceStore['towers'];
  savedFindings: TelecomIntelligenceStore['savedFindings'];
  contactAliases: TelecomIntelligenceStore['contactAliases'];
}

export interface InvestigationSyncPayload {
  caseData: {
    id: string;
    title: string;
    firNumber: string;
    firDate: string;
    crime: string;
    underSection: string;
    district: string;
    policeStation: string;
    status: string;
    description: string;
    complainant: string;
    ioName: string;
    assignedIoUser?: InvestigationSsoUserPayload;
    persons: Array<{
      id: string;
      name: string;
      role: string;
      contact: string;
      address: string;
      notes?: string;
    }>;
    documents: Array<{
      id: string;
      name: string;
      type: string;
      tags: string[];
      date: string;
      size: number;
      sha256: string;
    }>;
    telecom?: InvestigationTelecomPayload;
  };
  files: SyncedInvestigationFile[];
}

export class AiInvestigationConfigError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.name = 'AiInvestigationConfigError';
    this.status = status;
  }
}

export function getInvestigationSsoSecret(): string {
  const secret = process.env.AI_INVESTIGATION_SSO_SECRET || process.env.CMS_INVESTIGATION_SSO_SECRET || '';
  if (!secret || secret.length < 32) {
    throw new AiInvestigationConfigError(
      'AI_INVESTIGATION_SSO_SECRET is not configured on the server (minimum 32 characters required).',
      503
    );
  }
  return secret;
}

export function validateInvestigationUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new AiInvestigationConfigError('AI Investigation URL is empty.', 503);
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AiInvestigationConfigError(`Invalid AI Investigation URL: ${trimmed}`, 503);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AiInvestigationConfigError('AI Investigation URL must use http or https.', 503);
  }
  const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

const TEST_VM_HOSTS = new Set(['112.196.123.220', '10.10.10.3']);
const TEST_VM_INVESTIQ_URL = 'http://112.196.123.220:18093';

/** Extract hostnames from request headers, URL, and CMS_ALLOWED_ORIGINS. */
function collectRequestHostnames(req?: Request): string[] {
  const candidates: string[] = [];
  if (req) {
    for (const header of ['origin', 'x-forwarded-host', 'host']) {
      const value = req.headers.get(header);
      if (!value) continue;
      for (const part of value.split(',')) {
        const trimmed = part.trim();
        if (trimmed) candidates.push(trimmed);
      }
    }
    candidates.push(req.url);
  }
  const allowed = (process.env.CMS_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  candidates.push(...allowed);

  const hosts: string[] = [];
  for (const item of candidates) {
    try {
      const parsed = new URL(item.includes('://') ? item : `http://${item}`);
      if (parsed.hostname) hosts.push(parsed.hostname.toLowerCase());
    } catch {
      // Ignore malformed candidate headers
    }
  }
  return hosts;
}

/** Resolve default InvestiQ URLs when env vars are unset (TestVM live InvestiQ server). */
function resolveDefaultInvestigationUrls(_req?: Request): { publicUrl: string; serverUrl: string } {
  void _req;
  return { publicUrl: TEST_VM_INVESTIQ_URL, serverUrl: TEST_VM_INVESTIQ_URL };
}

export function getInvestigationUrls(req?: Request): { publicUrl: string; serverUrl: string } {
  const defaults = resolveDefaultInvestigationUrls(req);
  const rawPublic =
    process.env.AI_INVESTIGATION_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_AI_INVESTIGATION_URL ||
    defaults.publicUrl;
  const rawServer =
    process.env.AI_INVESTIGATION_URL ||
    process.env.AI_INVESTIGATION_PUBLIC_URL ||
    process.env.NEXT_PUBLIC_AI_INVESTIGATION_URL ||
    defaults.serverUrl;

  return {
    publicUrl: validateInvestigationUrl(rawPublic),
    serverUrl: validateInvestigationUrl(rawServer),
  };
}

export function isContainerRuntime(): boolean {
  if (process.env.CMS_IN_DOCKER === 'true') return true;
  try {
    return fs.existsSync('/.dockerenv');
  } catch {
    return false;
  }
}

export function getInvestigationServerCandidates(
  req?: Request,
  opts?: { inContainer?: boolean; hasLocalInvestiqDir?: boolean }
): string[] {
  const { serverUrl: primary } = getInvestigationUrls(req);
  const hostnames = collectRequestHostnames(req);
  const isTestVmReq = hostnames.some((host) => TEST_VM_HOSTS.has(host));
  const inContainer = opts?.inContainer ?? isContainerRuntime();
  const hasLocalDir = opts?.hasLocalInvestiqDir ?? false;
  const explicitEnv = (process.env.AI_INVESTIGATION_URL || '').trim();
  const isDefaultLoopback = /^https?:\/\/(127\.0\.0\.1|localhost):5175$/i.test(primary);
  const isTestVmDefault = /^https?:\/\/112\.196\.123\.220:18093$/i.test(primary);
  const isCustomExplicit = Boolean(explicitEnv) && !isDefaultLoopback && !isTestVmDefault;

  const candidates: string[] = [];
  const push = (u?: string) => {
    if (!u) return;
    const clean = u.replace(/\/+$/, '');
    if (clean && !candidates.includes(clean)) candidates.push(clean);
  };

  if (inContainer && isDefaultLoopback && !hasLocalDir) {
    push('http://18k-investiq:5175');
    push('http://investiq:5175');
    push('http://host.docker.internal:8093');
    push('http://host.docker.internal:5175');
  }

  push(primary);

  if (!isCustomExplicit && (inContainer || isTestVmReq || !hasLocalDir)) {
    push('http://18k-investiq:5175');
    push('http://investiq:5175');
    push('http://host.docker.internal:8093');
    push('http://host.docker.internal:5175');
    if (isTestVmReq || inContainer) {
      push(TEST_VM_INVESTIQ_URL);
      push('http://10.10.10.3:8093');
    }
  }

  return candidates;
}

export function toInvestigationUserPayload(user: UserSession): InvestigationSsoUserPayload {
  return {
    cmsUserId: user.id,
    pno: user.pno,
    name: user.name,
    cmsRole: user.role,
    district: user.district,
    stationName: user.stationName,
    ...(user.unitId ? { unitId: user.unitId } : {}),
    ...(user.jurisdictionUnits?.length ? { jurisdictionUnits: user.jurisdictionUnits } : {}),
  };
}

export function signInvestigationToken(
  user: UserSession,
  purpose: InvestigationTokenPurpose,
  opts?: { targetCaseId?: string; ttlMs?: number }
): string {
  const secret = getInvestigationSsoSecret();
  const now = Date.now();
  const ttlMs = opts?.ttlMs ?? (purpose === 'cms-sso' ? 120_000 : 60_000);
  const payload = {
    v: 1,
    purpose,
    jti: randomBytes(16).toString('hex'),
    iat: now,
    exp: now + ttlMs,
    ...(opts?.targetCaseId ? { targetCaseId: opts.targetCaseId } : {}),
    user: toInvestigationUserPayload(user),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function safePublicRelativePath(rawUrl?: string, rootDir = process.cwd()): string | null {
  const raw = String(rawUrl || '').trim();
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return null;
  if (raw.includes('..') || raw.includes('\\') || raw.includes('\0')) return null;
  const withoutQuery = raw.split('?')[0].split('#')[0];
  const publicRoot = path.resolve(rootDir, 'public');
  const resolved = path.resolve(publicRoot, withoutQuery.replace(/^\/+/, ''));
  if (!resolved.startsWith(publicRoot + path.sep)) return null;
  return resolved;
}

function decodeDataUrl(dataUrl?: string): { mimeType: string; buffer: Buffer } | null {
  const raw = String(dataUrl || '').trim();
  if (!raw.startsWith('data:')) return null;
  const commaIdx = raw.indexOf(',');
  if (commaIdx < 0) return null;
  const meta = raw.slice(5, commaIdx);
  const data = raw.slice(commaIdx + 1);
  const isBase64 = /;base64$/i.test(meta);
  const mimeType = meta.replace(/;base64$/i, '').trim() || 'application/octet-stream';
  try {
    const buffer = isBase64 ? Buffer.from(data, 'base64') : Buffer.from(decodeURIComponent(data), 'utf8');
    return { mimeType, buffer };
  } catch {
    return null;
  }
}

function resolveEvidenceRecordBuffer(ev: UniversalEvidenceRecord, rootDir = process.cwd()): Buffer | null {
  const fileName = ev.rawDocument?.fileName || 'evidence.bin';
  const originalHash = ev.rawDocument?.sha256Hash || '';
  if (originalHash) {
    const cleanName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const diskPath = path.join(rootDir, 'prisma', 'storage', 'evidence', 'original', `${originalHash.substring(0, 16)}_${cleanName}`);
    if (fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
      return fs.readFileSync(diskPath);
    }
  }
  const decoded = decodeDataUrl(ev.rawDocument?.dataUrl);
  return decoded ? decoded.buffer : null;
}

function resolveFirDocBuffer(
  doc: FIRDocumentItem,
  evidenceById: Map<string, UniversalEvidenceRecord>,
  rootDir = process.cwd()
): { buffer: Buffer; mimeType: string } | null {
  const decoded = decodeDataUrl(doc.dataUrl);
  if (decoded) return decoded;

  const relCandidate = doc.fileUrl || (doc.dataUrl && doc.dataUrl.startsWith('/') ? doc.dataUrl : undefined);
  const absPublic = safePublicRelativePath(relCandidate, rootDir);
  if (absPublic && fs.existsSync(absPublic) && fs.statSync(absPublic).isFile()) {
    return {
      buffer: fs.readFileSync(absPublic),
      mimeType: doc.fileType || 'application/pdf',
    };
  }

  const ev = evidenceById.get(doc.id);
  if (ev) {
    const buf = resolveEvidenceRecordBuffer(ev, rootDir);
    if (buf) {
      return { buffer: buf, mimeType: ev.rawDocument?.mimeType || doc.fileType || 'application/octet-stream' };
    }
  }
  return null;
}

function safeDocId(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80);
}

function buildCaseSummaryText(fir: FIRItem): string {
  const lines: string[] = [
    `FIR Number: ${fir.firNumber || fir.id}`,
    `FIR Date: ${fir.firDate || ''} ${fir.firTime || ''}`.trim(),
    `Police Station: ${fir.policeStation || ''}`,
    `District: ${fir.district || ''}`,
    `Status: ${fir.status || ''}`,
    `Acts & Sections: ${fir.actsAndSections || ''}`,
    `Incident Date/Time: ${fir.incidentDateFrom || ''} ${fir.incidentTimeFrom || ''}`.trim(),
    `Incident Place: ${fir.incidentPlace || ''}`,
    `Complainant: ${fir.complainantName || ''} (${fir.complainantMobile || ''})`,
    `Complainant Address: ${fir.complainantAddress || ''}`,
    `Assigned IO: ${fir.assignedIoName || ''} ${fir.assignedIoPno ? `(${fir.assignedIoPno})` : ''}`.trim(),
    '',
    '--- BRIEF FACTS / FIR CONTENTS ---',
    fir.briefFacts || fir.firContentText || fir.incidentDetails || '',
  ];

  if (fir.accusedList && fir.accusedList.length > 0) {
    lines.push('', '--- ACCUSED / SUSPECTS ---');
    fir.accusedList.forEach((acc, idx) => {
      lines.push(
        `${idx + 1}. ${acc.name || 'Unknown'} | Father/Relative: ${acc.relativeName || acc.fatherName || '—'} | Status: ${acc.custodyStatus || 'SUSPECT'} | Phone: ${acc.phone || '—'} | Address: ${acc.address || '—'}`
      );
    });
  }

  if (fir.caseDiaries && fir.caseDiaries.length > 0) {
    lines.push('', '--- CASE DIARIES (ZIMNI) ---');
    fir.caseDiaries.forEach((cd, idx) => {
      const label = cd.zimniNumber ? `Zimni No. ${cd.zimniNumber}` : cd.id;
      lines.push(
        `[${idx + 1}] ${label} (${cd.date || ''}${cd.time ? ` ${cd.time}` : ''}) — ${cd.summary || ''}\n${cd.details || ''}`
      );
    });
  }

  return lines.join('\n').trim() + '\n';
}

function scopeTelecomPayload(
  fir: FIRItem,
  telecomStore?: Partial<TelecomIntelligenceStore> | null
): InvestigationTelecomPayload | undefined {
  if (!telecomStore || typeof telecomStore !== 'object') return undefined;
  const matchKeys = new Set(
    [fir.id, fir.firNumber, fir.sourceComplaintId]
      .filter(Boolean)
      .map((x) => String(x).trim().toUpperCase())
  );
  const matches = (row: unknown, keys: string[]) => {
    if (!row || typeof row !== 'object') return false;
    const rec = row as Record<string, unknown>;
    return keys.some((k) => rec[k] && matchKeys.has(String(rec[k]).trim().toUpperCase()));
  };

  const rawFiles = Array.isArray(telecomStore.files) ? telecomStore.files : [];
  const files = rawFiles.filter((f) => matches(f, ['linkedFirId', 'linkedFirNumber']));
  const fileIds = new Set(files.map((f) => f.id).filter(Boolean));
  const byFirOrFile = (row: unknown) => {
    if (!row || typeof row !== 'object') return false;
    const rec = row as Record<string, unknown>;
    return matches(rec, ['firId', 'firNumber']) || Boolean(rec.fileId && fileIds.has(String(rec.fileId)));
  };

  const callRecords = (Array.isArray(telecomStore.callRecords) ? telecomStore.callRecords : []).filter(byFirOrFile);
  const ipdrRecords = (Array.isArray(telecomStore.ipdrRecords) ? telecomStore.ipdrRecords : []).filter(byFirOrFile);
  const towerDumpRecords = (Array.isArray(telecomStore.towerDumpRecords) ? telecomStore.towerDumpRecords : []).filter(byFirOrFile);
  const savedFindings = (Array.isArray(telecomStore.savedFindings) ? telecomStore.savedFindings : []).filter((f) =>
    matches(f, ['firId', 'firNumber'])
  );

  const cellIds = new Set<string>();
  for (const cr of callRecords) {
    if (cr.firstCellId) cellIds.add(String(cr.firstCellId).trim());
    if (cr.lastCellId) cellIds.add(String(cr.lastCellId).trim());
  }
  for (const ip of ipdrRecords) {
    if (ip.firstCellId) cellIds.add(String(ip.firstCellId).trim());
  }
  for (const td of towerDumpRecords) {
    if (td.cellId) cellIds.add(String(td.cellId).trim());
  }
  const towers = (Array.isArray(telecomStore.towers) ? telecomStore.towers : []).filter(
    (tw) => tw && tw.cellId && cellIds.has(String(tw.cellId).trim())
  );

  const numbers = new Set<string>();
  const normDigits = (v: unknown) => {
    const d = String(v || '').replace(/\D+/g, '');
    return d.length >= 10 ? d.slice(-10) : String(v || '').trim();
  };
  for (const cr of callRecords) {
    if (cr.sourceNumber) numbers.add(normDigits(cr.sourceNumber));
    if (cr.destinationNumber) numbers.add(normDigits(cr.destinationNumber));
  }
  for (const ip of ipdrRecords) {
    if (ip.msisdn) numbers.add(normDigits(ip.msisdn));
  }
  const contactAliases = (Array.isArray(telecomStore.contactAliases) ? telecomStore.contactAliases : []).filter(
    (a) => matches(a, ['firId']) || (a && a.phoneNumber && numbers.has(normDigits(a.phoneNumber)))
  );

  if (
    !files.length &&
    !callRecords.length &&
    !ipdrRecords.length &&
    !towerDumpRecords.length &&
    !savedFindings.length &&
    !contactAliases.length
  ) {
    return undefined;
  }

  return {
    files: files.map((f) => ({
      id: f.id,
      originalFilename: f.originalFilename,
      category: f.category,
      operator: f.operator,
      uploadedAt: f.uploadedAt,
      fileSizeBytes: f.fileSizeBytes,
    })),
    callRecords,
    ipdrRecords,
    towerDumpRecords,
    towers,
    savedFindings,
    contactAliases,
  };
}

export function buildInvestigationSyncPayload(
  fir: FIRItem,
  evidenceRecords: UniversalEvidenceRecord[],
  rootDir = process.cwd(),
  telecomStore?: Partial<TelecomIntelligenceStore> | null
): InvestigationSyncPayload {
  const maxFileBytes = 50 * 1024 * 1024;
  const evidenceById = new Map<string, UniversalEvidenceRecord>();
  for (const ev of evidenceRecords) {
    if (ev.id) evidenceById.set(ev.id, ev);
    if (ev.fileId) evidenceById.set(ev.fileId, ev);
  }

  const files: SyncedInvestigationFile[] = [];
  const seenDocIds = new Set<string>();
  const seenHashes = new Set<string>();

  const pushFile = (
    docId: string,
    name: string,
    type: string,
    tags: string[],
    date: string,
    mimeType: string,
    buffer: Buffer
  ) => {
    if (buffer.length === 0 || buffer.length > maxFileBytes) return;
    const cleanId = safeDocId(docId);
    if (!cleanId || seenDocIds.has(cleanId)) return;
    const sha256 = createHash('sha256').update(buffer).digest('hex');
    seenDocIds.add(cleanId);
    seenHashes.add(sha256);
    files.push({
      docId: cleanId,
      name: name || `${cleanId}.bin`,
      type,
      tags,
      date: (date || fir.firDate || new Date().toISOString()).slice(0, 10),
      mimeType: mimeType || 'application/octet-stream',
      buffer,
      sha256,
    });
  };

  for (const doc of fir.documents || []) {
    const resolved = resolveFirDocBuffer(doc, evidenceById, rootDir);
    if (!resolved) continue;
    const isFirDoc = /iif[-_]?1|fir/i.test(`${doc.category || ''} ${doc.type || ''} ${doc.fileName || ''}`);
    pushFile(
      doc.id,
      doc.fileName || `${doc.title || doc.id}.pdf`,
      doc.type || doc.category || 'FIR Document',
      isFirDoc ? ['fir', 'cms'] : ['cms', 'document'],
      doc.uploadedAt || fir.firDate,
      resolved.mimeType,
      resolved.buffer
    );
  }

  for (const ev of evidenceRecords) {
    const docId = ev.fileId || ev.id;
    if (seenDocIds.has(safeDocId(docId))) continue;
    const buf = resolveEvidenceRecordBuffer(ev, rootDir);
    if (!buf) continue;
    const sha256 = createHash('sha256').update(buf).digest('hex');
    if (seenHashes.has(sha256)) continue;
    pushFile(
      docId,
      ev.rawDocument?.fileName || `${docId}.bin`,
      ev.structuredData?.documentCategory || 'Evidence Document',
      ['evidence', 'cms'],
      ev.rawDocument?.uploadedAt || ev.createdAt,
      ev.rawDocument?.mimeType || 'application/octet-stream',
      buf
    );
  }

  // Always include a structured FIR facts + Case Diary text summary so InvestiQ can
  // analyze typed CMS facts/diaries even before separate PDFs are uploaded.
  const summaryText = buildCaseSummaryText(fir);
  if (summaryText.trim()) {
    const summaryId = safeDocId(`cms-summary-${fir.id}`);
    const firSlug = String(fir.firNumber || fir.id).replace(/[^a-zA-Z0-9._-]+/g, '_');
    pushFile(
      summaryId,
      `${firSlug}_CMS_Summary.txt`,
      'FIR Case Summary',
      files.some((f) => f.tags.includes('fir')) ? ['cms', 'summary'] : ['fir', 'cms', 'summary'],
      fir.firDate,
      'text/plain',
      Buffer.from(summaryText, 'utf8')
    );
  }

  const persons: InvestigationSyncPayload['caseData']['persons'] = [];
  if (fir.complainantName?.trim()) {
    persons.push({
      id: `cms-p-comp-${safeDocId(fir.id)}`,
      name: fir.complainantName.trim(),
      role: 'Complainant',
      contact: fir.complainantMobile || '',
      address: fir.complainantAddress || '',
      notes: 'Complainant from smart-CMS FIR',
    });
  }
  for (const acc of fir.accusedList || []) {
    if (!acc?.name?.trim()) continue;
    persons.push({
      id: `cms-p-acc-${safeDocId(acc.id || acc.name)}`,
      name: acc.name.trim(),
      role: acc.custodyStatus === 'SUSPECT' ? 'Suspect' : 'Accused',
      contact: acc.phone || '',
      address: acc.address || '',
      notes: [acc.relativeName ? `S/o ${acc.relativeName}` : '', acc.custodyStatus || ''].filter(Boolean).join(' • '),
    });
  }

  const assignedIoUser: InvestigationSsoUserPayload | undefined =
    fir.assignedIoId || fir.assignedIoPno || fir.assignedIoName
      ? {
          cmsUserId: fir.assignedIoId || `io_${safeDocId(fir.assignedIoPno || fir.assignedIoName || 'io')}`,
          pno: fir.assignedIoPno || fir.assignedIoId || fir.assignedIoName || 'IO',
          name: fir.assignedIoName || 'Investigating Officer',
          cmsRole: 'ENQUIRY_OFFICER',
          district: fir.district,
          stationName: fir.policeStation,
        }
      : undefined;

  const telecom = scopeTelecomPayload(fir, telecomStore);

  return {
    caseData: {
      id: fir.id,
      title: `${fir.firNumber || fir.id} — ${fir.policeStation || fir.district || 'Haryana Police'}`,
      firNumber: fir.firNumber || fir.id,
      firDate: fir.firDate || '',
      crime: fir.actsAndSections || fir.majorAct || fir.categoryDisplay || '',
      underSection: fir.actsAndSections || '',
      district: fir.district || '',
      policeStation: fir.policeStation || '',
      status: fir.status || 'UNDER_INVESTIGATION',
      description: fir.briefFacts || fir.incidentDetails || '',
      complainant: fir.complainantName || '',
      ioName: fir.assignedIoName || '',
      ...(assignedIoUser ? { assignedIoUser } : {}),
      persons,
      documents: files.map((f) => ({
        id: f.docId,
        name: f.name,
        type: f.type,
        tags: f.tags,
        date: f.date,
        size: f.buffer.length,
        sha256: f.sha256,
      })),
      ...(telecom ? { telecom } : {}),
    },
    files,
  };
}
