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
  Bot,
  BrainCircuit,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useModule } from "@/context/ModuleContext";
import { ComplaintService } from "@/services/complaintService";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { RegistrationService } from "@/services/registrationService";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { canUseCrimeGpt } from "@/lib/crimeGptAccess";
import { useSupervisoryStation } from "@/hooks/useSupervisoryStation";
import { Button } from "@/components/ui/button";

export default function PostLoginPortalPage() {
  const { currentUser, sessionUser, isViewAs } = useAuth();
  const isDeveloperAdmin =
    (sessionUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN") && !isViewAs;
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
      {/* Title & Subtitle */}
      <div className="px-1 text-center space-y-1.5 pt-2 pb-1">
        <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
          Select Operational Module
        </h2>
        <p className="text-sm text-slate-500">
          Choose a module to proceed with operations and case tracking
        </p>
      </div>

      {/* Primary operational modules: four cards per row on desktop. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 auto-rows-fr gap-4 pt-2 w-full max-w-7xl">
        {/* TAB 1: ROZNAMCHA GD (GENERAL DIARY) */}
        <Link
          href="/general-diary"
          onClick={() => switchToModule("ROZNAMCHA")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-blue-50/90 rounded-3xl border border-blue-300 hover:border-blue-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-blue-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <BookOpen className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Roznamcha GD
            </h3>
          </div>
          <p className="text-xs font-medium text-blue-800/80 mt-4">
            Station Ledger · {gdCount ?? "—"} Entries Today
          </p>
        </Link>

        {/* TAB 2: COMPLAINT MANAGEMENT */}
        <Link
          href="/complaints"
          onClick={() => switchToModule("COMPLAINTS")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-amber-50/90 rounded-3xl border border-amber-300 hover:border-amber-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-amber-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <FileText className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Complaint Management
            </h3>
          </div>
          <p className="text-xs font-medium text-amber-800/80 mt-4">
            Petitions &amp; Enquiry · {complaintCount ?? "—"} Active
          </p>
        </Link>

        {/* TAB 3: FIR (FIRST INFORMATION REPORT) */}
        <Link
          href="/fir"
          onClick={() => switchToModule("FIR")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-red-50/95 rounded-3xl border border-red-300 hover:border-red-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-red-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <Scale className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              FIR Register
            </h3>
          </div>
          <p className="text-xs font-medium text-red-800/80 mt-4">
            Crime Records · {firCount ?? "—"} Registered FIRs
          </p>
        </Link>

        {/* TAB 4: REGISTRATIONS (UIDB/UD, Missing Person, Missing Cattle, Lost Property) */}
        <Link
          href="/registrations"
          onClick={() => switchToModule("REGISTRATIONS")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-emerald-50/90 rounded-3xl border border-emerald-300 hover:border-emerald-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <ClipboardList className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Registrations
            </h3>
          </div>
          <p className="text-xs font-medium text-emerald-800/80 mt-4">
            Police Registers · {regCount ?? "—"} Total Entries
          </p>
        </Link>

        {/* TAB 5: REPORTS & AUDIT */}
        <Link
          href="/reports"
          onClick={() => switchToModule("REPORTS")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-purple-50/90 rounded-3xl border border-purple-300 hover:border-purple-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-purple-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <FileBarChart className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Reports
            </h3>
          </div>
          <p className="text-xs font-medium text-purple-800/80 mt-4">
            Statutory &amp; Weekly Crime Reports
          </p>
        </Link>

        {/* TAB 7: CYBER CELL REQUESTS */}
        <Link
          href="/cyber-requests"
          onClick={() => switchToModule("CYBER")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-cyan-50/95 rounded-3xl border border-cyan-300 hover:border-cyan-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-cyan-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <Radio className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              IT/Cyber Cell Requests
            </h3>
          </div>
          <p className="text-xs font-medium text-cyan-800/80 mt-4">
            IT Cell Hardware &amp; Cyber Cell · CDR / IPDR
          </p>
        </Link>

        {/* TAB 6: PROSECUTION & COURTS */}
        <Link
          href="/prosecution"
          onClick={() => switchToModule("PROSECUTION")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-pink-50/90 dark:bg-pink-950/60 rounded-3xl border border-pink-300 dark:border-pink-800 hover:border-pink-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-pink-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <Landmark className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Prosecution &amp; Courts
            </h3>
          </div>
          <p className="text-xs font-medium text-pink-800/80 dark:text-pink-300 mt-4">
            Legal Branch · BNSS &amp; Court Monitoring
          </p>
        </Link>

        {/* TAB 8: AUDITS & INSPECTION */}
        <Link
          href="/audits"
          onClick={() => switchToModule("AUDITS")}
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-slate-100/90 dark:bg-slate-800/80 rounded-3xl border border-slate-400 dark:border-slate-600 hover:border-slate-600 dark:hover:border-slate-400 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-slate-700 dark:bg-slate-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <Pencil className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Audits &amp; Inspection
            </h3>
          </div>
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-4">
            Authorized Records &amp; Compliance
          </p>
        </Link>

        {/* MODULE: HELPDESK / GRIEVANCES */}
        <Link
          href="/grievances"
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-orange-50/95 rounded-3xl border border-orange-300 hover:border-orange-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-orange-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              Helpdesk
            </h3>
          </div>
          <p className="text-xs font-medium text-orange-800/80 mt-4">
            Grievances &amp; Support · Raise / Track Tickets
          </p>
        </Link>

        {/* MODULE: CRIMEGPT (AI database assistant — SP, ASP and Developer Administrator) */}
        {canUseCrimeGpt(currentUser) && (
          <Link
            href="/admin/crimegpt"
            style={{ borderRadius: "24px" }}
            className="cms-module-card cursor-pointer bg-violet-50/95 rounded-3xl border border-violet-300 hover:border-violet-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl shrink-0 bg-violet-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <Bot className="w-6 h-6" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                CrimeGPT
              </h3>
            </div>
            <p className="text-xs font-medium text-violet-800/80 mt-4">
              AI Database Assistant · SP, ASP &amp; Developer
            </p>
          </Link>
        )}

        {/* MODULE: AI INVESTIGATION (InvestiQ) */}
        <a
          href="/ai-investigation"
          target="_blank"
          rel="noopener noreferrer"
          style={{ borderRadius: "24px" }}
          className="cms-module-card cursor-pointer bg-slate-100/95 rounded-3xl border border-slate-300 hover:border-slate-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl shrink-0 bg-slate-800 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
              <BrainCircuit className="w-6 h-6" />
            </div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
              AI Investigation
            </h3>
          </div>
          <p className="text-xs font-medium text-slate-700/80 mt-4">
            InvestiQ · AI Investigation Workspace
          </p>
        </a>

        {/* MODULE: ADMINISTRATIVE MANAGEMENT (Developer Admin Only) */}
        {isDeveloperAdmin && (
          <Link
            href="/admin"
            style={{ borderRadius: "24px" }}
            className="cms-module-card cursor-pointer bg-indigo-50/95 rounded-3xl border border-indigo-300 hover:border-indigo-500 p-6 sm:p-7 min-h-[168px] min-w-0 shadow-md hover:shadow-xl transition-all duration-200 group flex flex-col justify-between text-inherit no-underline"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl shrink-0 bg-[#1e3a8a] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                Administrative Management
              </h3>
            </div>
            <p className="text-xs font-medium text-indigo-800/80 mt-4">
              Locations · Accounts · DB Backups · Settings
            </p>
          </Link>
        )}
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
