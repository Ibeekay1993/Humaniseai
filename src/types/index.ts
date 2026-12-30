export type RewriteLevel = 'quality' | 'balanced' | 'max';

export type WritingLevel =
  | 'default'
  | 'easy'
  | 'fairly_easy'
  | 'fairly_difficult'
  | 'very_difficult';

export type ToneOption =
  | 'natural'
  | 'academic'
  | 'professional'
  | 'conversational'
  | 'formal'
  | 'simple'
  | 'persuasive';

export type ParaphraseMode =
  | 'standard'
  | 'academic'
  | 'formal'
  | 'simple'
  | 'flowing'
  | 'expand'
  | 'shorten';

export type LanguageCode = 'en' | 'es' | 'fr' | 'pt' | 'de' | 'it' | 'pl' | 'uk';

export type ToolKind = 'humanizer' | 'paraphraser';

export interface HumanizeRequest {
  text: string;
  rewriteLevel: RewriteLevel;
  writingLevel: WritingLevel;
  tone: ToneOption;
  language: LanguageCode;
  customStyle?: string;
  saveHistory: boolean;
  idempotencyKey?: string;
  turnstileToken?: string;
}

export interface ParaphraseRequest {
  text: string;
  mode: ParaphraseMode;
  language: LanguageCode;
  saveHistory: boolean;
  idempotencyKey?: string;
  turnstileToken?: string;
}

export interface UsageSummary {
  monthlyAllowance: number;
  usedWords: number;
  reservedWords: number;
  remainingWords: number;
  periodStart?: string | null;
  periodEnd?: string | null;
  aiConfigured?: boolean;
}

export interface IntegrityCheckResult {
  citationsChecked: number;
  citationsPreserved: boolean;
  missingCitations: string[];
  numbersChecked: number;
  numbersPreserved: boolean;
  missingNumbers: string[];
  quotesChecked?: number;
  quotesPreserved?: boolean;
  missingQuotes?: string[];
  urlsChecked?: number;
  urlsPreserved?: boolean;
  missingUrls?: string[];
  addedNumbers?: string[];
  certaintyDrift?: boolean;
  emDashCount?: number;
}

export interface RewriteResponse {
  jobId: string;
  projectId: string | null;
  tool: ToolKind;
  mode: string;
  outputText: string;
  inputWordCount: number;
  outputWordCount: number;
  chunksProcessed?: number;
  protectedSectionsSkipped?: number;
  integrityCheck?: IntegrityCheckResult;
  latencyMs: number;
  provider: string;
  model: string;
  usage?: Pick<UsageSummary, 'remainingWords' | 'monthlyAllowance' | 'usedWords'>;
}

export interface WritingProject {
  id: string;
  tool: ToolKind;
  mode: string;
  title: string;
  source_text: string;
  output_text: string;
  source_word_count: number;
  output_word_count: number;
  settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface UserPreferences {
  default_rewrite_level: RewriteLevel;
  default_writing_level: WritingLevel;
  default_tone: ToneOption;
  default_language: LanguageCode;
  custom_style_enabled: boolean;
  custom_style_sample: string;
  auto_save_history: boolean;
  retention_days: 7 | 30 | 90 | 365;
}

export interface UsageTransaction {
  id: string;
  tx_type: 'grant' | 'reserve' | 'settle' | 'release' | 'reset';
  words_delta: number;
  tool: ToolKind | null;
  mode: string | null;
  note: string | null;
  created_at: string;
}

export interface ApiErrorShape {
  code: string;
  message: string;
  status?: number;
}
