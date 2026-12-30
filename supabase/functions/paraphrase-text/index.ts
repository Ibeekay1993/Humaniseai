import { requireAuth } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { AIProviderError, generateRewrite } from '../_shared/ai-provider.ts';
import { buildParaphrasePrompts } from '../_shared/prompts.ts';
import {
  countWords,
  isOneOf,
  LANGUAGES,
  MAX_CHARS_PER_REQUEST,
  MAX_WORDS_PER_REQUEST,
  PARAPHRASE_MODES,
  sanitizeIdempotencyKey,
} from '../_shared/validation.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'METHOD_NOT_ALLOWED', message: 'Use POST.' }, 405);
  }

  const auth = await requireAuth(req);
  if (!auth.ok) {
    return jsonResponse(req, { error: auth.code, message: auth.message }, auth.status);
  }
  const { user, adminClient } = auth.ctx;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, { error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const mode = isOneOf(PARAPHRASE_MODES, body.mode) ? body.mode : 'standard';
  const language = isOneOf(LANGUAGES, body.language) ? body.language : 'en';
  const saveHistory = Boolean(body.saveHistory);
  const idempotencyKey = sanitizeIdempotencyKey(
    req.headers.get('x-idempotency-key') ?? (typeof body.idempotencyKey === 'string' ? body.idempotencyKey : null),
  );

  if (!text) {
    return jsonResponse(req, { error: 'EMPTY_TEXT', message: 'Please enter text to paraphrase.' }, 400);
  }
  if (text.length > MAX_CHARS_PER_REQUEST) {
    return jsonResponse(
      req,
      { error: 'TEXT_TOO_LONG', message: `Input exceeds ${MAX_CHARS_PER_REQUEST.toLocaleString()} characters.` },
      400,
    );
  }

  const wordCount = countWords(text);
  if (wordCount > MAX_WORDS_PER_REQUEST) {
    return jsonResponse(
      req,
      { error: 'WORD_LIMIT_EXCEEDED', message: `Maximum ${MAX_WORDS_PER_REQUEST.toLocaleString()} words per request.` },
      400,
    );
  }

  const defaultAllowance = Number(Deno.env.get('MONTHLY_FREE_WORD_ALLOWANCE') ?? '10000') || 10000;
  const settingsMeta = { mode, language };

  const { data: reserveRows, error: reserveError } = await adminClient.rpc('reserve_usage_words', {
    p_user_id: user.id,
    p_idempotency_key: idempotencyKey,
    p_tool: 'paraphraser',
    p_mode: mode,
    p_words: wordCount,
    p_settings: settingsMeta,
    p_default_allowance: defaultAllowance,
  });

  if (reserveError) {
    const code = reserveError.message.includes('INSUFFICIENT_ALLOWANCE') ? 'INSUFFICIENT_ALLOWANCE' : 'USAGE_RESERVE_FAILED';
    const status = code === 'INSUFFICIENT_ALLOWANCE' ? 402 : 500;
    const message =
      code === 'INSUFFICIENT_ALLOWANCE'
        ? 'Not enough words remaining in your monthly allowance.'
        : 'Unable to reserve usage allowance.';
    return jsonResponse(req, { error: code, message }, status);
  }

  const reservation = Array.isArray(reserveRows) ? reserveRows[0] : reserveRows;
  if (reservation?.already_existed) {
    return jsonResponse(
      req,
      {
        error: 'DUPLICATE_REQUEST',
        message: 'This request was already submitted. Please start a new paraphrase.',
        jobId: reservation.job_id,
      },
      409,
    );
  }

  const jobId = reservation.job_id as string;
  const prompts = buildParaphrasePrompts({ text, mode, language });
  const temperature = mode === 'academic' || mode === 'formal' ? 0.35 : mode === 'expand' ? 0.65 : 0.5;
  const maxOutputTokens =
    mode === 'expand'
      ? Math.min(4096, Math.max(768, Math.ceil(wordCount * 4.2)))
      : mode === 'shorten'
        ? Math.min(2048, Math.max(256, Math.ceil(wordCount * 1.4)))
        : Math.min(4096, Math.max(512, Math.ceil(wordCount * 2.5)));

  try {
    const result = await generateRewrite({
      system: prompts.system,
      user: prompts.user,
      temperature,
      maxOutputTokens,
    });

    const outputWordCount = countWords(result.text);

    const { data: settleRows } = await adminClient.rpc('settle_usage_words', {
      p_job_id: jobId,
      p_user_id: user.id,
      p_actual_words: wordCount,
      p_provider: result.provider,
      p_model: result.model,
      p_latency_ms: result.latencyMs,
    });
    const settled = Array.isArray(settleRows) ? settleRows[0] : settleRows;

    let projectId: string | null = null;
    if (saveHistory) {
      const title = text.split(/\s+/).slice(0, 7).join(' ').slice(0, 120) || 'Paraphrased draft';
      const { data: project } = await adminClient
        .from('writing_projects')
        .insert({
          user_id: user.id,
          tool: 'paraphraser',
          mode,
          title,
          source_text: text,
          output_text: result.text,
          source_word_count: wordCount,
          output_word_count: outputWordCount,
          settings: settingsMeta,
        })
        .select('id')
        .single();

      projectId = project?.id ?? null;

      await adminClient.from('processing_results').insert({
        job_id: jobId,
        project_id: projectId,
        user_id: user.id,
        tool: 'paraphraser',
        mode,
        output_text: result.text,
        output_word_count: outputWordCount,
        settings: settingsMeta,
      });
    }

    return jsonResponse(req, {
      jobId,
      projectId,
      tool: 'paraphraser',
      mode,
      outputText: result.text,
      inputWordCount: wordCount,
      outputWordCount,
      latencyMs: result.latencyMs,
      provider: result.provider,
      model: result.model,
      usage: {
        remainingWords: settled?.remaining_words ?? reservation.remaining_words,
        monthlyAllowance: settled?.monthly_allowance ?? reservation.monthly_allowance,
        usedWords: settled?.used_words ?? reservation.used_words,
      },
    });
  } catch (err) {
    const providerErr = err instanceof AIProviderError ? err : new AIProviderError('AI_PROVIDER_ERROR', 'Processing failed.', 502);
    await adminClient.rpc('release_usage_words', {
      p_job_id: jobId,
      p_user_id: user.id,
      p_error_code: providerErr.code,
    });
    return jsonResponse(req, { error: providerErr.code, message: providerErr.message }, providerErr.status);
  }
});
