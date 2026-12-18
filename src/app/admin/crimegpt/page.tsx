"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Bot,
  Send,
  ShieldAlert,
  Database,
  Sparkles,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  PanelLeft,
  Copy,
  Check,
  Pin,
  Plus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { canUseCrimeGpt } from "@/lib/crimeGptAccess";
import { cn } from "@/lib/utils";
import { CrimeGptSessionSidebar } from "@/components/crimegpt/CrimeGptSessionSidebar";
import { CrimeGptEvidencePanel } from "@/components/crimegpt/CrimeGptEvidencePanel";
import type { CrimeGptUiMessage, CrimeGptUiSession } from "@/components/crimegpt/types";

const LAST_SESSION_STORAGE_KEY = "cms:crimegpt:last-session";

const SAMPLE_QUESTIONS = [
  "Station-wise total FIR count batao",
  "Part B mein kitni FIRs hain aur kis police station ki hain?",
  "All SHOs ki list dikhao with unke police station",
  "PS Chandni Bagh Panipat ki latest 5 FIRs dikhao",
  "Database mein total users kitne hain role-wise?",
];

function syncSessionLocation(sessionId: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (sessionId) {
      window.localStorage.setItem(LAST_SESSION_STORAGE_KEY, sessionId);
    } else {
      window.localStorage.removeItem(LAST_SESSION_STORAGE_KEY);
    }
    const url = new URL(window.location.href);
    if (sessionId) {
      url.searchParams.set("sessionId", sessionId);
    } else {
      url.searchParams.delete("sessionId");
    }
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
  } catch {
    // Ignore storage/history quota errors in constrained browsers.
  }
}

function resolveInitialSessionId(
  sessions: CrimeGptUiSession[],
  urlSessionId: string | null,
  serverLastId: string | null
): string | null {
  if (sessions.length === 0) return null;
  const ids = new Set(sessions.map((s) => s.id));
  if (urlSessionId && ids.has(urlSessionId)) return urlSessionId;
  if (typeof window !== "undefined") {
    const storedId = window.localStorage.getItem(LAST_SESSION_STORAGE_KEY);
    if (storedId && ids.has(storedId)) return storedId;
  }
  if (serverLastId && ids.has(serverLastId)) return serverLastId;
  return sessions[0].id;
}

function mergeSessionInList(
  prev: CrimeGptUiSession[],
  updated: CrimeGptUiSession
): CrimeGptUiSession[] {
  const next = [updated, ...prev.filter((s) => s.id !== updated.id)];
  return next.sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    return Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0");
  });
}

