"use client";

import React from "react";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DEVELOPER_ADMIN_ID } from "@/lib/developerAdmin";
import TemplatesHubTab from "@/components/settings/TemplatesHubTab";

export default function AdminTemplatesHubPage() {
  const { currentUser, sessionUser, isViewAs } = useAuth();
  const canAccess =
    (sessionUser?.id === DEVELOPER_ADMIN_ID || currentUser?.role === "SUPER_ADMIN") &&
    !isViewAs;

  if (!canAccess) {
    return (
      <div className="max-w-lg mx-auto my-12 p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h1 className="text-base font-bold text-rose-900">Access Restricted</h1>
        <p className="text-xs text-rose-700">
          Templates Hub is available only to the Developer Administrator.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto">
      <TemplatesHubTab />
    </div>
  );
}
