import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sessionPrincipal } from '@/lib/serverSession';
import { isStrictDeveloperAdminPrincipal } from '@/lib/loginAudit';
import {
  AI_FEATURES_CATALOG,
  AI_PROVIDER_PRESETS,
  ENV_KEY_NAME_REGEX,
  PROVIDER_ID_REGEX,
  callUnifiedTextModel,
  fetchModelsFromEndpoint,
  getEnvStatus,
  loadAiConfigDocument,
  normalizeBaseUrl,
  resolveEnvKeyName,
  resolveProviderCredentials,
  sanitizeProviders,
  saveAiConfigDocument,
  upsertEnvFileKey,
  type AiApiProtocol,
  type AiFeatureId,
  type StoredAiProvider,
} from '@/lib/aiConfig';

export const runtime = 'nodejs';

const protocolSchema = z.enum(['openai_chat', 'gemini_native', 'anthropic_messages']);

const featureIds = AI_FEATURES_CATALOG.map((f) => f.id) as [AiFeatureId, ...AiFeatureId[]];

const reasoningLevelSchema = z.object({
  level: z.enum(['low', 'medium', 'high', 'xhigh', 'max', 'off', 'minimal']),
  apiValue: z.string().trim().max(100),
});

const modelMetaSchema = z.object({
  displayName: z.string().trim().max(120).optional(),
  contextWindow: z.string().trim().max(40).optional(),
  maxOutputTokens: z.string().trim().max(40).optional(),
  inputTypes: z.array(z.enum(['text', 'image'])).max(2).optional(),
  reasoningEnabled: z.boolean().optional(),
  reasoningLevels: z.array(reasoningLevelSchema).max(20).optional(),
});

const envKeyNameSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (val) => !val || ENV_KEY_NAME_REGEX.test(val),
    'Env variable name must use UPPER_SNAKE_CASE (e.g. OPENROUTER_API_KEY, MY_PROVIDER_API_KEY)'
  )
  .optional();

const upsertProviderSchema = z.object({
  action: z.literal('upsert_provider'),
  id: z
    .string()
    .trim()
    .toLowerCase()
    .regex(PROVIDER_ID_REGEX, 'Provider ID must start with a lowercase letter and use only a-z, 0-9, or -'),
  displayName: z.string().trim().min(2).max(80),
  mode: z.enum(['preset', 'custom']).default('custom'),
  protocol: protocolSchema,
  baseUrl: z.string().trim().min(8).max(500),
  envKeyName: envKeyNameSchema,
  apiKey: z.string().trim().max(2000).optional(),
  models: z.array(z.string().trim().min(1).max(200)).max(200).default([]),
  modelMeta: z.record(z.string(), modelMetaSchema).optional(),
  enabled: z.boolean().default(true),
});

const deleteProviderSchema = z.object({
  action: z.literal('delete_provider'),
  id: z.string().trim().min(1).max(60),
});

const restorePresetsSchema = z.object({
  action: z.literal('restore_presets'),
});

const fetchModelsSchema = z.object({
  action: z.literal('fetch_models'),
  providerId: z.string().trim().optional(),
  protocol: protocolSchema,
  baseUrl: z.string().trim().min(8).max(500),
  envKeyName: envKeyNameSchema,
  apiKey: z.string().trim().max(2000).optional(),
});

const testConnectionSchema = z.object({
  action: z.literal('test_connection'),
  providerId: z.string().trim().optional(),
  protocol: protocolSchema.optional(),
  baseUrl: z.string().trim().optional(),
  envKeyName: envKeyNameSchema,
  apiKey: z.string().trim().max(2000).optional(),
  model: z.string().trim().min(1).max(200),
});

const postActionSchema = z.discriminatedUnion('action', [
  upsertProviderSchema,
  deleteProviderSchema,
  restorePresetsSchema,
  fetchModelsSchema,
  testConnectionSchema,
]);

const putConfigSchema = z.object({
  crimeGpt: z
    .object({
      providerId: z.string().trim().min(1).max(60),
      defaultModel: z.string().trim().min(1).max(200),
      fallbackModels: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
      enabled: z.boolean().default(true),
    })
    .optional(),
  analysis: z
    .object({
      providerId: z.string().trim().min(1).max(60),
      model: z.string().trim().min(1).max(200),
      enabled: z.boolean().default(true),
    })
    .optional(),
  speechToText: z
    .object({
      engine: z.enum(['gemini', 'whisper']),
      providerId: z.string().trim().min(1).max(60).default('gemini'),
      model: z.string().trim().min(1).max(200).default('gemini-3.5-flash-lite'),
      fallbackToWhisper: z.boolean().default(true),
      enabled: z.boolean().default(true),
    })
    .optional(),
  features: z
    .record(
      z.enum(featureIds),
      z.object({
        providerId: z.string().trim().min(1).max(60),
        model: z.string().trim().min(1).max(200),
        fallbackModels: z.array(z.string().trim().min(1).max(200)).max(5).optional(),
        enabled: z.boolean().default(true),
      })
    )
    .optional(),
});

