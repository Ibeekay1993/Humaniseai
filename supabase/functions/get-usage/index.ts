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

  const { data: balance, error } = await userClient
    .from('usage_balances')
    .select('monthly_allowance, used_words, reserved_words, period_start, period_end, updated_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    return jsonResponse(req, { error: 'USAGE_FETCH_FAILED', message: 'Could not retrieve usage balance.' }, 500);
  }

  const defaultAllowance = Number(Deno.env.get('MONTHLY_FREE_WORD_ALLOWANCE') ?? '10000') || 10000;
  const monthlyAllowance = balance?.monthly_allowance ?? defaultAllowance;
  const usedWords = balance?.used_words ?? 0;
  const reservedWords = balance?.reserved_words ?? 0;

  return jsonResponse(req, {
    monthlyAllowance,
    usedWords,
    reservedWords,
    remainingWords: Math.max(0, monthlyAllowance - usedWords - reservedWords),
    periodStart: balance?.period_start ?? null,
    periodEnd: balance?.period_end ?? null,
    aiConfigured: Boolean(Deno.env.get('AI_API_KEY')?.trim()),
  });
});
