/**
 * Humanize Workspace — Production Netlify Serverless API
 *
 * Powers ALL /api/* routes on Netlify using server-side env vars ONLY:
 *   MODAL_BASE_URL  (e.g. https://ibeekay1993--humanize-workspace-api-fastapi-app.us-east.modal.run)
 *   MODAL_TOKEN     (matches Modal secret PROXY_TOKEN)
 *
 * Zero secrets are ever exposed in browser JS.
 */

import crypto from 'node:crypto';
import { analyzeDocumentLocally } from '../../server/document-analyzer.mjs';

const CHUNK_TARGET_WORDS = 520;
const INTER_CHUNK_DELAY_MS = 1000;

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

function countWords(text) {
  const t = String(text ?? '').trim();
  return t ? t.split(/\s+/).filter(Boolean).length : 0;
}

function getModalConfig() {
  const baseUrl = (process.env.MODAL_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const token = (process.env.MODAL_TOKEN ?? '').trim();
  if (!baseUrl) return { ok: false, message: 'Server endpoint not configured.' };
  return { ok: true, baseUrl, token };
}

function jsonResp(statusCode, data) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(data),
  };
}

function splitProtectedAndProse(rawText) {
  const paragraphs = String(rawText ?? '').replace(/\r\n/g, '\n').split(/\n{2,}/);
  const blocks = [];
  let inReferences = false;
  for (let i = 0; i < paragraphs.length; i++) {
    const trimmed = paragraphs[i].trim();
    if (!trimmed) continue;
    const firstLine = trimmed.split('\n')[0].trim();
    const wc = countWords(trimmed);
    if (/^(references|bibliography|works cited|reference list)\s*:?$/i.test(firstLine)) {
      inReferences = true;
      blocks.push({ kind: 'protected', text: trimmed });
      continue;
    }
    if (inReferences) {
      blocks.push({ kind: 'protected', text: trimmed });
      continue;
    }
    if (/^(table\s+\d+|figure\s+\d+|fig\.\s+\d+)\b/i.test(firstLine) && wc < 90) {
      blocks.push({ kind: 'protected', text: trimmed });
      continue;
    }
    if (i <= 2 && wc <= 45 && /(student name|student id|module:|submission date|submission id|page \d+ of)/i.test(trimmed)) {
      blocks.push({ kind: 'protected', text: trimmed });
      continue;
    }
    if (!trimmed.includes('\n') && wc <= 12 && !/[.!?]$/.test(trimmed)) {
      blocks.push({ kind: 'protected', text: trimmed });
      continue;
    }
    blocks.push({ kind: 'prose', text: trimmed });
  }
  return blocks;
}

function verifyRewriteIntegrity(sourceText, rewrittenText) {
  const extractCitations = (t) => {
    const found = new Set();
    for (const group of t.match(/\([^)]*\b(?:19|20)\d{2}[a-z]?\b[^)]*\)/g) ?? []) {
      for (const y of group.match(/\b(?:19|20)\d{2}[a-z]?\b/g) ?? []) found.add(y);
    }
    for (const b of t.match(/\[\d+(?:[\s,–-]+\d+)*\]/g) ?? []) found.add(b.replace(/\s+/g, ''));
    return found;
  };
  const extractNums = (t) => [...new Set((t.match(/\b\d+(?:[./]\d+)?\s*(?:°C|mmHg|bpm|%|mmol\/L|ml|mg|kg)\b/gi) ?? []).map((m) => m.replace(/\s+/g, ' ').trim()))];
  const srcC = extractCitations(sourceText);
  const outC = extractCitations(rewrittenText);
  const missingCitations = [...srcC].filter((c) => !outC.has(c));
  const srcN = extractNums(sourceText);
  const normOut = rewrittenText.replace(/\s+/g, '').toLowerCase();
  const missingNumbers = srcN.filter((n) => !normOut.includes(n.replace(/\s+/g, '').toLowerCase()));
  return {
    citationsChecked: srcC.size,
    citationsPreserved: missingCitations.length === 0,
    missingCitations: missingCitations.slice(0, 12),
    numbersChecked: srcN.length,
    numbersPreserved: missingNumbers.length === 0,
    missingNumbers: missingNumbers.slice(0, 12),
  };
}

