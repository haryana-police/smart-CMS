"use client";

import React, { useMemo, useState } from "react";
import {
  Plus,
  Search,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  MessageSquare,
  Check,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CrimeGptUiSession } from "./types";

interface CrimeGptSessionSidebarProps {
  sessions: CrimeGptUiSession[];
  activeSessionId: string | null;
  busy: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, title: string) => Promise<void> | void;
  onTogglePin: (sessionId: string, pinned: boolean) => void;
  onRequestDelete: (session: CrimeGptUiSession) => void;
  onRequestClearAll: () => void;
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

interface SidebarContentProps {
  sessions: CrimeGptUiSession[];
  activeSessionId: string | null;
  busy: boolean;
  onNewChat: () => void;
  onSelectSession: (sessionId: string) => void;
  onRenameSession: (sessionId: string, title: string) => Promise<void> | void;
  onTogglePin: (sessionId: string, pinned: boolean) => void;
  onRequestDelete: (session: CrimeGptUiSession) => void;
  onRequestClearAll: () => void;
}

function SidebarContent({
  sessions,
  activeSessionId,
  busy,
  onNewChat,
  onSelectSession,
  onRenameSession,
  onTogglePin,
  onRequestDelete,
  onRequestClearAll,
}: SidebarContentProps) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [sessions, search]);

  const startEditing = (session: CrimeGptUiSession) => {
    setEditingId(session.id);
    setDraftTitle(session.title);
  };

  const commitRename = async () => {
    if (!editingId) return;
    const trimmed = draftTitle.trim();
    const targetId = editingId;
    setEditingId(null);
    if (trimmed) {
      await onRenameSession(targetId, trimmed);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
      <div className="p-3 border-b border-slate-100 space-y-2.5 shrink-0">
        <button
          type="button"
          disabled={busy}
          onClick={onNewChat}
          className="w-full min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3.5 h-3.5" />
          New Chat
        </button>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved chats..."
            className="w-full !min-h-[44px] sm:!min-h-[40px] pl-8 pr-2.5 py-2 sm:py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 placeholder:text-slate-400"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filtered.length === 0 ? (
          <div className="text-center py-8 px-3 text-xs text-slate-400 space-y-1">
            <MessageSquare className="w-5 h-5 mx-auto opacity-50" />
            <p>{sessions.length === 0 ? "No saved chats yet." : "No matching chats."}</p>
          </div>
        ) : (
          filtered.map((session) => {
            const isActive = session.id === activeSessionId;
            const isEditing = editingId === session.id;
            const msgCount = Math.ceil(session.messages.length / 2);

            return (
              <div
                key={session.id}
                className={cn(
                  "group rounded-lg border px-2.5 py-2 transition-colors",
                  isActive
                    ? "bg-indigo-50/80 border-indigo-200"
                    : "bg-white border-transparent hover:bg-slate-50 hover:border-slate-200"
                )}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void commitRename();
                        } else if (e.key === "Escape") {
                          setEditingId(null);
                        }
                      }}
                      autoFocus
                      maxLength={120}
                      className="flex-1 min-w-0 px-2 py-1 text-xs rounded border border-indigo-300 bg-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void commitRename()}
                      className="p-1 text-emerald-700 hover:bg-emerald-50 rounded cursor-pointer"
                      aria-label="Save chat title"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1 text-slate-500 hover:bg-slate-100 rounded cursor-pointer"
                      aria-label="Cancel rename"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectSession(session.id)}
                      className="flex-1 min-w-0 min-h-[44px] sm:min-h-0 flex flex-col justify-center text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1">
                        {session.pinned && (
                          <Pin className="w-3 h-3 text-amber-600 shrink-0 fill-amber-500" />
                        )}
                        <span
                          className={cn(
                            "text-xs font-medium truncate",
                            isActive ? "text-indigo-950 font-semibold" : "text-slate-800"
                          )}
                        >
                          {session.title}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                        <span>{formatRelativeTime(session.updatedAt)}</span>
                        <span>•</span>
                        <span>
                          {msgCount} {msgCount === 1 ? "turn" : "turns"}
                        </span>
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onTogglePin(session.id, !session.pinned)}
                        className={cn(
                          "min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded hover:bg-slate-200/70 cursor-pointer flex items-center justify-center",
                          session.pinned ? "text-amber-600" : "text-slate-400 hover:text-slate-700"
                        )}
                        title={session.pinned ? "Unpin chat" : "Pin chat"}
                        aria-label={session.pinned ? "Unpin chat" : "Pin chat"}
                      >
                        {session.pinned ? <PinOff className="w-3.5 h-3.5 sm:w-3 sm:h-3" /> : <Pin className="w-3.5 h-3.5 sm:w-3 sm:h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditing(session)}
                        className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer flex items-center justify-center"
                        title="Rename chat"
                        aria-label="Rename chat"
                      >
                        <Pencil className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestDelete(session)}
                        className="min-w-[36px] min-h-[36px] sm:min-w-0 sm:min-h-0 p-1.5 sm:p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer flex items-center justify-center"
                        title="Delete chat"
                        aria-label="Delete chat"
                      >
                        <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {sessions.length > 0 && (
        <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between text-[11px] shrink-0">
          <span className="text-slate-500">
            {sessions.length} saved {sessions.length === 1 ? "chat" : "chats"}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={onRequestClearAll}
            className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-medium cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-3 h-3" />
            Clear All
          </button>
        </div>
      )}
    </div>
  );
}

export function CrimeGptSessionSidebar(props: CrimeGptSessionSidebarProps) {
  const { mobileOpen, onCloseMobile, ...contentProps } = props;

  return (
    <>
      <aside className="hidden md:flex w-72 shrink-0 flex-col h-full">
        <SidebarContent {...contentProps} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-80 max-w-[85vw] h-full p-2.5 bg-slate-100 shadow-xl flex flex-col">
            <div className="flex items-center justify-between px-2 pb-2">
              <span className="text-xs font-bold text-slate-800">Saved CrimeGPT Chats</span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                aria-label="Close chats drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <SidebarContent
                {...contentProps}
                onSelectSession={(id) => {
                  contentProps.onSelectSession(id);
                  onCloseMobile();
                }}
                onNewChat={() => {
                  contentProps.onNewChat();
                  onCloseMobile();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
