"use client";

import { isMhcOrMmRole, canRegisterComplaintRole } from "@/lib/officerRoles";
import React, { Suspense, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import { Sidebar } from "./Sidebar";
import { MobileHeader } from "./MobileHeader";
import { MobileBottomNav } from "./MobileBottomNav";
import { TopBarHindiAutocorrect } from "./TopBarHindiAutocorrect";
import { TopBarDictation } from "./TopBarDictation";
import { TopBarModuleSwitcher } from "./TopBarModuleSwitcher";
import { TopBarThemeToggle } from "./TopBarThemeToggle";
import { TopBarNotifications } from "./TopBarNotifications";
import { TopBarLanguageSwitcher } from "./TopBarLanguageSwitcher";
import { TopBarPersonaSwitcher } from "./TopBarPersonaSwitcher";
import { GlobalKeyboardShortcuts } from "./GlobalKeyboardShortcuts";
import { GlobalTableTools } from "@/components/table/GlobalTableTools";
import { SupervisoryStationFilter } from "./SupervisoryStationFilter";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  PlusCircle,
  Home,
} from "lucide-react";
import Link from "next/link";
import { canRegisterFir } from "@/lib/firIntegrity";
import { Button } from "@/components/ui/button";
import { DraggableAgentButton } from "@/components/agent/DraggableAgentButton";
import { GlobalUploadCameraModal } from "@/components/ui/camera-capture-button";
import { FirPersistenceStatus } from "@/components/fir/FirPersistenceStatus";
import { ViewAsBanner } from "./ViewAsBanner";
import { DevSessionBanner } from "./DevSessionBanner";
import { cn } from "@/lib/utils";


type TopBarPageMeta = {
  label: string;
  href: string;
  badge?: string;
};

