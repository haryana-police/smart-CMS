"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import type { FIRDocumentItem } from "@/types";

function toLocalInput(value?: string) {
  if (!value) return "";
  const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

function toStoredDateTime(value: string) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

/** Edit a FIR document uploaded by the current officer (title, file, category, date). */
export function FirDocumentEditModal({
  doc,
  onClose,
  onSave,
}: {
  doc: FIRDocumentItem;
  onClose: () => void;
  onSave: (updated: FIRDocumentItem) => Promise<void> | void;
}) {
  const [form, setForm] = useState({
    title: doc.title || "",
    fileName: doc.fileName || "",
    category: String(doc.category || ""),
    uploadedAt: toLocalInput(doc.uploadedAt),
  });
  const [dataUrl, setDataUrl] = useState(doc.dataUrl || "");
  const [fileSize, setFileSize] = useState(doc.fileSize || "");
  const [fileType, setFileType] = useState(doc.fileType || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const readFile = async (file: File) => {
    if (!/^(image\/|application\/pdf|text\/)/.test(file.type)) {
      setError("Only image, PDF or text files are allowed.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("File must be under 10 MB.");
      return;
    }
    const value = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("File could not be read."));
      reader.readAsDataURL(file);
    });
    setDataUrl(value);
    setFileSize(`${(file.size / 1024).toFixed(1)} KB`);
    setFileType(file.type);
    setForm((prev) => ({ ...prev, fileName: file.name }));
  };

  const save = async () => {
    if (!form.title.trim()) {
      setError("Title is required.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave({
        ...doc,
        title: form.title.trim(),
        fileName: form.fileName.trim() || doc.fileName,
        category: (form.category.trim() || doc.category) as FIRDocumentItem["category"],
        uploadedAt: form.uploadedAt ? toStoredDateTime(form.uploadedAt) : doc.uploadedAt,
        ...(dataUrl ? { dataUrl } : {}),
        ...(fileSize ? { fileSize } : {}),
        ...(fileType ? { fileType } : {}),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Document could not be updated.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit FIR document"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70"
    >
      <div className="bg-white rounded-xl p-5 space-y-3 w-full max-w-lg shadow-xl max-h-[90vh] overflow-y-auto">
        <h2 className="text-sm font-bold text-slate-900">Edit document — {doc.fileName}</h2>
        <label className="block text-xs font-semibold text-slate-600">
          Title
          <input
            value={form.title}
            onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-600">
          File name
          <input
            value={form.fileName}
            onChange={(event) => setForm((prev) => ({ ...prev, fileName: event.target.value }))}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-600">
          Category
          <input
            value={form.category}
            onChange={(event) => setForm((prev) => ({ ...prev, category: event.target.value }))}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-600">
          Uploaded date &amp; time
          <input
            type="datetime-local"
            value={form.uploadedAt}
            onChange={(event) => setForm((prev) => ({ ...prev, uploadedAt: event.target.value }))}
            className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </label>
        <label className="block text-xs font-semibold text-slate-600">
          Replace file (optional)
          <input
            type="file"
            accept="image/*,application/pdf,text/plain"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
            }}
            className="mt-1 block w-full text-xs"
          />
        </label>
        {error && <p className="rounded bg-red-50 px-2 py-1 text-xs text-red-700">{error}</p>}
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void save()} disabled={busy} className="text-xs">
            {busy ? "Saving…" : "Save changes"}
          </Button>
          <Button variant="outline" size="sm" onClick={onClose} className="text-xs">
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
