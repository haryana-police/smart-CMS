"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SYSTEM_TEMPLATES } from "@/lib/templates/registry";
import { buildTemplateDocumentHtml } from "@/lib/templates/renderPreviewHtml";
import type {
  ResolvedTemplate,
  TemplateCategory,
  TemplateDoc,
  UnifiedTemplate,
} from "@/lib/templates/types";

interface CustomTemplateRow {
  id: string;
  name: string;
  short: string;
  category: TemplateCategory;
  kind: UnifiedTemplate["kind"];
  doc: TemplateDoc;
  updatedAt?: string;
}

interface UseModuleTemplatesOptions {
  includeDisabled?: boolean;
}

export function useModuleTemplates(
  category?: TemplateCategory,
  options?: UseModuleTemplatesOptions
) {
  const includeDisabled = options?.includeDisabled ?? false;
  const [disabledIds, setDisabledIds] = useState<string[]>([]);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplateRow[]>([]);
  const [overrides, setOverrides] = useState<Record<string, { doc: TemplateDoc; updatedAt?: string }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    const [selRes, custRes, docsRes] = await Promise.all([
      fetch("/api/templates/selection"),
      fetch("/api/templates/custom"),
      fetch("/api/templates/docs"),
    ]);

    if (!selRes.ok || !custRes.ok || !docsRes.ok) {
      throw new Error("Failed to load templates registry.");
    }

    const [selData, custData, docsData] = await Promise.all([
      selRes.json(),
      custRes.json(),
      docsRes.json(),
    ]);

    return {
      disabledIds: Array.isArray(selData.disabledIds) ? selData.disabledIds : [],
      customTemplates: Array.isArray(custData.templates) ? custData.templates : [],
      overrides: docsData.overrides && typeof docsData.overrides === "object" ? docsData.overrides : {},
    };
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAll();
      setDisabledIds(data.disabledIds);
      setCustomTemplates(data.customTemplates);
      setOverrides(data.overrides);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load templates.");
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    let active = true;
    fetchAll()
      .then((data) => {
        if (!active) return;
        setDisabledIds(data.disabledIds);
        setCustomTemplates(data.customTemplates);
        setOverrides(data.overrides);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load templates.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  const allTemplates = useMemo<ResolvedTemplate[]>(() => {
    const disabledSet = new Set(disabledIds);

    const systemResolved: ResolvedTemplate[] = SYSTEM_TEMPLATES.map((sys) => {
      const ov = overrides[sys.id];
      return {
        ...sys,
        doc: ov?.doc ?? sys.doc,
        enabled: !disabledSet.has(sys.id),
        hasOverride: Boolean(ov),
        updatedAt: ov?.updatedAt,
      };
    });

    const customResolved: ResolvedTemplate[] = customTemplates.map((cust) => {
      const ov = overrides[cust.id];
      return {
        id: cust.id,
        name: cust.name,
        short: cust.short || "",
        category: cust.category,
        kind: cust.kind,
        isSystem: false,
        doc: ov?.doc ?? cust.doc,
        enabled: !disabledSet.has(cust.id),
        hasOverride: Boolean(ov),
        updatedAt: ov?.updatedAt ?? cust.updatedAt,
      };
    });

    return [...systemResolved, ...customResolved];
  }, [customTemplates, disabledIds, overrides]);

  const templates = useMemo(() => {
    return allTemplates.filter((t) => {
      if (category && t.category !== category) return false;
      if (!includeDisabled && !t.enabled) return false;
      return true;
    });
  }, [allTemplates, category, includeDisabled]);

  const getTemplateDoc = useCallback(
    (id: string): TemplateDoc | null => {
      const found = allTemplates.find((t) => t.id === id);
      return found ? found.doc : null;
    },
    [allTemplates]
  );

  const renderPreview = useCallback(
    (id: string, liveData?: Record<string, string>): string => {
      const found = allTemplates.find((t) => t.id === id);
      if (!found) return "";
      return buildTemplateDocumentHtml(found, liveData);
    },
    [allTemplates]
  );

  return {
    templates,
    allTemplates,
    disabledIds,
    loading,
    error,
    reload,
    setDisabledIds,
    setCustomTemplates,
    setOverrides,
    getTemplateDoc,
    renderPreview,
  };
}
