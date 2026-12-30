import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { SplitTextEditor } from '@/components/editor/SplitTextEditor';
import { ConfigBanner } from '@/components/shared/ConfigBanner';
import {
  clearVerificationPassHint,
  hasVerificationPassHint,
  isVerificationRequiredError,
  TURNSTILE_SITE_KEY,
  TurnstileModal,
} from '@/components/shared/TurnstileWidget';
import { Badge } from '@/components/ui/badge';
import { FloatingSelect } from '@/components/ui/floating-select';
import { useAuth } from '@/features/authentication/AuthContext';
import {
  fetchUsageSummary,
  runParaphrase,
  saveWritingProject,
  WorkspaceApiError,
} from '@/lib/api/client';
import { LANGUAGE_OPTIONS, PARAPHRASE_MODES_META, SAMPLE_TEXTS } from '@/lib/constants';
import { paraphraseInputSchema } from '@/lib/validation/schemas';
import { cn } from '@/lib/utils';
import type { IntegrityCheckResult, LanguageCode, ParaphraseMode, WritingProject } from '@/types';

export function ParaphraserWorkspace({ initialProject }: { initialProject?: WritingProject | null }) {
  const { user, isConfigured } = useAuth();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<ParaphraseMode>('standard');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [inputText, setInputText] = useState(initialProject?.source_text ?? '');
  const [outputText, setOutputText] = useState(initialProject?.output_text ?? '');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedProjectId, setSavedProjectId] = useState<string | null>(initialProject?.id ?? null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [lastMeta, setLastMeta] = useState<{
    latencyMs: number;
    model: string;
    provider: string;
    integrityCheck?: IntegrityCheckResult;
    protectedSectionsSkipped?: number;
  } | null>(null);

  useEffect(() => {
    if (!initialProject) return;
    setInputText(initialProject.source_text);
    setOutputText(initialProject.output_text);
    setSavedProjectId(initialProject.id);
    if (PARAPHRASE_MODES_META.some((m) => m.value === initialProject.mode)) {
      setMode(initialProject.mode as ParaphraseMode);
    }
    const s = initialProject.settings ?? {};
    if (typeof s.language === 'string') setLanguage(s.language as LanguageCode);
  }, [initialProject]);

  const { data: usage } = useQuery({
    queryKey: ['usage', user?.id],
    queryFn: fetchUsageSummary,
    enabled: Boolean(isConfigured && user),
    staleTime: 30_000,
  });

  const activeModeMeta = PARAPHRASE_MODES_META.find((m) => m.value === mode) ?? PARAPHRASE_MODES_META[0];

  const executeParaphrase = async (token?: string, retried = false) => {
    const parsed = paraphraseInputSchema.safeParse({
      text: inputText,
      mode,
      language,
      saveHistory: false,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check your input.');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await runParaphrase({
        text: parsed.data.text,
        mode: parsed.data.mode,
        language: parsed.data.language,
        saveHistory: false,
        turnstileToken: token,
      });
      setOutputText(res.outputText);
      setLastMeta({
        latencyMs: res.latencyMs,
        model: res.model,
        provider: res.provider,
        integrityCheck: res.integrityCheck,
        protectedSectionsSkipped: res.protectedSectionsSkipped,
      });
      queryClient.invalidateQueries({ queryKey: ['usage'] });
    } catch (err) {
      if (isVerificationRequiredError(err) && TURNSTILE_SITE_KEY && !retried) {
        clearVerificationPassHint();
        setVerifyOpen(true);
        return;
      }
      if (err instanceof WorkspaceApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unexpected error while paraphrasing text.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setSavedProjectId(null);

    const parsed = paraphraseInputSchema.safeParse({
      text: inputText,
      mode,
      language,
      saveHistory: false,
    });
    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check your input.');
      return;
    }
    if (TURNSTILE_SITE_KEY && !hasVerificationPassHint()) {
      setVerifyOpen(true);
      return;
    }
    await executeParaphrase();
  };

  const handleSave = async () => {
    if (!outputText.trim() || !inputText.trim()) return;
    setErrorMessage(null);
    setIsSaving(true);
    try {
      const project = await saveWritingProject({
        tool: 'paraphraser',
        mode,
        sourceText: inputText,
        outputText,
        settings: { mode, language },
      });
      setSavedProjectId(project.id);
      queryClient.invalidateQueries({ queryKey: ['history'] });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save project.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <ConfigBanner
        isSupabaseConfigured={isConfigured}
        isAuthenticated={Boolean(user)}
        usage={usage ?? null}
      />

      {/* Seven-mode bar (matches clean segmented navigation, collapses cleanly on mobile) */}
      <div className="mx-auto w-full max-w-6xl space-y-2.5">
        <div
          role="tablist"
          aria-label="Paraphrasing modes"
          className="hidden grid-cols-7 overflow-hidden rounded-xl border border-border bg-card shadow-sm sm:grid"
        >
          {PARAPHRASE_MODES_META.map((item, idx) => {
            const active = item.value === mode;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                aria-pressed={active}
                onClick={() => setMode(item.value)}
                className={cn(
                  'relative py-3 text-sm font-medium transition-colors',
                  idx > 0 && 'border-l border-border/70',
                  active
                    ? 'bg-emerald-50/80 font-semibold text-primary dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                )}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-4 bottom-0 h-0.5 rounded-full bg-brand-500" />
                )}
              </button>
            );
          })}
        </div>

        {/* Mobile mode bar: active mode + More dropdown */}
        <div className="relative flex items-center justify-between rounded-xl border border-border bg-card px-3 py-2 shadow-sm sm:hidden">
          <span className="text-sm font-semibold text-primary">{activeModeMeta.label}</span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-foreground"
          >
            All modes <ChevronDown className="h-3.5 w-3.5" />
          </button>
          {mobileMenuOpen && (
            <div className="absolute left-0 right-0 top-full z-20 mt-1 grid grid-cols-2 gap-1 rounded-xl border bg-card p-2 shadow-lg">
              {PARAPHRASE_MODES_META.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => {
                    setMode(item.value);
                    setMobileMenuOpen(false);
                  }}
                  className={cn(
                    'rounded-lg px-3 py-2 text-left text-xs font-medium',
                    item.value === mode
                      ? 'bg-brand-50 text-brand-800 dark:bg-brand-950/60 dark:text-brand-200'
                      : 'text-foreground hover:bg-muted',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 px-1 pt-1 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
            <span className="font-semibold text-foreground">{activeModeMeta.label} mode:</span>
            <span>{activeModeMeta.purpose}</span>
            <Badge variant="outline" className="text-[10px]">
              {activeModeMeta.lengthHint}
            </Badge>
          </div>
          <FloatingSelect<LanguageCode>
            label="Language"
            value={language}
            options={LANGUAGE_OPTIONS.map((l) => ({ value: l.value, label: l.label }))}
            onChange={setLanguage}
            className="w-full min-w-[128px] sm:w-auto"
          />
        </div>
      </div>

      <SplitTextEditor
        toolLabel="Paraphraser"
        submitLabel="Paraphrase"
        submittingLabel="Paraphrasing…"
        inputPlaceholder="Paste your text here"
        outputPlaceholder="Paraphrased text will appear here"
        inputText={inputText}
        outputText={outputText}
        onInputChange={(val) => {
          setInputText(val);
          if (savedProjectId) setSavedProjectId(null);
        }}
        onOutputChange={setOutputText}
        onSubmit={handleSubmit}
        onRegenerate={handleSubmit}
        onSave={handleSave}
        onLoadSample={() => {
          setInputText(SAMPLE_TEXTS.paraphraser.text);
          setErrorMessage(null);
        }}
        sampleLabel="Try business sample"
        isProcessing={isProcessing || verifyOpen}
        isSaving={isSaving}
        savedProjectId={savedProjectId}
        errorMessage={errorMessage}
        lastLatencyMs={lastMeta?.latencyMs}
        lastModel={lastMeta?.model}
        lastProvider={lastMeta?.provider}
        integrityCheck={lastMeta?.integrityCheck}
        protectedSectionsSkipped={lastMeta?.protectedSectionsSkipped}
      />

      <TurnstileModal
        open={verifyOpen}
        action="paraphrase"
        onClose={() => setVerifyOpen(false)}
        onVerified={(token) => {
          setVerifyOpen(false);
          void executeParaphrase(token, true);
        }}
      />
    </div>
  );
}
