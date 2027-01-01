import 'server-only';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '@/lib/prisma';

export const AI_CONFIG_DOC_PATH = 'system:ai-features-config:v1';
export const PROVIDER_ID_REGEX = /^[a-z][a-z0-9-]{1,48}$/;
export const ENV_KEY_NAME_REGEX = /^[A-Z][A-Z0-9_]{2,64}$/;
const CACHE_TTL_MS = 15_000;

export type AiApiProtocol = 'openai_chat' | 'gemini_native' | 'anthropic_messages';

export type AiFeatureId =
  | 'crimegpt'
  | 'fir_autofill'
  | 'complaint_autofill'
  | 'case_writing'
  | 'case_analysis'
  | 'scrutiny_autofill'
  | 'complaint_summary'
  | 'acts_process'
  | 'evidence_process'
  | 'cms_agent'
  | 'proforma_parse'
  | 'gd_extract'
  | 'court_affidavits'
  | 'telecom_analysis'
  | 'dictation';

export interface AiFeatureMeta {
  id: AiFeatureId;
  label: string;
  group: 'CrimeGPT' | 'Upload & Autofill' | 'Legal Analysis & Summary' | 'Evidence & Processing' | 'Agent & Utilities';
  description: string;
  defaultEngine: 'openrouter' | 'gemini';
  defaultModel: string;
  routeHint: string;
}

export const AI_FEATURES_CATALOG: AiFeatureMeta[] = [
  {
    id: 'crimegpt',
    label: 'CrimeGPT Assistant',
    group: 'CrimeGPT',
    description: 'PostgreSQL read-only natural language SQL assistant for SP, ASP & Developer Admin.',
    defaultEngine: 'openrouter',
    defaultModel: 'z-ai/glm-5.3-flashx-legal',
    routeHint: '/admin/crimegpt',
  },
  {
    id: 'fir_autofill',
    label: 'FIR Upload & Autofill',
    group: 'Upload & Autofill',
    description: 'Extract FIR fields from uploaded PDF, images, or text documents.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/api/fir/autofill',
  },
  {
    id: 'complaint_autofill',
    label: 'Complaint Upload & Autofill',
    group: 'Upload & Autofill',
    description: 'Parse uploaded complaints, images, and audio into structured intake fields.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/api/complaints/autofill',
  },
  {
    id: 'scrutiny_autofill',
    label: 'Scrutiny Autofill',
    group: 'Upload & Autofill',
    description: 'Auto-populate scrutiny checklists from case records.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/services/scrutinyAutofill',
  },
  {
    id: 'proforma_parse',
    label: 'Document / Proforma Parser',
    group: 'Upload & Autofill',
    description: 'Extract structured fields from uploaded legal proformas.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/api/documents/parse-proforma',
  },
  {
    id: 'gd_extract',
    label: 'General Diary (GD) Extract',
    group: 'Upload & Autofill',
    description: 'Extract text and structured notes from GD attachments.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/api/general-diary/extract',
  },
  {
    id: 'case_writing',
    label: 'Legal Analysis & Case Writing',
    group: 'Legal Analysis & Summary',
    description: 'Legal advisory, FIR synopsis, work-done and draft narrative generation.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/api/case-writing',
  },
  {
    id: 'case_analysis',
    label: 'Contradiction & Case Analysis',
    group: 'Legal Analysis & Summary',
    description: 'Compare saved investigation sources to highlight potential contradictions.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/services/caseAnalysisService',
  },
  {
    id: 'complaint_summary',
    label: 'Complaint Summary Tab',
    group: 'Legal Analysis & Summary',
    description: 'Generate structured summaries for the Complaint Summary tab.',
    defaultEngine: 'openrouter',
    defaultModel: 'z-ai/glm-5.3-flashx-legal',
    routeHint: '/api/complaints/summary',
  },
  {
    id: 'court_affidavits',
    label: 'Court Affidavits & Replies',
    group: 'Legal Analysis & Summary',
    description: 'Draft citations and chronology from processed case sources.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.8-flash',
    routeHint: '/api/prosecution/court-affidavits',
  },
  {
    id: 'acts_process',
    label: 'Acts & Sections Processing',
    group: 'Evidence & Processing',
    description: 'Extract and map BNS/BNSS/BSA sections from documents.',
    defaultEngine: 'openrouter',
    defaultModel: 'z-ai/glm-5.3-flashx-legal',
    routeHint: '/api/acts/process',
  },
  {
    id: 'evidence_process',
    label: 'Evidence Processing',
    group: 'Evidence & Processing',
    description: 'Process uploaded evidence files into structured findings.',
    defaultEngine: 'openrouter',
    defaultModel: 'z-ai/glm-5.3-flashx-legal',
    routeHint: '/api/evidence/process',
  },
  {
    id: 'telecom_analysis',
    label: 'Telecom CDR Analysis',
    group: 'Evidence & Processing',
    description: 'Summarize observable aggregate patterns from telecom records.',
    defaultEngine: 'openrouter',
    defaultModel: 'z-ai/glm-5.3-flashx-legal',
    routeHint: '/api/telecom',
  },
  {
    id: 'cms_agent',
    label: 'CMS AI Agent & Attachments',
    group: 'Agent & Utilities',
    description: 'Operating agent planner and attachment extraction.',
    defaultEngine: 'openrouter',
    defaultModel: 'z-ai/glm-5.3-flashx-legal',
    routeHint: '/api/cms-agent/*',
  },
  {
    id: 'dictation',
    label: 'Voice Dictation (STT)',
    group: 'Agent & Utilities',
    description: 'Speech-to-text transcription for Hindi/English police dictation.',
    defaultEngine: 'gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    routeHint: '/api/dictation',
  },
];

