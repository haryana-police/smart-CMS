"use client";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";

import { useLanguage } from "@/context/LanguageContext";

import { useEffect, useId, useState, type FormEvent, type ReactNode } from "react";
import { ClipboardList, FileCheck2, ListFilter, Printer, Save, Search, Upload, X } from "lucide-react";
import {
  appealFields, fileFormats, fileSubtypesByType, fileTypes, identityFields, maxFileSize, maxTotalSize, outcomeFields,
  type AccusedOutcome, type Appeal, type AppealAttachment, type AppealCase, type AppealableFir, type AppealField,
  type AppealRegisterRow, type Values,
} from "@/lib/iifVii";
import { ComboboxControl, DataTable, SelectControl, buttonStyle, displayDate, inputStyle, message, primaryStyle, request } from "./CourtFormControls";
import { useAuth } from "@/context/AuthContext";

const endpoint = "/api/prosecution/iif-vii";
const addressColumns = ["S.No.", "Address Type", "Address", "District", "State", "Country"];
const compensationColumns = ["Payable By", "Payable To", "Amount (₹)"];
const actColumns = ["Act", "Sections"];
const periodLabels = new Set([
  "Imprisonment Period (Years)", "Imprisonment Period (Months)", "Imprisonment Period (Days)",
  "Bond Period (Years)", "Bond Period (Months)", "Bond Period (Days)",
]);
type Details = { fir: AppealCase; appeals: Appeal[] };

