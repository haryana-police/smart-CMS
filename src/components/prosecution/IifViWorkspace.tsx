"use client";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";

import { useLanguage } from "@/context/LanguageContext";

import { ComboboxControl, DataTable, SelectControl, inputStyle, buttonStyle, primaryStyle, displayDate, message, request } from "./CourtFormControls";
import { IifViFinalForm, type FinalFormFirDetail } from "./IifViFinalForm";
import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowLeft, ClipboardList, FileCheck2, ListFilter, RotateCw, Save, Scale, Search } from "lucide-react";
import { formGroups, requiredField, uploadFields, visibleField, type Attachment, type Entry, type Field, type Group, type IifViRecord, type IifViStage, type Values } from "@/lib/iifVi";
import { useAuth } from "@/context/AuthContext";

type FirSummary = { id: string; number: string; date: string; station: string; district: string; year: number; caseNo?: string; courtName?: string };
type FirDetail = FinalFormFirDetail;
type RegisterRow = FirSummary & {
  caseNo: string; court: string; hearingCount: number; finalSaved: boolean;
  judgmentDate: string; outcome: string; updatedAt: string; updatedBy: string;
};
type Details = { fir: FirDetail; record: IifViRecord | null };
type Panel = IifViStage | "register";

const endpoint = "/api/prosecution/iif-vi";
const panels = [
  { id: "assign", label: "Assign Court", icon: Scale },
  { id: "trial", label: "Trial Details", icon: ClipboardList },
  { id: "final", label: "Final Form", icon: FileCheck2 },
  { id: "register", label: "Register", icon: ListFilter },
] as const;
function FieldList({ fields, values, fir, onChange }: { fields: Field[]; values: Values; fir: FirDetail; onChange: (label: string, value: string) => void }) {
  const { t } = useLanguage();
  const prefix = useId();
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.filter(field => visibleField(field, values)).map((field, index) => {
        const { label, kind, options, custom } = field;
        const id = `${prefix}-${index}`;
        const suggestions = options || (label === "Accused Name" ? [...new Set(fir.accused.map(person => person.name).filter(Boolean))] : label === "Name of the IO" && fir.io ? [fir.io] : []);
        const props = {
          id, value: values[label] || "", className: inputStyle, "aria-required": requiredField(field, values),
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange(label, event.target.value),
        };
        return (
          <label key={label} htmlFor={id} className={`block min-w-0 space-y-1 text-base sm:text-[15px] font-medium text-slate-700 ${kind === "area" ? "sm:col-span-2" : ""}`}>
            <span>{t(label)}{requiredField(field, values) && <span className="ml-1 text-red-700">*</span>}</span>
            {options && !custom ? (
              <SelectControl
                id={id}
                value={values[label] || ""}
                placeholder={t("Select")}
                required={requiredField(field, values)}
                options={options.map((option) => ({ value: option, label: t(option) }))}
                onChange={(nextVal) => onChange(label, nextVal)}
              />
            ) : kind === "area" ? <textarea {...props} rows={3} maxLength={4000} /> : suggestions.length > 0 && (!kind || kind === "text") ? (
              <ComboboxControl
                id={id}
                value={values[label] || ""}
                required={requiredField(field, values)}
                options={suggestions}
                onChange={(nextVal) => onChange(label, nextVal)}
              />
            ) : (
              <input {...props} type={kind || "text"} min={kind === "number" ? 0 : undefined}
                step={kind === "number" ? (label.endsWith("(Rs.)") ? "0.01" : "1") : undefined}
                maxLength={4000} />
            )}
          </label>
        );
      })}
    </div>
  );
}

