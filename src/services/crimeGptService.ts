import 'server-only';
import { prisma } from '@/lib/prisma';
import {
  callUnifiedTextModel,
  resolveFeatureRuntime,
  resolveProviderCredentials,
} from '@/lib/aiConfig';

export interface CrimeGptTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface CrimeGptResult {
  answer: string;
  sql: string | null;
  rowCount: number;
  rows: Record<string, unknown>[];
  truncated: boolean;
  cannotAnswer: boolean;
  model: string;
  followUps?: string[];
}

export const MAX_ROWS = 100;
export const PREVIEW_ROWS = 50;

const FORBIDDEN_SQL_PATTERN =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|GRANT|REVOKE|COPY|EXECUTE|EXEC|CALL|DO|MERGE|VACUUM|ANALYZE|REINDEX|CLUSTER|LOCK|COMMENT|SET\s+ROLE|SET\s+SESSION|PG_SLEEP|PG_READ_FILE|PG_READ_BINARY_FILE|PG_LS_DIR|PG_STAT_FILE|LO_IMPORT|LO_EXPORT|DBLINK)\b/i;

const POSTGRES_SCHEMA_CONTEXT = `
PostgreSQL Database Schema (Haryana Police Smart-CMS):

1. "FirRecord" (Primary FIR register â€” 4,000+ rows):
   - Columns: id (text PK), position (bigint), payload (jsonb), district (text), "policeStation" (text), "registrationNumber" (text), "registrationDate" (text), "registrationYear" (text), status (text)
   - Important JSONB keys inside payload:
     payload->>'firNumber' (e.g. 'FIR/0076/2024'),
     payload->>'policeStation' (e.g. 'PS Chandni Bagh Panipat', 'PS Industrial Sector 29 Panipat', 'PS Cyber Crime Panipat'),
     payload->>'district' (e.g. 'Panipat'),
     payload->>'firDate' (YYYY-MM-DD),
     payload->>'firYear' (e.g. '2024'),
     payload->>'status' (e.g. 'UNDER_INVESTIGATION', 'COMPLETED'),
     payload->>'trackingState' (e.g. 'PART_A_FRESH', 'PENDING_ASSIGNMENT', 'UNDER_INVESTIGATION', 'ACTIVE', 'PART_B_PARTIAL', 'PART_B_UNDER_CHECKING', 'PART_B_REOPEN', 'COMPLETED'),
     payload->>'actsAndSections' (text),
     payload->>'complainantName' (text),
     payload->>'complainantMobile' (text),
     payload->>'assignedIoName' (text),
     payload->>'assignedIoPno' (text),
     payload->>'briefFacts' (text),
     payload->>'incidentPlace' (text),
     payload->>'incidentDateFrom' (text),
     payload->'accusedList' (jsonb array),
     payload->'victimsList' (jsonb array),
     payload->'challanRecords' (jsonb array),
     payload->'documents' (jsonb array)

2. "ComplaintRecord":
   - Columns: id (text PK), position (bigint), payload (jsonb), district, "policeStation", "registrationNumber", "registrationDate", "registrationYear", status

3. "Complaint" (Relational complaints table):
   - Columns: id, "complaintNumber", status, priority, source, "receivedAt", "complainantName", "complainantPhone", "complainantAddress", "incidentSummary", "policeStationName", "assignedUnitId", "assignedIoId", "dueDate", "closedAt", "createdAt"

4. "User" (Officer & personnel accounts):
   - Columns: id, pno, "beltNumber", "fullName", rank, role ('SHO','ENQUIRY_OFFICER','MHC_GD_INCHARGE','MM','ASP','DSP_SUBDIV','SP_DISTRICT','SUPER_ADMIN'), status ('ACTIVE','INACTIVE'), "mobileNumber", email, "unitId", "lastLoginAt"
   - NOTE: NEVER select or expose "passwordHash"!

5. "PoliceUnit" (Police stations & HQs):
   - Columns: id, code, name, type, district, range, "contactPhone", email, address, "parentId"
   - IMPORTANT STATION GROUPING RULE: Some records in "FirRecord" / "ComplaintRecord" / "KalandraRecord" store legacy or HRMS unit slugs (e.g. 'ps-industrial-sector-29-panipat') instead of the display name ('PS Industrial Sector 29 Panipat'). When grouping or counting by police station, ALWAYS LEFT JOIN "PoliceUnit" pu ON LOWER(t."policeStation") = LOWER(pu.id) OR LOWER(t."policeStation") = LOWER(pu.code) OR LOWER(t."policeStation") = LOWER(pu.name) and GROUP BY COALESCE(pu.name, t."policeStation") so duplicate slug/name rows are merged into the canonical HRMS unit name.

6. "GDRecord" (General Diary / Roznamcha records):
   - Columns: id, "gdNumber", "entryDate", "entryTime", "stationName", district, category, subject, details, "loggedByName", "loggedByPno", status, "createdAt"

7. "GeneralDiaryEntry":
   - Columns: id, "gdNumber", "entryType", summary, details, "unitId", "loggedById", "entryTimestamp"

8. "KalandraRecord":
   - Columns: id, district, "policeStation", "registrationDate", "registrationYear", "registrationNumber", status, archived, payload (jsonb)

9. "FirFinalReport":
   - Columns: id, "firId", "reportType", status, "submittedAt", payload (jsonb)

10. "FirCaseDiary":
    - Columns: "firId", id, position, payload (jsonb)

11. "ScrutinyRecord":
    - Columns: id, "firId", "ownerId", revision, "updatedAt", payload (jsonb)

12. "TaDaBill":
    - Columns: id, "officerId", "officerName", "stationName", status, "totalAmount", "createdAt"

13. "BuilderDraft":
    - Columns: id, name, description, "caseId", "complaintNumber", "createdByName", status, version, "createdAt"

14. Location Masters:
    - "LocationState" (id, code, name)
    - "LocationRange" (id, code, name, "stateId")
    - "District" (id, code, name, "rangeId")
    - "LocationPoliceStation" (id, code, name, "districtId", type)

15. "ImportedJsonDocument":
    - Columns: path, payload (jsonb)
`;

