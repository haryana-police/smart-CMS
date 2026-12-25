"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  List,
  Network,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { HierarchyTreeNode } from "@/types/adminMaster";
import {
  HRMS_HEAD_OF_OFFICE_ROLE,
  resolveHrmsWorkMode,
} from "@/lib/hrmsSchema";

interface HrmsHierarchyViewerProps {
  hierarchy: HierarchyTreeNode[];
  onEditNode?: (node: HierarchyTreeNode) => void;
}

type FlatNode = {
  node: HierarchyTreeNode;
  path: string[];
  parentId: string | null;
};

function flattenTree(
  nodes: HierarchyTreeNode[],
  parentPath: string[] = [],
  parentId: string | null = null,
): FlatNode[] {
  const out: FlatNode[] = [];
  for (const node of nodes) {
    const path = [...parentPath, node.name];
    out.push({ node, path, parentId });
    if (node.children?.length) {
      out.push(...flattenTree(node.children, path, node.id));
    }
  }
  return out;
}

function collectMatchingAncestorIds(
  nodes: HierarchyTreeNode[],
  query: string,
  ancestors: string[] = [],
  matched = new Set<string>(),
): Set<string> {
  const q = query.trim().toLowerCase();
  if (!q) return matched;
  for (const node of nodes) {
    const selfMatch =
      node.name.toLowerCase().includes(q) ||
      (node.code || "").toLowerCase().includes(q) ||
      (node.type || "").toLowerCase().includes(q);
    if (selfMatch) {
      for (const a of ancestors) matched.add(a);
    }
    if (node.children?.length) {
      collectMatchingAncestorIds(node.children, q, [...ancestors, node.id], matched);
    }
  }
  return matched;
}

function filterTree(nodes: HierarchyTreeNode[], query: string): HierarchyTreeNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  const out: HierarchyTreeNode[] = [];
  for (const node of nodes) {
    const selfMatch =
      node.name.toLowerCase().includes(q) ||
      (node.code || "").toLowerCase().includes(q) ||
      (node.type || "").toLowerCase().includes(q);
    const filteredChildren = node.children?.length ? filterTree(node.children, q) : [];
    if (selfMatch || filteredChildren.length > 0) {
      out.push({
        ...node,
        children: selfMatch && filteredChildren.length === 0 ? node.children : filteredChildren,
      });
    }
  }
  return out;
}

function isGroupNode(node: HierarchyTreeNode): boolean {
  const t = String(node.type || "").toUpperCase();
  return (
    t === "GROUP" ||
    t.includes("GROUP") ||
    /^(special staffs|police stations|traffic|court|branches|ranges|commissionerates)/i.test(node.name)
  );
}

function nodeBadges(node: HierarchyTreeNode): Array<{ label: string; className: string }> {
  const t = String(node.type || "").toUpperCase();
  const n = node.name.toLowerCase();
  const badges: Array<{ label: string; className: string }> = [];

  if (t === "DISTRICT") {
    badges.push({ label: "CORE", className: "bg-amber-100/90 text-amber-800 border border-amber-200/80" });
    badges.push({ label: "Office", className: "bg-blue-50 text-blue-700 border border-blue-200/80" });
  } else if (
    /^court$/i.test(node.name) ||
    /^dpo\b/i.test(node.name) ||
    /^go staffs?\b/i.test(node.name) ||
    t === "OFFICE" ||
    t === "DPO"
  ) {
    badges.push({ label: "Office", className: "bg-blue-50 text-blue-700 border border-blue-200/80" });
  } else if (/\bpolice\s*lines?\b/i.test(n)) {
    badges.push({ label: "DEFAULT", className: "bg-emerald-50 text-emerald-700 border border-emerald-200/80" });
  }

  return badges;
}

/**
 * Groups and sorts every District node's children into the exact HRMS layout:
 *   1. Special Staffs <District>   (italic group)
 *   2. Police Stations             (italic group)
 *   3. Traffic                     (italic group)
 *   4. Court [Office]              (italic group)
 *   5. DPO <District> [Office]     (expandable office node)
 *   6. GO Staffs <District> [Office]
 *   7. Gunmen <District>
 *   8. Standing Guard <District>
 *   9. Police Lines <District> [DEFAULT]
 */
