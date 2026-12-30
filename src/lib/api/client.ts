import { isSupabaseConfigured, supabase } from '@/lib/supabase/client';
import type {
  ApiErrorShape,
  HumanizeRequest,
  ParaphraseRequest,
  RewriteResponse,
  UsageSummary,
  UsageTransaction,
  UserPreferences,
  WritingProject,
} from '@/types';

export class WorkspaceApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'WorkspaceApiError';
  }
}

export interface LocalHealth {
  ok: boolean;
  localBackend: boolean;
  aiConfigured: boolean;
  aiProvider: string;
  aiModel: string | null;
  wordCap: number | null;
  turnstileEnabled?: boolean;
  hasVerificationPass?: boolean;
  detectors: {
    gptzero: boolean;
    originality: boolean;
    copyleaks: boolean;
    modal: boolean;
  };
}

export interface ProviderConfigState {
  aiProvider: string;
  aiModel: string;
  aiBaseUrl: string;
  modalBaseUrl: string;
  hasAiApiKey: boolean;
  hasModalToken: boolean;
  hasGptzeroKey: boolean;
  hasOriginalityKey: boolean;
  hasCopyleaksToken: boolean;
  localStoragePath: string;
}

export interface DetectorSentence {
  text: string;
  aiProbability: number | null;
  flagged: boolean;
}

export interface DetectorProviderResult {
  provider: 'gptzero' | 'originality' | 'copyleaks' | 'modal' | 'primary' | 'paraphrase';
  name: string;
  status: 'ok' | 'not_configured' | 'error' | 'scanning';
  message?: string;
  modelVersion?: string;
  scannedAt?: string;
  latencyMs?: number;
  classification?: string | null;
  aiProbability?: number | null;
  humanProbability?: number | null;
  mixedProbability?: number | null;
  confidenceCategory?: string | null;
  summary?: string | null;
  sentences?: DetectorSentence[];
}

export interface LocalDocumentAnalysis {
  generatedAt: string;
  disclaimer: string;
  documentStats: {
    totalWords: number;
    totalChars: number;
    qualifyingWords: number;
    excludedWords: number;
    paragraphCount: number;
    proseParagraphCount: number;
    sentenceCount: number;
    referenceCount: number;
  };
  readability: {
    fleschReadingEase: number;
    fleschKincaidGrade: number;
    avgSentenceLength: number;
    sentenceLengthStdDev: number;
    burstinessRatio: number;
    typeTokenRatio: number;
    passiveVoicePercent: number;
  };
  styleSignals: {
    repeatedStarters: Array<{ word: string; count: number }>;
    formulaicPhrases: Array<{ phrase: string; count: number }>;
    elevatedSentenceCount: number;
    moderateSentenceCount: number;
    sentences: Array<{
      index: number;
      text: string;
      wordCount: number;
      signalLevel: 'low' | 'moderate' | 'elevated';
      signalScore: number;
      reasons: string[];
    }>;
  };
  sections: Array<{
    index: number;
    type: string;
    heading: string;
    wordCount: number;
    qualifying: boolean;
    preview: string;
    sentenceCount?: number;
    avgSentenceLength?: number;
    burstinessCV?: number;
    formulaicCount?: number;
    riskLevel?: 'low' | 'moderate' | 'elevated';
  }>;
  citations: {
    inTextCount: number;
    uniqueInTextCount: number;
    referenceCount: number;
    commaConsistent: boolean;
    withCommaCount: number;
    withoutCommaCount: number;
    styleIssues: Array<{ type: string; excerpt: string; message: string }>;
    unmatchedCitations: Array<{ raw: string; author: string; year: string; message: string }>;
    uncitedReferences: Array<{ text: string; author: string; year: string; message: string }>;
    referencesWithoutLinkCount: number;
    references: Array<{ text: string; author: string; year: string; hasDoiOrUrl: boolean; accessDate: string | null }>;
  };
  proofreading: Array<{
    type: string;
    severity: string;
    excerpt: string;
    match: string;
    suggestion: string;
    message: string;
  }>;
}

export interface TokenHighlight {
  t: string;
  /** 0=top-10, 1=top-100, 2=top-1000, 3=>1000, -1=anchor */
  b: -1 | 0 | 1 | 2 | 3;
  r?: number;
  lp?: number;
}

export interface NeuralForensics {
  qualifyingWords: number;
  excludedWords: number;
  documentPerplexity: number;
  curvatureScore?: number;
  meanEntropy?: number;
  meanSentencePerplexity: number;
  perplexityBurstinessStd: number;
  perplexityBurstinessCV: number;
  minSentencePerplexity: number;
  maxSentencePerplexity: number;
  wordLengthEntropy: number;
  tokenRankBuckets: {
    top10: number;
    top100: number;
    top1000: number;
    surprisingGt1000: number;
    tokensAnalyzed: number;
  };
  tokenHighlights?: TokenHighlight[];
  sentenceScores?: Array<{ text: string; perplexity: number }>;
  mostPredictableSentences: Array<{ text: string; perplexity: number }>;
}

