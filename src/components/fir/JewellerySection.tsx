"use client";

import React, { useState } from "react";
import { Plus, Trash2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JEWELLERY_TYPES, JEWELLERY_WEIGHT_UNITS } from "@/components/fir/firDropdownConstants";

export interface JewelleryRow {
  id: string;
  jewelleryType: string;
  quantity: string;
  weight: string;
  weightUnit: string;
  estimatedValueLost: string;
  estimatedValueSeized: string;
  description: string;
}

export const createEmptyJewelleryRow = (): JewelleryRow => ({
  id: `jwl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  jewelleryType: "",
  quantity: "",
  weight: "",
  weightUnit: "",
  estimatedValueLost: "",
  estimatedValueSeized: "",
  description: "",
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

interface JewellerySectionProps {
  natureOfProperty: string;
  belongsTo: string;
  propertyType: string;
  actionTaken: string;
  status: string;
  recoveredAt: string;
  onAddEntries: (entries: Array<{
    id: string;
    category: string;
    belongsTo: string;
    natureOfProperty: string;
    propertyType: string;
    actionTaken: string;
    description: string;
    estimatedValue: number;
    recoveredValue: number;
    status: string;
    recoveredAt: string;
  }>) => void;
}

export function JewellerySection({
  natureOfProperty,
  belongsTo,
  propertyType,
  actionTaken,
  status,
  recoveredAt,
  onAddEntries,
}: JewellerySectionProps) {
  const [rows, setRows] = useState<JewelleryRow[]>(() => [createEmptyJewelleryRow()]);

  const updateRow = (id: string, patch: Partial<JewelleryRow>) => {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, createEmptyJewelleryRow()]);
  };

  const handleDeleteRow = (id: string) => {
    setRows((prev) => {
      if (prev.length === 1) return [createEmptyJewelleryRow()];
      return prev.filter((r) => r.id !== id);
    });
  };

  const handleClearAll = () => {
    setRows([createEmptyJewelleryRow()]);
  };

  const handleSubmitToPropertyList = () => {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.jewelleryType) {
        alert(`Row ${i + 1}: Please select Type of Jewellery *.`);
        return;
      }
      const est = Math.max(0, Number(r.estimatedValueLost) || 0);
      if (est <= 0) {
        alert(`Row ${i + 1}: Please enter Estimated Value (Lost / Stolen / Involved)(in INR) *.`);
        return;
      }
      if (!r.description.trim()) {
        alert(`Row ${i + 1}: Please enter Description *.`);
        return;
      }
    }

    const entries = rows.map((r) => {
      const meta = [
        belongsTo ? `Belongs To: ${belongsTo}` : "",
        propertyType ? `Property Type: ${propertyType}` : "",
        natureOfProperty ? `Nature: ${natureOfProperty}` : "",
        actionTaken.trim() ? `Action Taken: ${actionTaken.trim()}` : "",
      ].filter(Boolean);

      const core = [
        `Type of Jewellery: ${r.jewelleryType}`,
        r.quantity ? `Quantity: ${r.quantity}` : "",
        r.weight ? `Weight: ${r.weight}${r.weightUnit ? ` ${r.weightUnit}` : ""}` : "",
        r.description.trim() ? `Description: ${r.description.trim()}` : "",
      ].filter(Boolean);

      const description = [meta.join(", "), core.join(", ")].filter(Boolean).join(" | ");

      return {
        id: `prop-jwl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        category: `JEWELLERY (${r.jewelleryType})`,
        belongsTo,
        natureOfProperty,
        propertyType,
        actionTaken: actionTaken.trim(),
        description,
        estimatedValue: Math.max(0, Number(r.estimatedValueLost) || 0),
        recoveredValue: Math.max(0, Number(r.estimatedValueSeized) || 0),
        status,
        recoveredAt,
      };
    });

    onAddEntries(entries);
    setRows([createEmptyJewelleryRow()]);
  };

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <FileText className="w-4 h-4 text-[#1e3e62]" />
          <span>Jewellery Details</span>
        </div>
        <span className="text-[11px] font-semibold text-slate-500">
          {rows.length} {rows.length === 1 ? "row" : "rows"}
        </span>
      </div>

      {/* Multi-row responsive table matching CCTNS Jewellery grid */}
      <div className="overflow-x-auto border border-slate-300 rounded-lg bg-white shadow-2xs">
        <table className="w-full min-w-[1120px] text-left text-xs border-collapse">
          <thead className="bg-[#1e3e62] text-white font-bold">
            <tr>
              <th className="p-2 border-r border-white/15 w-12 text-center">S.No.</th>
              <th className="p-2 border-r border-white/15 w-56">
                Type of Jewellery <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-28">Quantity</th>
              <th className="p-2 border-r border-white/15 w-28">Weight</th>
              <th className="p-2 border-r border-white/15 w-36">Weight in Kg-gm</th>
              <th className="p-2 border-r border-white/15 w-44">
                Estimated Value (Lost / Stolen / Involved)(in INR){" "}
                <span className="text-red-300">*</span>
              </th>
              <th className="p-2 border-r border-white/15 w-44">
                Estimated Value (Seized / Recovered)(in INR)
              </th>
              <th className="p-2 border-r border-white/15 w-56">
                Description <span className="text-red-300">*</span>
              </th>
              <th className="p-2 w-14 text-center">Delete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row, idx) => (
              <tr key={row.id} className="hover:bg-slate-50/70">
                <td className="p-2 border-r border-slate-200 text-center font-bold font-mono text-slate-700">
                  {idx + 1}
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <select
                    value={row.jewelleryType}
                    onChange={(e) => updateRow(row.id, { jewelleryType: e.target.value })}
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="">Select</option>
                    {JEWELLERY_TYPES.map((jt) => (
                      <option key={jt} value={jt}>
                        {jt}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <input
                    type="number"
                    min={0}
                    value={row.quantity}
                    onKeyDown={blockInvalidNumberKeys}
                    onChange={(e) => updateRow(row.id, { quantity: sanitizeNonNegative(e.target.value) })}
                    placeholder="Qty"
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                  />
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={row.weight}
                    onKeyDown={blockInvalidNumberKeys}
                    onChange={(e) => updateRow(row.id, { weight: sanitizeNonNegative(e.target.value) })}
                    placeholder="Weight"
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                  />
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <select
                    value={row.weightUnit}
                    onChange={(e) => updateRow(row.id, { weightUnit: e.target.value })}
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="">Select</option>
                    {JEWELLERY_WEIGHT_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={row.estimatedValueLost}
                    onKeyDown={blockInvalidNumberKeys}
                    onChange={(e) =>
                      updateRow(row.id, {
                        estimatedValueLost: sanitizeNonNegative(e.target.value),
                      })
                    }
                    placeholder="0"
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono font-bold text-slate-900"
                  />
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={row.estimatedValueSeized}
                    onKeyDown={blockInvalidNumberKeys}
                    onChange={(e) =>
                      updateRow(row.id, {
                        estimatedValueSeized: sanitizeNonNegative(e.target.value),
                      })
                    }
                    placeholder="0"
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono"
                  />
                </td>
                <td className="p-1.5 border-r border-slate-200">
                  <input
                    type="text"
                    value={row.description}
                    onChange={(e) => updateRow(row.id, { description: e.target.value })}
                    placeholder="Enter description..."
                    className="w-full p-1.5 rounded border border-slate-300 bg-white text-xs"
                  />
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
            ))}
          </tbody>
        </table>
      </div>

      {/* Action buttons under the grid */}
      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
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
          <span>Add more</span>
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleSubmitToPropertyList}
          className="bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold gap-1 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add to Property List</span>
        </Button>
      </div>
    </div>
  );
}
