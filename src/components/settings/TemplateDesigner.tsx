"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Save,
  Copy,
  RotateCcw,
  Printer,
  Plus,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import {
  CATEGORY_MAP,
  MODULE_PLACEHOLDERS,
} from "@/lib/templates/registry";
import { buildTemplateDocumentHtml } from "@/lib/templates/renderPreviewHtml";
import type {
  ResolvedTemplate,
  TemplateCategory,
  TemplateDoc,
  TemplateKind,
  TemplateSectionBlock,
  TemplateSectionType,
} from "@/lib/templates/types";
import { printHtmlContent } from "@/utils/printElement";

interface TemplateDesignerProps {
  initialTemplate: ResolvedTemplate;
  isNew?: boolean;
  saving: boolean;
  onBack: () => void;
  onSave: (payload: {
    id: string;
    name: string;
    short: string;
    category: TemplateCategory;
    kind: TemplateKind;
    doc: TemplateDoc;
    isNew: boolean;
    isSystem: boolean;
  }) => Promise<void>;
  onSaveAsCopy: (payload: {
    name: string;
    short: string;
    category: TemplateCategory;
    kind: TemplateKind;
    doc: TemplateDoc;
  }) => Promise<void>;
  onResetToDefault?: (templateId: string) => Promise<void>;
}

function cloneDoc(doc: TemplateDoc): TemplateDoc {
  return JSON.parse(JSON.stringify(doc)) as TemplateDoc;
}

