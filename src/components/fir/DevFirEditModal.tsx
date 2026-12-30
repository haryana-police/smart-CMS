"use client";

import { useEffect, useMemo, useState } from "react";
import { Plus, Scale, Trash2, X } from "lucide-react";
import type { FIRActSectionEntry, FIRItem } from "@/types";
import { ActsSectionsDialog } from "@/components/fir/dialogs/ActsSectionsDialog";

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

function parseLegacyActsToEntries(
  actsAndSections?: unknown,
  actsAndSectionsList?: unknown
): FIRActSectionEntry[] {
  if (Array.isArray(actsAndSectionsList) && actsAndSectionsList.length > 0) {
    const entries: FIRActSectionEntry[] = [];
    actsAndSectionsList.forEach((raw, idx) => {
      if (raw && typeof raw === "object") {
        const obj = raw as Record<string, unknown>;
        const act = String(obj.act || obj.actName || "").trim();
        const sections = Array.isArray(obj.sections)
          ? obj.sections.map((s) => String(s).trim()).filter(Boolean).join(", ")
          : String(obj.sections || "").trim();
        if (act || sections) {
          entries.push({
            id: String(obj.id || `act-legacy-${idx}`),
            srNo: entries.length + 1,
            act,
            sections,
          });
        }
      } else if (typeof raw === "string" && raw.trim()) {
        const text = raw.trim();
        const colonIdx = text.indexOf(":");
        const dashIdx = text.indexOf(" - ");
        if (colonIdx !== -1) {
          entries.push({
            id: `act-str-${idx}`,
            srNo: entries.length + 1,
            act: text.slice(0, colonIdx).trim(),
            sections: text.slice(colonIdx + 1).trim(),
          });
        } else if (dashIdx !== -1) {
          entries.push({
            id: `act-str-${idx}`,
            srNo: entries.length + 1,
            act: text.slice(0, dashIdx).trim(),
            sections: text.slice(dashIdx + 3).trim(),
          });
        } else {
          entries.push({
            id: `act-str-${idx}`,
            srNo: entries.length + 1,
            act: text,
            sections: "",
          });
        }
      }
    });
    if (entries.length > 0) return entries;
  }

  const raw = String(actsAndSections || "").trim();
  if (!raw) return [];
  return raw
    .split(/\s*;\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment, idx) => {
      const colonIdx = segment.indexOf(":");
      const dashIdx = segment.indexOf(" - ");
      if (colonIdx !== -1) {
        return {
          id: `act-raw-${idx}`,
          srNo: idx + 1,
          act: segment.slice(0, colonIdx).trim(),
          sections: segment.slice(colonIdx + 1).trim(),
        };
      }
      if (dashIdx !== -1) {
        return {
          id: `act-raw-${idx}`,
          srNo: idx + 1,
          act: segment.slice(0, dashIdx).trim(),
          sections: segment.slice(dashIdx + 3).trim(),
        };
      }
      return {
        id: `act-raw-${idx}`,
        srNo: idx + 1,
        act: segment,
        sections: "",
      };
    });
}

function formatActsSummary(list: FIRActSectionEntry[]): string {
  return list
    .filter((entry) => entry.act.trim() || entry.sections.trim())
    .map((entry) => {
      const act = entry.act.trim();
      const sections = entry.sections.trim();
      return act && sections ? `${act}: ${sections}` : act || sections;
    })
    .join("; ");
}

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
  const [actsList, setActsList] = useState<FIRActSectionEntry[]>([]);
  const [actsDialogOpen, setActsDialogOpen] = useState(false);
  const [accused, setAccused] = useState<Accused[]>(initialAccused);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setAccused(initialAccused);
    setActsList(parseLegacyActsToEntries(src.actsAndSections, src.actsAndSectionsList));
    setActsDialogOpen(false);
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
      const normalizedActsList: FIRActSectionEntry[] = actsList
        .filter((entry) => entry.act.trim() || entry.sections.trim())
        .map((entry, idx) => ({
          id: entry.id || `act-${Date.now()}-${idx}`,
          srNo: idx + 1,
          act: entry.act.trim(),
          sections: entry.sections.trim(),
        }));
      const formattedActs = formatActsSummary(normalizedActsList);
      const patch: Record<string, unknown> = {
        complainantName: form.complainantName,
        complainantFatherName: form.complainantFatherName,
        complainantPhone: form.complainantPhone,
        complainantAddress: form.complainantAddress,
        actsAndSections: formattedActs,
        actsAndSectionsList: normalizedActsList,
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
            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Scale className="h-3.5 w-3.5 text-red-700" />
                  <span>Acts &amp; Sections ({actsList.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActsDialogOpen(true)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#0b192c] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#13294b] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add / Edit Acts &amp; Sections</span>
                </button>
              </div>

              {actsList.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-300 bg-white px-3 py-3 text-center text-[11px] text-slate-500">
                  No Acts &amp; Sections selected. Click &ldquo;Add / Edit Acts &amp; Sections&rdquo; to select using the FIR Register format.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-slate-200 bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <tr>
                        <th className="w-10 px-2 py-1.5 text-center">#</th>
                        <th className="px-2.5 py-1.5">Act</th>
                        <th className="px-2.5 py-1.5">Sections</th>
                        <th className="w-10 px-2 py-1.5 text-center">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {actsList.map((entry, idx) => (
                        <tr key={entry.id || idx} className="hover:bg-slate-50">
                          <td className="px-2 py-1.5 text-center font-mono text-slate-500">{idx + 1}</td>
                          <td className="px-2.5 py-1.5 font-semibold text-slate-800">{entry.act || "—"}</td>
                          <td className="px-2.5 py-1.5 font-mono text-blue-800">{entry.sections || "—"}</td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setActsList((prev) =>
                                  prev
                                    .filter((_, i) => i !== idx)
                                    .map((item, i) => ({ ...item, srNo: i + 1 }))
                                )
                              }
                              className="rounded p-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove this act/section entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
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

      <ActsSectionsDialog
        isOpen={actsDialogOpen}
        onClose={() => setActsDialogOpen(false)}
        currentList={actsList}
        onSave={(updated) => {
          setActsList(
            updated.map((entry, idx) => ({
              ...entry,
              srNo: idx + 1,
            }))
          );
          set("actsAndSections", formatActsSummary(updated));
        }}
      />
    </div>
  );
}
