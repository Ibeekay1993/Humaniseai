export interface AIProviderResult {
  text: string;
  provider: string;
  model: string;
  latencyMs: number;
}

export class AIProviderError extends Error {
  constructor(
    public readonly code:
      | 'AI_NOT_CONFIGURED'
      | 'AI_TIMEOUT'
      | 'AI_RATE_LIMITED'
      | 'AI_INVALID_RESPONSE'
      | 'AI_PROVIDER_ERROR',
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'AIProviderError';
  }
}

interface ProviderConfig {
  provider: string;
  apiKey: string;
  model: string;
  baseUrl: string;
}

function getProviderConfig(): ProviderConfig {
  const apiKey = Deno.env.get('AI_API_KEY')?.trim() ?? '';
  const provider = (Deno.env.get('AI_PROVIDER')?.trim() ?? 'openai').toLowerCase();
  const model =
    Deno.env.get('AI_MODEL')?.trim() ||
    (provider === 'anthropic'
      ? 'claude-3-5-sonnet-latest'
      : provider === 'gemini'
        ? 'gemini-2.0-flash'
        : 'gpt-4.1-mini');

  const defaultBaseUrl =
    provider === 'anthropic'
      ? 'https://api.anthropic.com'
      : provider === 'gemini'
        ? 'https://generativelanguage.googleapis.com/v1beta'
        : 'https://api.openai.com/v1';

  const baseUrl = (Deno.env.get('AI_BASE_URL')?.trim() || defaultBaseUrl).replace(/\/+$/, '');

  if (!apiKey) {
    throw new AIProviderError(
      'AI_NOT_CONFIGURED',
      'AI processing is not configured on the server. Set AI_API_KEY (and optional AI_PROVIDER, AI_MODEL, AI_BASE_URL) in Supabase Edge Function secrets.',
      503,
    );
  }

  return { provider, apiKey, model, baseUrl };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AIProviderError('AI_TIMEOUT', 'The AI provider took too long to respond. Please try again.', 504);
    }
    throw new AIProviderError('AI_PROVIDER_ERROR', 'Network error while contacting the AI provider.', 502);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateRewrite(params: {
  system: string;
  user: string;
  maxOutputTokens?: number;
  temperature?: number;
}): Promise<AIProviderResult> {
  const config = getProviderConfig();
  const started = Date.now();
  const maxTokens = Math.min(4096, Math.max(256, params.maxOutputTokens ?? 2048));
  const temperature = params.temperature ?? 0.55;

  let lastError: AIProviderError | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let text = '';

      if (config.provider === 'anthropic') {
        const res = await fetchWithTimeout(
          `${config.baseUrl}/v1/messages`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': config.apiKey,
              'anthropic-version': '2023-06-01',
            },
            body: JSON.stringify({
              model: config.model,
              max_tokens: maxTokens,
              temperature,
              system: params.system,
              messages: [{ role: 'user', content: params.user }],
            }),
          },
          45000,
        );

        if (res.status === 429) {
          throw new AIProviderError('AI_RATE_LIMITED', 'The AI provider is temporarily rate-limited. Please retry shortly.', 429);
        }
        if (!res.ok) {
          throw new AIProviderError('AI_PROVIDER_ERROR', `AI provider returned HTTP ${res.status}.`, 502);
        }
        const json = await res.json();
        text = Array.isArray(json?.content)
          ? json.content.map((c: { text?: string }) => c?.text ?? '').join('').trim()
          : '';
      } else if (config.provider === 'gemini') {
        const endpoint = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: params.system }] },
              contents: [{ role: 'user', parts: [{ text: params.user }] }],
              generationConfig: { temperature, maxOutputTokens: maxTokens },
            }),
          },
          45000,
        );
        if (res.status === 429) {
          throw new AIProviderError('AI_RATE_LIMITED', 'The AI provider is temporarily rate-limited. Please retry shortly.', 429);
        }
        if (!res.ok) {
          throw new AIProviderError('AI_PROVIDER_ERROR', `AI provider returned HTTP ${res.status}.`, 502);
        }
        const json = await res.json();
        text = json?.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p?.text ?? '')
          .join('')
          .trim() ?? '';
      } else {
        // Default: OpenAI / OpenAI-compatible chat completions
        const res = await fetchWithTimeout(
          `${config.baseUrl}/chat/completions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${config.apiKey}`,
            },
            body: JSON.stringify({
              model: config.model,
              temperature,
              max_tokens: maxTokens,
              messages: [
                { role: 'system', content: params.system },
                { role: 'user', content: params.user },
              ],
            }),
          },
          45000,
        );
        if (res.status === 429) {
          throw new AIProviderError('AI_RATE_LIMITED', 'The AI provider is temporarily rate-limited. Please retry shortly.', 429);
        }
        if (!res.ok) {
          throw new AIProviderError('AI_PROVIDER_ERROR', `AI provider returned HTTP ${res.status}.`, 502);
        }
        const json = await res.json();
        text = typeof json?.choices?.[0]?.message?.content === 'string'
          ? json.choices[0].message.content.trim()
          : '';
      }

      if (!text) {
        throw new AIProviderError('AI_INVALID_RESPONSE', 'The AI provider returned an empty response.', 502);
      }

      return {
        text,
        provider: config.provider,
        model: config.model,
        latencyMs: Date.now() - started,
      };
    } catch (err) {
      if (err instanceof AIProviderError) {
        lastError = err;
        // Retry once only on transient provider errors
        if (attempt === 0 && (err.code === 'AI_PROVIDER_ERROR' || err.code === 'AI_RATE_LIMITED')) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        throw err;
      }
      throw new AIProviderError('AI_PROVIDER_ERROR', 'Unexpected error during AI generation.', 502);
    }
  }

  throw lastError ?? new AIProviderError('AI_PROVIDER_ERROR', 'AI generation failed.', 502);
}
