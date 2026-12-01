"use client";

import { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { writeCaseDraft } from '@/lib/caseWritingClient';

type Props = Parameters<typeof writeCaseDraft>[0] & {
  onDraft: (text: string) => void;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  iconOnly?: boolean;
};

export function CaseDraftButton({ onDraft, disabled, onBusyChange, iconOnly, ...input }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function draft() {
    setBusy(true);
    onBusyChange?.(true);
    setError('');
    try {
      const text = await writeCaseDraft(input);
      if (active.current) onDraft(text);
    } catch (error) {
      if (active.current) setError(error instanceof Error ? error.message : 'AI draft failed.');
    } finally {
      if (active.current) setBusy(false);
      onBusyChange?.(false);
    }
  }

  return <span className="inline-flex flex-wrap items-center gap-2">
    <button
      type="button"
      disabled={busy || disabled}
      title={busy ? 'Drafting from saved records…' : 'Draft with AI'}
      aria-label={busy ? 'Drafting from saved records…' : 'Draft with AI'}
      className={
        iconOnly
          ? 'inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer transition-all'
          : 'rounded border px-3 py-2 text-xs font-semibold disabled:opacity-50'
      }
      onClick={draft}
    >
      {iconOnly ? (
        busy ? <Loader2 className="h-4 w-4 animate-spin text-purple-600" /> : <Sparkles className="h-4 w-4 text-purple-600" />
      ) : (
        busy ? 'Drafting from saved records…' : 'Draft with AI'
      )}
    </button>
    {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
  </span>;
}
