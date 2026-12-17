import 'server-only';
import crypto from 'node:crypto';
import path from 'node:path';
import { readRuntimeJson, writeRuntimeJson } from '@/lib/runtimeJsonStore';

export const DEFAULT_SESSION_TITLE = 'New CrimeGPT Chat';
export const MAX_SESSIONS = 50;
export const MAX_MESSAGES_PER_SESSION = 100;
export const MAX_ROWS_PER_MESSAGE = 50;

export interface CrimeGptStoredMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  updatedAt?: string;
  sql?: string | null;
  rowCount?: number;
  rows?: Record<string, unknown>[];
  truncated?: boolean;
  cannotAnswer?: boolean;
  model?: string;
  followUps?: string[];
}

export interface CrimeGptSession {
  id: string;
  title: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  messages: CrimeGptStoredMessage[];
}

export interface CrimeGptSessionStoreData {
  version: 1;
  lastActiveSessionId: string | null;
  sessions: CrimeGptSession[];
}

export interface CrimeGptTurnPayload {
  answer: string;
  sql: string | null;
  rowCount: number;
  rows: Record<string, unknown>[];
  truncated: boolean;
  cannotAnswer: boolean;
  model: string;
  followUps?: string[];
}

const actorLocks = new Map<string, Promise<void>>();

/**
 * Normalizes an actor identifier into a safe filename token.
 */
export function sanitizeActorKey(actorId: string): string {
  const cleaned = String(actorId || '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 64) || 'default_admin';
}

/**
 * Builds the runtimeJsonStore key inside `prisma/` for the given admin actor.
 */
export function getSessionStorePath(actorId: string): string {
  return path.join(process.cwd(), 'prisma', `crimegpt-sessions-${sanitizeActorKey(actorId)}.json`);
}

/**
 * Derives a compact readable session title from the user's opening prompt.
 */
export function deriveSessionTitle(question: string): string {
  const collapsed = String(question || '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return DEFAULT_SESSION_TITLE;
  if (collapsed.length <= 56) return collapsed;
  return `${collapsed.slice(0, 53).trimEnd()}...`;
}

/**
 * Sorts pinned chats first, then most recently updated chats descending.
 */
export function sortSessions(sessions: CrimeGptSession[]): CrimeGptSession[] {
  return [...sessions].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return Date.parse(b.updatedAt || '0') - Date.parse(a.updatedAt || '0');
  });
}

function trimSessions(sessions: CrimeGptSession[]): CrimeGptSession[] {
  const sorted = sortSessions(sessions);
  if (sorted.length <= MAX_SESSIONS) return sorted;
  return sorted.slice(0, MAX_SESSIONS);
}

function normalizeMessage(raw: unknown): CrimeGptStoredMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const role = item.role === 'user' || item.role === 'assistant' ? item.role : null;
  if (!role || typeof item.id !== 'string' || typeof item.content !== 'string') return null;
  const rows = Array.isArray(item.rows)
    ? item.rows.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object')).slice(0, MAX_ROWS_PER_MESSAGE)
    : undefined;
  const followUps = Array.isArray(item.followUps)
    ? item.followUps.filter((f): f is string => typeof f === 'string' && f.trim().length > 0).slice(0, 6)
    : undefined;

  return {
    id: item.id,
    role,
    content: item.content,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
    ...(typeof item.updatedAt === 'string' ? { updatedAt: item.updatedAt } : {}),
    ...(item.sql !== undefined ? { sql: typeof item.sql === 'string' ? item.sql : null } : {}),
    ...(typeof item.rowCount === 'number' ? { rowCount: item.rowCount } : {}),
    ...(rows ? { rows } : {}),
    ...(typeof item.truncated === 'boolean' ? { truncated: item.truncated } : {}),
    ...(typeof item.cannotAnswer === 'boolean' ? { cannotAnswer: item.cannotAnswer } : {}),
    ...(typeof item.model === 'string' ? { model: item.model } : {}),
    ...(followUps ? { followUps } : {}),
  };
}

function normalizeSession(raw: unknown): CrimeGptSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.id !== 'string' || !item.id.trim()) return null;
  const messages = Array.isArray(item.messages)
    ? item.messages.map(normalizeMessage).filter((m): m is CrimeGptStoredMessage => Boolean(m)).slice(-MAX_MESSAGES_PER_SESSION)
    : [];
  const now = new Date().toISOString();
  return {
    id: item.id,
    title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : DEFAULT_SESSION_TITLE,
    pinned: Boolean(item.pinned),
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : now,
    messages,
  };
}

function normalizeStore(raw: unknown): CrimeGptSessionStoreData {
  if (!raw || typeof raw !== 'object') {
    return { version: 1, lastActiveSessionId: null, sessions: [] };
  }
  const data = raw as Record<string, unknown>;
  const sessions = trimSessions(
    Array.isArray(data.sessions)
      ? data.sessions.map(normalizeSession).filter((s): s is CrimeGptSession => Boolean(s))
      : []
  );
  const rawLast = typeof data.lastActiveSessionId === 'string' ? data.lastActiveSessionId : null;
  const hasLast = rawLast && sessions.some((s) => s.id === rawLast);
  return {
    version: 1,
    lastActiveSessionId: hasLast ? rawLast : sessions[0]?.id ?? null,
    sessions,
  };
}