export interface AiProviderPreset {
  id: string;
  displayName: string;
  protocol: AiApiProtocol;
  baseUrl: string;
  defaultModels: string[];
  envKeyName?: string;
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    protocol: 'openai_chat',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModels: ['z-ai/glm-5.3-flashx-legal', 'deepseek/deepseek-v4.1-flash-1214'],
    envKeyName: 'OPENROUTER_API_KEY',
  },
  {
    id: 'gemini',
    displayName: 'Google Gemini',
    protocol: 'gemini_native',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModels: ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-flash-latest'],
    envKeyName: 'GEMINI_API_KEY',
  },
  {
    id: 'openai',
    displayName: 'OpenAI',
    protocol: 'openai_chat',
    baseUrl: 'https://api.openai.com/v1',
    defaultModels: ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4o'],
    envKeyName: 'OPENAI_API_KEY',
  },
  {
    id: 'anthropic',
    displayName: 'Anthropic Claude',
    protocol: 'anthropic_messages',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModels: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
    envKeyName: 'ANTHROPIC_API_KEY',
  },
];

export interface AiReasoningLevel {
  level: 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'off' | 'minimal';
  apiValue: string;
}

export interface AiModelMeta {
  displayName?: string;
  contextWindow?: string;
  maxOutputTokens?: string;
  inputTypes?: Array<'text' | 'image'>;
  reasoningEnabled?: boolean;
  reasoningLevels?: AiReasoningLevel[];
}

