"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Shield,
  FileText,
  BookOpen,
  UserCheck,
  Building2,
  Users,
  LogOut,
  ChevronRight,
  ChevronDown,
  Pin,
  PinOff,
  FileCheck2,
  Sparkles,
  Settings,
  ListFilter,
  SlidersHorizontal,
  Scale,
  AlertCircle,
  HardDrive,
  ReceiptText,
  ClipboardList,
  FileBarChart,
  BookmarkCheck,
  FileEdit,
  Radio,
  Pencil,
  UserPlus,
  FolderTree,
  BadgeCheck,
  Clock,
  Layers,
  Landmark,
  Bot,
  BrainCircuit,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { cn } from "@/lib/utils";
import { canUseCrimeGpt } from "@/lib/crimeGptAccess";

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
  badgeColor?: string;
  /** Optional third level (e.g. FIR Register → UI → Part A / Part B). */
  children?: NavItem[];
}

const prosecutionNavItems: NavItem[] = [
  { name: "Challan Scrutiny", href: "/prosecution?tab=challan_scrutiny&subtab=scrutiny_perform", icon: FileCheck2 },
  { name: "Courts & Bail", href: "/prosecution?tab=courts&subtab=bail_reply", icon: Landmark },
  { name: "IIF-VI", href: "/prosecution/iif-vi", icon: ClipboardList },
  { name: "IIF-VII", href: "/prosecution/iif-vii", icon: ClipboardList },
  { name: "ACT and SECTIONs", href: "/acts-sections", icon: Scale },
];

const auditsNavItems: NavItem[] = [
  { name: "Audits Overview", href: "/audits", icon: Pencil },
  { name: "Complaint Audit", href: "/audits?tab=Complaint%20Audit", icon: FileText },
  { name: "FIR Audit", href: "/audits?tab=FIR%20Audit", icon: Scale },
  { name: "Court Audit", href: "/audits?tab=Court%20Audit", icon: Landmark },
  { name: "Pendency Analysis", href: "/audits?tab=Pendency%20Analysis", icon: Clock },
];

