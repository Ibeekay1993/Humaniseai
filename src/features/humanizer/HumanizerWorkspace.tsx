import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { SplitTextEditor } from '@/components/editor/SplitTextEditor';
import { ConfigBanner } from '@/components/shared/ConfigBanner';
import {
  clearVerificationPassHint,
  hasVerificationPassHint,
  isVerificationRequiredError,
  TURNSTILE_SITE_KEY,
  TurnstileModal,
} from '@/components/shared/TurnstileWidget';
import { FloatingSelect } from '@/components/ui/floating-select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { CustomStyleModal } from '@/features/humanizer/CustomStyleModal';
import { useAuth } from '@/features/authentication/AuthContext';
import {
  fetchUsageSummary,
  runHumanize,
  saveWritingProject,
  WorkspaceApiError,
} from '@/lib/api/client';
import {
  LANGUAGE_OPTIONS,
  REWRITE_LEVEL_OPTIONS,
  SAMPLE_TEXTS,
  TONE_OPTIONS_META,
  WRITING_LEVEL_OPTIONS,
} from '@/lib/constants';
import { humanizeInputSchema } from '@/lib/validation/schemas';
import { cn } from '@/lib/utils';
import type {
  IntegrityCheckResult,
  LanguageCode,
  RewriteLevel,
  ToneOption,
  WritingLevel,
  WritingProject,
} from '@/types';

