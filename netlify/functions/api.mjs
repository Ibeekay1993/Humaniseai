/**
 * Humanize Workspace — Production Netlify Serverless API
 *
 * Powers ALL /api/* routes on Netlify using server-side env vars ONLY:
 *   MODAL_BASE_URL  (e.g. https://<account>--<app>.modal.run)
 *   MODAL_TOKEN     (matching server gateway token)
 *
 * Zero secrets are ever exposed in browser JS.
 */

import crypto from 'node:crypto';
import { analyzeDocumentLocally } from '../../server/document-analyzer.mjs';
import {
  buildHumanizeSystem,
  buildParaphraseSystem,
  buildPolishSystem,
  chooseModelChain,
  chunkProseBlocks,
  countWords,
  normalizeTypography,
  PARA_SEP,
  splitProtectedAndProse,
  verifyRewriteIntegrity,
} from '../../server/shared-prompts.mjs';

const INTER_CHUNK_DELAY_MS = 1000;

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

  const chunks = chunkProseBlocks(proseBlocks);
  const totalWords = countWords(text);
  const chain = chooseModelChain({ ...routing, wordCount: totalWords });
  let chosenModel = chain[0];

  for (let i = 0; i < chunks.length; i++) {
    const group = chunks[i];
    const joined = group.length === 1 ? group[0].text : group.map((g) => g.text).join(PARA_SEP);
    const wc = countWords(joined);
    // Generous ceiling so reasoning models (e.g. gpt-oss-120b fallback) never truncate output
    const maxTokens = Math.min(4096, Math.max(1600, Math.ceil(wc * 3.0 * expandFactor)));
    const sys = group.length > 1 ? `${system}\nKeep every [[HW_PARA_SEP]] delimiter on its own line in exact order.` : system;
    const minAcceptableWords = routing.mode === 'shorten' ? Math.max(5, Math.floor(wc * 0.25)) : Math.floor(wc * 0.6);

    let out = null;
    for (const m of chain) {
      try {
        const candidate = await callModalChat({ system: sys, user: joined, model: m, temperature, maxTokens });
        // Reject truncated completions (e.g. reasoning-token exhaustion) and retry next model
        if (wc >= 30 && countWords(candidate) < minAcceptableWords) continue;
        out = candidate;
        chosenModel = m;
        break;
      } catch (err) {
        if (err.status === 429 || err.status === 404 || err.status === 502) continue;
        throw err;
      }
    }
    if (!out) throw Object.assign(new Error('Rewriting engine is temporarily busy. Please try again.'), { status: 429 });

    // Optional Pass 2 rhythm & anti-template refinement on Max Humanizer runs using Qwen
    if (routing.tool === 'humanizer' && routing.rewriteLevel === 'max' && totalWords <= 1800 && chosenModel === 'qwen/qwen3.8-27b') {
      try {
        const polishSys = buildPolishSystem({ multiParagraph: group.length > 1 });
        const polished = await callModalChat({ system: polishSys, user: out, model: 'qwen/qwen3.8-27b', temperature: 0.72, maxTokens });
        if (polished && countWords(polished) >= minAcceptableWords) out = polished;
      } catch {
        // Keep strong Pass 1 output silently
      }
    }
    out = normalizeTypography(out);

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
      const system = buildHumanizeSystem({
        rewriteLevel: body.rewriteLevel,
        writingLevel: body.writingLevel,
        tone: body.tone,
        language: body.language,
        customStyle: body.customStyle,
      });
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
      const system = buildParaphraseSystem({ mode, language: body.language });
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