function jsonNoStore(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function requireStrictAdmin(req: Request) {
  const principal = await sessionPrincipal(req);
  if (!principal) {
    return { error: jsonNoStore({ error: 'Authentication required.' }, 401) };
  }
  if (!isStrictDeveloperAdminPrincipal(principal)) {
    return {
      error: jsonNoStore(
        { error: 'AI Features settings are restricted strictly to the Developer Administrator.' },
        403
      ),
    };
  }
  return { principal };
}

function buildResponsePayload(doc: Awaited<ReturnType<typeof loadAiConfigDocument>>) {
  return {
    providers: sanitizeProviders(doc),
    hiddenPresets: doc.hiddenPresets || [],
    presets: AI_PROVIDER_PRESETS,
    catalog: AI_FEATURES_CATALOG,
    crimeGpt: doc.crimeGpt,
    analysis: doc.analysis,
    speechToText: doc.speechToText,
    features: doc.features,
    envStatus: getEnvStatus(),
    updatedAt: doc.updatedAt,
    updatedBy: doc.updatedBy ?? null,
  };
}

export async function GET(req: Request) {
  const auth = await requireStrictAdmin(req);
  if (auth.error) return auth.error;

  const doc = await loadAiConfigDocument({ bypassCache: true });
  return jsonNoStore(buildResponsePayload(doc));
}

export async function PUT(req: Request) {
  const auth = await requireStrictAdmin(req);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'Invalid JSON payload.' }, 400);
  }

  const parsed = putConfigSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: parsed.error.issues[0]?.message || 'Invalid AI configuration payload.' },
      400
    );
  }

  const doc = await loadAiConfigDocument({ bypassCache: true });
  const next = { ...doc };

  if (parsed.data.crimeGpt) {
    next.crimeGpt = {
      providerId: parsed.data.crimeGpt.providerId,
      defaultModel: parsed.data.crimeGpt.defaultModel,
      fallbackModels: parsed.data.crimeGpt.fallbackModels.filter(
        (m, idx, arr) => m !== parsed.data.crimeGpt!.defaultModel && arr.indexOf(m) === idx
      ),
      enabled: parsed.data.crimeGpt.enabled,
    };
  }

  if (parsed.data.analysis) {
    next.analysis = {
      providerId: parsed.data.analysis.providerId,
      model: parsed.data.analysis.model,
      enabled: parsed.data.analysis.enabled,
    };
  }

  if (parsed.data.speechToText) {
    next.speechToText = {
      engine: parsed.data.speechToText.engine,
      providerId: parsed.data.speechToText.providerId,
      model: parsed.data.speechToText.model,
      fallbackToWhisper: parsed.data.speechToText.fallbackToWhisper,
      enabled: parsed.data.speechToText.enabled,
    };
  }

  if (parsed.data.features) {
    next.features = {
      ...next.features,
      ...parsed.data.features,
    };
  }

  const saved = await saveAiConfigDocument(next, auth.principal.userId);
  return jsonNoStore({ ok: true, ...buildResponsePayload(saved) });
}