export function isCrimeGptConfigured(): boolean {
  // CrimeGPT runs on OpenRouter models only (no other provider fallback).
  return Boolean(process.env.OPENROUTER_API_KEY?.trim());
}

export const CRIMEGPT_SELECTABLE_MODELS = [
  { id: 'z-ai/glm-5.3-flashx-legal', label: 'GLM 5.3 FlashX Legal' },
  { id: 'deepseek/deepseek-v4.1-flash-1214', label: 'deepseek-v4.1-flash-1214' },
] as const;

export const CRIMEGPT_DEFAULT_MODEL = CRIMEGPT_SELECTABLE_MODELS[0].id;
const PER_MODEL_TIMEOUT_MS = 20_000;
const STICKY_MODEL_TTL_MS = 5 * 60 * 1000;
let stickyHealthyModel: { name: string; expiresAt: number } | null = null;

export function getCrimeGptModelCandidates(): string[] {
  const configured = process.env.CMS_CRIMEGPT_MODEL?.trim();
  return [configured, ...CRIMEGPT_SELECTABLE_MODELS.map((entry) => entry.id)]
    .filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);
}

function getOrderedModelCandidates(requested?: string): string[] {
  const base = getCrimeGptModelCandidates();
  const preferred = requested?.trim();
  const ordered = preferred ? [preferred, ...base.filter((m) => m !== preferred)] : base;
  if (stickyHealthyModel && Date.now() < stickyHealthyModel.expiresAt) {
    return [stickyHealthyModel.name, ...ordered.filter((m) => m !== stickyHealthyModel?.name)];
  }
  return ordered;
}

function isTransientFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'TimeoutError' || err.name === 'AbortError' || err.name === 'TypeError') {
    return true;
  }
  return /timeout|aborted|network|fetch failed|econnreset|etimedout/i.test(err.message);
}

/**
 * CrimeGPT talks to OpenRouter only. The requested model is tried first and the
 * other selectable model is the fallback, so a single provider hiccup does not
 * fail the question.
 */