async function withActorLock<T>(actorId: string, work: () => Promise<T>): Promise<T> {
  const key = sanitizeActorKey(actorId);
  const prev = actorLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  actorLocks.set(key, gate);
  await prev;
  try {
    return await work();
  } finally {
    release();
    if (actorLocks.get(key) === gate) {
      actorLocks.delete(key);
    }
  }
}

async function readStoreUnlocked(actorId: string): Promise<CrimeGptSessionStoreData> {
  try {
    const raw = await readRuntimeJson<unknown>(getSessionStorePath(actorId));
    return normalizeStore(raw);
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'ENOENT') {
      return { version: 1, lastActiveSessionId: null, sessions: [] };
    }
    throw err;
  }
}

async function writeStoreUnlocked(actorId: string, store: CrimeGptSessionStoreData): Promise<CrimeGptSessionStoreData> {
  const normalized = normalizeStore(store);
  await writeRuntimeJson(getSessionStorePath(actorId), normalized);
  return normalized;
}

function makeSessionRecord(title?: string): CrimeGptSession {
  const now = new Date().toISOString();
  const trimmed = String(title || '').trim();
  return {
    id: `cgpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    title: trimmed ? trimmed.slice(0, 120) : DEFAULT_SESSION_TITLE,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

/**
 * Lists all persisted CrimeGPT sessions and active resume ID for an admin actor.
 */
export async function listCrimeGptSessions(
  actorId: string
): Promise<{ sessions: CrimeGptSession[]; lastActiveSessionId: string | null }> {
  const store = await readStoreUnlocked(actorId);
  return { sessions: store.sessions, lastActiveSessionId: store.lastActiveSessionId };
}

/**
 * Creates a new empty CrimeGPT chat session and marks it active.
 */
export async function createCrimeGptSession(actorId: string, title?: string): Promise<CrimeGptSession> {
  return withActorLock(actorId, async () => {
    const store = await readStoreUnlocked(actorId);
    const created = makeSessionRecord(title);
    const saved = await writeStoreUnlocked(actorId, {
      version: 1,
      lastActiveSessionId: created.id,
      sessions: [created, ...store.sessions],
    });
    return saved.sessions.find((s) => s.id === created.id) ?? created;
  });
}

/**
 * Appends a completed user/assistant exchange to a session (creating one if absent).
 */
export async function appendCrimeGptTurn(
  actorId: string,
  input: {
    sessionId?: string | null;
    question: string;
    result: CrimeGptTurnPayload;
  }
): Promise<{
  session: CrimeGptSession;
  userMessage: CrimeGptStoredMessage;
  assistantMessage: CrimeGptStoredMessage;
  lastActiveSessionId: string;
}> {
  return withActorLock(actorId, async () => {
    const store = await readStoreUnlocked(actorId);
    const existing = input.sessionId ? store.sessions.find((s) => s.id === input.sessionId) : undefined;
    const baseSession = existing ?? makeSessionRecord();
    const now = new Date().toISOString();

    const userMessage: CrimeGptStoredMessage = {
      id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      role: 'user',
      content: input.question,
      createdAt: now,
    };
    const assistantMessage: CrimeGptStoredMessage = {
      id: `msg_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      role: 'assistant',
      content: input.result.answer,
      createdAt: now,
      sql: input.result.sql,
      rowCount: input.result.rowCount,
      rows: input.result.rows.slice(0, MAX_ROWS_PER_MESSAGE),
      truncated: input.result.truncated,
      cannotAnswer: input.result.cannotAnswer,
      model: input.result.model,
      ...(input.result.followUps?.length ? { followUps: input.result.followUps.slice(0, 6) } : {}),
    };

    const shouldAutoTitle =
      baseSession.messages.length === 0 && baseSession.title === DEFAULT_SESSION_TITLE;
    const updatedSession: CrimeGptSession = {
      ...baseSession,
      title: shouldAutoTitle ? deriveSessionTitle(input.question) : baseSession.title,
      updatedAt: now,
      messages: [...baseSession.messages, userMessage, assistantMessage].slice(-MAX_MESSAGES_PER_SESSION),
    };

    const nextSessions = [
      updatedSession,
      ...store.sessions.filter((s) => s.id !== updatedSession.id),
    ];
    const saved = await writeStoreUnlocked(actorId, {
      version: 1,
      lastActiveSessionId: updatedSession.id,
      sessions: nextSessions,
    });
    const persisted = saved.sessions.find((s) => s.id === updatedSession.id) ?? updatedSession;
    return {
      session: persisted,
      userMessage,
      assistantMessage,
      lastActiveSessionId: persisted.id,
    };
  });
}

