"use client";

import { isMhcOrMmRole } from "@/lib/officerRoles";
import React, { useState } from "react";
import Link from "next/link";
import { canRegisterFir } from "@/lib/firIntegrity";
import { usePathname } from "next/navigation";
import { Shield, Bell, Menu, X, BookOpen, FileText, ChevronDown, ArrowLeft, LayoutGrid, PlusCircle, Scale, ClipboardList, FileBarChart, FileCheck2, BookmarkCheck, ReceiptText, Home, Bot, BrainCircuit, ExternalLink, Building2, Users, Settings, HardDrive, MapPin, User, LogOut, Inbox, Network, Landmark, LifeBuoy, Sparkles } from "lucide-react";
import { SupervisoryStationFilter } from "./SupervisoryStationFilter";
import { useAuth } from "@/context/AuthContext";
import { TopBarHindiAutocorrect } from "./TopBarHindiAutocorrect";
import { TopBarDictation } from "./TopBarDictation";
import { TopBarModuleSwitcher } from "./TopBarModuleSwitcher";
import { TopBarThemeToggle } from "./TopBarThemeToggle";
import { TopBarNotifications } from "./TopBarNotifications";
import { TopBarLanguageSwitcher } from "./TopBarLanguageSwitcher";
import { TopBarPersonaSwitcher } from "./TopBarPersonaSwitcher";
import { useLanguage } from "@/context/LanguageContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { cn } from "@/lib/utils";
import { canUseCrimeGpt } from "@/lib/crimeGptAccess";

function formatMobileRankBadge(rank?: string | null): string {
  if (!rank) return "OFF";
  const upper = rank.trim().toUpperCase();
  const map: Record<string, string> = {
    HEAD_CONSTABLE: "HC",
    CONSTABLE: "CONST",
    ASSISTANT_SUB_INSPECTOR: "ASI",
    SUB_INSPECTOR: "SI",
    INSPECTOR: "INSP",
    DEPUTY_SUPERINTENDENT: "DSP",
    DSP_SUBDIV: "DSP",
    SP_DISTRICT: "SP",
    SUPER_ADMIN: "ADMIN",
  };
  return map[upper] || upper.slice(0, 4);
}

