"use client";

import React, { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Keyboard, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { canCreateGdEntryRole } from "@/lib/officerRoles";

const SHORTCUTS = [
  { keys: "Alt + 1", desc: "Home / Dashboard" },
  { keys: "Alt + 2", desc: "Roznamcha GD" },
  { keys: "Alt + 3", desc: "Complaints Register" },
  { keys: "Alt + 4", desc: "FIR Register" },
  { keys: "Alt + 5", desc: "Enquiry Workspace" },
  { keys: "/  or  Ctrl + K", desc: "Focus Search Box" },
  { keys: "N", desc: "New Entry (GD / Complaint / FIR)" },
  { keys: "Ctrl + S / Ctrl + Enter", desc: "Save / Submit Active Form" },
  { keys: "Alt + P", desc: "Open Form / Document Preview" },
  { keys: "Ctrl + P", desc: "Print Document / Receipt (A4)" },
  { keys: "Alt + D", desc: "Download Document / A4" },
  { keys: "↓ / ↑ + Enter", desc: "Navigate & Select Dropdown / List" },
  { keys: "Esc", desc: "Close Modal / Dropdown" },
  { keys: "?", desc: "Open / Close Keyboard Shortcuts Guide" },
];

export function GlobalKeyboardShortcuts() {
  const router = useRouter();
  const pathname = usePathname();
  const { currentUser } = useAuth();
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && helpOpen) {
        setHelpOpen(false);
        return;
      }

      // Alt + 1..5 -> Module Navigation
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === "1") { e.preventDefault(); router.push("/"); return; }
        if (e.key === "2") { e.preventDefault(); router.push("/general-diary"); return; }
        if (e.key === "3") { e.preventDefault(); router.push("/complaints"); return; }
        if (e.key === "4") { e.preventDefault(); router.push("/fir"); return; }
        if (e.key === "5") { e.preventDefault(); router.push("/enquiry-workspace"); return; }
        if (e.key.toLowerCase() === "p") {
          const previewBtn = Array.from(
            document.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
          ).find((b) => /preview|पूर्वावलोकन/i.test(b.textContent || ""));
          if (previewBtn) {
            e.preventDefault();
            previewBtn.click();
          }
          return;
        }
        if (e.key.toLowerCase() === "d") {
          const downloadBtn = Array.from(
            document.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
          ).find((b) => /download|डाउनलोड/i.test(b.textContent || ""));
          if (downloadBtn) {
            e.preventDefault();
            downloadBtn.click();
          }
          return;
        }
      }

      // Ctrl + P -> Print Document / Receipt
      if (e.ctrlKey && e.key.toLowerCase() === "p") {
        const printBtn = Array.from(
          document.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
        ).find((b) => /print|प्रिंट/i.test(b.textContent || ""));
        if (printBtn) {
          e.preventDefault();
          printBtn.click();
        }
        return;
      }

      // Ctrl + K or / -> Focus Search
      if ((e.ctrlKey && e.key.toLowerCase() === "k") || (e.key === "/" && !isTypingTarget(e.target))) {
        const searchEl = document.querySelector<HTMLInputElement>(
          'input[type="search"], input[placeholder*="Search" i], input[placeholder*="खोजें" i]'
        );
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
          searchEl.select();
        }
        return;
      }

      // Ctrl + S or Ctrl + Enter -> Save / Submit
      if (e.ctrlKey && (e.key.toLowerCase() === "s" || e.key === "Enter")) {
        const submitBtn =
          document.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)') ||
          Array.from(document.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")).find((b) =>
            /save|submit|lock/i.test(b.textContent || "")
          );
        if (submitBtn) {
          e.preventDefault();
          submitBtn.click();
        }
        return;
      }

      if (isTypingTarget(e.target)) return;

      // ? -> Toggle Shortcuts Help
      if (e.key === "?") {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
        return;
      }

      // N -> New Entry in current module
      if (e.key.toLowerCase() === "n" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        if (pathname.startsWith("/general-diary")) {
          if (canCreateGdEntryRole(currentUser)) router.push("/general-diary/new");
        } else if (pathname.startsWith("/complaints")) router.push("/complaints/register");
        else if (pathname.startsWith("/fir")) router.push("/fir/register");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [router, pathname, helpOpen, currentUser]);

  if (!helpOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-[100] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
        <div className="bg-[#0b192c] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Keyboard className="w-4 h-4 text-blue-300" />
            <span>CMS Keyboard Shortcuts</span>
          </div>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="py-2 flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-700 font-medium">{s.desc}</span>
              <kbd className="px-2 py-1 bg-slate-100 border border-slate-300 rounded font-mono text-[11px] font-bold text-slate-800 whitespace-nowrap">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