export interface DetectionReportResponse {
  scannedAt: string;
  wordsAnalyzed: number;
  totalWords: number;
  providers: DetectorProviderResult[];
  forensics?: NeuralForensics | null;
  localAnalysis: LocalDocumentAnalysis;
  caution: string;
}

async function localFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      credentials: 'same-origin',
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new WorkspaceApiError(
      'LOCAL_SERVER_OFFLINE',
      'Local API server is not running. Start it with `npm run server` (port 8787).',
      0,
    );
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const err = payload as Partial<ApiErrorShape & { error?: string }> | null;
    throw new WorkspaceApiError(
      err?.error ?? err?.code ?? 'REQUEST_FAILED',
      err?.message ?? `Request failed with HTTP ${res.status}.`,
      res.status,
    );
  }
  return payload as T;
}

async function getAccessToken(): Promise<string> {
  if (!supabase || !isSupabaseConfigured) {
    throw new WorkspaceApiError('SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.', 503);
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new WorkspaceApiError('AUTH_REQUIRED', 'Please sign in to continue.', 401);
  }
  return token;
}

async function invokeEdgeFunction<T>(
  name: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; idempotencyKey?: string } = {},
): Promise<T> {
  const token = await getAccessToken();
  const baseUrl = (import.meta.env.VITE_SUPABASE_URL as string).replace(/\/+$/, '');
  const publishableKey =
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string) ||
    (import.meta.env.VITE_SUPABASE_ANON_KEY as string);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    apikey: publishableKey,
    'Content-Type': 'application/json',
  };
  if (options.idempotencyKey) headers['x-idempotency-key'] = options.idempotencyKey;

  const response = await fetch(`${baseUrl}/functions/v1/${name}`, {
    method: options.method ?? 'POST',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const err = payload as Partial<ApiErrorShape & { error?: string }> | null;
    throw new WorkspaceApiError(
      err?.error ?? err?.code ?? 'REQUEST_FAILED',
      err?.message ?? `Request failed with HTTP ${response.status}.`,
      response.status,
    );
  }
  return payload as T;
}

// Local server health & provider management
export async function fetchLocalHealth(): Promise<LocalHealth | null> {
  try {
    return await localFetch<LocalHealth>('/api/health');
  } catch {
    return null;
  }
}

export async function fetchProviderConfig(): Promise<ProviderConfigState> {
  return localFetch<ProviderConfigState>('/api/config');
}

export async function saveProviderConfig(input: Partial<{
  aiProvider: string;
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl: string;
  modalBaseUrl: string;
  modalToken: string;
  gptzeroApiKey: string;
  originalityApiKey: string;
  copyleaksToken: string;
}>): Promise<{ ok: boolean; message: string }> {
  return localFetch('/api/config', { method: 'POST', body: JSON.stringify(input) });
}

export async function testProviderConnection(): Promise<{ ok: boolean; provider?: string; model?: string; message: string }> {
  return localFetch('/api/test-connection', { method: 'POST' });
}

// Document extraction & AI detection
export async function extractDocumentFile(file: File): Promise<{ filename: string; text: string; wordCount: number; charCount: number }> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'txt' || ext === 'md') {
    const text = await file.text();
    return {
      filename: file.name,
      text: text.trim(),
      wordCount: text.trim() ? text.trim().split(/\s+/).length : 0,
      charCount: text.length,
    };
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const contentBase64 = btoa(binary);
  return localFetch('/api/extract-document', {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, contentBase64 }),
  });
}

