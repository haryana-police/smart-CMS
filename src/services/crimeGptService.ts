import 'server-only';
import { prisma } from '@/lib/prisma';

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

1. "FirRecord" (Primary FIR register — 4,000+ rows):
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
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

const PER_MODEL_TIMEOUT_MS = 20_000;
const STICKY_MODEL_TTL_MS = 5 * 60 * 1000;
let stickyHealthyModel: { name: string; expiresAt: number } | null = null;

export function getCrimeGptModelCandidates(): string[] {
  const configured = process.env.CMS_CRIMEGPT_MODEL?.trim() || process.env.CMS_GEMINI_MODEL?.trim();
  return [
    configured,
    'gemini-3.5-flash-lite',
    'gemini-3.5-flash',
    'gemini-3.8-flash',
    'gemini-flash-latest',
  ].filter((m, idx, arr): m is string => Boolean(m) && arr.indexOf(m) === idx);
}

function getOrderedModelCandidates(): string[] {
  const base = getCrimeGptModelCandidates();
  if (stickyHealthyModel && Date.now() < stickyHealthyModel.expiresAt) {
    return [stickyHealthyModel.name, ...base.filter((m) => m !== stickyHealthyModel?.name)];
  }
  return base;
}

function isTransientFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'TimeoutError' || err.name === 'AbortError' || err.name === 'TypeError') {
    return true;
  }
  return /timeout|aborted|network|fetch failed|econnreset|etimedout/i.test(err.message);
}

async function callGemini(params: {
  system: string;
  userPrompt: string;
  json?: boolean;
  maxTokens?: number;
}): Promise<{ text: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in .env.local.');
  }

  const candidates = getOrderedModelCandidates();
  const payload = {
    systemInstruction: { parts: [{ text: params.system }] },
    contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: params.maxTokens ?? 8192,
      ...(params.json
        ? {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                cannotAnswer: { type: 'BOOLEAN' },
                reason: { type: 'STRING', nullable: true },
                sql: { type: 'STRING', nullable: true },
              },
              required: ['cannotAnswer'],
            },
          }
        : {}),
    },
  };

  let lastStatus = 0;
  let lastErrorText = '';

  for (const model of candidates) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          cache: 'no-store',
          signal: AbortSignal.timeout(PER_MODEL_TIMEOUT_MS),
          body: JSON.stringify(payload),
        }
      );

      lastStatus = response.status;
      if (response.ok) {
        const body = await response.json();
        const candidate = body.candidates?.[0];
        const text = candidate?.content?.parts
          ?.map((part: { text?: string; thought?: boolean }) => (part.thought ? '' : part.text ?? ''))
          .join('')
          .trim();

        if (!text) {
          throw new Error('Gemini returned an empty response.');
        }
        stickyHealthyModel = { name: model, expiresAt: Date.now() + STICKY_MODEL_TTL_MS };
        return {
          text: params.json ? text.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim() : text,
          model,
        };
      }

      if (stickyHealthyModel?.name === model) stickyHealthyModel = null;
      lastErrorText = await response.text().catch(() => '');
      if ([404, 429, 500, 502, 503, 504].includes(response.status)) {
        continue;
      }
      break;
    } catch (err) {
      if (stickyHealthyModel?.name === model) stickyHealthyModel = null;
      if (isTransientFetchError(err)) {
        lastStatus = lastStatus || 504;
        lastErrorText = err instanceof Error ? err.message : 'Request timed out';
        continue;
      }
      throw err;
    }
  }

  if (lastStatus === 503 || lastStatus === 504) {
    throw new Error(
      `Gemini AI service is currently slow or overloaded (HTTP ${lastStatus}). Please try again in a few seconds.`
    );
  }
  throw new Error(
    `Gemini request failed (HTTP ${lastStatus || 500})${lastErrorText ? `: ${lastErrorText.slice(0, 200)}` : ''}`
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
  history: CrimeGptTurn[] = []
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

  const planRes = await callGemini({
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
      throw new Error('Failed to parse SQL plan from Gemini.');
    }
  };

  let plan: { cannotAnswer?: boolean; reason?: string | null; sql?: string | null };
  try {
    plan = parsePlan(planRes.text);
  } catch {
    const retryRes = await callGemini({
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
    // Give Gemini one chance to fix a Postgres syntax/column error.
    const errMsg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    const repairRes = await callGemini({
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

  const finalRes = await callGemini({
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
