import type {
  LanguageCode,
  ParaphraseMode,
  RewriteLevel,
  ToneOption,
  WritingLevel,
} from './validation.ts';

const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  pt: 'Portuguese',
  de: 'German',
  it: 'Italian',
  pl: 'Polish',
  uk: 'Ukrainian',
};

const REWRITE_STRENGTH_GUIDE: Record<RewriteLevel, string> = {
  quality:
    'Quality mode: Apply careful, restrained edits focused on clarity, rhythm, and natural phrasing. Keep sentence structures mostly familiar and prioritize precision over heavy rewording.',
  balanced:
    'Balanced mode: Substantially improve flow, sentence variety, and natural cadence while preserving every factual claim, nuance, and paragraph boundary.',
  max:
    'Max mode: Deeply restructure sentences and phrasing to eliminate stiff, repetitive, or formulaic patterns. Vary sentence lengths and openings naturally while keeping 100% of the author’s meaning intact.',
};

const WRITING_LEVEL_GUIDE: Record<WritingLevel, string> = {
  default: 'Match the natural complexity appropriate for the source text and selected tone.',
  easy: 'Use plain, direct vocabulary and shorter, clear sentences easy for a general reader to follow.',
  fairly_easy: 'Keep wording approachable and well-paced with minimal jargon.',
  fairly_difficult: 'Use precise, articulate phrasing suitable for educated general or professional readers.',
  very_difficult: 'Use elevated, nuanced syntax and discipline-appropriate terminology for expert readers.',
};

const TONE_GUIDE: Record<ToneOption, string> = {
  natural: 'Sound authentic, clear, and thoughtfully written—neither stiff nor overly casual.',
  academic: 'Maintain rigorous scholarly register. Preserve disciplinary terminology, hedging, direct quotations, in-text citations, and reference lists verbatim.',
  professional: 'Use crisp, confident, workplace-appropriate prose free of filler or fluff.',
  conversational: 'Use warm, accessible, everyday phrasing with natural contractions where appropriate.',
  formal: 'Use polished, authoritative, objective language without contractions or colloquialisms.',
  simple: 'Use straightforward words and concise sentences while keeping every key fact.',
  persuasive: 'Strengthen clarity, momentum, and logical emphasis without exaggerating or inventing claims.',
};

const PARAPHRASE_MODE_GUIDE: Record<ParaphraseMode, string> = {
  standard: 'Rewrite naturally with fresh wording while keeping the original meaning, tone, and approximate length.',
  academic: 'Paraphrase into precise academic prose. Retain technical terms, definitions, citations, and scholarly nuance verbatim.',
  formal: 'Rewrite in elevated, polished formal language appropriate for official reports, business documents, or correspondence.',
  simple: 'Simplify wording and sentence structure for maximum readability without dropping essential facts or caveats.',
  flowing: 'Prioritize seamless transitions, rhythmic sentence variety, and cohesive paragraph flow from start to finish.',
  expand: 'Elaborate carefully to improve explanation, clarity, and contextual transitions. Do NOT fabricate statistics, citations, quotes, or new factual evidence.',
  shorten: 'Condense tightly by removing redundancy and wordiness while retaining every core point, claim, and citation.',
};

export interface HumanizePromptInput {
  text: string;
  rewriteLevel: RewriteLevel;
  writingLevel: WritingLevel;
  tone: ToneOption;
  language: LanguageCode;
  customStyle?: string;
}

export function buildHumanizePrompts(input: HumanizePromptInput): { system: string; user: string } {
  const langName = LANGUAGE_LABELS[input.language] ?? 'English';
  const styleBlock = input.customStyle?.trim()
    ? `\nAUTHOR VOICE SAMPLE (mirror cadence, sentence length variation, and word choice ONLY — do not copy facts or phrases verbatim):\n"""\n${input.customStyle.trim()}\n"""`
    : '';

  const system = [
    'You are a careful, senior editorial rewriter for Humanize Workspace.',
    'Rewrite the provided text so it reads naturally, clearly, and coherently with varied sentence rhythm.',
    REWRITE_STRENGTH_GUIDE[input.rewriteLevel],
    `Writing level: ${WRITING_LEVEL_GUIDE[input.writingLevel]}`,
    `Tone: ${TONE_GUIDE[input.tone]}`,
    `Output language: ${langName}.`,
    'CRITICAL INTEGRITY RULES:',
    '- Preserve the author’s meaning, logical claims, numbers, dates, proper nouns, direct quotes, in-text citations (e.g. (Smith, 2024), [1]), URLs, and code/formula tokens accurately.',
    '- Never fabricate facts, statistics, references, or personal anecdotes.',
    '- Preserve paragraph breaks, Markdown headings, and bullet/numbered list structure where present.',
    '- Return ONLY the rewritten text with no preamble, no quotes around the whole response, and no meta-commentary.',
    styleBlock,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    system,
    user: input.text,
  };
}

export interface ParaphrasePromptInput {
  text: string;
  mode: ParaphraseMode;
  language: LanguageCode;
}

export function buildParaphrasePrompts(input: ParaphrasePromptInput): { system: string; user: string } {
  const langName = LANGUAGE_LABELS[input.language] ?? 'English';

  const system = [
    'You are a precision paraphrasing assistant for Humanize Workspace.',
    `SELECTED MODE: ${input.mode.toUpperCase()}`,
    PARAPHRASE_MODE_GUIDE[input.mode],
    `Output language: ${langName}.`,
    'CRITICAL INTEGRITY RULES:',
    '- Preserve factual accuracy, dates, figures, proper nouns, direct quotations, in-text citations, and reference lists verbatim.',
    '- Never invent evidence, citations, or claims not supported by the source text.',
    '- Preserve paragraph structure, headings, and lists.',
    '- Return ONLY the paraphrased text with no preamble, no labels, and no meta-commentary.',
  ].join('\n');

  return {
    system,
    user: input.text,
  };
}