export async function POST(req: Request) {
  const auth = await requireStrictAdmin(req);
  if (auth.error) return auth.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'Invalid JSON payload.' }, 400);
  }

  const parsed = postActionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonNoStore(
      { error: parsed.error.issues[0]?.message || 'Invalid action payload.' },
      400
    );
  }

  const input = parsed.data;
  const doc = await loadAiConfigDocument({ bypassCache: true });

  if (input.action === 'upsert_provider') {
    let baseUrl: string;
    try {
      baseUrl = normalizeBaseUrl(input.baseUrl);
    } catch (err) {
      return jsonNoStore(
        { error: err instanceof Error ? err.message : 'Invalid Base URL.' },
        400
      );
    }

    const now = new Date().toISOString();
    const existing = doc.providers.find((p) => p.id === input.id);
    const dedupedModels = input.models
      .map((m) => m.trim())
      .filter((m, idx, arr) => Boolean(m) && arr.indexOf(m) === idx);

    // API keys are strictly .env-only; never persist raw or encrypted keys in PostgreSQL.
    const envKeyName = resolveEnvKeyName(input.id, input.envKeyName ?? existing?.envKeyName ?? null);
    let savedEnvFile: string | null = null;
    if (input.apiKey && input.apiKey.trim()) {
      if (!envKeyName) {
        return jsonNoStore(
          { error: 'Enter a valid Env Variable Name (e.g. MY_PROVIDER_API_KEY) before saving an API key to .env.' },
          400
        );
      }
      try {
        const result = upsertEnvFileKey(envKeyName, input.apiKey.trim());
        savedEnvFile = result.fileName;
      } catch (err) {
        return jsonNoStore(
          {
            error:
              err instanceof Error
                ? `Could not write ${envKeyName} to .env: ${err.message}`
                : `Could not write ${envKeyName} to .env.`,
          },
          500
        );
      }
    }

    const cleanMeta: StoredAiProvider['modelMeta'] = {};
    if (input.modelMeta) {
      for (const modelId of dedupedModels) {
        if (input.modelMeta[modelId]) {
          cleanMeta[modelId] = input.modelMeta[modelId];
        }
      }
    }

    const record: StoredAiProvider = {
      id: input.id,
      displayName: input.displayName,
      mode: input.mode,
      protocol: input.protocol,
      baseUrl,
      envKeyName,
      encryptedApiKey: null,
      apiKeyHint: null,
      models: dedupedModels,
      modelMeta: cleanMeta,
      enabled: input.enabled,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    const providers = existing
      ? doc.providers.map((p) => (p.id === input.id ? record : p))
      : [...doc.providers, record];
    const hiddenPresets = (doc.hiddenPresets || []).filter((id) => id !== input.id);

    const saved = await saveAiConfigDocument({ ...doc, providers, hiddenPresets }, auth.principal.userId);
    return jsonNoStore({ ok: true, providerId: record.id, savedEnvFile, ...buildResponsePayload(saved) });
  }

  if (input.action === 'delete_provider') {
    const isPreset = AI_PROVIDER_PRESETS.some((p) => p.id === input.id);
    const providers = doc.providers.filter((p) => p.id !== input.id);
    const wasStored = providers.length !== doc.providers.length;
    if (!wasStored && !isPreset) {
      return jsonNoStore({ error: 'Provider not found.' }, 404);
    }
    const hiddenPresets = isPreset
      ? Array.from(new Set([...(doc.hiddenPresets || []), input.id]))
      : doc.hiddenPresets || [];
    const saved = await saveAiConfigDocument({ ...doc, providers, hiddenPresets }, auth.principal.userId);
    return jsonNoStore({ ok: true, ...buildResponsePayload(saved) });
  }

  if (input.action === 'restore_presets') {
    const saved = await saveAiConfigDocument({ ...doc, hiddenPresets: [] }, auth.principal.userId);
    return jsonNoStore({ ok: true, ...buildResponsePayload(saved) });
  }

  if (input.action === 'fetch_models') {
    const resolvedEnvKeyName =
      resolveEnvKeyName(input.providerId || '', input.envKeyName) || null;
    let apiKey =
      input.apiKey?.trim() ||
      (resolvedEnvKeyName ? process.env[resolvedEnvKeyName]?.trim() || '' : '');
    if (!apiKey && input.providerId) {
      const resolved = await resolveProviderCredentials(input.providerId);
      apiKey = resolved?.apiKey || '';
    }
    if (!apiKey) {
      return jsonNoStore(
        {
          error: resolvedEnvKeyName
            ? `Missing ${resolvedEnvKeyName} in VM .env. Add it to .env and restart the server.`
            : 'Specify an Env Variable Name (e.g. OPENROUTER_API_KEY) and set it in VM .env first.',
        },
        400
      );
    }
    try {
      const models = await fetchModelsFromEndpoint({
        protocol: input.protocol,
        baseUrl: input.baseUrl,
        apiKey,
      });
      return jsonNoStore({ ok: true, models });
    } catch (err) {
      return jsonNoStore(
        { error: err instanceof Error ? err.message : 'Failed to fetch models from provider.' },
        502
      );
    }
  }

  // action === 'test_connection'
  let protocol: AiApiProtocol | undefined = input.protocol;
  let baseUrl = input.baseUrl?.trim() || '';
  const resolvedEnvKeyName =
    resolveEnvKeyName(input.providerId || '', input.envKeyName) || null;
  let apiKey =
    input.apiKey?.trim() ||
    (resolvedEnvKeyName ? process.env[resolvedEnvKeyName]?.trim() || '' : '');

  if (input.providerId) {
    const resolved = await resolveProviderCredentials(input.providerId);
    if (resolved) {
      protocol = protocol || resolved.protocol;
      baseUrl = baseUrl || resolved.baseUrl;
      apiKey = apiKey || resolved.apiKey || '';
    }
  }

  if (!protocol || !baseUrl || !apiKey) {
    return jsonNoStore(
      {
        error: resolvedEnvKeyName
          ? `Provider protocol, Base URL, and ${resolvedEnvKeyName} in VM .env are required to test connection.`
          : 'Provider protocol, Base URL, and an Env Variable Name set in VM .env are required to test connection.',
      },
      400
    );
  }

  try {
    const started = Date.now();
    const res = await callUnifiedTextModel({
      protocol,
      baseUrl,
      apiKey,
      model: input.model,
      system: 'Reply briefly.',
      userPrompt: 'Respond with exactly: OK',
      maxTokens: 32,
      temperature: 0,
      timeoutMs: 20_000,
    });
    const latencyMs = Date.now() - started;
    if (res.status < 200 || res.status >= 300) {
      return jsonNoStore(
        {
          ok: false,
          status: res.status,
          latencyMs,
          error: `Provider returned HTTP ${res.status}: ${(res.text || '').slice(0, 220)}`,
        },
        502
      );
    }
    return jsonNoStore({
      ok: true,
      model: res.model,
      latencyMs,
      reply: res.text.slice(0, 80),
    });
  } catch (err) {
    return jsonNoStore(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Connection test failed.',
      },
      502
    );
  }
}
