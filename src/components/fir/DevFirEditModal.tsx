"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type { FIRItem } from "@/types";

export type DevFirSection =
  | "record"
  | "complainant"
  | "acts"
  | "occurrence"
  | "accused"
  | "io"
  | "contents";

type Accused = { id?: string; name?: string; fatherName?: string; address?: string } & Record<string, unknown>;

const LABELS: Record<DevFirSection, string> = {
  record: "Full FIR record",
  complainant: "Complainant / Informant",
  acts: "Acts & Sections",
  occurrence: "Occurrence of Offence",
  accused: "Accused Details",
  io: "Investigating Officer",
  contents: "Contents of FIR",
};

export function DevFirEditModal({
  fir,
  open,
  section,
  onClose,
  onSaved,
}: {
  fir: FIRItem;
  open: boolean;
  section: DevFirSection;
  onClose: () => void;
  onSaved: (patch: Record<string, unknown>) => void;
}) {
  const src = fir as unknown as Record<string, any>;

  const initialAccused = useMemo<Accused[]>(
    () => (Array.isArray(src.accusedList) ? (src.accusedList as Accused[]) : []),
    [src.accusedList]
  );

  const [form, setForm] = useState<Record<string, string>>({});
  const [accused, setAccused] = useState<Accused[]>(initialAccused);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setAccused(initialAccused);
    setForm({
      firNumber: String(src.firNumber || ""),
      firDate: String(src.firDate || ""),
      firTime: String(src.firTime || ""),
      policeStation: String(src.policeStation || ""),
      district: String(src.district || ""),
      status: String(src.status || ""),
      complainantName: String(src.complainantName || ""),
      complainantFatherName: String(src.complainantFatherName || ""),
      complainantPhone: String(src.complainantPhone || ""),
      complainantAddress: String(src.complainantAddress || ""),
      actsAndSections: String(src.actsAndSections || ""),
      occurrenceDateFrom: String(src.occurrenceDateFrom || src.incidentDateFrom || ""),
      occurrenceDateTo: String(src.occurrenceDateTo || src.incidentDateFrom || ""),
      incidentPlace: String(src.incidentPlace || src.placeOfOccurrence || ""),
      assignedIoName: String(src.assignedIoName || ""),
      assignedIoRank: String(src.assignedIoRank || ""),
      assignedIoPhone: String(src.assignedIoPhone || ""),
      firContentText: String(src.firContentText || src.incidentDetails || ""),
    });
  }, [open, fir, initialAccused]);

  if (!open) return null;

  const set = (key: string, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const sections = form.actsAndSections
        .split(/[,;]/)
        .map((value) => value.trim())
        .filter(Boolean);
      const patch: Record<string, unknown> = {
        complainantName: form.complainantName,
        complainantFatherName: form.complainantFatherName,
        complainantPhone: form.complainantPhone,
        complainantAddress: form.complainantAddress,
        actsAndSections: form.actsAndSections,
        actsAndSectionsList: sections,
        occurrenceDateFrom: form.occurrenceDateFrom,
        occurrenceDateTo: form.occurrenceDateTo,
        incidentDateFrom: form.occurrenceDateFrom,
        incidentPlace: form.incidentPlace,
        placeOfOccurrence: form.incidentPlace,
        assignedIoName: form.assignedIoName,
        assignedIoRank: form.assignedIoRank,
        assignedIoPhone: form.assignedIoPhone,
        accusedList: accused,
        accusedNames: accused.map((item) => item.name || "").filter(Boolean),
        firContentText: form.firContentText,
        incidentDetails: form.firContentText,
        firContents: form.firContentText,
        contentsOfFir: form.firContentText,
      };
      if (section === "record") {
        Object.assign(patch, {
          firNumber: form.firNumber,
          firDate: form.firDate,
          firTime: form.firTime,
          firYear: form.firDate ? Number(form.firDate.slice(0, 4)) || src.firYear : src.firYear,
          policeStation: form.policeStation,
          district: form.district,
          status: form.status,
        });
      }

      const response = await fetch("/api/dev-admin/fir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: src.id, patch }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Save failed.");
      onSaved((data?.fir as Record<string, unknown>) || patch);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const show = (keys: DevFirSection[]) => section === "record" || keys.includes(section);

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-900/60 p-4">
      <div className="my-8 w-full max-w-3xl rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Edit FIR Record</p>
            <h3 className="text-sm font-bold">{LABELS[section]} — {src.firNumber}</h3>
          </div>
          <button onClick={onClose} className="rounded p-1 text-white/80 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto p-4 text-xs">
          {section === "record" && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["firNumber", "FIR Number"],
                ["firDate", "FIR Date (YYYY-MM-DD)"],
                ["firTime", "FIR Time"],
                ["policeStation", "Police Station"],
                ["district", "District"],
                ["status", "Status"],
              ].map(([key, label]) => (
                <label key={key} className="block font-semibold text-slate-700">
                  {label}
                  <input
                    value={form[key] || ""}
                    onChange={(event) => set(key, event.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
                  />
                </label>
              ))}
            </div>
          )}

          {show(["complainant"]) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ["complainantName", "Complainant Name"],
                ["complainantFatherName", "Father / Spouse Name"],
                ["complainantPhone", "Mobile"],
                ["complainantAddress", "Address"],
              ].map(([key, label]) => (
                <label key={key} className="block font-semibold text-slate-700">
                  {label}
                  <input
                    value={form[key] || ""}
                    onChange={(event) => set(key, event.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
                  />
                </label>
              ))}
            </div>
          )}

          {show(["acts"]) && (
            <label className="block font-semibold text-slate-700">
              Acts & Sections (comma separated)
              <input
                value={form.actsAndSections || ""}
                onChange={(event) => set("actsAndSections", event.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
              />
            </label>
          )}

          {show(["occurrence"]) && (
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["occurrenceDateFrom", "Occurrence From"],
                ["occurrenceDateTo", "Occurrence To"],
                ["incidentPlace", "Place of Occurrence"],
              ].map(([key, label]) => (
                <label key={key} className="block font-semibold text-slate-700">
                  {label}
                  <input
                    value={form[key] || ""}
                    onChange={(event) => set(key, event.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
                  />
                </label>
              ))}
            </div>
          )}

          {show(["accused"]) && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800">Accused ({accused.length})</span>
                <button
                  type="button"
                  onClick={() => setAccused((prev) => [...prev, { id: `acc_dev_${Date.now()}`, name: "", fatherName: "", address: "" }])}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-2 py-1 text-[11px] font-bold text-white"
                >
                  <Plus className="h-3 w-3" /> Add Accused
                </button>
              </div>
              {accused.map((item, index) => (
                <div key={item.id || index} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2">
                  {(["name", "fatherName", "address"] as const).map((field) => (
                    <label key={field} className="block text-[10px] font-semibold uppercase text-slate-500">
                      {field === "fatherName" ? "Father" : field}
                      <input
                        value={String(item[field] ?? "")}
                        onChange={(event) =>
                          setAccused((prev) =>
                            prev.map((row, rowIndex) =>
                              rowIndex === index ? { ...row, [field]: event.target.value } : row
                            )
                          )
                        }
                        className="mt-1 h-8 w-full rounded border border-slate-300 px-2 text-xs text-slate-900"
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={() => setAccused((prev) => prev.filter((_, rowIndex) => rowIndex !== index))}
                    className="mb-0.5 rounded p-1 text-rose-600 hover:bg-rose-50"
                    title="Delete this accused row"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {show(["io"]) && (
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["assignedIoName", "IO Name"],
                ["assignedIoRank", "IO Rank"],
                ["assignedIoPhone", "IO Mobile"],
              ].map(([key, label]) => (
                <label key={key} className="block font-semibold text-slate-700">
                  {label}
                  <input
                    value={form[key] || ""}
                    onChange={(event) => set(key, event.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-2 text-xs text-slate-900"
                  />
                </label>
              ))}
            </div>
          )}

          {show(["contents"]) && (
            <label className="block font-semibold text-slate-700">
              Contents of FIR
              <textarea
                value={form.firContentText || ""}
                onChange={(event) => set("firContentText", event.target.value)}
                className="mt-1 h-56 w-full rounded-lg border border-slate-300 p-2 font-mono text-[11px] leading-5 text-slate-900"
              />
            </label>
          )}

          {error && <p className="rounded bg-red-50 px-2 py-1 text-[11px] text-red-700">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button onClick={onClose} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
            Cancel
          </button>
          <button
            onClick={() => void save()}
            disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save to Database"}
          </button>
        </div>
      </div>
    </div>
  );
}