export function Sidebar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { currentUser, sessionUser, logout, isViewAs } = useAuth();
  const { t } = useLanguage();

  const isDeveloperAdmin =
    (sessionUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN") && !isViewAs;
  const canOpenCrimeGpt =
    (canUseCrimeGpt(sessionUser) || canUseCrimeGpt(currentUser)) && !isViewAs;

  // State for hover-to-expand and optional lock pin
  const [isHovered, setIsHovered] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const isExpanded = isHovered || isPinned;
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const hoverTimeoutRef = useRef<number | null>(null);

  const handleMouseEnter = () => {
    if (hoverTimeoutRef.current !== null) {
      window.clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setIsHovered(true);
  };

  const handleMouseLeave = () => {
    if (hoverTimeoutRef.current !== null) {
      window.clearTimeout(hoverTimeoutRef.current);
    }
    hoverTimeoutRef.current = window.setTimeout(() => {
      setIsHovered(false);
      hoverTimeoutRef.current = null;
    }, 80);
  };

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current !== null) {
        window.clearTimeout(hoverTimeoutRef.current);
      }
    };
  }, []);

  // Publish the live rail width so full-screen forms can sit beside the sidebar
  // and follow it when it expands on hover instead of sliding underneath it.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.style.setProperty(
      "--cms-sidebar-width",
      isExpanded ? "256px" : "71px",
    );
    document.documentElement.dataset.cmsSidebarExpanded = isExpanded ? "true" : "false";
    return () => {
      delete document.documentElement.dataset.cmsSidebarExpanded;
    };
  }, [isExpanded]);

  // Detect active module
  const isRoznamchaPath = pathname.startsWith("/general-diary");
  const isFirPath = pathname.startsWith("/fir") || pathname.startsWith("/fir-workspace");
  const isComplaintsPath = !isFirPath && (pathname.startsWith("/complaints") || pathname.startsWith("/enquiry-workspace"));
  const isRegistrationsPath = pathname.startsWith("/registrations");
  const isReportsPath = pathname.startsWith("/reports");
  const isGrievancesPath = pathname.startsWith("/grievances");
  const isProsecutionPath = pathname.startsWith("/prosecution") || pathname.startsWith("/acts-sections");
  const isTelecomPath = pathname.startsWith("/telecom");
  const isCyberPath = pathname.startsWith("/cyber-requests");
  const isAuditsPath = pathname.startsWith("/audits");
  const isManagementPath = pathname.startsWith("/settings");
  const isLocationsPath = pathname.startsWith("/admin/locations");
  const isAccountsPath = pathname.startsWith("/admin/accounts");
  const isCrimeGptPath = pathname.startsWith("/admin/crimegpt");

  // User manual toggle overrides for module accordions
  const [toggledModules, setToggledModules] = useState<Record<string, boolean>>({});

  const isModuleOpen = (id: string, isPathActive: boolean) => {
    if (toggledModules[id] !== undefined) {
      return toggledModules[id];
    }
    return isPathActive;
  };

  const toggleModule = (id: string, isPathActive: boolean) => {
    setToggledModules((prev) => ({
      ...prev,
      [id]: !(prev[id] !== undefined ? prev[id] : isPathActive),
    }));
  };

  const openModule = (id: string) => {
    setToggledModules((prev) => ({
      ...prev,
      [id]: true,
    }));
  };

  // Third-level groups (e.g. UI → Part A / Part B) stay collapsed until the
  // parent tab is clicked; a group auto-opens when one of its children is active.
  const [openSubGroups, setOpenSubGroups] = useState<Record<string, boolean>>({});
  const [managementOpen, setManagementOpen] = useState(isManagementPath);
  const [stationInfoOpen, setStationInfoOpen] = useState(pathname === "/station-profile" || pathname === "/users");
  const [locationsOpen, setLocationsOpen] = useState(isLocationsPath);
  const [accountsOpen, setAccountsOpen] = useState(isAccountsPath);

  const MODULE_HOVER_STYLES: Record<string, { item: string; icon: string }> = {
    ROZNAMCHA: { item: "hover:bg-sky-50 hover:text-sky-900", icon: "group-hover:text-sky-600" },
    COMPLAINTS: { item: "hover:bg-amber-50 hover:text-amber-900", icon: "group-hover:text-amber-600" },
    FIR: { item: "hover:bg-red-50 hover:text-red-900", icon: "group-hover:text-red-600" },
    REGISTRATIONS: { item: "hover:bg-teal-50 hover:text-teal-900", icon: "group-hover:text-teal-600" },
    REPORTS: { item: "hover:bg-purple-50 hover:text-purple-900", icon: "group-hover:text-purple-600" },
    TELECOM: { item: "hover:bg-indigo-50 hover:text-indigo-900", icon: "group-hover:text-indigo-600" },
    PROSECUTION: { item: "hover:bg-emerald-50 hover:text-emerald-900", icon: "group-hover:text-emerald-600" },
    AUDITS: { item: "hover:bg-slate-100 hover:text-slate-900", icon: "group-hover:text-slate-700" },
  };

  // Query-aware active check shared by every sub-item (supports tab, subtab and
  // the UI page's section=part-a|part-b parameter).
  const isHrefActive = (href: string): boolean => {
    if (href.includes("?")) {
      const [itemPath, itemQuery] = href.split("?");
      if (pathname !== itemPath) return false;
      const params = new URLSearchParams(itemQuery);
      for (const key of ["tab", "subtab", "section"] as const) {
        const wanted = params.get(key);
        if (wanted && searchParams.get(key) !== wanted) return false;
      }
      // Cyber Cell has two views on one route: Requests is the default when
      // `view` is absent, Forms only when `?view=forms`. Without this both
      // sub-items matched the path and lit up together.
      if (itemPath === "/cyber-requests") {
        const wantedView = params.get("view");
        if (wantedView) {
          const activeView = searchParams.get("view") || "requests";
          if (activeView !== wantedView) return false;
        }
      }
      return true;
    }
    if (pathname !== href) return false;
    if (href === "/reports") {
      // The console's default section (and the legacy explicit param) is Crime SITREP.
      const tab = searchParams.get("tab");
      return !tab || tab === "crime_sitrep" || tab === "CrimeSITREP_District";
    }
    if (href === "/fir/ui") {
      const section = searchParams.get("section");
      return !section || section === "part-a";
    }
    if (
      href === "/prosecution" ||
      href === "/general-diary" ||
      href === "/audits" ||
      href === "/cyber-requests"
    ) {
      return !searchParams.get("tab");
    }
    return true;
  };

  // Helper to render nested sub-items (optionally with a third level).
  const renderSubItem = (item: NavItem, moduleId?: string) => {
    const Icon = item.icon;
    const hasChildren = Boolean(item.children?.length);
    const childActive = hasChildren ? item.children!.some((child) => isHrefActive(child.href)) : false;
    const isActive = hasChildren ? !childActive && isHrefActive(item.href) : isHrefActive(item.href);
    const groupKey = item.name + item.href;
    // Collapsed by default: the UI tab itself opens its Part A / Part B sub-tabs.
    const groupOpen = openSubGroups[groupKey] ?? false;

    const link = (
      <Link
        key={item.name + item.href}
        href={item.href}
        aria-expanded={hasChildren && isExpanded ? groupOpen : undefined}
        onClick={
          hasChildren
            ? () => {
                if (!isExpanded) setIsPinned(true);
                setOpenSubGroups((prev) => ({ ...prev, [groupKey]: !(prev[groupKey] ?? false) }));
              }
            : undefined
        }
        aria-current={isActive ? "page" : undefined}
        title={!isExpanded ? t(item.name) : undefined}
        className={cn(
          "flex items-center rounded-md text-sm font-medium transition-all group",
          isExpanded ? "justify-between px-2.5 py-1.5" : "justify-center p-2",
          isActive
            ? "bg-[var(--module-accent,#203c88)] text-white font-semibold shadow-[0_2px_0_0_rgba(15,23,42,0.18),0_2px_4px_-1px_rgba(15,23,42,0.1)]"
            : cn("text-slate-600", moduleId && MODULE_HOVER_STYLES[moduleId] ? MODULE_HOVER_STYLES[moduleId].item : "hover:bg-slate-100 hover:text-slate-900")
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Icon
            className={cn(
              "w-3.5 h-3.5 shrink-0 transition-colors",
              isActive ? "text-white" : cn("text-slate-400", moduleId && MODULE_HOVER_STYLES[moduleId] ? MODULE_HOVER_STYLES[moduleId].icon : "group-hover:text-slate-700")
            )}
          />
          {isExpanded && <span className="truncate">{t(item.name)}</span>}
        </div>
        {isExpanded && hasChildren && (
          groupOpen
            ? <ChevronDown className={cn("w-3.5 h-3.5 shrink-0 ml-1", isActive ? "text-white/80" : "text-slate-400")} />
            : <ChevronRight className={cn("w-3.5 h-3.5 shrink-0 ml-1", isActive ? "text-white/80" : "text-slate-400")} />
        )}
        {isExpanded && item.badge && (
          <span
            className={cn(
              "text-[9.5px] px-1.5 py-0.5 rounded font-mono shrink-0 border ml-1",
              isActive
                ? "bg-white/20 text-white border-white/30"
                : item.badgeColor || "bg-slate-100 text-slate-600 border-slate-200/60"
            )}
          >
            {t(item.badge)}
          </span>
        )}
      </Link>
    );

    if (!hasChildren) return link;
    return (
      <div key={item.name + item.href} className="space-y-0.5">
        {link}
        {isExpanded && groupOpen && (
          <div className="ml-2 space-y-0.5 border-l border-slate-200/90 pl-2.5 pt-0.5">
            {item.children!.map((child) => renderSubItem(child, moduleId))}
          </div>
        )}
      </div>
    );
  };

  // Helper to render module section accordion
  const renderModuleSection = ({
    id,
    name,
    href,
    icon: Icon,
    isPathActive,
    items,
  }: {
    id: string;
    name: string;
    href: string;
    icon: React.ElementType;
    isPathActive: boolean;
    items?: NavItem[];
  }) => {
    const hasItems = !!(items && items.length > 0);
    const isOpen = hasItems && isModuleOpen(id, isPathActive);
    const headerClassName = cn(
      "w-full flex items-center rounded-lg transition-colors text-left group",
      isExpanded ? "justify-between px-2 py-1.5" : "justify-center p-2",
      isPathActive
        ? "bg-[var(--module-tint,#f1f5f9)] font-semibold text-[var(--module-text,#0f172a)] border border-[var(--module-border,transparent)] shadow-2xs"
        : cn("text-slate-700 border border-transparent", MODULE_HOVER_STYLES[id]?.item || "hover:bg-slate-50 hover:text-slate-900")
    );
    const label = (
      <>
        <Icon
          className={cn(
            "w-4 h-4 shrink-0 transition-colors",
            isPathActive ? "text-[var(--module-accent,#203c88)]" : cn("text-slate-500", MODULE_HOVER_STYLES[id]?.icon || "group-hover:text-slate-800")
          )}
        />
        {isExpanded && (
          <span className="text-sm font-semibold truncate tracking-tight">
            {t(name)}
          </span>
        )}
      </>
    );
    const Chevron = isOpen ? ChevronDown : ChevronRight;

    return (
      <div key={id} className="space-y-0.5">
        {hasItems ? (
          <button
            type="button"
            onClick={() => {
              if (isExpanded) {
                toggleModule(id, isPathActive);
              } else {
                setIsPinned(true);
                openModule(id);
              }
            }}
            className={cn(headerClassName, "cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2")}
            aria-expanded={isExpanded && isOpen}
            aria-label={t(name)}
            title={!isExpanded ? t(name) : undefined}
          >
            <span className="flex min-w-0 items-center gap-2.5">{label}</span>
            {isExpanded && <Chevron className="m-1.5 h-3.5 w-3.5 shrink-0 text-slate-400" />}
          </button>
        ) : (
          <Link
            href={href}
            onClick={() => {
              if (!isExpanded) setIsPinned(true);
            }}
            title={!isExpanded ? t(name) : undefined}
            className={headerClassName}
          >
            <span className="flex min-w-0 items-center gap-2.5 py-0.5">{label}</span>
          </Link>
        )}

        {isOpen && isExpanded && hasItems && (
          <div className="ml-3 pl-2.5 border-l-2 border-slate-200/90 space-y-0.5 pt-0.5 animate-in fade-in-50 duration-150">
            {items.map((item) => renderSubItem(item, id))}
          </div>
        )}
      </div>
    );
  };

  // ROZNAMCHA GD NAVIGATION ITEMS (Smart General Diary - English Only)
  const roznamchaNavItems: NavItem[] = [
    { name: "Smart General Diary", href: "/general-diary", icon: BookOpen },
    { name: "Auto-Suggestions & Drafts", href: "/general-diary?tab=SUGGESTIONS_DRAFTS", icon: Sparkles },
  ];

  // COMPLAINTS NAVIGATION ITEMS
  const complaintNavItems: NavItem[] = [
    { name: "Complaints Register", href: "/complaints", icon: FileText },
    { name: "Field Enquiry Workspace", href: "/enquiry-workspace", icon: UserCheck },
  ];

  // FIR NAVIGATION ITEMS (Complete Parity with Complaints module)
  const firNavItems: NavItem[] = [
    { name: "FIR Register", href: "/fir", icon: Scale },
    {
      name: "UI",
      href: "/fir/ui",
      icon: FileCheck2,
      children: [
        { name: "Part A", href: "/fir/ui", icon: FileCheck2 },
        { name: "Part B", href: "/fir/ui?section=part-b", icon: FileCheck2 },
      ],
    },
    { name: "Investigation Workspace", href: "/fir-workspace", icon: UserCheck },
  ];

  // REPORTS NAVIGATION ITEMS (the report console's own sections)
  const reportsNavItems: NavItem[] = [
    { name: "Crime SITREP", href: "/reports", icon: FileBarChart },
    { name: "Weekly Crime Diary", href: "/reports?tab=weekly_crime_diary", icon: BookOpen },
    { name: "IGP Meeting Presentation", href: "/reports?tab=igp_presentation", icon: FileText },
    { name: "Saved Reports", href: "/reports?tab=saved_reports", icon: BookmarkCheck },
    { name: "A4 Document Canvas", href: "/reports?tab=wysiwyg_a4_canvas", icon: FileEdit },
  ];

  // REGISTRATIONS NAVIGATION ITEMS
  const registrationsNavItems: NavItem[] = [
    { name: "UIDB / UD Report", href: "/registrations?tab=UIDB", icon: ClipboardList },
    { name: "Missing Person Report", href: "/registrations?tab=MISSING_PERSON", icon: Users },
    { name: "Missing Cattle Report", href: "/registrations?tab=MISSING_CATTLE", icon: ClipboardList },
    { name: "Lost Property Report", href: "/registrations?tab=LOST_PROPERTY", icon: ClipboardList },
    { name: "NCR", href: "/registrations?tab=NCR", icon: FileText },
    { name: "Preventive Action", href: "/registrations/preventive-action", icon: Shield },
  ];

  // MANAGEMENT NAVIGATION ITEMS (Settings & Dropdown Manager in Slide Bar)
  const managementNavItems: NavItem[] = [
    { name: "Storage Optimization", href: "/settings?tab=storage-optimization", icon: HardDrive },
    { name: "Dropdown Manager", href: "/settings?tab=dropdowns", icon: ListFilter },
    { name: "Settings", href: "/settings", icon: Settings },
  ];

  // DEVELOPER ONLY: LOCATION & ORGANIZATION MANAGEMENT
  const locationNavItems: NavItem[] = [
    { name: "Locations", href: "/admin/locations", icon: Layers },
    { name: "View Hierarchy", href: "/admin/locations?tab=hierarchy", icon: FolderTree },
  ];

  // DEVELOPER ONLY: ACCOUNT MANAGEMENT & USER GENERATION
  const accountNavItems: NavItem[] = [
    { name: "Account Directory", href: "/admin/accounts", icon: Users },
    { name: "Create Account", href: "/admin/accounts?tab=new", icon: UserPlus },
    { name: "Extra Station Access", href: "/admin/accounts?tab=special-allocations", icon: BadgeCheck },
    { name: "Role Guide", href: "/admin/accounts?tab=policies", icon: Shield },
    { name: "Audit Logs", href: "/admin/accounts?tab=audits", icon: Clock },
  ];

  return (
    <aside
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={cn(
        "print:hidden hidden lg:flex lg:flex-col bg-white border-r border-slate-200/80 text-slate-700 select-none shrink-0 h-screen sticky top-0 overflow-x-hidden whitespace-nowrap transition-[width] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] z-40",
        isExpanded ? "w-64 shadow-lg" : "w-[71px]"
      )}
    >
      {/* Insignia / Brand Header - Clean Minimalist */}
      <div className={cn(
        "cms-sidebar-brand border-b border-slate-200/80 flex items-center overflow-hidden shrink-0",
        isExpanded ? "justify-between p-3" : "justify-center p-2"
      )}>
        <div className={cn("flex items-center min-w-0", isExpanded ? "gap-2.5" : "justify-center w-full")}>
          <div
            className="flex items-center justify-center w-8 h-9 shrink-0 overflow-hidden"
            title="Haryana Police CMS"
          >
            <img
              src="/haryana-police-emblem.png"
              alt="Haryana Police"
              className="w-full h-full object-contain"
            />
          </div>
          {isExpanded && (
            <div className="cms-sidebar-brand-text flex-1 min-w-0">
              <h1>CMS</h1>
              <p>Haryana Police</p>
            </div>
          )}
        </div>

        {/* Pin / Unpin button when expanded */}
        {isExpanded && (
          <button
            onClick={() => setIsPinned(!isPinned)}
            className="p-1 rounded text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors"
            title={isPinned ? "Unpin sidebar (auto-collapse)" : "Pin sidebar open"}
          >
            {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {/* Navigation Links: Module specific isolation */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-3">
        {/* OPERATIONAL MODULES (All 8 Modules permanently listed with expandable nested sub-tabs) */}
        <div className="space-y-1">
          {isExpanded && (
            <div className="px-2 pt-1 pb-1 text-[10.5px] font-bold tracking-wider text-slate-400 uppercase">
              <span>{t("Operational Modules") || "OPERATIONAL MODULES"}</span>
            </div>
          )}

          {/* 1. Roznamcha GD */}
          {renderModuleSection({
            id: "roznamcha",
            name: "Roznamcha GD",
            href: "/general-diary",
            icon: BookOpen,
            isPathActive: isRoznamchaPath || pathname.startsWith("/tada"),
            items: [
              { name: "GD", href: "/general-diary", icon: BookOpen },
              { name: "TA DA Form", href: "/tada", icon: ReceiptText },
            ],
          })}

          {/* 2. Complaints */}
          {renderModuleSection({
            id: "complaints",
            name: "Complaints",
            href: "/complaints",
            icon: FileText,
            isPathActive: isComplaintsPath,
            items: complaintNavItems,
          })}

          {/* 3. FIR Register */}
          {renderModuleSection({
            id: "fir",
            name: "FIR Register",
            href: "/fir",
            icon: Scale,
            isPathActive: isFirPath,
            items: firNavItems,
          })}

          {/* 4. Registrations */}
          {renderModuleSection({
            id: "registrations",
            name: "Registrations",
            href: "/registrations",
            icon: ClipboardList,
            isPathActive: isRegistrationsPath,
            items: registrationsNavItems,
          })}

          {/* 5. Prosecution & Courts */}
          {renderModuleSection({
            id: "prosecution",
            name: "Prosecution & Courts",
            href: "/prosecution",
            icon: Landmark,
            isPathActive: isProsecutionPath,
            items: prosecutionNavItems,
          })}

          {/* 6. Audits & Inspection */}
          {renderModuleSection({
            id: "audits",
            name: "Audits & Inspection",
            href: "/audits",
            icon: Pencil,
            isPathActive: isAuditsPath,
            items: auditsNavItems,
          })}

          {/* 7. Reports */}
          {renderModuleSection({
            id: "reports",
            name: "Reports",
            href: "/reports",
            icon: FileBarChart,
            isPathActive: isReportsPath,
            items: reportsNavItems,
          })}

          {/* 8. IT/Cyber Cell Requests */}
          {renderModuleSection({
            id: "cyber",
            name: "IT/Cyber Cell Requests",
            href: "/cyber-requests",
            icon: Radio,
            isPathActive: isCyberPath,
            items: [
              { name: "Requests", href: "/cyber-requests?view=requests", icon: FileText },
              { name: "Forms", href: "/cyber-requests?view=forms", icon: FileCheck2 },
            ],
          })}

          {/* 9. Helpdesk */}
          {renderModuleSection({
            id: "grievances",
            name: "Helpdesk",
            href: "/grievances",
            icon: AlertCircle,
            isPathActive: isGrievancesPath,
            items: [],
          })}

          {/* 10. AI Investigation (Opens dedicated InvestiQ page in new tab) */}
          <a
            href="/ai-investigation"
            target="_blank"
            rel="noopener noreferrer"
            title={!isExpanded ? t("AI Investigation") : undefined}
            aria-label={t("AI Investigation")}
            className={cn(
              "w-full flex items-center rounded-lg transition-colors text-left group cursor-pointer border border-transparent hover:bg-indigo-50 hover:text-indigo-900 text-slate-700",
              isExpanded ? "justify-between px-2 py-1.5" : "justify-center p-2"
            )}
          >
            <span className="flex min-w-0 items-center gap-2.5 py-0.5">
              <BrainCircuit className="w-4 h-4 shrink-0 text-indigo-600 group-hover:text-indigo-700 transition-colors" />
              {isExpanded && (
                <span className="text-sm font-semibold truncate tracking-tight">
                  {t("AI Investigation")}
                </span>
              )}
            </span>
            {isExpanded && (
              <span className="inline-flex items-center gap-1 text-[9.5px] px-1.5 py-0.5 rounded font-mono shrink-0 border bg-indigo-50 text-indigo-700 border-indigo-200">
                InvestiQ
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            )}
          </a>
        </div>

        {/* DEVELOPER ONLY: LOCATION & ORGANIZATION MANAGEMENT */}
        {isDeveloperAdmin && (
          <div className="space-y-1 pt-1 border-t border-blue-200/60">
            <button
              type="button"
              onClick={() => {
                if (!isExpanded) setIsPinned(true);
                setLocationsOpen(!locationsOpen);
              }}
              className={cn(
                "w-full flex items-center rounded-lg px-2 py-1.5 transition-colors text-left cursor-pointer",
                isExpanded ? "justify-between hover:bg-blue-50/70" : "justify-center hover:bg-blue-50/70",
                isLocationsPath ? "bg-blue-50/70 text-[#1e3a8a]" : ""
              )}
              title="Location & Organization Management"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Building2 className="w-3.5 h-3.5 text-[#1e3a8a] shrink-0" />
                {isExpanded && (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a] truncate">
                    {t("Location Management")}
                  </span>
                )}
              </div>
              {isExpanded && (
                <span className="text-slate-400">
                  {locationsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </span>
              )}
            </button>

            {locationsOpen && (
              <nav className="space-y-0.5 pt-0.5 animate-in fade-in-50 duration-150">
                {locationNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = isLocationsPath && (searchParams.get("tab") || "locations") === (item.href.endsWith("hierarchy") ? "hierarchy" : "locations");
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      title={!isExpanded ? t(item.name) : undefined}
                      className={cn(
                        "flex items-center rounded-md text-sm font-medium transition-all group",
                        isExpanded ? "justify-between px-2.5 py-1.5" : "justify-center p-2",
                        isActive
                          ? "bg-blue-900 text-white font-semibold"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className={cn("w-3.5 h-3.5 shrink-0", isActive ? "text-white" : "text-slate-400 group-hover:text-slate-700")} />
                        {isExpanded && <span className="truncate">{t(item.name)}</span>}
                      </div>
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>
        )}

        {/* DEVELOPER ONLY: ACCOUNT MANAGEMENT & USER GENERATION */}
        {isDeveloperAdmin && (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                if (!isExpanded) setIsPinned(true);
                setAccountsOpen(!accountsOpen);
              }}
              className={cn(
                "w-full flex items-center rounded-lg px-2 py-1.5 transition-colors text-left cursor-pointer",
                isExpanded ? "justify-between hover:bg-emerald-50/70" : "justify-center hover:bg-emerald-50/70",
                isAccountsPath ? "bg-emerald-50/70 text-emerald-900" : ""
              )}
              title="Account Management"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                {isExpanded && (
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 truncate">
                    {t("Account Management")}
                  </span>
                )}
              </div>
              {isExpanded && (
                <span className="text-slate-400">
                  {accountsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </span>
              )}
            </button>

            {accountsOpen && (
              <nav className="space-y-0.5 pt-0.5 animate-in fade-in-50 duration-150">
                {accountNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.href || (item.href === "/admin/accounts" && pathname === "/admin/accounts" && !searchParams.get("tab"));
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      title={!isExpanded ? t(item.name) : undefined}
                      className={cn(
                        "flex items-center rounded-md text-sm font-medium transition-all group",
                        isExpanded ? "justify-between px-2.5 py-1.5" : "justify-center p-2",
                        isActive
                          ? "bg-emerald-800 text-white font-semibold"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon className={cn("w-3.5 h-3.5 shrink-0", isActive ? "text-white" : "text-slate-400 group-hover:text-slate-700")} />
                        {isExpanded && <span className="truncate">{t(item.name)}</span>}
                      </div>
                      {isExpanded && item.badge && (
                        <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 border", item.badgeColor)}>
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>
        )}

        {/* DEVELOPER ONLY: CRIMEGPT AI DATABASE ASSISTANT */}
        {canOpenCrimeGpt && (
          <div className="space-y-1">
            <Link
              href="/admin/crimegpt"
              title={!isExpanded ? "CrimeGPT" : undefined}
              className={cn(
                "w-full flex items-center rounded-lg px-2 py-1.5 transition-colors text-left cursor-pointer",
                isExpanded ? "justify-between" : "justify-center",
                isCrimeGptPath
                  ? "bg-indigo-700 text-white font-semibold"
                  : "hover:bg-indigo-50/70 text-indigo-900"
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Bot className={cn("w-3.5 h-3.5 shrink-0", isCrimeGptPath ? "text-white" : "text-indigo-700")} />
                {isExpanded && (
                  <span className="text-[11px] font-bold uppercase tracking-wider truncate">
                    CrimeGPT
                  </span>
                )}
              </div>
              {isExpanded && (
                <span
                  className={cn(
                    "text-[9px] px-1.5 py-0.5 rounded font-mono shrink-0 border",
                    isCrimeGptPath
                      ? "bg-indigo-800 text-indigo-100 border-indigo-500"
                      : "bg-indigo-50 text-indigo-700 border-indigo-200"
                  )}
                >
                  AI
                </span>
              )}
            </Link>
          </div>
        )}

        {/* DEVELOPER ONLY: DATABASE BACKUP & RESTORE */}
        {isDeveloperAdmin && (
          <div className="space-y-1">
            <Link
              href="/admin/backups"
              title={!isExpanded ? "DB Backups" : undefined}
              className={cn(
                "w-full flex items-center rounded-lg px-2 py-1.5 transition-colors text-left cursor-pointer",
                isExpanded ? "justify-between" : "justify-center",
                pathname.startsWith("/admin/backups")
                  ? "bg-emerald-700 text-white font-semibold"
                  : "hover:bg-emerald-50/70 text-emerald-900"
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                <HardDrive className={cn("w-3.5 h-3.5 shrink-0", pathname.startsWith("/admin/backups") ? "text-white" : "text-emerald-700")} />
                {isExpanded && (
                  <span className="text-[11px] font-bold uppercase tracking-wider truncate">
                    DB Backups
                  </span>
                )}
              </div>
              {isExpanded && (
                <span
                  className={cn(
                    "text-[9px] px-1.5 py-0.5 rounded font-mono shrink-0 border",
                    pathname.startsWith("/admin/backups")
                      ? "bg-emerald-800 text-emerald-100 border-emerald-500"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  )}
                >
                  SQL
                </span>
              )}
            </Link>
          </div>
        )}

        {/* 3. MANAGEMENT TOGGLE SLIDE BAR (DEVELOPER ONLY) */}
        {isDeveloperAdmin && (
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              if (!isExpanded) setIsPinned(true);
              setManagementOpen(!managementOpen);
            }}
            className={cn(
              "w-full flex items-center rounded-lg px-2 py-1.5 transition-colors text-left cursor-pointer",
              isExpanded ? "justify-between hover:bg-slate-100/70" : "justify-center hover:bg-slate-100/70",
              isManagementPath ? "bg-slate-100/50" : ""
            )}
            title="Toggle Management Menu"
          >
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              {isExpanded && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                  {t("Management")}
                </span>
              )}
            </div>
            {isExpanded && (
              <span className="text-slate-400">
                {managementOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </span>
            )}
          </button>

          {managementOpen && (
            <nav className="space-y-0.5 pt-0.5 animate-in fade-in-50 duration-150">
              {managementNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = pathname === item.href || (item.href === "/settings" && pathname === "/settings");
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    title={!isExpanded ? t(item.name) : undefined}
                    className={cn(
                      "flex items-center rounded-md text-sm font-medium transition-all group",
                      isExpanded
                        ? "justify-between px-2.5 py-1.5"
                        : "justify-center p-2",
                      isActive
                        ? "bg-slate-100 text-slate-900 font-semibold"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={cn(
                          "w-3.5 h-3.5 shrink-0",
                          isActive ? "text-slate-900" : "text-slate-400 group-hover:text-slate-700"
                        )}
                      />
                      {isExpanded && <span className="truncate">{t(item.name)}</span>}
                    </div>
                    {isExpanded && item.badge && (
                      <span
                        className={cn(
                          "text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0 border",
                          item.badgeColor || "bg-slate-100 text-slate-600 border-slate-200/60"
                        )}
                      >
                        {t(item.badge)}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>
        )}

        {/* 4. Station Info Links (Station Profile & Officer Roster) */}
        <div className="pt-2 border-t border-slate-200/70 space-y-1">
          <button
            type="button"
            onClick={() => {
              if (!isExpanded) setIsPinned(true);
              setStationInfoOpen(!stationInfoOpen);
            }}
            className={cn(
              "w-full flex items-center rounded-lg px-2 py-1.5 transition-colors text-left cursor-pointer",
              isExpanded ? "justify-between hover:bg-slate-100/70" : "justify-center hover:bg-slate-100/70",
              (pathname === "/station-profile" || pathname === "/users") ? "bg-slate-100/50" : ""
            )}
            title="Toggle Station Info Menu"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
              {isExpanded && (
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 truncate">
                  {t("Station Info")}
                </span>
              )}
            </div>
            {isExpanded && (
              <span className="text-slate-400">
                {stationInfoOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </span>
            )}
          </button>

          {stationInfoOpen && (
            <nav className="space-y-0.5 pt-0.5 animate-in fade-in-50 duration-150">
              <Link
                href="/station-profile"
                title={!isExpanded ? t("Station Profile") : undefined}
                className={cn(
                  "flex items-center rounded-md text-sm font-medium transition-all group",
                  isExpanded ? "justify-between px-2.5 py-1.5" : "justify-center p-2",
                  pathname === "/station-profile"
                    ? "bg-slate-100 text-slate-900 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Building2 className={cn("w-3.5 h-3.5 shrink-0", pathname === "/station-profile" ? "text-slate-900" : "text-slate-400 group-hover:text-slate-700")} />
                  {isExpanded && <span className="truncate">{t("Station Profile")}</span>}
                </div>
              </Link>
              <Link
                href="/users"
                title={!isExpanded ? t("Officer Roster") : undefined}
                className={cn(
                  "flex items-center rounded-md text-sm font-medium transition-all group",
                  isExpanded ? "justify-between px-2.5 py-1.5" : "justify-center p-2",
                  pathname === "/users"
                    ? "bg-slate-100 text-slate-900 font-semibold"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Users className={cn("w-3.5 h-3.5 shrink-0", pathname === "/users" ? "text-slate-900" : "text-slate-400 group-hover:text-slate-700")} />
                  {isExpanded && <span className="truncate">{t("Officer Roster")}</span>}
                </div>
              </Link>
            </nav>
          )}
        </div>
      </div>
      {/* Footer / Logout */}
      <div className="p-2 border-t border-slate-200/70 bg-slate-50/50 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSignOutModal(true)}
          title={t("Sign Out")}
          className={cn(
            "w-full flex items-center text-sm text-slate-500 rounded-lg transition-all cursor-pointer group hover:bg-slate-200/70 hover:text-rose-700 active:scale-[0.99]",
            isExpanded ? "justify-between px-2.5 py-1.5" : "justify-center p-1.5"
          )}
        >
          {isExpanded && (
            <div className="flex items-center gap-1.5 text-[11px] animate-in fade-in duration-150 min-w-0">
              <span className="font-medium text-slate-600 group-hover:text-rose-700 transition-colors truncate">
                {t("Haryana Police IT")}
              </span>
            </div>
          )}
          <span className="text-slate-400 group-hover:text-rose-600 transition-colors p-0.5">
            <LogOut className="w-3.5 h-3.5" />
          </span>
        </button>
      </div>

      {/* Sign Out Confirmation Modal */}
      {showSignOutModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in-0 duration-150">
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200/80 max-w-sm w-full p-6 text-slate-800 animate-in zoom-in-95 duration-150"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="signout-modal-title"
          >
            <div className="flex items-center gap-3.5 mb-3.5">
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200/60 shadow-2xs">
                <LogOut className="w-5 h-5 text-rose-600" />
              </div>
              <div className="min-w-0">
                <h3 id="signout-modal-title" className="text-sm font-bold text-slate-900 leading-tight">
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

            {/* Clear separate buttons with proper gap, rounded pill/box design */}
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
    </aside>
  );
}