function CrimeGptWorkspace() {
  const searchParams = useSearchParams();
  const urlSessionId = searchParams.get("sessionId");
  const { sessionUser, currentUser, isViewAs, switching: authLoading } = useAuth();
  const isDeveloper =
    (canUseCrimeGpt(sessionUser) || canUseCrimeGpt(currentUser)) && !isViewAs;

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [sessions, setSessions] = useState<CrimeGptUiSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [pendingUserMsg, setPendingUserMsg] = useState<CrimeGptUiMessage | null>(null);
  const [transientError, setTransientError] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [busyMutation, setBusyMutation] = useState(false);
  const [rerunningMsgId, setRerunningMsgId] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<
    | { mode: "single"; session: CrimeGptUiSession }
    | { mode: "all" }
    | null
  >(null);

  const urlSessionIdRef = useRef(urlSessionId);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    urlSessionIdRef.current = urlSessionId;
  }, [urlSessionId]);

  useEffect(() => {
    if (!isDeveloper) return;
    let active = true;
    fetch("/api/admin/crimegpt", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setConfigured(Boolean(data.configured));
        const loadedSessions: CrimeGptUiSession[] = Array.isArray(data.sessions)
          ? data.sessions
          : [];
        setSessions(loadedSessions);
        const resolvedId = resolveInitialSessionId(
          loadedSessions,
          urlSessionIdRef.current,
          typeof data.lastActiveSessionId === "string" ? data.lastActiveSessionId : null
        );
        setActiveSessionId(resolvedId);
        hasHydratedRef.current = true;
      })
      .catch(() => {
        if (active) setConfigured(false);
      })
      .finally(() => {
        if (active) setLoadingSessions(false);
      });
    return () => {
      active = false;
    };
  }, [isDeveloper]);

  useEffect(() => {
    if (!hasHydratedRef.current) return;
    syncSessionLocation(activeSessionId);
  }, [activeSessionId]);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const visibleMessages = useMemo(() => {
    const base = activeSession?.messages ?? [];
    return pendingUserMsg ? [...base, pendingUserMsg] : base;
  }, [activeSession, pendingUserMsg]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [visibleMessages.length, sending, activeSessionId]);

  const selectSession = useCallback((sessionId: string) => {
    setActiveSessionId(sessionId);
    setTransientError(null);
    fetch("/api/admin/crimegpt", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, makeActive: true }),
    }).catch(() => {});
  }, []);

  const createNewChat = useCallback(async () => {
    const existingEmpty = sessions.find((s) => s.messages.length === 0);
    if (existingEmpty) {
      selectSession(existingEmpty.id);
      return;
    }
    setBusyMutation(true);
    try {
      const res = await fetch("/api/admin/crimegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create" }),
      });
      const data = await res.json();
      if (res.ok && data.session) {
        setSessions((prev) => mergeSessionInList(prev, data.session));
        setActiveSessionId(data.session.id);
        setTransientError(null);
      }
    } finally {
      setBusyMutation(false);
    }
  }, [sessions, selectSession]);

  const renameSession = async (sessionId: string, title: string) => {
    const res = await fetch("/api/admin/crimegpt", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, title }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.session) {
      setSessions((prev) => mergeSessionInList(prev, data.session));
    }
  };

  const togglePinSession = async (sessionId: string, pinned: boolean) => {
    const res = await fetch("/api/admin/crimegpt", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, pinned }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.session) {
      setSessions((prev) => mergeSessionInList(prev, data.session));
    }
  };

  const executeConfirmDelete = async () => {
    if (!confirmState) return;
    setBusyMutation(true);
    try {
      const url =
        confirmState.mode === "all"
          ? "/api/admin/crimegpt?all=1"
          : `/api/admin/crimegpt?sessionId=${encodeURIComponent(confirmState.session.id)}`;
      const res = await fetch(url, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        setActiveSessionId(data.lastActiveSessionId ?? null);
        setTransientError(null);
      }
    } finally {
      setBusyMutation(false);
      setConfirmState(null);
    }
  };

  const handleRerunSql = async (messageId: string) => {
    if (!activeSessionId || rerunningMsgId) return;
    setRerunningMsgId(messageId);
    setTransientError(null);
    try {
      const res = await fetch("/api/admin/crimegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rerun",
          sessionId: activeSessionId,
          messageId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTransientError(data.error || "Failed to re-run SQL query.");
        return;
      }
      if (data.session) {
        setSessions((prev) => mergeSessionInList(prev, data.session));
        setExpandedEvidence((prev) => ({ ...prev, [messageId]: true }));
      }
    } catch (err) {
      setTransientError(err instanceof Error ? err.message : "Network error while re-running SQL.");
    } finally {
      setRerunningMsgId(null);
    }
  };

  const handleCopyAnswer = async (msgId: string, text: string) => {
    await navigator.clipboard?.writeText(text);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 1600);
  };

  const sendQuestion = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? input).trim();
    if (!q || sending || !isDeveloper) return;

    setPendingUserMsg({ id: "pending-user-turn", role: "user", content: q });
    setTransientError(null);
    if (!rawQuestion) setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/admin/crimegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, sessionId: activeSessionId }),
      });
      const data = await res.json();

      if (!res.ok) {
        setTransientError(data.error || "Failed to query CrimeGPT.");
        if (!rawQuestion) setInput((cur) => cur || q);
        return;
      }

      if (data.session) {
        setSessions((prev) => mergeSessionInList(prev, data.session));
        setActiveSessionId(data.session.id);
      }
    } catch (err) {
      setTransientError(err instanceof Error ? err.message : "Network error while contacting CrimeGPT.");
      if (!rawQuestion) setInput((cur) => cur || q);
    } finally {
      setPendingUserMsg(null);
      setSending(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center text-slate-500 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        Verifying CrimeGPT access...
      </div>
    );
  }

  if (!isDeveloper) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-6 bg-white border border-rose-200 rounded-xl shadow-sm text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Restricted Access</h1>
        <p className="text-sm text-slate-600">
          CrimeGPT is available to the SP, ASP and Developer Administrator login only.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-0.5 sm:px-4 py-1 sm:py-3 min-h-[calc(100dvh-10.5rem)] md:h-[calc(100dvh-8rem)] flex gap-3 min-w-0">
      <CrimeGptSessionSidebar
        sessions={sessions}
        activeSessionId={activeSessionId}
        busy={sending || busyMutation}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onNewChat={() => void createNewChat()}
        onSelectSession={selectSession}
        onRenameSession={renameSession}
        onTogglePin={(id, pinned) => void togglePinSession(id, pinned)}
        onRequestDelete={(session) => setConfirmState({ mode: "single", session })}
        onRequestClearAll={() => setConfirmState({ mode: "all" })}
      />

      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* Header */}
        <div className="bg-white border border-slate-200 rounded-xl px-3 sm:px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shadow-xs shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="hidden sm:inline-flex md:hidden items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <PanelLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Chats ({sessions.length})</span>
            </button>

            <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                  {activeSession ? activeSession.title : "CrimeGPT"}
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                  <Database className="w-3 h-3 shrink-0" />
                  <span>Read-Only SQL</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {activeSession
                  ? `Session resumed • ${Math.ceil(activeSession.messages.length / 2)} exchanges`
                  : "Persistent PostgreSQL AI analyst (SP, ASP & Admin)"}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-1.5 flex-wrap pt-1.5 border-t border-slate-100 sm:pt-0 sm:border-t-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="sm:hidden inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
            >
              <PanelLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Chats ({sessions.length})</span>
            </button>

            <div className="flex items-center justify-end gap-1.5 flex-wrap ml-auto">
              {activeSession && (
                <>
                  <button
                    type="button"
                    onClick={() => void togglePinSession(activeSession.id, !activeSession.pinned)}
                    className={cn(
                      "inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer",
                      activeSession.pinned
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    )}
                  >
                    <Pin className="w-3.5 h-3.5" />
                    <span>{activeSession.pinned ? "Pinned" : "Pin"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={sending || busyMutation}
                    onClick={() => setConfirmState({ mode: "single", session: activeSession })}
                    className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </>
              )}
              <button
                type="button"
                disabled={sending || busyMutation}
                onClick={() => void createNewChat()}
                className="md:hidden inline-flex items-center gap-1 min-h-[44px] sm:min-h-[40px] px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>
          </div>
        </div>

        {/* Gemini Key Missing Warning */}
        {configured === false && (
          <div className="mt-2.5 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-900 shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">GEMINI_API_KEY not found.</span> Add{" "}
              <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
                GEMINI_API_KEY=your_key_here
              </code>{" "}
              to <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">.env.local</code> and
              restart the server to ask new AI questions. Saved chats and{" "}
              <span className="font-semibold">Re-run SQL</span> still work offline.
            </div>
          </div>
        )}

        {/* Chat Area */}
        <div className="flex-1 overflow-y-auto mt-2.5 bg-white border border-slate-200 rounded-xl p-3 sm:p-4 flex flex-col gap-4">
          {loadingSessions ? (
            <div className="my-auto flex items-center justify-center text-slate-500 text-sm gap-2 py-8">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              Restoring your CrimeGPT sessions...
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="my-auto w-full flex flex-col items-center justify-center text-center max-w-2xl mx-auto py-3 sm:py-6 space-y-4">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center border border-indigo-100 shrink-0">
                <Sparkles className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900">
                  Ask CrimeGPT Anything in PostgreSQL
                </h2>
                <p className="text-xs text-slate-500">
                  Chats auto-save and resume where you left off. Click any row&apos;s FIR ID to open
                  the case file directly.
                </p>
              </div>
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                {SAMPLE_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={configured === false || sending}
                    onClick={() => void sendQuestion(q)}
                    className="min-h-[44px] px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-indigo-50/60 hover:border-indigo-200 text-xs font-medium text-slate-700 transition-colors text-left cursor-pointer disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isUser = msg.role === "user";
              const evidenceOpen = Boolean(expandedEvidence[msg.id]);

              return (
                <div
                  key={msg.id}
                  className={cn("flex flex-col", isUser ? "items-end" : "items-start")}
                >
                  <div
                    className={cn(
                      "max-w-[90%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed",
                      isUser
                        ? "bg-indigo-700 text-white"
                        : msg.error
                        ? "bg-rose-50 border border-rose-200 text-rose-900"
                        : "bg-slate-50 border border-slate-200 text-slate-800"
                    )}
                  >
                    {msg.content}
                    {!isUser && !msg.error && !msg.cannotAnswer && msg.model && (
                      <div className="mt-2 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Grounded SQL ({msg.model})
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyAnswer(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {copiedMsgId === msg.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {!isUser && msg.sql && (
                    <CrimeGptEvidencePanel
                      message={msg}
                      isExpanded={evidenceOpen}
                      rerunning={rerunningMsgId === msg.id}
                      onToggleExpand={() =>
                        setExpandedEvidence((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      onRerun={() => void handleRerunSql(msg.id)}
                    />
                  )}

                  {!isUser && msg.followUps && msg.followUps.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5 max-w-[90%]">
                      {msg.followUps.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          disabled={configured === false || sending}
                          onClick={() => void sendQuestion(chip)}
                          className="px-2.5 py-1 rounded-full border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-[11px] font-medium text-indigo-800 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}

          {transientError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-900 px-4 py-3 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{transientError}</span>
            </div>
          )}

          {sending && (
            <div className="flex items-start">
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-600 inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                <span>Querying PostgreSQL &amp; synthesizing grounded answer...</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input Form — aligned with main cards across mobile and desktop */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion();
          }}
          className="mt-2.5 w-full bg-white border border-slate-200 rounded-xl p-1.5 sm:p-2 flex items-center gap-2 shadow-xs shrink-0"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={configured === false || sending}
            placeholder="Ask CrimeGPT from PostgreSQL..."
            className="flex-1 min-w-0 !min-h-[44px] sm:!min-h-[40px] bg-transparent px-2.5 sm:px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={configured === false || sending || !input.trim()}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
            Ask
          </button>
        </form>
      </div>

      {/* Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]">
          <div className="w-full max-w-sm bg-white rounded-xl border border-slate-200 shadow-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {confirmState.mode === "all" ? "Clear all saved CrimeGPT chats?" : "Delete this CrimeGPT chat?"}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmState.mode === "all"
                ? `This will permanently delete all ${sessions.length} saved CrimeGPT sessions and their SQL evidence history.`
                : `“${confirmState.session.title}” and all its saved Q&A messages will be permanently deleted.`}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyMutation}
                onClick={() => setConfirmState(null)}
                className="min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyMutation}
                onClick={() => void executeConfirmDelete()}
                className="min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyMutation
                  ? "Deleting..."
                  : confirmState.mode === "all"
                  ? "Clear All"
                  : "Delete Chat"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CrimeGptPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center text-slate-500 text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading CrimeGPT workspace...
        </div>
      }
    >
      <CrimeGptWorkspace />
    </Suspense>
  );
}
