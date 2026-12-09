"use client";

import React, { useState, useEffect } from "react";
import { Search, Plus, Pencil, Trash2, X, Upload } from "lucide-react";
import type { PropertySeizureFormData } from "@/app/fir-workspace/property-seizure/page";

interface CmsPropertySeizureFormProps {
  formData: PropertySeizureFormData;
  setFormData: React.Dispatch<React.SetStateAction<PropertySeizureFormData>>;
  onSaveToFir: () => void;
  isSavingToFir: boolean;
}

type MainTab = "general" | "property" | "person" | "witness" | "place";

interface SeizedPropertyRow {
  id: string;
  category: string;
  propertyType: string;
  nature: string;
  belongsTo: string;
  identificationRequired: "Yes" | "No";
  perishableType: "Perishable" | "Non Perishable";
  actionTaken: string;
  signatureOn: "Packet" | "Body";
  estimatedValueLost: string;
  estimatedValueSeized: string;
  // Arms & Ammunition
  make: string;
  armCategory: string;
  typeOfFireArm: string;
  subTypeOfFireArm: string;
  countryOfOrigin: string;
  weaponNumber: string;
  quantity: string;
  manufacturer: string;
  model: string;
  bore: string;
  specialMarks: string;
  insuranceName: string;
  insuranceCertNo: string;
  remarks: string;
  // Jewellery
  jewelleryType: string;
  weight: string;
  weightUnit: string;
  // Generic category-specific details for Narcotics, Explosives, Currency, Automobiles, Electronics, Documents, Other
  extraDetails?: Record<string, string>;
}

interface PersonRow {
  id: string;
  uid: string;
  firstName: string;
  middleName: string;
  lastName: string;
  alias: string;
  relationType: string;
  relativeName: string;
  occupation: string;
  isProfessionalReceiver: "Yes" | "No";
  gender: string;
  dob: string;
  yob: string;
  age: string;
  ageRange: string;
  personType: string;
  houseNo: string;
  streetName: string;
  colony: string;
  city: string;
  tehsil: string;
  country: string;
  state: string;
  district: string;
  policeStation: string;
  pincode: string;
  sameAsPresent: "Yes" | "No";
  permHouseNo?: string;
  permStreetName?: string;
  permColony?: string;
  permCity?: string;
  permCountry?: string;
  permState?: string;
  permDistrict?: string;
  permPoliceStation?: string;
}

interface WitnessRow {
  id: string;
  selected: boolean;
  uid: string;
  firstName: string;
  middleName: string;
  lastName: string;
  alias: string;
  gender: string;
  relationType: string;
  relativeName: string;
  maritalStatus: string;
  landline: string;
  email: string;
  mobiles: string[];
  dob: string;
  yob: string;
  age: string;
  ageRange: string;
  nationality: string;
  occupation: string;
  houseNo: string;
  streetName: string;
  colony: string;
  city: string;
  tehsil: string;
  country: string;
  state: string;
  district: string;
  policeStation: string;
  pincode: string;
  sameAsPresent: "Yes" | "No";
  permHouseNo?: string;
  permStreetName?: string;
  permColony?: string;
  permCity?: string;
  permTehsil?: string;
  permCountry?: string;
  permState?: string;
  permDistrict?: string;
  permPoliceStation?: string;
  permPincode?: string;
  evidenceType: string;
  statement: string;
}

const PROPERTY_CATEGORIES = [
  "ARMS AND AMMUNITION",
  "JEWELLERY",
  "NARCOTICS / DRUGS",
  "EXPLOSIVES",
  "COUNTERFEIT CURRENCY",
  "AUTOMOBILES",
  "ELECTRONICS",
  "DOCUMENTS",
  "OTHER",
];

const NATURE_OPTIONS = ["Select", "RECOVERED", "SEIZED"];

const BELONGS_TO_OPTIONS = [
  "Select",
  "ABANDONED",
  "ACCUSED",
  "COMMERCIAL",
  "COMPLAINANT",
  "Exhibits collected from the spot",
  "GOVT.PROPERTY",
  "Other",
  "OWNER",
  "SUSPECT",
  "UNCLAIMED",
  "VICTIM",
];

const BORE_OPTIONS = [
  "Select",
  ".22",
  ".32",
  ".38",
  ".45",
  "12 bore",
  "7.62 MM",
  "9 MM",
  "Others",
];

const WEIGHT_UNIT_OPTIONS = [
  "Select",
  "KILOGRAMS",
  "GRAMS",
  "CARATS",
  "MILLIGRAMS",
];

const RELATION_TYPES = [
  "Select",
  "Father",
  "Mother",
  "Guardian",
  "Husband",
  "Wife",
];

const HARYANA_DISTRICTS = [
  "Select",
  "AMBALA",
  "BHIWANI",
  "CHARKHI DADRI",
  "FARIDABAD",
  "FATEHABAD",
  "GURUGRAM",
  "HISAR",
  "JHAJJAR",
  "JIND",
  "KAITHAL",
  "KARNAL",
  "KURUKSHETRA",
  "MAHENDRAGARH",
  "NUH",
  "PALWAL",
  "PANCHKULA",
  "PANIPAT",
  "REWARI",
  "ROHTAK",
  "SIRSA",
  "SONIPAT",
  "YAMUNANAGAR",
];

const POLICE_STATIONS = [
  "Select",
  "CHANDIMANDIR",
  "KALKA",
  "MANSA DEVI COMPLEX",
  "PANCHKULA SECTOR-5",
  "PINJORE",
  "SECTOR-14",
  "SECTOR-20",
  "TRAFFIC",
  "WOMEN POLICE STATION, PANCHKULA",
  "PS Industrial Sector 29 Panipat",
];