export default function TemplateDesigner({
  initialTemplate,
  isNew = false,
  saving,
  onBack,
  onSave,
  onSaveAsCopy,
  onResetToDefault,
}: TemplateDesignerProps) {
  const [name, setName] = useState(initialTemplate.name);
  const [short] = useState(initialTemplate.short);
  const [category] = useState<TemplateCategory>(initialTemplate.category);
  const [kind] = useState<TemplateKind>(initialTemplate.kind);
  const [doc, setDoc] = useState<TemplateDoc>(() => cloneDoc(initialTemplate.doc));
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const lastInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const sectionSeqRef = useRef(0);

  const isDirty = useMemo(() => {
    return (
      isNew ||
      name !== initialTemplate.name ||
      JSON.stringify(doc) !== JSON.stringify(initialTemplate.doc)
    );
  }, [doc, initialTemplate, isNew, name]);

  const handleRequestBack = () => {
    if (isDirty) {
      setConfirmDiscardOpen(true);
    } else {
      onBack();
    }
  };

  useEscapeKey(confirmDiscardOpen, () => setConfirmDiscardOpen(false));

  const previewHtml = useMemo(
    () => buildTemplateDocumentHtml({ name: name || "Untitled Template", doc }),
    [doc, name]
  );

  const insertPlaceholder = (token: string) => {
    const el = lastInputRef.current;
    if (!el) {
      setDoc((prev) => ({
        ...prev,
        header: { ...prev.header, subject: `${prev.header.subject} ${token}`.trim() },
      }));
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextValue = el.value.slice(0, start) + token + el.value.slice(end);
    const nativeSetter = Object.getOwnPropertyDescriptor(
      el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
      "value"
    )?.set;
    nativeSetter?.call(el, nextValue);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.focus();
  };

  const updateHeader = (field: keyof TemplateDoc["header"], val: string) => {
    setDoc((prev) => ({ ...prev, header: { ...prev.header, [field]: val } }));
  };

  const updateFooter = (field: keyof TemplateDoc["footer"], val: string) => {
    setDoc((prev) => ({ ...prev, footer: { ...prev.footer, [field]: val } }));
  };

  const addSection = (type: TemplateSectionType) => {
    sectionSeqRef.current += 1;
    const id = `sec_${sectionSeqRef.current}_${type}`;
    const nextSection: TemplateSectionBlock =
      type === "paragraph"
        ? { id, type, title: "New Section", body: "Enter official text here..." }
        : type === "keyvalue"
        ? { id, type, title: "Key Details", pairs: [{ label: "Label", value: "Value" }] }
        : type === "table"
        ? {
            id,
            type,
            title: "Structured Table",
            columns: ["S.No.", "Particulars", "Remarks"],
            rows: [["1", "Entry", "—"]],
          }
        : { id, type, title: "Verification Checklist", items: ["Checklist item 1"] };

    setDoc((prev) => ({ ...prev, sections: [...prev.sections, nextSection] }));
  };

  const updateSection = (idx: number, patch: Partial<TemplateSectionBlock>) => {
    setDoc((prev) => ({
      ...prev,
      sections: prev.sections.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    }));
  };

  const removeSection = (idx: number) => {
    setDoc((prev) => ({
      ...prev,
      sections: prev.sections.filter((_, i) => i !== idx),
    }));
  };

  const validateAndRun = async (mode: "save" | "copy") => {
    if (!name.trim()) {
      setValidationError("Template Name is required.");
      return;
    }
    if (!doc.header.officeName.trim()) {
      setValidationError("Header Office / Unit Name is required.");
      return;
    }
    setValidationError(null);
    if (mode === "save") {
      await onSave({
        id: initialTemplate.id,
        name: name.trim(),
        short: short.trim(),
        category,
        kind,
        doc,
        isNew,
        isSystem: initialTemplate.isSystem,
      });
    } else {
      await onSaveAsCopy({
        name: `${name.trim()} (Copy)`,
        short: short.trim(),
        category,
        kind,
        doc,
      });
    }
  };

  const catMeta = CATEGORY_MAP[category];
  const placeholders = MODULE_PLACEHOLDERS[category] || [];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Top Toolbar */}
      <div className="bg-[#0b192c] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleRequestBack}
            className="bg-white/10 hover:bg-white/20 text-white border-white/25 text-xs gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Gallery</span>
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm truncate">{name || "New Template"}</h3>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/15 text-blue-100">
                {catMeta?.shortLabel} • {initialTemplate.isSystem && !isNew ? "System" : "Custom"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => printHtmlContent(previewHtml, name || "Template")}
            className="bg-white/10 hover:bg-white/20 text-white border-white/25 text-xs gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / Test PDF</span>
          </Button>

          {initialTemplate.isSystem && !isNew && initialTemplate.hasOverride && onResetToDefault && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => void onResetToDefault(initialTemplate.id)}
              className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border-amber-300/40 text-xs gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset to Default</span>
            </Button>
          )}

          {!isNew && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => void validateAndRun("copy")}
              className="bg-white/10 hover:bg-white/20 text-white border-white/25 text-xs gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Save as Copy</span>
            </Button>
          )}

          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => void validateAndRun("save")}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Saving..." : "Save"}</span>
          </Button>
        </div>
      </div>

      {validationError && (
        <div role="alert" className="bg-red-50 border-b border-red-200 px-4 py-2 text-xs font-semibold text-red-700 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Compact Add Block Bar */}
      <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-end gap-1.5">
        <span className="text-[11px] font-bold text-slate-600 mr-0.5">Add Block:</span>
        {(["paragraph", "keyvalue", "table", "checklist"] as TemplateSectionType[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => addSection(t)}
            className="px-2 py-1 text-[11px] font-semibold bg-white border border-slate-300 hover:bg-slate-100 rounded text-slate-800 inline-flex items-center gap-1 cursor-pointer capitalize"
          >
            <Plus className="w-3 h-3" />
            <span>{t}</span>
          </button>
        ))}
      </div>

      {/* Directly Editable Original A4 Document Sheet */}
      <div className="bg-slate-200/80 p-4 sm:p-8">
        <div className="cms-paper-sheet w-full max-w-[800px] mx-auto bg-white border border-slate-300 shadow-md p-6 sm:p-10 text-slate-950 font-serif space-y-4">
          {/* Official Header (Inline Editable) */}
          {doc.print.showHeader && (
            <div className="text-center pb-3 border-b-2 border-slate-900 space-y-1">
              <div className="inline-block border border-slate-900 px-3 py-0.5 text-[10px] font-bold uppercase tracking-widest mb-1">
                HARYANA POLICE • SEWA SURAKSHA SAHYOG
              </div>
              <input
                type="text"
                value={doc.header.officeName}
                onChange={(e) => updateHeader("officeName", e.target.value)}
                onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                placeholder="OFFICE OF THE ENQUIRY OFFICER, {{police_station}}"
                className="w-full text-center font-bold text-base uppercase tracking-wide text-slate-950 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-2 py-0.5 focus:outline-none"
              />
              <input
                type="text"
                value={doc.header.subTitle}
                onChange={(e) => updateHeader("subTitle", e.target.value)}
                onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                placeholder="Document Sub-Title"
                className="w-full text-center font-semibold text-xs uppercase tracking-wider text-slate-700 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-2 py-0.5 focus:outline-none"
              />
            </div>
          )}

          {/* Reference & Date Line (Inline Editable) */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <input
              type="text"
              value={doc.header.refFormat}
              onChange={(e) => updateHeader("refFormat", e.target.value)}
              onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
              placeholder="Complaint No: {{complaint_number}}"
              className="w-64 sm:w-80 font-mono font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-1.5 py-0.5 focus:outline-none"
            />
            <input
              type="text"
              value={doc.header.dateFormat}
              onChange={(e) => updateHeader("dateFormat", e.target.value)}
              onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
              placeholder="Date: {{date}}"
              className="w-40 sm:w-48 text-right font-mono font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-1.5 py-0.5 focus:outline-none"
            />
          </div>

          {/* Recipient (Inline Editable) */}
          <div>
            <input
              type="text"
              value={doc.header.recipient}
              onChange={(e) => updateHeader("recipient", e.target.value)}
              onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
              placeholder="To, The Station House Officer / Senior Officer, {{district}}"
              className="w-full text-xs sm:text-sm text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-1.5 py-0.5 focus:outline-none"
            />
          </div>

          {/* Subject Line (Inline Editable) */}
          <div>
            <input
              type="text"
              value={doc.header.subject}
              onChange={(e) => updateHeader("subject", e.target.value)}
              onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
              placeholder="Subject Line"
              className="w-full text-xs sm:text-sm font-bold underline text-slate-950 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-1.5 py-0.5 focus:outline-none"
            />
          </div>

          {/* Document Body Sections (Original Document Look, Directly Editable) */}
          <div className="space-y-4 pt-1">
            {doc.sections.map((sec, idx) => (
              <div key={sec.id} className="group relative space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={sec.title}
                    onChange={(e) => updateSection(idx, { title: e.target.value })}
                    onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                    className="flex-1 text-xs font-bold uppercase tracking-wide text-slate-950 border-l-[3px] border-slate-900 pl-2 bg-transparent hover:bg-slate-50 focus:bg-blue-50/20 focus:outline-none py-0.5"
                  />
                  <button
                    type="button"
                    onClick={() => removeSection(idx)}
                    className="w-8 h-8 shrink-0 flex items-center justify-center rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                    title="Remove this section"
                    aria-label="Remove section"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {sec.type === "paragraph" && (
                  <textarea
                    rows={3}
                    value={sec.body || ""}
                    onChange={(e) => updateSection(idx, { body: e.target.value })}
                    onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                    className="w-full text-xs sm:text-sm leading-relaxed text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 focus:bg-blue-50/20 rounded px-2 py-1 focus:outline-none"
                  />
                )}

                {sec.type === "keyvalue" && (
                  <div className="space-y-1">
                    <table className="w-full border-collapse border border-slate-800 text-xs">
                      <tbody>
                        {(sec.pairs || []).map((pair, pIdx) => (
                          <tr key={pIdx} className="border-b border-slate-800">
                            <td className="w-1/3 border-r border-slate-800 p-0">
                              <input
                                type="text"
                                value={pair.label}
                                onChange={(e) => {
                                  const next = [...(sec.pairs || [])];
                                  next[pIdx] = { ...pair, label: e.target.value };
                                  updateSection(idx, { pairs: next });
                                }}
                                className="w-full px-2.5 py-1.5 font-bold text-slate-900 bg-transparent focus:bg-blue-50/30 focus:outline-none"
                                placeholder="Label"
                              />
                            </td>
                            <td className="p-1">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={pair.value}
                                  onChange={(e) => {
                                    const next = [...(sec.pairs || [])];
                                    next[pIdx] = { ...pair, value: e.target.value };
                                    updateSection(idx, { pairs: next });
                                  }}
                                  onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                                  className="flex-1 min-w-0 px-2 py-1 text-slate-900 bg-transparent focus:bg-blue-50/30 focus:outline-none"
                                  placeholder="Value / {{token}}"
                                />
                                {(sec.pairs || []).length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = (sec.pairs || []).filter((_, i) => i !== pIdx);
                                      updateSection(idx, { pairs: next });
                                    }}
                                    className="w-7 h-7 shrink-0 flex items-center justify-center rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                                    title="Remove row"
                                    aria-label="Remove row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(idx, {
                          pairs: [...(sec.pairs || []), { label: "Field", value: "" }],
                        })
                      }
                      className="text-[11px] font-sans font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      + Add Row
                    </button>
                  </div>
                )}

                {sec.type === "table" && (
                  <div className="space-y-1">
                    <table className="w-full border-collapse border border-slate-800 text-xs">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-800">
                          {(sec.columns || []).map((col, cIdx) => (
                            <th key={cIdx} className="border-r border-slate-800 last:border-r-0 p-0">
                              <input
                                type="text"
                                value={col}
                                onChange={(e) => {
                                  const nextCols = [...(sec.columns || [])];
                                  nextCols[cIdx] = e.target.value;
                                  updateSection(idx, { columns: nextCols });
                                }}
                                className="w-full px-2 py-1.5 font-bold text-slate-900 bg-transparent focus:bg-blue-50/30 focus:outline-none"
                              />
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(sec.rows || []).map((row, rIdx) => (
                          <tr key={rIdx} className="border-b border-slate-800 last:border-b-0">
                            {(sec.columns || []).map((_, cIdx) => (
                              <td key={cIdx} className="border-r border-slate-800 last:border-r-0 p-0">
                                <input
                                  type="text"
                                  value={row[cIdx] ?? ""}
                                  onChange={(e) => {
                                    const nextRows = [...(sec.rows || [])];
                                    const nextRow = [...(nextRows[rIdx] || [])];
                                    nextRow[cIdx] = e.target.value;
                                    nextRows[rIdx] = nextRow;
                                    updateSection(idx, { rows: nextRows });
                                  }}
                                  onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                                  className="w-full px-2 py-1.5 text-slate-900 bg-transparent focus:bg-blue-50/30 focus:outline-none"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(idx, {
                          rows: [...(sec.rows || []), (sec.columns || []).map(() => "")],
                        })
                      }
                      className="text-[11px] font-sans font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      + Add Row
                    </button>
                  </div>
                )}

                {sec.type === "checklist" && (
                  <div className="space-y-1 pl-2">
                    {(sec.items || []).map((item, iIdx) => (
                      <div key={iIdx} className="flex items-center gap-2 text-xs">
                        <span className="text-slate-700">☐</span>
                        <input
                          type="text"
                          value={item}
                          onChange={(e) => {
                            const next = [...(sec.items || [])];
                            next[iIdx] = e.target.value;
                            updateSection(idx, { items: next });
                          }}
                          onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                          className="flex-1 text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                        />
                        {(sec.items || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = (sec.items || []).filter((_, i) => i !== iIdx);
                              updateSection(idx, { items: next });
                            }}
                            className="w-7 h-7 shrink-0 flex items-center justify-center rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer transition-colors"
                            title="Remove item"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateSection(idx, { items: [...(sec.items || []), "New item"] })
                      }
                      className="text-[11px] font-sans font-semibold text-blue-700 hover:underline cursor-pointer"
                    >
                      + Add Checklist Item
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Footer & Signatories (Inline Editable) */}
          {doc.print.showFooter && (
            <div className="pt-5 mt-6 border-t border-dashed border-slate-400 space-y-2 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={doc.footer.signatoryLeft}
                  onChange={(e) => updateFooter("signatoryLeft", e.target.value)}
                  onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                  placeholder="Left Signatory"
                  className="font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                />
                <input
                  type="text"
                  value={doc.footer.signatoryCenter}
                  onChange={(e) => updateFooter("signatoryCenter", e.target.value)}
                  onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                  placeholder="Center Signatory"
                  className="sm:text-center font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                />
                <input
                  type="text"
                  value={doc.footer.signatoryRight}
                  onChange={(e) => updateFooter("signatoryRight", e.target.value)}
                  onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                  placeholder="Right Signatory"
                  className="sm:text-right font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={doc.footer.copyTo}
                onChange={(e) => updateFooter("copyTo", e.target.value)}
                onFocus={(e) => { lastInputRef.current = e.currentTarget; }}
                placeholder="Copy to: ..."
                className="w-full text-[11px] text-slate-600 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Unsaved Edits Confirmation Modal */}
      {confirmDiscardOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmDiscardOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-bold text-sm text-slate-900">Discard unsaved changes?</h4>
            <p className="text-xs text-slate-600">
              You have unsaved edits in <strong>{name || "this template"}</strong>. Going back now
              will discard them.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setConfirmDiscardOpen(false)}
                className="text-xs cursor-pointer"
              >
                Keep Editing
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setConfirmDiscardOpen(false);
                  onBack();
                }}
                className="bg-red-600 hover:bg-red-700 text-white text-xs cursor-pointer"
              >
                Discard & Go Back
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
