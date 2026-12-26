"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Building2,
  Users,
  HardDrive,
  SlidersHorizontal,
  Globe,
  Sparkles,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DEVELOPER_ADMIN_ID } from "@/lib/developerAdmin";
import { cn } from "@/lib/utils";

const ADMIN_TABS = [
  {
    key: "locations",
    label: "Location Management",
    href: "/admin/locations",
    icon: Building2,
    match: (path: string) => path.startsWith("/admin/locations"),
    activeClass: "bg-[#1e3a8a] text-white shadow-xs",
    subLinks: [
      { label: "Locations", href: "/admin/locations", tab: "locations" },
      { label: "View Hierarchy", href: "/admin/locations?tab=hierarchy", tab: "hierarchy" },
    ],
  },
  {
    key: "accounts",
    label: "Account Management",
    href: "/admin/accounts",
    icon: Users,
    match: (path: string) => path.startsWith("/admin/accounts"),
    activeClass: "bg-emerald-800 text-white shadow-xs",
    subLinks: [
      { label: "Account Directory", href: "/admin/accounts", tab: "" },
      { label: "Create Account", href: "/admin/accounts?tab=new", tab: "new" },
      { label: "Extra Station Access", href: "/admin/accounts?tab=special-allocations", tab: "special-allocations" },
      { label: "Role Guide", href: "/admin/accounts?tab=policies", tab: "policies" },
      { label: "Audit Logs", href: "/admin/accounts?tab=audits", tab: "audits" },
    ],
  },
  {
    key: "backups",
    label: "DB Backups",
    href: "/admin/backups",
    icon: HardDrive,
    match: (path: string) => path.startsWith("/admin/backups"),
    activeClass: "bg-emerald-700 text-white shadow-xs",
    subLinks: [],
  },
  {
    key: "management",
    label: "Management",
    href: "/settings",
    icon: SlidersHorizontal,
    match: (path: string) => path.startsWith("/settings"),
    activeClass: "bg-slate-800 text-white shadow-xs",
    subLinks: [
      { label: "Storage Optimization", href: "/settings?tab=storage-optimization", tab: "storage-optimization" },
      { label: "Dropdown Manager", href: "/settings?tab=dropdowns", tab: "dropdowns" },
      { label: "Settings", href: "/settings", tab: "" },
    ],
  },
];

const STRICT_DEVELOPER_LOGIN_AUDIT_TAB = {
  key: "login-audit",
  label: "Login IP Audit",
  href: "/admin/login-audit",
  icon: Globe,
  match: (path: string) => path.startsWith("/admin/login-audit"),
  activeClass: "bg-amber-600 text-white shadow-xs",
  subLinks: [],
};

const STRICT_DEVELOPER_AI_FEATURES_TAB = {
  key: "ai-features",
  label: "AI Features",
  href: "/admin/ai-features",
  icon: Sparkles,
  match: (path: string) => path.startsWith("/admin/ai-features"),
  activeClass: "bg-indigo-700 text-white shadow-xs",
  subLinks: [],
};

export function AdminModuleTabs() {
  const pathname = usePathname() || "";
  const searchParams = useSearchParams();
  const { currentUser, sessionUser, isViewAs } = useAuth();
  const isStrictDeveloperAdmin =
    sessionUser?.id === DEVELOPER_ADMIN_ID && !isViewAs;
  const isDeveloperAdmin =
    (sessionUser?.id === DEVELOPER_ADMIN_ID || currentUser?.role === "SUPER_ADMIN") && !isViewAs;

  if (!isDeveloperAdmin) return null;
  if (pathname.startsWith("/admin/crimegpt")) return null;

  const visibleTabs = isStrictDeveloperAdmin
    ? [...ADMIN_TABS, STRICT_DEVELOPER_LOGIN_AUDIT_TAB, STRICT_DEVELOPER_AI_FEATURES_TAB]
    : ADMIN_TABS;

  const currentTabParam = searchParams.get("tab") || "";
  const activeMain = visibleTabs.find((t) => t.match(pathname));

  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white px-2 py-1.5 shadow-xs print:hidden">
      <div className="flex flex-wrap items-center gap-1.5">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.match(pathname);
          return (
            <Link
              key={tab.key}
              href={tab.href}
              className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all",
                isActive
                  ? tab.activeClass
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 border border-slate-200/80"
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>

      {activeMain && activeMain.subLinks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 mt-1.5 border-t border-slate-100">
          {activeMain.subLinks.map((sub) => {
            const isSubActive =
              (sub.tab === "" && !currentTabParam && pathname === sub.href) ||
              (sub.tab !== "" && currentTabParam === sub.tab) ||
              (activeMain.key === "locations" && sub.tab === "locations" && !currentTabParam);
            return (
              <Link
                key={sub.href}
                href={sub.href}
                className={cn(
                  "px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors",
                  isSubActive
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                )}
              >
                {sub.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
