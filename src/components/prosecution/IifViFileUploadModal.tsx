"use client";

import { useState } from "react";
import { buttonStyle, inputStyle, primaryStyle } from "./CourtFormControls";

export interface StagedUpload {
  file: File;
  fileType: string;
  fileSubType: string;
  description: string;
}

interface Props {
  label: string;
  isOpen: boolean;
  onUpload: (staged: StagedUpload) => void;
  onClose: () => void;
}

const FILE_SUB_TYPES: Record<string, string[]> = {
  Documents: ["Court Disposal Form", "Judgment Copy", "Court Order", "Address Proof", "Identification Proof", "Other"],
  "ID Forms": ["Court Disposal Form", "Final Form", "Other"],
  Reports: ["Court Report", "FSL Report", "Medical Report", "Other"],
  Others: ["Supporting Document", "Other"],
};

/** CCTNS-style File Upload dialog capturing File Type, Sub Type, Description, and File (<= 5 MB). */
export function IifViFileUploadModal({ label, isOpen, onUpload, onClose }: Props) {
  const [fileType, setFileType] = useState("Documents");
  const [fileSubType, setFileSubType] = useState(label === "Court Disposal Form" ? "Court Disposal Form" : "Court Order");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  if (!isOpen) return null;

  function handleSubmit() {
    if (!file) {
      setError("Choose a file to upload.");
      return;
    }
    if (!file.size || file.size > 5 * 1024 * 1024 || file.name.length > 240) {
      setError("Choose a non-empty file up to 5 MB with a filename of 240 characters or fewer.");
      return;
    }
    onUpload({ file, fileType, fileSubType, description: description.trim() });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={`Upload ${label}`}>
      <div className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h4 className="font-bold text-[#203c88]">File Upload — {label}</h4>
          <button type="button" className={buttonStyle} onClick={onClose}>Close</button>
        </div>
        <p className="text-xs text-slate-500">Allowed: PDF, JPG, PNG, DOC/DOCX, XLS/XLSX • Max size: 5 MB</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-medium text-slate-700">
            <span>File Type<span className="ml-1 text-red-700">*</span></span>
            <select
              className={inputStyle}
              value={fileType}
              onChange={e => {
                const next = e.target.value;
                setFileType(next);
                setFileSubType(FILE_SUB_TYPES[next]?.[0] || "Other");
              }}
            >
              {Object.keys(FILE_SUB_TYPES).map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium text-slate-700">
            <span>File Sub Type<span className="ml-1 text-red-700">*</span></span>
            <select className={inputStyle} value={fileSubType} onChange={e => setFileSubType(e.target.value)}>
              {(FILE_SUB_TYPES[fileType] || ["Other"]).map(st => <option key={st} value={st}>{st}</option>)}
            </select>
          </label>
          <label className="sm:col-span-2 space-y-1 text-sm font-medium text-slate-700">
            <span>File Upload<span className="ml-1 text-red-700">*</span></span>
            <input
              type="file"
              className={inputStyle}
              onChange={e => {
                setError("");
                setFile(e.target.files?.[0] || null);
              }}
            />
          </label>
          <label className="sm:col-span-2 space-y-1 text-sm font-medium text-slate-700">
            <span>File Description <span className="text-xs font-normal text-slate-500">({100 - description.length} chars remaining)</span></span>
            <input
              className={inputStyle}
              maxLength={100}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Optional description"
            />
          </label>
        </div>
        {error && <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-800">{error}</p>}
        <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={buttonStyle} onClick={onClose}>Close</button>
          <button type="button" className={primaryStyle} onClick={handleSubmit}>Upload</button>
        </div>
      </div>
    </div>
  );
}