function organizeDistrictChildren(node: HierarchyTreeNode): HierarchyTreeNode {
  const children = (node.children || []).map(organizeDistrictChildren);
  const upperType = String(node.type || "").toUpperCase();
  const isDistrictLike = upperType === "DISTRICT" || (upperType === "COMMISSIONERATE" && children.some((c) => String(c.type || "").toUpperCase() === "POLICE_STATION"));
  if (!isDistrictLike || children.length === 0) {
    return { ...node, children };
  }

  const distLabel = node.name.replace(/\s+(district|commissionerate)$/i, "").trim();

  // Flatten one level of existing generic wrappers (e.g. "Police Stations", "Specialized Units")
  const flatItems: HierarchyTreeNode[] = [];
  for (const ch of children) {
    const t = String(ch.type || "").toUpperCase();
    const isGenericWrapper =
      t === "GROUP" ||
      /^(police stations|offices|administrative offices|specialized units|special units|units)$/i.test(ch.name);
    if (isGenericWrapper && ch.children?.length) {
      flatItems.push(...ch.children);
    } else {
      flatItems.push(ch);
    }
  }

  const specialStaff: HierarchyTreeNode[] = [];
  const policeStations: HierarchyTreeNode[] = [];
  const traffic: HierarchyTreeNode[] = [];
  const court: HierarchyTreeNode[] = [];
  const dpo: HierarchyTreeNode[] = [];
  const goStaff: HierarchyTreeNode[] = [];
  const gunmen: HierarchyTreeNode[] = [];
  const standingGuard: HierarchyTreeNode[] = [];
  const policeLines: HierarchyTreeNode[] = [];
  const others: HierarchyTreeNode[] = [];

  for (const item of flatItems) {
    const t = String(item.type || "").toLowerCase();
    const n = item.name.toLowerCase();

    if (t === "police_station" || t === "station" || /^ps\b|police station/i.test(n)) {
      policeStations.push(item);
    } else if (t === "traffic" || /\btraffic\b/.test(n)) {
      traffic.push(item);
    } else if (t === "court" || /\b(court|ddp office|summon staff|prisoner escort|dfmd)\b/.test(n)) {
      court.push(item);
    } else if (/\bgo staffs?\b/.test(n) || t === "go_staffs") {
      goStaff.push(item);
    } else if (/\bgunm[ae]n\b/.test(n) || t === "gunmen") {
      gunmen.push(item);
    } else if (/\bstanding\s*guard\b/.test(n) || t === "standing_guard") {
      standingGuard.push(item);
    } else if (/\bpolice\s*lines?\b/.test(n) || t === "police_line") {
      policeLines.push(item);
    } else if (
      t === "special_staff" ||
      t === "cia" ||
      /\b(cia|abvt|aec|anc|eow|sdu|cow protection|missing person|po staff|special staff)\b/.test(n)
    ) {
      specialStaff.push(item);
    } else if (
      t === "dpo" ||
      t === "office" ||
      /\b(dpo|branch|sp office|dsp|asp|sdpo|office|cell|accounts|arms licence|camp office|caretaker|cctv|complaint|reader|rti|welfare|mt |wireless|cyber cell|steno|english|legal|audit|records|security|research|licensing|feedback|diary|dispatch|challan|malkhana)\b/.test(n)
    ) {
      dpo.push(item);
    } else {
      others.push(item);
    }
  }

  const byName = (a: HierarchyTreeNode, b: HierarchyTreeNode) => a.name.localeCompare(b.name);
  const grouped: HierarchyTreeNode[] = [];

  if (specialStaff.length > 0) {
    grouped.push({
      id: `${node.id}__grp_special`,
      name: `Special Staffs ${distLabel}`,
      code: `${node.code || distLabel}-SPECIAL`,
      type: "WING",
      status: "ACTIVE",
      children: specialStaff.sort(byName),
    });
  }
  if (policeStations.length > 0) {
    grouped.push({
      id: `${node.id}__grp_ps`,
      name: "Police Stations",
      code: `${node.code || distLabel}-PS`,
      type: "WING",
      status: "ACTIVE",
      children: policeStations.sort(byName),
    });
  }
  if (traffic.length > 0) {
    grouped.push({
      id: `${node.id}__grp_traffic`,
      name: "Traffic",
      code: `${node.code || distLabel}-TRAFFIC`,
      type: "WING",
      status: "ACTIVE",
      children: traffic.sort(byName),
    });
  }
  if (court.length > 0) {
    grouped.push({
      id: `${node.id}__grp_court`,
      name: "Court",
      code: `${node.code || distLabel}-COURT`,
      type: "WING",
      status: "ACTIVE",
      children: court.sort(byName),
    });
  }
  if (dpo.length > 0) {
    grouped.push({
      id: `${node.id}__grp_dpo`,
      name: `DPO ${distLabel}`,
      code: `${node.code || distLabel}-DPO`,
      type: "OFFICE",
      status: "ACTIVE",
      children: dpo.sort(byName),
    });
  }

  // Direct standalone district units in exact HRMS order
  for (const item of goStaff.sort(byName)) grouped.push(item);
  if (goStaff.length === 0) {
    grouped.push({
      id: `${node.id}__std_go`,
      name: `GO Staffs ${distLabel}`,
      code: `${node.code || distLabel}-GO`,
      type: "OFFICE",
      status: "ACTIVE",
      children: [],
    });
  }
  for (const item of gunmen.sort(byName)) grouped.push(item);
  for (const item of standingGuard.sort(byName)) grouped.push(item);
  for (const item of policeLines.sort(byName)) grouped.push(item);
  for (const item of others.sort(byName)) grouped.push(item);

  return { ...node, children: grouped };
}

