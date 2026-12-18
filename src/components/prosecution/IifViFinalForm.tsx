"use client";

import { useState } from "react";
import { CheckCircle2, Save, Upload } from "lucide-react";
import { buttonStyle, DataTable, displayDate, inputStyle, message, primaryStyle, request, SelectControl } from "./CourtFormControls";
import { IifViAccusedDisposalPanel, type AccusedSummary } from "./IifViAccusedDisposalPanel";
import { IifViFileUploadModal, type StagedUpload } from "./IifViFileUploadModal";
import { formGroups, uploadFields, visibleField, type Attachment, type Entry, type IifViRecord, type Values } from "@/lib/iifVi";

export interface FinalFormFirDetail {
  id: string;
  number: string;
  date: string;
  station: string;
  district: string;
  year: number;
  complainant: string;
  chargeSheetNo: string;
  chargeSheetDate: string;
  courtName: string;
  io: string;
  accused: AccusedSummary[];
  tables: Record<string, Values[]>;
}

interface Props {
  endpoint: string;
  fir: FinalFormFirDetail;
  record: IifViRecord | null;
  readOnly?: boolean;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  setDirty: (dirty: boolean) => void;
  onSaved: (record: IifViRecord) => void;
  onSwitchToEdit?: () => void;
  onGoToAssign?: () => void;
  onReturnToSearch?: () => void;
}

function buildInitialEntry(fir: FinalFormFirDetail, saved?: Entry): Entry {
  if (saved) return saved;
  return { values: {}, tables: {} };
}

function splitName(fullName: string): { first: string; middle: string; last: string } {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", middle: "", last: "" };
  if (parts.length === 1) return { first: parts[0], middle: "", last: "" };
  if (parts.length === 2) return { first: parts[0], middle: "", last: parts[1] };
  return { first: parts[0], middle: parts.slice(1, -1).join(" "), last: parts[parts.length - 1] };
}

/**
 * CCTNS-style Court Case Disposal Form (IIF-VI Final Form):
 * supports both "Add/Edit Court Disposal Information" and "View Court Case Disposal Details" (readOnly).
 */
