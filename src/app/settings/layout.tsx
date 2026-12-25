import React, { Suspense } from "react";
import { AdminModuleTabs } from "@/components/admin/AdminModuleTabs";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <Suspense fallback={null}>
        <AdminModuleTabs />
      </Suspense>
      {children}
    </div>
  );
}