function headRoleFor(type?: string | null): string {
  const key = String(type || "").toUpperCase();
  return HRMS_HEAD_OF_OFFICE_ROLE[key] || "Incharge";
}

export function HrmsHierarchyViewer({ hierarchy, onEditNode }: HrmsHierarchyViewerProps) {
  const organizedHierarchy = useMemo(
    () => hierarchy.map(organizeDistrictChildren),
    [hierarchy],
  );

  const [viewMode, setViewMode] = useState<"list" | "graph">("list");
  const [search, setSearch] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const init = new Set<string>();
    const walk = (list: HierarchyTreeNode[], depth: number) => {
      for (const n of list) {
        if (depth < 3) init.add(n.id);
        if (n.children?.length && depth < 2) walk(n.children, depth + 1);
      }
    };
    walk(hierarchy.map(organizeDistrictChildren), 0);
    return init;
  });

  const flatIndex = useMemo(() => {
    const list = flattenTree(organizedHierarchy);
    return new Map(list.map((entry) => [entry.node.id, entry]));
  }, [organizedHierarchy]);

  const filteredHierarchy = useMemo(
    () => filterTree(organizedHierarchy, search),
    [organizedHierarchy, search],
  );

  const effectiveExpanded = useMemo(() => {
    if (!search.trim()) return expanded;
    const auto = collectMatchingAncestorIds(organizedHierarchy, search);
    const merged = new Set(expanded);
    for (const id of auto) merged.add(id);
    return merged;
  }, [expanded, organizedHierarchy, search]);

  const expandAll = () => {
    const all = new Set<string>();
    const walk = (list: HierarchyTreeNode[]) => {
      for (const n of list) {
        if (n.children?.length) {
          all.add(n.id);
          walk(n.children);
        }
      }
    };
    walk(organizedHierarchy);
    setExpanded(all);
  };

  const collapseAll = () => {
    setExpanded(new Set());
  };

  const selectedEntry = selectedNodeId ? flatIndex.get(selectedNodeId) || null : null;

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderListNode = (node: HierarchyTreeNode, depth: number) => {
    const children = node.children || [];
    const hasChildren = children.length > 0;
    const isExpanded = effectiveExpanded.has(node.id);
    const isSelected = selectedNodeId === node.id;
    const isGroup = isGroupNode(node);

    return (
      <div key={node.id} className="select-none">
        <div
          onClick={() => setSelectedNodeId(node.id)}
          className={cn(
            "flex items-center gap-2 py-1.5 pr-3 rounded-lg cursor-pointer transition-colors text-[13px]",
            isSelected
              ? "bg-blue-50 text-[#0b192c] font-semibold ring-1 ring-blue-200"
              : "hover:bg-slate-50 text-[#0b192c]",
          )}
          style={{ paddingLeft: `${depth * 20 + 8}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(node.id);
              }}
              className="w-5 h-5 flex items-center justify-center rounded hover:bg-slate-200/70 text-slate-500 shrink-0"
              aria-label={isExpanded ? "Collapse" : "Expand"}
            >
              {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}

          {isGroup ? (
            <GitBranch className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          ) : (
            <Building2 className="w-3.5 h-3.5 text-[#1e3a8a] shrink-0" />
          )}

          <span className={cn("truncate", isGroup ? "italic text-slate-600 font-medium" : "font-medium")}>
            {node.name}
          </span>

          {nodeBadges(node).map((b) => (
            <span
              key={b.label}
              className={cn("px-1.5 py-0.5 rounded-full text-[9px] font-bold tracking-wide shrink-0", b.className)}
            >
              {b.label}
            </span>
          ))}

          {hasChildren && (
            <span className="ml-auto text-[10px] font-semibold text-slate-400 shrink-0">
              {children.length}
            </span>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div className="relative ml-[18px] border-l border-slate-200/90">
            {children.map((child) => renderListNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const renderGraphNode = (node: HierarchyTreeNode, depth: number) => {
    const children = node.children || [];
    const hasChildren = children.length > 0;
    const isExpanded = effectiveExpanded.has(node.id);
    const isSelected = selectedNodeId === node.id;

    return (
      <div key={node.id} className="flex flex-col items-center">
        <div
          onClick={() => setSelectedNodeId(node.id)}
          className={cn(
            "min-w-[168px] max-w-[210px] px-3 py-2 rounded-lg border bg-white shadow-xs cursor-pointer transition-all text-left",
            isSelected
              ? "border-[#0b192c] ring-2 ring-[#0b192c]/15 bg-blue-50/40"
              : "border-slate-200 hover:border-slate-300 hover:shadow-sm",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 truncate">
              {String(node.type || "UNIT").replace(/_/g, " ")}
            </span>
            {hasChildren && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(node.id);
                }}
                className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                {isExpanded ? "−" : `+${children.length}`}
              </button>
            )}
          </div>
          <div className="text-xs font-semibold text-[#0b192c] truncate mt-0.5">{node.name}</div>
          {node.code && <div className="text-[10px] font-mono text-slate-400 truncate">{node.code}</div>}
        </div>

        {hasChildren && isExpanded && (
          <div className="flex flex-col items-center">
            <div className="w-px h-5 bg-slate-300" />
            <div className="flex items-start gap-4 border-t border-slate-300 pt-4 px-2">
              {children.map((child) => renderGraphNode(child, depth + 1))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* HRMS-style Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs px-3 py-2.5 flex flex-wrap items-center gap-3">
        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          role="tablist"
          aria-label="Switch hierarchy view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer",
              viewMode === "list"
                ? "bg-[#0b192c] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <List className="w-3.5 h-3.5" />
            List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "graph"}
            onClick={() => setViewMode("graph")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer",
              viewMode === "graph"
                ? "bg-[#0b192c] text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            <Network className="w-3.5 h-3.5" />
            Graph
          </button>
        </div>

        <div className="relative flex-1 min-w-[220px] max-w-[380px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search units, offices, zones, roles..."
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#0b192c]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <span className="text-[11px] text-slate-500 hidden sm:inline">
          ↵ type to find &amp; jump
        </span>
      </div>

      {/* HRMS-style Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 items-start">
        {/* Left: List or Graph Canvas */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-4 max-h-[640px] overflow-auto space-y-3">
          {viewMode === "list" && (
            <div className="flex items-center gap-2 pb-1">
              <button
                type="button"
                onClick={expandAll}
                className="px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-[#0b192c] hover:bg-slate-50 transition cursor-pointer"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={collapseAll}
                className="px-3 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-[#0b192c] hover:bg-slate-50 transition cursor-pointer"
              >
                Collapse All
              </button>
            </div>
          )}
          {filteredHierarchy.length === 0 ? (
            <div className="py-16 text-center text-xs text-slate-500">
              No matching units found for &ldquo;{search}&rdquo;.
            </div>
          ) : viewMode === "list" ? (
            <div className="space-y-0.5">
              {filteredHierarchy.map((root) => renderListNode(root, 0))}
            </div>
          ) : (
            <div className="min-w-max py-4 flex flex-col items-center gap-6">
              {filteredHierarchy.map((root) => renderGraphNode(root, 0))}
            </div>
          )}
        </div>

        {/* Right: Node Detail Panel */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5 sticky top-4">
          {!selectedEntry ? (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-[#0b192c] font-serif">Select a node</h3>
              <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-3 text-xs text-slate-600 leading-relaxed">
                Click any unit in the list or graph to see details.
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1 border-b border-slate-100 pb-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {selectedEntry.path.slice(0, -1).join(" › ") || "Root"}
                </div>
                <h3 className="text-base font-bold text-[#0b192c] leading-snug">
                  {selectedEntry.node.name}
                </h3>
                {selectedEntry.node.code && (
                  <div className="text-[11px] font-mono text-slate-500">{selectedEntry.node.code}</div>
                )}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Unit Type</span>
                  <span className="font-semibold text-slate-800 uppercase text-[10px] px-2 py-0.5 rounded bg-slate-100">
                    {String(selectedEntry.node.type || "UNIT").replace(/_/g, " ")}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Head of Office</span>
                  <span className="font-mono font-bold text-slate-800">
                    {headRoleFor(selectedEntry.node.type)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Work Mode</span>
                  <span
                    className={cn(
                      "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                      resolveHrmsWorkMode(selectedEntry.node.type) === "field"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-blue-100 text-blue-800",
                    )}
                  >
                    {resolveHrmsWorkMode(selectedEntry.node.type)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-slate-500">Child Units</span>
                  <span className="font-bold text-slate-800">
                    {selectedEntry.node.children?.length || 0}
                  </span>
                </div>
                {typeof selectedEntry.node.status === "string" && (
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-500">Status</span>
                    <span className="font-bold text-emerald-700 text-[10px] uppercase px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200">
                      {selectedEntry.node.status}
                    </span>
                  </div>
                )}
              </div>

              {onEditNode && (
                <button
                  type="button"
                  onClick={() => onEditNode(selectedEntry.node)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0b192c] text-white text-xs font-semibold hover:bg-[#162d4c] transition cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit / Manage Unit
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
