"use client";

import React, { useState } from "react";
import { Plus, Trash2, X, CheckCircle2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export const CCTNS_CURRENCY_TYPES = [
  "AUSTRALIAN $",
  "AUSTRIAN SHILLING",
  "BANGLADESH TAKKA",
  "BELGIAN FRANC",
  "CANADIAN DOLLAR",
  "DANISH KRONER",
  "DEUTSCHE MARK",
  "DUTCH GUILDER",
  "EUROPEAN UNION - EURO",
  "FINNISH MARRKA",
  "FRENCH FRANC",
  "HONGKONG DOLLAR",
  "INDIAN RUPEE",
  "ITALIAN LIRA",
  "JAPANESE YEN",
  "KUWAIT DINAR",
  "MALAYSIAN RINGITT",
  "NEW ZEALAND DOLLAR",
  "NORWEGIAN KR",
  "OTHERS",
  "PAKISTAN RUPEE",
  "POUND STERLING",
  "ROUBLE",
  "SAUDI RIYAL",
  "SINGAPORE $",
  "SPANISH PESETA",
  "SRILANKAN RUPEE",
  "SWEDISH KRONER",
  "SWISS FRANC",
  "U.S. DOLLAR",
  "UAE DIRHAM",
] as const;

export const CCTNS_DENOMINATIONS = [
  "1",
  "2",
  "5",
  "10",
  "20",
  "50",
  "100",
  "200",
  "500",
  "1000",
  "2000",
  "Other",
] as const;

export const CCTNS_QUALITY_OPTIONS = ["HIGH", "LOW", "MEDIUM"] as const;

export const CCTNS_DESIGN_OPTIONS = [
  "Ashoka Pillar",
  "Mahatma Gandhi",
  "Mahatma Gandhi (New Series)",
  "Historical Monument",
  "Flora / Fauna",
  "Other",
] as const;

export const CCTNS_COUNTRIES = [
  "AFGHANISTAN",
  "ALBANIA",
  "ALGERIA",
  "ANDORRA",
  "ANGOLA",
  "ARGENTINA",
  "ARMENIA",
  "AUSTRALIA",
  "AUSTRIA",
  "AZERBAIJAN",
  "BAHRAIN",
  "BANGLADESH",
  "BELARUS",
  "BELGIUM",
  "BELIZE",
  "BENIN",
  "BHUTAN",
  "BOLIVIA",
  "BOSNIA",
  "BOTSWANA",
  "BRAZIL",
  "BRUNEI",
  "BULGARIA",
  "BURKINA FASO",
  "BURUNDI",
  "CAMBODIA",
  "CAMEROON",
  "CANADA",
  "CHAD",
  "CHILE",
  "CHINA",
  "COLOMBIA",
  "COMOROS",
  "CONGO",
  "COSTARICA",
  "CROATIA",
  "CUBA",
  "CYPRUS",
  "CZECH REPUBLIC",
  "DENMARK",
  "DJIBOUTI",
  "DOMINICA",
  "DOMINICAN REPUBLIC",
  "EAST TIMOR",
  "ECUADOR",
  "EGYPT",
  "ELSALVADOR",
  "ENGLAND",
  "EQUATORIAL GUINEA",
  "ERITREA",
  "ESTONIA",
  "ETHIOPIA",
  "FIJI",
  "FINLAND",
  "FRANCE",
  "GABON",
  "GAMBIA",
  "GEORGIA",
  "GERMANY",
  "GHANA",
  "GREECE",
  "GUATEMALA",
  "GUINEA",
  "GUYANA",
  "HAITI",
  "HONDURAS",
  "HONG KONG",
  "HUNGARY",
  "ICELAND",
  "INDIA",
  "INDONESIA",
  "IRAN",
  "IRAQ",
  "IRELAND (EIRE)",
  "ISRAEL",
  "ITALY",
  "IVORY COAST",
  "JAMAICA",
  "JAPAN",
  "JORDAN",
  "KAZAKHSTAN",
  "KENYA",
  "KIRGIZIA",
  "KIRIBATI",
  "KUWAIT",
  "LAOS",
  "LATVIA",
  "LEBANON",
  "LESOTHO",
  "LIBERIA",
  "LIBYA",
  "LITHUANIA",
  "LUXEMBOURG",
  "MADAGASCAR",
  "MALAWI",
  "MALAYSIA",
  "MALDIVES",
  "MALI",
  "MALTA",
  "MAURITANIA",
  "MAURITIUS",
  "MEXICO",
  "MOLDOVA",
  "MONACO",
  "MONGOLIA",
  "MOROCCO",
  "MOZAMBIQUE",
  "MYANMAR",
  "NAMIBIA",
  "NEPAL",
  "NETHERLANDS",
  "NEW ZEALAND",
  "NICARAGUA",
  "NIGER",
  "NIGERIA",
  "NORTH KOREA",
  "NORWAY",
  "OMAN",
  "PAKISTAN",
  "PANAMA",
  "PAPUA NEW GUINEA",
  "PARAGUAY",
  "PERU",
  "PHILIPPINES",
  "POLAND",
  "PORTUGAL",
  "QATAR",
  "ROMANIA",
  "RUSSIA",
  "RWANDA",
  "SAUDI ARABIA",
  "SENEGAL",
  "SERBIA",
  "SEYCHELLES",
  "SIERRA LEONE",
  "SINGAPORE",
  "SLOVAKIA",
  "SLOVENIA",
  "SOMALIA",
  "SOUTH AFRICA",
  "SOUTH KOREA",
  "SPAIN",
  "SRI LANKA",
  "SUDAN",
  "SURINAME",
  "SWEDEN",
  "SWITZERLAND",
  "SYRIA",
  "TAIWAN",
  "TAJIKISTAN",
  "TANZANIA",
  "THAILAND",
  "TOGO",
  "TUNISIA",
  "TURKEY",
  "TURKMENISTAN",
  "UGANDA",
  "UKRAINE",
  "UNITED ARAB EMIRATES",
  "UNITED KINGDOM",
  "UNITED STATES OF AMERICA",
  "URUGUAY",
  "UZBEKISTAN",
  "VENEZUELA",
  "VIETNAM",
  "YEMEN",
  "ZAMBIA",
  "ZIMBABWE",
] as const;

export type YesNo = "Yes" | "No";

export interface CurrencyOtherDetails {
  country: string;
  quality: string;
  design: string;
  recoveredValue: string;
  counterfeitMarks: string;
  waterMark: YesNo;
  ashokaPillarWaterMark: YesNo;
  mahatmaGandhiWaterMark: YesNo;
  fluorescence: YesNo;
  securityThread: YesNo;
  cracklingSound: YesNo;
}

export interface CurrencyRow {
  id: string;
  coinsNotes: "" | "Coins" | "Notes";
  currencyType: string;
  counterfeitReal: "" | "Counterfeit" | "Real";
  series: string;
  seriesFrom: string;
  seriesTo: string;
  denomination: string;
  noOfPieces: string;
  estimatedValue: string;
  estimatedManuallyEdited?: boolean;
  otherDetails: CurrencyOtherDetails;
}

export const defaultOtherDetails = (): CurrencyOtherDetails => ({
  country: "",
  quality: "",
  design: "",
  recoveredValue: "0",
  counterfeitMarks: "",
  waterMark: "No",
  ashokaPillarWaterMark: "No",
  mahatmaGandhiWaterMark: "No",
  fluorescence: "No",
  securityThread: "No",
  cracklingSound: "No",
});

export const createEmptyCurrencyRow = (): CurrencyRow => ({
  id: `curr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  coinsNotes: "",
  currencyType: "",
  counterfeitReal: "",
  series: "",
  seriesFrom: "",
  seriesTo: "",
  denomination: "",
  noOfPieces: "",
  estimatedValue: "",
  estimatedManuallyEdited: false,
  otherDetails: defaultOtherDetails(),
});

function blockInvalidNumberKeys(e: React.KeyboardEvent<HTMLInputElement>) {
  if (["-", "+", "e", "E"].includes(e.key)) {
    e.preventDefault();
  }
}

function sanitizeNonNegative(val: string): string {
  if (val === "") return "";
  const num = Number(val);
  if (!Number.isNaN(num) && num < 0) return "0";
  return val;
}

function hasAnyOtherDetails(d: CurrencyOtherDetails): boolean {
  return Boolean(
    d.country ||
      d.quality ||
      d.design ||
      d.counterfeitMarks.trim() ||
      (d.recoveredValue && Number(d.recoveredValue) > 0) ||
      d.waterMark === "Yes" ||
      d.fluorescence === "Yes" ||
      d.securityThread === "Yes" ||
      d.cracklingSound === "Yes"
  );
}

interface CoinCurrencySectionProps {
  natureOfProperty: string;
  onAddEntries: (entries: Array<{
    id: string;
    category: string;
    currencyType: string;
    belongsTo: string;
    natureOfProperty: string;
    propertyType: string;
    actionTaken: string;
    description: string;
    estimatedValue: number;
    recoveredValue: number;
    status: string;
    recoveredAt: string;
    currencyRow?: CurrencyRow;
  }>) => void;
  belongsTo: string;
  propertyType: string;
  actionTaken: string;
  status: string;
  recoveredAt: string;
  editingRow?: CurrencyRow | null;
  onClearEditing?: () => void;
}

export function CoinCurrencySection({
  natureOfProperty,
  onAddEntries,
  belongsTo,
  propertyType,
  actionTaken,
  status,
  recoveredAt,
  editingRow,
  onClearEditing,
}: CoinCurrencySectionProps) {
  const [rows, setRows] = useState<CurrencyRow[]>(() =>
    editingRow ? [editingRow] : [createEmptyCurrencyRow()]
  );
  const [activeModalRowId, setActiveModalRowId] = useState<string | null>(null);
  const [modalDraft, setModalDraft] = useState<CurrencyOtherDetails>(defaultOtherDetails());

  React.useEffect(() => {
    if (editingRow) {
      setRows([editingRow]);
    }
  }, [editingRow]);

  const activeRowIndex = rows.findIndex((r) => r.id === activeModalRowId);
  const activeRow = activeRowIndex >= 0 ? rows[activeRowIndex] : null;
  const isStolen = natureOfProperty.toUpperCase() === "STOLEN";

  const updateRow = (id: string, patch: Partial<CurrencyRow>) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const next: CurrencyRow = { ...row, ...patch };
        if (
          ("denomination" in patch || "noOfPieces" in patch) &&
          !next.estimatedManuallyEdited
        ) {
          const denom = Number(next.denomination);
          const pieces = Number(next.noOfPieces);
          if (denom > 0 && pieces > 0) {
            next.estimatedValue = String(denom * pieces);
          }
        }
        return next;
      })
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, createEmptyCurrencyRow()]);
  };

  const handleDeleteRow = (id: string) => {
    setRows((prev) => {
      if (prev.length === 1) return [createEmptyCurrencyRow()];
      return prev.filter((r) => r.id !== id);
    });
  };

  const handleClearAll = () => {
    setRows([createEmptyCurrencyRow()]);
    if (onClearEditing) onClearEditing();
  };

  const openOtherDetailsModal = (row: CurrencyRow) => {
    setActiveModalRowId(row.id);
    setModalDraft({ ...row.otherDetails });
  };

  const saveOtherDetailsModal = () => {
    if (!activeModalRowId) return;
    if (!modalDraft.country) {
      alert("Please select Country *.");
      return;
    }
    setRows((prev) =>
      prev.map((r) =>
        r.id === activeModalRowId ? { ...r, otherDetails: { ...modalDraft } } : r
      )
    );
    setActiveModalRowId(null);
  };

  const handleSubmitToPropertyList = () => {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.coinsNotes) {
        alert(`Row ${i + 1}: Please select Coins/Notes *.`);
        return;
      }
      if (!r.currencyType) {
        alert(`Row ${i + 1}: Please select Currency Type *.`);
        return;
      }
      if (!r.counterfeitReal) {
        alert(`Row ${i + 1}: Please select Counterfeit/Real *.`);
        return;
      }
      if (!r.denomination) {
        alert(`Row ${i + 1}: Please select Denomination *.`);
        return;
      }
      const est = Math.max(0, Number(r.estimatedValue) || 0);
      if (est <= 0) {
        alert(`Row ${i + 1}: Please enter Estimated Value (in INR) *.`);
        return;
      }
    }

    const entries = rows.map((r) => {
      const od = r.otherDetails;
      const meta = [
        belongsTo ? `Belongs To: ${belongsTo}` : "",
        propertyType ? `Property Type: ${propertyType}` : "",
        natureOfProperty ? `Nature: ${natureOfProperty}` : "",
        actionTaken.trim() ? `Action Taken: ${actionTaken.trim()}` : "",
      ].filter(Boolean);

      const core = [
        `Type: ${r.coinsNotes}`,
        `Currency: ${r.currencyType}`,
        `Status: ${r.counterfeitReal}`,
        r.series ? `Series: ${r.series}` : "",
        r.seriesFrom || r.seriesTo
          ? `Series No.: ${r.seriesFrom || "—"} to ${r.seriesTo || "—"}`
          : "",
        `Denomination: ${r.denomination}`,
        r.noOfPieces ? `Pieces: ${r.noOfPieces}` : "",
      ].filter(Boolean);

      const other: string[] = [];
      if (od.country) other.push(`Country: ${od.country}`);
      if (od.quality) other.push(`Quality: ${od.quality}`);
      if (od.design) other.push(`Design: ${od.design}`);
      if (od.counterfeitMarks.trim()) other.push(`Marks: ${od.counterfeitMarks.trim()}`);
      if (od.waterMark === "Yes") {
        other.push(
          `Water Mark: Yes (Ashoka: ${od.ashokaPillarWaterMark}, Gandhi: ${od.mahatmaGandhiWaterMark})`
        );
      }
      if (od.fluorescence === "Yes") other.push("Fluorescence: Yes");
      if (od.securityThread === "Yes") other.push("Security Thread: Yes");
      if (od.cracklingSound === "Yes") other.push("Crackling Sound: Yes");

      const description = [meta.join(", "), core.join(", "), other.join(", ")]
        .filter(Boolean)
        .join(" | ");

      return {
        id: editingRow ? r.id : `prop-curr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: `COIN AND CURRENCY (${r.currencyType})`,
        currencyType: r.currencyType,
        belongsTo,
        natureOfProperty,
        propertyType,
        actionTaken: actionTaken.trim(),
        description,
        estimatedValue: Math.max(0, Number(r.estimatedValue) || 0),
        recoveredValue: Math.max(0, Number(od.recoveredValue) || 0),
        status,
        recoveredAt,
        currencyRow: r,
      };
    });

    onAddEntries(entries);
    setRows([createEmptyCurrencyRow()]);
    if (onClearEditing) onClearEditing();
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <FileText className="w-4 h-4 text-[#1e3e62]" />
          <span>Currency Details (Coins / Notes)</span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          {rows.length} {rows.length === 1 ? "row" : "rows"}
        </span>
      </div>

      {/* Multi-row responsive table */}
      <div className="overflow-x-auto border border-slate-300 rounded-lg bg-white shadow-2xs">
        <table className="w-full min-w-[1220px] text-left text-xs border-collapse">
          <thead className="bg-[#1e3e62] text-white font-bold">
            <tr>
              <th className="p-2 border-r border-white/15 w-12 text-center">S.No.</th>
              <th className="p-2 border-r border-white/15 w-28">
                Coins/Notes <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-52">
                Currency Type <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-32">
                Counterfeit/Real <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-36 min-w-[144px]">Series</th>
              <th className="p-2 border-r border-white/15 w-32">Series number(s) from</th>
              <th className="p-2 border-r border-white/15 w-32">Series number(s) to</th>
              <th className="p-2 border-r border-white/15 w-28">
                Denomination <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-28">No. of Pieces</th>
              <th className="p-2 border-r border-white/15 w-44">
                Estimated Value (Lost / Stolen / Involved)(in INR){" "}
                <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-36 text-center">Other Details</th>
              <th className="p-2 w-14 text-center">Delete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row, idx) => {
              const filled = hasAnyOtherDetails(row.otherDetails);
              return (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="p-2 border-r border-slate-200 text-center font-bold font-mono text-slate-700">
                    {idx + 1}
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <select
                      value={row.coinsNotes}
                      onChange={(e) =>
                        updateRow(row.id, {
                          coinsNotes: e.target.value as CurrencyRow["coinsNotes"],
                        })
                      }
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-medium"
                    >
                      <option value="">Select</option>
                      <option value="Coins">Coins</option>
                      <option value="Notes">Notes</option>
                    </select>
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <select
                      value={row.currencyType}
                      onChange={(e) => updateRow(row.id, { currencyType: e.target.value })}
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-medium"
                    >
                      <option value="">Select</option>
                      {CCTNS_CURRENCY_TYPES.map((ct) => (
                        <option key={ct} value={ct}>
                          {ct}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <select
                      value={row.counterfeitReal}
                      onChange={(e) =>
                        updateRow(row.id, {
                          counterfeitReal: e.target.value as CurrencyRow["counterfeitReal"],
                        })
                      }
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-medium"
                    >
                      <option value="">Select</option>
                      <option value="Counterfeit">Counterfeit</option>
                      <option value="Real">Real</option>
                    </select>
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={row.series}
                      onChange={(e) => updateRow(row.id, { series: e.target.value })}
                      placeholder="e.g. 4AB"
                      className="w-full min-w-[120px] p-1.5 rounded border border-slate-300 bg-white text-xs"
                    />
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={row.seriesFrom}
                      onChange={(e) => updateRow(row.id, { seriesFrom: e.target.value })}
                      placeholder="From"
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                    />
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <input
                      type="text"
                      value={row.seriesTo}
                      onChange={(e) => updateRow(row.id, { seriesTo: e.target.value })}
                      placeholder="To"
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                    />
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <select
                      value={row.denomination}
                      onChange={(e) => updateRow(row.id, { denomination: e.target.value })}
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono font-semibold"
                    >
                      <option value="">Select</option>
                      {CCTNS_DENOMINATIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <input
                      type="number"
                      min={0}
                      value={row.noOfPieces}
                      onKeyDown={blockInvalidNumberKeys}
                      onChange={(e) =>
                        updateRow(row.id, {
                          noOfPieces: sanitizeNonNegative(e.target.value),
                        })
                      }
                      placeholder="Qty"
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                    />
                  </td>
                  <td className="p-1.5 border-r border-slate-200">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={row.estimatedValue}
                      onKeyDown={blockInvalidNumberKeys}
                      onChange={(e) =>
                        updateRow(row.id, {
                          estimatedValue: sanitizeNonNegative(e.target.value),
                          estimatedManuallyEdited: true,
                        })
                      }
                      placeholder="0"
                      className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900"
                    />
                  </td>
                  <td className="p-1.5 border-r border-slate-200 text-center">
                    <button
                      type="button"
                      onClick={() => openOtherDetailsModal(row)}
                      className={`inline-flex items-center justify-center gap-1 text-[11px] font-semibold underline cursor-pointer ${
                        filled ? "text-emerald-700" : "text-blue-700 hover:text-blue-900"
                      }`}
                    >
                      {filled && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{filled ? "Edit Other Details" : "Add Other Details"}</span>
                    </button>
                  </td>
                  <td className="p-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleDeleteRow(row.id)}
                      className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 cursor-pointer"
                      aria-label={`Delete row ${idx + 1}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Action buttons under the grid */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-[11px] text-slate-500">
          Estimated Value auto-calculates from Denomination × No. of Pieces (manual override allowed).
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearAll}
            className="text-xs font-semibold cursor-pointer"
          >
            Clear All
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleAddRow}
            className="bg-[#1e3e62] hover:bg-[#142c47] text-white text-xs font-bold gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Row</span>
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSubmitToPropertyList}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{editingRow ? "Update Property" : "Add to Property List"}</span>
          </Button>
        </div>
      </div>

      {/* Add Other Details Modal (Exact CCTNS CoinCurrencyPopUp fields) */}
      {activeRow && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Other Currency Details"
        >
          <div className="bg-white rounded-xl w-full max-w-3xl shadow-2xl border border-slate-300 overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header */}
            <div className="px-4 py-3 bg-[#1e3e62] text-white flex items-center justify-between">
              <h4 className="text-sm font-bold truncate">
                Other Currency Details (Row {activeRowIndex + 1}
                {activeRow.currencyType ? ` — ${activeRow.currencyType}` : ""}
                {activeRow.denomination ? ` · ${activeRow.denomination}` : ""})
              </h4>
              <button
                type="button"
                onClick={() => setActiveModalRowId(null)}
                className="p-1 rounded hover:bg-white/10 text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Left Column */}
              <div className="space-y-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Country <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={modalDraft.country}
                    onChange={(e) =>
                      setModalDraft((prev) => ({ ...prev, country: e.target.value }))
                    }
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="">Select</option>
                    {CCTNS_COUNTRIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Quality</label>
                  <select
                    value={modalDraft.quality}
                    onChange={(e) =>
                      setModalDraft((prev) => ({ ...prev, quality: e.target.value }))
                    }
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="">Select</option>
                    {CCTNS_QUALITY_OPTIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Design</label>
                  <select
                    value={modalDraft.design}
                    onChange={(e) =>
                      setModalDraft((prev) => ({ ...prev, design: e.target.value }))
                    }
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="">Select</option>
                    {CCTNS_DESIGN_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Estimated Value (Seized / Recovered)(in INR)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={isStolen}
                    value={modalDraft.recoveredValue}
                    onKeyDown={blockInvalidNumberKeys}
                    onChange={(e) =>
                      setModalDraft((prev) => ({
                        ...prev,
                        recoveredValue: sanitizeNonNegative(e.target.value),
                      }))
                    }
                    className={`w-full p-2 rounded-lg border border-slate-300 text-xs font-mono ${
                      isStolen ? "bg-slate-100 text-slate-400 cursor-not-allowed" : "bg-white"
                    }`}
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Other Visible counterfeit marks (if any)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={modalDraft.counterfeitMarks}
                    onChange={(e) =>
                      setModalDraft((prev) => ({
                        ...prev,
                        counterfeitMarks: e.target.value,
                      }))
                    }
                    placeholder="Enter visible marks..."
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs resize-y"
                  />
                  <div className="text-[10px] text-slate-500 mt-0.5 text-right">
                    {modalDraft.counterfeitMarks.length} / 500 characters
                  </div>
                </div>
              </div>

              {/* Right Column: Security / Counterfeit Features */}
              <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/60 space-y-3 h-fit">
                <h5 className="text-xs font-bold text-slate-900 border-b border-slate-200 pb-2">
                  Security / Counterfeit Features
                </h5>

                {/* Water Mark + conditional sub-options */}
                <div className="rounded-lg border border-blue-200/70 bg-blue-50/40 p-2.5 space-y-2.5">
                  <YesNoRow
                    label="Water Mark"
                    name="waterMark"
                    value={modalDraft.waterMark}
                    onChange={(val) =>
                      setModalDraft((prev) => ({
                        ...prev,
                        waterMark: val,
                        ...(val === "No"
                          ? {
                              ashokaPillarWaterMark: "No",
                              mahatmaGandhiWaterMark: "No",
                            }
                          : {}),
                      }))
                    }
                  />
                  <div
                    className={`pl-3 ml-1 border-l-2 space-y-2 ${
                      modalDraft.waterMark === "Yes"
                        ? "border-blue-400"
                        : "border-slate-200 opacity-55"
                    }`}
                  >
                    <YesNoRow
                      label="Ashoka Pillar Water Mark"
                      name="ashokaPillarWaterMark"
                      value={modalDraft.ashokaPillarWaterMark}
                      disabled={modalDraft.waterMark !== "Yes"}
                      onChange={(val) =>
                        setModalDraft((prev) => ({ ...prev, ashokaPillarWaterMark: val }))
                      }
                    />
                    <YesNoRow
                      label="Mahatma Gandhi Water Mark"
                      name="mahatmaGandhiWaterMark"
                      value={modalDraft.mahatmaGandhiWaterMark}
                      disabled={modalDraft.waterMark !== "Yes"}
                      onChange={(val) =>
                        setModalDraft((prev) => ({ ...prev, mahatmaGandhiWaterMark: val }))
                      }
                    />
                  </div>
                </div>

                <YesNoRow
                  label="Fluorescence (Under UV light)"
                  name="fluorescence"
                  value={modalDraft.fluorescence}
                  onChange={(val) =>
                    setModalDraft((prev) => ({ ...prev, fluorescence: val }))
                  }
                />
                <YesNoRow
                  label="Security Thread"
                  name="securityThread"
                  value={modalDraft.securityThread}
                  onChange={(val) =>
                    setModalDraft((prev) => ({ ...prev, securityThread: val }))
                  }
                />
                <YesNoRow
                  label="Crackling Sound"
                  name="cracklingSound"
                  value={modalDraft.cracklingSound}
                  onChange={(val) =>
                    setModalDraft((prev) => ({ ...prev, cracklingSound: val }))
                  }
                />
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveModalRowId(null)}
                className="text-xs font-semibold cursor-pointer"
              >
                Close
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalDraft(defaultOtherDetails())}
                className="text-xs font-semibold cursor-pointer"
              >
                Clear All
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={saveOtherDetailsModal}
                className="bg-[#1e3e62] hover:bg-[#142c47] text-white text-xs font-bold cursor-pointer"
              >
                Save Details
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function YesNoRow({
  label,
  name,
  value,
  disabled = false,
  onChange,
}: {
  label: string;
  name: string;
  value: YesNo;
  disabled?: boolean;
  onChange: (val: YesNo) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold text-slate-700">{label}</span>
      <div className="flex items-center gap-3 shrink-0">
        {(["Yes", "No"] as const).map((opt) => (
          <label
            key={opt}
            className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
              disabled ? "cursor-not-allowed text-slate-400" : "cursor-pointer text-slate-700"
            }`}
          >
            <input
              type="radio"
              name={name}
              checked={value === opt}
              disabled={disabled}
              onChange={() => onChange(opt)}
              className="accent-[#1e3e62]"
            />
            <span>{opt}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
