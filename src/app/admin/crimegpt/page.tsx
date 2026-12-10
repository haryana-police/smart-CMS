"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Send,
  ShieldAlert,
  Database,
  Code2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sql?: string | null;
  rowCount?: number;
  rows?: Record<string, unknown>[];
  truncated?: boolean;
  cannotAnswer?: boolean;
  model?: string;
  error?: string;
}

const SAMPLE_QUESTIONS = [
  "Station-wise total FIR count batao",
  "Part B mein kitni FIRs hain aur kis police station ki hain?",
  "All SHOs ki list dikhao with unke police station",
  "PS Chandni Bagh Panipat ki latest 5 FIRs dikhao",
  "Database mein total users kitne hain role-wise?",
];

export default function CrimeGptPage() {
  const { sessionUser, currentUser, isViewAs, switching: authLoading } = useAuth();
  const isDeveloper =
    (sessionUser?.id === "cms_developer_admin" ||
      sessionUser?.role === "SUPER_ADMIN" ||
      currentUser?.role === "SUPER_ADMIN") &&
    !isViewAs;

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDeveloper) return;
    let active = true;
    fetch("/api/admin/crimegpt", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setConfigured(Boolean(data.configured));
        setModels(Array.isArray(data.models) ? data.models : []);
      })
      .catch(() => {
        if (active) setConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [isDeveloper]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendQuestion = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? input).trim();
    if (!q || sending || !isDeveloper) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
    };

    const historyPayload = messages.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg]);
    if (!rawQuestion) setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/admin/crimegpt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, history: historyPayload }),
      });
      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: data.error || "Failed to query CrimeGPT.",
            error: data.error || "Request failed",
          },
        ]);
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data.answer,
          sql: data.sql,
          rowCount: data.rowCount,
          rows: data.rows,
          truncated: data.truncated,
          cannotAnswer: data.cannotAnswer,
          model: data.model,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: err instanceof Error ? err.message : "Network error while contacting CrimeGPT.",
          error: "Network error",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center text-slate-500 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        Verifying Developer Administrator session...
      </div>
    );
  }

  if (!isDeveloper) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-6 bg-white border border-rose-200 rounded-xl shadow-sm text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-700 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold text-slate-900">Developer Access Required</h1>
        <p className="text-sm text-slate-600">
          CrimeGPT is strictly restricted to Developer Administrator login.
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
    <div className="max-w-5xl mx-auto px-4 py-4 flex flex-col h-[calc(100vh-5.5rem)]">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-700 to-blue-900 text-white flex items-center justify-center shadow-xs">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900">CrimeGPT</h1>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200">
                Developer Only
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                <Database className="w-3 h-3" />
                Zero-Hallucination PostgreSQL
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Read-only Gemini AI connected directly to Smart-CMS PostgreSQL database
              {models[0] ? ` (${models[0]})` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {configured === true && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Gemini Ready
            </span>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Chat
            </button>
          )}
        </div>
      </div>

      {/* Gemini Key Missing Warning */}
      {configured === false && (
        <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 shrink-0">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">GEMINI_API_KEY not found.</span> Add{" "}
            <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
              GEMINI_API_KEY=your_key_here
            </code>{" "}
            to <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">.env.local</code> and
            restart the server to enable CrimeGPT.
          </div>
        </div>
      )}

      {/* Chat Area */}
      <div className="flex-1 overflow-y-auto mt-3 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-2xl mx-auto py-8 space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center border border-indigo-100">
              <Sparkles className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-slate-900">
                Ask anything about your CMS Database
              </h2>
              <p className="text-sm text-slate-500">
                CrimeGPT generates a verified read-only PostgreSQL query, executes it on live data,
                and answers strictly from the returned rows with zero hallucination.
              </p>
            </div>
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
              {SAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={configured === false || sending}
                  onClick={() => sendQuestion(q)}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-indigo-50/60 hover:border-indigo-200 text-xs font-medium text-slate-700 transition-colors text-left cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            const evidenceOpen = Boolean(expandedEvidence[msg.id]);

            return (
              <div
                key={msg.id}
                className={cn("flex flex-col", isUser ? "items-end" : "items-start")}
              >
                <div
                  className={cn(
                    "max-w-[88%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed",
                    isUser
                      ? "bg-indigo-700 text-white"
                      : msg.error
                      ? "bg-rose-50 border border-rose-200 text-rose-900"
                      : "bg-slate-50 border border-slate-200 text-slate-800"
                  )}
                >
                  {msg.content}
                </div>

                {!isUser && msg.sql && (
                  <div className="max-w-[88%] mt-1.5 w-full">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedEvidence((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-800 px-2 py-1 rounded hover:bg-slate-100 cursor-pointer"
                    >
                      <Code2 className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        SQL & DB Evidence ({msg.rowCount ?? 0} rows
                        {msg.truncated ? ", capped at 100" : ""}
                        {msg.model ? ` · ${msg.model}` : ""})
                      </span>
                      {evidenceOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {evidenceOpen && (
                      <div className="mt-1.5 rounded-lg border border-slate-200 bg-slate-900 text-slate-100 p-3 space-y-2 text-xs overflow-x-auto">
                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                            Executed Read-Only PostgreSQL Query
                          </div>
                          <pre className="font-mono text-[11px] text-emerald-300 whitespace-pre-wrap">
                            {msg.sql}
                          </pre>
                        </div>
                        {msg.rows && msg.rows.length > 0 && (
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                              Returned Rows (Preview)
                            </div>
                            <pre className="font-mono text-[11px] text-slate-200 max-h-60 overflow-y-auto">
                              {JSON.stringify(msg.rows, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex items-start">
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              Querying PostgreSQL & verifying answer with Gemini...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion();
        }}
        className="mt-3 mr-16 bg-white border border-slate-200 rounded-xl p-2 flex items-center gap-2 shadow-xs shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={sending || configured === false}
          placeholder="Ask CrimeGPT anything from the database (e.g., FIR count, IO list, Part B status)..."
          className="flex-1 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending || configured === false}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-semibold hover:bg-indigo-800 disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          Ask
        </button>
      </form>
    </div>
  );
}