function getTopBarPageMeta(pathname: string): TopBarPageMeta | null {
  if (pathname === "/") return null;
  if (pathname.startsWith("/admin/crimegpt")) {
    return { label: "CrimeGPT", href: "/admin/crimegpt" };
  }
  if (pathname.startsWith("/admin/locations")) {
    return { label: "System Management (Locations)", href: "/admin/locations", badge: "Developer Admin" };
  }
  if (pathname.startsWith("/admin/accounts")) {
    return { label: "System Management (Accounts)", href: "/admin/accounts", badge: "Developer Admin" };
  }
  if (pathname.startsWith("/admin/backups")) {
    return { label: "System Management (DB Backups)", href: "/admin/backups", badge: "Developer Admin" };
  }
  if (pathname.startsWith("/admin/ai-features")) {
    return { label: "System Management (AI Features)", href: "/admin/ai-features", badge: "Developer Admin" };
  }
  if (pathname.startsWith("/settings")) {
    return { label: "System Management (Settings)", href: "/settings", badge: "Developer Admin" };
  }
  if (pathname.startsWith("/admin")) {
    return {
      label: "System Management",
      href: "/admin",
      badge: "Developer Admin",
    };
  }
  if (pathname.startsWith("/general-diary/new")) {
    return { label: "Roznamcha GD (New Entry)", href: "/general-diary/new" };
  }
  if (pathname.startsWith("/general-diary")) {
    return { label: "Roznamcha GD", href: "/general-diary" };
  }
  if (pathname.startsWith("/fir/zero")) {
    return { label: "FIR Module (Zero FIR Register)", href: "/fir/zero" };
  }
  if (pathname.startsWith("/fir/ui")) {
    return { label: "FIR Module (UI)", href: "/fir/ui" };
  }
  if (pathname.startsWith("/fir/register")) {
    return { label: "FIR Register", href: "/fir/register" };
  }
  if (pathname.startsWith("/fir-workspace")) {
    return { label: "FIR Module (Investigation Workspace)", href: "/fir-workspace" };
  }
  if (pathname.startsWith("/fir")) {
    return { label: "FIR Module", href: "/fir" };
  }
  if (pathname.startsWith("/complaints/register")) {
    return { label: "Complaints & Enquiry (Register Complaint)", href: "/complaints/register" };
  }
  if (pathname.startsWith("/enquiry-workspace")) {
    return { label: "Complaints & Enquiry (Enquiry Workspace)", href: "/enquiry-workspace" };
  }
  if (pathname.startsWith("/complaints")) {
    return { label: "Complaints & Enquiry", href: "/complaints" };
  }
  if (pathname.startsWith("/registrations/ncr")) {
    return { label: "Registrations (NCR)", href: "/registrations/ncr" };
  }
  if (pathname.startsWith("/registrations/missing")) {
    return { label: "Registrations (Missing Person)", href: "/registrations/missing" };
  }
  if (pathname.startsWith("/registrations/uidb")) {
    return { label: "Registrations (UIDB)", href: "/registrations/uidb" };
  }
  if (pathname.startsWith("/registrations/kalandra")) {
    return { label: "Registrations (Kalandra)", href: "/registrations/kalandra" };
  }
  if (pathname.startsWith("/registrations")) {
    return { label: "Registrations", href: "/registrations" };
  }
  if (pathname.startsWith("/reports")) {
    return { label: "Reports", href: "/reports" };
  }
  if (pathname.startsWith("/telecom")) {
    return { label: "IT / Cyber Cell (Telecom)", href: "/telecom" };
  }
  if (pathname.startsWith("/cyber-requests")) {
    return { label: "IT / Cyber Cell", href: "/cyber-requests" };
  }
  if (pathname.startsWith("/prosecution/scrutiny")) {
    return { label: "Prosecution & Courts (Scrutiny)", href: "/prosecution/scrutiny" };
  }
  if (pathname.startsWith("/prosecution/court-affidavits")) {
    return { label: "Prosecution & Courts (Court Affidavits)", href: "/prosecution/court-affidavits" };
  }
  if (pathname.startsWith("/prosecution")) {
    return { label: "Prosecution & Courts", href: "/prosecution" };
  }
  if (pathname.startsWith("/audits")) {
    return { label: "Audits & Inspection", href: "/audits" };
  }
  if (pathname.startsWith("/station-profile")) {
    return { label: "Station Profile", href: "/station-profile" };
  }
  if (pathname.startsWith("/acts-sections")) {
    return { label: "Acts & Sections", href: "/acts-sections" };
  }
  if (pathname.startsWith("/grievances")) {
    return { label: "Helpdesk & Developer Support", href: "/grievances" };
  }
  if (pathname.startsWith("/tada")) {
    return { label: "TA / DA", href: "/tada" };
  }
  if (pathname.startsWith("/record-transfers")) {
    return { label: "Record Transfers", href: "/record-transfers" };
  }
  if (pathname.startsWith("/users")) {
    return { label: "Users", href: "/users" };
  }
  if (pathname.startsWith("/ai-investigation")) {
    return { label: "AI Investigation", href: "/ai-investigation" };
  }
  return null;
}

function EmbedTelecomShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isEmbeddedTelecom = pathname === "/telecom" && searchParams.get("embed") === "1";
  if (isEmbeddedTelecom) {
    return <main className="min-h-screen w-full bg-slate-50 text-slate-900">{children}</main>;
  }
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <Suspense fallback={<AppShellFull>{children}</AppShellFull>}>
      <AppShellRouter pathname={pathname}>{children}</AppShellRouter>
    </Suspense>
  );
}

function AppShellRouter({ pathname, children }: { pathname: string; children: React.ReactNode }) {
  const searchParams = useSearchParams();
  const isEmbeddedTelecom = pathname === "/telecom" && searchParams.get("embed") === "1";
  if (isEmbeddedTelecom) {
    return <EmbedTelecomShell>{children}</EmbedTelecomShell>;
  }
  return <AppShellFull>{children}</AppShellFull>;
}