function chooseModelChain({ tool, mode, rewriteLevel, tone, wordCount }) {
  const heavyDoc = wordCount > 700;
  const structural = rewriteLevel === 'max' || mode === 'flowing' || mode === 'expand' || (tool === 'paraphraser' && mode === 'simple');
  const formalShort = !heavyDoc && (tone === 'academic' || tone === 'formal' || mode === 'academic' || mode === 'formal' || rewriteLevel === 'quality');
  if (heavyDoc || structural) return ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
  if (formalShort) return ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
  return ['qwen/qwen3.8-27b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
}

function parseRetryMs(bodyText, header) {
  if (header && Number.isFinite(Number(header))) return Math.min(20000, Math.ceil(Number(header) * 1000) + 400);
  const m = String(bodyText ?? '').match(/try again in\s+([\d.]+)\s*(ms|s)/i);
  if (m) return Math.min(20000, Math.ceil(m[2].toLowerCase() === 'ms' ? Number(m[1]) : Number(m[1]) * 1000) + 500);
  return 4000;
}

async function callModalChat({ system, user, model, temperature, maxTokens }) {
  const cfg = getModalConfig();
  if (!cfg.ok) throw Object.assign(new Error(cfg.message), { status: 503 });
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${cfg.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
    if (res.status === 429) {
      const txt = await res.text().catch(() => '');
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, parseRetryMs(txt, res.headers.get('retry-after'))));
        continue;
      }
      throw Object.assign(new Error('Rate limit reached. Please retry in a moment.'), { status: 429 });
    }
    if (!res.ok) {
      throw Object.assign(new Error(`Upstream returned HTTP ${res.status}`), { status: res.status });
    }
    const json = await res.json();
    const out = json?.choices?.[0]?.message?.content?.trim() ?? '';
    if (!out) throw Object.assign(new Error('Empty response received.'), { status: 502 });
    return out;
  }
  throw Object.assign(new Error('Request retries exhausted.'), { status: 429 });
}

async function runChunkedRewrite({ text, system, temperature, expandFactor, routing }) {
  const started = Date.now();
  const blocks = splitProtectedAndProse(text);
  const protectedCount = blocks.filter((b) => b.kind === 'protected').length;
  const proseBlocks = blocks.map((b, idx) => ({ ...b, idx })).filter((b) => b.kind === 'prose');
  const finalOutputs = new Array(blocks.length);
  blocks.forEach((b, i) => { if (b.kind === 'protected') finalOutputs[i] = b.text; });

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
  const chain = chooseModelChain({ ...routing, wordCount: totalWords });
  const SEP = '\n\n[[HW_PARA_SEP]]\n\n';
  let chosenModel = chain[0];

  for (let i = 0; i < chunks.length; i++) {
    const group = chunks[i];
    const joined = group.length === 1 ? group[0].text : group.map((g) => g.text).join(SEP);
    const wc = countWords(joined);
    const maxTokens = Math.min(2600, Math.max(384, Math.ceil(wc * 1.75 * expandFactor)));
    const sys = group.length > 1 ? `${system}\nKeep every [[HW_PARA_SEP]] delimiter on its own line in exact order.` : system;

    let out = null;
    for (const m of chain) {
      try {
        out = await callModalChat({ system: sys, user: joined, model: m, temperature, maxTokens });
        chosenModel = m;
        break;
      } catch (err) {
        if (err.status === 429 || err.status === 404 || err.status === 502) continue;
        throw err;
      }
    }
    if (!out) throw Object.assign(new Error('Rewriting engine is temporarily busy. Please try again.'), { status: 429 });

    // Optional Pass 2 polish on modest Balanced/Max Humanizer runs
    if (routing.tool === 'humanizer' && (routing.rewriteLevel === 'balanced' || routing.rewriteLevel === 'max') && totalWords <= 1800 && chosenModel === 'qwen/qwen3.8-27b') {
      try {
        const polishSys = [
          'You are a senior academic copy-editor performing a final polish pass.',
          'Refine phrasing for authentic human cadence, natural transitions, and varied sentence lengths.',
          'Remove leftover stiff transitions ("Furthermore", "Moreover", "Additionally", "In conclusion", "It is essential that").',
          'Preserve spelling convention, ALL in-text citations, numbers, units, and clinical facts verbatim.',
          group.length > 1 ? 'Keep every [[HW_PARA_SEP]] delimiter on its own line in exact order.' : '',
        ].filter(Boolean).join('\n');
        const polished = await callModalChat({ system: polishSys, user: out, model: 'openai/gpt-oss-120b', temperature: 0.45, maxTokens });
        if (polished) out = polished;
      } catch {
        // Keep strong Pass 1 output silently
      }
    }

    if (group.length === 1) {
      finalOutputs[group[0].idx] = out;
    } else {
      const parts = out.split(/\[\[HW_PARA_SEP\]\]/).map((s) => s.trim()).filter(Boolean);
      if (parts.length === group.length) group.forEach((g, idx) => { finalOutputs[g.idx] = parts[idx]; });
      else {
        finalOutputs[group[0].idx] = out.replace(/\[\[HW_PARA_SEP\]\]/g, '\n\n').trim();
        for (let k = 1; k < group.length; k++) finalOutputs[group[k].idx] = '';
      }
    }
    if (i < chunks.length - 1) await new Promise((r) => setTimeout(r, INTER_CHUNK_DELAY_MS));
  }

  const outputText = finalOutputs.filter((s) => typeof s === 'string' && s.trim()).join('\n\n');
  return {
    outputText,
    chunksProcessed: chunks.length,
    protectedSectionsSkipped: protectedCount,
    integrityCheck: verifyRewriteIntegrity(proseBlocks.map((p) => p.text).join('\n\n'), outputText),
    latencyMs: Date.now() - started,
  };
}

