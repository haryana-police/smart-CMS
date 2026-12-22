"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import { useAuth } from "@/context/AuthContext";
import { firPersistence, persistentFirService as firService } from "@/services/persistentFirService";
import { DevFirEditModal } from "@/components/fir/DevFirEditModal";
import { isRecordCreator } from "@/lib/recordOwnership";
import type { FIRItem } from "@/types";

export default function FirFullEditPage() {
  const params = useParams();
  const router = useRouter();
  const firId = params?.id as string;
  const { currentUser } = useAuth();
  const isDevAdmin = currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";

  const [fir, setFir] = useState<FIRItem | null>(null);
  const [status, setStatus] = useState("Loading FIR…");

  useEffect(() => {
    if (!firId) return;
    let cancelled = false;
    (async () => {
      try {
        await firPersistence.refresh().catch(() => undefined);
        const found = firService.getFirById(firId);
        if (cancelled) return;
        if (!found) {
          setStatus("FIR not found.");
          return;
        }
        setFir(found);
      } catch {
        setStatus("FIR could not be loaded.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [firId]);

  if (!fir) {
    return <div className="p-8 text-sm text-slate-500">{status}</div>;
  }

  const canEdit = Boolean(isDevAdmin || isRecordCreator(currentUser, fir));

  if (!canEdit) {
    return (
      <div className="mx-auto max-w-xl p-8 text-center">
        <h1 className="text-lg font-bold text-slate-900">Not allowed</h1>
        <p className="mt-1 text-sm text-slate-600">
          Ye full edit page sirf us officer ke liye hai jisne FIR enter ki, aur Developer Admin ke liye.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Edit FIR — {fir.firNumber}</h1>
      <p className="text-xs text-slate-600">
        Full-record edit (creator / Developer Admin). Save hone par change database me permanently jayega aur sabko
        dikhega; edit ka audit trail rahega.
      </p>
      <DevFirEditModal
        fir={fir}
        open
        section="record"
        onClose={() => router.push(`/fir/${firId}`)}
        onSaved={() => router.push(`/fir/${firId}`)}
      />
    </div>
  );
}
