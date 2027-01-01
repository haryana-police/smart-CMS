"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Sparkles,
  Bot,
  KeyRound,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Save,
  X,
  PlugZap,
  Server,
  Edit3,
  Layers,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Mic,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DEVELOPER_ADMIN_ID } from "@/lib/developerAdmin";
import { cn } from "@/lib/utils";

type ApiProtocol = "openai_chat" | "gemini_native" | "anthropic_messages";

type ReasoningLevelName = "low" | "medium" | "high" | "xhigh" | "max" | "off" | "minimal";

interface ReasoningLevelItem {
  level: ReasoningLevelName;
  apiValue: string;
}

interface ModelMetaItem {
  displayName?: string;
  contextWindow?: string;
  maxOutputTokens?: string;
  inputTypes?: Array<"text" | "image">;
  reasoningEnabled?: boolean;
  reasoningLevels?: ReasoningLevelItem[];
}

interface EditableModelEntry {
  uid: string;
  id: string;
  displayName: string;
  contextWindow: string;
  maxOutputTokens: string;
  inputTypes: Array<"text" | "image">;
  reasoningEnabled: boolean;
  reasoningLevels: ReasoningLevelItem[];
  expanded: boolean;
}

const DEFAULT_REASONING_LEVELS: ReasoningLevelItem[] = [
  { level: "low", apiValue: "low" },
  { level: "medium", apiValue: "medium" },
  { level: "high", apiValue: "high" },
  { level: "xhigh", apiValue: "xhigh" },
  { level: "max", apiValue: "max" },
  { level: "off", apiValue: "" },
  { level: "minimal", apiValue: "minimal" },
];

const REASONING_LEVEL_OPTIONS: ReasoningLevelName[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "off",
  "minimal",
];

