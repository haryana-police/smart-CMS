"use client";

import { useState } from "react";
import { buttonStyle, DataTable, inputStyle, primaryStyle } from "./CourtFormControls";
import { formGroups, requiredField, type Values } from "@/lib/iifVi";

export type AccusedDisposalTab = "details" | "acts" | "address" | "compensation";

export interface AccusedSummary {
  name: string;
  relativeName: string;
  age: string;
  alias: string;
  address: string;
  phone: string;
}

interface AddressRow {
  type: string;
  address: string;
  district: string;
  state: string;
  country: string;
}

interface CompensationRow {
  to: string;
  orderNo: string;
  amount: string;
  by: string;
}

interface Props {
  values: Values;
  actRows: Values[];
  district: string;
  readOnly?: boolean;
  onSubmit: (next: Values) => void;
  onClose: () => void;
}

function parseActsString(raw: string): Set<string> {
  return new Set(
    (raw || "")
      .split(";")
      .map(s => s.trim())
      .filter(Boolean),
  );
}

function parseAddressRows(raw: string, fallbackDistrict: string): AddressRow[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Legacy plain-text address string
  }
  return [{ type: "Residential Present Address", address: raw, district: fallbackDistrict, state: "HARYANA", country: "INDIA" }];
}

function parseCompensationRows(raw: string): CompensationRow[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
  } catch {
    // Legacy plain-text compensation string
  }
  return [{ to: raw, orderNo: "", amount: "", by: "" }];
}

const tabs: { id: AccusedDisposalTab; label: string }[] = [
  { id: "details", label: "Details of Accused" },
  { id: "acts", label: "Act & Sections" },
  { id: "address", label: "Address" },
  { id: "compensation", label: "Compensation Details" },
];

const accusedTableFields = formGroups.final.find(g => g.table === "Disposal Details for the Selected Accused")?.fields || [];

