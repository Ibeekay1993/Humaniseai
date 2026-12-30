import { requireAuth } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';
import { countWords } from '../_shared/validation.ts';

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
  const { user, userClient } = auth.ctx;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, { error: 'INVALID_JSON', message: 'Request body must be valid JSON.' }, 400);
  }

  const tool = body.tool === 'paraphraser' ? 'paraphraser' : body.tool === 'humanizer' ? 'humanizer' : null;
  const mode = typeof body.mode === 'string' && body.mode.trim() ? body.mode.trim().slice(0, 40) : null;
  const sourceText = typeof body.sourceText === 'string' ? body.sourceText.trim() : '';
  const outputText = typeof body.outputText === 'string' ? body.outputText.trim() : '';
  const settings = body.settings && typeof body.settings === 'object' ? body.settings : {};

  if (!tool || !mode || !sourceText || !outputText) {
    return jsonResponse(req, { error: 'INVALID_INPUT', message: 'tool, mode, sourceText, and outputText are required.' }, 400);
  }

  const title =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim().slice(0, 160)
      : sourceText.split(/\s+/).slice(0, 7).join(' ').slice(0, 160);

  const { data, error } = await userClient
    .from('writing_projects')
    .insert({
      user_id: user.id,
      tool,
      mode,
      title,
      source_text: sourceText.slice(0, 25000),
      output_text: outputText.slice(0, 40000),
      source_word_count: countWords(sourceText),
      output_word_count: countWords(outputText),
      settings,
    })
    .select('*')
    .single();

  if (error) {
    return jsonResponse(req, { error: 'SAVE_FAILED', message: 'Failed to save writing project.' }, 500);
  }

  return jsonResponse(req, { project: data }, 201);
});
