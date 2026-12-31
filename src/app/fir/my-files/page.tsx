"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { notFound } from "next/navigation";
import {
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Pencil,
  X,
  FileText,
  Download,
  Lock,
  ArrowLeft,
  Upload,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { canUseMyFiles, isMyFilesAdmin } from "@/lib/myFilesAuth";
import { Button } from "@/components/ui/button";

interface MyFileMeta {
  id: string;
  ownerId: string;
  ownerName: string;
  district: string | null;
  policeStation: string | null;
  firNumber: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

interface MyFileFull extends MyFileMeta {
  dataUrl: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDisplayDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export default function MyFilesPage() {
  const { currentUser, isAuthenticated } = useAuth();
  const allowed = canUseMyFiles(currentUser);
  const isAdmin = isMyFilesAdmin(currentUser);

  const [files, setFiles] = useState<MyFileMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Active full viewer state (opens on row click)
  const [activeFile, setActiveFile] = useState<MyFileFull | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  // Upload / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MyFileMeta | null>(null);
  const [firNumber, setFirNumber] = useState("");
  const [fileName, setFileName] = useState("");
  const [notes, setNotes] = useState("");
  const [mimeType, setMimeType] = useState("application/pdf");
  const [fileSize, setFileSize] = useState(0);
  const [dataUrl, setDataUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchFiles = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/fir/my-files", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load files.");
      const data = await res.json();
      setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      setError("Could not load your files. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    if (isAuthenticated && allowed) {
      void fetchFiles();
    }
  }, [isAuthenticated, allowed, fetchFiles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return files;
    return files.filter(
      (f) =>
        f.firNumber.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        (f.notes || "").toLowerCase().includes(q) ||
        (isAdmin && (f.ownerName || "").toLowerCase().includes(q)),
    );
  }, [files, search, isAdmin]);

  // If authenticated and NOT an IO or Dev Admin, behave as if this page does not exist.
  if (isAuthenticated && currentUser?.id && !allowed) {
    notFound();
  }

  const openUploadModal = () => {
    setEditingItem(null);
    setFirNumber("");
    setFileName("");
    setNotes("");
    setMimeType("application/pdf");
    setFileSize(0);
    setDataUrl("");
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (item: MyFileMeta) => {
    setEditingItem(item);
    setFirNumber(item.firNumber);
    setFileName(item.fileName);
    setNotes(item.notes || "");
    setMimeType(item.mimeType);
    setFileSize(item.fileSize);
    setDataUrl("");
    setFormError(null);
    setModalOpen(true);
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      setFormError("File size must be under 20 MB.");
      return;
    }
    setFormError(null);
    setFileName(file.name);
    setMimeType(file.type || "application/pdf");
    setFileSize(file.size);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fir = firNumber.trim();
    const name = fileName.trim();
    if (!fir) {
      setFormError("Please enter FIR number.");
      return;
    }
    if (!editingItem && !dataUrl) {
      setFormError("Please choose a file to upload.");
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingItem) {
        const body: Record<string, unknown> = {
          firNumber: fir,
          fileName: name || editingItem.fileName,
          notes: notes.trim(),
        };
        if (dataUrl) {
          body.mimeType = mimeType;
          body.fileSize = fileSize;
          body.dataUrl = dataUrl;
        }
        const res = await fetch(`/api/fir/my-files/${encodeURIComponent(editingItem.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Update failed.");
        setModalOpen(false);
        await fetchFiles();
        if (activeFile && activeFile.id === editingItem.id) {
          setActiveFile({
            ...activeFile,
            firNumber: json.file.firNumber,
            fileName: json.file.fileName,
            notes: json.file.notes,
            mimeType: json.file.mimeType,
            fileSize: json.file.fileSize,
            dataUrl: dataUrl || activeFile.dataUrl,
          });
        }
      } else {
        const res = await fetch("/api/fir/my-files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firNumber: fir,
            fileName: name || "FIR.pdf",
            mimeType,
            fileSize,
            notes: notes.trim(),
            dataUrl,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Upload failed.");
        setModalOpen(false);
        await fetchFiles();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save file.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRow = async (item: MyFileMeta) => {
    setLoadingFile(true);
    try {
      const res = await fetch(`/api/fir/my-files/${encodeURIComponent(item.id)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Could not open file.");
      const json = await res.json();
      setActiveFile(json.file);
    } catch {
      alert("Could not open this file.");
    } finally {
      setLoadingFile(false);
    }
  };

  const handleDelete = async (item: MyFileMeta) => {
    if (!window.confirm(`Delete "${item.firNumber}" (${item.fileName})?`)) return;
    try {
      const res = await fetch(`/api/fir/my-files/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Delete failed.");
      if (activeFile?.id === item.id) setActiveFile(null);
      await fetchFiles();
    } catch {
      alert("Could not delete file.");
    }
  };

  // Original FIR Document Viewer
  if (activeFile) {
    const isPdf =
      activeFile.mimeType.includes("pdf") ||
      activeFile.fileName.toLowerCase().endsWith(".pdf") ||
      activeFile.dataUrl.startsWith("data:application/pdf");
    const isImage =
      activeFile.mimeType.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif)$/i.test(activeFile.fileName) ||
      activeFile.dataUrl.startsWith("data:image/");

    return (
      <div className="max-w-6xl mx-auto p-3 sm:p-5 space-y-3">
        <div className="bg-[#0b192c] text-white rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActiveFile(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-amber-300">{activeFile.firNumber}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold">
                  <Lock className="w-2.5 h-2.5" /> Private
                </span>
              </div>
              <div className="text-[11px] text-slate-300 truncate">{activeFile.fileName}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={activeFile.dataUrl}
              download={activeFile.fileName}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={() => openEditModal(activeFile)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit</span>
            </button>
          </div>
        </div>

        {activeFile.notes && (
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl px-4 py-2 text-xs text-slate-800">
            <strong className="text-blue-900">Notes:</strong> {activeFile.notes}
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs h-[78vh] flex items-center justify-center">
          {isPdf ? (
            <iframe
              src={activeFile.dataUrl}
              title={activeFile.fileName}
              className="w-full h-full border-0"
            />
          ) : isImage ? (
            <img
              src={activeFile.dataUrl}
              alt={activeFile.fileName}
              className="max-h-full max-w-full object-contain p-4"
            />
          ) : (
            <div className="text-center p-8 space-y-3 text-xs">
              <FileText className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="font-bold text-slate-800">{activeFile.fileName}</p>
              <a
                href={activeFile.dataUrl}
                download={activeFile.fileName}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#18337a] text-white font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                Download File
              </a>
            </div>
          )}
        </div>

        {/* Keep Edit Modal accessible from viewer */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
              <div className="px-4 py-3 bg-[#0b192c] text-white flex items-center justify-between">
                <h3 className="text-sm font-bold">Edit {editingItem?.firNumber}</h3>
                <button type="button" onClick={() => setModalOpen(false)} className="text-white/80 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
                {formError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">{formError}</div>
                )}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">FIR Number *</label>
                  <input
                    type="text"
                    required
                    value={firNumber}
                    onChange={(e) => setFirNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-[#18337a] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-[#18337a] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Replace File (Optional)</label>
                  <input ref={fileInputRef} type="file" accept=".pdf,image/*" onChange={handleFileChosen} className="w-full text-xs" />
                </div>
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
                  <Button type="submit" variant="primary" size="sm" isLoading={saving} className="bg-[#18337a] hover:bg-[#102459] text-white">Save Changes</Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-6 space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <FolderOpen className="w-5 h-5 text-[#18337a]" />
              <h1 className="text-lg font-extrabold text-[#0b192c]">My Files</h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                <Lock className="w-2.5 h-2.5" />
                {isAdmin ? "Dev Admin View" : "Private"}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Upload your FIR copies to work privately. Click any row to open the original file.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={openUploadModal}
            className="bg-[#18337a] hover:bg-[#102459] text-white font-bold gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Upload FIR</span>
          </Button>
        </div>

        {/* Search Toolbar */}
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by FIR No., file name, or notes..."
              className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#18337a] focus:outline-none text-xs"
            />
          </div>
          <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">
            {filtered.length} file{filtered.length === 1 ? "" : "s"}
          </span>
        </div>

        {error && (
          <div className="m-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-4 text-center w-12">#</th>
                <th className="py-2.5 px-4">FIR No. / File Name</th>
                {isAdmin && <th className="py-2.5 px-4 text-center">Owner IO</th>}
                <th className="py-2.5 px-4 text-center">Date</th>
                <th className="py-2.5 px-4 text-center w-36">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="py-10 text-center text-slate-400">
                    Loading files...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="py-10 text-center text-slate-400">
                    {search ? "No matching files found." : "No files uploaded yet. Click Upload FIR to add one."}
                  </td>
                </tr>
              ) : (
                filtered.map((item, idx) => (
                  <tr
                    key={item.id}
                    onClick={() => void handleOpenRow(item)}
                    className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                    title="Click row to open original FIR"
                  >
                    <td className="py-3 px-4 text-center font-mono text-slate-400">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.firNumber}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.fileName} · {formatBytes(item.fileSize)}
                      </div>
                      {item.notes && (
                        <div className="text-[11px] text-blue-700 mt-0.5 line-clamp-1">{item.notes}</div>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4 text-center text-slate-700 font-medium">
                        <div>{item.ownerName}</div>
                        <div className="text-[10px] text-slate-400">{item.policeStation || item.district || ""}</div>
                      </td>
                    )}
                    <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {formatDisplayDate(item.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(item);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#18337a] hover:bg-[#102459] text-white text-[11px] font-bold cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDelete(item);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                          title="Delete file"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {loadingFile && (
          <div className="px-5 py-2 bg-blue-50 border-t border-blue-200 text-xs text-blue-800 font-medium">
            Opening original file...
          </div>
        )}
      </div>

      {/* Upload / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="px-4 py-3 bg-[#0b192c] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingItem ? `Edit ${editingItem.firNumber}` : "Upload Private FIR File"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">FIR Number / Reference *</label>
                <input
                  type="text"
                  required
                  value={firNumber}
                  onChange={(e) => setFirNumber(e.target.value)}
                  placeholder="e.g. FIR/0412/2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-[#18337a] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Personal investigation notes..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:border-[#18337a] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {editingItem ? "Replace File (Optional)" : "Select FIR PDF / Image *"}
                </label>
                <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100/70 p-4 cursor-pointer transition text-center gap-1">
                  <Upload className="w-5 h-5 text-[#18337a]" />
                  <span className="font-bold text-slate-700">
                    {fileName || "Choose PDF or image file"}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {fileSize > 0 ? formatBytes(fileSize) : "Max 20 MB"}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,image/*"
                    onChange={handleFileChosen}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  isLoading={saving}
                  className="bg-[#18337a] hover:bg-[#102459] text-white font-bold cursor-pointer"
                >
                  {editingItem ? "Save Changes" : "Upload Privately"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