function createEditableModel(id = "", meta?: ModelMetaItem, expanded = false): EditableModelEntry {
  return {
    uid: `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    id,
    displayName: meta?.displayName || "",
    contextWindow: meta?.contextWindow || "1M",
    maxOutputTokens: meta?.maxOutputTokens || "128K",
    inputTypes: meta?.inputTypes?.length ? [...meta.inputTypes] : ["text"],
    reasoningEnabled: Boolean(meta?.reasoningEnabled),
    reasoningLevels: meta?.reasoningLevels?.length
      ? meta.reasoningLevels.map((l) => ({ ...l }))
      : DEFAULT_REASONING_LEVELS.map((l) => ({ ...l })),
    expanded,
  };
}

interface ProviderItem {
  id: string;
  displayName: string;
  mode: "preset" | "custom";
  protocol: ApiProtocol;
  baseUrl: string;
  envKeyName?: string | null;
  hasKey: boolean;
  keySource: "env" | "none";
  apiKeyHint: string | null;
  models: string[];
  modelMeta?: Record<string, ModelMetaItem>;
  enabled: boolean;
}

interface PresetItem {
  id: string;
  displayName: string;
  protocol: ApiProtocol;
  baseUrl: string;
  defaultModels: string[];
  envKeyName?: string;
}

interface FeatureMeta {
  id: string;
  label: string;
  group: string;
  description: string;
  defaultEngine: "openrouter" | "gemini";
  defaultModel: string;
  routeHint: string;
}

interface FeatureBinding {
  providerId: string;
  model: string;
  fallbackModels?: string[];
  enabled: boolean;
}

interface EnvStatus {
  hasGeminiEnv: boolean;
  hasOpenRouterEnv: boolean;
  hasOpenAiEnv: boolean;
  hasAnthropicEnv: boolean;
  geminiModelEnv: string;
  dictationModelEnv: string;
  crimeGptModelEnv: string;
  externalAiAllowed: boolean;
}

interface ConfigPayload {
  providers: ProviderItem[];
  hiddenPresets?: string[];
  presets: PresetItem[];
  catalog: FeatureMeta[];
  crimeGpt: {
    providerId: string;
    defaultModel: string;
    fallbackModels: string[];
    enabled: boolean;
  };
  analysis?: {
    providerId: string;
    model: string;
    enabled: boolean;
  };
  speechToText?: {
    engine: "gemini" | "whisper";
    providerId: string;
    model: string;
    fallbackToWhisper: boolean;
    enabled: boolean;
  };
  features: Record<string, FeatureBinding>;
  envStatus: EnvStatus;
  updatedAt: string;
  updatedBy: string | null;
}

const PROTOCOL_LABELS: Record<ApiProtocol, string> = {
  openai_chat: "OpenAI Chat Completions",
  gemini_native: "Gemini Native",
  anthropic_messages: "Anthropic Messages",
};

const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9-]{1,48}$/;

function AiFeaturesWorkspace() {
  const { sessionUser, isViewAs } = useAuth();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "other" ? "other" : "crimegpt";

  const isStrictDeveloperAdmin = sessionUser?.id === DEVELOPER_ADMIN_ID && !isViewAs;

  const [activeTab, setActiveTab] = useState<"crimegpt" | "other">(initialTab);
  const [config, setConfig] = useState<ConfigPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // CrimeGPT draft state
  const [cgProviderId, setCgProviderId] = useState("openrouter");
  const [cgModel, setCgModel] = useState("z-ai/glm-5.3-flashx-legal");
  const [cgFallbacks, setCgFallbacks] = useState("deepseek/deepseek-v4.1-flash-1214");
  const [cgEnabled, setCgEnabled] = useState(true);
  const [cgTesting, setCgTesting] = useState(false);

  // Other AI Features (Simplified: 1 Analysis card + 1 Speech to Text card)
  const [anProviderId, setAnProviderId] = useState("gemini");
  const [anModel, setAnModel] = useState("gemini-3.8-flash");
  const [anEnabled, setAnEnabled] = useState(true);

  const [sttEngine, setSttEngine] = useState<"gemini" | "whisper">("gemini");
  const [sttProviderId, setSttProviderId] = useState("gemini");
  const [sttModel, setSttModel] = useState("gemini-3.5-flash-lite");
  const [sttFallbackWhisper, setSttFallbackWhisper] = useState(true);
  const [sttEnabled, setSttEnabled] = useState(true);

  // Provider Modal state (matching Custom model API screenshot)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<"preset" | "custom">("custom");
  const [formProviderId, setFormProviderId] = useState("");
  const [formDisplayName, setFormDisplayName] = useState("");
  const [formProtocol, setFormProtocol] = useState<ApiProtocol>("openai_chat");
  const [formBaseUrl, setFormBaseUrl] = useState("");
  const [formEnvKeyName, setFormEnvKeyName] = useState("");
  const [formApiKey, setFormApiKey] = useState("");
  const [formModels, setFormModels] = useState<EditableModelEntry[]>([]);
  const [formEnabled, setFormEnabled] = useState(true);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const applyConfig = useCallback((data: ConfigPayload) => {
    setConfig(data);
    setCgProviderId(data.crimeGpt.providerId || "openrouter");
    setCgModel(data.crimeGpt.defaultModel || "z-ai/glm-5.3-flashx-legal");
    setCgFallbacks((data.crimeGpt.fallbackModels || []).join(", "));
    setCgEnabled(data.crimeGpt.enabled !== false);

    setAnProviderId(data.analysis?.providerId || "gemini");
    setAnModel(data.analysis?.model || data.envStatus.geminiModelEnv || "gemini-3.8-flash");
    setAnEnabled(data.analysis ? data.analysis.enabled !== false : true);

    setSttEngine(data.speechToText?.engine === "whisper" ? "whisper" : "gemini");
    setSttProviderId(data.speechToText?.providerId || "gemini");
    setSttModel(data.speechToText?.model || data.envStatus.dictationModelEnv || "gemini-3.5-flash-lite");
    setSttFallbackWhisper(data.speechToText ? data.speechToText.fallbackToWhisper !== false : true);
    setSttEnabled(data.speechToText ? data.speechToText.enabled !== false : true);
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/ai-features", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to load AI settings.");
      applyConfig(data as ConfigPayload);
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load AI configuration.",
      });
    } finally {
      setLoading(false);
    }
  }, [applyConfig]);

  useEffect(() => {
    if (isStrictDeveloperAdmin) {
      loadConfig();
    } else {
      setLoading(false);
    }
  }, [isStrictDeveloperAdmin, loadConfig]);

  // Combined provider options (DB saved + built-in presets not overridden or hidden)
  const allProviderOptions = useMemo(() => {
    if (!config) return [];
    const hidden = new Set(config.hiddenPresets || []);
    const map = new Map<string, ProviderItem>();
    for (const preset of config.presets) {
      if (hidden.has(preset.id)) continue;
      const envHasKey =
        (preset.id === "openrouter" && config.envStatus.hasOpenRouterEnv) ||
        (preset.id === "gemini" && config.envStatus.hasGeminiEnv) ||
        (preset.id === "openai" && config.envStatus.hasOpenAiEnv) ||
        (preset.id === "anthropic" && config.envStatus.hasAnthropicEnv);
      map.set(preset.id, {
        id: preset.id,
        displayName: preset.displayName,
        mode: "preset",
        protocol: preset.protocol,
        baseUrl: preset.baseUrl,
        hasKey: envHasKey,
        envKeyName: preset.envKeyName || null,
        keySource: envHasKey ? "env" : "none",
        apiKeyHint: envHasKey
          ? `From VM .env (${preset.envKeyName})`
          : preset.envKeyName
            ? `Missing in VM .env (${preset.envKeyName})`
            : null,
        models: preset.defaultModels,
        enabled: true,
      });
    }
    for (const saved of config.providers) {
      map.set(saved.id, saved);
    }
    return Array.from(map.values());
  }, [config]);

  const groupedOtherFeatures = useMemo(() => {
    if (!config) return [];
    const groups = new Map<string, FeatureMeta[]>();
    for (const feat of config.catalog) {
      if (feat.id === "crimegpt") continue;
      const list = groups.get(feat.group) || [];
      list.push(feat);
      groups.set(feat.group, list);
    }
    return Array.from(groups.entries());
  }, [config]);

  const openNewProviderModal = (mode: "preset" | "custom" = "custom", preset?: PresetItem) => {
    setEditingId(null);
    setModalMode(mode);
    setModalError(null);
    setFormBaseUrl("");
    setFormEnvKeyName("");
    setFormApiKey("");
    setFormEnabled(true);
    if (mode === "preset" && preset) {
      setFormProviderId(preset.id);
      setFormDisplayName(preset.displayName);
      setFormProtocol(preset.protocol);
      setFormBaseUrl(preset.baseUrl);
      setFormEnvKeyName(preset.envKeyName || "");
      setFormModels(preset.defaultModels.map((m) => createEditableModel(m, undefined, false)));
    } else {
      setFormProviderId("");
      setFormDisplayName("");
      setFormProtocol("openai_chat");
      setFormBaseUrl("");
      setFormEnvKeyName("");
      setFormModels([createEditableModel("", undefined, true)]);
    }
    setModalOpen(true);
  };

  const openEditProviderModal = (provider: ProviderItem) => {
    setEditingId(provider.id);
    setModalMode(provider.mode);
    setFormProviderId(provider.id);
    setFormDisplayName(provider.displayName);
    setFormProtocol(provider.protocol);
    setFormBaseUrl(provider.baseUrl);
    setFormEnvKeyName(provider.envKeyName || "");
    setFormApiKey("");
    setFormModels(
      provider.models.length > 0
        ? provider.models.map((m, i) => createEditableModel(m, provider.modelMeta?.[m], i === 0))
        : [createEditableModel("", undefined, true)]
    );
    setFormEnabled(provider.enabled);
    setModalError(null);
    setModalOpen(true);
  };

  const updateModelEntry = (uid: string, patch: Partial<EditableModelEntry>) => {
    setFormModels((prev) => prev.map((entry) => (entry.uid === uid ? { ...entry, ...patch } : entry)));
  };

  const handleRestoreModelDefaults = () => {
    const preset = config?.presets.find((p) => p.id === formProviderId);
    if (preset) {
      setFormModels(preset.defaultModels.map((m) => createEditableModel(m, undefined, false)));
    } else {
      setFormModels([createEditableModel("", undefined, true)]);
    }
  };

  const handleFetchModels = async () => {
    setModalError(null);
    if (!formBaseUrl.trim()) {
      setModalError("Enter Base URL first.");
      return;
    }
    setFetchingModels(true);
    try {
      const res = await fetch("/api/admin/ai-features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "fetch_models",
          providerId: editingId || formProviderId || undefined,
          protocol: formProtocol,
          baseUrl: formBaseUrl.trim(),
          envKeyName: formEnvKeyName.trim().toUpperCase() || undefined,
          apiKey: formApiKey.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Could not fetch models.");
      const fetched: string[] = Array.isArray(data.models) ? data.models : [];
      if (fetched.length === 0) {
        setModalError("Endpoint returned 0 models. You can add model IDs manually below.");
      } else {
        setFormModels((prev) => {
          const existingIds = new Set(prev.map((m) => m.id.trim()).filter(Boolean));
          const additions = fetched
            .slice(0, 60)
            .filter((id) => !existingIds.has(id))
            .map((id) => createEditableModel(id, undefined, false));
          return [...prev.filter((m) => m.id.trim()), ...additions];
        });
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to fetch models.");
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSaveProvider = async () => {
    setModalError(null);
    const id = formProviderId.trim().toLowerCase();
    if (!PROVIDER_ID_PATTERN.test(id)) {
      setModalError("Provider ID must start with a lowercase letter and contain only a-z, 0-9, or -.");
      return;
    }
    if (!formDisplayName.trim()) {
      setModalError("Display name is required.");
      return;
    }
    if (!formBaseUrl.trim()) {
      setModalError("Base URL is required.");
      return;
    }
    setModalBusy(true);
    try {
      const modelIds: string[] = [];
      const modelMeta: Record<string, ModelMetaItem> = {};
      for (const entry of formModels) {
        const mid = entry.id.trim();
        if (!mid || modelIds.includes(mid)) continue;
        modelIds.push(mid);
        modelMeta[mid] = {
          displayName: entry.displayName.trim() || undefined,
          contextWindow: entry.contextWindow.trim() || undefined,
          maxOutputTokens: entry.maxOutputTokens.trim() || undefined,
          inputTypes: entry.inputTypes.length ? entry.inputTypes : ["text"],
          reasoningEnabled: entry.reasoningEnabled,
          reasoningLevels: entry.reasoningEnabled ? entry.reasoningLevels : [],
        };
      }

      const res = await fetch("/api/admin/ai-features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert_provider",
          id,
          displayName: formDisplayName.trim(),
          mode: modalMode,
          protocol: formProtocol,
          baseUrl: formBaseUrl.trim(),
          envKeyName: formEnvKeyName.trim().toUpperCase() || undefined,
          apiKey: formApiKey.trim() || undefined,
          models: modelIds,
          modelMeta,
          enabled: formEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save provider.");
      applyConfig(data as ConfigPayload);
      setModalOpen(false);
      setBanner({
        type: "ok",
        text: data.savedEnvFile
          ? `Provider "${id}" saved. API key updated in ${data.savedEnvFile} and reloaded live.`
          : `Provider "${id}" saved.`,
      });
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save provider.");
    } finally {
      setModalBusy(false);
    }
  };

  const handleDeleteProvider = async (id: string, isStored: boolean) => {
    const msg = isStored
      ? `Delete provider "${id}" from database?`
      : `Remove preset provider "${id}" from this list? (You can restore presets anytime.)`;
    if (!window.confirm(msg)) return;
    setBanner(null);
    try {
      const res = await fetch("/api/admin/ai-features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_provider", id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to delete provider.");
      applyConfig(data as ConfigPayload);
      setBanner({ type: "ok", text: `Provider "${id}" removed.` });
    } catch (err) {
      setBanner({ type: "error", text: err instanceof Error ? err.message : "Delete failed." });
    }
  };

  const handleRestorePresets = async () => {
    setBanner(null);
    try {
      const res = await fetch("/api/admin/ai-features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore_presets" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to restore presets.");
      applyConfig(data as ConfigPayload);
      setBanner({ type: "ok", text: "Built-in presets restored." });
    } catch (err) {
      setBanner({ type: "error", text: err instanceof Error ? err.message : "Restore failed." });
    }
  };

  const handleSaveCrimeGpt = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const fallbackModels = cgFallbacks
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean);
      const res = await fetch("/api/admin/ai-features", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          crimeGpt: {
            providerId: cgProviderId,
            defaultModel: cgModel.trim(),
            fallbackModels,
            enabled: cgEnabled,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save CrimeGPT settings.");
      applyConfig(data as ConfigPayload);
      setBanner({ type: "ok", text: "CrimeGPT provider & model settings saved live." });
    } catch (err) {
      setBanner({ type: "error", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setSaving(false);
    }
  };

  const handleTestCrimeGpt = async () => {
    setCgTesting(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/ai-features", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test_connection",
          providerId: cgProviderId,
          model: cgModel.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data?.error || "Connection test failed.");
      }
      setBanner({
        type: "ok",
        text: `CrimeGPT connected! Model "${data.model}" responded in ${data.latencyMs}ms.`,
      });
    } catch (err) {
      setBanner({ type: "error", text: err instanceof Error ? err.message : "Connection failed." });
    } finally {
      setCgTesting(false);
    }
  };

  const handleSaveOtherFeatures = async () => {
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch("/api/admin/ai-features", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysis: {
            providerId: anProviderId,
            model: anModel.trim(),
            enabled: anEnabled,
          },
          speechToText: {
            engine: sttEngine,
            providerId: sttProviderId,
            model: sttModel.trim() || "gemini-3.5-flash-lite",
            fallbackToWhisper: sttFallbackWhisper,
            enabled: sttEnabled,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save AI settings.");
      applyConfig(data as ConfigPayload);
      setBanner({ type: "ok", text: "Analysis & Speech-to-Text settings saved live." });
    } catch (err) {
      setBanner({ type: "error", text: err instanceof Error ? err.message : "Save failed." });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
        Loading AI Features configuration...
      </div>
    );
  }

  if (!isStrictDeveloperAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h1 className="text-base font-bold text-rose-900">Access Restricted</h1>
        <p className="text-xs text-rose-700">
          AI Features &amp; API Keys management is available strictly to the Developer Administrator.
        </p>
      </div>
    );
  }

  const selectedCgProvider = allProviderOptions.find((p) => p.id === cgProviderId);

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-900 leading-tight">AI Features &amp; Model Providers</h1>
            <p className="text-[11px] text-slate-600 truncate">
              Manage API keys, custom APIs, CrimeGPT &amp; feature-wise models. Falls back to <code className="bg-white px-1 rounded border border-indigo-200">.env</code> when not overridden in PostgreSQL.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadConfig}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => openNewProviderModal("custom")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Provider / Custom API
          </button>
        </div>
      </div>

      {/* Status banner */}
      {banner && (
        <div
          className={cn(
            "rounded-xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2",
            banner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          )}
        >
          <div className="flex items-center gap-2">
            {banner.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Providers strip */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-700" />
            <h2 className="text-sm font-bold text-slate-900">Configured Providers &amp; API Keys</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {config?.hiddenPresets && config.hiddenPresets.length > 0 && (
              <button
                type="button"
                onClick={handleRestorePresets}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
              >
                <RefreshCw className="w-3 h-3" />
                Restore presets ({config.hiddenPresets.length})
              </button>
            )}
            {config && (
              <span className="text-[11px] font-medium text-slate-500">
                {config.envStatus.externalAiAllowed
                  ? "External AI processing: Enabled"
                  : "Production notice: Set CMS_ALLOW_EXTERNAL_AI_PROCESSING=true on VM"}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {allProviderOptions.map((provider) => {
            const isStored = Boolean(config?.providers.some((p) => p.id === provider.id));
            return (
              <div
                key={provider.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{provider.displayName}</p>
                      <p className="text-[10px] font-mono text-slate-500 truncate">{provider.id}</p>
                    </div>
                    <span
                      className={cn(
                        "text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0",
                        provider.keySource === "env"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      )}
                    >
                      {provider.keySource === "env" ? "VM .ENV" : "Missing in .ENV"}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">{PROTOCOL_LABELS[provider.protocol]}</p>
                  <p className="text-[10px] font-mono text-slate-400 truncate" title={provider.baseUrl}>
                    {provider.baseUrl}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                  <span className="text-[10px] text-slate-500">
                    {provider.models.length} model{provider.models.length === 1 ? "" : "s"}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditProviderModal(provider)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white"
                    >
                      <Edit3 className="w-3 h-3" />
                      {isStored ? "Edit" : "Override"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProvider(provider.id, isStored)}
                      className="p-1 rounded-md bg-white border border-rose-200 text-rose-600 hover:bg-rose-50"
                      title={isStored ? "Delete provider" : "Remove preset from list"}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* All 3 AI Configurations (No tabs — shown directly on one page) */}
      <div className="space-y-4">
        {/* 1. CrimeGPT */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">1. CrimeGPT</h2>
                <p className="text-xs text-slate-600">
                  Choose any preset or custom API provider (OpenAI-compatible, Gemini Native, or Anthropic Messages) for CrimeGPT.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={cgEnabled}
                onChange={(e) => setCgEnabled(e.target.checked)}
                className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
              />
              Enabled
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">Provider ID</label>
              <select
                value={cgProviderId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCgProviderId(nextId);
                  const found = allProviderOptions.find((p) => p.id === nextId);
                  if (found?.models?.length && !found.models.includes(cgModel)) {
                    setCgModel(found.models[0]);
                  }
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {allProviderOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName} ({p.id}) — {p.hasKey ? `Key: ${p.keySource.toUpperCase()}` : "No key"}
                  </option>
                ))}
              </select>
              {selectedCgProvider && (
                <p className="text-[11px] text-slate-500">
                  Protocol: <strong>{PROTOCOL_LABELS[selectedCgProvider.protocol]}</strong> •{" "}
                  <span className="font-mono">{selectedCgProvider.baseUrl}</span>
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">Primary Model ID</label>
                <button
                  type="button"
                  onClick={() => {
                    const list = cgFallbacks
                      .split(",")
                      .map((m) => m.trim())
                      .filter(Boolean);
                    if (list.length === 0) return;
                    const [nextPrimary, ...rest] = list;
                    const prevPrimary = cgModel.trim();
                    setCgModel(nextPrimary);
                    setCgFallbacks(
                      [prevPrimary, ...rest]
                        .filter((m, idx, arr) => Boolean(m) && m !== nextPrimary && arr.indexOf(m) === idx)
                        .join(", ")
                    );
                  }}
                  disabled={
                    !cgFallbacks
                      .split(",")
                      .map((m) => m.trim())
                      .filter(Boolean).length
                  }
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-40"
                  title="Swap Primary with first Fallback model"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  Swap with Fallback
                </button>
              </div>
              {(() => {
                const modelList = Array.from(
                  new Set([
                    ...(selectedCgProvider?.models || []),
                    ...(cgModel.trim() ? [cgModel.trim()] : []),
                  ])
                );
                return (
                  <select
                    value={cgModel}
                    onChange={(e) => {
                      if (e.target.value === "__custom__") {
                        const entered = window.prompt("Enter custom Model ID:", cgModel || "");
                        if (entered && entered.trim()) {
                          setCgModel(entered.trim());
                        }
                        return;
                      }
                      setCgModel(e.target.value);
                    }}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {modelList.map((m) => {
                      const displayName = selectedCgProvider?.modelMeta?.[m]?.displayName;
                      return (
                        <option key={m} value={m}>
                          {displayName ? `${displayName} (${m})` : m}
                        </option>
                      );
                    })}
                    <option value="__custom__">+ Enter custom model ID...</option>
                  </select>
                );
              })()}
            </div>

            <div className="md:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Fallback Model IDs <span className="font-normal text-slate-400">(comma-separated)</span>
              </label>
              <input
                value={cgFallbacks}
                onChange={(e) => setCgFallbacks(e.target.value)}
                placeholder="deepseek/deepseek-v4.1-flash-1214"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {(() => {
                const fallbackList = cgFallbacks
                  .split(",")
                  .map((m) => m.trim())
                  .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);
                if (fallbackList.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] font-semibold text-slate-500">Quick switch:</span>
                    {fallbackList.map((fb) => (
                      <button
                        key={fb}
                        type="button"
                        onClick={() => {
                          const prevPrimary = cgModel.trim();
                          const nextFallbacks = [
                            prevPrimary,
                            ...fallbackList.filter((m) => m !== fb),
                          ].filter((m, idx, arr) => Boolean(m) && m !== fb && arr.indexOf(m) === idx);
                          setCgModel(fb);
                          setCgFallbacks(nextFallbacks.join(", "));
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-800 transition-colors"
                        title={`Make "${fb}" the Primary model`}
                      >
                        <ArrowLeftRight className="w-3 h-3 text-indigo-600" />
                        <span>{fb}</span>
                        <span className="text-[10px] font-sans font-semibold text-indigo-600">→ Primary</span>
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={handleTestCrimeGpt}
              disabled={cgTesting || !cgModel.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
            >
              <PlugZap className="w-3.5 h-3.5" />
              {cgTesting ? "Testing..." : "Test Connection"}
            </button>
          </div>
        </div>

        {/* 2. Analysis (All other AI features) */}
        {(() => {
            const anProviderObj = allProviderOptions.find((p) => p.id === anProviderId);
            const anModelList = Array.from(
              new Set([
                ...(anProviderObj?.models || []),
                ...(anModel.trim() ? [anModel.trim()] : []),
              ])
            );
            return (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">2. Analysis (All Other AI Features)</h2>
                    <p className="text-xs text-slate-600">
                      Upload &amp; Autofill (FIR, Complaint, Scrutiny, Proforma, GD), Legal Analysis, Summary, Evidence, Telecom &amp; CMS Agent.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={anEnabled}
                      onChange={(e) => setAnEnabled(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                    />
                    Enabled
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Provider</label>
                    <select
                      value={anProviderId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setAnProviderId(nextId);
                        const found = allProviderOptions.find((p) => p.id === nextId);
                        if (found?.models?.length && !found.models.includes(anModel)) {
                          setAnModel(found.models[0]);
                        }
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {allProviderOptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.displayName} ({p.id}) — {p.hasKey ? `Key: ${p.keySource.toUpperCase()}` : "No key"}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">Primary Model ID</label>
                    <select
                      value={anModel}
                      onChange={(e) => {
                        if (e.target.value === "__custom__") {
                          const entered = window.prompt("Enter custom Model ID:", anModel || "");
                          if (entered && entered.trim()) setAnModel(entered.trim());
                          return;
                        }
                        setAnModel(e.target.value);
                      }}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      {anModelList.map((m) => {
                        const displayName = anProviderObj?.modelMeta?.[m]?.displayName;
                        return (
                          <option key={m} value={m}>
                            {displayName ? `${displayName} (${m})` : m}
                          </option>
                        );
                      })}
                      <option value="__custom__">+ Enter custom model ID...</option>
                    </select>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Option 2: Speech to Text (Gemini / Whisper dropdown) */}
          {(() => {
            const sttProviderObj = allProviderOptions.find((p) => p.id === sttProviderId);
            const sttModelList = Array.from(
              new Set([
                ...(sttProviderObj?.models || []),
                ...(sttModel.trim() ? [sttModel.trim()] : []),
              ])
            );
            return (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                      <Mic className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">3. Speech to Text (Voice Dictation)</h2>
                      <p className="text-xs text-slate-600">
                        Choose between cloud <strong>Gemini</strong> or local <strong>Whisper</strong> for Hindi/English police dictation.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sttEnabled}
                      onChange={(e) => setSttEnabled(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-500"
                    />
                    Enabled
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">STT Engine</label>
                    <select
                      value={sttEngine}
                      onChange={(e) => setSttEngine(e.target.value as "gemini" | "whisper")}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    >
                      <option value="gemini">Gemini (Cloud API — Fast Hindi/English)</option>
                      <option value="whisper">Whisper (Local Worker — No API Key)</option>
                    </select>
                  </div>

                  {sttEngine === "gemini" ? (
                    <>
                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">Gemini Provider</label>
                        <select
                          value={sttProviderId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSttProviderId(nextId);
                            const found = allProviderOptions.find((p) => p.id === nextId);
                            if (found?.models?.length && !found.models.includes(sttModel)) {
                              setSttModel(found.models[0]);
                            }
                          }}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {allProviderOptions.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.displayName} ({p.id})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-700">Model ID</label>
                        <select
                          value={sttModel}
                          onChange={(e) => {
                            if (e.target.value === "__custom__") {
                              const entered = window.prompt("Enter custom STT Model ID:", sttModel || "");
                              if (entered && entered.trim()) setSttModel(entered.trim());
                              return;
                            }
                            setSttModel(e.target.value);
                          }}
                          className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          {sttModelList.map((m) => {
                            const displayName = sttProviderObj?.modelMeta?.[m]?.displayName;
                            return (
                              <option key={m} value={m}>
                                {displayName ? `${displayName} (${m})` : m}
                              </option>
                            );
                          })}
                          <option value="__custom__">+ Enter custom model ID...</option>
                        </select>
                      </div>

                      <div className="md:col-span-3">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sttFallbackWhisper}
                            onChange={(e) => setSttFallbackWhisper(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-700"
                          />
                          Auto-fallback to local <strong>Whisper</strong> if Gemini is unavailable or fails
                        </label>
                      </div>
                    </>
                  ) : (
                    <div className="md:col-span-2 flex items-center rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600">
                      Uses the local offline Whisper worker (<code className="mx-1 font-mono bg-white px-1 rounded border border-slate-200">scripts/whisper-transcribe.py</code>). No external API key required.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                await handleSaveCrimeGpt();
                await handleSaveOtherFeatures();
              }}
              disabled={saving || !cgModel.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-700 text-white text-xs font-semibold hover:bg-indigo-800 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save All AI Settings"}
            </button>
          </div>
      </div>

      {/* Provider Modal (Third-party preset | Custom model API) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-slate-700" />
                <h3 className="text-sm font-bold text-slate-900">
                  {editingId ? `Edit Provider (${editingId})` : "Add AI Model Provider"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Toggle matching screenshot */}
            <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl gap-1">
              <button
                type="button"
                onClick={() => setModalMode("preset")}
                className={cn(
                  "py-1.5 px-3 rounded-lg text-xs font-semibold transition-all",
                  modalMode === "preset" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                )}
              >
                Third-party model provider
              </button>
              <button
                type="button"
                onClick={() => setModalMode("custom")}
                className={cn(
                  "py-1.5 px-3 rounded-lg text-xs font-semibold transition-all",
                  modalMode === "custom" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                )}
              >
                Custom model API
              </button>
            </div>

            {modalMode === "preset" && !editingId && config && (
              <div className="flex flex-wrap gap-1.5">
                {config.presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => openNewProviderModal("preset", preset)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg border text-xs font-semibold",
                      formProviderId === preset.id
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    )}
                  >
                    {preset.displayName}
                  </button>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-500">
              Connect a relay, self-hosted server, or any OpenAI-, Anthropic-, or Gemini-compatible endpoint by its base URL, protocol, and models.
            </p>

            {modalError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {modalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Provider ID</label>
                <input
                  value={formProviderId}
                  onChange={(e) => setFormProviderId(e.target.value.toLowerCase())}
                  disabled={Boolean(editingId)}
                  placeholder="acme-gateway"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono disabled:bg-slate-100"
                />
                <p className="text-[10px] text-slate-400">
                  Lowercase identifier starting with a letter (a-z, 0-9, -).
                </p>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Display name</label>
                <input
                  value={formDisplayName}
                  onChange={(e) => setFormDisplayName(e.target.value)}
                  placeholder="Display name"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">API protocol</label>
                <select
                  value={formProtocol}
                  onChange={(e) => setFormProtocol(e.target.value as ApiProtocol)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="openai_chat">OpenAI Chat Completions</option>
                  <option value="gemini_native">Gemini Native</option>
                  <option value="anthropic_messages">Anthropic Messages</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">Base URL</label>
                <input
                  value={formBaseUrl}
                  onChange={(e) => setFormBaseUrl(e.target.value)}
                  placeholder="https://gateway.example/v1"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  VM .env Variable Name (API Key)
                </label>
                <input
                  type="text"
                  value={formEnvKeyName}
                  onChange={(e) => setFormEnvKeyName(e.target.value.toUpperCase())}
                  placeholder="e.g. OPENROUTER_API_KEY, GEMINI_API_KEY, MY_LLM_API_KEY"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  API Key <span className="text-[11px] font-normal text-slate-400">(optional — saves to .env, never stored in DB)</span>
                </label>
                <input
                  type="password"
                  value={formApiKey}
                  onChange={(e) => setFormApiKey(e.target.value)}
                  placeholder={editingId ? "Leave blank to keep existing .env key" : "Paste API key to write directly into .env"}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <p className="text-[11px] text-slate-500">
                API keys are <strong>100% .env-only</strong> (never stored in the database). When entered above,{" "}
                <span className="font-mono font-semibold text-slate-700">
                  {formEnvKeyName.trim().toUpperCase() || "YOUR_PROVIDER_API_KEY"}=...
                </span>{" "}
                is safely written to <span className="font-mono">.env.local</span> / <span className="font-mono">.env</span> and reloaded live without restarting.
              </p>
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-900">Models</label>
                  <span className="text-[11px] text-slate-400">Customized</span>
                  <button
                    type="button"
                    onClick={handleRestoreModelDefaults}
                    className="text-[11px] text-slate-600 underline hover:text-slate-900"
                  >
                    Restore defaults
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleFetchModels}
                  disabled={fetchingModels}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                >
                  <RefreshCw className={cn("w-3 h-3", fetchingModels && "animate-spin")} />
                  {fetchingModels ? "Fetching..." : "Fetch available models"}
                </button>
              </div>

              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                {formModels.map((entry) => (
                  <div
                    key={entry.uid}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        value={entry.id}
                        onChange={(e) => updateModelEntry(entry.uid, { id: e.target.value })}
                        placeholder="Model ID"
                        className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-mono"
                      />
                      <input
                        value={entry.displayName}
                        onChange={(e) => updateModelEntry(entry.uid, { displayName: e.target.value })}
                        placeholder="Display name"
                        className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => updateModelEntry(entry.uid, { expanded: !entry.expanded })}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                        title={entry.expanded ? "Collapse details" : "Expand details"}
                      >
                        {entry.expanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setFormModels((prev) => prev.filter((item) => item.uid !== entry.uid))
                        }
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Remove model"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {entry.expanded && (
                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-slate-600">
                              Context window
                            </label>
                            <input
                              value={entry.contextWindow}
                              onChange={(e) =>
                                updateModelEntry(entry.uid, { contextWindow: e.target.value })
                              }
                              placeholder="1M"
                              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-medium text-slate-600">
                              Max output tokens
                            </label>
                            <input
                              value={entry.maxOutputTokens}
                              onChange={(e) =>
                                updateModelEntry(entry.uid, { maxOutputTokens: e.target.value })
                              }
                              placeholder="128K"
                              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-medium text-slate-600">
                            Input types
                          </label>
                          <div className="flex items-center gap-4">
                            {(["text", "image"] as const).map((typeKey) => {
                              const checked = entry.inputTypes.includes(typeKey);
                              return (
                                <label
                                  key={typeKey}
                                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const nextTypes = e.target.checked
                                        ? Array.from(new Set([...entry.inputTypes, typeKey]))
                                        : entry.inputTypes.filter((t) => t !== typeKey);
                                      updateModelEntry(entry.uid, {
                                        inputTypes: nextTypes.length ? nextTypes : ["text"],
                                      });
                                    }}
                                    className="rounded border-slate-300 text-slate-800 focus:ring-slate-500"
                                  />
                                  {typeKey === "text" ? "Text" : "Image"}
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div className="space-y-2 pt-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-medium text-slate-600">
                              Reasoning levels
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={entry.reasoningEnabled}
                              onClick={() =>
                                updateModelEntry(entry.uid, {
                                  reasoningEnabled: !entry.reasoningEnabled,
                                })
                              }
                              className={cn(
                                "relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors",
                                entry.reasoningEnabled ? "bg-slate-900" : "bg-slate-300"
                              )}
                            >
                              <span
                                className={cn(
                                  "pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform mt-0.5",
                                  entry.reasoningEnabled ? "translate-x-4.5" : "translate-x-0.5"
                                )}
                              />
                            </button>
                          </div>

                          {entry.reasoningEnabled && (
                            <div className="space-y-1.5 pt-1">
                              <div className="grid grid-cols-12 gap-2 text-[10px] font-medium text-slate-500 px-0.5">
                                <span className="col-span-5">Level</span>
                                <span className="col-span-6">API value</span>
                                <span className="col-span-1" />
                              </div>
                              {entry.reasoningLevels.map((lvl, idx) => (
                                <div key={`${entry.uid}-lvl-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                                  <select
                                    value={lvl.level}
                                    onChange={(e) => {
                                      const nextLevels = [...entry.reasoningLevels];
                                      const chosen = e.target.value as ReasoningLevelName;
                                      nextLevels[idx] = {
                                        level: chosen,
                                        apiValue: chosen === "off" ? "" : lvl.apiValue || chosen,
                                      };
                                      updateModelEntry(entry.uid, { reasoningLevels: nextLevels });
                                    }}
                                    className="col-span-5 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                                  >
                                    {REASONING_LEVEL_OPTIONS.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    value={lvl.apiValue}
                                    onChange={(e) => {
                                      const nextLevels = [...entry.reasoningLevels];
                                      nextLevels[idx] = { ...lvl, apiValue: e.target.value };
                                      updateModelEntry(entry.uid, { reasoningLevels: nextLevels });
                                    }}
                                    placeholder={
                                      lvl.level === "off" ? "Turns reasoning off" : lvl.level
                                    }
                                    className="col-span-6 rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextLevels = entry.reasoningLevels.filter((_, i) => i !== idx);
                                      updateModelEntry(entry.uid, { reasoningLevels: nextLevels });
                                    }}
                                    className="col-span-1 flex justify-center p-1 text-slate-400 hover:text-rose-600"
                                    title="Remove level"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  updateModelEntry(entry.uid, {
                                    reasoningLevels: [
                                      ...entry.reasoningLevels,
                                      { level: "medium", apiValue: "medium" },
                                    ],
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 mt-1"
                              >
                                <Plus className="w-3 h-3" />
                                Add level
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  setFormModels((prev) => [...prev, createEditableModel("", undefined, true)])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add model
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveProvider}
                disabled={modalBusy}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50"
              >
                {modalBusy ? "Saving..." : editingId ? "Save provider" : "Create provider"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AiFeaturesPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
          Loading AI Features...
        </div>
      }
    >
      <AiFeaturesWorkspace />
    </Suspense>
  );
}