export interface StoredAiProvider {
  id: string;
  displayName: string;
  mode: 'preset' | 'custom';
  protocol: AiApiProtocol;
  baseUrl: string;
  envKeyName?: string | null;
  encryptedApiKey?: string | null;
  apiKeyHint?: string | null;
  models: string[];
  modelMeta?: Record<string, AiModelMeta>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SanitizedAiProvider {
  id: string;
  displayName: string;
  mode: 'preset' | 'custom';
  protocol: AiApiProtocol;
  baseUrl: string;
  envKeyName: string | null;
  hasKey: boolean;
  keySource: 'env' | 'none';
  apiKeyHint: string | null;
  models: string[];
  modelMeta?: Record<string, AiModelMeta>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiFeatureBinding {
  providerId: string;
  model: string;
  fallbackModels?: string[];
  enabled: boolean;
}

export type SpeechToTextEngine = 'gemini' | 'whisper';

export interface AiAnalysisConfig {
  providerId: string;
  model: string;
  enabled: boolean;
}

export interface AiSpeechToTextConfig {
  engine: SpeechToTextEngine;
  providerId: string;
  model: string;
  fallbackToWhisper: boolean;
  enabled: boolean;
}

export interface AiConfigDocument {
  version: 1;
  providers: StoredAiProvider[];
  hiddenPresets?: string[];
  crimeGpt: {
    providerId: string;
    defaultModel: string;
    fallbackModels: string[];
    enabled: boolean;
  };
  analysis: AiAnalysisConfig;
  speechToText: AiSpeechToTextConfig;
  features: Partial<Record<AiFeatureId, AiFeatureBinding>>;
  updatedAt: string;
  updatedBy?: string | null;
}

let cachedDoc: { doc: AiConfigDocument; expiresAt: number } | null = null;

function getEncryptionKey(): Buffer {
  const secret =
    process.env.CMS_AI_CONFIG_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    process.env.POSTGRES_DATABASE_URL?.trim() ||
    'smart-cms-ai-config-fallback-key';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptApiKey(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptApiKey(payload?: string | null): string | null {
  if (!payload || !payload.startsWith('v1:')) return null;
  const parts = payload.split(':');
  if (parts.length !== 4) return null;
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const data = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Base URL must start with https:// or http://');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function resolveEnvKeyName(providerId: string, customEnvKeyName?: string | null): string | null {
  const candidate = customEnvKeyName?.trim().toUpperCase();
  if (candidate && ENV_KEY_NAME_REGEX.test(candidate)) {
    return candidate;
  }
  const preset = AI_PROVIDER_PRESETS.find((p) => p.id === providerId);
  return preset?.envKeyName || null;
}

function getEnvApiKeyForProvider(providerId: string, customEnvKeyName?: string | null): string | null {
  const envKeyName = resolveEnvKeyName(providerId, customEnvKeyName);
  if (!envKeyName) return null;
  const value = process.env[envKeyName]?.trim();
  return value || null;
}

/**
 * Safely upsert a single AI API key into the host/mounted .env file and update
 * process.env immediately so no restart is required. Never writes to PostgreSQL.
 */
export function upsertEnvFileKey(
  rawEnvKeyName: string,
  rawValue: string
): { filePath: string; fileName: string } {
  const envKeyName = rawEnvKeyName.trim().toUpperCase();
  if (!ENV_KEY_NAME_REGEX.test(envKeyName)) {
    throw new Error('Invalid Env Variable Name. Use UPPER_SNAKE_CASE (e.g. OPENROUTER_API_KEY).');
  }
  const cleanValue = rawValue.trim();
  if (!cleanValue) {
    throw new Error('API key value cannot be empty.');
  }
  if (/[\r\n\0]/.test(cleanValue)) {
    throw new Error('API key cannot contain newline or null characters.');
  }

  const explicitFile = process.env.CMS_AI_ENV_FILE?.trim();
  const envLocalPath = path.join(process.cwd(), '.env.local');
  const envPath = path.join(process.cwd(), '.env');
  const targetPath = explicitFile
    ? path.resolve(explicitFile)
    : fs.existsSync(envLocalPath)
      ? envLocalPath
      : envPath;

  const escaped = /[\s"'#\\]/.test(cleanValue) ? JSON.stringify(cleanValue) : cleanValue;
  const newLine = `${envKeyName}=${escaped}`;
  const lineRegex = new RegExp(`^\\s*(?:export\\s+)?${envKeyName}\\s*=.*$`);

  let existingContent = '';
  if (fs.existsSync(targetPath)) {
    existingContent = fs.readFileSync(targetPath, 'utf8');
  }
  const eol = existingContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = existingContent ? existingContent.split(/\r?\n/) : [];
  let replaced = false;
  const nextLines = lines.map((line) => {
    if (!replaced && lineRegex.test(line)) {
      replaced = true;
      return newLine;
    }
    return line;
  });
  if (!replaced) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== '') {
      nextLines.push(newLine);
    } else if (nextLines.length > 0) {
      nextLines[nextLines.length - 1] = newLine;
    } else {
      nextLines.push(newLine);
    }
    nextLines.push('');
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, nextLines.join(eol), 'utf8');

  // Live reload inside the current Node process.
  process.env[envKeyName] = cleanValue;

  return { filePath: targetPath, fileName: path.basename(targetPath) };
}

export function defaultAiConfigDocument(): AiConfigDocument {
  const envStatus = getEnvStatus();
  return {
    version: 1,
    providers: [],
    hiddenPresets: [],
    crimeGpt: {
      providerId: 'openrouter',
      defaultModel: envStatus.crimeGptModelEnv,
      fallbackModels: ['deepseek/deepseek-v4.1-flash-1214'],
      enabled: true,
    },
    analysis: {
      providerId: 'gemini',
      model: envStatus.geminiModelEnv,
      enabled: true,
    },
    speechToText: {
      engine: 'gemini',
      providerId: 'gemini',
      model: envStatus.dictationModelEnv,
      fallbackToWhisper: true,
      enabled: true,
    },
    features: {},
    updatedAt: new Date().toISOString(),
    updatedBy: null,
  };
}

export function invalidateAiConfigCache(): void {
  cachedDoc = null;
}

export async function loadAiConfigDocument(opts?: { bypassCache?: boolean }): Promise<AiConfigDocument> {
  if (!opts?.bypassCache && cachedDoc && Date.now() < cachedDoc.expiresAt) {
    return cachedDoc.doc;
  }

  try {
    const row = await prisma.importedJsonDocument.findUnique({
      where: { path: AI_CONFIG_DOC_PATH },
      select: { payload: true },
    });
    const raw = row?.payload;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Partial<AiConfigDocument>;
      const fallback = defaultAiConfigDocument();
      const doc: AiConfigDocument = {
        version: 1,
        providers: Array.isArray(obj.providers) ? obj.providers : [],
        hiddenPresets: Array.isArray(obj.hiddenPresets)
          ? obj.hiddenPresets.filter((id): id is string => typeof id === 'string' && Boolean(id.trim()))
          : [],
        crimeGpt: {
          providerId: obj.crimeGpt?.providerId || fallback.crimeGpt.providerId,
          defaultModel: obj.crimeGpt?.defaultModel || fallback.crimeGpt.defaultModel,
          fallbackModels: Array.isArray(obj.crimeGpt?.fallbackModels)
            ? obj.crimeGpt!.fallbackModels.filter((m) => typeof m === 'string' && m.trim())
            : fallback.crimeGpt.fallbackModels,
          enabled: obj.crimeGpt?.enabled !== false,
        },
        analysis: {
          providerId: obj.analysis?.providerId || fallback.analysis.providerId,
          model: obj.analysis?.model || fallback.analysis.model,
          enabled: obj.analysis?.enabled !== false,
        },
        speechToText: {
          engine: obj.speechToText?.engine === 'whisper' ? 'whisper' : 'gemini',
          providerId: obj.speechToText?.providerId || fallback.speechToText.providerId,
          model: obj.speechToText?.model || fallback.speechToText.model,
          fallbackToWhisper: obj.speechToText?.fallbackToWhisper !== false,
          enabled: obj.speechToText?.enabled !== false,
        },
        features: obj.features && typeof obj.features === 'object' ? obj.features : {},
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : fallback.updatedAt,
        updatedBy: obj.updatedBy ?? null,
      };
      cachedDoc = { doc, expiresAt: Date.now() + CACHE_TTL_MS };
      return doc;
    }
  } catch {
    // Fall back safely to env-derived defaults if DB read fails transiently.
  }

  const doc = defaultAiConfigDocument();
  cachedDoc = { doc, expiresAt: Date.now() + 3_000 };
  return doc;
}

export async function saveAiConfigDocument(doc: AiConfigDocument, actorId?: string | null): Promise<AiConfigDocument> {
  const next: AiConfigDocument = {
    ...doc,
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: actorId ?? doc.updatedBy ?? null,
  };
  await prisma.importedJsonDocument.upsert({
    where: { path: AI_CONFIG_DOC_PATH },
    create: { path: AI_CONFIG_DOC_PATH, payload: next as unknown as object },
    update: { payload: next as unknown as object },
  });
  cachedDoc = { doc: next, expiresAt: Date.now() + CACHE_TTL_MS };
  return next;
}

export function sanitizeProviders(doc: AiConfigDocument): SanitizedAiProvider[] {
  return doc.providers.map((p) => {
    const envKeyName = resolveEnvKeyName(p.id, p.envKeyName);
    const hasEnvKey = Boolean(getEnvApiKeyForProvider(p.id, p.envKeyName));
    return {
      id: p.id,
      displayName: p.displayName,
      mode: p.mode,
      protocol: p.protocol,
      baseUrl: p.baseUrl,
      envKeyName,
      hasKey: hasEnvKey,
      keySource: hasEnvKey ? 'env' : 'none',
      apiKeyHint: envKeyName
        ? hasEnvKey
          ? `From VM .env (${envKeyName})`
          : `Missing in VM .env (${envKeyName})`
        : null,
      models: p.models,
      modelMeta: p.modelMeta || {},
      enabled: p.enabled !== false,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  });
}

export function getEnvStatus() {
  return {
    hasGeminiEnv: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasOpenRouterEnv: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    hasOpenAiEnv: Boolean(process.env.OPENAI_API_KEY?.trim()),
    hasAnthropicEnv: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
    geminiModelEnv:
      process.env.CMS_GEMINI_MODEL?.trim() ||
      process.env.CMS_CASE_ANALYSIS_MODEL?.trim() ||
      process.env.CMS_EVIDENCE_MODEL?.trim() ||
      'gemini-3.8-flash',
    dictationModelEnv:
      process.env.CMS_DICTATION_MODEL?.trim() ||
      process.env.CMS_EVIDENCE_MODEL?.trim() ||
      'gemini-3.5-flash-lite',
    crimeGptModelEnv: process.env.CMS_CRIMEGPT_MODEL?.trim() || 'z-ai/glm-5.3-flashx-legal',
    externalAiAllowed:
      process.env.NODE_ENV !== 'production' || process.env.CMS_ALLOW_EXTERNAL_AI_PROCESSING === 'true',
  };
}

export interface ResolvedAiRuntime {
  providerId: string;
  displayName: string;
  protocol: AiApiProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  fallbackModels: string[];
  source: 'env';
  enabled: boolean;
}

export async function resolveProviderCredentials(providerId: string): Promise<{
  providerId: string;
  displayName: string;
  protocol: AiApiProtocol;
  baseUrl: string;
  envKeyName: string | null;
  apiKey: string | null;
  models: string[];
  source: 'env' | 'none';
  enabled: boolean;
} | null> {
  const doc = await loadAiConfigDocument();
  const stored = doc.providers.find((p) => p.id === providerId);
  if (stored) {
    const envKeyName = resolveEnvKeyName(stored.id, stored.envKeyName);
    const apiKey = getEnvApiKeyForProvider(stored.id, stored.envKeyName);
    return {
      providerId: stored.id,
      displayName: stored.displayName,
      protocol: stored.protocol,
      baseUrl: stored.baseUrl,
      envKeyName,
      apiKey,
      models: stored.models,
      source: apiKey ? 'env' : 'none',
      enabled: stored.enabled !== false,
    };
  }

  const preset = AI_PROVIDER_PRESETS.find((p) => p.id === providerId);
  if (!preset) return null;
  const envKeyName = preset.envKeyName || null;
  const envKey = getEnvApiKeyForProvider(preset.id);
  return {
    providerId: preset.id,
    displayName: preset.displayName,
    protocol: preset.protocol,
    baseUrl: preset.baseUrl,
    envKeyName,
    apiKey: envKey,
    models: preset.defaultModels,
    source: envKey ? 'env' : 'none',
    enabled: true,
  };
}

export async function resolveFeatureRuntime(featureId: AiFeatureId): Promise<ResolvedAiRuntime | null> {
  const doc = await loadAiConfigDocument();
  const meta = AI_FEATURES_CATALOG.find((f) => f.id === featureId);
  if (!meta) return null;

  const isCrimeGpt = featureId === 'crimegpt';
  const binding: AiFeatureBinding | undefined = isCrimeGpt
    ? {
        providerId: doc.crimeGpt.providerId,
        model: doc.crimeGpt.defaultModel,
        fallbackModels: doc.crimeGpt.fallbackModels,
        enabled: doc.crimeGpt.enabled,
      }
    : doc.features[featureId];

  const targetProviderId = binding?.providerId || meta.defaultEngine;
  const creds = await resolveProviderCredentials(targetProviderId);
  if (!creds || !creds.apiKey) return null;

  const envStatus = getEnvStatus();
  const envDefaultModel =
    featureId === 'crimegpt'
      ? envStatus.crimeGptModelEnv
      : featureId === 'dictation'
        ? envStatus.dictationModelEnv
        : meta.defaultEngine === 'gemini'
          ? envStatus.geminiModelEnv
          : meta.defaultModel;

  const model = binding?.model?.trim() || envDefaultModel;
  const fallbackModels = (binding?.fallbackModels || [])
    .map((m) => m.trim())
    .filter((m, idx, arr) => Boolean(m) && m !== model && arr.indexOf(m) === idx);

  return {
    providerId: creds.providerId,
    displayName: creds.displayName,
    protocol: creds.protocol,
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    model,
    fallbackModels,
    source: 'env',
    enabled: binding ? binding.enabled !== false && creds.enabled : creds.enabled,
  };
}

export async function fetchModelsFromEndpoint(params: {
  protocol: AiApiProtocol;
  baseUrl: string;
  apiKey: string;
}): Promise<string[]> {
  const baseUrl = normalizeBaseUrl(params.baseUrl);
  const signal = AbortSignal.timeout(15_000);

  if (params.protocol === 'gemini_native') {
    const url = `${baseUrl}/models?key=${encodeURIComponent(params.apiKey.trim())}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store', signal });
    if (!res.ok) {
      throw new Error(`Failed to fetch Gemini models (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as { models?: Array<{ name?: string }> };
    return (body.models || [])
      .map((m) => (m.name || '').replace(/^models\//, '').trim())
      .filter(Boolean)
      .sort();
  }

  if (params.protocol === 'anthropic_messages') {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        'x-api-key': params.apiKey.trim(),
        'anthropic-version': '2023-06-01',
      },
      cache: 'no-store',
      signal,
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch Anthropic models (HTTP ${res.status}).`);
    }
    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    return (body.data || []).map((m) => (m.id || '').trim()).filter(Boolean).sort();
  }

  // OpenAI Chat Completions compatible (/models)
  const res = await fetch(`${baseUrl}/models`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${params.apiKey.trim()}`,
    },
    cache: 'no-store',
    signal,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch models (HTTP ${res.status}).`);
  }
  const body = (await res.json()) as { data?: Array<{ id?: string }> };
  return (body.data || []).map((m) => (m.id || '').trim()).filter(Boolean).sort();
}

export async function callUnifiedTextModel(params: {
  protocol: AiApiProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  system?: string;
  userPrompt: string;
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  extraHeaders?: Record<string, string>;
}): Promise<{ text: string; model: string; status: number }> {
  const baseUrl = normalizeBaseUrl(params.baseUrl);
  const signal = AbortSignal.timeout(params.timeoutMs ?? 20_000);

  if (params.protocol === 'gemini_native') {
    const endpoint = `${baseUrl}/models/${encodeURIComponent(params.model)}:generateContent`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey.trim(),
        ...(params.extraHeaders || {}),
      },
      cache: 'no-store',
      signal,
      body: JSON.stringify({
        ...(params.system ? { systemInstruction: { parts: [{ text: params.system }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
        generationConfig: {
          temperature: params.temperature ?? 0,
          maxOutputTokens: params.maxTokens ?? 4096,
          ...(params.json ? { responseMimeType: 'application/json' } : {}),
        },
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return { text: errBody, model: params.model, status: res.status };
    }
    const body = await res.json();
    const candidate = body.candidates?.[0];
    const reply = (candidate?.content?.parts || [])
      .map((part: { text?: string; thought?: boolean }) => (part.thought ? '' : part.text ?? ''))
      .join('')
      .trim();
    return {
      text: params.json ? reply.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim() : reply,
      model: params.model,
      status: res.status,
    };
  }

  if (params.protocol === 'anthropic_messages') {
    const endpoint = `${baseUrl}/messages`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        ...(params.extraHeaders || {}),
      },
      cache: 'no-store',
      signal,
      body: JSON.stringify({
        model: params.model,
        max_tokens: params.maxTokens ?? 4096,
        temperature: params.temperature ?? 0,
        ...(params.system ? { system: params.system } : {}),
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return { text: errBody, model: params.model, status: res.status };
    }
    const body = await res.json();
    const reply = (body.content || [])
      .filter((c: { type?: string }) => c.type === 'text')
      .map((c: { text?: string }) => c.text || '')
      .join('')
      .trim();
    return {
      text: params.json ? reply.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim() : reply,
      model: params.model,
      status: res.status,
    };
  }

  // OpenAI Chat Completions compatible
  const endpoint = `${baseUrl}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey.trim()}`,
      ...(params.extraHeaders || {}),
    },
    cache: 'no-store',
    signal,
    body: JSON.stringify({
      model: params.model,
      temperature: params.temperature ?? 0,
      max_tokens: params.maxTokens ?? 8192,
      ...(params.json ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        ...(params.system ? [{ role: 'system', content: params.system }] : []),
        { role: 'user', content: params.userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    return { text: errBody, model: params.model, status: res.status };
  }
  const body = await res.json();
  const reply = (body.choices?.[0]?.message?.content || '').trim();
  return {
    text: params.json ? reply.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim() : reply,
    model: params.model,
    status: res.status,
  };
}
