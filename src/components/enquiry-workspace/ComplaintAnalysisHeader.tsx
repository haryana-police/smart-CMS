"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  FileSearch,
  User,
  Folder,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Shield,
  RefreshCw,
  Search,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ComplaintItem } from "@/types";
import {
  getAuthorizedComplaintsForUser,
  analyzeComplaintWithDocuments,
  IdentifiedPerson,
  ComplaintAnalysisReport,
} from "@/services/complaintDocumentAnalysisService";

interface ComplaintAnalysisHeaderProps {
  beforeSelectionChange?: () => boolean;
  initialComplaintId?: string | null;
  showPersonDropdown?: boolean;
  onComplaintSelect: (complaint: ComplaintItem | null, report: ComplaintAnalysisReport | null) => void;
  onPersonSelect?: (person: IdentifiedPerson | null) => void;
  selectedComplaintId?: string | null;
  selectedPersonId?: string | null;
  selectionControls?: React.ReactNode;
  actions?: React.ReactNode;
  iconOnlyDossier?: boolean;
  className?: string;
}

export function ComplaintAnalysisHeader({
  beforeSelectionChange,
  initialComplaintId,
  showPersonDropdown = false,
  onComplaintSelect,
  onPersonSelect,
  selectedComplaintId,
  selectedPersonId,
  selectionControls,
  actions,
  iconOnlyDossier = false,
  className = "",
}: ComplaintAnalysisHeaderProps) {
  const { currentUser } = useAuth();
  const analysisRequest = useRef(0);

  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [loadingComplaints, setLoadingComplaints] = useState(true);
  const [complaintsError, setComplaintsError] = useState<string | null>(null);
  const [complaintDropdownOpen, setComplaintDropdownOpen] = useState(false);
  const complaintDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!complaintDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (complaintDropdownRef.current && !complaintDropdownRef.current.contains(e.target as Node)) {
        setComplaintDropdownOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setComplaintDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [complaintDropdownOpen]);

  const [currentComplaintId, setCurrentComplaintId] = useState<string>(
    selectedComplaintId || initialComplaintId || ""
  );
  const [currentPersonId, setCurrentPersonId] = useState<string>(selectedPersonId || "");

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisReport, setAnalysisReport] = useState<ComplaintAnalysisReport | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [showAnalysisDetails, setShowAnalysisDetails] = useState(false);

  // Sync with prop updates
  useEffect(() => {
    if (selectedComplaintId !== undefined && selectedComplaintId !== currentComplaintId) {
      setCurrentComplaintId(selectedComplaintId || "");
    }
  }, [selectedComplaintId]);

  useEffect(() => {
    if (selectedPersonId !== undefined && selectedPersonId !== currentPersonId) {
      setCurrentPersonId(selectedPersonId || "");
    }
  }, [selectedPersonId]);

  // Load authorized complaints for the logged-in user
  const loadComplaints = useCallback(async () => {
    setLoadingComplaints(true);
    setComplaintsError(null);
    try {
      const list = await getAuthorizedComplaintsForUser(currentUser);
      setComplaints(list);
      // If initialComplaintId is provided, trigger selection if it matches
      if (initialComplaintId) {
        const found = list.find((c) => c.id === initialComplaintId || c.complaintNumber === initialComplaintId);
        if (found) {
          handleComplaintChange(found.id, list);
        }
      }
    } catch (err: any) {
      console.error("Failed to load authorized complaints:", err);
      setComplaintsError(err.message || "Failed to load complaints for your account.");
    } finally {
      setLoadingComplaints(false);
    }
  }, [currentUser, initialComplaintId]);

  useEffect(() => {
    loadComplaints();
  }, [loadComplaints]);

  // Handle complaint selection
  const handleComplaintChange = async (newId: string, complaintList: ComplaintItem[] = complaints) => {
    const request = ++analysisRequest.current;
    setCurrentComplaintId(newId);
    setCurrentPersonId("");
    if (onPersonSelect) onPersonSelect(null);

    if (!newId) {
      setAnalysisReport(null);
      setIsAnalyzing(false);
      onComplaintSelect(null, null);
      return;
    }

    const found = complaintList.find((c) => c.id === newId || c.complaintNumber === newId);
    if (!found) {
      setAnalysisReport(null);
      setIsAnalyzing(false);
      onComplaintSelect(null, null);
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError(null);

    try {
      const report = await analyzeComplaintWithDocuments(found);
      if (request !== analysisRequest.current) return;
      setAnalysisReport(report);
      onComplaintSelect(found, report);

      // Auto-select primary complainant or accused if person dropdown is requested and none selected yet
      if (showPersonDropdown && report.identifiedPersons.length > 0) {
        const defaultPerson = report.identifiedPersons[0];
        setCurrentPersonId(defaultPerson.id);
        // The parent case update must render before selecting a person.
      }
    } catch (err: any) {
      if (request !== analysisRequest.current) return;
      console.error("Failed to analyze complaint:", err);
      setAnalysisError(err.message || "Error analyzing complaint and documents.");
      onComplaintSelect(found, null);
    } finally {
      if (request === analysisRequest.current) setIsAnalyzing(false);
    }
  };

  useEffect(() => {
    if (!analysisReport) return;
    onPersonSelect?.(analysisReport.identifiedPersons.find((p) => p.id === currentPersonId) || null);
  }, [analysisReport, currentPersonId]);

  const handlePersonChange = (pId: string) => {
    setCurrentPersonId(pId);
    if (!analysisReport) return;
    const found = analysisReport.identifiedPersons.find((p) => p.id === pId) || null;
    onPersonSelect?.(found);
  };

  const selectedComplaintObj = complaints.find((c) => c.id === currentComplaintId);

  return (
    <div className={`bg-white rounded-xl border border-slate-200 shadow-xs px-3 py-2 space-y-2.5 ${className}`}>
      {/* Top Header Row with Selection Dropdowns */}
      <div className={`flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:justify-start ${selectionControls ? "lg:items-end lg:justify-between" : "lg:items-center"}`}>
        <div className={`${!selectionControls ? "flex flex-wrap items-center gap-x-6 gap-y-2 shrink-0" : "min-w-0 flex-1 grid grid-cols-1 gap-3 md:grid-cols-2 md:items-end"}`}>
          {/* 1. Required Complaint Dropdown */}
          <div className={!selectionControls ? "flex flex-col sm:flex-row sm:items-center gap-1.5 shrink-0" : ""}>
            <label className={`flex items-center gap-1.5 whitespace-nowrap font-bold text-slate-800 ${!selectionControls ? "shrink-0 mb-0" : "mb-1"} ${selectionControls ? "text-sm" : "text-xs"}`}>
              <Folder className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Select Complaint</span>
              <span className="text-red-500 font-black text-xs">*</span>
            </label>

            {loadingComplaints ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 py-2 px-3 bg-slate-50 border border-slate-200 rounded-lg">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                <span>Loading authorized complaints docket...</span>
              </div>
            ) : complaintsError ? (
              <div className="flex items-center justify-between text-xs text-red-600 py-1.5 px-3 bg-red-50 border border-red-200 rounded-lg">
                <span>{complaintsError}</span>
                <button
                  type="button"
                  onClick={loadComplaints}
                  className="min-h-[44px] md:min-h-0 px-2 font-bold underline text-red-700 hover:text-red-900 cursor-pointer flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Retry
                </button>
              </div>
            ) : (
              <div ref={complaintDropdownRef} className={`relative ${!selectionControls ? "w-full sm:w-auto sm:min-w-[175px] sm:max-w-[235px] sm:shrink-0" : "w-full"}`}>
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={complaintDropdownOpen}
                  onClick={() => setComplaintDropdownOpen((prev) => !prev)}
                  className={`w-full min-h-[44px] md:min-h-0 flex items-center justify-between gap-2 text-left font-medium rounded-lg px-3 py-1.5 border outline-none transition-all cursor-pointer ${selectionControls ? "md:min-h-10 text-sm" : "md:h-9 text-xs"} ${
                    currentComplaintId
                      ? "bg-blue-50/50 border-blue-400 text-slate-900 font-bold focus:ring-2 focus:ring-blue-500"
                      : "bg-white border-amber-300 text-slate-600 focus:ring-2 focus:ring-amber-500"
                  }`}
                >
                  <span className={!selectionControls ? "whitespace-nowrap leading-snug" : "whitespace-normal break-words leading-snug"}>
                    {(() => {
                      const active = complaints.find((c) => c.id === currentComplaintId);
                      return active ? active.complaintNumber : "-- Select Complaint (Required) --";
                    })()}
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${complaintDropdownOpen ? "rotate-180" : ""}`} />
                </button>

                {complaintDropdownOpen && (
                  <div
                    role="listbox"
                    aria-label="Select Complaint"
                    className="absolute left-0 top-full mt-1 z-50 max-h-64 min-w-full w-fit max-w-[300px] overflow-y-auto overflow-x-hidden bg-white border border-slate-300 rounded-lg shadow-xl divide-y divide-slate-100"
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={!currentComplaintId}
                      onClick={() => {
                        setComplaintDropdownOpen(false);
                        if (!beforeSelectionChange || beforeSelectionChange()) handleComplaintChange("");
                      }}
                      className={`block w-full text-left px-3 py-2 text-xs whitespace-nowrap cursor-pointer transition-colors ${
                        !currentComplaintId ? "bg-blue-50 text-blue-800 font-bold" : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      -- Select Complaint (Required) --
                    </button>
                    {complaints.map((c) => {
                      const selected = c.id === currentComplaintId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            setComplaintDropdownOpen(false);
                            if (!beforeSelectionChange || beforeSelectionChange()) handleComplaintChange(c.id);
                          }}
                          className={`block w-full text-left px-3 py-2 text-xs leading-snug whitespace-nowrap cursor-pointer transition-colors ${
                            selected ? "bg-blue-50 text-blue-900 font-bold" : "text-slate-800 hover:bg-slate-50"
                          }`}
                        >
                          {c.complaintNumber}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Required Person Dropdown (for Notice & Report Template Builder) */}
          {showPersonDropdown && (
            <div className={!selectionControls ? "flex flex-1 flex-col sm:flex-row sm:items-center gap-2 min-w-0" : ""}>
              <label className={`text-xs font-bold text-slate-800 flex items-center gap-1.5 whitespace-nowrap ${!selectionControls ? "shrink-0 mb-0" : "mb-1"}`}>
                <User className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span>Select Person</span>
                <span className="text-red-500 font-black text-xs">*</span>
              </label>

              {!currentComplaintId ? (
                <div className="text-xs text-slate-400 italic py-2 px-3 bg-slate-50 border border-slate-200 rounded-lg">
                  Select a complaint first to populate persons
                </div>
              ) : isAnalyzing ? (
                <div className="flex items-center gap-2 text-xs text-purple-600 py-2 px-3 bg-purple-50 border border-purple-200 rounded-lg">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-600" />
                  <span>Processing Overview &amp; attached documents...</span>
                </div>
              ) : analysisReport && analysisReport.identifiedPersons.length > 0 ? (
                <select
                  value={currentPersonId}
                  onChange={(e) => { if (!beforeSelectionChange || beforeSelectionChange()) handlePersonChange(e.target.value); }}
                  className="w-full min-h-[44px] md:min-h-0 text-xs font-bold rounded-lg px-3 py-2 border bg-purple-50/40 border-purple-400 text-slate-900 outline-none focus:ring-2 focus:ring-purple-500 cursor-pointer"
                >
                  <option value="">-- Select Person (Required) --</option>
                  {(() => {
                    const complainants = analysisReport.identifiedPersons.filter(
                      (p) => p.role === "Complainant" || p.role === "Informant"
                    );
                    const accused = analysisReport.identifiedPersons.filter(
                      (p) => p.role === "Respondent / Accused"
                    );
                    const witnesses = analysisReport.identifiedPersons.filter(
                      (p) => p.role === "Witness"
                    );
                    const others = analysisReport.identifiedPersons.filter(
                      (p) =>
                        p.role !== "Complainant" &&
                        p.role !== "Informant" &&
                        p.role !== "Respondent / Accused" &&
                        p.role !== "Witness"
                    );
                    return (
                      <>
                        {complainants.length > 0 && (
                          <optgroup label="Complainants (शिकायतकर्ता)">
                            {complainants.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {accused.length > 0 && (
                          <optgroup label="Accused / Opposite Party (आरोपी / प्रतिवादी)">
                            {accused.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {witnesses.length > 0 && (
                          <optgroup label="Witnesses (गवाह)">
                            {witnesses.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {others.length > 0 && (
                          <optgroup label="Other / Related (अन्य)">
                            {others.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    );
                  })()}
                </select>
              ) : (
                <div className="text-xs text-amber-800 py-2 px-3 bg-amber-50 border border-amber-200 rounded-lg">
                  No distinct persons extracted. Enter manually in document preview.
                </div>
              )}
            </div>
          )}
          {selectionControls}
        </div>

        {/* Analysis Dossier Toggle */}
        {currentComplaintId && selectedComplaintObj && (
          <div className={`flex flex-wrap items-center gap-2 ${selectionControls ? "shrink-0 lg:justify-end [&>button]:min-h-[44px] md:[&>button]:h-10 [&>button]:text-sm" : "flex-1 min-w-0 lg:ml-2 [&>button]:h-9"}`}>
            {actions}
            <button
              type="button"
              onClick={() => setShowAnalysisDetails((v) => !v)}
              className={
                iconOnlyDossier
                  ? `min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 h-9 w-9 p-0 shrink-0 inline-flex items-center justify-center text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-all cursor-pointer ${!selectionControls ? "" : ""}`
                  : `min-h-[44px] md:min-h-0 h-9 whitespace-nowrap shrink-0 text-xs font-bold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg px-2.5 flex items-center gap-1.5 transition-all cursor-pointer ${!selectionControls && showPersonDropdown ? "lg:ml-auto" : ""}`
              }
              title="Analysis Dossier"
              aria-label="Analysis Dossier"
            >
              <FileSearch className={iconOnlyDossier ? "w-4 h-4" : "w-3.5 h-3.5"} />
              {!iconOnlyDossier && (
                <>
                  <span>Analysis Dossier</span>
                  {showAnalysisDetails ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Analysis Error Alert */}
      {analysisError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{analysisError}</span>
        </div>
      )}

      {/* Analyzing Progress Banner */}
      {isAnalyzing && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800 flex items-center gap-2">
          <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
          <span>
            Reading Overview, parsing uploaded documents, extracting named individuals, and cross-checking dates...
          </span>
        </div>
      )}

      {/* Document Analysis & Fact Verification Accordion */}
      {analysisReport && !isAnalyzing && (
        <div className="space-y-2">
          {analysisReport.aiAnalysis && (
            <details className="rounded border border-slate-200 p-3 text-xs">
              <summary className="cursor-pointer font-semibold">AI analysis of saved case records</summary>
              <p className="mt-2 whitespace-pre-wrap">{analysisReport.aiAnalysis}</p>
            </details>
          )}
          {analysisReport.aiAnalysisError && <p role="status" className="text-xs text-amber-800">{analysisReport.aiAnalysisError}</p>}
          {analysisReport.unreadableDocuments.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-300 rounded-lg p-2.5 text-xs text-amber-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-amber-950">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                <span>Unreadable Uploaded Documents (Content Not Included in Auto-Generation):</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-800 pl-1">
                {analysisReport.unreadableDocuments.map((ud, idx) => (
                  <li key={idx}>
                    <span className="font-semibold text-slate-900">&ldquo;{ud.fileName}&rdquo;</span> — {ud.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Collapsible Deep Dossier Card */}
          {showAnalysisDetails && (
            <div className="bg-slate-50/90 border border-slate-200 rounded-lg p-3 text-xs space-y-3 animate-in fade-in-50">
              <div className="font-bold text-slate-900 flex items-center justify-between border-b pb-1.5 border-slate-200">
                <span>Extracted Entities &amp; Document Text</span>
                <span className="text-[11px] text-slate-500 font-normal">
                  Source: Overview Tab + Documents Subtab
                </span>
              </div>

              {/* Identified Persons Table */}
              <div>
                <span className="font-bold text-slate-800 text-[11px] uppercase tracking-wide">
                  Identified Persons ({analysisReport.identifiedPersons.length})
                </span>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 mt-1">
                  {analysisReport.identifiedPersons.map((p) => (
                    <div
                      key={p.id}
                      className={`p-2 rounded border text-[11px] ${
                        p.id === currentPersonId
                          ? "bg-purple-50 border-purple-300 text-purple-950 font-semibold ring-1 ring-purple-400"
                          : "bg-white border-slate-200 text-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span>{p.name}</span>
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border">
                          {p.role}
                        </span>
                      </div>
                      {p.fatherOrSpouse && (
                        <div className="text-[11px] text-slate-500 truncate">
                          Relative: {p.fatherOrSpouse}
                        </div>
                      )}
                      {p.phone && (
                        <div className="text-[11px] text-slate-500">Phone: {p.phone}</div>
                      )}
                      {p.address && (
                        <div className="text-[11px] text-slate-500 truncate" title={p.address}>
                          Address: {p.address}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500 mt-1 flex items-center justify-between">
                        <span>Source: {p.source}</span>
                        {p.documentName && <span className="truncate max-w-[120px]">{p.documentName}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Verified Incident Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] pt-1">
                <div className="p-2 bg-white rounded border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">Incident Date</span>
                  <span className="font-bold text-slate-800">
                    {analysisReport.incidentDate || "Not recorded"}
                  </span>
                </div>
                <div className="p-2 bg-white rounded border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">Occurrence Place</span>
                  <span className="font-bold text-slate-800 truncate block">
                    {analysisReport.incidentPlace || "Not recorded"}
                  </span>
                </div>
                <div className="p-2 bg-white rounded border border-slate-200">
                  <span className="text-slate-500 block text-[11px]">Sections of Law</span>
                  <span className="font-bold text-slate-800 truncate block">
                    {analysisReport.sectionsOfLaw || "Section 173(3) BNSS, 2023"}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
