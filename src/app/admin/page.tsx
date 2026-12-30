"use client";

import React from "react";
import Link from "next/link";
import {
  Building2,
  Users,
  HardDrive,
  SlidersHorizontal,
  ShieldAlert,
  ArrowRight,
  Layers,
  FolderTree,
  UserPlus,
  BadgeCheck,
  Shield,
  Clock,
  ListFilter,
  Settings,
  Globe,
  Sparkles,
  Bot,
  Layers as LayersIcon,
  FileText,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DEVELOPER_ADMIN_ID } from "@/lib/developerAdmin";
import { NormalizeStationNamesButton } from "@/components/admin/NormalizeStationNamesButton";

export default function AdministrativeManagementPage() {
  const { currentUser, sessionUser, isViewAs } = useAuth();
  const isStrictDeveloperAdmin =
    sessionUser?.id === DEVELOPER_ADMIN_ID && !isViewAs;
  const isDeveloperAdmin = isStrictDeveloperAdmin;

  if (!isDeveloperAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h1 className="text-base font-bold text-rose-900">Access Restricted</h1>
        <p className="text-xs text-rose-700">
          System Management is available only to the Developer Administrator.
        </p>
      </div>
    );
  }

  const sections = [
    {
      title: "Location Management",
      description: "Manage states, ranges, districts, police stations, units & organization hierarchy.",
      href: "/admin/locations",
      icon: Building2,
      cardClass: "bg-blue-50/80 border-blue-200 hover:border-blue-400",
      iconClass: "bg-[#1e3a8a] text-white",
      links: [
        { label: "Locations", href: "/admin/locations", icon: Layers },
        { label: "View Hierarchy", href: "/admin/locations?tab=hierarchy", icon: FolderTree },
      ],
    },
    {
      title: "Account Management",
      description: "Manage officer accounts, roles, extra station access, policies & audit logs.",
      href: "/admin/accounts",
      icon: Users,
      cardClass: "bg-emerald-50/80 border-emerald-200 hover:border-emerald-400",
      iconClass: "bg-emerald-800 text-white",
      links: [
        { label: "Account Directory", href: "/admin/accounts", icon: Users },
        { label: "Create Account", href: "/admin/accounts?tab=new", icon: UserPlus },
        { label: "Extra Station Access", href: "/admin/accounts?tab=special-allocations", icon: BadgeCheck },
        { label: "Role Guide", href: "/admin/accounts?tab=policies", icon: Shield },
        { label: "Audit Logs", href: "/admin/accounts?tab=audits", icon: Clock },
      ],
    },
    {
      title: "DB Backups",
      description: "Create, schedule, download & restore PostgreSQL database backups.",
      href: "/admin/backups",
      icon: HardDrive,
      cardClass: "bg-teal-50/80 border-teal-200 hover:border-teal-400",
      iconClass: "bg-emerald-700 text-white",
      links: [
        { label: "Open DB Backups (SQL)", href: "/admin/backups", icon: HardDrive },
      ],
    },
    {
      title: "Management",
      description: "Configure storage optimization, master dropdowns & system settings.",
      href: "/settings",
      icon: SlidersHorizontal,
      cardClass: "bg-slate-50 border-slate-200 hover:border-slate-400",
      iconClass: "bg-slate-800 text-white",
      links: [
        { label: "Storage Optimization", href: "/settings?tab=storage-optimization", icon: HardDrive },
        { label: "Dropdown Manager", href: "/settings?tab=dropdowns", icon: ListFilter },
        { label: "Templates Hub", href: "/admin/templates", icon: FileText },
        { label: "Settings", href: "/settings", icon: Settings },
      ],
    },
    {
      title: "Templates Hub",
      description: "Centralized global document & print template manager across all CMS modules.",
      href: "/admin/templates",
      icon: FileText,
      cardClass: "bg-violet-50/80 border-violet-200 hover:border-violet-400",
      iconClass: "bg-violet-700 text-white",
      links: [
        { label: "Open Templates Hub", href: "/admin/templates", icon: FileText },
      ],
    },
    ...(isStrictDeveloperAdmin
      ? [
          {
            title: "Audit — Login IP",
            description: "Inspect login, failed attempt, logout & view-as IP history for any user ID.",
            href: "/admin/login-audit",
            icon: Globe,
            cardClass: "bg-amber-50/80 border-amber-200 hover:border-amber-400",
            iconClass: "bg-amber-600 text-white",
            links: [
              { label: "Open Login IP Audit", href: "/admin/login-audit", icon: Globe },
            ],
          },
          {
            title: "AI Features",
            description: "Configure API keys, custom model APIs (manual Provider ID), CrimeGPT & feature models.",
            href: "/admin/ai-features",
            icon: Sparkles,
            cardClass: "bg-indigo-50/80 border-indigo-200 hover:border-indigo-400",
            iconClass: "bg-indigo-700 text-white",
            links: [
              { label: "CrimeGPT", href: "/admin/ai-features?tab=crimegpt", icon: Bot },
              { label: "Other AI Features", href: "/admin/ai-features?tab=other", icon: LayersIcon },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sections.map((section) => {
          const Icon = section.icon;
          return (
            <div
              key={section.title}
              className={`rounded-2xl border p-5 transition-all shadow-xs ${section.cardClass}`}
            >
              <Link href={section.href} className="flex items-start justify-between gap-3 group">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${section.iconClass}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 group-hover:text-[#1e3a8a]">
                      {section.title}
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">{section.description}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-800 shrink-0 mt-1" />
              </Link>

              <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-slate-200/70">
                {section.links.map((link) => {
                  const SubIcon = link.icon;
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors"
                    >
                      <SubIcon className="w-3.5 h-3.5" />
                      <span>{link.label}</span>
                    </Link>
                  );
                })}
                {section.title === "Location Management" && isStrictDeveloperAdmin && (
                  <NormalizeStationNamesButton />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
