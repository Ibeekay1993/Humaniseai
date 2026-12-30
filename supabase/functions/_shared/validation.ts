export const MAX_WORDS_PER_REQUEST = 50000;
export const MAX_CHARS_PER_REQUEST = 350000;
export const MAX_STYLE_SAMPLE_WORDS = 5000;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export const REWRITE_LEVELS = ['quality', 'balanced', 'max'] as const;
export type RewriteLevel = (typeof REWRITE_LEVELS)[number];

export const WRITING_LEVELS = [
  'default',
  'easy',
  'fairly_easy',
  'fairly_difficult',
  'very_difficult',
] as const;
export type WritingLevel = (typeof WRITING_LEVELS)[number];

export const TONE_OPTIONS = [
  'natural',
  'academic',
  'professional',
  'conversational',
  'formal',
  'simple',
  'persuasive',
] as const;
export type ToneOption = (typeof TONE_OPTIONS)[number];

export const PARAPHRASE_MODES = [
  'standard',
  'academic',
  'formal',
  'simple',
  'flowing',
  'expand',
  'shorten',
] as const;
export type ParaphraseMode = (typeof PARAPHRASE_MODES)[number];

export const LANGUAGES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'pl', 'uk'] as const;
export type LanguageCode = (typeof LANGUAGES)[number];

export function isOneOf<T extends readonly string[]>(arr: T, value: unknown): value is T[number] {
  return typeof value === 'string' && arr.includes(value);
}

export function sanitizeIdempotencyKey(raw: string | null | undefined): string {
  if (typeof raw === 'string' && /^[a-zA-Z0-9_-]{8,128}$/.test(raw.trim())) {
    return raw.trim();
  }
  return crypto.randomUUID();
}
