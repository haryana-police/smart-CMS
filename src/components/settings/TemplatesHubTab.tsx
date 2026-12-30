"use client";

import React, { useMemo, useState } from "react";
import {
  Plus,
  Search,
  Eye,
  Pencil,
  Copy,
  Trash2,
  Power,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  FileText,
  Scale,
  Receipt,
  ClipboardCheck,
  RotateCcw,
  FileBarChart,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useModuleTemplates } from "@/hooks/useModuleTemplates";
import {
  CATEGORY_BUTTONS,
  CATEGORY_MAP,
  KIND_ACCENT,
  KIND_LABEL,
  createStarterTemplateDoc,
} from "@/lib/templates/registry";
import type {
  ResolvedTemplate,
  TemplateCategory,
  TemplateDoc,
  TemplateKind,
} from "@/lib/templates/types";
import TemplateDesigner from "./TemplateDesigner";
import TemplatePreviewModal from "./TemplatePreviewModal";

const ICON_MAP = {
  BookOpen,
  FileText,
  Search,
  Scale,
  Receipt,
  ClipboardCheck,
  FileBarChart,
};

type StatusFilter = "all" | "active" | "disabled";
type SortBy = "name" | "category" | "status";

export default function TemplatesHubTab() {
  const {
    allTemplates,
    disabledIds,
    loading,
    error,
    reload,
    setDisabledIds,
    setCustomTemplates,
    setOverrides,
  } = useModuleTemplates(undefined, { includeDisabled: true });

  const [categoryFilter, setCategoryFilter] = useState<TemplateCategory | "all">("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("category");
  const [searchQuery, setSearchQuery] = useState("");

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<ResolvedTemplate | null>(null);
  const [editingState, setEditingState] = useState<{
    template: ResolvedTemplate;
    isNew: boolean;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ResolvedTemplate | null>(null);

  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const showToast = (kind: "success" | "error", text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  useEscapeKey(Boolean(deleteTarget), () => setDeleteTarget(null));
  useEscapeKey(createMenuOpen, () => setCreateMenuOpen(false));

  const counts = useMemo(() => {
    const byCat: Record<string, number> = {};
    for (const c of CATEGORY_BUTTONS) byCat[c.key] = 0;
    let active = 0;
    for (const t of allTemplates) {
      byCat[t.category] = (byCat[t.category] || 0) + 1;
      if (t.enabled) active += 1;
    }
    return { total: allTemplates.length, active, byCat };
  }, [allTemplates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allTemplates.filter((t) => {
      if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
      if (statusFilter === "active" && !t.enabled) return false;
      if (statusFilter === "disabled" && t.enabled) return false;
      if (q) {
        const catLabel = CATEGORY_MAP[t.category]?.label.toLowerCase() || "";
        const match =
          t.name.toLowerCase().includes(q) ||
          t.short.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          catLabel.includes(q);
        if (!match) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "status") return Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name);
      return a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
    });
    return list;
  }, [allTemplates, categoryFilter, searchQuery, sortBy, statusFilter]);

  const handleToggleActive = async (tpl: ResolvedTemplate) => {
    if (togglingId) return;
    const prevDisabled = disabledIds;
    const nextDisabled = tpl.enabled
      ? Array.from(new Set([...disabledIds, tpl.id]))
      : disabledIds.filter((id) => id !== tpl.id);

    setTogglingId(tpl.id);
    setDisabledIds(nextDisabled);

    try {
      const res = await fetch("/api/templates/selection", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ disabledIds: nextDisabled }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to update template status.");
      }
      showToast(
        "success",
        `"${tpl.name}" is now ${tpl.enabled ? "Disabled" : "Active"} globally.`
      );
    } catch (err) {
      setDisabledIds(prevDisabled);
      showToast("error", err instanceof Error ? err.message : "Failed to update template status.");
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreateFromStarter = (category: TemplateCategory) => {
    setCreateMenuOpen(false);
    const meta = CATEGORY_MAP[category];
    const starter: ResolvedTemplate = {
      id: "",
      name: `New ${meta.shortLabel} Template`,
      short: `Custom ${meta.label} format`,
      category,
      kind: meta.defaultKind,
      isSystem: false,
      enabled: true,
      hasOverride: false,
      doc: createStarterTemplateDoc(category),
    };
    setEditingState({ template: starter, isNew: true });
  };

  const handleDuplicate = async (tpl: ResolvedTemplate) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/templates/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${tpl.name} (Copy)`,
          short: tpl.short,
          category: tpl.category,
          kind: tpl.kind,
          doc: tpl.doc,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.template) {
        throw new Error(data.error || "Failed to duplicate template.");
      }
      setCustomTemplates((prev) => [data.template, ...prev]);
      showToast("success", `Duplicated "${tpl.name}" as custom template.`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Duplicate failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDesigner = async (payload: {
    id: string;
    name: string;
    short: string;
    category: TemplateCategory;
    kind: TemplateKind;
    doc: TemplateDoc;
    isNew: boolean;
    isSystem: boolean;
  }) => {
    setSaving(true);
    try {
      if (payload.isNew) {
        const res = await fetch("/api/templates/custom", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: payload.name,
            short: payload.short,
            category: payload.category,
            kind: payload.kind,
            doc: payload.doc,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.template) {
          throw new Error(data.error || "Failed to create template.");
        }
        setCustomTemplates((prev) => [data.template, ...prev]);
        showToast("success", `Created "${payload.name}".`);
        setEditingState(null);
      } else {
        const res = await fetch(`/api/templates/docs/${encodeURIComponent(payload.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            doc: payload.doc,
            name: payload.name,
            short: payload.short,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to save template changes.");
        }
        if (payload.isSystem) {
          setOverrides((prev) => ({
            ...prev,
            [payload.id]: { doc: payload.doc, updatedAt: data.updatedAt },
          }));
        } else {
          setCustomTemplates((prev) =>
            prev.map((c) =>
              c.id === payload.id
                ? { ...c, name: payload.name, short: payload.short, doc: payload.doc }
                : c
            )
          );
        }
        showToast("success", `Saved changes to "${payload.name}".`);
        setEditingState(null);
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsCopy = async (payload: {
    name: string;
    short: string;
    category: TemplateCategory;
    kind: TemplateKind;
    doc: TemplateDoc;
  }) => {
    setSaving(true);
    try {
      const res = await fetch("/api/templates/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.template) {
        throw new Error(data.error || "Failed to save copy.");
      }
      setCustomTemplates((prev) => [data.template, ...prev]);
      showToast("success", `Saved copy "${payload.name}".`);
      setEditingState(null);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Save as copy failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefault = async (templateId: string) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/templates/docs/${encodeURIComponent(templateId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to reset template.");
      }
      setOverrides((prev) => {
        const next = { ...prev };
        delete next[templateId];
        return next;
      });
      showToast("success", "Restored template to system default.");
      setEditingState(null);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Reset failed.");
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setSaving(true);
    try {
      const res = await fetch(`/api/templates/custom/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete template.");
      }
      setCustomTemplates((prev) => prev.filter((c) => c.id !== target.id));
      setDisabledIds((prev) => prev.filter((id) => id !== target.id));
      setDeleteTarget(null);
      showToast("success", `Deleted custom template "${target.name}".`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setSaving(false);
    }
  };

  if (editingState) {
    return (
      <div className="space-y-3">
        {toast && (
          <div
            role="status"
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              toast.kind === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
            }`}
          >
            {toast.kind === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        )}
        <TemplateDesigner
          initialTemplate={editingState.template}
          isNew={editingState.isNew}
          saving={saving}
          onBack={() => setEditingState(null)}
          onSave={handleSaveDesigner}
          onSaveAsCopy={handleSaveAsCopy}
          onResetToDefault={handleResetToDefault}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div
          role="status"
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            toast.kind === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {toast.kind === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header & + Create Template */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-2xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
              Templates Hub (Global)
            </h2>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {counts.active} / {counts.total} Active
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
              Dev Admin Only
            </span>
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Centralized document &amp; print template manager across all CMS modules. Global enable/disable &amp; layout edits apply across all stations.
          </p>
        </div>

        <div className="relative shrink-0">
          <Button
            type="button"
            size="sm"
            onClick={() => setCreateMenuOpen((o) => !o)}
            className="bg-[#0b192c] hover:bg-slate-900 text-white text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Template</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </Button>

          {createMenuOpen && (
            <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl border border-slate-200 shadow-xl z-30 py-1.5">
              <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Choose Module Blueprint
              </div>
              {CATEGORY_BUTTONS.map((cat) => {
                const Icon = ICON_MAP[cat.iconName];
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => handleCreateFromStarter(cat.key)}
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 flex items-center gap-2.5 text-xs cursor-pointer"
                  >
                    <Icon className="w-4 h-4 shrink-0" style={{ color: cat.accentHex }} />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{cat.label}</div>
                      <div className="text-[10px] text-slate-500 truncate">
                        {KIND_LABEL[cat.defaultKind]}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Category Pills + Search + Status + Sort */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              categoryFilter === "all"
                ? "bg-[#0b192c] text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            All ({counts.total})
          </button>
          {CATEGORY_BUTTONS.map((cat) => {
            const Icon = ICON_MAP[cat.iconName];
            const active = categoryFilter === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setCategoryFilter(cat.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#0b192c] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{cat.shortLabel}</span>
                <span className={`text-[10px] px-1.5 rounded-full ${active ? "bg-white/20" : "bg-white"}`}>
                  {counts.byCat[cat.key] || 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates by name, description, or module..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-700"
              aria-label="Filter by status"
            >
              <option value="all">Status: All</option>
              <option value="active">Active Only</option>
              <option value="disabled">Disabled Only</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold text-slate-700"
              aria-label="Sort templates"
            >
              <option value="category">Sort: Category</option>
              <option value="name">Sort: Name</option>
              <option value="status">Sort: Status</option>
            </select>
          </div>
        </div>
      </div>

      {/* Cards Grid */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-2">
          <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600">Loading Templates Hub…</p>
        </div>
      ) : error ? (
        <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-6 text-center space-y-3">
          <p className="text-xs font-bold text-red-800">{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void reload()} className="gap-1.5 text-xs cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </Button>
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-xs text-slate-500">
          No templates match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTemplates.map((tpl) => {
            const cat = CATEGORY_MAP[tpl.category];
            return (
              <div
                key={tpl.id}
                className={`bg-white rounded-xl border shadow-2xs overflow-hidden flex flex-col transition-opacity ${
                  tpl.enabled ? "border-slate-200" : "border-slate-200 opacity-75"
                }`}
              >
                <div className={`h-1.5 w-full ${cat?.stripClass || "bg-slate-600"}`} />
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${cat?.badgeClass}`}>
                          {cat?.shortLabel}
                        </span>
                        <span className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${KIND_ACCENT[tpl.kind]}`}>
                          {KIND_LABEL[tpl.kind]}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            tpl.isSystem
                              ? "bg-slate-100 text-slate-700"
                              : "bg-indigo-100 text-indigo-800"
                          }`}
                        >
                          {tpl.isSystem ? "System" : "Custom"}
                        </span>
                        {tpl.hasOverride && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800">
                            Customized
                          </span>
                        )}
                      </div>

                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          tpl.enabled
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {tpl.enabled ? "Active" : "Disabled"}
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-slate-900 leading-snug">{tpl.name}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2">{tpl.short}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewTemplate(tpl)}
                        className="h-7 px-2 text-[11px] gap-1 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingState({ template: tpl, isNew: false })}
                        className="h-7 px-2 text-[11px] gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={saving}
                        onClick={() => void handleDuplicate(tpl)}
                        className="h-7 px-2 text-[11px] gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Duplicate</span>
                      </Button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={togglingId === tpl.id}
                        onClick={() => void handleToggleActive(tpl)}
                        title={tpl.enabled ? "Disable template globally" : "Enable template globally"}
                        className={`h-7 px-2 rounded-md border text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          tpl.enabled
                            ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                            : "border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{tpl.enabled ? "On" : "Off"}</span>
                      </button>

                      {!tpl.isSystem && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tpl)}
                          title="Delete custom template"
                          className="h-7 w-7 rounded-md border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 inline-flex items-center justify-center cursor-pointer"
                          aria-label={`Delete ${tpl.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TemplatePreviewModal
        template={previewTemplate}
        onClose={() => setPreviewTemplate(null)}
      />

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="font-bold text-sm text-slate-900">Delete Custom Template?</h4>
            <p className="text-xs text-slate-600">
              Are you sure you want to permanently delete <strong>{deleteTarget.name}</strong>? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDeleteTarget(null)}
                className="text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => void handleConfirmDelete()}
                className="bg-red-600 hover:bg-red-700 text-white text-xs cursor-pointer"
              >
                {saving ? "Deleting..." : "Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