/**
 * Updates a session's title, pin state, or active pointer.
 */
export async function updateCrimeGptSession(
  actorId: string,
  sessionId: string,
  patch: { title?: string; pinned?: boolean; makeActive?: boolean }
): Promise<{ session: CrimeGptSession; lastActiveSessionId: string | null } | null> {
  return withActorLock(actorId, async () => {
    const store = await readStoreUnlocked(actorId);
    const target = store.sessions.find((s) => s.id === sessionId);
    if (!target) return null;

    const trimmedTitle = typeof patch.title === 'string' ? patch.title.trim().slice(0, 120) : undefined;
    const mutatedMeta =
      (trimmedTitle !== undefined && trimmedTitle.length > 0 && trimmedTitle !== target.title) ||
      (typeof patch.pinned === 'boolean' && patch.pinned !== target.pinned);

    const updatedSession: CrimeGptSession = {
      ...target,
      title: trimmedTitle && trimmedTitle.length > 0 ? trimmedTitle : target.title,
      pinned: typeof patch.pinned === 'boolean' ? patch.pinned : target.pinned,
      updatedAt: mutatedMeta ? new Date().toISOString() : target.updatedAt,
    };

    const saved = await writeStoreUnlocked(actorId, {
      version: 1,
      lastActiveSessionId: patch.makeActive ? sessionId : store.lastActiveSessionId,
      sessions: store.sessions.map((s) => (s.id === sessionId ? updatedSession : s)),
    });
    const persisted = saved.sessions.find((s) => s.id === sessionId) ?? updatedSession;
    return { session: persisted, lastActiveSessionId: saved.lastActiveSessionId };
  });
}

/**
 * Updates refreshed SQL query rows on a stored assistant message after re-running SQL.
 */
export async function updateCrimeGptMessageRows(
  actorId: string,
  sessionId: string,
  messageId: string,
  rerun: { sql: string; rows: Record<string, unknown>[]; rowCount: number; truncated: boolean }
): Promise<{ session: CrimeGptSession; message: CrimeGptStoredMessage } | null> {
  return withActorLock(actorId, async () => {
    const store = await readStoreUnlocked(actorId);
    const targetSession = store.sessions.find((s) => s.id === sessionId);
    if (!targetSession) return null;

    const targetMessage = targetSession.messages.find((m) => m.id === messageId && m.role === 'assistant');
    if (!targetMessage) return null;

    const now = new Date().toISOString();
    const updatedMessage: CrimeGptStoredMessage = {
      ...targetMessage,
      sql: rerun.sql,
      rows: rerun.rows.slice(0, MAX_ROWS_PER_MESSAGE),
      rowCount: rerun.rowCount,
      truncated: rerun.truncated,
      updatedAt: now,
    };

    const updatedSession: CrimeGptSession = {
      ...targetSession,
      updatedAt: now,
      messages: targetSession.messages.map((m) => (m.id === messageId ? updatedMessage : m)),
    };

    const saved = await writeStoreUnlocked(actorId, {
      version: 1,
      lastActiveSessionId: sessionId,
      sessions: store.sessions.map((s) => (s.id === sessionId ? updatedSession : s)),
    });
    const persistedSession = saved.sessions.find((s) => s.id === sessionId) ?? updatedSession;
    const persistedMessage = persistedSession.messages.find((m) => m.id === messageId) ?? updatedMessage;
    return { session: persistedSession, message: persistedMessage };
  });
}

/**
 * Deletes a single session by ID and picks the next active session if needed.
 */
export async function deleteCrimeGptSession(
  actorId: string,
  sessionId: string
): Promise<{ deleted: boolean; sessions: CrimeGptSession[]; lastActiveSessionId: string | null }> {
  return withActorLock(actorId, async () => {
    const store = await readStoreUnlocked(actorId);
    const exists = store.sessions.some((s) => s.id === sessionId);
    if (!exists) {
      return {
        deleted: false,
        sessions: store.sessions,
        lastActiveSessionId: store.lastActiveSessionId,
      };
    }

    const remaining = store.sessions.filter((s) => s.id !== sessionId);
    const nextActive =
      store.lastActiveSessionId === sessionId ? remaining[0]?.id ?? null : store.lastActiveSessionId;
    const saved = await writeStoreUnlocked(actorId, {
      version: 1,
      lastActiveSessionId: nextActive,
      sessions: remaining,
    });
    return {
      deleted: true,
      sessions: saved.sessions,
      lastActiveSessionId: saved.lastActiveSessionId,
    };
  });
}

/**
 * Removes all persisted CrimeGPT sessions for an admin actor.
 */
export async function clearCrimeGptSessions(
  actorId: string
): Promise<{ sessions: CrimeGptSession[]; lastActiveSessionId: null }> {
  return withActorLock(actorId, async () => {
    await writeStoreUnlocked(actorId, {
      version: 1,
      lastActiveSessionId: null,
      sessions: [],
    });
    return { sessions: [], lastActiveSessionId: null };
  });
}