export async function runDocumentAnalysis(text: string): Promise<LocalDocumentAnalysis> {
  return localFetch<LocalDocumentAnalysis>('/api/analyze-document', {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export async function runAIDetection(
  text: string,
  providers?: Array<'gptzero' | 'originality' | 'copyleaks' | 'modal'>,
  options?: { onWarming?: (attempt: number) => void; turnstileToken?: string },
): Promise<DetectionReportResponse> {
  const maxAttempts = options?.turnstileToken ? 1 : 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await localFetch<DetectionReportResponse>('/api/detect', {
        method: 'POST',
        body: JSON.stringify({
          text,
          providers,
          turnstileToken: options?.turnstileToken,
        }),
      });
    } catch (err) {
      lastErr = err;
      const status = err instanceof WorkspaceApiError ? err.status : 0;
      const retryable = status === 502 || status === 503 || status === 504;
      if (retryable && attempt < maxAttempts) {
        options?.onWarming?.(attempt + 1);
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

// Rewriting endpoints (uses Supabase Edge Functions if configured & signed in, otherwise local server!)
export async function runHumanize(input: HumanizeRequest): Promise<RewriteResponse> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      const key = input.idempotencyKey ?? crypto.randomUUID();
      return invokeEdgeFunction<RewriteResponse>('humanize-text', {
        method: 'POST',
        body: { ...input, idempotencyKey: key },
        idempotencyKey: key,
      });
    }
  }
  return localFetch<RewriteResponse>('/api/humanize', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function runParaphrase(input: ParaphraseRequest): Promise<RewriteResponse> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      const key = input.idempotencyKey ?? crypto.randomUUID();
      return invokeEdgeFunction<RewriteResponse>('paraphrase-text', {
        method: 'POST',
        body: { ...input, idempotencyKey: key },
        idempotencyKey: key,
      });
    }
  }
  return localFetch<RewriteResponse>('/api/paraphrase', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchUsageSummary(): Promise<UsageSummary> {
  return invokeEdgeFunction<UsageSummary>('get-usage', { method: 'GET' });
}

const LOCAL_HISTORY_KEY = 'hw_saved_history_v1';

function readBrowserHistory(): WritingProject[] {
  try {
    const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeBrowserHistory(items: WritingProject[]): void {
  try {
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(items.slice(0, 100)));
  } catch {
    // Storage quota full or unavailable — ignore silently
  }
}

function wordCountSimple(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/).filter(Boolean).length : 0;
}

export async function fetchWritingHistory(): Promise<WritingProject[]> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      const res = await invokeEdgeFunction<{ projects: WritingProject[] }>('get-writing-history', { method: 'GET' });
      return res.projects ?? [];
    }
  }
  try {
    const res = await localFetch<{ projects: WritingProject[] }>('/api/history');
    if (Array.isArray(res.projects) && res.projects.length > 0) return res.projects;
  } catch {
    // Fallback to browser localStorage
  }
  return readBrowserHistory();
}

export async function saveWritingProject(input: {
  tool: 'humanizer' | 'paraphraser';
  mode: string;
  title?: string;
  sourceText: string;
  outputText: string;
  settings: Record<string, unknown>;
}): Promise<WritingProject> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      const res = await invokeEdgeFunction<{ project: WritingProject }>('save-writing', {
        method: 'POST',
        body: input,
      });
      return res.project;
    }
  }
  try {
    const res = await localFetch<{ project: WritingProject }>('/api/history', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (res?.project?.id) return res.project;
  } catch {
    // Stateless serverless deployment without Supabase — save in browser localStorage
  }
  const now = new Date().toISOString();
  const title =
    input.title?.trim() ||
    input.sourceText.trim().split(/\s+/).slice(0, 8).join(' ') ||
    `${input.tool} draft`;
  const project: WritingProject = {
    id: crypto.randomUUID(),
    tool: input.tool,
    mode: input.mode,
    title,
    source_text: input.sourceText,
    output_text: input.outputText,
    source_word_count: wordCountSimple(input.sourceText),
    output_word_count: wordCountSimple(input.outputText),
    settings: input.settings,
    created_at: now,
    updated_at: now,
  };
  writeBrowserHistory([project, ...readBrowserHistory()]);
  return project;
}

export async function deleteWritingProject(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) {
      const { error } = await supabase.from('writing_projects').delete().eq('id', id);
      if (error) throw new WorkspaceApiError('DELETE_FAILED', error.message);
      return;
    }
  }
  try {
    await localFetch(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    // Stateless serverless deployment — ignore remote delete error
  }
  writeBrowserHistory(readBrowserHistory().filter((item) => item.id !== id));
}

export async function fetchUsageTransactions(): Promise<UsageTransaction[]> {
  if (!supabase || !isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('usage_transactions')
    .select('id, tx_type, words_delta, tool, mode, note, created_at')
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) return [];
  return (data ?? []) as UsageTransaction[];
}

export async function fetchUserPreferences(userId: string): Promise<UserPreferences | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('user_preferences')
    .select(
      'default_rewrite_level, default_writing_level, default_tone, default_language, custom_style_enabled, custom_style_sample, auto_save_history, retention_days',
    )
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return null;
  return data as UserPreferences;
}

export async function updateUserPreferences(
  userId: string,
  prefs: Partial<UserPreferences>,
): Promise<UserPreferences> {
  if (!supabase) throw new WorkspaceApiError('SUPABASE_NOT_CONFIGURED', 'Supabase is not configured.');
  const { data, error } = await supabase
    .from('user_preferences')
    .upsert({ user_id: userId, ...prefs }, { onConflict: 'user_id' })
    .select(
      'default_rewrite_level, default_writing_level, default_tone, default_language, custom_style_enabled, custom_style_sample, auto_save_history, retention_days',
    )
    .single();
  if (error) throw new WorkspaceApiError('PREFS_SAVE_FAILED', error.message);
  return data as UserPreferences;
}