async function callCrimeGptModel(params: {
  system: string;
  userPrompt: string;
  json?: boolean;
  maxTokens?: number;
  model?: string;
}): Promise<{ text: string; model: string }> {
  const runtime = await resolveFeatureRuntime('crimegpt');
  const fallbackCreds = !runtime ? await resolveProviderCredentials('openrouter') : null;
  const apiKey = runtime?.apiKey || fallbackCreds?.apiKey || process.env.OPENROUTER_API_KEY?.trim();
  const protocol = runtime?.protocol || fallbackCreds?.protocol || 'openai_chat';
  const baseUrl = runtime?.baseUrl || fallbackCreds?.baseUrl || 'https://openrouter.ai/api/v1';

  if (runtime && !runtime.enabled) {
    throw new Error('CrimeGPT is currently disabled in System Management → AI Features.');
  }
  if (!apiKey) {
    throw new Error(
      'No API key configured for CrimeGPT. Add one in System Management → AI Features or set OPENROUTER_API_KEY in .env.'
    );
  }

  const configuredCandidates = runtime
    ? [params.model?.trim(), runtime.model, ...runtime.fallbackModels].filter(
        (m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx
      )
    : getOrderedModelCandidates(params.model);

  const candidates =
    stickyHealthyModel && Date.now() < stickyHealthyModel.expiresAt && configuredCandidates.includes(stickyHealthyModel.name)
      ? [stickyHealthyModel.name, ...configuredCandidates.filter((m) => m !== stickyHealthyModel?.name)]
      : configuredCandidates;

  let lastStatus = 0;
  let lastErrorText = '';

  for (const model of candidates) {
    try {
      const result = await callUnifiedTextModel({
        protocol,
        baseUrl,
        apiKey,
        model,
        system: params.system,
        userPrompt: params.userPrompt,
        json: params.json,
        temperature: 0,
        maxTokens: params.maxTokens ?? 8192,
        timeoutMs: PER_MODEL_TIMEOUT_MS,
        extraHeaders:
          protocol === 'openai_chat' && baseUrl.includes('openrouter.ai')
            ? { 'X-Title': 'Smart CMS CrimeGPT' }
            : undefined,
      });

      lastStatus = result.status;
      if (result.status >= 200 && result.status < 300) {
        if (!result.text) {
          throw new Error(`Model ${model} returned an empty response.`);
        }
        stickyHealthyModel = { name: model, expiresAt: Date.now() + STICKY_MODEL_TTL_MS };
        return { text: result.text, model };
      }

      if (stickyHealthyModel?.name === model) stickyHealthyModel = null;
      lastErrorText = result.text || '';
      if ([404, 429, 500, 502, 503, 504].includes(result.status)) continue;
      break;
    } catch (err) {
      if (stickyHealthyModel?.name === model) stickyHealthyModel = null;
      lastErrorText = err instanceof Error ? err.message : 'Request failed';
      if (isTransientFetchError(err)) {
        lastStatus = lastStatus || 504;
        continue;
      }
      throw err;
    }
  }

  if (lastStatus === 429) {
    throw new Error('AI provider is rate-limiting CrimeGPT right now. Try the other model or retry shortly.');
  }
  if (lastStatus === 503 || lastStatus === 504) {
    throw new Error(
      `CrimeGPT model service is slow or overloaded (HTTP ${lastStatus}). Please try again in a few seconds.`
    );
  }
  throw new Error(
    `CrimeGPT AI request failed (HTTP ${lastStatus || 500})${lastErrorText ? `: ${lastErrorText.slice(0, 200)}` : ''}`
  );
}

export function validateReadOnlySql(rawSql: string): string {
  // Strip single-line and block SQL comments safely before inspection.
  const withoutComments = rawSql
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .trim()
    .replace(/;+\s*$/, '')
    .trim();

  if (!withoutComments) {
    throw new Error('Generated SQL query is empty.');
  }
  if (withoutComments.includes(';')) {
    throw new Error('Only a single SQL statement is allowed.');
  }
  if (!/^(SELECT|WITH)\b/i.test(withoutComments)) {
    throw new Error('Only read-only SELECT or WITH queries are permitted.');
  }
  if (FORBIDDEN_SQL_PATTERN.test(withoutComments)) {
    throw new Error('Disallowed SQL keyword detected.');
  }
  if (/\bpasswordHash\b/i.test(withoutComments)) {
    throw new Error('Sensitive credential columns cannot be queried.');
  }
  return withoutComments;
}

function serializeDbValue(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serializeDbValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, serializeDbValue(v)])
    );
  }
  return value;
}

async function executeReadOnlyQuery(sql: string): Promise<{
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
}> {
  const safeSql = validateReadOnlySql(sql);
  const wrappedSql = `SELECT * FROM (${safeSql}) AS _crimegpt_q LIMIT ${MAX_ROWS + 1}`;

  const rawRows = await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL TRANSACTION READ ONLY');
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '8000'");
    return tx.$queryRawUnsafe<Record<string, unknown>[]>(wrappedSql);
  });

  const truncated = rawRows.length > MAX_ROWS;
  const rows = (truncated ? rawRows.slice(0, MAX_ROWS) : rawRows).map(
    (row: Record<string, unknown>) => serializeDbValue(row) as Record<string, unknown>
  );
  return {
    rows,
    rowCount: rows.length,
    truncated,
  };
}

export async function rerunCrimeGptQuery(sql: string): Promise<{
  sql: string;
  rowCount: number;
  rows: Record<string, unknown>[];
  truncated: boolean;
}> {
  const safeSql = validateReadOnlySql(sql);
  const queryResult = await executeReadOnlyQuery(safeSql);
  return {
    sql: safeSql,
    rowCount: queryResult.rowCount,
    rows: queryResult.rows.slice(0, PREVIEW_ROWS),
    truncated: queryResult.truncated,
  };
}

