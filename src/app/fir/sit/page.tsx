import { Suspense } from "react";
import { SitWorkspace } from "@/components/sit/SitWorkspace";

export default function SitPage() {
  return (
    <div className="mx-auto w-full max-w-[1600px]">
      <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Loading SIT...</div>}>
        <SitWorkspace />
      </Suspense>
    </div>
  );
}