export async function handler(event) {
  const path = String(event.path ?? '').replace(/^\/\.netlify\/functions\/api/, '').replace(/^\/api/, '') || '/';
  const method = event.httpMethod ?? 'GET';

  try {
    if (path === '/health' && method === 'GET') {
      const cfg = getModalConfig();
      return jsonResp(200, {
        ok: true,
        localBackend: false,
        aiConfigured: cfg.ok,
        aiProvider: 'auto',
        aiModel: null,
        wordCap: null,
        detectors: { gptzero: false, originality: false, copyleaks: false, modal: cfg.ok },
      });
    }

    const body = event.body ? JSON.parse(event.body) : {};

    if (path === '/analyze-document' && method === 'POST') {
      const text = String(body.text ?? '').trim();
      if (!text) return jsonResp(400, { error: 'EMPTY_TEXT', message: 'Please paste text or upload a document.' });
      return jsonResp(200, analyzeDocumentLocally(text));
    }

    if (path === '/extract-document' && method === 'POST') {
      const ext = String(body.filename ?? '').split('.').pop()?.toLowerCase() ?? '';
      const buffer = Buffer.from(String(body.contentBase64 ?? ''), 'base64');
      let text = '';
      if (ext === 'txt' || ext === 'md') text = buffer.toString('utf8');
      else if (ext === 'docx') {
        const mammothMod = await import('mammoth');
        const mammoth = mammothMod.default ?? mammothMod;
        text = (await mammoth.extractRawText({ buffer })).value ?? '';
      } else if (ext === 'pdf') {
        const pdfMod = await import('pdf-parse');
        if (typeof pdfMod.PDFParse === 'function') {
          const parser = new pdfMod.PDFParse({ data: buffer });
          text = (await parser.getText())?.text ?? '';
        } else {
          const fn = pdfMod.default ?? pdfMod;
          text = (await fn(buffer))?.text ?? '';
        }
      } else {
        return jsonResp(400, { error: 'UNSUPPORTED_FILE', message: `Unsupported file type ".${ext}".` });
      }
      return jsonResp(200, { filename: body.filename, text: text.trim(), wordCount: countWords(text), charCount: text.length });
    }

    if (path === '/humanize' && method === 'POST') {
      const text = String(body.text ?? '').trim();
      if (!text) return jsonResp(400, { error: 'EMPTY_TEXT', message: 'Please enter text to humanize.' });
      const styleBlock = body.customStyle?.trim()
        ? `\nAUTHOR VOICE SAMPLE (mirror cadence only — do not copy facts verbatim):\n"""\n${body.customStyle.trim()}\n"""`
        : '';
      const system = [
        'You are a senior editorial rewriter for Humanize Workspace.',
        'Rewrite the provided text naturally with genuine sentence-length variation.',
        REWRITE_GUIDES[body.rewriteLevel] ?? REWRITE_GUIDES.balanced,
        `Writing level: ${WRITING_GUIDES[body.writingLevel] ?? WRITING_GUIDES.default}`,
        `Tone: ${TONE_GUIDES[body.tone] ?? TONE_GUIDES.natural}`,
        `Output language: ${LANG_NAMES[body.language] ?? 'English'}.`,
        '- Preserve factual accuracy, dates, vital signs, numbers, proper nouns, direct quotes, in-text citations, URLs, and references verbatim.',
        '- Output ONLY the rewritten text.',
        styleBlock,
      ].filter(Boolean).join('\n');
      const temp = body.rewriteLevel === 'quality' ? 0.35 : body.rewriteLevel === 'max' ? 0.78 : 0.58;
      const res = await runChunkedRewrite({
        text,
        system,
        temperature: temp,
        expandFactor: 1.35,
        routing: { tool: 'humanizer', rewriteLevel: body.rewriteLevel ?? 'balanced', tone: body.tone ?? 'natural' },
      });
      return jsonResp(200, {
        jobId: crypto.randomUUID(),
        projectId: null,
        tool: 'humanizer',
        mode: body.rewriteLevel ?? 'balanced',
        outputText: res.outputText,
        inputWordCount: countWords(text),
        outputWordCount: countWords(res.outputText),
        chunksProcessed: res.chunksProcessed,
        protectedSectionsSkipped: res.protectedSectionsSkipped,
        integrityCheck: res.integrityCheck,
        latencyMs: res.latencyMs,
        provider: 'auto',
        model: 'auto',
      });
    }

    if (path === '/paraphrase' && method === 'POST') {
      const text = String(body.text ?? '').trim();
      if (!text) return jsonResp(400, { error: 'EMPTY_TEXT', message: 'Please enter text to paraphrase.' });
      const mode = body.mode ?? 'standard';
      const system = [
        'You are a precision paraphrasing assistant for Humanize Workspace.',
        `SELECTED MODE: ${String(mode).toUpperCase()}`,
        PARAPHRASE_GUIDES[mode] ?? PARAPHRASE_GUIDES.standard,
        `Output language: ${LANG_NAMES[body.language] ?? 'English'}.`,
        '- Preserve factual accuracy, numbers, quotes, in-text citations, and references verbatim.',
        '- Output ONLY the paraphrased text.',
      ].join('\n');
      const temp = mode === 'academic' || mode === 'formal' ? 0.35 : mode === 'expand' ? 0.65 : 0.5;
      const res = await runChunkedRewrite({
        text,
        system,
        temperature: temp,
        expandFactor: mode === 'expand' ? 1.9 : mode === 'shorten' ? 0.85 : 1.3,
        routing: { tool: 'paraphraser', mode },
      });
      return jsonResp(200, {
        jobId: crypto.randomUUID(),
        projectId: null,
        tool: 'paraphraser',
        mode,
        outputText: res.outputText,
        inputWordCount: countWords(text),
        outputWordCount: countWords(res.outputText),
        chunksProcessed: res.chunksProcessed,
        protectedSectionsSkipped: res.protectedSectionsSkipped,
        integrityCheck: res.integrityCheck,
        latencyMs: res.latencyMs,
        provider: 'auto',
        model: 'auto',
      });
    }

    if (path === '/detect' && method === 'POST') {
      const text = String(body.text ?? '').trim();
      if (!text) return jsonResp(400, { error: 'EMPTY_TEXT', message: 'Please provide text to scan.' });
      const localAnalysis = analyzeDocumentLocally(text);
      const cfg = getModalConfig();
      let providers = [];
      let forensics = null;
      if (cfg.ok) {
        const started = Date.now();
        const headers = { 'Content-Type': 'application/json' };
        if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;
        const res = await fetch(`${cfg.baseUrl}/detect`, { method: 'POST', headers, body: JSON.stringify({ text }) });
        if (res.ok) {
          const json = await res.json();
          forensics = json.forensics ?? null;
          const list = Array.isArray(json.detectors) && json.detectors.length ? json.detectors : [json];
          providers = list.map((d) => ({
            provider: d.provider || 'primary',
            name: d.name || 'AI Writing Detector',
            status: d.status === 'error' ? 'error' : 'ok',
            modelVersion: 'sliding-window',
            scannedAt: new Date().toISOString(),
            latencyMs: Date.now() - started,
            classification: d.classification ?? null,
            aiProbability: typeof d.overallAiProbability === 'number' ? d.overallAiProbability : null,
            humanProbability: typeof d.overallAiProbability === 'number' ? 1 - d.overallAiProbability : null,
            mixedProbability: null,
            confidenceCategory: d.confidenceCategory ?? null,
            summary: d.summary ?? null,
            sentences: Array.isArray(d.sentences) ? d.sentences : [],
          }));
        } else {
          providers = [{ provider: 'primary', name: 'AI Writing Detector', status: 'error', message: `Analysis unavailable (HTTP ${res.status}).` }];
        }
      }
      return jsonResp(200, {
        scannedAt: new Date().toISOString(),
        wordsAnalyzed: localAnalysis.documentStats.qualifyingWords,
        totalWords: localAnalysis.documentStats.totalWords,
        providers,
        forensics,
        localAnalysis,
        caution: 'AI detectors can produce false positives. Treat every score as an indicator requiring human review, never proof of misconduct.',
      });
    }

    if (path.startsWith('/history')) {
      return jsonResp(200, { projects: [] });
    }

    return jsonResp(404, { error: 'NOT_FOUND', message: `Unknown route: ${path}` });
  } catch (err) {
    return jsonResp(err?.status ?? 500, { error: 'SERVER_ERROR', message: err?.message ?? 'Unexpected server error.' });
  }
}