const FOLLOW_UP_RULES: Array<{ test: RegExp; prompt: string }> = [
  { test: /\bFIR\b/i, prompt: 'Station-wise Part B vs Under Investigation count dikhao' },
  { test: /policeStation|station/i, prompt: 'Kis police station mein sabse zyada pending FIRs hain?' },
  { test: /status|PART_B|UNDER_INVESTIGATION/i, prompt: 'Month-wise FIR registration summary dikhao' },
  { test: /\bUser\b|role|SHO|\bIO\b|Investigating/i, prompt: 'Kis IO par sabse zyada active FIRs assigned hain?' },
  { test: /Telecom|Cyber|CDR/i, prompt: 'Station-wise Telecom & Cyber requests status dikhao' },
];

export function suggestCrimeGptFollowUps(
  question: string,
  sql: string | null,
  rows: Record<string, unknown>[]
): string[] {
  const colKeys = rows[0] ? Object.keys(rows[0]).join(' ') : '';
  const haystack = `${question} ${sql ?? ''} ${colKeys}`;
  const seen = new Set<string>();
  const normalizedQ = question.trim().toLowerCase();

  for (const rule of FOLLOW_UP_RULES) {
    if (rule.test.test(haystack) && rule.prompt.toLowerCase() !== normalizedQ) {
      seen.add(rule.prompt);
    }
    if (seen.size >= 3) break;
  }

  for (const fallback of [
    'Last 10 registered FIRs status ke saath dikhao',
    'Database mein role-wise active users count batao',
    'Part B mein kitni FIRs hain aur kis station ki hain?',
  ]) {
    if (seen.size >= 3) break;
    if (fallback.toLowerCase() !== normalizedQ) seen.add(fallback);
  }

  return Array.from(seen).slice(0, 3);
}

async function getLiveTableCounts(): Promise<string> {
  try {
    const rows = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL TRANSACTION READ ONLY');
      return tx.$queryRawUnsafe<Record<string, unknown>[]>(`
        SELECT
          (SELECT count(*)::int FROM "FirRecord") AS fir_records,
          (SELECT count(*)::int FROM "ComplaintRecord") AS complaint_records,
          (SELECT count(*)::int FROM "Complaint") AS complaints,
          (SELECT count(*)::int FROM "User") AS users,
          (SELECT count(*)::int FROM "PoliceUnit") AS police_units,
          (SELECT count(*)::int FROM "GDRecord") AS gd_records,
          (SELECT count(*)::int FROM "KalandraRecord") AS kalandra_records,
          (SELECT count(*)::int FROM "BuilderDraft") AS builder_drafts
      `);
    });
    return JSON.stringify(serializeDbValue(rows[0] ?? {}));
  } catch {
    return '';
  }
}

export async function askCrimeGpt(
  question: string,
  history: CrimeGptTurn[] = [],
  options?: { model?: string }
): Promise<CrimeGptResult> {
  const trimmed = question.trim();
  if (!trimmed) {
    throw new Error('Question cannot be empty.');
  }

  const liveCounts = await getLiveTableCounts();
  const recentHistory = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'CrimeGPT'}: ${m.content.slice(0, 400)}`)
    .join('\n');

  const sqlSystem = `You are a PostgreSQL query generator for Haryana Police Smart-CMS.
Given the user's question and the database schema below, generate ONE read-only PostgreSQL SELECT (or WITH ... SELECT) query to retrieve the exact facts needed to answer the question.

${POSTGRES_SCHEMA_CONTEXT}

Current Live Row Counts: ${liveCounts || 'unavailable'}

Rules:
1. Use double quotes for PascalCase table names and camelCase column names (e.g., "FirRecord", "policeStation", "fullName", "GDRecord").
2. Never select "passwordHash".
3. Use ILIKE for case-insensitive text matching when searching names, stations, sections, or descriptions.
4. For "FirRecord", filter on payload->>'...' or the generated columns (district, "policeStation", "registrationNumber", "registrationDate", "registrationYear", status).
5. Always include an ORDER BY and LIMIT (e.g., LIMIT 25 or LIMIT 50) for list queries; do NOT put a trailing semicolon.
6. If the user's question is unrelated to the database (e.g., general trivia, creative writing, asking to modify data), set "cannotAnswer": true and explain why in "reason".