function TableGroup({ group, rows, fir, onChange }: { group: Group; rows: Values[]; fir: FirDetail; onChange: (rows: Values[]) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [rowError, setRowError] = useState("");
  const columns = group.columns || group.fields.map(field => field.label);
  function setValue(index: number, label: string, value: string) {
    const person = label === "Accused Name" ? fir.accused.find(item => item.name === value) : undefined;
    const previous = rows[index];
    const prefilled: Values = {};
    if (person) {
      const source: Values = { "Relative Name": person.relativeName, "Age (Years)": person.age, Alias: person.alias, Address: person.address, "Mobile No.": person.phone };
      for (const field of group.fields) {
        if (!previous[field.label] && source[field.label]) prefilled[field.label] = source[field.label];
      }
    }
    onChange(rows.map((row, rowIndex) => rowIndex === index ? { ...row, ...prefilled, [label]: value } : row));
  }

  return (
    <section className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      <h3 className="font-semibold text-slate-900">{group.title}</h3>
      <DataTable
        mobileCards={group.table === "Occurrence" || group.table === "Property Seized"}
        columns={["S.No.", ...columns, ...(group.source ? [] : ["Actions"])]}
        empty="No rows"
        rows={rows.map((row, index) => [index + 1, ...columns.map(column => row[column]), ...(!group.source ? [
          <div key="actions" className="flex gap-2">
            <button type="button" className={buttonStyle} onClick={() => setEditing(index)}>Edit</button>
            <button type="button" className={buttonStyle} onClick={() => {
              onChange(rows.filter((_, rowIndex) => rowIndex !== index));
              setEditing(null);
            }}>Remove</button>
          </div>,
        ] : [])])} />
      {editing !== null && rows[editing] && (
        <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
          <FieldList fields={group.fields} values={rows[editing]} fir={fir} onChange={(label, value) => { setRowError(""); setValue(editing, label, value); }} />
          {rowError && <p role="alert" className="rounded-md bg-red-50 p-2.5 text-sm text-red-800">{rowError}</p>}
          <button type="button" className={buttonStyle} onClick={() => {
            const current = rows[editing];
            for (const field of group.fields) {
              if (!visibleField(field, current)) continue;
              if (requiredField(field, current) && !(current[field.label] || "").trim()) {
                setRowError(`Enter ${field.label}.`);
                return;
              }
            }
            setRowError("");
            setEditing(null);
          }}>Save</button>
        </div>
      )}
      {!group.source && <button type="button" className={buttonStyle} disabled={rows.length >= 100}
        onClick={() => { onChange([...rows, {}]); setEditing(rows.length); }}>Add row</button>}
    </section>
  );
}

function newEntry(stage: IifViStage, fir: FirDetail): Entry {
  if (stage === "assign") return {
    values: {
      "Charge Sheet No.": fir.chargeSheetNo, "Court Name": fir.courtName,
      "Case is Transferred": "No", "Acknowledgement Details": "Final", "Case Type": "Not Applicable (NA)",
    },
    tables: {},
  };
  return { values: {}, tables: {} };
}

function InfoCard({ title, items }: { title: string; items: [string, React.ReactNode][] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
      <h3 className="text-base font-bold text-slate-900 pb-2.5 mb-1 sm:mb-3 border-b border-slate-200/80">
        {title}
      </h3>
      <dl className="grid grid-cols-1 divide-y divide-slate-200/80 sm:grid-cols-2 sm:gap-4 sm:divide-y-0 lg:grid-cols-4">
        {items.map(([label, value]) => (
          <div key={label} className="py-2.5 first:pt-2 last:pb-0 sm:py-0 sm:first:pt-0">
            <dt className="text-sm font-bold text-slate-900">{label}</dt>
            <dd className="mt-1 break-words text-base font-medium text-[#203c88]">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function CaseHeader({ stage, fir, record }: { stage: IifViStage; fir: FirDetail; record: IifViRecord | null }) {
  const assignment = record?.assign?.entries[0]?.values;
  const header: [string, React.ReactNode][] = [
    ["FIR No.", fir.number], ["FIR Date", displayDate(fir.date)], ["Police Station", fir.station], ["District", fir.district], ["Year", fir.year],
    ["Complainant Name", fir.complainant], ["Charge Sheet No.", assignment?.["Charge Sheet No."] || fir.chargeSheetNo],
    ["Charge Sheet Date", displayDate(fir.chargeSheetDate)],
    ...(stage === "assign"
      ? ([] as [string, React.ReactNode][])
      : ([
          ["Court Type", assignment?.["Court Type"]],
          ["Court Name", assignment?.["Court Name"]],
          ["Court Case No.", assignment?.["Court Case No."]],
          ["Date of Framing Charges", displayDate(assignment?.["Date of Framing Charges"] || "")],
          ...(stage === "trial"
            ? ([["Case Type", record?.final?.entries[0]?.values["Case Type"] || assignment?.["Case Type"]]] as [string, React.ReactNode][])
            : ([] as [string, React.ReactNode][])),
        ] as [string, React.ReactNode][])),
  ];
  const cardTitle = stage === "assign" ? "FIR Details" : "Case & Court Details";
  return <InfoCard title={cardTitle} items={header} />;
}

function Editor({ stage, details, onSave, setDirty, saving, setSaving }: {
  stage: IifViStage; details: Details; onSave: (record: IifViRecord, label: string) => void;
  setDirty: (dirty: boolean) => void; saving: boolean; setSaving: (saving: boolean) => void;
}) {
  const { t } = useLanguage();
  const { fir, record } = details;
  const saved = record?.[stage];
  const [entries, setEntries] = useState<Entry[]>(() => saved?.entries || [newEntry(stage, fir)]);
  const [index, setIndex] = useState(0);
  const [uploads, setUploads] = useState<Record<string, File | null>>({});
  const [error, setError] = useState("");
  const entry = entries[index];

  function updateEntry(next: Entry) {
    setEntries(current => current.map((existing, entryIndex) => entryIndex === index ? next : existing));
    setDirty(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError("");
    for (const targetEntry of entries) {
      for (const group of formGroups[stage]) {
        if (group.table) {
          if (group.source) continue;
          const rows = targetEntry.tables[group.table] || [];
          if (group.table === "Accused Trial Details" && !rows.length) {
            setError(`Add at least one row to ${group.title}.`);
            return;
          }
          for (const row of rows) {
            for (const field of group.fields) {
              if (!visibleField(field, row)) continue;
              if (requiredField(field, row) && !(row[field.label] || "").trim()) {
                setError(`Enter ${field.label} in ${group.title}.`);
                return;
              }
            }
          }
          continue;
        }
        for (const field of group.fields) {
          if (!visibleField(field, targetEntry.values)) continue;
          if (requiredField(field, targetEntry.values) && !(targetEntry.values[field.label] || "").trim()) {
            setError(`Enter ${field.label}.`);
            return;
          }
        }
      }
    }
    setSaving(true);
    try {
      const attachments: Record<string, Attachment | null> = {};
      for (const [label, file] of Object.entries(uploads)) {
        if (!file) { attachments[label] = null; continue; }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const chunks: string[] = [];
        for (let offset = 0; offset < bytes.length; offset += 8192) {
          chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
        }
        attachments[label] = { name: file.name, data: btoa(chunks.join("")) };
      }
      const result = await request<{ record: IifViRecord }>(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firId: fir.id, revision: record?.revision, stage, entries, attachments }),
      });
      setEntries(result.record[stage]!.entries);
      setUploads({});
      setDirty(false);
      onSave(result.record, panels.find(panel => panel.id === stage)!.label);
    } catch (error) {
      setError(message(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      <CaseHeader stage={stage} fir={fir} record={record} />
      {stage !== "assign" && !record?.assign ? (
        <p className="rounded-md border border-slate-200 bg-white p-4 text-sm">Save Assign Court for this FIR to open {stage === "trial" ? "Trial Details" : "Final Form"}.</p>
      ) : (
        <form onSubmit={save} className="min-w-0">
          <fieldset disabled={saving} className="min-w-0 space-y-4">
            {stage === "trial" && (
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3">
                <div className="min-w-0 text-sm font-semibold text-slate-800">
                  {index >= (saved?.entries.length || 0) ? (
                    <span className="text-[#203c88]">
                      Adding New Hearing (Hearing {index + 1})
                    </span>
                  ) : (
                    <span>
                      Editing Hearing {index + 1}
                      {entry.values["Date of Hearing"] ? (
                        <span className="ml-1.5 font-normal text-slate-600">
                          · {displayDate(entry.values["Date of Hearing"])}
                        </span>
                      ) : null}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    className={primaryStyle}
                    disabled={entries.length >= 100}
                    onClick={() => {
                      setEntries([...entries, newEntry(stage, fir)]);
                      setIndex(entries.length);
                      setDirty(true);
                    }}
                  >
                    + Add Hearing
                  </button>
                  {entries.length > 1 && index >= (saved?.entries.length || 0) && (
                    <button
                      type="button"
                      className={buttonStyle}
                      onClick={() => {
                        setEntries(entries.filter((_, i) => i !== index));
                        setIndex(Math.max(0, index - 1));
                        setDirty(true);
                      }}
                    >
                      Cancel New Hearing
                    </button>
                  )}
                </div>
              </div>
            )}
            {stage === "assign" && saved && (
              saved.entries.length === 0 ? (
                <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
                  No court assignment saved.
                </p>
              ) : (
                <div className="space-y-3">
                  {saved.entries.map(({ values }, i) => (
                    <InfoCard
                      key={i}
                      title={saved.entries.length > 1 ? `Saved Court Assignment #${i + 1}` : "Saved Court Assignment"}
                      items={[
                        ["S.No.", i + 1],
                        ["Charge Sheet No.", values["Charge Sheet No."]],
                        ["Case No.", values["Court Case No."]],
                        ["Court Type", values["Court Type"]],
                        ["Court Name", values["Court Name"]],
                        ["Date of Framing Charges", displayDate(values["Date of Framing Charges"] || "")],
                      ]}
                    />
                  ))}
                </div>
              )
            )}
            {formGroups[stage].map(group => group.table ? (
              <TableGroup key={`${index}-${group.title}`} group={group} fir={fir}
                rows={(group.source ? fir.tables[group.table] : entry.tables[group.table]) || []}
                onChange={rows => updateEntry({ ...entry, tables: { ...entry.tables, [group.table!]: rows } })} />
            ) : (
              <section key={group.title} className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                <h3 className="font-semibold">{t(group.title)}</h3>
                <FieldList fields={group.fields} fir={fir} values={entry.values}
                  onChange={(label, value) => updateEntry({ ...entry, values: { ...entry.values, [label]: value } })} />
              </section>
            ))}
            {uploadFields[stage].length > 0 && (
              <section className="grid min-w-0 gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2">
                {uploadFields[stage].map(label => {
                  const attachment = uploads[label] === undefined ? saved?.attachments[label] : null;
                  return (
                    <div key={label} className="min-w-0 space-y-2">
                      <label className="block space-y-1 text-sm font-medium">
                        <span>{t(label)}{label === "Court Disposal Form" && <span className="ml-1 text-red-700">*</span>}</span>
                        <input key={saved?.updatedAt || "new"} className={inputStyle} type="file" onChange={event => {
                          const file = event.target.files?.[0];
                          if (!file) return;
                          if (!file.size || file.size > 5 * 1024 * 1024 || file.name.length > 240) {
                            setError("Choose a non-empty file up to 5 MB with a filename of 240 characters or fewer.");
                            event.target.value = "";
                            return;
                          }
                          setError("");
                          setUploads(current => ({ ...current, [label]: file }));
                          setDirty(true);
                        }} />
                      </label>
                      {attachment && (
                        <div className="flex flex-wrap items-center gap-2">
                          <a className="break-all text-sm text-blue-800 underline" href={`${endpoint}?${new URLSearchParams({ firId: fir.id, stage, attachment: label })}`}>{attachment.name}</a>
                          <button type="button" className={buttonStyle} onClick={() => { setUploads(current => ({ ...current, [label]: null })); setDirty(true); }}>Remove file</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            )}
            {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <button type="submit" className={primaryStyle}><Save size={16} />{saving ? "Saving…" : stage === "trial" ? "Save Hearing" : `Save ${panels.find(panel => panel.id === stage)!.label}`}</button>
            {stage === "trial" && (
              <section className="min-w-0 space-y-3 rounded-lg border border-slate-200 bg-white p-4">
                <h3 className="font-semibold text-slate-900">Saved Hearings ({saved?.entries.length || 0})</h3>
                <DataTable
                  mobileCards
                  columns={["S.No.", "Date of Hearing", "Other Details", "Trial Status", "Next Date of Hearing", "Actions"]}
                  rows={(saved?.entries || []).map((item, i) => [
                    i + 1,
                    displayDate(item.values["Date of Hearing"] || ""),
                    item.values["Other Details"] || "—",
                    item.values["Trial Status"] || "—",
                    displayDate(item.values["Next Date of Hearing"] || ""),
                    <button
                      key="edit"
                      type="button"
                      className={i === index ? primaryStyle : buttonStyle}
                      onClick={() => setIndex(i)}
                    >
                      {i === index ? "Editing" : "Edit"}
                    </button>,
                  ])}
                  empty="No hearings saved yet. Fill the hearing details above and click Save Hearing."
                />
              </section>
            )}
          </fieldset>
        </form>
      )}
    </div>
  );
}

export function IifViWorkspace() {
  const { t } = useLanguage();
  const [panel, setPanel] = useState<Panel>("assign");
  const [firs, setFirs] = useState<FirSummary[]>([]);
  const [register, setRegister] = useState<RegisterRow[]>([]);
  const [details, setDetails] = useState<Details | null>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  const [searchBy, setSearchBy] = useState<"fir" | "case">("fir");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [appliedFilter, setAppliedFilter] = useState<{ searchBy: "fir" | "case"; query: string; from: string; to: string }>({ searchBy: "fir", query: "", from: "", to: "" });
  const [searched, setSearched] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const { currentUser } = useAuth();
  const isDevAdmin =
    currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";

  async function deleteIifVi(firId: string, number: string) {
    if (!isDevAdmin) return;
    if (!window.confirm(`Developer Admin: delete saved IIF-VI record for ${number}?\n\nA 24-hour backup is kept and the action is logged.`)) return;
    try {
      const response = await fetch(
        `/api/dev-admin/prosecution?kind=iif-vi&firId=${encodeURIComponent(firId)}`,
        { method: "DELETE" }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Delete failed.");
      setNotice(`IIF-VI record for ${number} deleted. Backup kept for 24 hours.`);
      setReload(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Delete failed.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    request<{ firs: FirSummary[]; register: RegisterRow[] }>(panel === "register" ? `${endpoint}?register=1` : endpoint, { signal: controller.signal })
      .then(data => { setFirs(data.firs); setRegister(data.register); })
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); })
      .finally(() => { if (!controller.signal.aborted) setListLoading(false); });
    return () => controller.abort();
  }, [panel, reload]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function selectPanel(next: Panel) {
    if (next === panel || saving || opening || (dirty && !window.confirm("Leave this panel and discard unsaved changes?"))) return;
    setDirty(false);
    setError("");
    setNotice("");
    setListLoading(true);
    setPanel(next);
  }

  async function openFir(id: string, next?: Panel) {
    if (opening || saving || (dirty && !window.confirm("Open this FIR and discard unsaved changes?"))) return;
    setOpening(true);
    setError("");
    setNotice("");
    try {
      const result = await request<Details>(`${endpoint}?${new URLSearchParams({ firId: id })}`);
      setDetails(result);
      setEditorVersion(value => value + 1);
      setDirty(false);
      if (next) {
        setListLoading(true);
        setPanel(next);
      }
    } catch (error) {
      setError(message(error));
    } finally {
      setOpening(false);
    }
  }

  function closeFir() {
    if (opening || saving || (dirty && !window.confirm("Leave this case and discard unsaved changes?"))) return;
    setDetails(null);
    setDirty(false);
    setError("");
    setNotice("");
  }

  const source = panel === "register" ? register : firs;
  const text = appliedFilter.query.trim().toLowerCase();
  const filtered = source.filter(row => {
    const saved = "court" in row ? row as RegisterRow : undefined;
    const summary = row as FirSummary;
    const caseNo = saved?.caseNo || summary.caseNo || "";
    const court = saved?.court || summary.courtName || "";
    const matchesText = !text || (
      appliedFilter.searchBy === "case"
        ? [caseNo, court].some(v => v?.toLowerCase().includes(text))
        : [row.number, row.station, row.district, caseNo, court].some(v => v?.toLowerCase().includes(text))
    );
    return matchesText && (!appliedFilter.from || row.date >= appliedFilter.from) && (!appliedFilter.to || row.date <= appliedFilter.to);
  });
  const visibleRows = filtered.slice(0, 50);

  function applySearch() {
    setAppliedFilter({ searchBy, query, from, to });
    setSearched(true);
  }

  function clearSearch() {
    setQuery("");
    setFrom("");
    setTo("");
    setAppliedFilter({ searchBy, query: "", from: "", to: "" });
    setSearched(false);
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl space-y-5 overflow-x-clip p-2 text-slate-900 sm:p-6 lg:p-8">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <ClipboardList size={36} className="shrink-0 rounded-md bg-[#203c88] p-2 text-white" />
          <h1 className="min-w-0 break-words text-2xl font-bold text-[#203c88]">Court Case Disposal Form (IIF-VI)</h1>
        </div>
        {details && (
          <div className="flex shrink-0 items-center gap-2 ml-auto">
            <button type="button" className={`${buttonStyle} inline-flex items-center gap-1.5 whitespace-nowrap`} disabled={opening || saving} onClick={closeFir}>
              <ArrowLeft size={15} className="shrink-0" /><span>Back to Search</span>
            </button>
            <button type="button" className={`${buttonStyle} inline-flex items-center gap-1.5 whitespace-nowrap`} disabled={opening || saving} onClick={() => void openFir(details.fir.id)}>
              <RotateCw size={15} className="shrink-0" /><span>Reload Case</span>
            </button>
          </div>
        )}
      </header>
      <nav aria-label="IIF-VI panels" className="grid min-w-0 grid-cols-2 gap-2 border-b border-slate-200 pb-3 sm:flex sm:flex-wrap">
        {panels.map(({ id, label, icon: Icon }) => (
          <button type="button" key={id} aria-pressed={panel === id} disabled={opening || saving}
            className={`${panel === id ? primaryStyle : `inline-flex items-center gap-2 ${buttonStyle}`} w-full justify-center whitespace-nowrap sm:w-auto`} onClick={() => selectPanel(id)}>
            <Icon size={16} />{t(label)}
          </button>
        ))}
      </nav>
      {!details ? (
        <section aria-label={panel === "register" ? "Filter register" : "Find FIR"} className="min-w-0 w-full max-w-full space-y-3 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-700">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Select:</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="iif6SearchBy" checked={searchBy === "fir"} onChange={() => setSearchBy("fir")} />
              FIR / Petty Case No.
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="iif6SearchBy" checked={searchBy === "case"} onChange={() => setSearchBy("case")} />
              Court Case No.
            </label>
          </div>
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <label className="w-full min-w-0 sm:min-w-48 sm:flex-1 space-y-1 text-sm font-medium">
              <span className="flex items-center gap-2"><Search size={15} className="shrink-0" />{searchBy === "case" ? "Court Case No." : t(panel === "register" ? "Search register" : "FIR / Petty Case No.")}</span>
              <input className={inputStyle} value={query} onChange={event => setQuery(event.target.value)}
                onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); applySearch(); } }}
                placeholder={searchBy === "case" ? "Enter Court Case No. or Court Name" : "Enter FIR number, police station, or case no."} />
            </label>
            <label className="w-full min-w-0 sm:w-auto space-y-1 text-sm font-medium">Date From<DatePickerDDMMYYYY className={inputStyle} allowFutureDates placeholder="DD/MM/YYYY" value={from} onChange={event => setFrom(event.target.value)} /></label>
            <label className="w-full min-w-0 sm:w-auto space-y-1 text-sm font-medium">Date To<DatePickerDDMMYYYY className={inputStyle} allowFutureDates placeholder="DD/MM/YYYY" min={from || undefined} value={to} onChange={event => setTo(event.target.value)} /></label>
            <button type="button" className={primaryStyle} onClick={applySearch}><Search size={15} />Search</button>
            <button type="button" className={buttonStyle} onClick={clearSearch}>Clear</button>
          </div>
          {listLoading ? <p role="status" className="text-sm text-slate-600">Loading {panel === "register" ? "register" : "FIRs"}…</p> : panel === "register" ? (
            <DataTable columns={["S.No.", "FIR / Petty Case No.", "Court Case No.", "Police Station", "Court Name", "Hearings", "Final Form", "Judgment Date", "Disposal Type", "Updated", "Actions"]}
              empty="No saved IIF-VI records match the filters."
              rows={(visibleRows as RegisterRow[]).map((row, idx) => [
                idx + 1,
                row.number,
                row.caseNo ? (
                  <button key="case" type="button" className="font-semibold text-blue-800 hover:underline cursor-pointer" disabled={opening}
                    onClick={() => void openFir(row.id)}>
                    {row.caseNo}
                  </button>
                ) : "—",
                row.station, row.court || "—", String(row.hearingCount), row.finalSaved ? "Filed" : "Pending",
                displayDate(row.judgmentDate), row.outcome || "—", displayDate(row.updatedAt),
                <span key="actions" className="flex flex-wrap gap-2">
                  <button type="button" className={buttonStyle} disabled={opening}
                    onClick={() => void openFir(row.id, row.finalSaved ? undefined : row.hearingCount ? "trial" : "assign")}>
                    {row.finalSaved ? "View Details" : "Open"}
                  </button>
                  {isDevAdmin && (
                    <button type="button" className="rounded-md border border-rose-300 bg-rose-50 px-3 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-100" onClick={() => void deleteIifVi(row.id, row.number)}>
                      Delete
                    </button>
                  )}
                </span>,
              ])} />
          ) : !searched ? null : (
            <div className="min-w-0 space-y-2">
              <DataTable
                columns={["S.No.", "FIR / Petty Case No.", "FIR Date", "Police Station", "District", "Court Case No.", "Court Name", "Action"]}
                empty="No matching FIRs found."
                rows={(visibleRows as FirSummary[]).map((row, idx) => [
                  idx + 1,
                  <button key="fir" type="button" className="font-semibold text-blue-800 hover:underline cursor-pointer" disabled={opening || saving}
                    onClick={() => void openFir(row.id)}>
                    {row.number}
                  </button>,
                  displayDate(row.date),
                  row.station,
                  row.district,
                  row.caseNo ? (
                    <button key="case" type="button" className="font-semibold text-blue-800 hover:underline cursor-pointer" disabled={opening || saving}
                      onClick={() => void openFir(row.id)}>
                      {row.caseNo}
                    </button>
                  ) : "—",
                  row.courtName || "—",
                  <button key="open" type="button" className={buttonStyle} disabled={opening || saving}
                    onClick={() => void openFir(row.id)}>
                    Select
                  </button>,
                ])}
              />
              {filtered.length > 50 && (
                <p className="text-xs text-slate-500">Showing first 50 of {filtered.length} matching FIRs — refine your search above to narrow down.</p>
              )}
            </div>
          )}
        </section>
      ) : (
        <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="truncate text-base sm:text-lg font-bold text-slate-800">
            Selected Case: <span className="text-[#203c88]">{details.fir.number}</span>
          </div>
          <div className="truncate text-sm sm:text-base font-medium text-slate-600">
            {details.fir.station}, {details.fir.district}
          </div>
        </div>
      )}
      {opening && <p role="status" className="text-sm text-slate-600">Opening case details…</p>}
      {error && <div role="alert" className="flex items-center gap-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
        {error}<button type="button" className={buttonStyle} onClick={() => { setError(""); setListLoading(true); setReload(value => value + 1); }}>Reload list</button>
      </div>}
      {notice && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">{notice}</p>}
      {panel === "register" && details && (
        <IifViFinalForm
          key={`view-${details.fir.id}-${editorVersion}`}
          endpoint={endpoint}
          fir={details.fir}
          record={details.record}
          readOnly={true}
          saving={saving || opening}
          setSaving={setSaving}
          setDirty={setDirty}
          onSaved={record => setDetails({ ...details, record })}
          onSwitchToEdit={() => setPanel("final")}
        />
      )}
      {panel === "final" && details && (
        <IifViFinalForm
          key={`final-${details.fir.id}-${editorVersion}`}
          endpoint={endpoint}
          fir={details.fir}
          record={details.record}
          readOnly={false}
          saving={saving || opening}
          setSaving={setSaving}
          setDirty={setDirty}
          onSaved={record => {
            setDetails({ ...details, record });
            setNotice(`Court Disposal Form saved for ${details.fir.number}.`);
            setReload(v => v + 1);
          }}
          onGoToAssign={() => setPanel("assign")}
          onReturnToSearch={() => {
            setDetails(null);
            setNotice("");
          }}
        />
      )}
      {(panel === "assign" || panel === "trial") && details && (
        <Editor key={`${details.fir.id}-${panel}-${editorVersion}`} stage={panel} details={details} setDirty={setDirty} saving={saving || opening} setSaving={setSaving}
          onSave={(record, label) => { setDetails({ ...details, record }); setNotice(`${label} saved for ${details.fir.number}.`); }} />
      )}
    </main>
  );
}
