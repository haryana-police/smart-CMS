"use client";

import { isMhcOrMmRole } from "@/lib/officerRoles";
import React, { useState, useRef, useEffect } from "react";
import { UserCog, LogOut, Users, ArrowLeftCircle } from "lucide-react";
import { TopBarThemeToggle } from "./TopBarThemeToggle";
import { TopBarHindiAutocorrect } from "./TopBarHindiAutocorrect";
import { TopBarLanguageSwitcher } from "./TopBarLanguageSwitcher";
import { SwitchUserModal } from "./SwitchUserModal";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import type { UserSession } from "@/types";
import { cn } from "@/lib/utils";

interface TopBarPersonaSwitcherProps {
  isMobile?: boolean;
  hideTriggerOnMobile?: boolean;
  parthHidden?: boolean;
  onRestoreParth?: () => void;
}

type SwitchableOfficer = Pick<UserSession, "id" | "name" | "district" | "stationName"> & {
  rank: string;
  role: string;
};

function getRoleBadge(user: Pick<SwitchableOfficer, "role" | "rank">): { badge: string; colorClass: string } {
  if (user.role === "SUPER_ADMIN") {
    return { badge: "SUPER ADMIN", colorClass: "bg-indigo-50 text-indigo-700 border-indigo-200" };
  }
  if (user.role === "SP_DISTRICT" || user.rank === "SUPERINTENDENT_OF_POLICE") {
    return { badge: "SP", colorClass: "bg-indigo-50 text-indigo-700 border-indigo-200" };
  }
  if (user.rank === "ADDITIONAL_SP" || user.rank === "ASP") {
    return { badge: "ASP", colorClass: "bg-violet-50 text-violet-700 border-violet-200" };
  }
  if (user.role === "DSP_SUBDIV" || user.rank === "DEPUTY_SP") {
    return { badge: "DSP", colorClass: "bg-purple-50 text-purple-700 border-purple-200" };
  }
  if (user.role === "SHO") {
    return { badge: "SHO", colorClass: "bg-red-50 text-red-700 border-red-200" };
  }
  if (isMhcOrMmRole(user.role)) {
    return { badge: user.role === "MM" ? "MM" : "MHC", colorClass: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  if (user.role === "ENQUIRY_OFFICER") {
    if (user.rank === "INSPECTOR") {
      return { badge: "IO-Insp", colorClass: "bg-blue-50 text-blue-700 border-blue-200" };
    }
    if (user.rank === "SUB_INSPECTOR") {
      return { badge: "IO-SI", colorClass: "bg-blue-50 text-blue-700 border-blue-200" };
    }
    if (user.rank === "ASSISTANT_SUB_INSPECTOR") {
      return { badge: "IO-ASI", colorClass: "bg-sky-50 text-sky-700 border-sky-200" };
    }
    if (user.rank === "HEAD_CONSTABLE") {
      return { badge: "IO-HC", colorClass: "bg-cyan-50 text-cyan-700 border-cyan-200" };
    }
    return { badge: "IO/EO", colorClass: "bg-blue-50 text-blue-700 border-blue-200" };
  }
  return { badge: user.rank.slice(0, 3), colorClass: "bg-slate-100 text-slate-700 border-slate-200" };
}

export function TopBarPersonaSwitcher({
  isMobile = false,
  hideTriggerOnMobile = false,
  parthHidden = false,
  onRestoreParth,
}: TopBarPersonaSwitcherProps) {
  const { currentUser, sessionUser, isViewAs, isDeveloper: authIsDeveloper, switchedFrom, exitViewAs, switchBack, logout } = useAuth();
  const { isHindi } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [showSwitchUserModal, setShowSwitchUserModal] = useState(false);
  const [returningDev, setReturningDev] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const isDeveloper = authIsDeveloper || sessionUser.id === 'cms_developer_admin';

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    const handleOpenRole = () => setIsOpen(true);

    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    window.addEventListener("cms-open-role-switcher", handleOpenRole);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("cms-open-role-switcher", handleOpenRole);
    };
  }, [isOpen]);

  const activeRoleInfo = getRoleBadge(currentUser);

  return (
    <div className="relative" ref={dropdownRef}>
      {/* Persona Icon Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "relative rounded-lg border transition-all cursor-pointer items-center justify-center group active:scale-95",
          hideTriggerOnMobile ? "hidden sm:flex" : "flex",
          isMobile
            ? "min-w-[44px] min-h-[44px] p-2 sm:min-w-8 sm:min-h-8 sm:p-1.5 bg-slate-100 hover:bg-slate-200/80 border-slate-200 text-slate-700"
            : "p-2 bg-white hover:bg-slate-50 border-slate-200/80 text-slate-700 hover:text-slate-950 shadow-2xs",
          isOpen && "ring-2 ring-[#0b192c]/20 bg-slate-100",
          isViewAs && !isOpen && "ring-2 ring-amber-400"
        )}
        title={
          isHindi
            ? `किसी भी अधिकारी ID का दृश्य देखें (सत्र: ${sessionUser.name})`
            : `Enter any officer ID view (session: ${sessionUser.name})`
        }
        aria-label="Enter officer ID view"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2 px-1">
          <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold text-[10px] flex items-center justify-center shrink-0">
            {currentUser.name
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <div className="flex flex-col items-start leading-tight text-left">
            <span className="text-xs font-bold text-slate-800 whitespace-nowrap">
              {currentUser.name}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-wider text-blue-700 font-mono">
              {activeRoleInfo.badge}
            </span>
          </div>
        </div>
      </button>

      {/* Minimalist Dropdown - Opens directly beneath the icon with zero clutter */}
      {isOpen && (
        <div
          className={cn(
            "bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden py-1.5 animate-in fade-in-0 zoom-in-95",
            isMobile
              ? "fixed right-3 top-14 z-[9999] w-64 sm:absolute sm:right-0 sm:top-full sm:mt-1.5 sm:z-50 sm:w-56"
              : "absolute right-0 top-full mt-1.5 z-50 w-60"
          )}
        >
          {/* User Profile Header */}
          <div className="px-3 py-2 border-b border-slate-100 flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">
              {currentUser.name
                .split(" ")
                .map((n) => n[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-900 truncate">
                  {currentUser.name}
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-mono shrink-0">
                  {activeRoleInfo.badge}
                </span>
              </div>
              <div className="text-[10px] text-slate-500 truncate">
                {!["SHO", "ENQUIRY_OFFICER", "MHC_GD_INCHARGE", "MM", "CONSTABLE", "HC", "ASI", "SI"].includes(currentUser.role)
                  ? currentUser.district || currentUser.stationName || "Haryana Police"
                  : currentUser.stationName || "Haryana Police"}
              </div>
            </div>
          </div>

          {/* Quick Controls Row */}
          <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              {isHindi ? "त्वरित नियंत्रण" : "Quick Controls"}
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <TopBarThemeToggle />
              {onRestoreParth && (
                <button
                  type="button"
                  onClick={() => {
                    // Open the agent straight from Quick Controls and leave the
                    // floating launcher hidden — the icon is not meant to appear
                    // on its own after the first visit.
                    window.dispatchEvent(new Event("parth:open"));
                    setIsOpen(false);
                  }}
                  title={isHindi ? "पार्थ AI खोलें" : "Open PARTH AI agent"}
                  className="flex items-center justify-center w-9 h-9 rounded-full bg-[#081225] border border-indigo-400/80 !text-white shadow-xs hover:scale-105 transition-transform cursor-pointer"
                >
                  <span className="text-[9px] font-black tracking-tighter !text-white uppercase font-mono">
                    {isHindi ? "पार्थ" : "PARTH"}
                  </span>
                </button>
              )}
              <TopBarHindiAutocorrect />
              <TopBarLanguageSwitcher />
            </div>
          </div>

          {/* Developer Switch User / Return to Developer Actions */}
          {(isDeveloper && !switchedFrom) || switchedFrom ? (
            <div className="border-b border-slate-100 px-2.5 py-2">
              {isDeveloper && !switchedFrom && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    setShowSwitchUserModal(true);
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>{isHindi ? "यूज़र बदलें (Switch User)" : "Switch User"}</span>
                </button>
              )}
              {switchedFrom && (
                <button
                  type="button"
                  disabled={returningDev}
                  onClick={async () => {
                    setReturningDev(true);
                    try {
                      await switchBack();
                      window.location.reload();
                    } finally {
                      setReturningDev(false);
                    }
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  <ArrowLeftCircle className="h-3.5 w-3.5" />
                  <span>{returningDev ? "Returning…" : isHindi ? "Developer पर लौटें" : "Return to Developer"}</span>
                </button>
              )}
            </div>
          ) : null}

          {/* Exit legacy view-as while viewing another ID */}
          {isViewAs && (
            <div className="px-2 pb-1 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  void exitViewAs();
                }}
                className="w-full text-left px-2 py-1.5 rounded-md text-[11px] font-semibold text-[#203c88] hover:bg-slate-50"
              >
                {isHindi ? "← अपनी Developer Admin ID पर लौटें" : "← Return to Developer Admin"}
              </button>
            </div>
          )}
          <div className="border-t border-slate-100 mt-1 pt-1.5 px-2 pb-1">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                setShowSignOutModal(true);
              }}
              data-cms-signout-action="true"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-bold !text-white bg-red-600 hover:!bg-black hover:!text-white transition-colors cursor-pointer shadow-xs"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{isHindi ? "साइन आउट" : "Sign Out"}</span>
            </button>
          </div>
        </div>
      )}

      {/* Developer Switch User Modal */}
      <SwitchUserModal open={showSwitchUserModal} onClose={() => setShowSwitchUserModal(false)} />

      {/* Sign Out Confirmation Modal */}
      {showSignOutModal && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in-0 duration-150">
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200/80 max-w-sm w-full p-6 text-slate-800 animate-in zoom-in-95 duration-150"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="topbar-signout-modal-title"
          >
            <div className="flex items-center gap-3.5 mb-3.5">
              <div className="w-11 h-11 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200/60 shadow-2xs">
                <LogOut className="w-5 h-5 text-rose-600" />
              </div>
              <div className="min-w-0">
                <h3 id="topbar-signout-modal-title" className="text-sm font-bold text-slate-900 leading-tight">
                  {isHindi ? "साइन आउट पुष्टि" : "Sign Out Confirmation"}
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {sessionUser?.name || currentUser?.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 mb-6 leading-relaxed">
              {isHindi
                ? "क्या आप वाकई हरियाणा पुलिस CMS से साइन आउट करना चाहते हैं?"
                : "Are you sure you want to sign out of Haryana Police CMS?"}
            </p>

            <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowSignOutModal(false)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 active:scale-98 transition-all cursor-pointer border border-slate-300 text-center shadow-2xs"
              >
                {isHindi ? "रद्द करें" : "Cancel"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowSignOutModal(false);
                  void logout();
                }}
                data-cms-signout-action="true"
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold !text-white !bg-rose-600 hover:!bg-black hover:!text-white hover:!border-black active:scale-98 transition-all cursor-pointer border !border-rose-700 text-center shadow-xs"
              >
                {isHindi ? "पुष्टि करें" : "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