Respond strictly in JSON with this shape:
{
  "cannotAnswer": boolean,
  "reason": string | null,
  "sql": string | null
}`;

  const sqlPrompt = recentHistory
    ? `Recent Conversation:\n${recentHistory}\n\nCurrent Question: ${trimmed}`
    : `Current Question: ${trimmed}`;

  const planRes = await callCrimeGptModel({
    model: options?.model,
    system: sqlSystem,
    userPrompt: sqlPrompt,
    json: true,
    maxTokens: 4096,
  });

  const parsePlan = (raw: string): { cannotAnswer?: boolean; reason?: string | null; sql?: string | null } => {
    const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const start = cleaned.indexOf('{');
      const end = cleaned.lastIndexOf('}');
      if (start !== -1 && end > start) {
        return JSON.parse(cleaned.slice(start, end + 1));
      }
      throw new Error('Failed to parse the SQL plan from the selected model.');
    }
  };

  let plan: { cannotAnswer?: boolean; reason?: string | null; sql?: string | null };
  try {
    plan = parsePlan(planRes.text);
  } catch {
    const retryRes = await callCrimeGptModel({
      model: options?.model,
      system: sqlSystem,
      userPrompt: `${sqlPrompt}\n\nReturn ONLY a single valid JSON object with keys: cannotAnswer, reason, sql.`,
      json: true,
      maxTokens: 4096,
    });
    plan = parsePlan(retryRes.text);
  }

  if (plan.cannotAnswer || !plan.sql) {
    return {
      answer:
        plan.reason ||
        'I can only answer questions backed by the Haryana Police CMS PostgreSQL database.',
      sql: null,
      rowCount: 0,
      rows: [],
      truncated: false,
      cannotAnswer: true,
      model: planRes.model,
    };
  }

  let executedSql = plan.sql;
  let queryResult: { rows: Record<string, unknown>[]; rowCount: number; truncated: boolean };

  try {
    queryResult = await executeReadOnlyQuery(executedSql);
  } catch (firstErr) {
    // Give the model one chance to fix a Postgres syntax/column error.
    const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    const repairRes = await callCrimeGptModel({
      model: options?.model,
      system: sqlSystem,
      userPrompt: `Question: ${trimmed}\n\nPrevious SQL failed:\n${executedSql}\n\nPostgreSQL Error: ${errMsg}\n\nReturn corrected JSON with a valid read-only PostgreSQL SELECT query.`,
      json: true,
      maxTokens: 4096,
    });
    const repaired = parsePlan(repairRes.text);
    if (repaired.cannotAnswer || !repaired.sql) {
      return {
        answer: repaired.reason || `Unable to query database safely: ${errMsg}`,
        sql: executedSql,
        rowCount: 0,
        rows: [],
        truncated: false,
        cannotAnswer: true,
        model: repairRes.model,
      };
    }
    executedSql = repaired.sql;
    queryResult = await executeReadOnlyQuery(executedSql);
  }

  const answerSystem = `You are CrimeGPT, a strictly database-grounded AI assistant for Haryana Police CMS (Developer Mode).

ZERO-HALLUCINATION RULES (MANDATORY):
1. Answer ONLY using the exact SQL query result provided below.
2. NEVER invent, guess, extrapolate, or assume any FIR number, person name, PNO, mobile number, date, count, section, or status that does not appear verbatim in the SQL result.
3. If the SQL result has 0 rows, state clearly that no matching records were found in the PostgreSQL database.
4. If the result was truncated at ${MAX_ROWS} rows, explicitly mention that only the first ${MAX_ROWS} rows were retrieved.
5. Present numbers, tables, or bullet points cleanly and concisely in the same language style as the user's question (English or Hindi/Hinglish).`;

  const answerPrompt = `User Question: ${trimmed}

Executed Read-Only SQL:
${validateReadOnlySql(executedSql)}

Database Result (${queryResult.rowCount} rows${queryResult.truncated ? ', truncated at ' + MAX_ROWS : ''}):
${JSON.stringify(queryResult.rows)}`;

  const finalRes = await callCrimeGptModel({
    model: options?.model,
    system: answerSystem,
    userPrompt: answerPrompt,
    json: false,
    maxTokens: 4096,
  });

  const validatedSql = validateReadOnlySql(executedSql);
  const previewRows = queryResult.rows.slice(0, PREVIEW_ROWS);
  return {
    answer: finalRes.text,
    sql: validatedSql,
    rowCount: queryResult.rowCount,
    rows: previewRows,
    truncated: queryResult.truncated,
    cannotAnswer: false,
    model: finalRes.model,
    followUps: suggestCrimeGptFollowUps(trimmed, validatedSql, previewRows),
  };
}
