"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

export type PoliceModule = "COMPLAINTS" | "ROZNAMCHA" | "FIR" | "REGISTRATIONS" | "REPORTS" | "PROSECUTION" | "CYBER" | "AUDITS";

interface ModuleContextType {
  activeModule: PoliceModule;
  setActiveModule: (mod: PoliceModule) => void;
  switchToModule: (mod: PoliceModule) => void;
}

const ModuleContext = createContext<ModuleContextType | undefined>(undefined);

export function ModuleProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [activeModule, setActiveModule] = useState<PoliceModule>("COMPLAINTS");

  // Synchronize active module with route when navigating
  useEffect(() => {
    if (pathname.startsWith("/audits")) {
      setActiveModule("AUDITS");
    } else if (pathname.startsWith("/general-diary")) {
      setActiveModule("ROZNAMCHA");
    } else if (
      pathname.startsWith("/fir") ||
      pathname.startsWith("/fir-workspace")
    ) {
      setActiveModule("FIR");
    } else if (
      pathname.startsWith("/complaints") ||
      pathname.startsWith("/enquiry-workspace")
    ) {
      setActiveModule("COMPLAINTS");
    } else if (pathname.startsWith("/registrations")) {
      setActiveModule("REGISTRATIONS");
    } else if (pathname.startsWith("/reports")) {
      setActiveModule("REPORTS");
    } else if (pathname.startsWith("/prosecution")) {
      setActiveModule("PROSECUTION");
    } else if (pathname.startsWith("/cyber-requests") || pathname.startsWith("/telecom")) {
      setActiveModule("CYBER");
    }
  }, [pathname]);

  // Apply module color scheme to document root
  useEffect(() => {
    if (pathname === "/") {
      delete document.documentElement.dataset.module;
    } else {
      document.documentElement.dataset.module = activeModule;
    }
  }, [activeModule, pathname]);

  const switchToModule = (mod: PoliceModule) => {
    setActiveModule(mod);
    if (mod === "AUDITS") {
      router.push("/audits");
    } else if (mod === "ROZNAMCHA") {
      router.push("/general-diary");
    } else if (mod === "FIR") {
      router.push("/fir");
    } else if (mod === "REGISTRATIONS") {
      router.push("/registrations");
    } else if (mod === "REPORTS") {
      router.push("/reports");
    } else if (mod === "PROSECUTION") {
      router.push("/prosecution");
    } else if (mod === "CYBER") {
      router.push("/cyber-requests");
    } else {
      router.push("/complaints");
    }
  };

  return (
    <ModuleContext.Provider value={{ activeModule, setActiveModule, switchToModule }}>
      {children}
    </ModuleContext.Provider>
  );
}

export function useModule() {
  const context = useContext(ModuleContext);
  if (!context) {
    throw new Error("useModule must be used within a ModuleProvider");
  }
  return context;
}