function Section({ title, children, required }: { title: string; children: ReactNode; required?: boolean }) {
  const { t } = useLanguage();
  return (
    <section className="min-w-0 space-y-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="font-semibold text-slate-900">{t(title)}{required && <span className="ml-1 text-red-700">*</span>}</h2>
      {children}
    </section>
  );
}

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-lg border border-slate-300 bg-white shadow-xl ${wide ? "max-w-5xl" : "max-w-2xl"}`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-[#203c88] px-4 py-3 text-white">
          <h3 className="text-base font-semibold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close modal" className="rounded p-1 hover:bg-white/15"><X size={18} /></button>
        </div>
        <div className="space-y-4 p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}

function PeriodGroup({ title, prefix, values, change, disabled }: {
  title: string; prefix: string; values: Values; change: (label: string, value: string) => void; disabled?: boolean;
}) {
  return (
    <div className="space-y-1 text-sm font-medium text-slate-700">
      <span>{title}</span>
      <div className="grid grid-cols-3 gap-2">
        {(["Years", "Months", "Days"] as const).map(unit => {
          const label = `${prefix} (${unit})`;
          return (
            <label key={unit} className="block space-y-0.5 text-xs text-slate-600">
              <span>{unit === "Years" ? "Year" : unit === "Months" ? "Month" : "Day"}</span>
              <input type="number" min={0} disabled={disabled} className={inputStyle} value={values[label] || ""}
                onChange={event => change(label, event.target.value)} />
            </label>
          );
        })}
      </div>
    </div>
  );
}

function Fields({ schema, values, change, disabled }: {
  schema: AppealField[]; values: Values; change: (label: string, value: string) => void; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const prefix = useId();
  return (
    <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {schema.map(({ label, displayLabel, required, kind, options, custom }, i) => {
        const id = `${prefix}-${i}`;
        const title = <>{t(displayLabel || label)}{required && <span className="ml-1 text-red-700">*</span>}</>;
        const value = values[label] || "";
        const props = { id, value, disabled, className: inputStyle, "aria-required": required };
        if (kind === "radio") return (
          <fieldset key={label} disabled={disabled} className="min-w-0 space-y-2 text-sm font-medium text-slate-700">
            <legend>{title}</legend>
            <div className="flex flex-wrap gap-4">
              {options?.map(option => <label key={option} className="flex items-center gap-2">
                <input type="radio" name={id} value={option} checked={value === option} onChange={() => change(label, option)} />{t(option)}
              </label>)}
            </div>
          </fieldset>
        );
        return (
          <label key={label} htmlFor={id} className={`block min-w-0 space-y-1 text-base sm:text-[15px] font-medium text-slate-700 ${kind === "area" ? "sm:col-span-2" : ""}`}>
            <span>{title}</span>
            {options && !custom ? (
              <SelectControl
                id={id}
                value={value}
                disabled={disabled}
                required={required}
                placeholder={t("Select")}
                options={options.map((option) => ({ value: option, label: t(option) }))}
                onChange={(nextVal) => change(label, nextVal)}
              />
            ) : kind === "area" ? <textarea {...props} rows={3} maxLength={4000} onChange={event => change(label, event.target.value)} /> : options && !kind ? (
              <ComboboxControl
                id={id}
                value={value}
                disabled={disabled}
                required={required}
                options={options}
                onChange={(nextVal) => change(label, nextVal)}
              />
            ) : (
              <input {...props} type={kind || "text"} maxLength={kind ? undefined : 4000}
                min={kind === "number" ? 0 : undefined} step={label.endsWith("(₹)") ? "0.01" : undefined}
                onChange={event => change(label, event.target.value)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

function EditableRows({ title, columns, rows, change, disabled }: {
  title: string; columns: string[]; rows: Values[]; change: (rows: Values[]) => void; disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      <DataTable columns={disabled ? ["S.No.", ...columns] : ["S.No.", ...columns, "Remove"]} empty="No rows added."
        rows={rows.map((row, index) => {
          const cells: ReactNode[] = [
            index + 1,
            ...columns.map(column => disabled ? (row[column] || "—") : (
              <input key={column} className={inputStyle} aria-label={`${title} row ${index + 1} ${column}`}
                value={row[column] || ""} type={column.endsWith("(₹)") ? "number" : "text"} min={column.endsWith("(₹)") ? 0 : undefined}
                step={column.endsWith("(₹)") ? "0.01" : undefined} onChange={event => {
                  const value = event.target.value;
                  change(rows.map((item, i) => i === index ? { ...item, [column]: value } : item));
                }} />
            )),
          ];
          if (!disabled) {
            cells.push(<button type="button" key="remove" className={buttonStyle} onClick={() => change(rows.filter((_, i) => index !== i))}>Remove</button>);
          }
          return cells;
        })} />
      {!disabled && <button type="button" className={buttonStyle} disabled={rows.length >= 100} onClick={() => change([...rows, {}])}>Add row</button>}
    </div>
  );
}

function Attachments({ files, change, firId, appealId, readOnly }: {
  files: AppealAttachment[]; change: (files: AppealAttachment[]) => void; firId: string; appealId?: string; readOnly?: boolean;
}) {
  const [fileType, setFileType] = useState("");
  const [subtype, setSubtype] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  async function add() {
    if (!file || !fileType || !subtype.trim()) {
      setError("Select a file type and subtype, and choose a file.");
      return;
    }
    if (!file.size || file.size > maxFileSize || file.name.length > 240 || !fileFormats.includes(file.name.split(".").at(-1)?.toLowerCase() || "")) {
      setError("Choose a supported file up to 1,024 KB.");
      return;
    }
    if (files.reduce((total, item) => total + item.size, file.size) > maxTotalSize) {
      setError("Attachments exceed 5,012 KB in total.");
      return;
    }
    setAdding(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const chunks: string[] = [];
      for (let i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
      change([...files, { id: crypto.randomUUID(), name: file.name, size: file.size, fileType, subtype: subtype.trim(), description, data: btoa(chunks.join("")) }]);
      setFileKey(key => key + 1);
      setFile(null);
      setFileType("");
      setSubtype("");
      setDescription("");
      setError("");
    } catch (error) {
      setError(message(error));
    } finally {
      setAdding(false);
    }
  }

  function closeModal() {
    if ((file || description) && !window.confirm("Do you want to close?")) return;
    setModalOpen(false);
    setError("");
  }

  const subtypeOptions = fileType ? fileSubtypesByType[fileType] : undefined;

  return (
    <Section title="File Upload" required={!readOnly}>
      {!readOnly && (
        <button type="button" className={buttonStyle} onClick={() => setModalOpen(true)} disabled={adding}>
          <Upload size={15} className="mr-1.5 inline" />File Upload
        </button>
      )}
      {modalOpen && !readOnly && (
        <Modal title="File Upload" onClose={closeModal}>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
            <p><strong>Allowed File Type:</strong> {fileFormats.join(", ")}</p>
            <p><strong>Individual File Size:</strong> 1024 KB &nbsp;|&nbsp; <strong>Total File Size:</strong> 5012 KB</p>
          </div>
          <fieldset disabled={adding} className="min-w-0 space-y-3">
            <Fields schema={[
              { label: "File Type", options: fileTypes, required: true },
              { label: "File Sub Type", options: subtypeOptions, custom: !subtypeOptions, required: true },
            ]} values={{ "File Type": fileType, "File Sub Type": subtype }}
              change={(label, value) => {
                if (label === "File Type") { setFileType(value); setSubtype(""); } else setSubtype(value);
              }} />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium">File Upload <span className="text-red-700">*</span>
                <input key={fileKey} type="file" accept={fileFormats.map(format => "." + format).join(",")} className={inputStyle}
                  onChange={event => setFile(event.target.files?.[0] || null)} />
              </label>
              <label className="space-y-1 text-sm font-medium">File Description
                <input className={inputStyle} value={description} maxLength={100} onChange={event => setDescription(event.target.value)} />
                <span className="text-xs text-slate-500">Character Remaining: {100 - description.length}</span>
              </label>
            </div>
            {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button type="button" className={primaryStyle} onClick={() => void add()}>{adding ? "Uploading…" : "Upload"}</button>
              <button type="button" className={buttonStyle} onClick={closeModal}>Close</button>
            </div>
          </fieldset>
          <DataTable columns={["S.No.", "File Name", "File Type", "File Sub Type", "File Description", "Delete"]} empty="No files uploaded yet."
            rows={files.map((item, idx) => [
              idx + 1, item.name, item.fileType, item.subtype, item.description,
              <button type="button" key="remove" className={buttonStyle} disabled={adding} onClick={() => change(files.filter(f => f.id !== item.id))}>Delete</button>,
            ])} />
        </Modal>
      )}
      <DataTable columns={readOnly ? ["S.No.", "File Name", "File Type", "File Sub Type", "File Description"] : ["S.No.", "File Name", "File Type", "File Sub Type", "File Description", "Delete"]}
        empty="No files attached."
        rows={files.map((item, idx) => {
          const row: ReactNode[] = [
            idx + 1,
            appealId && !item.data ? <a key="file" className="text-blue-800 underline"
              href={`${endpoint}?${new URLSearchParams({ firId, appealId, attachment: item.id })}`}>{item.name}</a> : item.name,
            item.fileType, item.subtype, item.description,
          ];
          if (!readOnly) {
            row.push(<button type="button" key="remove" className={buttonStyle} disabled={adding} onClick={() => change(files.filter(f => f.id !== item.id))}>Delete</button>);
          }
          return row;
        })} />
    </Section>
  );
}

function AccusedDetails({ fir, outcomes, change, readOnly }: {
  fir: AppealCase; outcomes: AccusedOutcome[]; change: (rows: AccusedOutcome[]) => void; readOnly?: boolean;
}) {
  const [selected, setSelected] = useState("");
  const [draft, setDraft] = useState<AccusedOutcome | null>(null);
  const [savedBanner, setSavedBanner] = useState("");
  const [modalError, setModalError] = useState("");
  const people = [...fir.accused, ...outcomes.filter(row => !fir.accused.some(person => person.id === row.personId)).map(row => ({
    id: row.personId, name: row.values["First Name"] || "Previously recorded accused",
    relativeName: row.values["Relative’s Name"] || "", relation: row.values["Relationship Type"] || "",
    currentAddress: "", permanentAddress: "", district: fir.district || "", state: "HARYANA", country: "INDIA",
  }))];
  const person = people.find(p => p.id === selected);
  const selectName = useId();
  const baseOutcomeFields = outcomeFields.filter(field => !periodLabels.has(field.label));

  function openModal(id: string) {
    setSelected(id);
    setSavedBanner("");
    setModalError("");
    const existing = outcomes.find(row => row.personId === id);
    if (existing) {
      setDraft(structuredClone(existing));
      return;
    }
    const found = people.find(p => p.id === id);
    if (!found) return;
    setDraft({
      personId: id,
      values: {
        "First Name": found.name,
        "Relationship Type": found.relation,
        "Relative’s Name": found.relativeName,
        "UID / Other Identification": ("uid" in found ? found.uid : "") || "",
        NPR: ("npr" in found ? found.npr : "") || "",
        "Nature of Disposal": fir.decisionType || "",
        "Public Prosecutor’s Name": fir.publicProsecutor || "",
      },
      compensation: [],
      acts: fir.acts.filter(row => row.Sections),
    });
  }

  function saveModal() {
    if (!draft) return;
    setModalError("");
    for (const field of [...identityFields, ...baseOutcomeFields]) {
      if (field.required && !(draft.values[field.label] || "").trim()) {
        setModalError(`Enter ${field.displayLabel || field.label}.`);
        return;
      }
    }
    if (!window.confirm("Are you sure you want to Save this Record?")) return;
    const exists = outcomes.some(row => row.personId === draft.personId);
    change(exists ? outcomes.map(row => row.personId === draft.personId ? draft : row) : [...outcomes, draft]);
    setSavedBanner("Details have been submitted successfully (details submitted will be unmodifiable after final appeal submission).");
    setSelected("");
    setDraft(null);
  }

  function closeModal() {
    setModalError("");
    setSelected("");
    setDraft(null);
  }

  return (
    <Section title="Result of Appeal Detail">
      {savedBanner && <p role="status" className="rounded-md bg-green-50 p-3 text-sm text-green-900">{savedBanner}</p>}
      <DataTable columns={["S.No.", "Select", "Accused Name", "Relation Type", "Relative Name", "Present Address", "Permanent Address", "Result of Appeal"]}
        empty="No accused are linked to this FIR."
        rows={people.map((p, index) => [
          index + 1,
          <input key="select" type="radio" aria-label={`View or edit appeal outcome for ${p.name}`} name={selectName} checked={selected === p.id}
            onChange={() => openModal(p.id)} />,
          p.name, p.relation, p.relativeName, p.currentAddress, p.permanentAddress,
          outcomes.find(row => row.personId === p.id)?.values["Appeal Outcome"],
        ])} />
      {person && draft && (
        <Modal title="Appeal Details" onClose={closeModal} wide>
          <div className="space-y-4">
            <h4 className="text-sm font-semibold text-slate-800 border-b border-slate-200 pb-1">Accused Name and Address</h4>
            <Fields schema={identityFields} values={draft.values} disabled={readOnly}
              change={(label, value) => setDraft({ ...draft, values: { ...draft.values, [label]: value } })} />
            <DataTable columns={addressColumns} empty="No addresses on the FIR."
              rows={[
                [1, "Residential Present Address", person.currentAddress, person.district || "", person.state || "HARYANA", person.country || "INDIA"],
                [2, "Residential Permanent Address", person.permanentAddress, person.district || "", person.state || "HARYANA", person.country || "INDIA"],
              ]} />
            <h4 className="text-sm font-semibold text-slate-800 border-b border-slate-200 pb-1">Disposal &amp; Punishment Details</h4>
            <Fields schema={baseOutcomeFields} values={draft.values} disabled={readOnly}
              change={(label, value) => setDraft({ ...draft, values: { ...draft.values, [label]: value } })} />
            <div className="grid gap-4 sm:grid-cols-2">
              <PeriodGroup title="Period of Detention/Care" prefix="Imprisonment Period" values={draft.values} disabled={readOnly}
                change={(label, value) => setDraft({ ...draft, values: { ...draft.values, [label]: value } })} />
              <PeriodGroup title="Period of Bond" prefix="Bond Period" values={draft.values} disabled={readOnly}
                change={(label, value) => setDraft({ ...draft, values: { ...draft.values, [label]: value } })} />
            </div>
            <EditableRows title="Compensation Details" columns={compensationColumns} rows={draft.compensation} disabled={readOnly}
              change={compensation => setDraft({ ...draft, compensation })} />
            <EditableRows title="Acts & Section" columns={actColumns} rows={draft.acts} disabled={readOnly}
              change={acts => setDraft({ ...draft, acts })} />
            {modalError && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{modalError}</p>}
            <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-3">
              {!readOnly && outcomes.some(row => row.personId === person.id) ? (
                <button type="button" className={buttonStyle} onClick={() => {
                  change(outcomes.filter(row => row.personId !== person.id));
                  closeModal();
                }}>Remove outcome</button>
              ) : <span />}
              <div className="flex gap-2">
                {!readOnly && <button type="button" className={primaryStyle} onClick={saveModal}>Save</button>}
                <button type="button" className={buttonStyle} onClick={closeModal}>Close</button>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </Section>
  );
}

function AppealEditor({ fir, initial, readOnly, dirty, busy, saved, onClose }: {
  fir: AppealCase; initial?: Appeal; readOnly?: boolean; dirty: (dirty: boolean) => void;
  busy: (saving: boolean) => void; saved: (appeal: Appeal) => void; onClose: () => void;
}) {
  const [record, setRecord] = useState(initial);
  const [values, setValues] = useState<Values>(() => initial?.values || {
    "Court Case No.": fir.caseNo || "",
    "Court Name": fir.court || "",
    "Court Type": fir.courtType || "",
    "Appellant Party": "State",
    "Judgment Date": fir.decisionDate ? fir.decisionDate.slice(0, 10) : "",
    "Judge’s Name": fir.judgeName || "",
    "Court Strictures": fir.courtStrictures || "",
  });
  const [accused, setAccused] = useState<AccusedOutcome[]>(initial?.accused || []);
  const [attachments, setAttachments] = useState<AppealAttachment[]>(initial?.attachments || []);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const locked = Boolean(readOnly || record?.submitted);

  async function saveAppeal(isSubmit: boolean) {
    if (saving || locked) return;
    setError("");
    for (const field of [{ label: "Court Case No.", required: true }, ...appealFields]) {
      if (field.required && !(values[field.label] || "").trim()) {
        setError(`Enter ${field.label}.`);
        return;
      }
    }
    if (!accused.length) {
      setError("Save Result of Appeal Detail for at least one accused before saving.");
      return;
    }
    if (!attachments.length) {
      setError("Upload at least one file before saving.");
      return;
    }
    if (isSubmit && !window.confirm("Are you sure you want to save this appeal?")) return;
    setSaving(true);
    busy(true);
    try {
      const { appeal } = await request<{ appeal: Appeal }>(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firId: fir.id, id: record?.id, revision: record?.revision, submitted: isSubmit, values, accused, attachments }),
      });
      setRecord(appeal);
      setValues(appeal.values);
      setAccused(appeal.accused);
      setAttachments(appeal.attachments);
      dirty(false);
      saved(appeal);
    } catch (error) {
      setError(message(error));
    } finally {
      setSaving(false);
      busy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveAppeal(true);
  }

  function clearForm() {
    if (!window.confirm("Clear all entered appeal details?")) return;
    setValues({
      "Court Case No.": fir.caseNo || "",
      "Court Name": fir.court || "",
      "Court Type": fir.courtType || "",
      "Appellant Party": "State",
      "Judgment Date": fir.decisionDate ? fir.decisionDate.slice(0, 10) : "",
      "Judge’s Name": fir.judgeName || "",
      "Court Strictures": fir.courtStrictures || "",
    });
    setAccused([]);
    setAttachments([]);
    dirty(false);
  }

  const header = [
    ["FIR / Petty Case No.", fir.number], ["Disposal Date", displayDate(fir.decisionDate)], ["Disposal Type", fir.decisionType],
    ["Charge Sheet No.", fir.chargeSheet], ["Court Case No.", values["Court Case No."]], ["Charge Sheet Date", displayDate(fir.chargeSheetDate)],
  ];

  return (
    <form onSubmit={submit} className="min-w-0">
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Haryana Police · CCTNS</p>
            <h2 className="text-lg font-bold text-slate-900">Result of Appeal Form (IIF-VII)</h2>
          </div>
          <div className="text-right text-xs text-slate-700">
            {record?.requestNo && <p><strong>Request No.:</strong> {record.requestNo}</p>}
            <p><strong>FIR No.:</strong> {fir.number}</p>
            <p><strong>Police Station:</strong> {fir.station}</p>
          </div>
        </div>
      </div>
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <Section title="Case Information">
          <dl className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {header.map(([label, value]) => <div key={label} className="min-w-0 rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <dt className="text-sm font-semibold text-slate-600">{label}</dt>
              <dd className="mt-1 break-words text-base font-semibold text-[#203c88]">{value || "—"}</dd>
            </div>)}
          </dl>
        </Section>
        <Section title="Appeal Details">
          <Fields schema={[{ label: "Court Case No.", required: true }, ...appealFields]} values={values} disabled={locked}
            change={(label, value) => { setValues(current => ({ ...current, [label]: value })); dirty(true); }} />
        </Section>
        <Attachments firId={fir.id} appealId={record?.id} files={attachments} readOnly={locked}
          change={files => { setAttachments(files); dirty(true); }} />
        <AccusedDetails fir={fir} outcomes={accused} readOnly={locked}
          change={rows => { setAccused(rows); dirty(true); }} />
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <div className="flex flex-wrap items-center gap-3 print:hidden">
          {!locked && (
            <>
              <button type="submit" className={primaryStyle}><Save size={16} />{saving ? "Submitting…" : "Submit"}</button>
              <button type="button" className={buttonStyle} onClick={() => void saveAppeal(false)}>{saving ? "Saving…" : "Save Draft"}</button>
              <button type="button" className={buttonStyle} onClick={clearForm}>Clear</button>
            </>
          )}
          {locked && (
            <button type="button" className={primaryStyle} onClick={() => window.print()}><Printer size={16} />Print</button>
          )}
          <button type="button" className={buttonStyle} onClick={onClose}>Close</button>
        </div>
      </fieldset>
    </form>
  );
}

export function IifViiWorkspace() {
  const { t } = useLanguage();
  const [panel, setPanel] = useState<"add" | "view">("add");
  const [firs, setFirs] = useState<AppealableFir[]>([]);
  const [register, setRegister] = useState<AppealRegisterRow[]>([]);
  const [details, setDetails] = useState<Details | null>(null);
  const [appeal, setAppeal] = useState<Appeal>();
  const [editorKey, setEditorKey] = useState(0);
  const [caseKind, setCaseKind] = useState<"FIR" | "Petty Case">("FIR");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [appliedFilter, setAppliedFilter] = useState<{ caseKind: "FIR" | "Petty Case"; query: string; from: string; to: string }>({ caseKind: "FIR", query: "", from: "", to: "" });
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const { currentUser } = useAuth();
  const isDevAdmin =
    currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";

  async function deleteAppeal(firId: string, appealId: string, appealNo: string) {
    if (!isDevAdmin) return;
    if (!window.confirm(`Developer Admin: delete appeal ${appealNo}?\n\nA 24-hour backup is kept and the action is logged.`)) return;
    try {
      const response = await fetch(
        `/api/dev-admin/prosecution?kind=iif-vii&firId=${encodeURIComponent(firId)}&appealId=${encodeURIComponent(appealId)}`,
        { method: "DELETE" }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Delete failed.");
      setNotice(`Appeal ${appealNo} deleted. Backup kept for 24 hours.`);
      setReload(value => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Delete failed.");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const load = panel === "view"
      ? request<{ register: AppealRegisterRow[] }>(endpoint + "?register=1", options).then(result => setRegister(result.register))
      : request<{ firs: AppealableFir[] }>(endpoint, options).then(result => setFirs(result.firs));
    load.catch(error => { if (!controller.signal.aborted) setError(message(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [panel, reload]);

  useEffect(() => {
    if (!dirty) return;
    const handle = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", handle);
    return () => window.removeEventListener("beforeunload", handle);
  }, [dirty]);

  function switchPanel(next: "add" | "view") {
    if (next === panel || (dirty && !window.confirm("Discard unsaved changes and switch panels?"))) return;
    setDirty(false);
    setNotice("");
    setError("");
    setDetails(null);
    setAppeal(undefined);
    setLoading(true);
    setPanel(next);
  }

  async function open(firId: string, appealId?: string) {
    if (dirty && !window.confirm("Discard unsaved changes and open another appeal?")) return;
    setOpening(true);
    setError("");
    setNotice("");
    try {
      const result = await request<Details>(`${endpoint}?${new URLSearchParams({ firId })}`);
      const record = appealId ? result.appeals.find(item => item.id === appealId) : undefined;
      if (appealId && !record) throw new Error("Appeal not found.");
      setDetails(result);
      setAppeal(record);
      setEditorKey(key => key + 1);
      setDirty(false);
    } catch (error) {
      setError(message(error));
    } finally {
      setOpening(false);
    }
  }

  function applySearch() {
    setError("");
    const trimmed = query.trim();
    setQuery(trimmed);
    setAppliedFilter({ caseKind, query: trimmed, from, to });
    setSearched(true);
  }

  function clearFilters() {
    setCaseKind("FIR");
    setQuery("");
    setFrom("");
    setTo("");
    setAppliedFilter({ caseKind: "FIR", query: "", from: "", to: "" });
    setSearched(false);
  }

  function matches(
    row: AppealableFir,
    filter: { caseKind: "FIR" | "Petty Case"; query: string; from: string; to: string },
    extra: string[] = []
  ) {
    const kindMatches = (row.caseKind || "FIR") === filter.caseKind;
    const text = filter.query.trim().toLowerCase();
    const textMatches = !text || [row.number, row.caseNo, row.station, row.district, ...extra].some(value => (value || "").toLowerCase().includes(text));
    const rowDate = (row.date || "").slice(0, 10);
    const dateMatches = (!filter.from || rowDate >= filter.from) && (!filter.to || rowDate <= filter.to);
    return kindMatches && textMatches && dateMatches;
  }

  const filteredRegister = panel === "view" ? register.filter(row => matches(row, { caseKind, query, from, to }, [row.appealNo, row.court, row.appealType, ...row.outcomes])) : [];
  const filteredFirs = panel === "add" && searched ? firs.filter(row => matches(row, appliedFilter)) : [];

  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl space-y-5 overflow-x-clip p-2 text-slate-900 sm:p-6 lg:p-8">
      <header className="flex min-w-0 items-center gap-3 border-b border-slate-200 pb-4 print:hidden">
        <ClipboardList size={36} className="shrink-0 rounded-md bg-[#203c88] p-2 text-white" />
        <div className="min-w-0">
          <h1 className="break-words text-2xl font-bold text-[#203c88]">Result of Appeal Form (IIF-VII)</h1>
          <p className="break-words text-sm text-slate-500">
            Prosecution &gt; Result of Appeal Form (IIF-VII) &gt; {panel === "add" ? "Add Result of Appeal Details" : "Search & View Result of Appeal Details"}
          </p>
        </div>
      </header>
      <nav aria-label="IIF-VII panels" className="grid min-w-0 grid-cols-2 gap-2 border-b border-slate-200 pb-3 sm:flex sm:flex-wrap print:hidden">
        <button type="button" aria-pressed={panel === "add"} disabled={opening || saving}
          className={`${panel === "add" ? primaryStyle : buttonStyle} inline-flex w-full min-w-0 items-center justify-center gap-1.5 !px-2.5 !text-xs sm:!px-4 sm:!text-[15px] sm:w-auto text-center leading-tight`} onClick={() => switchPanel("add")}>
          <FileCheck2 size={15} className="shrink-0" /><span>Add Result of Appeal Details</span>
        </button>
        <button type="button" aria-pressed={panel === "view"} disabled={opening || saving}
          className={`${panel === "view" ? primaryStyle : buttonStyle} inline-flex w-full min-w-0 items-center justify-center gap-1.5 !px-2.5 !text-xs sm:!px-3 sm:!text-[15px] sm:w-auto text-center leading-tight`} onClick={() => switchPanel("view")}>
          <ListFilter size={15} className="shrink-0" /><span>{t("Search & View")}</span>
        </button>
      </nav>
      {!details && (
        <Section title={panel === "view" ? "Search & View Result of Appeal Details" : "Add Result of Appeal Details"}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-6 text-sm font-medium text-slate-700">
              <span>Select <span className="text-red-700">*</span></span>
              {(["FIR", "Petty Case"] as const).map(kind => (
                <label key={kind} className="flex items-center gap-2">
                  <input type="radio" name="caseKind" checked={caseKind === kind} onChange={() => setCaseKind(kind)} />
                  {kind}
                </label>
              ))}
            </div>
            <div className="flex min-w-0 flex-wrap items-end gap-3">
              <label className="w-full min-w-0 sm:min-w-48 sm:flex-1 space-y-1 text-sm font-medium">
                <span className="flex items-center gap-2"><Search size={15} className="shrink-0" />FIR / Petty Case No.</span>
                <input className={inputStyle} value={query} onChange={event => setQuery(event.target.value)}
                  onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); applySearch(); } }}
                  placeholder={panel === "view" ? "FIR / Petty Case No., appeal no., or court" : "FIR / Petty Case No., court case no., or police station"} />
              </label>
              <label className="w-full min-w-0 sm:w-auto space-y-1 text-sm font-medium">Date Range From<DatePickerDDMMYYYY className={inputStyle} allowFutureDates placeholder="DD/MM/YYYY" value={from} onChange={event => setFrom(event.target.value)} /></label>
              <label className="w-full min-w-0 sm:w-auto space-y-1 text-sm font-medium">To<DatePickerDDMMYYYY className={inputStyle} allowFutureDates placeholder="DD/MM/YYYY" min={from || undefined} value={to} onChange={event => setTo(event.target.value)} /></label>
              <button type="button" className={primaryStyle} onClick={applySearch}><Search size={15} />Search</button>
              <button type="button" className={buttonStyle} onClick={clearFilters}>Clear</button>
            </div>
          </div>
          {loading ? <p role="status" className="text-sm text-slate-600">Loading…</p> : panel === "view" ? (
            <div className="min-w-0 space-y-2">
              <DataTable columns={["S.No.", "FIR / Petty Case No.", "Court Case No.", "Registration Date", "Case Type", "Disposal Type", "Disposal Date", "Result of Appeal", "Appeal No."]}
                empty="No Record Found"
                rows={filteredRegister.slice(0, 50).map((row, index) => [
                  index + 1, row.number, row.caseNo, displayDate(row.date), row.caseType, row.disposalType || "—",
                  displayDate(row.disposalDate || ""), row.outcomes.join(", "),
                  <span key="actions" className="inline-flex flex-wrap items-center gap-2">
                    <button type="button" className="font-semibold text-blue-800 underline hover:text-blue-950" disabled={opening}
                      onClick={() => void open(row.id, row.appealId)}>{row.appealNo || "View"}</button>
                    {isDevAdmin && (
                      <button type="button" className="rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        onClick={() => void deleteAppeal(row.id, row.appealId, row.appealNo)}>
                        Delete
                      </button>
                    )}
                  </span>,
                ])} />
              {filteredRegister.length > 50 && (
                <p className="text-xs text-slate-500">Showing first 50 of {filteredRegister.length} matching records — refine your search above to narrow down.</p>
              )}
            </div>
          ) : !searched ? null : (
            <div className="min-w-0 space-y-2">
              <DataTable columns={["S.No.", "FIR / Petty Case No.", "Court Case No.", "Registration Date", "Case Type", "Police Station", "Action"]}
                empty="No Record Found"
                rows={filteredFirs.slice(0, 50).map((row, index) => [
                  index + 1, row.number,
                  row.caseNo ? <button key="case" type="button" className="font-semibold text-blue-800 underline hover:text-blue-950"
                    disabled={opening || saving} onClick={() => void open(row.id)}>{row.caseNo}</button> : "—",
                  displayDate(row.date), row.caseType, row.station,
                  <button key="open" type="button" className={buttonStyle} disabled={opening || saving} onClick={() => void open(row.id)}>{t("Open FIR")}</button>,
                ])} />
              {filteredFirs.length > 50 && (
                <p className="text-xs text-slate-500">Showing first 50 of {filteredFirs.length} matching FIRs — refine your search above to narrow down.</p>
              )}
            </div>
          )}
        </Section>
      )}
      {error && <div role="alert" className="flex items-center gap-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
        {error}<button type="button" className={buttonStyle} onClick={() => { setError(""); setLoading(true); setReload(value => value + 1); }}>Reload list</button>
      </div>}
      {opening && <p role="status" className="text-sm">Opening record…</p>}
      {notice && <p role="status" className="rounded-md border border-green-300 bg-green-50 p-4 text-sm font-medium text-green-900">{notice}</p>}
      {details && (
        <fieldset disabled={opening || saving} className="min-w-0 space-y-4">
          {panel === "add" && details.appeals.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 print:hidden">
              <div className="min-w-0 flex-1 max-w-xl space-y-1 text-sm font-medium">
                <span>Appeals for {details.fir.number}</span>
                <SelectControl
                  value={appeal?.id || ""}
                  placeholder="New Appeal"
                  options={details.appeals.map((row) => ({
                    value: row.id,
                    label: `${row.values["Appeal No."]} · ${displayDate(row.values["Appeal Date"])} ${row.submitted ? `(Submitted${row.requestNo ? ` - ${row.requestNo}` : ""})` : "(Draft)"}`,
                  }))}
                  onChange={(nextVal) => {
                    if (dirty && !window.confirm("Discard unsaved changes and switch appeals?")) return;
                    setAppeal(details.appeals.find((row) => row.id === nextVal));
                    setEditorKey((key) => key + 1);
                    setDirty(false);
                    setNotice("");
                  }}
                />
              </div>
            </div>
          )}
          <AppealEditor key={editorKey} fir={details.fir} initial={appeal} readOnly={panel === "view"} dirty={setDirty} busy={setSaving}
            onClose={() => {
              if (dirty && !window.confirm("Discard unsaved changes and close?")) return;
              setDetails(null);
              setAppeal(undefined);
              setDirty(false);
            }}
            saved={next => {
              setAppeal(next);
              setDetails(current => current && { ...current, appeals: [...current.appeals.filter(item => item.id !== next.id), next] });
              setNotice(next.submitted
                ? `Details have been saved successfully. Your request No. is : ${next.requestNo || next.values["Appeal No."]}`
                : `Draft saved for ${details.fir.number} (Appeal No. ${next.values["Appeal No."]}).`);
            }} />
        </fieldset>
      )}
    </main>
  );
}