/** 4-tab CCTNS-style Accused Disposal Details panel (editable or read-only). */
export function IifViAccusedDisposalPanel({ values: initialValues, actRows, district, readOnly = false, onSubmit, onClose }: Props) {
  const [tab, setTab] = useState<AccusedDisposalTab>("details");
  const [values, setValues] = useState<Values>(() => ({ ...initialValues }));
  const [selectedActs, setSelectedActs] = useState<Set<string>>(() => parseActsString(initialValues["Act & Sections"] || ""));
  const [addressRows, setAddressRows] = useState<AddressRow[]>(() => parseAddressRows(initialValues["Address"] || "", district));
  const [newAddr, setNewAddr] = useState<AddressRow>({ type: "Residential Present Address", address: "", district, state: "HARYANA", country: "INDIA" });
  const [compRequired, setCompRequired] = useState<"Yes" | "No">(() => (initialValues["Compensation Details"] ? "Yes" : "No"));
  const [compRows, setCompRows] = useState<CompensationRow[]>(() => parseCompensationRows(initialValues["Compensation Details"] || ""));
  const [newComp, setNewComp] = useState<CompensationRow>({ to: "", orderNo: "", amount: "", by: "" });
  const [error, setError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const setField = (label: string, val: string) => setValues(prev => ({ ...prev, [label]: val }));

  const findField = (label: string) => accusedTableFields.find(f => f.label === label);

  function renderField(label: string) {
    const f = findField(label);
    if (!f) return null;
    const req = requiredField(f, values);
    const val = values[label] || "";
    if (label === "Finger Prints Taken") {
      return (
        <div key={label} className="space-y-1 text-sm font-medium text-slate-700">
          <span>{label}{req && <span className="ml-1 text-red-700">*</span>}</span>
          <div className="flex items-center gap-4 pt-1.5">
            {["Yes", "No"].map(opt => (
              <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-normal">
                <input type="radio" name="fingerprints" value={opt} disabled={readOnly} checked={val === opt} onChange={() => setField(label, opt)} />
                {opt}
              </label>
            ))}
          </div>
        </div>
      );
    }
    return (
      <label key={label} className="block space-y-1 text-sm font-medium text-slate-700">
        <span>{label}{req && <span className="ml-1 text-red-700">*</span>}</span>
        {f.options ? (
          <select className={inputStyle} disabled={readOnly} value={val} onChange={e => setField(label, e.target.value)}>
            <option value="">Select</option>
            {f.options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            {val && !f.options.includes(val) && <option value={val}>{val}</option>}
          </select>
        ) : (
          <input
            className={inputStyle}
            type={f.kind || "text"}
            disabled={readOnly}
            min={f.kind === "number" ? 0 : undefined}
            step={f.kind === "number" ? (label.endsWith("(Rs.)") ? "0.01" : "1") : undefined}
            value={val}
            onChange={e => setField(label, e.target.value)}
          />
        )}
      </label>
    );
  }

  function handleSaveClick() {
    setError("");
    for (const f of accusedTableFields) {
      if (requiredField(f, values) && !(values[f.label] || "").trim()) {
        setTab("details");
        setError(`Enter ${f.label}.`);
        return;
      }
    }
    setConfirmOpen(true);
  }

  function commitAccusedSave() {
    const actsJoined = Array.from(selectedActs).join("; ");
    const addrSerialized = addressRows.length ? JSON.stringify(addressRows) : "";
    const compSerialized = compRequired === "Yes" && compRows.length ? JSON.stringify(compRows) : "";
    onSubmit({
      ...values,
      "Act & Sections": actsJoined,
      Address: addrSerialized,
      "Compensation Details": compSerialized,
    });
    setConfirmOpen(false);
  }

  return (
    <div className="rounded-lg border-2 border-[#203c88]/30 bg-slate-50 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <h4 className="font-bold text-[#203c88]">
          Disposal Details For The Selected Accused: {values["Accused Name"] || "New Accused"}
        </h4>
        <button type="button" className={buttonStyle} onClick={onClose}>Close</button>
      </div>

      {/* 4 Tabs matching CCTNS */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2" role="tablist">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={tab === t.id ? primaryStyle : buttonStyle}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "details" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 rounded-md border border-slate-200 bg-white p-3">
            {["Accused Name", "First Name", "Middle Name", "Last Name", "Alias", "Gender", "Marital Status", "Category", "Relation Type", "Relative Name", "UID", "NPR", "Landline No.", "Mobile No.", "Email ID"].map(renderField)}
          </div>
          <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
            <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500">Age Panel</h5>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {["Date of Birth", "Year of Birth", "Age (Years)", "Age (Months)", "Age From", "Age To"].map(renderField)}
            </div>
          </div>
          <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
            <h5 className="text-xs font-bold uppercase tracking-wide text-slate-500">Punishment &amp; Disposal</h5>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {["Accused Punishment", "Disposal Type Accused", "Regular Criminal No.", "National Criminal No.", "Finger Prints Taken", "Fine Amount (Rs.)", "Bond Period (Years)", "Bond Period (Months)", "Bond Period (Days)", "Bond Amount (Rs.)"].map(renderField)}
            </div>
          </div>
        </div>
      )}

      {tab === "acts" && (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
          {actRows.length > 0 ? (
            <DataTable
              columns={["S.No.", ...(!readOnly ? ["Select"] : []), "Act", "Section"]}
              empty="No Act & Sections recorded on this FIR."
              rows={actRows.map((row, i) => {
                const key = `${row.Act || ""} ${row.Section || ""}`.trim();
                const checked = selectedActs.has(key);
                return [
                  i + 1,
                  ...(!readOnly ? [
                    <input
                      key="chk"
                      type="checkbox"
                      checked={checked}
                      onChange={e => {
                        const next = new Set(selectedActs);
                        if (e.target.checked) next.add(key);
                        else next.delete(key);
                        setSelectedActs(next);
                      }}
                    />,
                  ] : []),
                  row.Act || "—",
                  row.Section || "—",
                ];
              })}
            />
          ) : (
            <label className="block space-y-1 text-sm font-medium text-slate-700">
              <span>Act &amp; Sections</span>
              <input
                className={inputStyle}
                disabled={readOnly}
                value={Array.from(selectedActs).join("; ")}
                onChange={e => setSelectedActs(parseActsString(e.target.value))}
                placeholder="e.g. 323 IPC 1860; 506 IPC 1860"
              />
            </label>
          )}
        </div>
      )}

      {tab === "address" && (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
          <DataTable
            columns={["S.No.", "Address Type", "Address", "District", "State", "Country", ...(!readOnly ? ["Action"] : [])]}
            empty="No address added."
            rows={addressRows.map((r, i) => [
              i + 1, r.type, r.address, r.district, r.state, r.country,
              ...(!readOnly ? [<button key="del" type="button" className={buttonStyle} onClick={() => setAddressRows(prev => prev.filter((_, idx) => idx !== i))}>Remove</button>] : []),
            ])}
          />
          {!readOnly && (
            <div className="grid gap-2 sm:grid-cols-5 items-end border-t border-slate-200 pt-3">
              <select className={inputStyle} value={newAddr.type} onChange={e => setNewAddr(p => ({ ...p, type: e.target.value }))}>
                <option value="Residential Present Address">Residential Present Address</option>
                <option value="Residential Permanent Address">Residential Permanent Address</option>
              </select>
              <input className={inputStyle} placeholder="Address" value={newAddr.address} onChange={e => setNewAddr(p => ({ ...p, address: e.target.value }))} />
              <input className={inputStyle} placeholder="District" value={newAddr.district} onChange={e => setNewAddr(p => ({ ...p, district: e.target.value }))} />
              <input className={inputStyle} placeholder="State" value={newAddr.state} onChange={e => setNewAddr(p => ({ ...p, state: e.target.value }))} />
              <button
                type="button"
                className={buttonStyle}
                onClick={() => {
                  if (!newAddr.address.trim()) return;
                  setAddressRows(prev => [...prev, newAddr]);
                  setNewAddr({ type: "Residential Permanent Address", address: "", district, state: "HARYANA", country: "INDIA" });
                }}
              >
                Add Address
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "compensation" && (
        <div className="rounded-md border border-slate-200 bg-white p-3 space-y-3">
          <div className="flex flex-wrap items-center gap-4 text-sm font-medium text-slate-700">
            <span>Is compensation required to be given?</span>
            {(["No", "Yes"] as const).map(opt => (
              <label key={opt} className="inline-flex items-center gap-1.5 font-normal">
                <input type="radio" name="compRequired" disabled={readOnly} checked={compRequired === opt} onChange={() => setCompRequired(opt)} />
                {opt}
              </label>
            ))}
          </div>
          <DataTable
            columns={["S.No.", "Compensation To", "Court Order No.", "Amount (Rs.)", "Compensation By", ...(!readOnly && compRequired === "Yes" ? ["Action"] : [])]}
            empty="No Record Found"
            rows={compRows.map((r, i) => [
              i + 1, r.to, r.orderNo, r.amount, r.by,
              ...(!readOnly && compRequired === "Yes" ? [<button key="del" type="button" className={buttonStyle} onClick={() => setCompRows(prev => prev.filter((_, idx) => idx !== i))}>Remove</button>] : []),
            ])}
          />
          {!readOnly && compRequired === "Yes" && (
            <div className="grid gap-2 sm:grid-cols-5 items-end border-t border-slate-200 pt-3">
              <input className={inputStyle} placeholder="Compensation To" value={newComp.to} onChange={e => setNewComp(p => ({ ...p, to: e.target.value }))} />
              <input className={inputStyle} placeholder="Court Order No." value={newComp.orderNo} onChange={e => setNewComp(p => ({ ...p, orderNo: e.target.value }))} />
              <input className={inputStyle} type="number" min={0} placeholder="Amount" value={newComp.amount} onChange={e => setNewComp(p => ({ ...p, amount: e.target.value }))} />
              <input className={inputStyle} placeholder="Compensation By" value={newComp.by} onChange={e => setNewComp(p => ({ ...p, by: e.target.value }))} />
              <button
                type="button"
                className={buttonStyle}
                onClick={() => {
                  if (!newComp.to.trim()) return;
                  setCompRows(prev => [...prev, newComp]);
                  setNewComp({ to: "", orderNo: "", amount: "", by: "" });
                }}
              >
                Add
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="rounded-md bg-red-50 p-2.5 text-sm text-red-800">{error}</p>}

      {!readOnly && (
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonStyle} onClick={onClose}>Cancel</button>
          <button type="button" className={primaryStyle} onClick={handleSaveClick}>Submit Accused Details</button>
        </div>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl space-y-4">
            <h5 className="font-bold text-slate-900">Confirm Accused Disposal</h5>
            <p className="text-sm text-slate-600">Are you sure you want to save this court disposal information for <strong>{values["Accused Name"]}</strong>?</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={buttonStyle} onClick={() => setConfirmOpen(false)}>Cancel</button>
              <button type="button" className={primaryStyle} onClick={commitAccusedSave}>OK</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
