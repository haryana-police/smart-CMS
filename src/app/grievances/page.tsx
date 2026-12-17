"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Paperclip,
  Plus,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";

interface GrievanceComment {
  id: string;
  authorName: string;
  authorRole: string;
  body: string;
  createdAt: string;
}

interface GrievanceItem {
  id: string;
  ticketNumber: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  raisedById: string;
  raisedByUsername: string;
  raisedByName: string;
  raisedByRole: string;
  policeStation?: string | null;
  district?: string | null;
  attachmentName?: string | null;
  attachmentType?: string | null;
  attachmentData?: string | null;
  resolutionRemarks?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  comments: GrievanceComment[];
}

const STATUS_BADGE: Record<string, string> = {
  open: "bg-amber-50 text-amber-700 border-amber-200",
  in_progress: "bg-blue-50 text-blue-700 border-blue-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200",
};

const PRIORITY_BADGE: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-700",
  MEDIUM: "bg-sky-50 text-sky-700",
  HIGH: "bg-orange-50 text-orange-700",
  URGENT: "bg-red-50 text-red-700",
};

async function readJsonSafe(res: Response) {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.slice(0, 200) };
  }
}

export default function GrievancesPage() {
  const [grievances, setGrievances] = useState<GrievanceItem[]>([]);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // New grievance form
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("TECHNICAL");
  const [priority, setPriority] = useState("MEDIUM");
  const [attachments, setAttachments] = useState<
    Array<{ name: string; type: string; data: string }>
  >([]);
  const [submitting, setSubmitting] = useState(false);

  // Selected grievance for detail/comments/resolution
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");
  const [resolutionRemarks, setResolutionRemarks] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Developer Admin edit / delete override
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editCategory, setEditCategory] = useState("TECHNICAL");
  const [editPriority, setEditPriority] = useState("MEDIUM");
  const [deleteBusy, setDeleteBusy] = useState(false);

  const loadGrievances = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/grievances", { cache: "no-store" });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || "Failed to load grievances");
      setGrievances(data.grievances || []);
      setIsDeveloper(Boolean(data.isDeveloper));
    } catch (err: any) {
      setError(err.message || "Failed to load grievances");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGrievances();
  }, [loadGrievances]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (files.length === 0) return;

    if (attachments.length + files.length > 5) {
      alert("Maximum 5 files allowed.");
      return;
    }

    for (const file of files) {
      const isAllowed =
        file.type.startsWith("image/") || file.type === "application/pdf";
      if (!isAllowed) {
        alert(`"${file.name}" is not allowed. Only images and PDFs are allowed.`);
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        alert(`"${file.name}" exceeds the 10 MB limit.`);
        return;
      }
    }

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setAttachments((prev) =>
            prev.length < 5
              ? [...prev, { name: file.name, type: file.type, data: reader.result as string }]
              : prev
          );
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/grievances", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          category,
          priority,
          attachments,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || "Failed to submit grievance");
      setTitle("");
      setDescription("");
      setCategory("TECHNICAL");
      setPriority("MEDIUM");
      setAttachments([]);
      setShowForm(false);
      await loadGrievances();
      if (data.grievance?.id) setSelectedId(data.grievance.id);
    } catch (err: any) {
      alert(err.message || "Failed to submit grievance");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddComment = async (grievanceId: string) => {
    if (!commentText.trim()) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/grievances/${grievanceId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: commentText }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || "Failed to add comment");
      setCommentText("");
      await loadGrievances();
    } catch (err: any) {
      alert(err.message || "Failed to add comment");
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = async (
    grievanceId: string,
    status: "open" | "in_progress" | "resolved" | "cancelled"
  ) => {
    setActionBusy(true);
    try {
      const res = await fetch(`/api/grievances/${grievanceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          resolutionRemarks:
            status === "resolved" ? resolutionRemarks.trim() || "Resolved by developer" : undefined,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || "Failed to update status");
      if (status === "resolved") setResolutionRemarks("");
      await loadGrievances();
    } catch (err: any) {
      alert(err.message || "Failed to update status");
    } finally {
      setActionBusy(false);
    }
  };

  const selected = grievances.find((g) => g.id === selectedId) || null;

  const startEdit = () => {
    if (!selected) return;
    setEditTitle(selected.title);
    setEditDescription(selected.description);
    setEditCategory(selected.category || "TECHNICAL");
    setEditPriority(selected.priority || "MEDIUM");
    setEditing(true);
  };

  const handleEditSave = async () => {
    if (!selected || !editTitle.trim() || !editDescription.trim()) return;
    setActionBusy(true);
    try {
      const res = await fetch(`/api/grievances/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim(),
          category: editCategory,
          priority: editPriority,
        }),
      });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || "Failed to update grievance");
      setEditing(false);
      await loadGrievances();
    } catch (err: any) {
      alert(err.message || "Failed to update grievance");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    if (
      !window.confirm(
        `Developer Admin: delete grievance ${selected.ticketNumber}?\n\nIts comments are deleted too. A 24-hour backup is kept and the action is logged.`
      )
    )
      return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/grievances/${selected.id}`, { method: "DELETE" });
      const data = await readJsonSafe(res);
      if (!res.ok) throw new Error(data.error || "Failed to delete grievance");
      setSelectedId(null);
      await loadGrievances();
    } catch (err: any) {
      alert(err.message || "Failed to delete grievance");
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
      <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-blue-600" />
              Helpdesk &amp; Developer Support
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={loadGrievances}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition"
            >
              <Plus className="w-3.5 h-3.5" />
              Raise Grievance
            </button>
          </div>
        </div>

        {showForm && (
          <form
            onSubmit={handleCreate}
            className="bg-white border border-blue-200 rounded-xl p-4 sm:p-5 shadow-sm space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-800">New Grievance</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Subject / Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brief summary of the issue..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Description *
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe the issue in detail (FIR/Complaint number, steps, etc.)..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer transition">
                    <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                    <span>Choose Files</span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                  <span className="text-xs text-slate-500">
                    Images or PDFs (max 5 files, 10MB each)
                    {attachments.length > 0 ? ` — ${attachments.length}/5 selected` : ""}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowForm(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg"
                  >
                    {submitting ? "Submitting..." : "Submit Grievance"}
                  </button>
                </div>
              </div>
              {attachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {attachments.map((att, idx) => (
                    <span
                      key={`${att.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-md text-xs text-slate-700"
                    >
                      <Paperclip className="w-3 h-3 text-slate-500" />
                      <span className="max-w-[180px] truncate">{att.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-red-600 font-bold"
                        title="Remove"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </form>
        )}

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/60 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                {isDeveloper ? "All Grievances" : "My Raised Grievances"} ({grievances.length})
              </span>
            </div>
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">Loading grievances...</div>
            ) : grievances.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No grievances found.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
                {grievances.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setSelectedId(g.id)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition ${
                      selectedId === g.id ? "bg-blue-50/70 border-l-4 border-l-blue-600" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-mono font-semibold text-slate-500">
                        {g.ticketNumber}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border uppercase ${
                          STATUS_BADGE[g.status] || STATUS_BADGE.open
                        }`}
                      >
                        {g.status.replace("_", " ")}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 line-clamp-1">
                      {g.title}
                    </div>
                    <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-500">
                      <span>
                        {g.raisedByName} ({g.raisedByRole})
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-sm p-4 sm:p-5">
            {!selected ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400 text-xs">
                <Clock className="w-8 h-8 mb-2 opacity-50" />
                Select a grievance from the list to view details
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <div className="text-xs font-mono text-slate-500">{selected.ticketNumber}</div>
                    <h2 className="text-base font-bold text-slate-900">{selected.title}</h2>
                    <div className="text-xs text-slate-500 mt-1">
                      Raised by <span className="font-semibold text-slate-700">{selected.raisedByName}</span>{" "}
                      ({selected.raisedByRole})
                      {selected.policeStation ? ` • ${selected.policeStation}` : ""}
                      {" • "}
                      {new Date(selected.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-full border uppercase ${
                      STATUS_BADGE[selected.status] || STATUS_BADGE.open
                    }`}
                  >
                    {selected.status.replace("_", " ")}
                  </span>
                </div>

                <div className="text-sm text-slate-700 whitespace-pre-wrap bg-slate-50 p-3 rounded-lg border border-slate-100">
                  {selected.description}
                </div>

                {selected.attachmentData && (() => {
                  let items: Array<{ name: string; data: string }> = [];
                  if (selected.attachmentType === "application/json") {
                    try {
                      const parsed = JSON.parse(selected.attachmentData);
                      if (Array.isArray(parsed)) items = parsed;
                    } catch {
                      items = [];
                    }
                  } else {
                    items = [
                      {
                        name: selected.attachmentName || "Attachment",
                        data: selected.attachmentData,
                      },
                    ];
                  }
                  if (items.length === 0) return null;
                  return (
                    <div className="space-y-1.5">
                      {items.map((item, idx) => (
                        <div
                          key={`${item.name}-${idx}`}
                          className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs"
                        >
                          <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <Paperclip className="w-3.5 h-3.5" />
                            {item.name}
                          </span>
                          <a
                            href={item.data}
                            download={item.name}
                            className="text-blue-600 hover:underline font-semibold"
                          >
                            Download
                          </a>
                        </div>
                      ))}
                    </div>
                  );
                })()}

                {selected.resolutionRemarks && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                    <div className="font-bold mb-0.5">
                      Resolution ({selected.resolvedBy || "Developer"})
                    </div>
                    <div>{selected.resolutionRemarks}</div>
                  </div>
                )}

                {isDeveloper && (
                  <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg space-y-2">
                    <div className="text-xs font-bold text-blue-900">Developer Actions</div>
                    <input
                      type="text"
                      value={resolutionRemarks}
                      onChange={(e) => setResolutionRemarks(e.target.value)}
                      placeholder="Resolution remarks (optional when resolving)..."
                      className="w-full px-2.5 py-1.5 text-xs border border-blue-200 rounded-lg bg-white"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selected.id, "in_progress")}
                        className="px-2.5 py-1 text-xs font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
                      >
                        Mark In Progress
                      </button>
                      <button
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selected.id, "resolved")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Resolve
                      </button>
                      <button
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selected.id, "cancelled")}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-slate-600 text-white rounded-md hover:bg-slate-700 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                      <button
                        disabled={actionBusy || editing}
                        onClick={startEdit}
                        className="px-2.5 py-1 text-xs font-semibold bg-amber-500 text-white rounded-md hover:bg-amber-600 disabled:opacity-50"
                      >
                        Edit ticket
                      </button>
                      <button
                        disabled={actionBusy || deleteBusy}
                        onClick={handleDelete}
                        className="px-2.5 py-1 text-xs font-semibold bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-50"
                      >
                        {deleteBusy ? "Deleting…" : "Delete ticket"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="border-t border-slate-100 pt-3 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">
                    Comments ({selected.comments.length})
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {selected.comments.map((c) => (
                      <div
                        key={c.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-xs"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                          <span className="font-semibold text-slate-700">
                            {c.authorName} ({c.authorRole})
                          </span>
                          <span>{new Date(c.createdAt).toLocaleString()}</span>
                        </div>
                        <div className="text-slate-800 whitespace-pre-wrap">{c.body}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Write a comment..."
                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      disabled={actionBusy || !commentText.trim()}
                      onClick={() => handleAddComment(selected.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-800 text-white rounded-lg hover:bg-slate-900 disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {editing && selected && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit grievance"
            className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
          >
            <div className="bg-white rounded-xl p-5 space-y-3 max-w-lg w-full shadow-xl">
              <h2 className="text-sm font-bold text-slate-900">
                Edit {selected.ticketNumber}
              </h2>
              <input
                aria-label="Grievance title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <textarea
                aria-label="Grievance description"
                rows={4}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <div className="flex gap-2">
                <select
                  aria-label="Grievance category"
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {["TECHNICAL", "DATA_CORRECTION", "ACCESS_ISSUE", "FEATURE_REQUEST", "OTHER"].map(
                    (value) => (
                      <option key={value}>{value}</option>
                    )
                  )}
                </select>
                <select
                  aria-label="Grievance priority"
                  value={editPriority}
                  onChange={(e) => setEditPriority(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {["LOW", "MEDIUM", "HIGH", "URGENT"].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-slate-500">
                Developer Admin edit. The previous row is backed up for 24 hours in
                prisma/backup/dev-admin and the change is logged.
              </p>
              <div className="flex gap-2">
                <button
                  disabled={actionBusy}
                  onClick={handleEditSave}
                  className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  Save changes
                </button>
                <button
                  onClick={() => setEditing(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
  );
}
