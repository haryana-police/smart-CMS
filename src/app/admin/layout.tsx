import React, { Suspense } from "react";
import { AdminModuleTabs } from "@/components/admin/AdminModuleTabs";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <Suspense fallback={null}>
        <AdminModuleTabs />
      </Suspense>
      {children}
    </div>
  );
}
