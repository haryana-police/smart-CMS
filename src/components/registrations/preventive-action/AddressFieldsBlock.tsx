"use client";

import React from "react";
import {
  getStatesList,
  getDistrictsForState,
  getPoliceStationsForDistrict,
} from "@/lib/jurisdictionData";
import type { PreventiveActionAddress } from "@/types/preventiveAction";

interface AddressFieldsBlockProps {
  title: string;
  address: PreventiveActionAddress;
  onChange: (next: PreventiveActionAddress) => void;
  disabled?: boolean;
  requiredVillage?: boolean;
  requiredRegion?: boolean;
}

const inputCls =
  "w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-xs font-medium text-slate-700 mb-1";

export function AddressFieldsBlock({
  title,
  address,
  onChange,
  disabled = false,
  requiredVillage = false,
  requiredRegion = false,
}: AddressFieldsBlockProps) {
  const states = getStatesList();
  const districts = getDistrictsForState(address.state || "Haryana");
  const policeStations = getPoliceStationsForDistrict(
    address.state || "Haryana",
    address.district || ""
  );

  const set = (patch: Partial<PreventiveActionAddress>) => {
    onChange({ ...address, ...patch });
  };

  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-100 pb-1.5">
        {title}
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div>
          <label className={labelCls}>House No.</label>
          <input
            type="text"
            className={inputCls}
            disabled={disabled}
            value={address.houseNo}
            onChange={(e) => set({ houseNo: e.target.value })}
            placeholder="e.g. 124/B"
          />
        </div>
        <div>
          <label className={labelCls}>Street Name</label>
          <input
            type="text"
            className={inputCls}
            disabled={disabled}
            value={address.streetName}
            onChange={(e) => set({ streetName: e.target.value })}
            placeholder="Street / Gali"
          />
        </div>
        <div>
          <label className={labelCls}>Colony / Locality / Area</label>
          <input
            type="text"
            className={inputCls}
            disabled={disabled}
            value={address.colony}
            onChange={(e) => set({ colony: e.target.value })}
            placeholder="Colony / Sector"
          />
        </div>
        <div>
          <label className={labelCls}>
            Village / Town / City {requiredVillage && <span className="text-red-500">*</span>}
          </label>
          <input
            type="text"
            className={inputCls}
            disabled={disabled}
            value={address.villageTownCity}
            onChange={(e) => set({ villageTownCity: e.target.value })}
            placeholder="Village / Town / City"
          />
        </div>
        <div>
          <label className={labelCls}>Tehsil / Block / Mandal</label>
          <input
            type="text"
            className={inputCls}
            disabled={disabled}
            value={address.tehsil}
            onChange={(e) => set({ tehsil: e.target.value })}
            placeholder="Tehsil / Block"
          />
        </div>
        <div>
          <label className={labelCls}>
            Country {requiredRegion && <span className="text-red-500">*</span>}
          </label>
          <input
            type="text"
            className={inputCls}
            disabled={disabled}
            value={address.country || "India"}
            onChange={(e) => set({ country: e.target.value })}
          />
        </div>
        <div>
          <label className={labelCls}>
            State {requiredRegion && <span className="text-red-500">*</span>}
          </label>
          <select
            className={inputCls}
            disabled={disabled}
            value={address.state}
            onChange={(e) => {
              const nextState = e.target.value;
              set({ state: nextState, district: "", policeStation: "" });
            }}
          >
            <option value="">Select State</option>
            {states.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>
            District {requiredRegion && <span className="text-red-500">*</span>}
          </label>
          <select
            className={inputCls}
            disabled={disabled}
            value={address.district}
            onChange={(e) => {
              set({ district: e.target.value, policeStation: "" });
            }}
          >
            <option value="">Select District</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
            {address.district && !districts.includes(address.district) && (
              <option value={address.district}>{address.district}</option>
            )}
          </select>
        </div>
        <div>
          <label className={labelCls}>Police Station</label>
          <select
            className={inputCls}
            disabled={disabled}
            value={address.policeStation}
            onChange={(e) => set({ policeStation: e.target.value })}
          >
            <option value="">Select Police Station</option>
            {policeStations.map((ps) => (
              <option key={ps} value={ps}>
                {ps}
              </option>
            ))}
            {address.policeStation && !policeStations.includes(address.policeStation) && (
              <option value={address.policeStation}>{address.policeStation}</option>
            )}
          </select>
        </div>
        <div>
          <label className={labelCls}>Pincode</label>
          <input
            type="text"
            maxLength={6}
            className={inputCls}
            disabled={disabled}
            value={address.pincode}
            onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, "") })}
            placeholder="6-digit Pincode"
          />
        </div>
      </div>
    </div>
  );
}
