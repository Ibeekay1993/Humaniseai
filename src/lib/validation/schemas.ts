import { z } from 'zod';

// Aligned with the serverless API per-run cap so validation fails immediately client-side
export const MAX_WORDS_PER_REQUEST = Number(import.meta.env.VITE_MAX_WORDS_PER_REQUEST ?? 3000) || 3000;
export const MAX_CHARS_PER_REQUEST = 24000;
export const MAX_STYLE_SAMPLE_WORDS = 1500;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function countChars(text: string): number {
  return text.length;
}

export const rewriteLevelSchema = z.enum(['quality', 'balanced', 'max']);
export const writingLevelSchema = z.enum([
  'default',
  'easy',
  'fairly_easy',
  'fairly_difficult',
  'very_difficult',
]);
export const toneSchema = z.enum([
  'natural',
  'academic',
  'professional',
  'conversational',
  'formal',
  'simple',
  'persuasive',
]);
export const paraphraseModeSchema = z.enum([
  'standard',
  'academic',
  'formal',
  'simple',
  'flowing',
  'expand',
  'shorten',
]);
export const languageSchema = z.enum(['en', 'es', 'fr', 'pt', 'de', 'it', 'pl', 'uk']);

export const humanizeInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Please paste or type text before clicking Humanize.')
    .max(MAX_CHARS_PER_REQUEST, `Input exceeds ${MAX_CHARS_PER_REQUEST.toLocaleString()} characters.`)
    .refine((val) => countWords(val) <= MAX_WORDS_PER_REQUEST, {
      message: `Safety limit is ${MAX_WORDS_PER_REQUEST.toLocaleString()} words per run.`,
    }),
  rewriteLevel: rewriteLevelSchema,
  writingLevel: writingLevelSchema,
  tone: toneSchema,
  language: languageSchema,
  customStyle: z
    .string()
    .max(40000, 'Style sample is too long.')
    .refine((val) => countWords(val) <= MAX_STYLE_SAMPLE_WORDS, {
      message: `Custom style sample must be ${MAX_STYLE_SAMPLE_WORDS.toLocaleString()} words or fewer.`,
    })
    .optional(),
  saveHistory: z.boolean().default(true),
});

export const paraphraseInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'Please paste or type text before clicking Paraphrase.')
    .max(MAX_CHARS_PER_REQUEST, `Input exceeds ${MAX_CHARS_PER_REQUEST.toLocaleString()} characters.`)
    .refine((val) => countWords(val) <= MAX_WORDS_PER_REQUEST, {
      message: `Safety limit is ${MAX_WORDS_PER_REQUEST.toLocaleString()} words per run.`,
    }),
  mode: paraphraseModeSchema,
  language: languageSchema,
  saveHistory: z.boolean().default(true),
});

export const authSchema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid email address.')),
  password: z.string().min(8, 'Password must be at least 8 characters long.'),
});

export const emailOnlySchema = z.object({
  email: z.string().trim().pipe(z.email('Enter a valid email address.')),
});