export function MobileHeader({ mobileParthHidden, onToggleMobileParth }: {
  mobileParthHidden: boolean;
  onToggleMobileParth: () => void;
}) {
  const pathname = usePathname();
  const { currentUser, sessionUser, isViewAs, logout } = useAuth();
  const { t } = useLanguage();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  useEscapeKey(drawerOpen && !showSignOutModal, () => setDrawerOpen(false));
  useEscapeKey(userMenuOpen && !showSignOutModal, () => setUserMenuOpen(false));
  useEscapeKey(showSignOutModal, () => setShowSignOutModal(false));

  const isRoznamcha = pathname.startsWith("/general-diary");
  const isFir = pathname.startsWith("/fir") || pathname.startsWith("/fir-workspace");
  const isComplaints = !isFir && (pathname.startsWith("/complaints") || pathname.startsWith("/enquiry-workspace"));
  const isRegistrations = pathname.startsWith("/registrations");
  const isReports = pathname.startsWith("/reports");
  const isProsecution = pathname.startsWith("/prosecution");

  const isMhc = isMhcOrMmRole(currentUser?.role);
  const isSho = currentUser?.role === "SHO" || currentUser?.id === "usr_sho_1";
  const isSuperior =
    currentUser?.role === "DSP_SUBDIV" ||
    currentUser?.role === "SP_DISTRICT" ||
    currentUser?.role === "SUPER_ADMIN" ||
    currentUser?.role === "ASP";
  const isDeveloperAdmin = sessionUser?.id === "cms_developer_admin" && !isViewAs;
  const canOpenCrimeGpt = isDeveloperAdmin;
  const canRegisterComplaint = isSho || currentUser?.role === "SUPER_ADMIN";

  const drawerItemClass = (active: boolean) =>
    cn(
      "relative flex items-center gap-3 px-3 min-h-[38px] py-1.5 rounded-lg text-[13px] transition-colors",
      active
        ? "bg-[#eef2ff] dark:bg-blue-950/60 text-slate-900 dark:text-white font-semibold before:content-[''] before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r-full before:bg-[#1e3a8a] dark:before:bg-blue-400"
        : "text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-50 dark:hover:bg-slate-800/60"
    );

  const drawerIconClass = (active: boolean) =>
    cn("w-[16px] h-[16px] shrink-0", active ? "text-[#1e3a8a] dark:text-blue-400" : "text-slate-500 dark:text-slate-400");

  return (
    <>
      <header className="print:hidden lg:hidden sticky top-0 z-45 bg-white/95 dark:bg-[#0d1930]/95 backdrop-blur-sm border-b border-slate-200/80 dark:border-[#1e2c48] text-slate-900 dark:text-slate-100 shadow-2xs">
        {/* Main Bar */}
        <div className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 flex items-center justify-between gap-2">
          {/* LEFT: Hamburger Menu Trigger + Police Crest & Station Title */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                setDrawerOpen(!drawerOpen);
              }}
              aria-label="Toggle menu"
              aria-expanded={drawerOpen}
              className="w-8 h-8 min-w-8 min-h-8 sm:w-auto sm:h-auto sm:min-w-9 sm:min-h-9 rounded-md hover:bg-slate-100 text-slate-600 dark:text-slate-100 active:scale-95 flex items-center justify-center shrink-0 border border-slate-200 dark:border-[#273b63]"
            >
              {drawerOpen ? <X className="w-4 h-4 sm:w-5 sm:h-5" /> : <Menu className="w-4 h-4 sm:w-5 sm:h-5" />}
            </button>
            <div className="min-w-0 flex-1 flex flex-row sm:flex-col items-center sm:items-start gap-1.5 sm:gap-0">
              <div className="flex items-center gap-1.5 shrink-0 sm:shrink sm:flex-wrap">
                <span className="text-[11px] sm:text-[10px] font-bold sm:font-semibold text-slate-700 sm:text-slate-500 dark:text-slate-200 sm:dark:text-slate-300 tracking-wider uppercase truncate">
                  {isRoznamcha ? t("Roznamcha GD") : isFir ? t("FIR Module") : isComplaints ? t("Complaints") : isRegistrations ? t("Registrations") : isReports ? t("Reports") : isProsecution ? t("Prosecution") : "HP CMS"}
                </span>
                <span
                  className="hidden md:inline-block text-[10px] bg-[#eef1ff] !text-[#203c88] dark:!bg-[#1e3a8a] dark:!text-[#ffffff] dark:!border-[#3b82f6] px-1.5 py-0.5 rounded border border-[#6d85bd]/60 font-mono font-bold shrink-0"
                >
                  {formatMobileRankBadge(currentUser.rank)}
                </span>
              </div>
              {isSuperior ? (
                <div className="mt-0 sm:mt-0.5 min-w-0 max-w-full overflow-hidden [&_button]:!min-h-[30px] [&_button]:!h-[30px] [&_button]:!px-1.5 [&_button]:!py-0 [&_button]:!text-[11px] sm:[&_button]:!min-h-[36px] sm:[&_button]:!h-auto sm:[&_button]:!px-2 sm:[&_button]:!py-1 sm:[&_button]:!text-xs">
                  <SupervisoryStationFilter />
                </div>
              ) : (
                <h2 className="text-[11px] sm:text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {t(currentUser.stationName)}
                </h2>
              )}
            </div>
          </div>

          {/* Action Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* Officer Notifications Bell */}
            <div className="[&_button]:!min-w-8 [&_button]:!min-h-8 [&_button]:!w-8 [&_button]:!h-8 sm:[&_button]:!min-w-9 sm:[&_button]:!min-h-9 sm:[&_button]:!w-auto sm:[&_button]:!h-auto">
              <TopBarNotifications isMobile={true} />
            </div>

            {/* Tablet-only inline utilities; kept inside drawer on <640px phones to prevent overlap */}
            <div className="hidden sm:flex items-center gap-1.5">
              <Link
                href="/"
                title={t("Home")}
                aria-label={t("Home")}
                className={cn(
                  "min-w-9 min-h-9 rounded-md border transition-colors flex items-center justify-center shrink-0",
                  pathname === "/" ? "bg-[#203c88] text-white border-[#203c88]" : "hover:bg-white/10 text-inherit dark:text-slate-100 border-current/25 dark:border-[#273b63]"
                )}
              >
                <Home className="w-4 h-4" />
              </Link>
              <TopBarHindiAutocorrect />
              <TopBarModuleSwitcher isMobile={true} />
              <TopBarThemeToggle />
              <TopBarDictation isMobile={true} />
              <TopBarLanguageSwitcher isMobile={true} />
            </div>
            <TopBarPersonaSwitcher isMobile={true} hideTriggerOnMobile={true} />

            {/* Top-Right Circular User Avatar Button (opens floating overlay popover) */}
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setUserMenuOpen((prev) => !prev);
              }}
              aria-label="User Profile & Logout"
              aria-expanded={userMenuOpen}
              className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-[#0b192c] text-white border-2 border-white/30 flex items-center justify-center shrink-0 active:scale-95 transition-transform shadow-xs cursor-pointer"
            >
              <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span className="absolute bottom-0 right-0 w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-400 border-2 border-white dark:border-[#0d1930]" />
            </button>
          </div>
        </div>
      </header>

      {/* Floating User Details & Logout Overlay Popover (renders OVER modules without pushing layout) */}
      {userMenuOpen && (
        <>
          <div
            className="print:hidden fixed inset-0 z-[54] lg:hidden"
            onClick={() => setUserMenuOpen(false)}
          />
          <div
            role="menu"
            className="print:hidden fixed right-2 top-[56px] w-[205px] max-w-[calc(100vw-16px)] rounded-xl bg-white dark:bg-[#0d1930] border border-slate-200 dark:border-[#223456] shadow-lg text-slate-900 dark:text-slate-100 overflow-hidden z-[55] lg:hidden animate-in fade-in-20 zoom-in-95 duration-150"
          >
            <div className="px-2.5 py-2 bg-slate-50 dark:bg-[#091326] border-b border-slate-200 dark:border-[#223456]">
              <div className="flex items-center justify-between gap-1.5">
                <p className="text-[11.5px] font-bold text-[#0b192c] dark:text-white truncate">{sessionUser.name}</p>
                {isViewAs ? (
                  <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 shrink-0">
                    Viewing
                  </span>
                ) : (
                  <span className="text-[9.5px] font-bold text-slate-500 dark:text-slate-400 shrink-0">{t(sessionUser.roleDisplay)}</span>
                )}
              </div>
              <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                UPC: {sessionUser.pno}
              </p>
            </div>
            <div className="p-1.5 grid grid-cols-2 gap-1.5">
              <Link
                href="/station-profile"
                onClick={() => setUserMenuOpen(false)}
                className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                <User className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>{t("Profile")}</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen(false);
                  setShowSignOutModal(true);
                }}
                className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-950/80 text-[11px] font-bold text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>{t("Logout")}</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Mobile Drawer Menu — Design 1: Quiet Civic Drawer */}
      {drawerOpen && (
        <div className="print:hidden fixed inset-0 z-[60] lg:hidden flex" role="dialog" aria-modal="true" aria-label="Mobile navigation menu">
          <div
            className="fixed inset-0 bg-black/35 transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-[264px] max-w-[82vw] bg-white dark:bg-[#0d1930] h-full text-slate-800 dark:text-slate-100 flex flex-col shadow-2xl z-10 rounded-r-2xl border-r border-slate-200/80 dark:border-[#223456] overflow-hidden">
            {/* Compact Brand Header */}
            <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#0b192c] dark:bg-blue-950 flex items-center justify-center text-white shrink-0 shadow-2xs">
                  <Shield className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-tight tracking-tight truncate">
                    HP CMS
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {t(currentUser.stationName)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Single Segmented Pill Quick-Tool Strip */}
            <div className="px-4 pb-3 border-b border-slate-100 dark:border-[#1e2c48]">
              <div className="grid grid-cols-5 items-center rounded-xl bg-slate-100/90 dark:bg-[#13223d] border border-slate-200/70 dark:border-[#24385c] divide-x divide-slate-200/80 dark:divide-[#24385c]">
                <div className="flex items-center justify-center h-9 [&>button]:!w-full [&>button]:!h-full [&>button]:!min-w-0 [&>button]:!min-h-0 [&>button]:!border-0 [&>button]:!bg-transparent [&>button]:!shadow-none [&>button]:!rounded-none [&>button]:hover:!bg-slate-200/60 dark:[&>button]:hover:!bg-slate-700/50">
                  <TopBarThemeToggle />
                </div>
                <div className="flex items-center justify-center h-9 [&>div]:w-full [&>div]:h-full [&>div>button]:!w-full [&>div>button]:!h-full [&>div>button]:!min-w-0 [&>div>button]:!min-h-0 [&>div>button]:!p-0 [&>div>button]:!border-0 [&>div>button]:!bg-transparent [&>div>button]:!shadow-none [&>div>button]:!rounded-none [&>div>button]:hover:!bg-slate-200/60 dark:[&>div>button]:hover:!bg-slate-700/50 [&_.cms-dictation-language-badge]:!hidden">
                  <TopBarDictation isMobile={true} />
                </div>
                <div className="flex items-center justify-center h-9 [&>button]:!w-full [&>button]:!h-full [&>button]:!min-w-0 [&>button]:!min-h-0 [&>button]:!p-0 [&>button]:!border-0 [&>button]:!bg-transparent [&>button]:!shadow-none [&>button]:!rounded-none [&>button]:!text-slate-700 dark:[&>button]:!text-slate-200 [&>button]:hover:!bg-slate-200/60 dark:[&>button]:hover:!bg-slate-700/50 [&_.cms-language-badge]:!hidden">
                  <TopBarLanguageSwitcher isMobile={true} />
                </div>
                {isDeveloperAdmin && (
                <div className="flex items-center justify-center h-9">
                  <button
                    type="button"
                    onClick={onToggleMobileParth}
                    aria-label={t("Floating PARTH button")}
                    aria-pressed={!mobileParthHidden}
                    title={mobileParthHidden ? t("Show PARTH") : t("Hide PARTH")}
                    className={cn(
                      "flex w-full h-full items-center justify-center transition-colors hover:bg-slate-200/60 dark:hover:bg-slate-700/50 cursor-pointer",
                      mobileParthHidden ? "text-slate-400 dark:text-slate-500" : "text-[#1e3a8a] dark:text-blue-300"
                    )}
                  >
                    <Bot className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                )}
                <div className="flex items-center justify-center h-9 [&>button]:!w-full [&>button]:!h-full [&>button]:!min-w-0 [&>button]:!min-h-0 [&>button]:!border-0 [&>button]:!bg-transparent [&>button]:!shadow-none [&>button]:!rounded-none [&>button]:hover:!bg-slate-200/60 dark:[&>button]:hover:!bg-slate-700/50 [&_span]:!text-[16px]">
                  <TopBarHindiAutocorrect />
                </div>
              </div>
            </div>

            {/* Clean Monochrome Navigation List */}
            <nav className="flex-1 overflow-y-auto px-3 py-2.5 space-y-0.5">
              {isRoznamcha ? (
                <>
                  <Link href="/general-diary" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/general-diary")}>
                    <BookOpen className={drawerIconClass(pathname === "/general-diary")} />
                    <span className="truncate">{t("Roznamcha GD")}</span>
                  </Link>
                  {isSho && (
                    <Link href="/general-diary/new" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/general-diary/new")}>
                      <PlusCircle className={drawerIconClass(pathname === "/general-diary/new")} />
                      <span className="truncate">{t("New GD Entry")}</span>
                    </Link>
                  )}
                  <Link href="/general-diary?tab=SUGGESTIONS_DRAFTS" onClick={() => setDrawerOpen(false)} className={drawerItemClass(false)}>
                    <FileText className={drawerIconClass(false)} />
                    <span className="truncate">{t("Auto-Suggestions & Drafts")}</span>
                  </Link>
                  <Link href="/tada" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/tada")}>
                    <ReceiptText className={drawerIconClass(pathname === "/tada")} />
                    <span className="truncate">{t("TA DA Form")}</span>
                  </Link>
                </>
              ) : isComplaints ? (
                <>
                  <Link href="/complaints" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/complaints")}>
                    <Inbox className={drawerIconClass(pathname === "/complaints")} />
                    <span className="truncate">{t("Complaints Register")}</span>
                  </Link>
                  {canRegisterComplaint && (
                    <Link href="/complaints/register" onClick={() => setDrawerOpen(false)} className={cn(drawerItemClass(pathname === "/complaints/register"), "text-rose-600 dark:text-rose-400")}>
                      <PlusCircle className="w-[16px] h-[16px] shrink-0 text-rose-600 dark:text-rose-400" />
                      <span className="truncate">{t("Register Complaint")}</span>
                    </Link>
                  )}
                  <Link href="/enquiry-workspace" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/enquiry-workspace"))}>
                    <ClipboardList className={drawerIconClass(pathname.startsWith("/enquiry-workspace"))} />
                    <span className="truncate">{t("Enquiry Workspace")}</span>
                  </Link>
                </>
              ) : isFir ? (
                <>
                  <Link href="/fir" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/fir")}>
                    <FileText className={drawerIconClass(pathname === "/fir")} />
                    <span className="truncate">{t("FIR Register")}</span>
                  </Link>
                  <Link href="/fir/ui" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/fir/ui")}>
                    <FileCheck2 className={drawerIconClass(pathname === "/fir/ui")} />
                    <span className="truncate">{t("पार्ट A / पार्ट B", "Part A / Part B")}</span>
                  </Link>
                  {canRegisterFir(currentUser?.role) && (
                    <Link href="/fir/register" onClick={() => setDrawerOpen(false)} className={cn(drawerItemClass(pathname === "/fir/register"), "text-rose-600 dark:text-rose-400")}>
                      <PlusCircle className="w-[16px] h-[16px] shrink-0 text-rose-600 dark:text-rose-400" />
                      <span className="truncate">{t("Register FIR")}</span>
                    </Link>
                  )}
                  <Link href="/fir-workspace" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/fir-workspace"))}>
                    <ClipboardList className={drawerIconClass(pathname.startsWith("/fir-workspace"))} />
                    <span className="truncate">{t("Investigation Workspace")}</span>
                  </Link>
                </>
              ) : isRegistrations ? (
                <>
                  {[
                    { label: "UIDB / UD Report", href: "/registrations?tab=UIDB" },
                    { label: "Missing Person Report", href: "/registrations?tab=MISSING_PERSON" },
                    { label: "Missing Cattle Report", href: "/registrations?tab=MISSING_CATTLE" },
                    { label: "Lost Property Report", href: "/registrations?tab=LOST_PROPERTY" },
                    { label: "NCR", href: "/registrations?tab=NCR" },
                  ].map((item) => (
                    <Link key={item.href} href={item.href} onClick={() => setDrawerOpen(false)} className={drawerItemClass(false)}>
                      <BookmarkCheck className={drawerIconClass(false)} />
                      <span className="truncate">{t(item.label)}</span>
                    </Link>
                  ))}
                </>
              ) : isReports ? (
                <>
                  {[
                    { label: "Crime SITREP", href: "/reports" },
                    { label: "Weekly Crime Diary", href: "/reports?tab=weekly_crime_diary" },
                    { label: "IGP Meeting Presentation", href: "/reports?tab=igp_presentation" },
                    { label: "Saved Reports", href: "/reports?tab=saved_reports" },
                    { label: "A4 Document Canvas", href: "/reports?tab=wysiwyg_a4_canvas" },
                  ].map((item) => (
                    <Link key={item.href} href={item.href} onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === item.href)}>
                      <FileBarChart className={drawerIconClass(pathname === item.href)} />
                      <span className="truncate">{t(item.label)}</span>
                    </Link>
                  ))}
                </>
              ) : isProsecution ? (
                <>
                  <Link href="/prosecution?tab=challan_scrutiny&subtab=scrutiny_perform" onClick={() => setDrawerOpen(false)} className={drawerItemClass(false)}>
                    <ClipboardList className={drawerIconClass(false)} />
                    <span className="truncate">{t("Challan Scrutiny")}</span>
                  </Link>
                  <Link href="/prosecution?tab=courts&subtab=bail_reply" onClick={() => setDrawerOpen(false)} className={drawerItemClass(false)}>
                    <Landmark className={drawerIconClass(false)} />
                    <span className="truncate">{t("Courts")}</span>
                  </Link>
                  <Link href="/prosecution/iif-vi" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/prosecution/iif-vi")}>
                    <FileCheck2 className={drawerIconClass(pathname === "/prosecution/iif-vi")} />
                    <span className="truncate">IIF-VI</span>
                  </Link>
                  <Link href="/prosecution/iif-vii" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/prosecution/iif-vii")}>
                    <FileCheck2 className={drawerIconClass(pathname === "/prosecution/iif-vii")} />
                    <span className="truncate">IIF-VII</span>
                  </Link>
                  <Link href="/acts-sections" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/acts-sections"))}>
                    <Scale className={drawerIconClass(pathname.startsWith("/acts-sections"))} />
                    <span className="truncate">{t("Acts & Sections")}</span>
                  </Link>
                </>
              ) : (
                <>
                  <Link href="/general-diary" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/general-diary"))}>
                    <BookOpen className={drawerIconClass(pathname.startsWith("/general-diary"))} />
                    <span className="truncate">{t("Roznamcha GD")}</span>
                  </Link>
                  <Link href="/complaints" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/complaints"))}>
                    <Inbox className={drawerIconClass(pathname.startsWith("/complaints"))} />
                    <span className="truncate">{t("Complaint Management")}</span>
                  </Link>
                  <Link href="/fir" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/fir"))}>
                    <FileText className={drawerIconClass(pathname.startsWith("/fir"))} />
                    <span className="truncate">{t("FIR Register")}</span>
                  </Link>
                  <Link href="/registrations" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/registrations"))}>
                    <BookmarkCheck className={drawerIconClass(pathname.startsWith("/registrations"))} />
                    <span className="truncate">{t("Registrations")}</span>
                  </Link>
                  <Link href="/acts-sections" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/acts-sections"))}>
                    <Scale className={drawerIconClass(pathname.startsWith("/acts-sections"))} />
                    <span className="truncate">{t("Acts & Sections")}</span>
                  </Link>
                  <Link href="/reports" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/reports"))}>
                    <FileBarChart className={drawerIconClass(pathname.startsWith("/reports"))} />
                    <span className="truncate">{t("Reports")}</span>
                  </Link>
                  <Link href="/cyber-requests" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/cyber-requests"))}>
                    <Network className={drawerIconClass(pathname.startsWith("/cyber-requests"))} />
                    <span className="truncate">{t("IT/Cyber Cell Requests")}</span>
                  </Link>
                  <Link href="/prosecution" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/prosecution"))}>
                    <Landmark className={drawerIconClass(pathname.startsWith("/prosecution"))} />
                    <span className="truncate">{t("Prosecution & Courts")}</span>
                  </Link>
                  <Link href="/audits" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/audits"))}>
                    <FileCheck2 className={drawerIconClass(pathname.startsWith("/audits"))} />
                    <span className="truncate">{t("Audits & Inspection")}</span>
                  </Link>
                  <Link href="/grievances" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname.startsWith("/grievances"))}>
                    <LifeBuoy className={drawerIconClass(pathname.startsWith("/grievances"))} />
                    <span className="truncate">{t("Helpdesk")}</span>
                  </Link>
                </>
              )}

              {/* Compact Secondary Tools */}
              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-[#1e2c48] space-y-0.5">
                {!isRoznamcha && (
                  <Link
                    href="/tada"
                    onClick={() => setDrawerOpen(false)}
                    className="flex items-center gap-3 px-3 min-h-[36px] py-1.5 rounded-lg text-[12.5px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                  >
                    <ReceiptText className="w-[15px] h-[15px] text-amber-700/80 dark:text-amber-400 shrink-0" />
                    <span className="truncate">{t("TA / DA Form")}</span>
                  </Link>
                )}
                {canOpenCrimeGpt && (
                  <Link
                    href="/admin/crimegpt"
                    onClick={() => setDrawerOpen(false)}
                    className="flex items-center gap-3 px-3 min-h-[36px] py-1.5 rounded-lg text-[12.5px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 transition-colors"
                  >
                    <Bot className="w-[15px] h-[15px] text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span className="truncate">CrimeGPT</span>
                  </Link>
                )}
                {isDeveloperAdmin && (
                <a
                  href="/ai-investigation"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3 px-3 min-h-[36px] py-1.5 rounded-lg text-[12.5px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 transition-colors"
                >
                  <Sparkles className="w-[15px] h-[15px] text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="truncate">{t("AI Investigation")} · InvestiQ</span>
                  <ExternalLink className="w-3 h-3 text-indigo-500 shrink-0 -ml-1.5" />
                </a>
                )}
              </div>

              {isDeveloperAdmin && (
                <div className="mt-2 pt-2 border-t border-slate-100 dark:border-[#1e2c48] space-y-0.5 pb-1">
                  <div className="px-3 pb-0.5 text-[10px] uppercase font-semibold tracking-wider text-slate-400">
                    {t("Administration")}
                  </div>
                  <Link href="/admin/locations" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/admin/locations")}>
                    <MapPin className={drawerIconClass(pathname === "/admin/locations")} />
                    <span className="truncate">{t("Location Management")}</span>
                  </Link>
                  <Link href="/admin/accounts" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/admin/accounts")}>
                    <Users className={drawerIconClass(pathname === "/admin/accounts")} />
                    <span className="truncate">{t("Account Management")}</span>
                  </Link>
                  <Link href="/admin/backups" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/admin/backups")}>
                    <HardDrive className={drawerIconClass(pathname === "/admin/backups")} />
                    <span className="truncate">{t("DB Backups")}</span>
                  </Link>
                  <Link href="/settings" onClick={() => setDrawerOpen(false)} className={drawerItemClass(pathname === "/settings")}>
                    <Settings className={drawerIconClass(pathname === "/settings")} />
                    <span className="truncate">{t("Settings")}</span>
                  </Link>
                </div>
              )}
            </nav>

            {/* Clean 2-Column Footer (Logout lives in top-right User Popover) */}
            <div className="border-t border-slate-100 dark:border-[#1e2c48] grid grid-cols-2 divide-x divide-slate-100 dark:divide-[#1e2c48] bg-slate-50/50 dark:bg-[#091326]/60 shrink-0">
              <Link
                href="/station-profile"
                onClick={() => setDrawerOpen(false)}
                className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
              >
                <Building2 className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span className="truncate max-w-full px-1">{t("Station Profile")}</span>
              </Link>
              <Link
                href="/users"
                onClick={() => setDrawerOpen(false)}
                className="flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
              >
                <Users className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                <span className="truncate max-w-full px-1">{t("Directory")}</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sign Out Confirmation Modal */}
      {showSignOutModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in-0 duration-150">
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200/80 max-w-sm w-full p-6 text-slate-800 animate-in zoom-in-95 duration-150"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="mobile-signout-modal-title"
          >
            <div className="flex items-center gap-3.5 mb-3.5">
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200/60 shadow-2xs">
                <Shield className="w-5 h-5 text-rose-600" />
              </div>
              <div className="min-w-0">
                <h3 id="mobile-signout-modal-title" className="text-sm font-bold text-slate-900 leading-tight">
                  {t("Sign Out Confirmation")}
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {sessionUser.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 mb-6 leading-relaxed">
              {t("Are you sure you want to sign out of Haryana Police CMS?")}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowSignOutModal(false)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 active:scale-98 transition-all cursor-pointer border border-slate-300 text-center shadow-2xs"
              >
                {t("Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSignOutModal(false);
                  logout();
                }}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:scale-98 transition-all cursor-pointer border border-rose-700 text-center shadow-xs"
              >
                {t("Confirm")}
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
}
