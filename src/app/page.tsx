"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  BookOpen,
  FileText,
  Shield,
  ArrowRight,
  Clock,
  Building,
  Lock,
  ChevronRight,
  Users,
  Scale,
  Landmark,
  ClipboardList,
  FileBarChart,
  Radio,
  Pencil,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useModule } from "@/context/ModuleContext";
import { ComplaintService } from "@/services/complaintService";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { RegistrationService } from "@/services/registrationService";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { useSupervisoryStation } from "@/hooks/useSupervisoryStation";
import { Button } from "@/components/ui/button";

export default function PostLoginPortalPage() {
  const { currentUser } = useAuth();
  const { matchesSupervisoryStation } = useSupervisoryStation();
  const { switchToModule } = useModule();

  const [complaintCount, setComplaintCount] = useState<number | null>(null);
  const [gdCount, setGdCount] = useState<number | null>(null);
  const [firCount, setFirCount] = useState<number | null>(null);
  const [regCount, setRegCount] = useState<number | null>(null);

  useEffect(() => {
    async function loadStats() {
      try {
        const isSuperior = ["SUPER_ADMIN", "SP_DISTRICT", "DSP_SUBDIV"].includes(currentUser.role);
        const isIoRole = currentUser.role === "ENQUIRY_OFFICER";
        const [complaints, gdEntries] = await Promise.all([
          ComplaintService.getComplaints({assignedEo:isIoRole ? (currentUser.pno || currentUser.name) : undefined,viewerRole:currentUser.role,viewerStation:currentUser.stationName}),
          GeneralDiaryService.getEntries({date:new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date()), policeStation: isSuperior ? undefined : currentUser.stationName, isLocked: true}),
        ]);
        const activeComplaints = complaints.filter(c => {
          if (!isSuperior && currentUser.stationName && c.policeStation && c.policeStation.trim().toLowerCase() !== currentUser.stationName.trim().toLowerCase()) {
            return false;
          }
          if (!matchesSupervisoryStation(currentUser.role, c.policeStation)) {
            return false;
          }
          return ! /^(COMPLETE|DISPOSED|FIR_REGISTER|TRANSFERRED)/.test(String(c.status).toUpperCase().replace(/ /g,"_"));
        });
        setComplaintCount(activeComplaints.length);
        setGdCount(gdEntries.length);
        const firs = firService.getAllFirs();
        const visibleFirs = firs.filter(f => isFirVisibleToUser(currentUser, f) && matchesSupervisoryStation(currentUser.role, f.policeStation));
        setFirCount(visibleFirs.length);
        const regs = RegistrationService.getEntries();
        setRegCount(regs.filter(r => (currentUser.role === "SUPER_ADMIN" || r.district?.toLowerCase() === currentUser.district.toLowerCase() && (["SP_DISTRICT","DSP_SUBDIV"].includes(currentUser.role) || r.stationName?.toLowerCase()===currentUser.stationName.toLowerCase())) && matchesSupervisoryStation(currentUser.role, r.stationName)).length);
      } catch (e) {
        // Fallback
      }
    }
    loadStats();
  }, [currentUser, matchesSupervisoryStation]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 py-2 sm:py-3 animate-in fade-in-50 text-slate-800">
      {/* Title & Instructions - Minimalist */}
      <div className="px-1 text-center sm:text-left flex items-center justify-between">
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          Select Operational Module
        </h2>
        <span className="hidden text-xs text-slate-400 font-medium">8 Operational Modules Active</span>
      </div>

      {/* Primary operational modules: four cards per row on desktop. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 auto-rows-fr gap-3 pt-1 w-full max-w-7xl">
        {/* TAB 1: ROZNAMCHA GD (GENERAL DIARY) */}
        <Link
          href="/general-diary"
          onClick={() => switchToModule("ROZNAMCHA")}
          className="cursor-pointer bg-sky-50/90 rounded-xl border border-sky-200 hover:border-sky-400 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-sky-600 text-white flex items-center justify-center shadow-xs">
                <BookOpen className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-sky-950 leading-snug">
                Roznamcha GD
              </h3>
            </div>

            {/* Status Pills */}
            <div className="pt-0.5 flex flex-wrap gap-1.5 text-xs">
              <span className="bg-white/90 text-sky-900 px-2.5 py-1 rounded-md border border-sky-200 text-xs font-medium flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-600" />
                {gdCount ?? "—"} Entries Today
              </span>
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Lock className="w-3 h-3 text-emerald-600" />
                Tamper-Evident Active
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Station Ledger</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Roznamcha</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>

        {/* TAB 2: COMPLAINT MANAGEMENT */}
        <Link
          href="/complaints"
          onClick={() => switchToModule("COMPLAINTS")}
          className="cursor-pointer bg-amber-50/90 rounded-xl border border-amber-200 hover:border-amber-400 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-amber-600 text-white flex items-center justify-center shadow-xs">
                <FileText className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-amber-950 leading-snug">
                Complaint Management
              </h3>
            </div>

            {/* Status Pills */}
            <div className="pt-0.5 flex flex-wrap gap-1.5 text-xs">
              <span className="bg-white/90 text-amber-900 px-2.5 py-1 rounded-md border border-amber-200 text-xs font-medium flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-600" />
                {complaintCount ?? "—"} Active Complaints
              </span>
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Clock className="w-3 h-3 text-amber-500" />
                Under Enquiry
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Petitions &amp; Enquiry</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Complaints</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>

        {/* TAB 3: FIR (FIRST INFORMATION REPORT) */}
        <Link
          href="/fir"
          onClick={() => switchToModule("FIR")}
          className="cursor-pointer bg-red-50/95 rounded-xl border border-red-300 hover:border-red-500 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-red-600 text-white flex items-center justify-center shadow-xs">
                <Scale className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-red-950 leading-snug">
                FIR Register
              </h3>
            </div>
            {/* Status Pills */}
            <div className="pt-0.5 flex flex-wrap gap-1.5 text-xs">
              <span className="bg-white/90 text-red-900 px-2.5 py-1 rounded-md border border-red-200 text-xs font-medium flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-red-600" />
                {firCount ?? "—"} Registered FIRs
              </span>
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Clock className="w-3 h-3 text-rose-500" />
                Investigation Active
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Crime Records</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open FIR Register</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>

        {/* TAB 4: REGISTRATIONS (UIDB/UD, Missing Person, Missing Cattle, Lost Property) */}
        <Link
          href="/registrations"
          onClick={() => switchToModule("REGISTRATIONS")}
          className="cursor-pointer bg-teal-50/90 rounded-xl border border-teal-200 hover:border-teal-400 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-teal-600 text-white flex items-center justify-center shadow-xs">
                <ClipboardList className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-teal-950 leading-snug">
                Registrations
              </h3>
            </div>
            {/* Status Pills */}
            <div className="pt-0.5 flex flex-wrap gap-1.5 text-xs">
              <span className="bg-white/90 text-teal-900 px-2.5 py-1 rounded-md border border-teal-200 text-xs font-medium flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5 text-teal-600" />
                {regCount ?? "—"} Total Entries
              </span>
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Clock className="w-3 h-3 text-indigo-500" />
                4 Active Registers
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Police Registers</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Registrations</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>

        {/* TAB 5: REPORTS & AUDIT */}
        <Link
          href="/reports"
          onClick={() => switchToModule("REPORTS")}
          className="cursor-pointer bg-purple-50/90 rounded-xl border border-purple-200 hover:border-purple-400 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-purple-600 text-white flex items-center justify-center shadow-xs">
                <FileBarChart className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-purple-950 leading-snug">
                Reports
              </h3>
            </div>
            {/* Status Pills */}
            <div className="pt-0.5 flex flex-wrap gap-1.5 text-xs">
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <FileBarChart className="w-3 h-3 text-slate-400" />
                3 Official Formats
              </span>
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Clock className="w-3 h-3 text-purple-600" />
                Live Portal Audit
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Statutory Reports</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Reports</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>

        {/* TAB 7: TELECOM EVIDENCE ANALYSIS */}
        <Link
          href="/telecom"
          onClick={() => switchToModule("TELECOM")}
          className="cursor-pointer bg-indigo-50/90 rounded-xl border border-indigo-200 hover:border-indigo-400 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                <Radio className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-indigo-950 leading-snug">
                Telecom Evidence Analysis
              </h3>
            </div>
            <span className="hidden font-mono text-[9px] text-cyan-800 bg-cyan-50 border border-cyan-200/70 px-2 py-0.5 rounded-md font-semibold">
                CDR / IPDR / GIS
              </span>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Cyber &amp; Telecom Cell</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Telecom Analysis</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>

        {/* TAB 6: PROSECUTION & COURTS */}
        <Link
          href="/prosecution"
          onClick={() => switchToModule("PROSECUTION")}
          className="cursor-pointer bg-emerald-50/90 rounded-xl border border-emerald-200 hover:border-emerald-400 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Landmark className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-emerald-950 leading-snug">
                Prosecution & Courts
              </h3>
            </div>
            <span className="hidden font-mono text-[9px] text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 rounded-md font-semibold">
                BNSS / Courts
              </span>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Legal Branch</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Prosecution</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600" />
            </div>
          </div>
        </Link>

        {/* TAB 8: AUDITS & INSPECTION */}
        <Link
          href="/audits"
          onClick={() => switchToModule("AUDITS")}
          className="cursor-pointer bg-slate-100/90 rounded-xl border border-slate-300 hover:border-slate-500 p-4 min-w-0 shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg shrink-0 bg-slate-700 text-white flex items-center justify-center shadow-xs">
                <Pencil className="w-5 h-5" />
              </div>
              <h3 className="min-w-0 flex-1 text-base sm:text-lg font-bold text-slate-900 leading-snug">
                Audits &amp; Inspection
              </h3>
            </div>

            {/* Status Pills */}
            <div className="pt-0.5 flex flex-wrap gap-1.5 text-xs">
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Clock className="w-3 h-3 text-slate-400" />
                Case Pendency
              </span>
              <span className="hidden bg-slate-50 text-slate-600 px-2 py-0.5 rounded-md border border-slate-200/60 text-[10px] font-normal items-center gap-1.5">
                <Lock className="w-3 h-3 text-blue-600" />
                Compliance Review
              </span>
            </div>
          </div>

          {/* Action Button */}
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[11px] text-slate-400">Authorized Records</span>
            <div className="text-xs font-medium text-slate-800 flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>Open Audits</span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900" />
            </div>
          </div>
        </Link>
      </div>

      {/* Police Station Profile Info Strip */}
      <div className="hidden bg-white border border-slate-200/80 rounded-xl p-4 flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 shadow-[0_1px_2px_0_rgba(0,0,0,0.02)]">
        <div className="flex items-center gap-2">
          <Building className="w-3.5 h-3.5 text-slate-400" />
          <span>
            <strong className="font-semibold text-slate-800">{currentUser.stationName}</strong> • {currentUser.district || "Haryana"} District • Haryana Police
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link href="/station-profile" className="text-slate-600 hover:text-slate-900 font-medium">
            Station Profile
          </Link>
          <span>•</span>
          <Link href="/users" className="text-slate-600 hover:text-slate-900 font-medium">
            Staff Directory
          </Link>
        </div>
      </div>
    </div>
  );
}