export function IifViFinalForm({
  endpoint,
  fir,
  record,
  readOnly = false,
  saving,
  setSaving,
  setDirty,
  onSaved,
  onSwitchToEdit,
  onGoToAssign,
  onReturnToSearch,
}: Props) {
  const savedFinal = record?.final;
  const assignment = record?.assign?.entries[0]?.values;

  const [entry, setEntry] = useState<Entry>(() => buildInitialEntry(fir, savedFinal?.entries[0]));
  const [assignValues, setAssignValues] = useState<Values>(() => ({
    "Charge Sheet No.": fir.chargeSheetNo || "",
    "Court Name": fir.courtName || "",
    "Case is Transferred": "No",
    "Acknowledgement Details": "Final",
    "Case Type": "Not Applicable (NA)",
  }));
  const [selectedAccusedIdx, setSelectedAccusedIdx] = useState<number | null>(null);
  const [editingAccusedValues, setEditingAccusedValues] = useState<Values | null>(null);
  const [newAccusedName, setNewAccusedName] = useState("");
  const [prosecutorInput, setProsecutorInput] = useState("");
  const [selectedProsecutorIdx, setSelectedProsecutorIdx] = useState<number | null>(0);
  const [uploads, setUploads] = useState<Record<string, StagedUpload | null>>({});
  const [uploadModalField, setUploadModalField] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [error, setError] = useState("");

  const disposalRows = entry.tables["Disposal Details for the Selected Accused"] || [];
  const prosecutorRows = entry.tables["Public Prosecutors"] || [];
  const assignSectionFields = formGroups.assign.find(g => g.title === "Court Assignment")?.fields || [];
  const judgmentSection = formGroups.final.find(g => g.title === "Judgment and Disposal");
  const judgmentFields = judgmentSection?.fields || [];

  // Combine saved accused rows with FIR's accused list so every FIR accused appears in the selection table
  const accusedSelectionList: { name: string; relationType: string; relativeName: string; filledRow?: Values; rowIndex?: number }[] = [];
  const seenNames = new Set<string>();

  disposalRows.forEach((row, idx) => {
    const name = (row["Accused Name"] || "").trim();
    if (name) seenNames.add(name.toLowerCase());
    accusedSelectionList.push({
      name: name || `Accused ${idx + 1}`,
      relationType: row["Relation Type"] || "Guardian",
      relativeName: row["Relative Name"] || "",
      filledRow: row,
      rowIndex: idx,
    });
  });

  if (!readOnly) {
    fir.accused.forEach(person => {
      const key = (person.name || "").trim().toLowerCase();
      if (!key || seenNames.has(key)) return;
      seenNames.add(key);
      accusedSelectionList.push({
        name: person.name,
        relationType: "Guardian",
        relativeName: person.relativeName || "",
      });
    });
  }

  function updateValues(label: string, val: string) {
    setEntry(prev => ({ ...prev, values: { ...prev.values, [label]: val } }));
    setDirty(true);
  }

  function openAccusedPanel(idx: number) {
    const item = accusedSelectionList[idx];
    if (!item) return;
    setSelectedAccusedIdx(idx);
    if (item.filledRow) {
      setEditingAccusedValues({ ...item.filledRow });
      return;
    }
    const firPerson = fir.accused.find(a => a.name.toLowerCase() === item.name.toLowerCase());
    const nameParts = splitName(item.name);
    setEditingAccusedValues({
      "Accused Name": item.name,
      "First Name": nameParts.first,
      "Middle Name": nameParts.middle,
      "Last Name": nameParts.last,
      Alias: firPerson?.alias || "",
      "Relation Type": item.relationType || "Guardian",
      "Relative Name": firPerson?.relativeName || item.relativeName || "",
      "Mobile No.": firPerson?.phone || "",
      "Age (Years)": firPerson?.age || "",
      Address: firPerson?.address || "",
      "Finger Prints Taken": "No",
    });
  }

  function saveAccusedDetails(nextRow: Values) {
    if (selectedAccusedIdx === null) return;
    const target = accusedSelectionList[selectedAccusedIdx];
    const nextRows = [...disposalRows];
    if (target?.rowIndex !== undefined) {
      nextRows[target.rowIndex] = nextRow;
    } else {
      nextRows.push(nextRow);
    }
    setEntry(prev => ({
      ...prev,
      tables: { ...prev.tables, "Disposal Details for the Selected Accused": nextRows },
    }));
    setDirty(true);
    setSelectedAccusedIdx(null);
    setEditingAccusedValues(null);
  }

  function addProsecutor() {
    const name = prosecutorInput.trim();
    if (!name) return;
    const next = [...prosecutorRows, { "Public Prosecutor Name": name }];
    setEntry(prev => ({ ...prev, tables: { ...prev.tables, "Public Prosecutors": next } }));
    setSelectedProsecutorIdx(next.length - 1);
    setProsecutorInput("");
    setDirty(true);
  }

  function removeProsecutor(idx: number) {
    const next = prosecutorRows.filter((_, i) => i !== idx);
    setEntry(prev => ({ ...prev, tables: { ...prev.tables, "Public Prosecutors": next } }));
    setSelectedProsecutorIdx(next.length ? 0 : null);
    setDirty(true);
  }

  function handleOpenConfirmSubmit() {
    setError("");
    if (!record?.assign) {
      for (const f of assignSectionFields) {
        if (f.required && !(assignValues[f.label] || "").trim()) {
          setError(`Enter ${f.label} in Court Assignment.`);
          return;
        }
      }
    }
    if (!disposalRows.length) {
      setError("Fill and submit disposal details for at least one accused first.");
      return;
    }
    for (const f of judgmentFields) {
      if (!visibleField(f, entry.values)) continue;
      if (f.required && !(entry.values[f.label] || "").trim()) {
        setError(`Enter ${f.label}.`);
        return;
      }
    }
    if (!prosecutorRows.length) {
      setError("Add at least one Public Prosecutor Name.");
      return;
    }
    const hasDisposalForm = Boolean(uploads["Court Disposal Form"] || (uploads["Court Disposal Form"] === undefined && savedFinal?.attachments["Court Disposal Form"]));
    if (!hasDisposalForm) {
      setError("Upload the Court Disposal Form before submitting.");
      return;
    }
    setConfirmSubmitOpen(true);
  }

  async function commitFinalSubmit() {
    if (saving) return;
    setConfirmSubmitOpen(false);
    setError("");
    setSaving(true);
    try {
      let currentRevision = record?.revision;
      if (!record?.assign) {
        const assignResult = await request<{ record: IifViRecord }>(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firId: fir.id,
            revision: currentRevision,
            stage: "assign",
            entries: [{ values: assignValues, tables: {} }],
            attachments: {},
          }),
        });
        currentRevision = assignResult.record.revision;
      }
      const attachments: Record<string, Attachment | null> = {};
      for (const [label, staged] of Object.entries(uploads)) {
        if (staged === null) {
          attachments[label] = null;
          continue;
        }
        if (!staged) continue;
        const bytes = new Uint8Array(await staged.file.arrayBuffer());
        const chunks: string[] = [];
        for (let offset = 0; offset < bytes.length; offset += 8192) {
          chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
        }
        attachments[label] = {
          name: staged.file.name,
          data: btoa(chunks.join("")),
          fileType: staged.fileType,
          fileSubType: staged.fileSubType,
          description: staged.description,
        };
      }
      const result = await request<{ record: IifViRecord }>(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firId: fir.id,
          revision: currentRevision,
          stage: "final",
          entries: [entry],
          attachments,
        }),
      });
      setEntry(result.record.final!.entries[0]);
      setUploads({});
      setDirty(false);
      setSubmittedSuccess(true);
      onSaved(result.record);
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  const headerFields: [string, string | number | undefined][] = [
    ["FIR / Petty Case No.", fir.number],
    ["FIR / NCR Date", displayDate(fir.date)],
    ["Date of Framing Charges", displayDate(assignment?.["Date of Framing Charges"] || assignValues["Date of Framing Charges"] || "")],
    ["Court Type", assignment?.["Court Type"] || assignValues["Court Type"]],
    ["Court Case No.", assignment?.["Court Case No."] || assignValues["Court Case No."]],
    ["Court Name", assignment?.["Court Name"] || assignValues["Court Name"] || fir.courtName],
    ["Police Station", fir.station],
    ["District", fir.district],
    ["Charge Sheet No.", assignment?.["Charge Sheet No."] || assignValues["Charge Sheet No."] || fir.chargeSheetNo],
    ["Charge Sheet Date", displayDate(fir.chargeSheetDate)],
  ];

  if (submittedSuccess) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-8 text-center space-y-4">
        <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-700" />
        <h3 className="text-lg font-bold text-emerald-950">Court Disposal Form submitted successfully</h3>
        <p className="text-sm text-emerald-900">
          FIR <strong>{fir.number}</strong> (Court Case No. <strong>{assignment?.["Court Case No."] || assignValues["Court Case No."] || "—"}</strong>) has been saved.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {onReturnToSearch && (
            <button type="button" className={buttonStyle} onClick={onReturnToSearch}>
              Back to Search
            </button>
          )}
          <button type="button" className={primaryStyle} onClick={() => setSubmittedSuccess(false)}>
            View / Edit Saved Form
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-[#203c88]">
          {readOnly ? "View Court Case Disposal Details" : "Court Disposal Information"}
        </h2>
        {readOnly && onSwitchToEdit && (
          <button type="button" className={primaryStyle} onClick={onSwitchToEdit}>
            Edit Disposal Details
          </button>
        )}
      </div>

      {/* 10-Field Case Header matching CCTNS */}
      <dl className="grid min-w-0 gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        {headerFields.map(([label, val]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs font-semibold text-slate-500">{label}</dt>
            <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{val || "—"}</dd>
          </div>
        ))}
      </dl>

      {/* Inline Court Assignment when not yet assigned */}
      {!readOnly && !record?.assign && (
        <section className="min-w-0 space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-[#203c88]">Court Assignment Details</h3>
              <p className="text-xs text-slate-600">Court assignment is not saved for this FIR yet — fill these fields here and they will save automatically on Submit.</p>
            </div>
            {onGoToAssign && (
              <button type="button" className={buttonStyle} onClick={onGoToAssign}>Open Full Assign Court Tab</button>
            )}
          </div>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {["Court Type", "Court Name", "Court Case No.", "Date of Submission in Court", "Date of Framing Charges", "Charge Sheet No."].map(label => {
              const f = assignSectionFields.find(item => item.label === label);
              if (!f) return null;
              const val = assignValues[label] || "";
              return (
                <label key={label} className="block min-w-0 space-y-1 text-sm font-medium text-slate-700">
                  <span>{label}{f.required && <span className="ml-1 text-red-700">*</span>}</span>
                  {f.options ? (
                    <SelectControl
                      value={val}
                      options={f.options}
                      required={f.required}
                      onChange={(nextVal) => {
                        setAssignValues((p) => ({ ...p, [label]: nextVal }));
                        setDirty(true);
                      }}
                    />
                  ) : (
                    <input className={inputStyle} type={f.kind || "text"} value={val} onChange={e => { setAssignValues(p => ({ ...p, [label]: e.target.value })); setDirty(true); }} />
                  )}
                </label>
              );
            })}
          </div>
        </section>
      )}

      {/* Step 1: Accused Selection Table ("Please Fill Accused Details First") */}
      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-[#203c88]">
              {readOnly ? "Please select accused name" : "Disposal Details (Please Fill Accused Details First)"}
            </h3>
            <p className="text-xs text-slate-500">
              {readOnly
                ? "Select an accused below to view their disposal, punishment, acts & sections, address, and compensation details."
                : "Select an accused radio button to fill their 4-tab disposal details (Details, Act & Sections, Address, Compensation)."}
            </p>
          </div>
          {!readOnly && (
            <div className="flex items-center gap-2">
              <input
                className={`${inputStyle} w-48`}
                placeholder="Add accused name..."
                value={newAccusedName}
                onChange={e => setNewAccusedName(e.target.value)}
              />
              <button
                type="button"
                className={buttonStyle}
                onClick={() => {
                  const name = newAccusedName.trim();
                  if (!name) return;
                  const parts = splitName(name);
                  setSelectedAccusedIdx(accusedSelectionList.length);
                  setEditingAccusedValues({
                    "Accused Name": name,
                    "First Name": parts.first,
                    "Middle Name": parts.middle,
                    "Last Name": parts.last,
                    "Relation Type": "Guardian",
                    "Finger Prints Taken": "No",
                  });
                  setNewAccusedName("");
                }}
              >
                Add Accused
              </button>
            </div>
          )}
        </div>

        <DataTable
          columns={["S.No.", "Select", "Accused Name", "Relation Type", "Relative Name", "Punishment / Disposal", "Status"]}
          empty="No accused found. Add an accused above to enter disposal details."
          rows={accusedSelectionList.map((item, idx) => [
            idx + 1,
            <input
              key="radio"
              type="radio"
              name="selectAccusedDisposal"
              aria-label={`Select ${item.name}`}
              checked={selectedAccusedIdx === idx}
              onChange={() => openAccusedPanel(idx)}
            />,
            <button key="name" type="button" className="text-left font-medium text-blue-800 hover:underline cursor-pointer" onClick={() => openAccusedPanel(idx)}>
              {item.name}
            </button>,
            item.relationType || "—",
            item.relativeName || "—",
            item.filledRow ? `${item.filledRow["Accused Punishment"] || "—"} (${item.filledRow["Disposal Type Accused"] || "—"})` : "—",
            item.filledRow
              ? <span key="st" className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">Filled</span>
              : <span key="st" className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">Pending</span>,
          ])}
        />

        {editingAccusedValues && (
          <IifViAccusedDisposalPanel
            key={selectedAccusedIdx ?? "new"}
            values={editingAccusedValues}
            actRows={fir.tables["Act & Section"] || []}
            district={fir.district}
            readOnly={readOnly}
            onSubmit={saveAccusedDetails}
            onClose={() => {
              setSelectedAccusedIdx(null);
              setEditingAccusedValues(null);
            }}
          />
        )}
      </section>

      {/* Step 2: Court Disposal Information + Inline Public Prosecutor */}
      <section className="min-w-0 space-y-4 rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="font-semibold text-[#203c88]">Disposal Details</h3>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {judgmentFields
            .filter(f => visibleField(f, entry.values))
            .map(f => {
              const val = entry.values[f.label] || "";
              if (f.label === "Appeal Preferred") {
                return (
                  <div key={f.label} className="space-y-1 text-sm font-medium text-slate-700">
                    <span>{f.label}</span>
                    <div className="flex items-center gap-4 pt-1.5">
                      {["Yes", "No"].map(opt => (
                        <label key={opt} className="inline-flex items-center gap-1.5 font-normal">
                          <input
                            type="radio"
                            name="appealPreferred"
                            disabled={readOnly}
                            checked={val === opt}
                            onChange={() => updateValues(f.label, opt)}
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  </div>
                );
              }
              return (
                <label key={f.label} className={`block min-w-0 space-y-1 text-sm font-medium text-slate-700 ${f.kind === "area" ? "sm:col-span-2" : ""}`}>
                  <span>{f.label}{f.required && <span className="ml-1 text-red-700">*</span>}</span>
                  {f.options ? (
                    <SelectControl
                      value={val}
                      disabled={readOnly}
                      required={f.required}
                      options={val && !f.options.includes(val) ? [...f.options, val] : f.options}
                      onChange={(nextVal) => updateValues(f.label, nextVal)}
                    />
                  ) : f.kind === "area" ? (
                    <textarea className={inputStyle} rows={2} disabled={readOnly} maxLength={4000} value={val} onChange={e => updateValues(f.label, e.target.value)} />
                  ) : (
                    <input className={inputStyle} type={f.kind || "text"} disabled={readOnly} maxLength={4000} value={val} onChange={e => updateValues(f.label, e.target.value)} />
                  )}
                </label>
              );
            })}
        </div>

        {/* Inline Public Prosecutor Name + Add + Radio Table */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <h4 className="text-sm font-semibold text-slate-800">
            Public Prosecutor Name<span className="ml-1 text-red-700">*</span>
          </h4>
          {!readOnly && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                className={`${inputStyle} max-w-sm`}
                placeholder="Enter Public Prosecutor Name"
                value={prosecutorInput}
                onChange={e => setProsecutorInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addProsecutor();
                  }
                }}
              />
              <button type="button" className={buttonStyle} onClick={addProsecutor}>
                Add
              </button>
            </div>
          )}
          <DataTable
            columns={["S.No.", "Select", "Public Prosecutor Name", ...(!readOnly ? ["Action"] : [])]}
            empty="No Public Prosecutor added."
            rows={prosecutorRows.map((row, idx) => [
              idx + 1,
              <input
                key="sel"
                type="radio"
                name="selectedProsecutor"
                checked={selectedProsecutorIdx === idx}
                onChange={() => setSelectedProsecutorIdx(idx)}
              />,
              row["Public Prosecutor Name"] || "—",
              ...(!readOnly ? [
                <button key="del" type="button" className={buttonStyle} onClick={() => removeProsecutor(idx)}>Remove</button>,
              ] : []),
            ])}
          />
        </div>
      </section>

      {/* Step 3: Structured File Upload Sections (Court Disposal Form * & Relevant Documents) */}
      <section className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 lg:grid-cols-2">
        {uploadFields.final.map(label => {
          const staged = uploads[label];
          const savedAtt = staged === undefined ? savedFinal?.attachments[label] : undefined;
          const displayRow = staged
            ? {
                name: staged.file.name,
                fileType: staged.fileType,
                fileSubType: staged.fileSubType,
                description: staged.description,
                downloadUrl: "",
              }
            : savedAtt
            ? {
                name: savedAtt.name,
                fileType: savedAtt.fileType || "Documents",
                fileSubType: savedAtt.fileSubType || label,
                description: savedAtt.description || "",
                downloadUrl: `${endpoint}?${new URLSearchParams({ firId: fir.id, stage: "final", attachment: label })}`,
              }
            : null;

          return (
            <div key={label} className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-800">
                  {label}
                  {label === "Court Disposal Form" && <span className="ml-1 text-red-700">*</span>}
                </h4>
                {!readOnly && (
                  <button type="button" className={buttonStyle} onClick={() => setUploadModalField(label)}>
                    <Upload size={14} /> File Upload
                  </button>
                )}
              </div>
              <DataTable
                columns={["S.No.", "File Name", "File Type", "File Sub Type", "Description", ...(!readOnly ? ["Delete"] : [])]}
                empty="No Record Found"
                rows={
                  displayRow
                    ? [[
                        1,
                        displayRow.downloadUrl ? (
                          <a key="dl" className="text-blue-800 underline break-all" href={displayRow.downloadUrl}>
                            {displayRow.name}
                          </a>
                        ) : (
                          <span key="nm" className="break-all">{displayRow.name}</span>
                        ),
                        displayRow.fileType,
                        displayRow.fileSubType,
                        displayRow.description || "—",
                        ...(!readOnly ? [
                          <button
                            key="del"
                            type="button"
                            className={buttonStyle}
                            onClick={() => {
                              setUploads(prev => ({ ...prev, [label]: null }));
                              setDirty(true);
                            }}
                          >
                            Delete
                          </button>,
                        ] : []),
                      ]]
                    : []
                }
              />
            </div>
          );
        })}
      </section>

      {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      {!readOnly && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            className={primaryStyle}
            onClick={handleOpenConfirmSubmit}
          >
            <Save size={16} />
            {saving ? "Submitting…" : "Submit"}
          </button>
          <button
            type="button"
            disabled={saving}
            className={buttonStyle}
            onClick={() => {
              setEntry({ values: {}, tables: {} });
              setUploads({});
              setError("");
              setDirty(false);
            }}
          >
            Clear
          </button>
          {onReturnToSearch && (
            <button type="button" disabled={saving} className={buttonStyle} onClick={onReturnToSearch}>
              Close
            </button>
          )}
        </div>
      )}

      {uploadModalField && (
        <IifViFileUploadModal
          label={uploadModalField}
          isOpen={true}
          onUpload={staged => {
            setUploads(prev => ({ ...prev, [uploadModalField]: staged }));
            setDirty(true);
          }}
          onClose={() => setUploadModalField(null)}
        />
      )}

      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl space-y-4">
            <h4 className="font-bold text-slate-900">Confirm Submission</h4>
            <p className="text-sm text-slate-600">Are you sure you want to save this court disposal information?</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonStyle} onClick={() => setConfirmSubmitOpen(false)}>Cancel</button>
              <button type="button" className={primaryStyle} onClick={() => void commitFinalSubmit()}>OK</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