function AppShellFull({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { currentUser, sessionUser, isAuthenticated, switching } = useAuth();
  const { t } = useLanguage();

  const router = useRouter();
  const [complaintSaveError,setComplaintSaveError]=useState('');
  const [parthPreference, setParthPreference] = useState<{ key: string; hidden: boolean }>();
  const parthPreferenceKey = `cms:mobile-parth-hidden:${sessionUser.id}`;
  const mobileParthHidden = parthPreference?.key === parthPreferenceKey && parthPreference.hidden;

  React.useEffect(() => {
    if (!isAuthenticated) return;
    // PARTH stays hidden until the officer turns it on from Quick Controls: a
    // fresh session must never show (or wake) the agent by itself.
    let hidden = true;
    try {
      const stored = localStorage.getItem(parthPreferenceKey);
      if (stored !== null) hidden = stored === "true";
    } catch {
      // The setting still works for the current session.
    }
    setParthPreference({ key: parthPreferenceKey, hidden });
  }, [isAuthenticated, parthPreferenceKey]);

  function setMobileParthHidden(hidden: boolean) {
    setParthPreference({ key: parthPreferenceKey, hidden });
    try {
      localStorage.setItem(parthPreferenceKey, String(hidden));
    } catch {
      // The setting still works for the current session.
    }
  }

  React.useEffect(() => {
    const showSaveError = (event: Event) => setComplaintSaveError(String((event as CustomEvent).detail));
    window.addEventListener("complaints_save_error", showSaveError);
    return () => window.removeEventListener("complaints_save_error", showSaveError);
  }, []);


  // If unauthenticated and not on /login, redirect to /login — unless a persona/view-as
  // switch is remounting the tree right now: that must never send the developer to /login.
  React.useEffect(() => {
    if (!isAuthenticated && pathname !== "/login" && !switching) {
      router.replace("/login");
    }
  }, [isAuthenticated, pathname, router, switching]);

  // If on login page or unauthenticated, render without shell
  if (!isAuthenticated && pathname !== "/login") return null;
  if (pathname === "/login") {
    return <>{children}</>;
  }

  const isFir = pathname.startsWith("/fir") || pathname.startsWith("/fir-workspace");
  const isComplaints = !isFir && (pathname.startsWith("/complaints") || pathname.startsWith("/enquiry-workspace"));

  // Only MHC, SHO, and Superior officers can register complaints/FIR (EOs cannot register complaints or FIR)
  const isMhc = isMhcOrMmRole(currentUser?.role);
  const isSho = currentUser?.role === "SHO" || currentUser?.id === "usr_sho_1";
  const isSuperior = currentUser?.role === "DSP_SUBDIV" || currentUser?.role === "SP_DISTRICT" || currentUser?.role === "SUPER_ADMIN";
  const canRegisterComplaint = canRegisterComplaintRole(currentUser);
  const pageMeta = getTopBarPageMeta(pathname);

  return (
    <div className="cms-shell min-h-screen max-w-full bg-white flex flex-col lg:flex-row antialiased text-slate-800">
      {complaintSaveError&&<div role="alert" className="fixed top-3 left-3 right-3 z-[150] bg-amber-50 text-amber-950 border border-amber-400 rounded-lg p-3 text-sm shadow-lg">{complaintSaveError}<button className="ml-4 underline" onClick={()=>setComplaintSaveError('')}>Dismiss</button></div>}
      {/* Desktop Collapsible Hover Sidebar */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen pb-20 lg:pb-8 lg:pl-[var(--cms-sidebar-width,71px)] transition-[padding-left] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]">
        <FirPersistenceStatus />
        {/* Developer view-as / impersonation indicators */}
        <DevSessionBanner />
        <ViewAsBanner />
        {/* Mobile Header */}
        <MobileHeader
          mobileParthHidden={mobileParthHidden}
          onToggleMobileParth={() => setMobileParthHidden(!mobileParthHidden)}
        />

        {/* Desktop Top Header Bar - Compact, title-integrated */}
        <header className="cms-topbar hidden lg:flex items-center justify-between min-h-12 pl-2.5 pr-5 bg-white text-slate-800 border-b border-slate-200/90 sticky top-0 z-45">
          {/* Left: Home Button + Current Page / Module Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Direct HOME button to navigate to Modules Portal view */}
            <Link
              href="/"
              title="Modules Portal (Home)"
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all border shadow-xs cursor-pointer shrink-0",
                pathname === "/"
                  ? "bg-[#203c88] !text-white border-[#203c88] shadow-xs hover:bg-[#1a3170]"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-700 hover:text-[#203c88] border-slate-200"
              )}
            >
              <Home className={cn("w-3.5 h-3.5 shrink-0", pathname === "/" ? "!text-white" : "text-slate-600")} />
              <span className={pathname === "/" ? "!text-white font-bold" : "font-bold"}>
                {t("HOME") || "HOME"}
              </span>
            </Link>

            {pageMeta && (
              <>
                <div className="h-4 w-px bg-slate-300 shrink-0" />
                <Link
                  href={pageMeta.href}
                  className="inline-flex items-center min-w-0 text-lg sm:text-xl font-extrabold uppercase tracking-wider text-slate-900 hover:text-[#203c88] transition-colors leading-tight"
                >
                  <span className="truncate">{t(pageMeta.label) || pageMeta.label}</span>
                </Link>
                {pageMeta.badge && (
                  <span className="hidden xl:inline-flex items-center text-[10px] font-semibold uppercase tracking-wider text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full shrink-0">
                    {pageMeta.badge}
                  </span>
                )}
              </>
            )}

            {/* Switch Module Dropdown with LayoutGrid Icon (mobile/tablet only) */}
            <div className="lg:hidden">
              <TopBarModuleSwitcher />
            </div>
          </div>

          {/* Right Header Controls: Station Filter + Notifications + Dictation + Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 text-slate-800">
              {isSuperior ? (
                <SupervisoryStationFilter />
              ) : (
                <span className="font-semibold text-xs text-slate-800 tracking-tight whitespace-nowrap">
                  {currentUser.stationName}
                </span>
              )}
              <span
                className="hidden cms-topbar-district-badge text-[10px] bg-[#eef1ff] !text-[#203c88] dark:!bg-[#1e3a8a] dark:!text-[#ffffff] dark:!border-[#3b82f6] px-1.5 py-0.5 rounded border border-[#6d85bd]/60 font-semibold shadow-xs"
              >
                {currentUser.district}
              </span>
            </div>

            <div className="h-4 w-px bg-slate-300 shrink-0" />

            {/* Officer Notifications Bell Icon */}
            <TopBarNotifications />

            {/* In FIR Module (e.g. /fir Register Page), Red Register FIR Button right after Bell icon */}
            {isFir && pathname !== "/fir" && pathname !== "/fir/register" && canRegisterFir(currentUser?.role) && (
              <Link href="/fir/register">
                <Button size="sm" className="gap-1.5 text-xs bg-red-600 hover:bg-red-700 text-white font-bold shadow-xs">
                  <PlusCircle className="w-3.5 h-3.5" />
                  {t("Register FIR")}
                </Button>
              </Link>
            )}

            {/* Universal Police Dictation (Hindi & English Voice Input) */}
            <TopBarDictation />

            {isComplaints && pathname !== '/complaints' && pathname !== '/complaints/register' && canRegisterComplaint && (
              <Link href="/complaints/register">
                <Button size="sm" className="gap-1.5 text-xs bg-red-600 hover:bg-red-700 text-white shadow-xs">
                  <PlusCircle className="w-3.5 h-3.5" />
                  {t("Register Complaint")}
                </Button>
              </Link>
            )}


            {/* Police Persona Switcher Icon with Dropdown */}
            <TopBarPersonaSwitcher
              parthHidden={mobileParthHidden}
              onRestoreParth={() => setMobileParthHidden(false)}
            />
          </div>
        </header>

        {/* Dynamic Page Content */}
        <main className="cms-main flex-1 px-2 py-2 sm:p-6 w-full max-w-full overflow-x-clip mx-auto min-w-0">{children}</main>

        {/* Mobile Bottom Navigation */}
        <MobileBottomNav />
      </div>

      {/* Floating Draggable CMS AI Agent */}
      <GlobalKeyboardShortcuts />
      <GlobalTableTools />
      <DraggableAgentButton
        hiddenOnMobile={mobileParthHidden}
        onHideOnMobile={() => setMobileParthHidden(true)}
      />

      {/* Universal Camera & File Upload Option Selector */}
      <GlobalUploadCameraModal />




    </div>
  );
}
