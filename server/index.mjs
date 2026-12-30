/**
 * Humanize Workspace — Local Full-Stack Backend Server (127.0.0.1:8787)
 *
 * Powers real local testing on http://127.0.0.1:5173 (proxied via Vite /api/*)
 * WITHOUT requiring Supabase deployment first.
 *
 * Supported AI Rewrite Providers (keys kept strictly server-side in .env.local):
 *   - groq       (https://api.groq.com/openai/v1, default: llama-3.3-70b-versatile)
 *   - modal      (custom Modal OpenAI-compatible gateway URL, e.g. Groq proxy on Modal)
 *   - openai     (https://api.openai.com/v1)
 *   - anthropic  (https://api.anthropic.com)
 *   - gemini     (https://generativelanguage.googleapis.com/v1beta)
 *   - compatible (any OpenAI-compatible URL, e.g. Ollama / Together / OpenRouter)
 *
 * Supported AI Detector Providers (NEVER fabricated, NEVER averaged):
 *   - gptzero      (POST https://api.gptzero.me/v2/predict/text)
 *   - originality  (POST https://api.originality.ai/api/v1/scan/ai)
 *   - copyleaks    (POST https://api.copyleaks.com/v2/writer-detector/{scanId}/check)
 *   - modal        (POST <MODAL_BASE_URL>/detect)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { analyzeDocumentLocally } from './document-analyzer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_LOCAL_PATH = path.join(ROOT_DIR, '.env.local');
const DATA_DIR = path.join(ROOT_DIR, 'server', 'data');
const HISTORY_PATH = path.join(DATA_DIR, 'history.json');
const PORT = Number(process.env.HW_API_PORT ?? 8787);
const HOST = '127.0.0.1';

// NO hard word cap — documents of any length are auto-chunked!
const CHUNK_TARGET_WORDS = 520;
const INTER_CHUNK_DELAY_MS = 1200;

const GROQ_FALLBACK_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
  'openai/gpt-oss-20b',
];

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Load & save server-side .env.local (never exposed to browser JS)
// ---------------------------------------------------------------------------
const serverSecrets = {
  AI_PROVIDER: process.env.AI_PROVIDER ?? 'groq',
  AI_API_KEY: process.env.AI_API_KEY ?? '',
  AI_MODEL: process.env.AI_MODEL ?? '',
  AI_BASE_URL: process.env.AI_BASE_URL ?? '',
  MODAL_BASE_URL: process.env.MODAL_BASE_URL ?? '',
  MODAL_TOKEN: process.env.MODAL_TOKEN ?? '',
  GPTZERO_API_KEY: process.env.GPTZERO_API_KEY ?? '',
  ORIGINALITY_API_KEY: process.env.ORIGINALITY_API_KEY ?? '',
  COPYLEAKS_TOKEN: process.env.COPYLEAKS_TOKEN ?? '',
};

const SECRET_KEYS = Object.keys(serverSecrets);

function loadEnvLocal() {
  if (!fs.existsSync(ENV_LOCAL_PATH)) return;
  const raw = fs.readFileSync(ENV_LOCAL_PATH, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (SECRET_KEYS.includes(key)) {
      serverSecrets[key] = val;
    }
  }
}

function saveEnvLocal(updates) {
  const existing = fs.existsSync(ENV_LOCAL_PATH) ? fs.readFileSync(ENV_LOCAL_PATH, 'utf8') : '';
  const map = new Map();
  for (const line of existing.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq !== -1) map.set(t.slice(0, eq).trim(), t.slice(eq + 1).trim());
  }
  for (const [k, v] of Object.entries(updates)) {
    if (!SECRET_KEYS.includes(k)) continue;
    const str = String(v ?? '').trim();
    serverSecrets[k] = str;
    if (str) map.set(k, str);
    else map.delete(k);
  }
  const out = [
    '# Humanize Workspace local server secrets (DO NOT COMMIT)',
    ...[...map.entries()].map(([k, v]) => `${k}=${v}`),
    '',
  ].join('\n');
  fs.writeFileSync(ENV_LOCAL_PATH, out, 'utf8');
}

loadEnvLocal();

function readHistory() {
  try {
    if (!fs.existsSync(HISTORY_PATH)) return [];
    const data = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeHistory(items) {
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(items.slice(0, 200), null, 2), 'utf8');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function countWords(text) {
  const t = String(text ?? '').trim();
  return t ? t.split(/\s+/).filter(Boolean).length : 0;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': 'http://127.0.0.1:5173',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function readBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

function chunkParagraphs(text, targetWords = CHUNK_TARGET_WORDS) {
  const paragraphs = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const chunks = [];
  let current = [];
  let currentWords = 0;

  for (const p of paragraphs) {
    const wc = countWords(p);
    if (current.length > 0 && currentWords + wc > targetWords) {
      chunks.push(current.join('\n\n'));
      current = [p];
      currentWords = wc;
    } else {
      current.push(p);
      currentWords += wc;
    }
  }
  if (current.length > 0) chunks.push(current.join('\n\n'));
  return chunks.length ? chunks : [text];
}

// ---------------------------------------------------------------------------
// Prompt builders (matching Supabase Edge Functions)
// ---------------------------------------------------------------------------
const LANG_NAMES = {
  en: 'English', es: 'Spanish', fr: 'French', pt: 'Portuguese',
  de: 'German', it: 'Italian', pl: 'Polish', uk: 'Ukrainian',
};

const REWRITE_GUIDES = {
  quality: 'Quality mode: Careful, restrained edits smoothing phrasing and flow while staying close to the source sentence structure.',
  balanced: 'Balanced mode: Substantially improve natural rhythm, clarity, and sentence variety while keeping every claim, citation, and paragraph intact.',
  max: 'Max mode: Deeply restructure sentences and cadence to remove stiff, repetitive, or formulaic patterns while keeping 100% of factual meaning intact.',
};

const WRITING_GUIDES = {
  default: 'Match the natural complexity appropriate for the source text and tone.',
  easy: 'Use plain, direct vocabulary and clear, concise sentences.',
  fairly_easy: 'Use approachable wording with minimal unnecessary jargon.',
  fairly_difficult: 'Use articulate, nuanced phrasing suitable for educated readers.',
  very_difficult: 'Use elevated, precise, discipline-appropriate syntax for expert readers.',
};

const TONE_GUIDES = {
  natural: 'Sound authentic, clear, and thoughtfully written—neither stiff nor overly casual.',
  academic: 'Maintain rigorous scholarly tone. Preserve technical terminology, hedging, quotations, clinical details, in-text citations, and references verbatim.',
  professional: 'Crisp, confident workplace prose without filler.',
  conversational: 'Warm, relaxed everyday phrasing with natural contractions where fitting.',
  formal: 'Polished, authoritative, objective language without colloquialisms.',
  simple: 'Straightforward words and shorter sentences while keeping every key fact.',
  persuasive: 'Strengthen clarity, logical momentum, and emphasis without exaggerating claims.',
};

const PARAPHRASE_GUIDES = {
  standard: 'Rewrite naturally with fresh wording while preserving meaning, tone, and approximate length.',
  academic: 'Paraphrase into precise academic prose. Retain technical terms, numbers, clinical facts, quotations, and citations verbatim.',
  formal: 'Rewrite in elevated, polished formal language suitable for official reports and documents.',
  simple: 'Simplify wording and sentence structure for accessibility without dropping essential facts.',
  flowing: 'Prioritize seamless transitions, rhythmic sentence variety, and cohesive paragraph continuity.',
  expand: 'Elaborate carefully to improve explanations and transitions WITHOUT inventing statistics, citations, or factual evidence.',
  shorten: 'Condense tightly by removing redundancy while retaining every core point and citation.',
};

function buildHumanizeSystem({ rewriteLevel, writingLevel, tone, language, customStyle }) {
  const styleBlock = customStyle?.trim()
    ? `\nAUTHOR VOICE SAMPLE (mirror cadence, sentence length variation, and word choice ONLY — do not copy facts verbatim):\n"""\n${customStyle.trim()}\n"""`
    : '';
  return [
    'You are a senior editorial rewriter for Humanize Workspace.',
    'Rewrite the provided text so it reads naturally, clearly, and coherently with genuine sentence-length variation.',
    REWRITE_GUIDES[rewriteLevel] ?? REWRITE_GUIDES.balanced,
    `Writing level: ${WRITING_GUIDES[writingLevel] ?? WRITING_GUIDES.default}`,
    `Tone: ${TONE_GUIDES[tone] ?? TONE_GUIDES.natural}`,
    `Output language: ${LANG_NAMES[language] ?? 'English'}.`,
    'CRITICAL INTEGRITY RULES:',
    '- Preserve factual accuracy, dates, vital signs, numbers, proper nouns, direct quotes, in-text citations (e.g. (NICE, 2016), [1]), URLs, and reference lists verbatim.',
    '- Never fabricate references, clinical facts, statistics, or personal experiences.',
    '- Preserve paragraph breaks, headings, and lists.',
    '- Output ONLY the rewritten text with no preamble, no quotes around the whole answer, and no commentary.',
    styleBlock,
  ].filter(Boolean).join('\n');
}

function buildParaphraseSystem({ mode, language }) {
  return [
    'You are a precision paraphrasing assistant for Humanize Workspace.',
    `SELECTED MODE: ${String(mode || 'standard').toUpperCase()}`,
    PARAPHRASE_GUIDES[mode] ?? PARAPHRASE_GUIDES.standard,
    `Output language: ${LANG_NAMES[language] ?? 'English'}.`,
    'CRITICAL INTEGRITY RULES:',
    '- Preserve factual accuracy, dates, figures, proper nouns, quotes, in-text citations, and references verbatim.',
    '- Never invent evidence, citations, or claims not present in the source.',
    '- Preserve paragraph structure, headings, and lists.',
    '- Output ONLY the paraphrased text with no preamble or meta-commentary.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Provider-independent LLM execution (Groq / Modal / OpenAI / Anthropic / Gemini)
// ---------------------------------------------------------------------------
function resolveAIProviderConfig() {
  const provider = (serverSecrets.AI_PROVIDER || 'groq').toLowerCase();
  const modalBase = serverSecrets.MODAL_BASE_URL.replace(/\/+$/, '');

  if (provider === 'modal') {
    if (!modalBase) {
      return { ok: false, message: 'Modal endpoint URL is not set. Open Settings → Providers & Connections and enter your Modal URL (e.g. https://<you>--humanize-workspace-api-fastapi-app.modal.run).' };
    }
    return {
      ok: true,
      provider: 'modal',
      baseUrl: modalBase.endsWith('/v1') ? modalBase : `${modalBase}/v1`,
      apiKey: serverSecrets.MODAL_TOKEN || serverSecrets.AI_API_KEY || '',
      model: serverSecrets.AI_MODEL || 'openai/gpt-oss-120b',
    };
  }

  if (provider === 'groq') {
    if (!serverSecrets.AI_API_KEY) {
      return { ok: false, message: 'Groq API key is not configured yet. Open Settings → Providers & Connections and paste your Groq key (gsk_...), or route Groq through Modal.' };
    }
    return {
      ok: true,
      provider: 'groq',
      baseUrl: (serverSecrets.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
      apiKey: serverSecrets.AI_API_KEY,
      model: serverSecrets.AI_MODEL || 'openai/gpt-oss-120b',
    };
  }

  if (provider === 'anthropic') {
    if (!serverSecrets.AI_API_KEY) {
      return { ok: false, message: 'Anthropic API key is not configured. Add it in Settings → Providers & Connections.' };
    }
    return {
      ok: true,
      provider: 'anthropic',
      baseUrl: (serverSecrets.AI_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, ''),
      apiKey: serverSecrets.AI_API_KEY,
      model: serverSecrets.AI_MODEL || 'claude-3-5-sonnet-latest',
    };
  }

  if (provider === 'gemini') {
    if (!serverSecrets.AI_API_KEY) {
      return { ok: false, message: 'Gemini API key is not configured. Add it in Settings → Providers & Connections.' };
    }
    return {
      ok: true,
      provider: 'gemini',
      baseUrl: (serverSecrets.AI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
      apiKey: serverSecrets.AI_API_KEY,
      model: serverSecrets.AI_MODEL || 'gemini-2.0-flash',
    };
  }

  // OpenAI or any OpenAI-compatible URL (Ollama, Together, OpenRouter, vLLM)
  const baseUrl = (serverSecrets.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const isLocal = /localhost|127\.0\.0\.1/.test(baseUrl);
  if (!serverSecrets.AI_API_KEY && !isLocal) {
    return { ok: false, message: `${provider.toUpperCase()} API key is not configured. Add it in Settings → Providers & Connections.` };
  }
  return {
    ok: true,
    provider,
    baseUrl,
    apiKey: serverSecrets.AI_API_KEY || 'local-no-key',
    model: serverSecrets.AI_MODEL || (isLocal ? 'llama3.2' : 'gpt-4.1-mini'),
  };
}

function parseRetryAfterMs(bodyText, retryHeader) {
  if (retryHeader) {
    const secs = Number(retryHeader);
    if (Number.isFinite(secs) && secs > 0) return Math.min(25000, Math.ceil(secs * 1000) + 400);
  }
  const m = String(bodyText ?? '').match(/try again in\s+([\d.]+)\s*(ms|s)/i);
  if (m) {
    const val = Number(m[1]);
    if (Number.isFinite(val)) {
      return Math.min(25000, Math.ceil(m[2].toLowerCase() === 'ms' ? val : val * 1000) + 500);
    }
  }
  return 6000;
}

async function callSingleChunk({ system, user, temperature = 0.55, maxTokens = 2048, modelOverride = null }) {
  const cfg = resolveAIProviderConfig();
  if (!cfg.ok) {
    const err = new Error(cfg.message);
    err.status = 503;
    err.code = 'AI_NOT_CONFIGURED';
    throw err;
  }

  const activeModel = modelOverride || cfg.model;
  const maxAttempts = cfg.provider === 'groq' || cfg.provider === 'modal' ? 4 : 2;
  let lastErr = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      let text = '';
      if (cfg.provider === 'anthropic') {
        const res = await fetch(`${cfg.baseUrl}/v1/messages`, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': cfg.apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: activeModel,
            max_tokens: maxTokens,
            temperature,
            system,
            messages: [{ role: 'user', content: user }],
          }),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          const err = new Error(`Anthropic returned HTTP ${res.status}: ${body.slice(0, 200)}`);
          err.status = 502;
          throw err;
        }
        const json = await res.json();
        text = Array.isArray(json?.content) ? json.content.map((c) => c?.text ?? '').join('').trim() : '';
      } else if (cfg.provider === 'gemini') {
        const url = `${cfg.baseUrl}/models/${encodeURIComponent(activeModel)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: { temperature, maxOutputTokens: maxTokens },
          }),
        });
        if (!res.ok) {
          const body = await res.text().catch(() => '');
          const err = new Error(`Gemini returned HTTP ${res.status}: ${body.slice(0, 200)}`);
          err.status = 502;
          throw err;
        }
        const json = await res.json();
        text = json?.candidates?.[0]?.content?.parts?.map((p) => p?.text ?? '').join('').trim() ?? '';
      } else {
        const headers = { 'Content-Type': 'application/json' };
        if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
        const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
          method: 'POST',
          signal: controller.signal,
          headers,
          body: JSON.stringify({
            model: activeModel,
            temperature,
            max_tokens: maxTokens,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          }),
        });

        if (res.status === 429) {
          const body = await res.text().catch(() => '');
          const waitMs = parseRetryAfterMs(body, res.headers.get('retry-after'));
          lastErr = new Error(
            `Rate limit hit on ${activeModel}. Wait ~${Math.ceil(waitMs / 1000)}s or reduce chunk size.`,
          );
          lastErr.status = 429;
          lastErr.code = 'RATE_LIMITED';
          if (attempt < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
          throw lastErr;
        }

        if (!res.ok) {
          const body = await res.text().catch(() => '');
          const err = new Error(`${cfg.provider} returned HTTP ${res.status}: ${body.slice(0, 240)}`);
          err.status = res.status === 401 ? 401 : 502;
          throw err;
        }
        const json = await res.json();
        text = typeof json?.choices?.[0]?.message?.content === 'string'
          ? json.choices[0].message.content.trim()
          : '';
      }

      if (!text) {
        const err = new Error('The AI provider returned an empty response.');
        err.status = 502;
        throw err;
      }

      return { text, provider: cfg.provider, model: activeModel };
    } catch (err) {
      if (err?.code === 'RATE_LIMITED' && attempt < maxAttempts - 1) {
        lastErr = err;
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr ?? new Error('AI request failed after retries.');
}

function splitProtectedAndProse(rawText) {
  const paragraphs = String(rawText ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  const blocks = [];
  let inReferences = false;

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const trimmed = p.trim();
    if (!trimmed) continue;
    const firstLine = trimmed.split('\n')[0].trim();
    const wc = countWords(trimmed);

    if (/^(references|bibliography|works cited|reference list)\s*:?$/i.test(firstLine)) {
      inReferences = true;
      blocks.push({ kind: 'protected', text: trimmed, reason: 'references' });
      continue;
    }
    if (inReferences) {
      blocks.push({ kind: 'protected', text: trimmed, reason: 'references' });
      continue;
    }
    if (/^(table\s+\d+|figure\s+\d+|fig\.\s+\d+)\b/i.test(firstLine) && wc < 90) {
      blocks.push({ kind: 'protected', text: trimmed, reason: 'caption' });
      continue;
    }
    if (i <= 2 && wc <= 45 && /(student name|student id|module:|submission date|submission id|page \d+ of)/i.test(trimmed)) {
      blocks.push({ kind: 'protected', text: trimmed, reason: 'cover' });
      continue;
    }
    if (!trimmed.includes('\n') && wc <= 12 && !/[.!?]$/.test(trimmed)) {
      blocks.push({ kind: 'protected', text: trimmed, reason: 'heading' });
      continue;
    }
    blocks.push({ kind: 'prose', text: trimmed });
  }
  return blocks;
}

function verifyRewriteIntegrity(sourceText, rewrittenText) {
  const extractCitations = (t) => {
    const found = new Set();
    const paren = t.match(/\([^)]*\b(?:19|20)\d{2}[a-z]?\b[^)]*\)/g) ?? [];
    for (const group of paren) {
      const years = group.match(/\b(?:19|20)\d{2}[a-z]?\b/g) ?? [];
      for (const y of years) found.add(y);
    }
    const bracket = t.match(/\[\d+(?:[\s,–-]+\d+)*\]/g) ?? [];
    for (const b of bracket) found.add(b.replace(/\s+/g, ''));
    return found;
  };

  const extractCriticalNumbers = (t) => {
    const matches = t.match(/\b\d+(?:[./]\d+)?\s*(?:°C|mmHg|bpm|%|mmol\/L|ml|mg|kg|trials|adults)\b/gi) ?? [];
    return [...new Set(matches.map((m) => m.replace(/\s+/g, ' ').trim()))];
  };

  const srcCites = extractCitations(sourceText);
  const outCites = extractCitations(rewrittenText);
  const missingCitations = [...srcCites].filter((c) => !outCites.has(c));

  const srcNums = extractCriticalNumbers(sourceText);
  const normOut = rewrittenText.replace(/\s+/g, '').toLowerCase();
  const missingNumbers = srcNums.filter((n) => !normOut.includes(n.replace(/\s+/g, '').toLowerCase()));

  return {
    citationsChecked: srcCites.size,
    citationsPreserved: missingCitations.length === 0,
    missingCitations: missingCitations.slice(0, 12),
    numbersChecked: srcNums.length,
    numbersPreserved: missingNumbers.length === 0,
    missingNumbers: missingNumbers.slice(0, 12),
  };
}

function chooseOptimalModel({ tool, mode, rewriteLevel, tone, wordCount }) {
  // Server-side smart auto-routing (users never need to pick a model!):
  // 1) Long docs (>700 words) or structural modes ("max", "flowing", "expand")
  //    route to Qwen 3.8 27B (nearly 2x faster + strongest structural rewrite + lower TPM load).
  // 2) Short-to-medium Academic / Formal / Quality prose routes to GPT-OSS 120B
  //    for maximum formal polish and British spelling fidelity.
  // 3) If either hits 429, fallback automatically rotates through all live models.
  const heavyDoc = wordCount > 700;
  const structuralMode =
    rewriteLevel === 'max' ||
    mode === 'flowing' ||
    mode === 'expand' ||
    (tool === 'paraphraser' && mode === 'simple');
  const formalShort =
    !heavyDoc &&
    (tone === 'academic' ||
      tone === 'formal' ||
      mode === 'academic' ||
      mode === 'formal' ||
      rewriteLevel === 'quality');

  if (heavyDoc || structuralMode) {
    return ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  }
  if (formalShort) {
    return ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
  }
  return ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
}

async function callChunkedRewrite({ text, system, temperature, expandFactor = 1.3, routing = {} }) {
  const started = Date.now();
  const cfg = resolveAIProviderConfig();
  const blocks = splitProtectedAndProse(text);
  const protectedCount = blocks.filter((b) => b.kind === 'protected').length;

  const proseBlocks = blocks.map((b, idx) => ({ ...b, idx })).filter((b) => b.kind === 'prose');
  const finalOutputs = new Array(blocks.length);
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].kind === 'protected') finalOutputs[i] = blocks[i].text;
  }

  const chunks = [];
  let cur = [];
  let curWords = 0;
  for (const pb of proseBlocks) {
    const wc = countWords(pb.text);
    if (cur.length > 0 && curWords + wc > CHUNK_TARGET_WORDS) {
      chunks.push(cur);
      cur = [pb];
      curWords = wc;
    } else {
      cur.push(pb);
      curWords += wc;
    }
  }
  if (cur.length > 0) chunks.push(cur);

  const totalWords = countWords(text);
  const smartChain =
    cfg.ok && (cfg.provider === 'modal' || cfg.provider === 'groq')
      ? chooseOptimalModel({ ...routing, wordCount: totalWords })
      : [cfg.ok ? cfg.model : ''];

  let meta = { provider: '', model: '' };
  const SEP = '\n\n[[HW_PARA_SEP]]\n\n';

  for (let i = 0; i < chunks.length; i++) {
    const group = chunks[i];
    const joined = group.length === 1 ? group[0].text : group.map((g) => g.text).join(SEP);
    const wc = countWords(joined);
    const maxTokens = Math.min(2600, Math.max(384, Math.ceil(wc * 1.75 * expandFactor)));
    const groupSystem =
      group.length > 1
        ? `${system}\nKeep every [[HW_PARA_SEP]] delimiter on its own line in exact order.`
        : system;

    let result = null;
    let lastErr = null;
    for (const candidateModel of smartChain) {
      try {
        result = await callSingleChunk({
          system: groupSystem,
          user: joined,
          temperature,
          maxTokens,
          modelOverride: candidateModel || null,
        });
        break;
      } catch (err) {
        lastErr = err;
        // Rotate seamlessly to next smart-routed model on rate limit or transient model failure
        if (err?.status === 429 || err?.status === 404 || err?.status === 502) {
          continue;
        }
        throw err;
      }
    }
    if (!result) throw lastErr ?? new Error('All routing attempts failed.');

    let finalChunkText = result.text;
    let finalChunkModel = result.model;

    // Two-Pass Editorial Refinement Pipeline (hidden from user!):
    // On Humanizer Balanced/Max runs with modest chunk sizes, Pass 1 (Qwen 3.8 27B)
    // restructures syntax & breaks uniform rhythm, and Pass 2 (GPT-OSS 120B) polishes
    // academic fluency & locks original terminology/spelling. Degrades cleanly on 429.
    const enableTwoPass =
      cfg.ok &&
      (cfg.provider === 'modal' || cfg.provider === 'groq') &&
      routing.tool === 'humanizer' &&
      (routing.rewriteLevel === 'balanced' || routing.rewriteLevel === 'max') &&
      totalWords <= 1800 &&
      result.model === 'qwen/qwen3.8-27b';

    if (enableTwoPass) {
      try {
        const polishSystem = [
          'You are a senior academic copy-editor performing a final polish pass.',
          'Refine phrasing for authentic human cadence, natural transitions, and varied sentence lengths (mix short punchy sentences with longer analytical ones).',
          'Remove any leftover stiff or formulaic transition words (e.g., "Furthermore", "Moreover", "Additionally", "In conclusion", "It is essential that").',
          'Preserve original spelling convention (British vs American), ALL in-text citations, numbers, units, and clinical facts verbatim.',
          'Do NOT add meta-commentary or invent facts.',
          group.length > 1 ? 'Keep every [[HW_PARA_SEP]] delimiter on its own line in exact order.' : '',
        ].filter(Boolean).join('\n');

        const polished = await callSingleChunk({
          system: polishSystem,
          user: result.text,
          temperature: 0.45,
          maxTokens,
          modelOverride: 'openai/gpt-oss-120b',
        });
        if (polished?.text?.trim()) {
          finalChunkText = polished.text.trim();
          finalChunkModel = 'qwen/qwen3.8-27b -> openai/gpt-oss-120b';
        }
      } catch {
        // Keep strong Pass 1 output silently if Pass 2 hits rate limit
      }
    }

    if (group.length === 1) {
      finalOutputs[group[0].idx] = finalChunkText;
    } else {
      const splitParts = finalChunkText.split(/\[\[HW_PARA_SEP\]\]/).map((s) => s.trim()).filter(Boolean);
      if (splitParts.length === group.length) {
        group.forEach((g, idx) => { finalOutputs[g.idx] = splitParts[idx]; });
      } else {
        finalOutputs[group[0].idx] = finalChunkText.replace(/\[\[HW_PARA_SEP\]\]/g, '\n\n').trim();
        for (let k = 1; k < group.length; k++) finalOutputs[group[k].idx] = '';
      }
    }

    meta = { provider: result.provider, model: finalChunkModel };
    if (i < chunks.length - 1) {
      await new Promise((r) => setTimeout(r, INTER_CHUNK_DELAY_MS));
    }
  }

  const outputText = finalOutputs.filter((s) => typeof s === 'string' && s.trim()).join('\n\n');
  const integrityCheck = verifyRewriteIntegrity(
    proseBlocks.map((p) => p.text).join('\n\n'),
    outputText,
  );

  return {
    outputText,
    provider: meta.provider,
    model: meta.model,
    chunksProcessed: chunks.length,
    protectedSectionsSkipped: protectedCount,
    integrityCheck,
    latencyMs: Date.now() - started,
  };
}

// ---------------------------------------------------------------------------
// Real AI Detector Provider Adapters (never averaged, never fabricated!)
// ---------------------------------------------------------------------------
async function runGPTZero(text) {
  const key = serverSecrets.GPTZERO_API_KEY;
  if (!key) return { provider: 'gptzero', name: 'GPTZero', status: 'not_configured', message: 'Provider not configured. Add GPTZERO_API_KEY in Settings → Providers.' };
  const started = Date.now();
  try {
    const res = await fetch('https://api.gptzero.me/v2/predict/text', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ document: text, multilinguality: true }),
    });
    if (!res.ok) return { provider: 'gptzero', name: 'GPTZero', status: 'error', message: `Analysis unavailable (HTTP ${res.status}).` };
    const json = await res.json();
    const doc = json?.documents?.[0];
    if (!doc) return { provider: 'gptzero', name: 'GPTZero', status: 'error', message: 'Analysis unavailable (empty payload).' };
    return {
      provider: 'gptzero',
      name: 'GPTZero',
      status: 'ok',
      modelVersion: json.version ?? 'v2',
      scannedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      classification: doc.predicted_class ?? null,
      aiProbability: typeof doc.class_probabilities?.ai === 'number' ? doc.class_probabilities.ai : null,
      humanProbability: typeof doc.class_probabilities?.human === 'number' ? doc.class_probabilities.human : null,
      mixedProbability: typeof doc.class_probabilities?.mixed === 'number' ? doc.class_probabilities.mixed : null,
      confidenceCategory: doc.confidence_category ?? null,
      summary: doc.result_message ?? null,
      sentences: Array.isArray(doc.sentences)
        ? doc.sentences.map((s) => ({
            text: s.sentence,
            aiProbability: typeof s.generated_prob === 'number' ? s.generated_prob : null,
            flagged: Boolean(s.highlight_sentence_for_ai),
          }))
        : [],
    };
  } catch {
    return { provider: 'gptzero', name: 'GPTZero', status: 'error', message: 'Analysis unavailable (network error).' };
  }
}

async function runOriginality(text) {
  const key = serverSecrets.ORIGINALITY_API_KEY;
  if (!key) return { provider: 'originality', name: 'Originality.ai', status: 'not_configured', message: 'Provider not configured. Add ORIGINALITY_API_KEY in Settings → Providers.' };
  const started = Date.now();
  try {
    const res = await fetch('https://api.originality.ai/api/v1/scan/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OAI-API-KEY': key },
      body: JSON.stringify({ content: text }),
    });
    if (!res.ok) return { provider: 'originality', name: 'Originality.ai', status: 'error', message: `Analysis unavailable (HTTP ${res.status}).` };
    const json = await res.json();
    const ai = typeof json?.score?.ai === 'number' ? json.score.ai : null;
    const original = typeof json?.score?.original === 'number' ? json.score.original : null;
    return {
      provider: 'originality',
      name: 'Originality.ai',
      status: 'ok',
      modelVersion: json.aiModelVersion ?? 'v1',
      scannedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      classification: ai !== null ? (ai >= 0.65 ? 'ai' : ai >= 0.35 ? 'mixed' : 'human') : null,
      aiProbability: ai,
      humanProbability: original,
      mixedProbability: null,
      confidenceCategory: null,
      summary: ai !== null ? `Originality.ai returned ${Math.round(ai * 100)}% AI likelihood estimate.` : null,
      sentences: [],
    };
  } catch {
    return { provider: 'originality', name: 'Originality.ai', status: 'error', message: 'Analysis unavailable (network error).' };
  }
}

async function runCopyleaks(text) {
  const token = serverSecrets.COPYLEAKS_TOKEN;
  if (!token) return { provider: 'copyleaks', name: 'Copyleaks', status: 'not_configured', message: 'Provider not configured. Add COPYLEAKS_TOKEN in Settings → Providers.' };
  const started = Date.now();
  const scanId = `hw-${crypto.randomUUID().slice(0, 12)}`;
  try {
    const res = await fetch(`https://api.copyleaks.com/v2/writer-detector/${scanId}/check`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, sandbox: false, explain: true, sensitivity: 2 }),
    });
    if (!res.ok) return { provider: 'copyleaks', name: 'Copyleaks', status: 'error', message: `Analysis unavailable (HTTP ${res.status}).` };
    const json = await res.json();
    const results = Array.isArray(json?.results) ? json.results : [];
    const spans = [];
    let aiChars = 0;
    let totalChars = 0;
    for (const r of results) {
      const starts = r?.text?.chars?.starts ?? [];
      const lengths = r?.text?.chars?.lengths ?? [];
      for (let i = 0; i < starts.length; i++) {
        const len = lengths[i] ?? 0;
        totalChars += len;
        if (r.classification === 2) aiChars += len;
        spans.push({
          text: text.slice(starts[i], starts[i] + len),
          aiProbability: null,
          flagged: r.classification === 2,
        });
      }
    }
    const aiRatio = totalChars > 0 ? aiChars / totalChars : null;
    return {
      provider: 'copyleaks',
      name: 'Copyleaks',
      status: 'ok',
      modelVersion: json.modelVersion ?? 'v2',
      scannedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      classification: aiRatio !== null ? (aiRatio >= 0.6 ? 'ai' : aiRatio >= 0.2 ? 'mixed' : 'human') : null,
      aiProbability: aiRatio,
      humanProbability: aiRatio !== null ? 1 - aiRatio : null,
      mixedProbability: null,
      confidenceCategory: null,
      summary: 'Span-level classification returned by Copyleaks v2.',
      sentences: spans,
    };
  } catch {
    return { provider: 'copyleaks', name: 'Copyleaks', status: 'error', message: 'Analysis unavailable (network error).' };
  }
}

async function runModalDetector(text) {
  const base = serverSecrets.MODAL_BASE_URL.replace(/\/+$/, '');
  if (!base) {
    return [
      {
        provider: 'primary',
        name: 'AI Writing Detector',
        status: 'not_configured',
        message: 'Detector temporarily unavailable.',
      },
    ];
  }
  const started = Date.now();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (serverSecrets.MODAL_TOKEN) headers.Authorization = `Bearer ${serverSecrets.MODAL_TOKEN}`;
    const res = await fetch(`${base}/detect`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text }),
    });
    if (!res.ok) {
      return [
        {
          provider: 'primary',
          name: 'AI Writing Detector',
          status: 'error',
          message: `Analysis unavailable (HTTP ${res.status}).`,
        },
      ];
    }
    const json = await res.json();
    const latencyMs = Date.now() - started;
    const rawList = Array.isArray(json.detectors) && json.detectors.length ? json.detectors : [json];
    const forensics = json.forensics ?? null;

    return {
      providers: rawList.map((d) => {
        if (d.status === 'error') {
          return {
            provider: d.provider || 'primary',
            name: d.name || 'AI Writing Detector',
            status: 'error',
            message: d.message || 'Analysis unavailable.',
          };
        }
        return {
          provider: d.provider || 'primary',
          name: d.name || 'AI Writing Detector',
          status: 'ok',
          modelVersion: d.modelVersion || 'dual-sliding-window',
          scannedAt: new Date().toISOString(),
          latencyMs,
          classification: d.classification ?? null,
          aiProbability: typeof d.overallAiProbability === 'number' ? d.overallAiProbability : null,
          humanProbability: typeof d.overallAiProbability === 'number' ? 1 - d.overallAiProbability : null,
          mixedProbability: null,
          confidenceCategory: d.confidenceCategory ?? null,
          summary: d.summary ?? null,
          sentences: Array.isArray(d.sentences) ? d.sentences : [],
        };
      }),
      forensics,
    };
  } catch {
    return [
      {
        provider: 'primary',
        name: 'AI Writing Detector',
        status: 'error',
        message: 'Analysis unavailable (could not reach analysis engine).',
      },
    ];
  }
}

// ---------------------------------------------------------------------------
// Document extraction (.txt, .md, .docx, .pdf)
// ---------------------------------------------------------------------------
async function extractDocumentText(filename, base64Data) {
  const ext = String(filename ?? '').split('.').pop()?.toLowerCase() ?? '';
  const buffer = Buffer.from(String(base64Data ?? ''), 'base64');

  if (ext === 'txt' || ext === 'md') {
    return buffer.toString('utf8');
  }
  if (ext === 'docx') {
    const mammothMod = await import('mammoth');
    const mammoth = mammothMod.default ?? mammothMod;
    const result = await mammoth.extractRawText({ buffer });
    return result.value ?? '';
  }
  if (ext === 'pdf') {
    const pdfMod = await import('pdf-parse');
    // Support both pdf-parse v1 function export and v2 PDFParse class export
    if (typeof pdfMod.PDFParse === 'function') {
      const parser = new pdfMod.PDFParse({ data: buffer });
      const res = await parser.getText();
      return res?.text ?? '';
    }
    const pdfParse = pdfMod.default ?? pdfMod;
    const res = await pdfParse(buffer);
    return res?.text ?? '';
  }

  throw new Error(`Unsupported file type ".${ext}". Upload PDF, DOCX, TXT, or MD.`);
}

// ---------------------------------------------------------------------------
// HTTP Router
// ---------------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'OPTIONS') {
    return sendJson(res, 200, { ok: true });
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      const ai = resolveAIProviderConfig();
      return sendJson(res, 200, {
        ok: true,
        localBackend: true,
        aiConfigured: ai.ok,
        aiProvider: ai.ok ? ai.provider : serverSecrets.AI_PROVIDER,
        aiModel: ai.ok ? ai.model : serverSecrets.AI_MODEL || null,
        wordCap: null,
        detectors: {
          gptzero: Boolean(serverSecrets.GPTZERO_API_KEY),
          originality: Boolean(serverSecrets.ORIGINALITY_API_KEY),
          copyleaks: Boolean(serverSecrets.COPYLEAKS_TOKEN),
          modal: Boolean(serverSecrets.MODAL_BASE_URL),
        },
      });
    }

    if (pathname === '/api/config' && req.method === 'GET') {
      // Never return raw secret values — only safe masked/boolean state!
      return sendJson(res, 200, {
        aiProvider: serverSecrets.AI_PROVIDER || 'groq',
        aiModel: serverSecrets.AI_MODEL || '',
        aiBaseUrl: serverSecrets.AI_BASE_URL || '',
        modalBaseUrl: serverSecrets.MODAL_BASE_URL || '',
        hasAiApiKey: Boolean(serverSecrets.AI_API_KEY),
        hasModalToken: Boolean(serverSecrets.MODAL_TOKEN),
        hasGptzeroKey: Boolean(serverSecrets.GPTZERO_API_KEY),
        hasOriginalityKey: Boolean(serverSecrets.ORIGINALITY_API_KEY),
        hasCopyleaksToken: Boolean(serverSecrets.COPYLEAKS_TOKEN),
        localStoragePath: '.env.local',
      });
    }

    if (pathname === '/api/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const allowed = {};
      const fieldMap = {
        aiProvider: 'AI_PROVIDER',
        aiApiKey: 'AI_API_KEY',
        aiModel: 'AI_MODEL',
        aiBaseUrl: 'AI_BASE_URL',
        modalBaseUrl: 'MODAL_BASE_URL',
        modalToken: 'MODAL_TOKEN',
        gptzeroApiKey: 'GPTZERO_API_KEY',
        originalityApiKey: 'ORIGINALITY_API_KEY',
        copyleaksToken: 'COPYLEAKS_TOKEN',
      };
      for (const [inKey, envKey] of Object.entries(fieldMap)) {
        if (typeof body[inKey] === 'string') {
          allowed[envKey] = body[inKey];
        }
      }
      saveEnvLocal(allowed);
      return sendJson(res, 200, { ok: true, message: 'Saved locally to .env.local (server-side only).' });
    }

    if (pathname === '/api/test-connection' && req.method === 'POST') {
      try {
        const resObj = await callSingleChunk({
          system: 'Reply with exactly: OK',
          user: 'Connection check',
          temperature: 0,
          maxTokens: 256,
        });
        return sendJson(res, 200, {
          ok: true,
          provider: resObj.provider,
          model: resObj.model,
          message: `Connected to ${resObj.provider} (${resObj.model}).`,
        });
      } catch (err) {
        return sendJson(res, err.status ?? 502, { ok: false, message: err.message });
      }
    }

    if (pathname === '/api/models' && req.method === 'GET') {
      const cfg = resolveAIProviderConfig();
      if (cfg.ok && cfg.provider === 'modal') {
        const headers = {};
        if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
        const base = serverSecrets.MODAL_BASE_URL.replace(/\/+$/, '');
        const resp = await fetch(`${base}/v1/models`, { headers });
        if (resp.ok) {
          const json = await resp.json();
          const chatModels = (json.data ?? []).filter(
            (m) => m.active !== false && !/(whisper|orpheus|prompt-guard)/i.test(m.id),
          );
          return sendJson(res, 200, { provider: 'modal', models: chatModels });
        }
      }
      return sendJson(res, 200, {
        provider: serverSecrets.AI_PROVIDER || 'groq',
        models: GROQ_FALLBACK_MODELS.map((id) => ({ id, context_window: 131072 })),
      });
    }

    if (pathname === '/api/humanize' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text ?? '').trim();
      if (!text) return sendJson(res, 400, { error: 'EMPTY_TEXT', message: 'Please enter text to humanize.' });
      const wc = countWords(text);

      const system = buildHumanizeSystem({
        rewriteLevel: body.rewriteLevel ?? 'balanced',
        writingLevel: body.writingLevel ?? 'default',
        tone: body.tone ?? 'natural',
        language: body.language ?? 'en',
        customStyle: body.customStyle ?? '',
      });
      const temperature = body.rewriteLevel === 'quality' ? 0.35 : body.rewriteLevel === 'max' ? 0.78 : 0.58;

      const result = await callChunkedRewrite({
        text,
        system,
        temperature,
        expandFactor: 1.35,
        routing: { tool: 'humanizer', rewriteLevel: body.rewriteLevel ?? 'balanced', tone: body.tone ?? 'natural' },
      });
      return sendJson(res, 200, {
        jobId: crypto.randomUUID(),
        projectId: null,
        tool: 'humanizer',
        mode: body.rewriteLevel ?? 'balanced',
        outputText: result.outputText,
        inputWordCount: wc,
        outputWordCount: countWords(result.outputText),
        chunksProcessed: result.chunksProcessed,
        protectedSectionsSkipped: result.protectedSectionsSkipped,
        integrityCheck: result.integrityCheck,
        latencyMs: result.latencyMs,
        provider: result.provider,
        model: result.model,
      });
    }

    if (pathname === '/api/paraphrase' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text ?? '').trim();
      if (!text) return sendJson(res, 400, { error: 'EMPTY_TEXT', message: 'Please enter text to paraphrase.' });
      const wc = countWords(text);

      const mode = body.mode ?? 'standard';
      const system = buildParaphraseSystem({ mode, language: body.language ?? 'en' });
      const temperature = mode === 'academic' || mode === 'formal' ? 0.35 : mode === 'expand' ? 0.65 : 0.5;
      const expandFactor = mode === 'expand' ? 1.9 : mode === 'shorten' ? 0.85 : 1.3;

      const result = await callChunkedRewrite({
        text,
        system,
        temperature,
        expandFactor,
        routing: { tool: 'paraphraser', mode },
      });
      return sendJson(res, 200, {
        jobId: crypto.randomUUID(),
        projectId: null,
        tool: 'paraphraser',
        mode,
        outputText: result.outputText,
        inputWordCount: wc,
        outputWordCount: countWords(result.outputText),
        chunksProcessed: result.chunksProcessed,
        protectedSectionsSkipped: result.protectedSectionsSkipped,
        integrityCheck: result.integrityCheck,
        latencyMs: result.latencyMs,
        provider: result.provider,
        model: result.model,
      });
    }

    if (pathname === '/api/analyze-document' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text ?? '').trim();
      if (!text) return sendJson(res, 400, { error: 'EMPTY_TEXT', message: 'Please paste text or upload a document to analyze.' });
      return sendJson(res, 200, analyzeDocumentLocally(text));
    }

    if (pathname === '/api/detect' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = String(body.text ?? '').trim();
      if (!text) return sendJson(res, 400, { error: 'EMPTY_TEXT', message: 'Please provide text to scan.' });

      const localAnalysis = analyzeDocumentLocally(text);
      const requested = Array.isArray(body.providers) && body.providers.length
        ? body.providers
        : ['gptzero', 'originality', 'copyleaks', 'modal'];

      const tasks = [];
      if (requested.includes('gptzero')) tasks.push(runGPTZero(text));
      if (requested.includes('originality')) tasks.push(runOriginality(text));
      if (requested.includes('copyleaks')) tasks.push(runCopyleaks(text));
      if (requested.includes('modal')) tasks.push(runModalDetector(text));

      const rawResults = await Promise.all(tasks);
      let forensics = null;
      const providers = [];
      for (const r of rawResults) {
        if (r && typeof r === 'object' && Array.isArray(r.providers)) {
          providers.push(...r.providers);
          if (r.forensics) forensics = r.forensics;
        } else if (Array.isArray(r)) {
          providers.push(...r);
        } else if (r) {
          providers.push(r);
        }
      }
      return sendJson(res, 200, {
        scannedAt: new Date().toISOString(),
        wordsAnalyzed: localAnalysis.documentStats.qualifyingWords,
        totalWords: localAnalysis.documentStats.totalWords,
        providers,
        forensics,
        localAnalysis,
        caution:
          'AI detectors can produce false positives, especially on formal academic writing and non-native English. Treat every score as an indicator requiring human review, never proof of misconduct.',
      });
    }

    if (pathname === '/api/extract-document' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const text = await extractDocumentText(body.filename, body.contentBase64);
      return sendJson(res, 200, {
        filename: body.filename,
        text: text.trim(),
        wordCount: countWords(text),
        charCount: text.length,
      });
    }

    if (pathname === '/api/history' && req.method === 'GET') {
      return sendJson(res, 200, { projects: readHistory() });
    }

    if (pathname === '/api/history' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const items = readHistory();
      const project = {
        id: crypto.randomUUID(),
        tool: body.tool === 'paraphraser' ? 'paraphraser' : 'humanizer',
        mode: String(body.mode ?? 'standard'),
        title: String(body.title ?? '').trim() || String(body.sourceText ?? '').split(/\s+/).slice(0, 7).join(' ') || 'Untitled draft',
        source_text: String(body.sourceText ?? ''),
        output_text: String(body.outputText ?? ''),
        source_word_count: countWords(body.sourceText ?? ''),
        output_word_count: countWords(body.outputText ?? ''),
        settings: body.settings ?? {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      items.unshift(project);
      writeHistory(items);
      return sendJson(res, 201, { project });
    }

    if (pathname.startsWith('/api/history/') && req.method === 'DELETE') {
      const id = pathname.split('/').pop();
      const next = readHistory().filter((item) => item.id !== id);
      writeHistory(next);
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'NOT_FOUND', message: `Unknown route: ${pathname}` });
  } catch (err) {
    const status = err?.status ?? (err?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 500);
    return sendJson(res, status, {
      error: err?.code ?? 'SERVER_ERROR',
      message: err?.message ?? 'Unexpected server error.',
    });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Humanize Workspace local API running at http://${HOST}:${PORT}`);
});