export function CmsPropertySeizureForm({
  formData,
  setFormData,
  onSaveToFir,
  isSavingToFir,
}: CmsPropertySeizureFormProps) {
  const [activeTab, setActiveTab] = useState<MainTab>("general");
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [draftSavedMsg, setDraftSavedMsg] = useState("");

  // Tab 1: General Information
  const [gdNumber, setGdNumber] = useState("");
  const [gdDate, setGdDate] = useState("");
  const [isGdModalOpen, setIsGdModalOpen] = useState(false);

  // Tab 2: Property Details
  const [firProperties, setFirProperties] = useState<
    { id: string; selected: boolean; category: string; type: string; nature: string; value: string }[]
  >([]);

  const [seizedProperties, setSeizedProperties] = useState<SeizedPropertyRow[]>([]);
  const [editingProperty, setEditingProperty] = useState<SeizedPropertyRow | null>(null);

  // Tab 3: Person from whom property is recovered
  const [persons, setPersons] = useState<PersonRow[]>([]);
  const [editingPerson, setEditingPerson] = useState<PersonRow | null>(null);
  const [personSubTab, setPersonSubTab] = useState<"personal" | "address">("personal");

  // Tab 4: Witness Details
  const [witnesses, setWitnesses] = useState<WitnessRow[]>([]);
  const [editingWitness, setEditingWitness] = useState<WitnessRow | null>(null);
  const [witnessSubTab, setWitnessSubTab] = useState<
    "personal" | "other" | "address" | "statement"
  >("personal");
  const [newMobileInput, setNewMobileInput] = useState("");

  // Tab 5: Place Details
  const [placeState, setPlaceState] = useState("HARYANA");
  const [placeDescription, setPlaceDescription] = useState("");
  const [placeGrounds, setPlaceGrounds] = useState(
    formData.seizureGrounds?.[0]?.text || ""
  );
  const [placeRemarks, setPlaceRemarks] = useState("");
  const [placeDetailsText, setPlaceDetailsText] = useState(
    formData.propertySummaryLines?.[0]?.text || ""
  );
  const [uploadedFileName, setUploadedFileName] = useState("");

  // Sync seizedProperties -> formData.seizedArticles & propertyType checkboxes
  useEffect(() => {
    if (seizedProperties.length === 0) return;
    const totalVal = seizedProperties.reduce(
      (sum, p) => sum + (parseFloat(p.estimatedValueSeized.replace(/,/g, "")) || 0),
      0
    );
    setFormData((prev) => ({
      ...prev,
      estimatedValue: totalVal > 0 ? totalVal.toLocaleString("en-IN") : prev.estimatedValue,
      propertyTypeArms: seizedProperties.some((p) => p.category === "ARMS AND AMMUNITION"),
      propertyTypeGoldSilver: seizedProperties.some((p) => p.category === "JEWELLERY"),
      propertyTypeNarcotics: seizedProperties.some((p) => p.category === "NARCOTICS / DRUGS"),
      propertyTypeExplosive: seizedProperties.some((p) => p.category === "EXPLOSIVES"),
      propertyTypeFakeNotes: seizedProperties.some((p) => p.category === "COUNTERFEIT CURRENCY"),
      isIdentificationRequired: seizedProperties.some(
        (p) => p.identificationRequired === "Yes"
      )
        ? "Yes"
        : "No",
      seizedArticles: seizedProperties.map((p, idx) => ({
        id: p.id,
        srNo: String(idx + 1),
        description: `${p.category} - ${p.propertyType}${p.bore && p.bore !== "Select" ? ` (${p.bore})` : ""}`,
        sealDetails: `Signature on ${p.signatureOn}`,
      })),
    }));
  }, [seizedProperties, setFormData]);

  // Sync first person -> formData person fields
  useEffect(() => {
    if (persons.length === 0) return;
    const p = persons[0];
    const fullName = [p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ");
    const fullAddr = [p.houseNo, p.streetName, p.colony, p.city, p.district, p.state]
      .filter((x) => x && x !== "Select")
      .join(", ");
    setFormData((prev) => ({
      ...prev,
      personName: fullName || prev.personName,
      fatherName: p.relativeName || prev.fatherName,
      gender: p.gender !== "Select" ? p.gender : prev.gender,
      age: p.age || prev.age,
      occupation: p.occupation !== "Select" ? p.occupation : prev.occupation,
      address: fullAddr || prev.address,
      isProfessionalReceiver: p.isProfessionalReceiver,
    }));
  }, [persons, setFormData]);

  // Sync witnesses -> formData.witnesses
  useEffect(() => {
    if (witnesses.length === 0) return;
    setFormData((prev) => ({
      ...prev,
      witnesses: witnesses.map((w) => ({
        id: w.id,
        name: [w.firstName, w.middleName, w.lastName].filter(Boolean).join(" "),
        addressAndPhone: [w.city, w.district, w.state, w.mobiles[0]]
          .filter((x) => x && x !== "Select")
          .join(", "),
      })),
    }));
  }, [witnesses, setFormData]);

  const parseActsAndSections = (raw: string) => {
    const text = (raw || "").trim();
    if (!text) return [];

    // Split by semicolon, newline, or pipe (each group represents an Act + its Sections)
    const groups = text
      .split(/[;\n|]+/)
      .map((g) => g.trim())
      .filter(Boolean);

    return groups.map((group, idx) => {
      // 1. Explicit separator: "Act - Sections" or "Act: Sections"
      const sepMatch = group.match(/^(.+?)\s*(?:-|–|:)\s*(.+)$/);
      if (sepMatch) {
        const left = sepMatch[1].trim();
        const right = sepMatch[2].trim();
        // If left is purely section numbers (e.g. "318(4), 61(2) - BNS"), swap
        if (/^(?:sections?|sec\.?|u\/s)?\s*\d/i.test(left) && !/^\d/.test(right)) {
          return { srNo: idx + 1, act: right, section: left };
        }
        return { srNo: idx + 1, act: left, section: right };
      }

      // 2. Starts with section number(s) followed by Act name: e.g. "318(4), 61(2) BNS" or "Section 318(4), 61(2) BNS"
      const secFirstMatch = group.match(
        /^(?:sections?|sec\.?|u\/s)?\s*(\d[\dA-Za-z(),./\s-]*?)\s+([A-Za-z][A-Za-z0-9\s.&()/-]*)$/i
      );
      if (secFirstMatch) {
        return {
          srNo: idx + 1,
          act: secFirstMatch[2].trim(),
          section: secFirstMatch[1].trim(),
        };
      }

      // 3. Starts with Act name (optionally with year) followed by section number(s): e.g. "IPC 420, 406" or "BNS 2023 115(2)"
      const actFirstMatch = group.match(
        /^([A-Za-z][A-Za-z\s.&()-]*?(?:\s+\d{4})?)\s+(\d[\dA-Za-z(),./\s-]*)$/
      );
      if (actFirstMatch) {
        return {
          srNo: idx + 1,
          act: actFirstMatch[1].trim(),
          section: actFirstMatch[2].trim(),
        };
      }

      return { srNo: idx + 1, act: group, section: "-" };
    });
  };

  const parsedActs = parseActsAndSections(formData.actsAndSections || "");

  const handleAddToSeizure = () => {
    const selected = firProperties.filter((fp) => fp.selected);
    if (selected.length === 0) return;
    const newRows: SeizedPropertyRow[] = selected.map((fp) => ({
      id: `sp-${Date.now()}-${fp.id}`,
      category: fp.category,
      propertyType: fp.type,
      nature: "SEIZED",
      belongsTo: "Select",
      identificationRequired: "No",
      perishableType: "Non Perishable",
      actionTaken: "Select",
      signatureOn: "Packet",
      estimatedValueLost: fp.value,
      estimatedValueSeized: fp.value,
      make: "COUNTRY MADE",
      armCategory: "FIRE ARMS",
      typeOfFireArm: "Pistol",
      subTypeOfFireArm: "PISTOL .32",
      countryOfOrigin: "INDIA",
      weaponNumber: "",
      quantity: "1",
      manufacturer: "Select",
      model: "2016",
      bore: ".32",
      specialMarks: "",
      insuranceName: "",
      insuranceCertNo: "",
      remarks: "",
      jewelleryType: fp.type,
      weight: "",
      weightUnit: "Select",
    }));
    setSeizedProperties((prev) => [...prev, ...newRows]);
  };

  const openNewPropertyModal = () => {
    setEditingProperty({
      id: `sp-${Date.now()}`,
      category: "ARMS AND AMMUNITION",
      propertyType: "",
      nature: "Select",
      belongsTo: "Select",
      identificationRequired: "No",
      perishableType: "Non Perishable",
      actionTaken: "Select",
      signatureOn: "Packet",
      estimatedValueLost: "",
      estimatedValueSeized: "",
      make: "",
      armCategory: "",
      typeOfFireArm: "",
      subTypeOfFireArm: "",
      countryOfOrigin: "",
      weaponNumber: "",
      quantity: "",
      manufacturer: "Select",
      model: "",
      bore: "Select",
      specialMarks: "",
      insuranceName: "",
      insuranceCertNo: "",
      remarks: "",
      jewelleryType: "",
      weight: "",
      weightUnit: "Select",
    });
  };

  const openNewPersonModal = () => {
    setPersonSubTab("personal");
    setEditingPerson({
      id: `per-${Date.now()}`,
      uid: "",
      firstName: "",
      middleName: "",
      lastName: "",
      alias: "",
      relationType: "Select",
      relativeName: "",
      occupation: "Select",
      isProfessionalReceiver: "No",
      gender: "Select",
      dob: "",
      yob: "",
      age: "",
      ageRange: "",
      personType: "Accused",
      houseNo: "",
      streetName: "",
      colony: "",
      city: "",
      tehsil: "",
      country: "INDIA",
      state: "HARYANA",
      district: "Select",
      policeStation: "Select",
      pincode: "",
      sameAsPresent: "Yes",
    });
  };

  const openNewWitnessModal = () => {
    setWitnessSubTab("personal");
    setNewMobileInput("");
    setEditingWitness({
      id: `wit-${Date.now()}`,
      selected: true,
      uid: "",
      firstName: "",
      middleName: "",
      lastName: "",
      alias: "",
      gender: "Male",
      relationType: "Select",
      relativeName: "",
      maritalStatus: "Select",
      landline: "",
      email: "",
      mobiles: [],
      dob: "",
      yob: "",
      age: "",
      ageRange: "",
      nationality: "INDIA",
      occupation: "Select",
      houseNo: "",
      streetName: "",
      colony: "",
      city: "",
      tehsil: "",
      country: "INDIA",
      state: "HARYANA",
      district: "PANCHKULA",
      policeStation: "PANCHKULA SECTOR-5",
      pincode: "",
      sameAsPresent: "Yes",
      evidenceType: "Select",
      statement: "",
    });
  };

  const tabHasErrors = (tab: MainTab): boolean => {
    if (!showValidationErrors) return false;
    if (tab === "general") {
      return !formData.firNumber?.trim() || !formData.seizureDate?.trim() || !gdNumber.trim();
    }
    if (tab === "property") {
      return seizedProperties.length === 0;
    }
    if (tab === "person") {
      return persons.length === 0;
    }
    if (tab === "witness") {
      return witnesses.length === 0;
    }
    if (tab === "place") {
      return (
        !formData.seizureDate?.trim() ||
        !formData.seizureTime?.trim() ||
        !placeState.trim() ||
        !formData.district ||
        formData.district === "Select" ||
        !formData.policeStation ||
        formData.policeStation === "Select" ||
        !formData.seizurePlace?.trim() ||
        !placeDescription.trim() ||
        !placeGrounds.trim() ||
        !placeDetailsText.trim()
      );
    }
    return false;
  };

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(
        `iif4_draft_${formData.firNumber || "default"}`,
        JSON.stringify({
          gdNumber,
          gdDate,
          seizedProperties,
          persons,
          witnesses,
          placeState,
          placeDescription,
          placeGrounds,
          placeRemarks,
          placeDetailsText,
        })
      );
      setDraftSavedMsg("Draft Saved");
      setTimeout(() => setDraftSavedMsg(""), 2500);
    } catch {
      // ignore storage errors
    }
  };

  const handleClearCurrentTab = () => {
    if (activeTab === "general") {
      setGdNumber("");
      setGdDate("");
      setFormData((prev) => ({ ...prev, firNumber: "", seizureDate: "", actsAndSections: "" }));
    } else if (activeTab === "property") {
      setSeizedProperties([]);
    } else if (activeTab === "person") {
      setPersons([]);
    } else if (activeTab === "witness") {
      setWitnesses([]);
    } else if (activeTab === "place") {
      setPlaceDescription("");
      setPlaceGrounds("");
      setPlaceRemarks("");
      setPlaceDetailsText("");
      setUploadedFileName("");
      setFormData((prev) => ({
        ...prev,
        seizureTime: "",
        district: "Select",
        policeStation: "Select",
        seizurePlace: "",
      }));
    }
  };

  const handleValidatedSubmit = () => {
    const allTabs: MainTab[] = ["general", "property", "person", "witness", "place"];
    setShowValidationErrors(true);
    const hasAnyError = allTabs.some((t) => {
      if (t === "general") {
        return !formData.firNumber?.trim() || !formData.seizureDate?.trim() || !gdNumber.trim();
      }
      if (t === "property") return seizedProperties.length === 0;
      if (t === "person") return persons.length === 0;
      if (t === "witness") return witnesses.length === 0;
      if (t === "place") {
        return (
          !formData.seizureDate?.trim() ||
          !formData.seizureTime?.trim() ||
          !placeState.trim() ||
          !formData.district ||
          formData.district === "Select" ||
          !formData.policeStation ||
          formData.policeStation === "Select" ||
          !formData.seizurePlace?.trim() ||
          !placeDescription.trim() ||
          !placeGrounds.trim() ||
          !placeDetailsText.trim()
        );
      }
      return false;
    });
    if (hasAnyError) return;
    onSaveToFir();
  };

  const tabs: { key: MainTab; label: string }[] = [
    { key: "general", label: "General Information" },
    { key: "property", label: "Property Details" },
    { key: "person", label: "Person from whom the property is recovered" },
    { key: "witness", label: "Witness Details" },
    { key: "place", label: "Place Details" },
  ];

  return (
    <div className="bg-white border border-slate-300 rounded shadow-sm text-xs text-slate-800">
      {/* CMS Header Bar */}
      <div className="bg-[#eef3f8] border-b border-slate-300 px-3 py-2 flex items-center justify-between">
        <span className="font-bold text-[#1b4f72] text-sm">
          Preparation of Seizure Memo (IIF-IV)
        </span>
        <span className="text-[11px] text-red-600 font-semibold">*Mandatory Fields</span>
      </div>

      {/* 5-Tab Bar */}
      <div className="flex flex-wrap border-b border-slate-300 bg-[#d9e5f3] px-2 pt-1.5 gap-1">
        {tabs.map((t) => {
          const hasErr = tabHasErrors(t.key);
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              className={`px-3 py-1.5 font-semibold rounded-t border border-b-0 text-xs cursor-pointer transition-colors flex items-center gap-1.5 ${
                activeTab === t.key
                  ? "bg-[#2c5d8f] text-white border-[#2c5d8f]"
                  : hasErr
                  ? "bg-red-50 text-red-700 border-red-400 hover:bg-red-100"
                  : "bg-[#eaf1f8] text-[#1b4f72] border-slate-300 hover:bg-white"
              }`}
            >
              <span>{t.label}</span>
              {hasErr && <span className="w-2 h-2 rounded-full bg-red-600 inline-block" />}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="p-4 min-h-[340px]">
        {/* TAB 1: GENERAL INFORMATION */}
        {activeTab === "general" && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl">
              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  FIR<span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formData.firNumber}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, firNumber: e.target.value }))
                  }
                  className={`border rounded px-2 py-1 w-48 ${
                    showValidationErrors && !formData.firNumber?.trim()
                      ? "border-red-500 bg-red-50"
                      : "border-slate-300 bg-slate-50"
                  }`}
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="w-56 font-semibold text-slate-700">
                  Date of Preparation of Seizure Memo<span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formData.seizureDate}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, seizureDate: e.target.value }))
                  }
                  placeholder="DD/MM/YYYY"
                  className={`border rounded px-2 py-1 w-40 ${
                    showValidationErrors && !formData.seizureDate?.trim()
                      ? "border-red-500 bg-red-50"
                      : "border-slate-300"
                  }`}
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  GD/DD/DD Number<span className="text-red-600">*</span>
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={gdNumber}
                    onChange={(e) => setGdNumber(e.target.value)}
                    className={`border rounded px-2 py-1 w-36 ${
                      showValidationErrors && !gdNumber.trim()
                        ? "border-red-500 bg-red-50"
                        : "border-slate-300"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setIsGdModalOpen(true)}
                    className="p-1.5 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 cursor-pointer"
                    title="Search & View General Diary"
                  >
                    <Search className="w-3.5 h-3.5 text-slate-700" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="w-56 font-semibold text-slate-700">GD Date</label>
                <input
                  type="text"
                  value={gdDate}
                  readOnly
                  className="border border-slate-300 rounded px-2 py-1 w-40 bg-slate-100"
                />
              </div>
            </div>

            {/* Acts & Sections Table */}
            <div className="mt-4">
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-[#2c5d8f] text-white">
                    <th className="border border-slate-300 px-2 py-1.5 text-left w-16">
                      S.No.
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">
                      Acts
                    </th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">
                      Sections
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {parsedActs.map((row) => (
                    <tr key={row.srNo} className="odd:bg-white even:bg-slate-50">
                      <td className="border border-slate-300 px-2 py-1">{row.srNo}</td>
                      <td className="border border-slate-300 px-2 py-1">{row.act}</td>
                      <td className="border border-slate-300 px-2 py-1">{row.section}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-end mt-2">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, actsAndSections: "" }))
                  }
                  className="px-3 py-1 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PROPERTY DETAILS */}
        {activeTab === "property" && (
          <div className="space-y-4">
            {/* Upper Table: FIR Properties */}
            <table className="w-full border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-[#2c5d8f] text-white">
                  <th className="border border-slate-300 px-2 py-1.5 w-14">S.No.</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Property Category
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Property Type
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Nature of the Property Seized
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">
                    Estimated Value (Lost / Stolen / Involved) (In INR)
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-12 text-center">
                    Select
                  </th>
                </tr>
              </thead>
              <tbody>
                {firProperties.map((fp, idx) => (
                  <tr key={fp.id} className="odd:bg-white even:bg-slate-50">
                    <td className="border border-slate-300 px-2 py-1 text-center">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2 py-1">{fp.category}</td>
                    <td className="border border-slate-300 px-2 py-1">{fp.type}</td>
                    <td className="border border-slate-300 px-2 py-1">{fp.nature}</td>
                    <td className="border border-slate-300 px-2 py-1 text-right">
                      {fp.value}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-center">
                      <input
                        type="checkbox"
                        checked={fp.selected}
                        onChange={(e) =>
                          setFirProperties((prev) =>
                            prev.map((item) =>
                              item.id === fp.id
                                ? { ...item, selected: e.target.checked }
                                : item
                            )
                          )
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={openNewPropertyModal}
                className="px-3 py-1 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 font-semibold cursor-pointer flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add More
              </button>
              <button
                type="button"
                onClick={handleAddToSeizure}
                className="px-3 py-1 bg-[#2c5d8f] text-white rounded hover:bg-[#234b73] font-semibold cursor-pointer"
              >
                Add to Seizure
              </button>
            </div>

            {/* Lower Table: Seized Properties */}
            <table className="w-full border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-[#2c5d8f] text-white">
                  <th className="border border-slate-300 px-2 py-1.5 w-14">S.No.</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Property Category
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Property Type
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Nature of the Property Seized
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-right">
                    Estimated Value (Seized / Recovered)(In INR)
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">
                    Edit
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">
                    Delete
                  </th>
                </tr>
              </thead>
              <tbody>
                {seizedProperties.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-slate-300 px-2 py-4 text-center text-slate-500"
                    >
                      No Record Found
                    </td>
                  </tr>
                ) : (
                  seizedProperties.map((sp, idx) => (
                    <tr key={sp.id} className="odd:bg-white even:bg-slate-50">
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">{sp.category}</td>
                      <td className="border border-slate-300 px-2 py-1">
                        {sp.propertyType}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">{sp.nature}</td>
                      <td className="border border-slate-300 px-2 py-1 text-right">
                        {sp.estimatedValueSeized}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => setEditingProperty(sp)}
                          className="text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setSeizedProperties((prev) =>
                              prev.filter((item) => item.id !== sp.id)
                            )
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 3: PERSON FROM WHOM THE PROPERTY IS RECOVERED */}
        {activeTab === "person" && (
          <div className="space-y-3">
            <table className="w-full border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-[#2c5d8f] text-white">
                  <th className="border border-slate-300 px-2 py-1.5 w-14">S.No.</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Person Name
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Address
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Person Type
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">
                    Edit
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">
                    Delete
                  </th>
                </tr>
              </thead>
              <tbody>
                {persons.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="border border-slate-300 px-2 py-4 text-center text-slate-500"
                    >
                      No Record Found
                    </td>
                  </tr>
                ) : (
                  persons.map((p, idx) => (
                    <tr key={p.id} className="odd:bg-white even:bg-slate-50">
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">
                        {[p.firstName, p.middleName, p.lastName].filter(Boolean).join(" ")}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">
                        {[p.city, p.district, p.state]
                          .filter((x) => x && x !== "Select")
                          .join(", ")}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">{p.personType}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setPersonSubTab("personal");
                            setEditingPerson(p);
                          }}
                          className="text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setPersons((prev) => prev.filter((item) => item.id !== p.id))
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={openNewPersonModal}
                className="px-3 py-1 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 font-semibold cursor-pointer"
              >
                Add Existing
              </button>
              <button
                type="button"
                onClick={openNewPersonModal}
                className="px-3 py-1 bg-[#2c5d8f] text-white rounded hover:bg-[#234b73] font-semibold cursor-pointer"
              >
                Add More
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: WITNESS DETAILS */}
        {activeTab === "witness" && (
          <div className="space-y-3">
            <table className="w-full border-collapse border border-slate-300 text-xs">
              <thead>
                <tr className="bg-[#2c5d8f] text-white">
                  <th className="border border-slate-300 px-2 py-1.5 w-14">S.No.</th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Witness Name
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Address
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 text-left">
                    Type of Evidence to be Tendered
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">
                    Edit
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-16 text-center">
                    Delete
                  </th>
                  <th className="border border-slate-300 px-2 py-1.5 w-12 text-center">
                    Select
                  </th>
                </tr>
              </thead>
              <tbody>
                {witnesses.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="border border-slate-300 px-2 py-4 text-center text-slate-500"
                    >
                      No Record Found
                    </td>
                  </tr>
                ) : (
                  witnesses.map((w, idx) => (
                    <tr key={w.id} className="odd:bg-white even:bg-slate-50">
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        {idx + 1}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">
                        {[w.firstName, w.middleName, w.lastName].filter(Boolean).join(" ")}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">
                        {[w.city, w.district, w.state]
                          .filter((x) => x && x !== "Select")
                          .join(", ")}
                      </td>
                      <td className="border border-slate-300 px-2 py-1">
                        {w.evidenceType}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setWitnessSubTab("personal");
                            setEditingWitness(w);
                          }}
                          className="text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            setWitnesses((prev) =>
                              prev.filter((item) => item.id !== w.id)
                            )
                          }
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        <input
                          type="checkbox"
                          checked={w.selected}
                          onChange={(e) =>
                            setWitnesses((prev) =>
                              prev.map((item) =>
                                item.id === w.id
                                  ? { ...item, selected: e.target.checked }
                                  : item
                              )
                            )
                          }
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={openNewWitnessModal}
                className="px-3 py-1 bg-[#2c5d8f] text-white rounded hover:bg-[#234b73] font-semibold cursor-pointer"
              >
                Add More
              </button>
            </div>
          </div>
        )}

        {/* TAB 5: PLACE DETAILS */}
        {activeTab === "place" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  Date of Property seized/recovered<span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formData.seizureDate}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, seizureDate: e.target.value }))
                  }
                  placeholder="DD/MM/YYYY"
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  State<span className="text-red-600">*</span>
                </label>
                <select
                  value={placeState}
                  onChange={(e) => setPlaceState(e.target.value)}
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                >
                  <option value="HARYANA">HARYANA</option>
                  <option value="PUNJAB">PUNJAB</option>
                  <option value="DELHI">DELHI</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  District<span className="text-red-600">*</span>
                </label>
                <select
                  value={formData.district || "Select"}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, district: e.target.value }))
                  }
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                >
                  {HARYANA_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  Police Station<span className="text-red-600">*</span>
                </label>
                <select
                  value={formData.policeStation || "Select"}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, policeStation: e.target.value }))
                  }
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                >
                  {POLICE_STATIONS.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">
                  Place from Property seized/recovered
                  <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formData.seizurePlace}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, seizurePlace: e.target.value }))
                  }
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>

              <div className="flex items-start gap-2">
                <label className="w-52 font-semibold text-slate-700 pt-1">Remarks</label>
                <textarea
                  rows={2}
                  value={placeRemarks}
                  onChange={(e) => setPlaceRemarks(e.target.value)}
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="w-52 font-semibold text-slate-700">File upload</label>
                <label className="flex items-center gap-2 border border-slate-300 rounded px-2 py-1 bg-slate-50 cursor-pointer hover:bg-slate-100">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadedFileName || "Choose File"}</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) =>
                      setUploadedFileName(e.target.files?.[0]?.name || "")
                    }
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <label className="w-56 font-semibold text-slate-700">
                  Time of Property seized/recovered<span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  value={formData.seizureTime}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, seizureTime: e.target.value }))
                  }
                  placeholder="HH:MM"
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>

              <div className="flex items-start gap-2">
                <label className="w-56 font-semibold text-slate-700 pt-1">
                  Description of place from where property is seized/recovered
                  <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={2}
                  value={placeDescription}
                  onChange={(e) => setPlaceDescription(e.target.value)}
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>

              <div className="flex items-start gap-2">
                <label className="w-56 font-semibold text-slate-700 pt-1">
                  Circumstances or grounds for seizure
                  <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={2}
                  value={placeGrounds}
                  onChange={(e) => {
                    setPlaceGrounds(e.target.value);
                    setFormData((prev) => ({
                      ...prev,
                      seizureGrounds: [{ id: "g-1", text: e.target.value }],
                    }));
                  }}
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>

              <div className="flex items-start gap-2">
                <label className="w-56 font-semibold text-slate-700 pt-1">
                  Details of Property Seized or Recovered
                  <span className="text-red-600">*</span>
                </label>
                <textarea
                  rows={3}
                  value={placeDetailsText}
                  onChange={(e) => {
                    setPlaceDetailsText(e.target.value);
                    setFormData((prev) => ({
                      ...prev,
                      propertySummaryLines: [{ id: "s-1", text: e.target.value }],
                    }));
                  }}
                  placeholder="Enter characters between 20-1000"
                  className="border border-slate-300 rounded px-2 py-1 flex-1"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="bg-[#eef3f8] border-t border-slate-300 px-4 py-2 flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-3">
          {showValidationErrors && (
            <span className="text-[11px] text-red-600 font-bold">
              Please fill all mandatory (*) fields across all tabs.
            </span>
          )}
          {draftSavedMsg && (
            <span className="text-[11px] text-emerald-700 font-bold">{draftSavedMsg}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="px-3 py-1 bg-amber-600 text-white rounded hover:bg-amber-700 font-semibold cursor-pointer"
          >
            Save Draft
          </button>
          <button
            type="button"
            onClick={handleClearCurrentTab}
            className="px-3 py-1 bg-slate-100 border border-slate-300 rounded hover:bg-slate-200 font-semibold cursor-pointer"
          >
            Clear
          </button>
          {activeTab === "place" && (
            <button
              type="button"
              onClick={handleValidatedSubmit}
              disabled={isSavingToFir}
              className="px-4 py-1 bg-[#2c5d8f] text-white rounded hover:bg-[#234b73] font-semibold cursor-pointer"
            >
              {isSavingToFir ? "Saving..." : "Submit"}
            </button>
          )}
        </div>
      </div>

      {/* GD SEARCH MODAL */}
      {isGdModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded shadow-xl border border-slate-300 w-full max-w-2xl">
            <div className="bg-[#2c5d8f] text-white px-3 py-2 flex justify-between items-center font-bold">
              <span>Search & View General Diary</span>
              <button
                type="button"
                onClick={() => setIsGdModalOpen(false)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4">
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-[#2c5d8f] text-white">
                    <th className="border border-slate-300 px-2 py-1">Select</th>
                    <th className="border border-slate-300 px-2 py-1">GD/DD/DD Number</th>
                    <th className="border border-slate-300 px-2 py-1">General Diary Type</th>
                    <th className="border border-slate-300 px-2 py-1">Date/Time</th>
                    <th className="border border-slate-300 px-2 py-1">Subject</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-2 py-1 text-center">
                      <input
                        type="radio"
                        name="gdSelect"
                        defaultChecked
                        onChange={() => {
                          setGdNumber("001");
                          setGdDate(`${formData.seizureDate || "11/03/2019"} 16:16`);
                        }}
                      />
                    </td>
                    <td className="border border-slate-300 px-2 py-1">001</td>
                    <td className="border border-slate-300 px-2 py-1">Property Seizure</td>
                    <td className="border border-slate-300 px-2 py-1">
                      {formData.seizureDate || "11/03/2019"} 16:16
                    </td>
                    <td className="border border-slate-300 px-2 py-1">Property Seizure</td>
                  </tr>
                </tbody>
              </table>
              <div className="flex justify-end gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => setIsGdModalOpen(false)}
                  className="px-4 py-1 bg-[#2c5d8f] text-white rounded cursor-pointer"
                >
                  Submit
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PROPERTY EDIT / ADD MODAL */}
      {editingProperty && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded shadow-xl border border-slate-300 w-full max-w-4xl max-h-[90vh] overflow-y-auto">
            <div className="bg-[#2c5d8f] text-white px-3 py-2 flex justify-between items-center font-bold">
              <span>Property Information</span>
              <button
                type="button"
                onClick={() => setEditingProperty(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">
                    Property Category<span className="text-red-600">*</span>
                  </label>
                  <select
                    value={editingProperty.category}
                    onChange={(e) =>
                      setEditingProperty({ ...editingProperty, category: e.target.value })
                    }
                    className="border border-slate-300 rounded px-2 py-1 flex-1"
                  >
                    {PROPERTY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">Property Type</label>
                  <div className="flex gap-3">
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingProperty.perishableType === "Perishable"}
                        onChange={() =>
                          setEditingProperty({
                            ...editingProperty,
                            perishableType: "Perishable",
                          })
                        }
                      />
                      Perishable
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingProperty.perishableType === "Non Perishable"}
                        onChange={() =>
                          setEditingProperty({
                            ...editingProperty,
                            perishableType: "Non Perishable",
                          })
                        }
                      />
                      Non Perishable
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">
                    Nature of Property<span className="text-red-600">*</span>
                  </label>
                  <select
                    value={editingProperty.nature}
                    onChange={(e) =>
                      setEditingProperty({ ...editingProperty, nature: e.target.value })
                    }
                    className="border border-slate-300 rounded px-2 py-1 flex-1"
                  >
                    {NATURE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">Action Taken</label>
                  <select
                    value={editingProperty.actionTaken}
                    onChange={(e) =>
                      setEditingProperty({
                        ...editingProperty,
                        actionTaken: e.target.value,
                      })
                    }
                    className="border border-slate-300 rounded px-2 py-1 flex-1"
                  >
                    <option value="Select">Select</option>
                    <option value="Seized">Seized</option>
                    <option value="Sealed">Sealed</option>
                    <option value="Deposited in Malkhana">Deposited in Malkhana</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">
                    Property Belongs To<span className="text-red-600">*</span>
                  </label>
                  <select
                    value={editingProperty.belongsTo}
                    onChange={(e) =>
                      setEditingProperty({
                        ...editingProperty,
                        belongsTo: e.target.value,
                      })
                    }
                    className="border border-slate-300 rounded px-2 py-1 flex-1"
                  >
                    {BELONGS_TO_OPTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">
                    Signature Obtained on Packet/Body<span className="text-red-600">*</span>
                  </label>
                  <div className="flex gap-3">
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingProperty.signatureOn === "Packet"}
                        onChange={() =>
                          setEditingProperty({ ...editingProperty, signatureOn: "Packet" })
                        }
                      />
                      Packet
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingProperty.signatureOn === "Body"}
                        onChange={() =>
                          setEditingProperty({ ...editingProperty, signatureOn: "Body" })
                        }
                      />
                      Body
                    </label>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="w-44 font-semibold">
                    Identification Required?<span className="text-red-600">*</span>
                  </label>
                  <div className="flex gap-3">
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingProperty.identificationRequired === "Yes"}
                        onChange={() =>
                          setEditingProperty({
                            ...editingProperty,
                            identificationRequired: "Yes",
                          })
                        }
                      />
                      Yes
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingProperty.identificationRequired === "No"}
                        onChange={() =>
                          setEditingProperty({
                            ...editingProperty,
                            identificationRequired: "No",
                          })
                        }
                      />
                      No
                    </label>
                  </div>
                </div>
              </div>

              {/* Category-Specific: ARMS AND AMMUNITION */}
              {editingProperty.category === "ARMS AND AMMUNITION" && (
                <div>
                  <div className="border-b border-slate-300 font-bold text-[#1e3a5f] pb-1 mb-3">
                    General/Fire Arms
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Left Column */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Made<span className="text-red-600">*</span>
                        </label>
                        <select
                          value={editingProperty.make}
                          onChange={(e) =>
                            setEditingProperty({ ...editingProperty, make: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="">Select</option>
                          <option value="COUNTRY MADE">COUNTRY MADE</option>
                          <option value="FACTORY MADE">FACTORY MADE</option>
                          <option value="FOREIGN MADE">FOREIGN MADE</option>
                          <option value="INDIGENOUS">INDIGENOUS</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Category<span className="text-red-600">*</span>
                        </label>
                        <select
                          value={editingProperty.armCategory}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              armCategory: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="">Select</option>
                          <option value="FIRE ARMS">FIRE ARMS</option>
                          <option value="AMMUNITION">AMMUNITION</option>
                          <option value="EXPLOSIVES">EXPLOSIVES</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Type of Fire Arm<span className="text-red-600">*</span>
                        </label>
                        <select
                          value={editingProperty.typeOfFireArm}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              typeOfFireArm: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="">Select</option>
                          <option value="Pistol">Pistol</option>
                          <option value="Revolver">Revolver</option>
                          <option value="Rifle">Rifle</option>
                          <option value="Gun">Gun</option>
                          <option value="Shotgun">Shotgun</option>
                          <option value="Carbine">Carbine</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Sub Type of Fire Arm<span className="text-red-600">*</span>
                        </label>
                        <select
                          value={editingProperty.subTypeOfFireArm}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              subTypeOfFireArm: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="">Select</option>
                          <option value="PISTOL .32">PISTOL .32</option>
                          <option value="PISTOL .30">PISTOL .30</option>
                          <option value="PISTOL 9MM">PISTOL 9MM</option>
                          <option value="REVOLVER .32">REVOLVER .32</option>
                          <option value="REVOLVER .38">REVOLVER .38</option>
                          <option value="RIFLE .315">RIFLE .315</option>
                          <option value="12 BORE GUN">12 BORE GUN</option>
                          <option value="COUNTRY MADE PISTOL">COUNTRY MADE PISTOL</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Country of Origin</label>
                        <select
                          value={editingProperty.countryOfOrigin}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              countryOfOrigin: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="">Select</option>
                          <option value="INDIA">INDIA</option>
                          <option value="USA">USA</option>
                          <option value="UK">UK</option>
                          <option value="GERMANY">GERMANY</option>
                          <option value="ITALY">ITALY</option>
                          <option value="RUSSIA">RUSSIA</option>
                          <option value="CHINA">CHINA</option>
                          <option value="PAKISTAN">PAKISTAN</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Weapon Number (if any)</label>
                        <input
                          type="text"
                          value={editingProperty.weaponNumber}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              weaponNumber: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Estimated Value (Lost / Stolen / Involved)(in INR)
                        </label>
                        <input
                          type="text"
                          value={editingProperty.estimatedValueLost}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              estimatedValueLost: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Estimated Value (Seized / Recovered)(in INR)
                        </label>
                        <input
                          type="text"
                          value={editingProperty.estimatedValueSeized}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              estimatedValueSeized: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Quantity</label>
                        <input
                          type="text"
                          value={editingProperty.quantity}
                          onChange={(e) =>
                            setEditingProperty({ ...editingProperty, quantity: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Make(Manufacturer)</label>
                        <select
                          value={editingProperty.manufacturer}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              manufacturer: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="">Select</option>
                          <option value="IOF">IOF (Indian Ordnance Factory)</option>
                          <option value="COLT">COLT</option>
                          <option value="BERETTA">BERETTA</option>
                          <option value="GLOCK">GLOCK</option>
                          <option value="SMITH & WESSON">SMITH & WESSON</option>
                          <option value="BROWNING">BROWNING</option>
                          <option value="LOCAL">LOCAL / COUNTRY MADE</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Model<span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={editingProperty.model}
                          onChange={(e) =>
                            setEditingProperty({ ...editingProperty, model: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Bore</label>
                        <select
                          value={editingProperty.bore}
                          onChange={(e) =>
                            setEditingProperty({ ...editingProperty, bore: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          {BORE_OPTIONS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Special Marks of Identification
                        </label>
                        <input
                          type="text"
                          value={editingProperty.specialMarks}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              specialMarks: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Name of Insurance</label>
                        <input
                          type="text"
                          value={editingProperty.insuranceName}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              insuranceName: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Insurance Certificate No.</label>
                        <input
                          type="text"
                          value={editingProperty.insuranceCertNo}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              insuranceCertNo: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-start gap-2">
                        <label className="w-44 font-semibold pt-1">Remarks</label>
                        <textarea
                          rows={2}
                          value={editingProperty.remarks}
                          onChange={(e) =>
                            setEditingProperty({
                              ...editingProperty,
                              remarks: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Category-Specific: JEWELLERY */}
              {editingProperty.category === "JEWELLERY" && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse border border-slate-300 text-xs">
                    <thead>
                      <tr className="bg-[#2c5d8f] text-white">
                        <th className="border border-slate-300 px-2 py-1">S.No.</th>
                        <th className="border border-slate-300 px-2 py-1">
                          Type of Jewellery<span className="text-red-300">*</span>
                        </th>
                        <th className="border border-slate-300 px-2 py-1">Quantity</th>
                        <th className="border border-slate-300 px-2 py-1">Weight</th>
                        <th className="border border-slate-300 px-2 py-1">
                          Weight in Kg-gm
                        </th>
                        <th className="border border-slate-300 px-2 py-1">
                          Estimated Value (Lost / Stolen / Involved)(in INR)
                          <span className="text-red-300">*</span>
                        </th>
                        <th className="border border-slate-300 px-2 py-1">
                          Estimated Value (Seized / Recovered)(in INR)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-slate-300 px-2 py-1 text-center">1</td>
                        <td className="border border-slate-300 px-2 py-1">
                          <select
                            value={editingProperty.jewelleryType}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                jewelleryType: e.target.value,
                                propertyType: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-1.5 py-0.5 w-full"
                          >
                            <option value="">Select</option>
                            <option value="DIAMOND RING">DIAMOND RING</option>
                            <option value="GOLD RING">GOLD RING</option>
                            <option value="GOLD CHAIN">GOLD CHAIN</option>
                            <option value="GOLD NECKLACE">GOLD NECKLACE</option>
                            <option value="GOLD BANGLE">GOLD BANGLE</option>
                            <option value="GOLD EARRING">GOLD EARRING</option>
                            <option value="SILVER ANKLET">SILVER ANKLET</option>
                            <option value="SILVER COIN">SILVER COIN</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </td>
                        <td className="border border-slate-300 px-2 py-1">
                          <input
                            type="text"
                            value={editingProperty.quantity}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                quantity: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-1.5 py-0.5 w-full"
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1">
                          <input
                            type="text"
                            value={editingProperty.weight}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                weight: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-1.5 py-0.5 w-full"
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1">
                          <select
                            value={editingProperty.weightUnit}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                weightUnit: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-1.5 py-0.5 w-full"
                          >
                            {WEIGHT_UNIT_OPTIONS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="border border-slate-300 px-2 py-1">
                          <input
                            type="text"
                            value={editingProperty.estimatedValueLost}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                estimatedValueLost: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-1.5 py-0.5 w-full"
                          />
                        </td>
                        <td className="border border-slate-300 px-2 py-1">
                          <input
                            type="text"
                            value={editingProperty.estimatedValueSeized}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                estimatedValueSeized: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-1.5 py-0.5 w-full"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Category-Specific: NARCOTICS / DRUGS, EXPLOSIVES, COUNTERFEIT CURRENCY, AUTOMOBILES, ELECTRONICS, DOCUMENTS, OTHER */}
              {editingProperty.category &&
                editingProperty.category !== "ARMS AND AMMUNITION" &&
                editingProperty.category !== "JEWELLERY" &&
                (() => {
                  const categoryFields: Record<
                    string,
                    Array<{
                      key: string;
                      label: string;
                      type?: "select" | "text" | "number";
                      options?: string[];
                      placeholder?: string;
                    }>
                  > = {
                    "NARCOTICS / DRUGS": [
                      {
                        key: "drugType",
                        label: "Type of Narcotic / Drug*",
                        type: "select",
                        options: [
                          "Heroin / Smack",
                          "Ganja / Cannabis",
                          "Charas / Hashish",
                          "Opium / Afim",
                          "Poppy Husk (Doda Post)",
                          "Cocaine",
                          "Synthetic / Tablets / Capsules",
                          "Injection / Syrup",
                          "Other",
                        ],
                      },
                      { key: "quantity", label: "Quantity / Weight*", type: "text", placeholder: "e.g. 500" },
                      {
                        key: "unit",
                        label: "Unit*",
                        type: "select",
                        options: ["Grams", "Kilograms (Kg)", "Milligrams", "Tablets / Capsules", "Bottles / Vials", "Packets"],
                      },
                      { key: "packing", label: "Packing / Container Details", type: "text", placeholder: "e.g. Plastic pouch" },
                    ],
                    EXPLOSIVES: [
                      {
                        key: "explosiveType",
                        label: "Type of Explosive*",
                        type: "select",
                        options: ["RDX", "Gelatin Sticks", "Gun Powder", "Detonator", "Improvised Explosive (IED)", "Firecrackers / Pyrotechnics", "Other"],
                      },
                      { key: "quantity", label: "Quantity / Weight*", type: "text", placeholder: "e.g. 10" },
                      { key: "unit", label: "Unit", type: "select", options: ["Grams", "Kilograms (Kg)", "Pieces / Sticks", "Packets"] },
                      { key: "detonator", label: "Detonator / Fuse Details", type: "text", placeholder: "Details if any" },
                    ],
                    "COUNTERFEIT CURRENCY": [
                      {
                        key: "denomination",
                        label: "Denomination (₹)*",
                        type: "select",
                        options: ["₹2000", "₹500", "₹200", "₹100", "₹50", "₹20", "₹10", "Foreign Currency", "Mixed"],
                      },
                      { key: "noteCount", label: "Number of Notes / Pieces*", type: "number", placeholder: "e.g. 50" },
                      { key: "faceValue", label: "Total Face Value (₹)", type: "number", placeholder: "e.g. 25000" },
                      { key: "series", label: "Series / Serial Numbers", type: "text", placeholder: "Note series / numbers" },
                    ],
                    AUTOMOBILES: [
                      {
                        key: "vehicleType",
                        label: "Vehicle Type*",
                        type: "select",
                        options: ["Two Wheeler (Motorcycle / Scooter)", "Car / SUV", "Auto Rickshaw / E-Rickshaw", "Truck / Commercial", "Tractor", "Other"],
                      },
                      { key: "makeModel", label: "Make & Model*", type: "text", placeholder: "e.g. Hero Splendor, Maruti Swift" },
                      { key: "regNo", label: "Registration No.", type: "text", placeholder: "e.g. HR-06-AB-1234" },
                      { key: "chassisNo", label: "Chassis No.", type: "text", placeholder: "Chassis number" },
                      { key: "engineNo", label: "Engine No.", type: "text", placeholder: "Engine number" },
                      { key: "color", label: "Color", type: "text", placeholder: "e.g. Black, White" },
                    ],
                    ELECTRONICS: [
                      {
                        key: "itemType",
                        label: "Item Type*",
                        type: "select",
                        options: ["Mobile Phone", "Laptop / Computer", "TV / Appliance", "Camera / Watch", "Tablet / iPad", "Other Electronics"],
                      },
                      { key: "make", label: "Make / Brand", type: "text", placeholder: "e.g. Samsung, Apple, Dell" },
                      { key: "model", label: "Model", type: "text", placeholder: "Model name / number" },
                      { key: "imeiSerial", label: "IMEI / Serial No.", type: "text", placeholder: "IMEI or Serial No." },
                      { key: "quantity", label: "Quantity", type: "number", placeholder: "e.g. 1" },
                    ],
                    DOCUMENTS: [
                      {
                        key: "docType",
                        label: "Document Type*",
                        type: "select",
                        options: ["Aadhaar / PAN / Voter ID", "Passport / Driving License", "Bank Cheque / Passbook / ATM", "Property Deed / Agreement", "Educational Certificate", "Other"],
                      },
                      { key: "docNo", label: "Document / Account No.", type: "text", placeholder: "Document number" },
                      { key: "holderName", label: "Name on Document", type: "text", placeholder: "Holder name" },
                      { key: "authority", label: "Issuing Authority", type: "text", placeholder: "Bank / Dept / Authority" },
                    ],
                    OTHER: [
                      { key: "itemName", label: "Item Name / Type*", type: "text", placeholder: "Specify property item" },
                      { key: "quantity", label: "Quantity", type: "number", placeholder: "e.g. 1" },
                      { key: "description", label: "Description / Identification Marks", type: "text", placeholder: "Details..." },
                    ],
                  };

                  const fields = categoryFields[editingProperty.category] || [];
                  if (fields.length === 0) return null;

                  const extra = editingProperty.extraDetails || {};
                  const setExtra = (k: string, v: string) =>
                    setEditingProperty({
                      ...editingProperty,
                      extraDetails: { ...extra, [k]: v },
                    });

                  return (
                    <div className="border-t border-slate-200 pt-3 space-y-2.5">
                      <div className="font-bold text-[#2c5d8f] border-b border-slate-200 pb-1">
                        {editingProperty.category} Details
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {fields.map((f) => (
                          <div key={f.key} className="flex items-center gap-2">
                            <label className="w-40 font-semibold text-xs">{f.label}</label>
                            {f.type === "select" ? (
                              <select
                                value={extra[f.key] || ""}
                                onChange={(e) => setExtra(f.key, e.target.value)}
                                className="border border-slate-300 rounded px-2 py-1 flex-1 text-xs"
                              >
                                <option value="">Select</option>
                                {(f.options || []).map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={f.type || "text"}
                                value={extra[f.key] || ""}
                                onChange={(e) => setExtra(f.key, e.target.value)}
                                placeholder={f.placeholder || ""}
                                className="border border-slate-300 rounded px-2 py-1 flex-1 text-xs"
                              />
                            )}
                          </div>
                        ))}
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold text-xs">Estimated Value (Seized) (INR)</label>
                          <input
                            type="text"
                            value={editingProperty.estimatedValueSeized}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                estimatedValueSeized: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold text-xs">Remarks</label>
                          <input
                            type="text"
                            value={editingProperty.remarks}
                            onChange={(e) =>
                              setEditingProperty({
                                ...editingProperty,
                                remarks: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setSeizedProperties((prev) => {
                      const exists = prev.some((p) => p.id === editingProperty.id);
                      if (exists) {
                        return prev.map((p) =>
                          p.id === editingProperty.id ? editingProperty : p
                        );
                      }
                      return [...prev, editingProperty];
                    });
                    setEditingProperty(null);
                  }}
                  className="px-4 py-1 bg-[#2c5d8f] text-white rounded font-semibold cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingProperty(null)}
                  className="px-3 py-1 bg-slate-100 border border-slate-300 rounded cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PERSON MODAL */}
      {editingPerson && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded shadow-xl border border-slate-300 w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="bg-[#2c5d8f] text-white px-3 py-2 flex justify-between items-center font-bold">
              <span>Person From whom the property is recovered</span>
              <button
                type="button"
                onClick={() => setEditingPerson(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex border-b border-slate-300 bg-[#eaf1f8] px-3 pt-1.5 gap-1">
              <button
                type="button"
                onClick={() => setPersonSubTab("personal")}
                className={`px-3 py-1 rounded-t font-semibold cursor-pointer ${
                  personSubTab === "personal"
                    ? "bg-[#2c5d8f] text-white"
                    : "bg-white text-slate-700"
                }`}
              >
                Personal Information
              </button>
              <button
                type="button"
                onClick={() => setPersonSubTab("address")}
                className={`px-3 py-1 rounded-t font-semibold cursor-pointer ${
                  personSubTab === "address"
                    ? "bg-[#2c5d8f] text-white"
                    : "bg-white text-slate-700"
                }`}
              >
                Address
              </button>
            </div>
            <div className="p-4 space-y-3">
              {personSubTab === "personal" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Left Column */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">UID</label>
                        <input
                          type="text"
                          value={editingPerson.uid}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, uid: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">First Name</label>
                        <input
                          type="text"
                          value={editingPerson.firstName}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, firstName: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Middle Name</label>
                        <input
                          type="text"
                          value={editingPerson.middleName}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, middleName: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Last Name</label>
                        <input
                          type="text"
                          value={editingPerson.lastName}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, lastName: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Relation Type</label>
                        <select
                          value={editingPerson.relationType}
                          onChange={(e) =>
                            setEditingPerson({
                              ...editingPerson,
                              relationType: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          {RELATION_TYPES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Relative Name</label>
                        <input
                          type="text"
                          value={editingPerson.relativeName}
                          onChange={(e) =>
                            setEditingPerson({
                              ...editingPerson,
                              relativeName: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Occupation</label>
                        <select
                          value={editingPerson.occupation}
                          onChange={(e) =>
                            setEditingPerson({
                              ...editingPerson,
                              occupation: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="Select">Select</option>
                          <option value="Business">Business</option>
                          <option value="Service / Govt.">Service / Govt.</option>
                          <option value="Private Service">Private Service</option>
                          <option value="Agriculture / Farmer">Agriculture / Farmer</option>
                          <option value="Labourer">Labourer</option>
                          <option value="Student">Student</option>
                          <option value="Housewife">Housewife</option>
                          <option value="Unemployed">Unemployed</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">
                          Professional Receiver of Stolen Property?
                        </label>
                        <div className="flex gap-3">
                          <label className="flex items-center gap-1">
                            <input
                              type="radio"
                              checked={editingPerson.isProfessionalReceiver === "Yes"}
                              onChange={() =>
                                setEditingPerson({
                                  ...editingPerson,
                                  isProfessionalReceiver: "Yes",
                                })
                              }
                            />
                            Yes
                          </label>
                          <label className="flex items-center gap-1">
                            <input
                              type="radio"
                              checked={editingPerson.isProfessionalReceiver === "No"}
                              onChange={() =>
                                setEditingPerson({
                                  ...editingPerson,
                                  isProfessionalReceiver: "No",
                                })
                              }
                            />
                            No
                          </label>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-44 font-semibold">Gender</label>
                        <select
                          value={editingPerson.gender}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, gender: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="Select">Select</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>
                  </div>
                  <div className="md:col-span-2 border border-slate-200 rounded p-2.5 bg-slate-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">Age Panel</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingPerson({
                            ...editingPerson,
                            dob: "",
                            yob: "",
                            age: "",
                            ageRange: "",
                          })
                        }
                        className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] hover:bg-slate-100 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Date of Birth</label>
                        <input
                          type="text"
                          placeholder="DD/MM/YYYY"
                          value={editingPerson.dob}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, dob: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Year of Birth</label>
                        <input
                          type="text"
                          placeholder="YYYY"
                          value={editingPerson.yob}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, yob: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Age (Years/Month)</label>
                        <input
                          type="text"
                          value={editingPerson.age}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, age: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Age Range (From-To)</label>
                        <input
                          type="text"
                          placeholder="e.g. 25-30"
                          value={editingPerson.ageRange}
                          onChange={(e) =>
                            setEditingPerson({ ...editingPerson, ageRange: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Present Address */}
                  <div>
                    <div className="font-bold text-[#1e3a5f] border-b border-slate-300 pb-1 mb-2.5">
                      Present Address
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">House No.</label>
                          <input
                            type="text"
                            value={editingPerson.houseNo}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, houseNo: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Street Name</label>
                          <input
                            type="text"
                            value={editingPerson.streetName}
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                streetName: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Colony/Locality/Area</label>
                          <input
                            type="text"
                            value={editingPerson.colony}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, colony: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Village/Town/City*</label>
                          <input
                            type="text"
                            value={editingPerson.city}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, city: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Tehsil / Block / Mandal</label>
                          <input
                            type="text"
                            value={editingPerson.tehsil}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, tehsil: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Country</label>
                          <select
                            value={editingPerson.country}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, country: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            <option value="INDIA">INDIA</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">State</label>
                          <select
                            value={editingPerson.state}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, state: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            <option value="HARYANA">HARYANA</option>
                            <option value="DELHI">DELHI</option>
                            <option value="PUNJAB">PUNJAB</option>
                            <option value="RAJASTHAN">RAJASTHAN</option>
                            <option value="UTTAR PRADESH">UTTAR PRADESH</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">District*</label>
                          <select
                            value={editingPerson.district}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, district: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            {HARYANA_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Police Station</label>
                          <select
                            value={editingPerson.policeStation}
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                policeStation: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            {POLICE_STATIONS.map((ps) => (
                              <option key={ps} value={ps}>
                                {ps}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Pincode</label>
                          <input
                            type="text"
                            value={editingPerson.pincode}
                            onChange={(e) =>
                              setEditingPerson({ ...editingPerson, pincode: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Present address same as permanent */}
                  <div className="flex items-center gap-4 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                    <span className="font-semibold">Present address</span>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingPerson.sameAsPresent === "Yes"}
                        onChange={() =>
                          setEditingPerson({ ...editingPerson, sameAsPresent: "Yes" })
                        }
                      />
                      Yes
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingPerson.sameAsPresent === "No"}
                        onChange={() =>
                          setEditingPerson({ ...editingPerson, sameAsPresent: "No" })
                        }
                      />
                      No
                    </label>
                  </div>

                  {/* Permanent Address */}
                  <div>
                    <div className="font-bold text-[#1e3a5f] border-b border-slate-300 pb-1 mb-2.5">
                      Permanent Address
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 opacity-90">
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">House No.</label>
                          <input
                            type="text"
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.houseNo
                                : editingPerson.permHouseNo ?? ""
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permHouseNo: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Street Name</label>
                          <input
                            type="text"
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.streetName
                                : editingPerson.permStreetName ?? ""
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permStreetName: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Colony/Locality/Area</label>
                          <input
                            type="text"
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.colony
                                : editingPerson.permColony ?? ""
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permColony: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Village/Town/City</label>
                          <input
                            type="text"
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.city
                                : editingPerson.permCity ?? ""
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permCity: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Country</label>
                          <select
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.country
                                : editingPerson.permCountry ?? "INDIA"
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permCountry: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            <option value="INDIA">INDIA</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">State</label>
                          <select
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.state
                                : editingPerson.permState ?? "HARYANA"
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permState: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            <option value="HARYANA">HARYANA</option>
                            <option value="DELHI">DELHI</option>
                            <option value="PUNJAB">PUNJAB</option>
                            <option value="RAJASTHAN">RAJASTHAN</option>
                            <option value="UTTAR PRADESH">UTTAR PRADESH</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">District</label>
                          <select
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.district
                                : editingPerson.permDistrict ?? "Select"
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permDistrict: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            {HARYANA_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Police Station</label>
                          <select
                            disabled={editingPerson.sameAsPresent === "Yes"}
                            value={
                              editingPerson.sameAsPresent === "Yes"
                                ? editingPerson.policeStation
                                : editingPerson.permPoliceStation ?? "Select"
                            }
                            onChange={(e) =>
                              setEditingPerson({
                                ...editingPerson,
                                permPoliceStation: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            {POLICE_STATIONS.map((ps) => (
                              <option key={ps} value={ps}>
                                {ps}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setPersons((prev) => {
                      const exists = prev.some((p) => p.id === editingPerson.id);
                      if (exists) {
                        return prev.map((p) =>
                          p.id === editingPerson.id ? editingPerson : p
                        );
                      }
                      return [...prev, editingPerson];
                    });
                    setEditingPerson(null);
                  }}
                  className="px-4 py-1 bg-[#2c5d8f] text-white rounded font-semibold cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingPerson(null)}
                  className="px-3 py-1 bg-slate-100 border border-slate-300 rounded cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WITNESS MODAL */}
      {editingWitness && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded shadow-xl border border-slate-300 w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <div className="bg-[#2c5d8f] text-white px-3 py-2 flex justify-between items-center font-bold">
              <span>Witness Information</span>
              <button
                type="button"
                onClick={() => setEditingWitness(null)}
                className="cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex border-b border-slate-300 bg-[#eaf1f8] px-3 pt-1.5 gap-1">
              {(["personal", "other", "address", "statement"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setWitnessSubTab(st)}
                  className={`px-3 py-1 rounded-t font-semibold capitalize cursor-pointer ${
                    witnessSubTab === st
                      ? "bg-[#2c5d8f] text-white"
                      : "bg-white text-slate-700"
                  }`}
                >
                  {st === "personal"
                    ? "Personal Information"
                    : st === "other"
                    ? "Other Information"
                    : st === "address"
                    ? "Address"
                    : "Statement"}
                </button>
              ))}
            </div>
            <div className="p-4 space-y-3">
              {witnessSubTab === "personal" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Left Column */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">UID</label>
                        <input
                          type="text"
                          value={editingWitness.uid}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, uid: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">
                          First Name<span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={editingWitness.firstName}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, firstName: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Middle Name</label>
                        <input
                          type="text"
                          value={editingWitness.middleName}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, middleName: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Last Name</label>
                        <input
                          type="text"
                          value={editingWitness.lastName}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, lastName: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Alias</label>
                        <input
                          type="text"
                          value={editingWitness.alias}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, alias: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Gender</label>
                        <select
                          value={editingWitness.gender}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, gender: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="Select">Select</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Relation Type</label>
                        <select
                          value={editingWitness.relationType}
                          onChange={(e) =>
                            setEditingWitness({
                              ...editingWitness,
                              relationType: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          {RELATION_TYPES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Relative Name</label>
                        <input
                          type="text"
                          value={editingWitness.relativeName}
                          onChange={(e) =>
                            setEditingWitness({
                              ...editingWitness,
                              relativeName: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Marital Status</label>
                        <select
                          value={editingWitness.maritalStatus}
                          onChange={(e) =>
                            setEditingWitness({
                              ...editingWitness,
                              maritalStatus: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        >
                          <option value="Select">Select</option>
                          <option value="Married">Married</option>
                          <option value="Unmarried">Unmarried</option>
                          <option value="Divorced">Divorced</option>
                          <option value="Widow/Widower">Widow/Widower</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Landline No.</label>
                        <input
                          type="text"
                          placeholder="+91"
                          value={editingWitness.landline}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, landline: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Email ID</label>
                        <input
                          type="email"
                          value={editingWitness.email}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, email: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-32 font-semibold">Mobile No.</label>
                        <input
                          type="text"
                          value={newMobileInput}
                          onChange={(e) => setNewMobileInput(e.target.value)}
                          className="border border-slate-300 rounded px-2 py-1 flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newMobileInput.trim()) return;
                            setEditingWitness({
                              ...editingWitness,
                              mobiles: [...editingWitness.mobiles, newMobileInput.trim()],
                            });
                            setNewMobileInput("");
                          }}
                          className="px-2 py-1 bg-[#2c5d8f] text-white rounded cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                      <table className="w-full border-collapse border border-slate-300 text-xs">
                        <thead>
                          <tr className="bg-[#2c5d8f] text-white">
                            <th className="border border-slate-300 px-2 py-0.5">S.No.</th>
                            <th className="border border-slate-300 px-2 py-0.5">Mobile No.</th>
                            <th className="border border-slate-300 px-2 py-0.5">Delete</th>
                          </tr>
                        </thead>
                        <tbody>
                          {editingWitness.mobiles.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="border border-slate-300 px-2 py-1 text-center text-slate-500"
                              >
                                No Record Found
                              </td>
                            </tr>
                          ) : (
                            editingWitness.mobiles.map((m, idx) => (
                              <tr key={idx}>
                                <td className="border border-slate-300 px-2 py-0.5 text-center">
                                  {idx + 1}
                                </td>
                                <td className="border border-slate-300 px-2 py-0.5">{m}</td>
                                <td className="border border-slate-300 px-2 py-0.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingWitness({
                                        ...editingWitness,
                                        mobiles: editingWitness.mobiles.filter(
                                          (_, i) => i !== idx
                                        ),
                                      })
                                    }
                                    className="text-red-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3 inline" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  <div className="md:col-span-2 border border-slate-200 rounded p-2.5 bg-slate-50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">Age Panel</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingWitness({
                            ...editingWitness,
                            dob: "",
                            yob: "",
                            age: "",
                            ageRange: "",
                          })
                        }
                        className="px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] hover:bg-slate-100 cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Date of Birth</label>
                        <input
                          type="text"
                          placeholder="DD/MM/YYYY"
                          value={editingWitness.dob}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, dob: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Year of Birth</label>
                        <input
                          type="text"
                          placeholder="YYYY"
                          value={editingWitness.yob}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, yob: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Age (Years/Month)</label>
                        <input
                          type="text"
                          value={editingWitness.age}
                          onChange={(e) =>
                            setEditingWitness({ ...editingWitness, age: e.target.value })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <label className="w-36 font-semibold">Age Range (From-To)</label>
                        <input
                          type="text"
                          placeholder="e.g. 25-30"
                          value={editingWitness.ageRange}
                          onChange={(e) =>
                            setEditingWitness({
                              ...editingWitness,
                              ageRange: e.target.value,
                            })
                          }
                          className="border border-slate-300 rounded px-2 py-1 flex-1 bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {witnessSubTab === "other" && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="flex items-center gap-2">
                    <label className="w-40 font-semibold">
                      Country of Nationality<span className="text-red-600">*</span>
                    </label>
                    <select
                      value={editingWitness.nationality}
                      onChange={(e) =>
                        setEditingWitness({
                          ...editingWitness,
                          nationality: e.target.value,
                        })
                      }
                      className="border border-slate-300 rounded px-2 py-1 flex-1"
                    >
                      <option value="INDIA">INDIA</option>
                      <option value="OTHER">OTHER</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="w-40 font-semibold">Occupation</label>
                    <select
                      value={editingWitness.occupation}
                      onChange={(e) =>
                        setEditingWitness({
                          ...editingWitness,
                          occupation: e.target.value,
                        })
                      }
                      className="border border-slate-300 rounded px-2 py-1 flex-1"
                    >
                      <option value="Select">Select</option>
                      <option value="Business">Business</option>
                      <option value="Service / Govt.">Service / Govt.</option>
                      <option value="Private Service">Private Service</option>
                      <option value="Agriculture / Farmer">Agriculture / Farmer</option>
                      <option value="Labourer">Labourer</option>
                      <option value="Student">Student</option>
                      <option value="Housewife">Housewife</option>
                      <option value="Unemployed">Unemployed</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>
              )}

              {witnessSubTab === "address" && (
                <div className="space-y-4">
                  {/* Present Address */}
                  <div>
                    <div className="font-bold text-[#1e3a5f] border-b border-slate-300 pb-1 mb-2.5">
                      Present Address
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">House No.</label>
                          <input
                            type="text"
                            value={editingWitness.houseNo}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, houseNo: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Street Name</label>
                          <input
                            type="text"
                            value={editingWitness.streetName}
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                streetName: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Colony/Locality/Area</label>
                          <input
                            type="text"
                            value={editingWitness.colony}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, colony: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">
                            Village/Town/City<span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={editingWitness.city}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, city: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Tehsil / Block / Mandal</label>
                          <input
                            type="text"
                            value={editingWitness.tehsil}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, tehsil: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">
                            Country<span className="text-red-600">*</span>
                          </label>
                          <select
                            value={editingWitness.country}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, country: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            <option value="INDIA">INDIA</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">
                            State<span className="text-red-600">*</span>
                          </label>
                          <select
                            value={editingWitness.state}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, state: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            <option value="HARYANA">HARYANA</option>
                            <option value="DELHI">DELHI</option>
                            <option value="PUNJAB">PUNJAB</option>
                            <option value="RAJASTHAN">RAJASTHAN</option>
                            <option value="UTTAR PRADESH">UTTAR PRADESH</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">
                            District<span className="text-red-600">*</span>
                          </label>
                          <select
                            value={editingWitness.district}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, district: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            {HARYANA_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Police Station</label>
                          <select
                            value={editingWitness.policeStation}
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                policeStation: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          >
                            {POLICE_STATIONS.map((ps) => (
                              <option key={ps} value={ps}>
                                {ps}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Pincode</label>
                          <input
                            type="text"
                            value={editingWitness.pincode}
                            onChange={(e) =>
                              setEditingWitness({ ...editingWitness, pincode: e.target.value })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Present address same as permanent */}
                  <div className="flex items-center gap-4 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200">
                    <span className="font-semibold">Present address</span>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingWitness.sameAsPresent === "Yes"}
                        onChange={() =>
                          setEditingWitness({ ...editingWitness, sameAsPresent: "Yes" })
                        }
                      />
                      Yes
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="radio"
                        checked={editingWitness.sameAsPresent === "No"}
                        onChange={() =>
                          setEditingWitness({ ...editingWitness, sameAsPresent: "No" })
                        }
                      />
                      No
                    </label>
                  </div>

                  {/* Permanent Address */}
                  <div>
                    <div className="font-bold text-[#1e3a5f] border-b border-slate-300 pb-1 mb-2.5">
                      Permanent Address
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 opacity-90">
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">House No.</label>
                          <input
                            type="text"
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.houseNo
                                : editingWitness.permHouseNo ?? ""
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permHouseNo: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Street Name</label>
                          <input
                            type="text"
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.streetName
                                : editingWitness.permStreetName ?? ""
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permStreetName: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Colony/Locality/Area</label>
                          <input
                            type="text"
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.colony
                                : editingWitness.permColony ?? ""
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permColony: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">
                            Village/Town/City<span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.city
                                : editingWitness.permCity ?? ""
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permCity: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-40 font-semibold">Tehsil / Block / Mandal</label>
                          <input
                            type="text"
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.tehsil
                                : editingWitness.permTehsil ?? ""
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permTehsil: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">
                            Country<span className="text-red-600">*</span>
                          </label>
                          <select
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.country
                                : editingWitness.permCountry ?? "INDIA"
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permCountry: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            <option value="INDIA">INDIA</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">
                            State<span className="text-red-600">*</span>
                          </label>
                          <select
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.state
                                : editingWitness.permState ?? "HARYANA"
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permState: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            <option value="HARYANA">HARYANA</option>
                            <option value="DELHI">DELHI</option>
                            <option value="PUNJAB">PUNJAB</option>
                            <option value="RAJASTHAN">RAJASTHAN</option>
                            <option value="UTTAR PRADESH">UTTAR PRADESH</option>
                            <option value="OTHER">OTHER</option>
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">
                            District<span className="text-red-600">*</span>
                          </label>
                          <select
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.district
                                : editingWitness.permDistrict ?? "Select"
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permDistrict: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            {HARYANA_DISTRICTS.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Police Station</label>
                          <select
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.policeStation
                                : editingWitness.permPoliceStation ?? "Select"
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permPoliceStation: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          >
                            {POLICE_STATIONS.map((ps) => (
                              <option key={ps} value={ps}>
                                {ps}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="w-36 font-semibold">Pincode</label>
                          <input
                            type="text"
                            disabled={editingWitness.sameAsPresent === "Yes"}
                            value={
                              editingWitness.sameAsPresent === "Yes"
                                ? editingWitness.pincode
                                : editingWitness.permPincode ?? ""
                            }
                            onChange={(e) =>
                              setEditingWitness({
                                ...editingWitness,
                                permPincode: e.target.value,
                              })
                            }
                            className="border border-slate-300 rounded px-2 py-1 flex-1 disabled:bg-slate-100"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {witnessSubTab === "statement" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <label className="w-52 font-semibold">
                      Type of Evidence to be Tendered<span className="text-red-600">*</span>
                    </label>
                    <select
                      value={editingWitness.evidenceType}
                      onChange={(e) =>
                        setEditingWitness({
                          ...editingWitness,
                          evidenceType: e.target.value,
                        })
                      }
                      className="border border-slate-300 rounded px-2 py-1 flex-1"
                    >
                      <option value="Select">Select</option>
                      <option value="IO">IO</option>
                      <option value="Complainant">Complainant</option>
                      <option value="Independent Witness">Independent Witness</option>
                      <option value="Panch">Panch</option>
                    </select>
                  </div>
                  <div className="flex items-start gap-2">
                    <label className="w-52 font-semibold pt-1">
                      Witness Statement<span className="text-red-600">*</span>
                    </label>
                    <textarea
                      rows={4}
                      value={editingWitness.statement}
                      onChange={(e) =>
                        setEditingWitness({ ...editingWitness, statement: e.target.value })
                      }
                      className="border border-slate-300 rounded px-2 py-1 flex-1"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setWitnesses((prev) => {
                      const exists = prev.some((w) => w.id === editingWitness.id);
                      if (exists) {
                        return prev.map((w) =>
                          w.id === editingWitness.id ? editingWitness : w
                        );
                      }
                      return [...prev, editingWitness];
                    });
                    setEditingWitness(null);
                  }}
                  className="px-4 py-1 bg-[#2c5d8f] text-white rounded font-semibold cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingWitness(null)}
                  className="px-3 py-1 bg-slate-100 border border-slate-300 rounded cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
