import { requireAuth } from '../_shared/auth.ts';
import { getCorsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return jsonResponse(req, { error: 'METHOD_NOT_ALLOWED', message: 'Use GET or POST.' }, 405);
  }

  const auth = await requireAuth(req);
  if (!auth.ok) {
    return jsonResponse(req, { error: auth.code, message: auth.message }, auth.status);
  }
  const { user, userClient } = auth.ctx;

  const url = new URL(req.url);
  const toolFilter = url.searchParams.get('tool');
  const limitParam = Number(url.searchParams.get('limit') ?? '50');
  const limit = Number.isFinite(limitParam) ? Math.min(100, Math.max(1, limitParam)) : 50;

  let query = userClient
    .from('writing_projects')
    .select('id, tool, mode, title, source_text, output_text, source_word_count, output_word_count, settings, created_at, updated_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (toolFilter === 'humanizer' || toolFilter === 'paraphraser') {
    query = query.eq('tool', toolFilter);
  }

  const { data, error } = await query;
  if (error) {
    return jsonResponse(req, { error: 'HISTORY_FETCH_FAILED', message: 'Could not retrieve writing history.' }, 500);
  }

  return jsonResponse(req, { projects: data ?? [] });
});
