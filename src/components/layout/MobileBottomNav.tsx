"use client";

import { isMhcOrMmRole } from "@/lib/officerRoles";
import React from "react";
import Link from "next/link";
import { canRegisterFir } from "@/lib/firIntegrity";
import { usePathname, useRouter } from "next/navigation";
import {
  FileText,
  PlusCircle,
  BookOpen,
  UserCheck,
  Clock,
  LayoutGrid,
  Building,
  Flame,
  Scale,
  ClipboardList,
  FileBarChart,
  BookmarkCheck,
  FileCheck2,
  ReceiptText,
  Sparkles,
  CheckCircle2,
  ArrowRightLeft,
  Link2,
  X,
} from "lucide-react";
import { cn, getTodayIsoIST } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { GeneralDiaryService } from "@/services/generalDiaryService";

interface MobileNavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  isPrimaryAction?: boolean;
  opensRegisterPrint?: boolean;
  opensActionSheet?: boolean;
  badgeCount?: number;
  badgeTone?: "blue" | "purple";
}

function StackedRegisterIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Top book */}
      <path d="M4 6.5L13.5 3.5L20 6L10.5 9L4 6.5Z" />
      <path d="M4 6.5V9.5C4 10 4.3 10.3 4.8 10.5L10.5 12.2L20 9.5V6" />
      <path d="M6.5 7.3V10.8" />
      {/* Middle book */}
      <path d="M4 10.2V13.3C4 13.8 4.3 14.1 4.8 14.3L10.5 16L20 13.3V10" />
      <path d="M9.5 12.1V15.6" />
      {/* Bottom book */}
      <path d="M4 14V17.8C4 18.3 4.3 18.6 4.8 18.8L10.5 20.5L15 19.2" />
      <path d="M18.2 18.2L20 17.7V13.8" />
      <path d="M6.5 14.8V19.1" />
      {/* Bookmark ribbon */}
      <path d="M15 17.4V22L16.6 20.7L18.2 22V16.6" />
    </svg>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const [actionSheetOpen, setActionSheetOpen] = React.useState(false);

  const triggerComplaintAction = (action: "transfer" | "link") => {
    setActionSheetOpen(false);
    if (pathname === "/complaints") {
      window.dispatchEvent(new CustomEvent("cms:complaint-action", { detail: { action } }));
    } else {
      router.push(`/complaints?action=${action}`);
    }
  };

  const isFir = pathname.startsWith("/fir") || pathname.startsWith("/fir-workspace");
  const isComplaints = !isFir && (pathname.startsWith("/complaints") || pathname.startsWith("/enquiry-workspace"));
  const isRoznamcha = pathname.startsWith("/general-diary");
  const isRegistrations = pathname.startsWith("/registrations");
  const isReports = pathname.startsWith("/reports");
  const isProsecution = pathname.startsWith("/prosecution");
  const isActs = pathname.startsWith("/acts-sections");

  const [gdCounts, setGdCounts] = React.useState<{ register: number | null; drafts: number | null }>({
    register: null,
    drafts: null,
  });

  React.useEffect(() => {
    if (!isRoznamcha) return;
    let cancelled = false;

    const loadGdCounts = async () => {
      try {
        const today = getTodayIsoIST();
        const res = await GeneralDiaryService.getPaginatedEntries(
          {
            isLocked: true,
            startDate: today,
            endDate: today,
            policeStation:
              currentUser?.role === "SUPER_ADMIN" ||
              currentUser?.role === "SP_DISTRICT" ||
              currentUser?.role === "DSP_SUBDIV"
                ? undefined
                : currentUser?.stationName || undefined,
          },
          1,
          1
        );
        if (cancelled) return;
        const reg = res.registerCount ?? res.todayCount ?? res.lockedCount ?? res.total ?? 0;
        const drf = res.suggestionsCount ?? ((res.suggestedCount || 0) + (res.draftCount || 0));
        setGdCounts({ register: reg, drafts: drf });
      } catch {
        // Keep last known counts if offline/transient error
      }
    };

    loadGdCounts();

    const handleCountsEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ registerCount?: number; suggestionsCount?: number }>).detail;
      if (detail && (detail.registerCount !== undefined || detail.suggestionsCount !== undefined)) {
        setGdCounts((prev) => ({
          register: detail.registerCount !== undefined ? detail.registerCount : prev.register,
          drafts: detail.suggestionsCount !== undefined ? detail.suggestionsCount : prev.drafts,
        }));
      } else {
        loadGdCounts();
      }
    };

    window.addEventListener("cms-gd-counts-updated", handleCountsEvent);
    return () => {
      cancelled = true;
      window.removeEventListener("cms-gd-counts-updated", handleCountsEvent);
    };
  }, [isRoznamcha, pathname, currentUser?.stationName, currentUser?.district]);

  // Only MHC, SHO, and Superior officers can register complaints / FIR
  const isMhc = isMhcOrMmRole(currentUser?.role);
  const isSho = currentUser?.role === "SHO" || currentUser?.id === "usr_sho_1";
  const isSuperior = currentUser?.role === "DSP_SUBDIV" || currentUser?.role === "SP_DISTRICT" || currentUser?.role === "SUPER_ADMIN";
  const canRegisterComplaint = isMhc || isSho || isSuperior;

  // 1. Navigation items strictly for FIR Module
  const firItems: MobileNavItem[] = [
    { name: "FIR Register", href: "/fir", icon: Scale },
    { name: "Part B", href: "/fir/part-b", icon: FileCheck2 },
    ...(canRegisterFir(currentUser?.role)
      ? [{ name: "Register FIR", href: "/fir/register", icon: PlusCircle, isPrimaryAction: true }]
      : []),
    { name: "Complete", href: "/fir/complete-cases", icon: CheckCircle2 },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 2. Navigation items strictly for Complaint Module
  const complaintItems: MobileNavItem[] = [
    { name: "Complaints", href: "/complaints", icon: FileText },
    { name: "Enquiry", href: "/enquiry-workspace", icon: UserCheck },
    ...(canRegisterComplaint
      ? [{ name: "Register Complaint", href: "/complaints/register", icon: PlusCircle, isPrimaryAction: true }]
      : []),
    { name: "Transfer", href: "/complaints", icon: ArrowRightLeft, opensActionSheet: true },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 3. Navigation items strictly for Roznamcha GD Module
  const roznamchaItems: MobileNavItem[] = [
    { name: "GD Diary", href: "/general-diary", icon: BookOpen, badgeCount: gdCounts.register ?? undefined, badgeTone: "blue" },
    { name: "Drafts", href: "/general-diary?tab=SUGGESTIONS_DRAFTS", icon: Sparkles, badgeCount: gdCounts.drafts ?? undefined, badgeTone: "purple" },
    { name: "New GD", href: "/general-diary/new", icon: PlusCircle, isPrimaryAction: true },
    { name: "Register", href: "/general-diary?printRegister=1", icon: StackedRegisterIcon, opensRegisterPrint: true },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 4. Navigation items strictly for Registrations Module
  const registrationsItems: MobileNavItem[] = [
    { name: "Registers", href: "/registrations", icon: ClipboardList },
    { name: "Missing", href: "/registrations?tab=MISSING_PERSON", icon: UserCheck },
    { name: "New Entry", href: "/registrations", icon: PlusCircle, isPrimaryAction: true },
    { name: "Bare Acts", href: "/acts-sections", icon: Scale },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 5. Navigation items strictly for Reports Module
  const reportsItems: MobileNavItem[] = [
    { name: "SITREP", href: "/reports?tab=crime_sitrep", icon: FileBarChart },
    { name: "Diary", href: "/reports?tab=weekly_crime_diary", icon: BookOpen },
    { name: "IGP Review", href: "/reports?tab=igp_presentation", icon: FileText },
    { name: "Saved", href: "/reports?tab=saved_reports", icon: BookmarkCheck },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 6. Navigation items strictly for Prosecution Module
  const prosecutionItems: MobileNavItem[] = [
    { name: "Scrutiny", href: "/prosecution?tab=challan_scrutiny&subtab=scrutiny_perform", icon: FileCheck2 },
    { name: "Rules", href: "/prosecution?tab=challan_scrutiny&subtab=common_malpractices", icon: Scale },
    { name: "Bail Reply", href: "/prosecution?tab=courts&subtab=bail_reply", icon: ReceiptText },
    { name: "Status", href: "/prosecution?tab=courts&subtab=status_report", icon: FileText },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 7. Navigation items strictly for Acts & Sections Module
  const actsItems: MobileNavItem[] = [
    { name: "Bare Acts", href: "/acts-sections", icon: Scale },
    { name: "FIR", href: "/fir", icon: Scale },
    { name: "Complaints", href: "/complaints", icon: FileText },
    { name: "Roznamcha", href: "/general-diary", icon: BookOpen },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  // 8. Navigation items for Portal Home / Station / Settings
  const portalItems: MobileNavItem[] = [
    { name: "Roznamcha", href: "/general-diary", icon: BookOpen },
    { name: "Complaints", href: "/complaints", icon: FileText },
    { name: "FIR", href: "/fir", icon: Scale },
    { name: "Station", href: "/station-profile", icon: Building },
    { name: "Modules", href: "/", icon: LayoutGrid },
  ];

  const currentNav = isFir
    ? firItems
    : isComplaints
    ? complaintItems
    : isRoznamcha
    ? roznamchaItems
    : isRegistrations
    ? registrationsItems
    : isReports
    ? reportsItems
    : isProsecution
    ? prosecutionItems
    : isActs
    ? actsItems
    : portalItems;

  const gridColsClass =
    currentNav.length === 5
      ? "grid-cols-5"
      : currentNav.length === 4
      ? "grid-cols-4"
      : currentNav.length === 3
      ? "grid-cols-3"
      : "grid-cols-5";

  return (
    <>
      {actionSheetOpen && (
        <>
          <div
            className="print:hidden lg:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setActionSheetOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t("शिकायत कार्रवाई", "Complaint Actions")}
            className="print:hidden lg:hidden fixed bottom-[calc(var(--cms-mobile-nav-height)+8px)] left-3 right-3 z-50 max-w-md mx-auto bg-white dark:bg-[#0d1930] rounded-2xl shadow-2xl border border-slate-200 dark:border-[#1e2c48] p-3 space-y-2 animate-in fade-in-50 slide-in-from-bottom-4"
          >
            <div className="w-8 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-1" />
            <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                {t("शिकायत कार्रवाई", "Complaint Actions")}
              </span>
              <button
                type="button"
                onClick={() => setActionSheetOpen(false)}
                aria-label="Close"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => triggerComplaintAction("transfer")}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 hover:bg-blue-50/70 hover:border-blue-200 text-left transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
                <ArrowRightLeft className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {t("शिकायत स्थानांतरण", "Transfer Complaint")}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {t("दूसरे थाने या अधिकारी को भेजें", "Move complaint to another station or officer")}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => triggerComplaintAction("link")}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 hover:bg-indigo-50/70 hover:border-indigo-200 text-left transition-colors cursor-pointer"
            >
              <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
                <Link2 className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {t("लिंक / डिलिंक", "Link / Delink")}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {t("संबंधित शिकायतों को जोड़ें या अलग करें", "Connect or separate related complaints")}
                </div>
              </div>
            </button>
          </div>
        </>
      )}

      <nav className="print:hidden lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0d1930]/95 backdrop-blur-sm border-t border-slate-200/80 dark:border-[#1e2c48] shadow-lg pb-safe">
        <div className={cn("grid h-[var(--cms-mobile-nav-height)] max-w-lg mx-auto items-center px-1", gridColsClass)}>
          {currentNav.map((item) => {
            const Icon = item.icon;
            const isActive = !item.opensRegisterPrint && !item.opensActionSheet && (
              item.href === "/"
                ? pathname === "/"
                : item.href.includes("?")
                ? pathname === item.href.split("?")[0]
                : pathname === item.href);

            if (item.opensActionSheet) {
              return (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => setActionSheetOpen((prev) => !prev)}
                  aria-expanded={actionSheetOpen}
                  className={cn(
                    "flex flex-col items-center justify-center h-full min-h-[44px] py-1 text-center transition-colors active:scale-95 cursor-pointer",
                    actionSheetOpen ? "text-blue-700 font-semibold" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  <span className="relative inline-flex items-center justify-center">
                    <Icon className={cn("w-4.5 h-4.5", actionSheetOpen ? "text-blue-600" : "text-slate-500")} />
                  </span>
                  <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">{t(item.name)}</span>
                </button>
              );
            }

          if (item.isPrimaryAction) {
            return (
              <div key={item.name} className="flex flex-col items-center justify-center h-full">
                <Link
                  href={item.href}
                  className="flex flex-col items-center justify-center min-w-[44px] min-h-[44px] px-1 pb-1 rounded-xl text-red-600 active:scale-95 transition-all"
                  aria-label={t(item.name)}
                  title={t(item.name)}
                >
                  <span className="flex items-center justify-center w-7 h-7 rounded-full bg-red-600 hover:bg-red-700 text-white shadow-xs">
                    <PlusCircle className="w-4 h-4" />
                  </span>
                  <span className="text-[8.5px] font-bold text-red-600 mt-0.5 text-center leading-none tracking-tight uppercase whitespace-nowrap">
                    {t(item.name)}
                  </span>
                </Link>
              </div>
            );
          }

          return (
            <Link
              key={item.name}
              href={item.href}
              onNavigate={(event) => {
                if (!item.opensRegisterPrint || pathname !== "/general-diary") return;
                event.preventDefault();
                const url = new URL(window.location.href);
                url.searchParams.set("printRegister", "1");
                window.history.replaceState(null, "", url);
              }}
              className={cn(
                "flex flex-col items-center justify-center h-full min-h-[44px] py-1 text-center transition-colors active:scale-95",
                isActive ? "text-red-700 font-semibold" : "text-slate-500 hover:text-slate-800"
              )}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className={cn("w-4.5 h-4.5", isActive ? "text-red-600" : "text-slate-500")} />
                {item.badgeCount !== undefined && (
                  <span
                    className={cn(
                      "absolute -top-1.5 -right-2.5 min-w-[14px] h-[14px] px-1 rounded-full text-[8.5px] font-mono font-bold leading-[14px] text-center shadow-2xs",
                      item.badgeTone === "purple"
                        ? "bg-purple-200 text-purple-900"
                        : "bg-blue-100 text-blue-900"
                    )}
                  >
                    {item.badgeCount}
                  </span>
                )}
              </span>
              <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">{t(item.name)}</span>
            </Link>
          );
        })}
        </div>
      </nav>
    </>
  );
}