export function HumanizerWorkspace({ initialProject }: { initialProject?: WritingProject | null }) {
  const { user, isConfigured } = useAuth();
  const queryClient = useQueryClient();

  const [inputText, setInputText] = useState(initialProject?.source_text ?? '');
  const [outputText, setOutputText] = useState(initialProject?.output_text ?? '');
  const [rewriteLevel, setRewriteLevel] = useState<RewriteLevel>('balanced');
  const [writingLevel, setWritingLevel] = useState<WritingLevel>('default');
  const [tone, setTone] = useState<ToneOption>('natural');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [customStyleEnabled, setCustomStyleEnabled] = useState(false);
  const [customStyleSample, setCustomStyleSample] = useState('');
  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [showStrengthInfo, setShowStrengthInfo] = useState(false);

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
    const s = initialProject.settings ?? {};
    if (s.rewriteLevel === 'quality' || s.rewriteLevel === 'balanced' || s.rewriteLevel === 'max') {
      setRewriteLevel(s.rewriteLevel);
    }
    if (typeof s.tone === 'string') setTone(s.tone as ToneOption);
    if (typeof s.writingLevel === 'string') setWritingLevel(s.writingLevel as WritingLevel);
    if (typeof s.language === 'string') setLanguage(s.language as LanguageCode);
  }, [initialProject]);

  const { data: usage } = useQuery({
    queryKey: ['usage', user?.id],
    queryFn: fetchUsageSummary,
    enabled: Boolean(isConfigured && user),
    staleTime: 30_000,
  });

  const sliderNumeric =
    REWRITE_LEVEL_OPTIONS.find((o) => o.value === rewriteLevel)?.sliderValue ?? 50;

  const handleSliderChange = (vals: number[]) => {
    const v = vals[0] ?? 50;
    if (v <= 25) setRewriteLevel('quality');
    else if (v <= 75) setRewriteLevel('balanced');
    else setRewriteLevel('max');
  };

  const executeHumanize = async (token?: string, retried = false) => {
    const parsed = humanizeInputSchema.safeParse({
      text: inputText,
      rewriteLevel,
      writingLevel,
      tone,
      language,
      customStyle: customStyleEnabled ? customStyleSample : undefined,
      saveHistory: false,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Please check your input.');
      return;
    }

    setIsProcessing(true);
    try {
      const res = await runHumanize({
        text: parsed.data.text,
        rewriteLevel: parsed.data.rewriteLevel,
        writingLevel: parsed.data.writingLevel,
        tone: parsed.data.tone,
        language: parsed.data.language,
        customStyle: parsed.data.customStyle,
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
        setErrorMessage('Unexpected error while humanizing text.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setSavedProjectId(null);

    const parsed = humanizeInputSchema.safeParse({
      text: inputText,
      rewriteLevel,
      writingLevel,
      tone,
      language,
      customStyle: customStyleEnabled ? customStyleSample : undefined,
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
    await executeHumanize();
  };

  const handleSave = async () => {
    if (!outputText.trim() || !inputText.trim()) return;
    setErrorMessage(null);
    setIsSaving(true);
    try {
      const project = await saveWritingProject({
        tool: 'humanizer',
        mode: rewriteLevel,
        sourceText: inputText,
        outputText,
        settings: {
          rewriteLevel,
          writingLevel,
          tone,
          language,
          hasCustomStyle: customStyleEnabled && Boolean(customStyleSample),
        },
      });
      setSavedProjectId(project.id);
      queryClient.invalidateQueries({ queryKey: ['history'] });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not save project.');
    } finally {
      setIsSaving(false);
    }
  };

  const toolbar = (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-4">
        {/* Custom style toggle */}
        <div className="inline-flex items-center gap-2.5 rounded-xl border border-emerald-300/80 bg-emerald-50/70 px-3 py-2 dark:border-emerald-800/80 dark:bg-emerald-950/50">
          <button
            type="button"
            onClick={() => setStyleModalOpen(true)}
            className="text-xs font-semibold text-foreground transition-colors hover:text-primary"
          >
            Custom style
          </button>
          <Switch
            aria-label="Enable custom style"
            checked={customStyleEnabled}
            onCheckedChange={(checked) => {
              if (checked && !customStyleSample.trim()) {
                setStyleModalOpen(true);
              } else {
                setCustomStyleEnabled(checked);
              }
            }}
          />
        </div>

        {/* Rewrite level slider */}
        <div className="flex min-w-[210px] flex-1 flex-col gap-1 sm:max-w-[250px] sm:flex-none">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-foreground">
              Rewrite level
              <button
                type="button"
                aria-label="Rewrite level info"
                onClick={() => setShowStrengthInfo((s) => !s)}
                className="text-muted-foreground hover:text-foreground"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
          <Slider
            aria-label="Rewrite level"
            min={0}
            max={100}
            step={50}
            value={[sliderNumeric]}
            onValueChange={handleSliderChange}
          />
          <div className="flex items-center justify-between text-[10px] font-medium">
            {REWRITE_LEVEL_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRewriteLevel(opt.value)}
                className={cn(
                  'transition-colors',
                  rewriteLevel === opt.value
                    ? 'font-bold text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {showStrengthInfo && (
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
              {REWRITE_LEVEL_OPTIONS.find((o) => o.value === rewriteLevel)?.description}
            </p>
          )}
        </div>
      </div>

      {/* Right floating-label selectors */}
      <div className="flex flex-wrap items-center gap-3 pt-1 lg:pt-0">
        <FloatingSelect<WritingLevel>
          label="Writing level"
          value={writingLevel}
          options={WRITING_LEVEL_OPTIONS}
          onChange={setWritingLevel}
        />
        <FloatingSelect<ToneOption>
          label="Tone"
          value={tone}
          options={TONE_OPTIONS_META}
          onChange={setTone}
        />
        <FloatingSelect<LanguageCode>
          label="Language"
          value={language}
          options={LANGUAGE_OPTIONS.map((l) => ({ value: l.value, label: l.label }))}
          onChange={setLanguage}
          className="min-w-[124px]"
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <ConfigBanner
        isSupabaseConfigured={isConfigured}
        isAuthenticated={Boolean(user)}
        usage={usage ?? null}
      />

      <SplitTextEditor
        toolLabel="Humanizer"
        submitLabel="Humanize"
        submittingLabel="Humanizing…"
        inputPlaceholder="Paste your text here"
        outputPlaceholder="Refined, natural-sounding text will appear here"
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
          setInputText(SAMPLE_TEXTS.humanizer.text);
          setTone('academic');
          setErrorMessage(null);
        }}
        sampleLabel="Try academic sample"
        isProcessing={isProcessing || verifyOpen}
        isSaving={isSaving}
        savedProjectId={savedProjectId}
        errorMessage={errorMessage}
        lastLatencyMs={lastMeta?.latencyMs}
        lastModel={lastMeta?.model}
        lastProvider={lastMeta?.provider}
        integrityCheck={lastMeta?.integrityCheck}
        protectedSectionsSkipped={lastMeta?.protectedSectionsSkipped}
        toolbar={toolbar}
      />

      <TurnstileModal
        open={verifyOpen}
        action="humanize"
        onClose={() => setVerifyOpen(false)}
        onVerified={(token) => {
          setVerifyOpen(false);
          void executeHumanize(token, true);
        }}
      />

      <CustomStyleModal
        open={styleModalOpen}
        onOpenChange={setStyleModalOpen}
        sample={customStyleSample}
        onSave={(val) => {
          setCustomStyleSample(val);
          setCustomStyleEnabled(true);
        }}
        onClear={() => {
          setCustomStyleSample('');
          setCustomStyleEnabled(false);
        }}
      />
    </div>
  );
}
