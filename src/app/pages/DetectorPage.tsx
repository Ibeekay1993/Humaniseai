import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  FileUp,
  Info,
  Loader2,
  PencilLine,
  Printer,
  RefreshCw,
  Repeat2,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/input';
import {
  clearVerificationPassHint,
  hasVerificationPassHint,
  isVerificationRequiredError,
  TURNSTILE_SITE_KEY,
  TurnstileModal,
} from '@/components/shared/TurnstileWidget';
import {
  extractDocumentFile,
  runAIDetection,
  runDocumentAnalysis,
  runHumanize,
  runParaphrase,
  type DetectionReportResponse,
  type DetectorProviderResult,
} from '@/lib/api/client';
import {
  alignSentenceSignals,
  downloadHighlightedDocxReport,
  downloadHighlightedHtmlReport,
  mergeGltrWords,
  type AlignedSentence,
} from '@/lib/report-export';
import { countWords } from '@/lib/validation/schemas';
import { cn, formatNumber } from '@/lib/utils';

type ReportTab = 'highlights' | 'readability' | 'citations' | 'proofreading' | 'sections';
type HighlightMode = 'sentences' | 'words' | 'local';

const NURSING_EXCERPT_SAMPLE = `1. Introduction

Homeostasis is the regulation of the body's internal environment so that the cells and organs can work efficiently. Negative feedback means that when there is a change, the receptor detects this, sends info to the control centre, which then makes the effector work against the change (Hall and Hall 2021; Waugh and Grant 2022). If this regulation process is disturbed, then abnormalities in one area can cause problems in another, leading to deterioration.

3. Pathophysiology of Homeostatic Disruption

In adults, core temperature is commonly maintained within approximately 36.5 to 37.5°C any anything higher can result in an emergency, although it varies with time of day, activity and measurement site (Hall and Hall, 2021; Waugh and Grant, 2022). Thermoregulation of a human boy depends on temperature receptors, central integration and effector responses, with peripheral thermoreceptors in the skin and central receptors transmitting information to the central nervous system, particularly the hypothalamus (Tansey and Johnson, 2015).

Furthermore, it is essential that clinical observations are interpreted together. In conclusion, ongoing evaluation remains limited without reviewing the full clinical picture (NICE, 2016).

References

Hall, J.E. and Hall, M.E. (2021) Guyton and Hall textbook of medical physiology. 14th edn. Philadelphia: Elsevier.

National Institute for Health and Care Excellence (NICE) (2016) Hypothermia: prevention and management in adults having surgery. Clinical guideline CG65. Available at: https://www.nice.org.uk/guidance/cg65

Tansey, E.A. and Johnson, C.D. (2015) 'Recent advances in thermoregulation', Advances in Physiology Education, 39(3), pp. 139-148. Available at: https://doi.org/10.1152/advan.00126.2014`;

function CompactRing({
  percentage,
  tone,
}: {
  percentage: number;
  tone: 'high' | 'medium' | 'low';
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const r = 22;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;
  const strokeColor =
    tone === 'high' ? '#e11d48' : tone === 'medium' ? '#d97706' : '#059669';

  return (
    <div className="relative flex h-[54px] w-[54px] shrink-0 items-center justify-center">
      <svg className="h-[54px] w-[54px] -rotate-90" viewBox="0 0 54 54" aria-hidden="true">
        <circle
          cx="27"
          cy="27"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="5"
          className="text-muted/80"
        />
        <circle
          cx="27"
          cy="27"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="5"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-xs font-semibold tabular-nums text-foreground">
        {clamped}%
      </span>
    </div>
  );
}

function CompactDetectorRow({ p }: { p: DetectorProviderResult }) {
  const aiPct = typeof p.aiProbability === 'number' ? Math.round(p.aiProbability * 100) : null;
  const label =
    p.provider === 'primary'
      ? 'Primary AI'
      : p.provider === 'paraphrase'
        ? 'Paraphrase Check'
        : p.name;
  const tone: 'high' | 'medium' | 'low' =
    aiPct !== null && aiPct >= 60 ? 'high' : aiPct !== null && aiPct >= 20 ? 'medium' : 'low';

  if (p.status === 'scanning') {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{label}</p>
          <p className="text-[11px] text-muted-foreground">Scanning…</p>
        </div>
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
      </div>
    );
  }

  if (p.status !== 'ok' || aiPct === null) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{label}</p>
          <p className="truncate text-[11px] text-muted-foreground">{p.message ?? 'Unavailable'}</p>
        </div>
        <Badge variant="destructive" className="shrink-0 text-[10px]">Off</Badge>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-xl border bg-background/70 px-3 py-2">
      <CompactRing percentage={aiPct} tone={tone} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1.5">
          <p className="truncate text-xs font-semibold">{label}</p>
          <Badge
            variant={tone === 'high' ? 'warning' : tone === 'medium' ? 'soft' : 'success'}
            className="px-1.5 py-0 text-[10px]"
          >
            {p.classification ?? 'ok'}
          </Badge>
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {aiPct >= 60 ? 'Elevated signal' : aiPct >= 20 ? 'Mixed / borderline' : 'Low signal (<20%)'}
          {p.latencyMs ? ` · ${(p.latencyMs / 1000).toFixed(1)}s` : ''}
        </p>
      </div>
    </div>
  );
}

function curvatureInterpretation(d: number | undefined): { label: string; color: string } {
  if (typeof d !== 'number') return { label: 'n/a', color: 'text-muted-foreground' };
  if (d >= 0.4) return { label: 'Predictable', color: 'text-rose-600 dark:text-rose-400' };
  if (d >= -0.3) return { label: 'Mixed', color: 'text-amber-600 dark:text-amber-400' };
  return { label: 'Natural', color: 'text-emerald-700 dark:text-emerald-400' };
}

export function DetectorPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const incomingState = location.state as { text?: string; fromTool?: string } | null;

  const [text, setText] = useState(incomingState?.text ?? '');
  const [filename, setFilename] = useState<string | null>(
    incomingState?.fromTool ? `From ${incomingState.fromTool}` : null,
  );
  const [editorExpanded, setEditorExpanded] = useState(true);
  const [activeTab, setActiveTab] = useState<ReportTab>('highlights');
  const [highlightMode, setHighlightMode] = useState<HighlightMode>('sentences');
  const [selectedSentenceIdx, setSelectedSentenceIdx] = useState<number | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isWarming, setIsWarming] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DetectionReportResponse | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [draftSentence, setDraftSentence] = useState('');
  const [isRewritingInline, setIsRewritingInline] = useState<'humanize' | 'paraphrase' | null>(null);
  const [inlineNotice, setInlineNotice] = useState<string | null>(null);
  const [hasInlineEdits, setHasInlineEdits] = useState(false);
  const inspectorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (incomingState?.text && incomingState.text !== text) {
      setText(incomingState.text);
      setFilename(incomingState.fromTool ? `From ${incomingState.fromTool}` : null);
      setReport(null);
      setEditorExpanded(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingState?.text]);

  const wc = countWords(text);

  const alignedSentences = useMemo<AlignedSentence[]>(
    () => (report ? alignSentenceSignals(report) : []),
    [report],
  );

  const consensusCounts = useMemo(() => {
    let ai = 0;
    let paraphrased = 0;
    let low = 0;
    for (const s of alignedSentences) {
      if (s.category === 'ai') ai++;
      else if (s.category === 'paraphrased') paraphrased++;
      else low++;
    }
    return { ai, paraphrased, low };
  }, [alignedSentences]);

  const hasBorderlineSignal = useMemo(() => {
    if (!report) return false;
    const mixedProvider = report.providers.some(
      (p) =>
        p.status === 'ok' &&
        typeof p.aiProbability === 'number' &&
        p.aiProbability >= 0.2 &&
        p.aiProbability < 0.6,
    );
    return mixedProvider || consensusCounts.paraphrased > 0;
  }, [report, consensusCounts.paraphrased]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setIsExtracting(true);
    try {
      const res = await extractDocumentFile(file);
      if (!res.text.trim()) {
        setError(`No selectable text found inside ${file.name}.`);
        return;
      }
      setFilename(res.filename);
      setText(res.text);
      setReport(null);
      setEditorExpanded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read document.');
    } finally {
      setIsExtracting(false);
    }
  };

  const executeReview = async (token?: string, retried = false) => {
    setError(null);
    setIsScanning(true);
    setIsWarming(false);
    setSelectedSentenceIdx(null);
    setEditorExpanded(false);
    setActiveTab('highlights');
    try {
      const localAnalysis = await runDocumentAnalysis(text);
      setReport({
        scannedAt: new Date().toISOString(),
        wordsAnalyzed: localAnalysis.documentStats.qualifyingWords,
        totalWords: localAnalysis.documentStats.totalWords,
        localAnalysis,
        providers: [
          {
            provider: 'primary',
            name: 'Primary AI Detector',
            status: 'scanning',
            message: 'Scanning qualifying prose…',
          },
          {
            provider: 'paraphrase',
            name: 'Paraphrase-Resilience Detector',
            status: 'scanning',
            message: 'Checking paraphrased patterns…',
          },
        ],
        caution:
          'AI detectors can produce false positives, especially on formal academic writing and lightly edited human prose.',
      });

      const res = await runAIDetection(text, undefined, {
        turnstileToken: token,
        onWarming: () => {
          setIsWarming(true);
          setReport((prev) =>
            prev
              ? {
                  ...prev,
                  providers: prev.providers.map((p) => ({
                    ...p,
                    status: 'scanning',
                    message: 'Waking GPU…',
                  })),
                }
              : prev,
          );
        },
      });
      setReport(res);
      setHasInlineEdits(false);
      setHighlightMode('sentences');
    } catch (err) {
      if (isVerificationRequiredError(err) && TURNSTILE_SITE_KEY && !retried) {
        clearVerificationPassHint();
        setVerifyOpen(true);
        return;
      }
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
      setEditorExpanded(true);
    } finally {
      setIsScanning(false);
      setIsWarming(false);
    }
  };

  const handleRunReview = async () => {
    if (!text.trim()) {
      setError('Paste text or upload a PDF, DOCX, TXT, or MD file first.');
      return;
    }
    if (TURNSTILE_SITE_KEY && !hasVerificationPassHint()) {
      setVerifyOpen(true);
      return;
    }
    await executeReview();
  };

  const handleDownloadDocx = async () => {
    if (!report) return;
    setIsExportingDocx(true);
    try {
      await downloadHighlightedDocxReport(report, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate Word report.');
    } finally {
      setIsExportingDocx(false);
    }
  };

  const sendToTool = (tool: 'humanizer' | 'paraphraser', snippet: string) => {
    navigate(`/${tool}`, {
      state: {
        project: {
          id: '',
          tool,
          mode: tool === 'humanizer' ? 'balanced' : 'academic',
          title: 'Selected passage',
          source_text: snippet,
          output_text: '',
          source_word_count: countWords(snippet),
          output_word_count: 0,
          settings: { tone: 'academic' },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      },
    });
  };

  const selectedAligned =
    highlightMode === 'sentences' && selectedSentenceIdx !== null
      ? alignedSentences[selectedSentenceIdx] ?? null
      : null;

  const selectedLocal =
    highlightMode === 'local' && report && selectedSentenceIdx !== null
      ? report.localAnalysis.styleSignals.sentences[selectedSentenceIdx] ?? null
      : null;

  const activeSentenceText = selectedAligned?.text ?? selectedLocal?.text ?? '';

  useEffect(() => {
    setDraftSentence(activeSentenceText);
    setInlineNotice(null);
  }, [selectedSentenceIdx, highlightMode, activeSentenceText]);

  const handleSelectSentence = (idx: number) => {
    setSelectedSentenceIdx(idx);
    if (window.innerWidth < 1024) {
      window.setTimeout(() => {
        inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 60);
    }
  };

  const handleInlineRewrite = async (kind: 'humanize' | 'paraphrase') => {
    const source = draftSentence.trim() || activeSentenceText.trim();
    if (!source) return;
    setError(null);
    setInlineNotice(null);
    setIsRewritingInline(kind);
    try {
      const res =
        kind === 'humanize'
          ? await runHumanize({
              text: source,
              rewriteLevel: 'balanced',
              writingLevel: 'default',
              tone: 'academic',
              language: 'en',
              saveHistory: false,
            })
          : await runParaphrase({
              text: source,
              mode: 'academic',
              language: 'en',
              saveHistory: false,
            });
      setDraftSentence(res.outputText.trim());
      setInlineNotice(kind === 'humanize' ? 'Draft updated — click Apply to save it into your document.' : 'Paraphrased — click Apply to save it into your document.');
    } catch (err) {
      if (isVerificationRequiredError(err) && TURNSTILE_SITE_KEY) {
        clearVerificationPassHint();
        setInlineNotice('Click Check AI once to refresh your 20-min security check.');
      } else {
        setInlineNotice(err instanceof Error ? err.message : 'Inline rewrite failed.');
      }
    } finally {
      setIsRewritingInline(null);
    }
  };

  const handleApplyInlineEdit = () => {
    const original = activeSentenceText;
    const replacement = draftSentence.trim();
    if (!original || !replacement || replacement === original) return;
    if (!text.includes(original)) {
      setInlineNotice('Original sentence was modified — use Edit text to update directly.');
      return;
    }
    setText((prev) => prev.replace(original, replacement));
    setHasInlineEdits(true);
    setReport((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        providers: prev.providers.map((p) =>
          p.sentences
            ? {
                ...p,
                sentences: p.sentences.map((s) =>
                  s.text === original ? { ...s, text: replacement, flagged: false } : s,
                ),
              }
            : p,
        ),
        localAnalysis: {
          ...prev.localAnalysis,
          styleSignals: {
            ...prev.localAnalysis.styleSignals,
            sentences: prev.localAnalysis.styleSignals.sentences.map((s) =>
              s.text === original ? { ...s, text: replacement, signalLevel: 'low', reasons: [] } : s,
            ),
          },
        },
      };
    });
    setInlineNotice('Applied into your document. Click Re-scan when ready.');
  };

  const curvatureMeta = curvatureInterpretation(report?.forensics?.curvatureScore);

  return (
    <section className="dot-grid-bg min-h-[calc(100vh-4rem)] px-4 pb-12 pt-6 sm:px-6 sm:pt-8">
      <div className="mx-auto max-w-6xl space-y-4">
        {/* Compact Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Check AI</h1>
            {filename && report && !editorExpanded && (
              <Badge variant="secondary" className="max-w-[200px] truncate text-[11px]">
                {filename}
              </Badge>
            )}
          </div>

          {report && (
            <div className="flex flex-wrap items-center gap-1.5 print:hidden">
              {hasInlineEdits && (
                <Button
                  variant="brand"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  onClick={handleRunReview}
                  disabled={isScanning || verifyOpen}
                >
                  {isScanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Re-scan
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => setEditorExpanded((e) => !e)}
              >
                <PencilLine className="h-3.5 w-3.5" />
                {editorExpanded ? 'Hide editor' : 'Edit text'}
              </Button>
              <Button
                variant="brand"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={handleDownloadDocx}
                disabled={isExportingDocx}
              >
                {isExportingDocx ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                .docx
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => downloadHighlightedHtmlReport(report, filename)}
              >
                <Download className="h-3.5 w-3.5" /> .html
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-2.5 text-xs"
                onClick={() => window.print()}
              >
                <Printer className="h-3.5 w-3.5" /> PDF
              </Button>
            </div>
          )}
        </div>

        {/* Collapsible Input / Upload Box */}
        {(!report || editorExpanded) && (
          <Card className="overflow-hidden shadow-editor print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-card px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                  onChange={handleUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => fileRef.current?.click()}
                  disabled={isExtracting}
                >
                  {isExtracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
                  Upload PDF / DOCX / TXT
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setFilename('Nursing-Case-Study-Excerpt.txt');
                    setText(NURSING_EXCERPT_SAMPLE);
                    setReport(null);
                    setError(null);
                  }}
                >
                  Load sample
                </Button>
                {filename && <Badge variant="secondary" className="text-[11px]">{filename}</Badge>}
              </div>

              <div className="flex items-center gap-2.5 text-xs">
                <span className="font-medium tabular-nums text-muted-foreground">
                  {formatNumber(wc)} words
                </span>
                <Button
                  variant="brand"
                  size="sm"
                  className="h-8 px-3.5 text-xs"
                  onClick={handleRunReview}
                  disabled={isScanning || verifyOpen || !text.trim()}
                >
                  {isScanning || verifyOpen ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
                  {isWarming ? 'Waking GPU…' : isScanning ? 'Scanning…' : verifyOpen ? 'Checking…' : 'Check AI'}
                </Button>
              </div>
            </div>

            <textarea
              aria-label="Document review input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste your essay, case study, or research paper here — or upload a .pdf, .docx, .txt, or .md file above"
              rows={report ? 5 : 9}
              className="w-full resize-y bg-transparent p-4 text-sm leading-relaxed focus:outline-none"
            />
          </Card>
        )}

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            {error}
          </div>
        )}

        {/* COMPACT 73% / 27% REPORT WORKSPACE */}
        {report && (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_308px]">
            {/* LEFT (~73–75%): Document & Tabs */}
            <div className="min-w-0 space-y-3">
              {/* Compact single-row tab bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-2 py-1.5 shadow-sm print:hidden">
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'highlights', label: 'Highlights' },
                      { id: 'readability', label: 'Forensics' },
                      { id: 'citations', label: `Citations (${report.localAnalysis.citations.inTextCount})` },
                      { id: 'proofreading', label: `Proofread (${report.localAnalysis.proofreading.length})` },
                      { id: 'sections', label: 'Prose Map' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={cn(
                        'rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                        activeTab === tab.id
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {activeTab === 'highlights' && (
                  <div className="flex rounded-lg border bg-muted/40 p-0.5">
                    {(
                      [
                        { id: 'sentences', label: 'Sentences' },
                        {
                          id: 'words',
                          label: 'AI Words',
                          disabled: !(report.forensics?.tokenHighlights?.length),
                        },
                        { id: 'local', label: 'Local' },
                      ] as Array<{ id: HighlightMode; label: string; disabled?: boolean }>
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        disabled={m.disabled}
                        onClick={() => {
                          setHighlightMode(m.id);
                          setSelectedSentenceIdx(null);
                        }}
                        className={cn(
                          'rounded-md px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-40',
                          highlightMode === m.id
                            ? 'bg-card text-foreground shadow-sm'
                            : 'text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* TAB 1: Compact Highlighted Document */}
              {activeTab === 'highlights' && (
                <Card className="p-4 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {highlightMode === 'words' ? (
                        <>
                          <span className="rounded bg-orange-200 px-1.5 py-0.5 text-orange-950">Top-10</span>
                          <span className="rounded bg-amber-200 px-1.5 py-0.5 text-amber-950">Top-100</span>
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-950">Top-1000</span>
                          <span className="rounded border-b-2 border-emerald-600 bg-emerald-200/80 px-1.5 py-0.5 text-emerald-950">
                            Surprising
                          </span>
                        </>
                      ) : highlightMode === 'sentences' ? (
                        <>
                          <span className="rounded bg-rose-200 px-1.5 py-0.5 text-rose-950">
                            Strong AI ({consensusCounts.ai})
                          </span>
                          <span className="rounded bg-amber-200 px-1.5 py-0.5 text-amber-950">
                            Paraphrased / Polished ({consensusCounts.paraphrased})
                          </span>
                          <span className="rounded border px-1.5 py-0.5 text-muted-foreground">
                            Low ({consensusCounts.low})
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">
                            Elevated ({report.localAnalysis.styleSignals.elevatedSentenceCount})
                          </span>
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-900">
                            Moderate ({report.localAnalysis.styleSignals.moderateSentenceCount})
                          </span>
                        </>
                      )}
                    </div>
                    <span className="text-muted-foreground print:hidden">
                      {highlightMode === 'words' ? 'Hover word for rank' : 'Click sentence to inspect'}
                    </span>
                  </div>

                  {highlightMode === 'words' && report.forensics?.tokenHighlights ? (
                    <div className="custom-scroll max-h-[68vh] overflow-y-auto whitespace-pre-wrap pr-1 text-sm leading-[2.0]">
                      {mergeGltrWords(report.forensics.tokenHighlights).map((w, i) => (
                        <span key={i}>
                          {w.leadingSpace}
                          <span
                            title={w.r !== undefined ? `Rank #${w.r} (log-prob ${w.lp})` : undefined}
                            className={cn(
                              w.b >= 0 && 'rounded-[3px] px-[2px] py-[1px]',
                              w.b === 0 && 'bg-orange-200/90 text-orange-950',
                              w.b === 1 && 'bg-amber-200/80 text-amber-950',
                              w.b === 2 && 'bg-emerald-100/80 text-emerald-950',
                              w.b === 3 && 'border-b-2 border-emerald-600 bg-emerald-200/80 text-emerald-950',
                            )}
                          >
                            {w.text}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : highlightMode === 'sentences' ? (
                    <div className="custom-scroll max-h-[68vh] overflow-y-auto pr-1 text-sm leading-relaxed">
                      {alignedSentences.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSelectSentence(idx)}
                          className={cn(
                            'mr-1 inline rounded px-1 py-0.5 text-left transition-colors',
                            s.category === 'ai' && 'bg-rose-200/85 hover:bg-rose-300/80',
                            s.category === 'paraphrased' && 'bg-amber-200/85 hover:bg-amber-300/80',
                            s.category === 'low' && 'hover:bg-muted',
                            selectedSentenceIdx === idx && 'ring-2 ring-brand-500',
                          )}
                        >
                          {s.text}{' '}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="custom-scroll max-h-[68vh] overflow-y-auto pr-1 text-sm leading-relaxed">
                      {report.localAnalysis.styleSignals.sentences.map((s) => (
                        <button
                          key={s.index}
                          type="button"
                          onClick={() => handleSelectSentence(s.index)}
                          className={cn(
                            'mr-1 inline rounded px-1 py-0.5 text-left transition-colors',
                            s.signalLevel === 'elevated' && 'bg-amber-100/90 hover:bg-amber-200/80',
                            s.signalLevel === 'moderate' && 'bg-emerald-100/75 hover:bg-emerald-200/70',
                            s.signalLevel === 'low' && 'hover:bg-muted',
                            selectedSentenceIdx === s.index && 'ring-2 ring-brand-500',
                          )}
                        >
                          {s.text}{' '}
                        </button>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* TAB 2: Forensics & Readability */}
              {activeTab === 'readability' && (
                <div className="space-y-3">
                  {report.forensics && (
                    <Card className="space-y-3 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold">Neural Perplexity &amp; Curvature</h3>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {report.forensics.tokenRankBuckets.tokensAnalyzed} tokens
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
                        {[
                          { k: 'Perplexity', v: report.forensics.documentPerplexity },
                          { k: 'Curvature (d)', v: report.forensics.curvatureScore ?? 'n/a' },
                          { k: 'Burstiness SD', v: report.forensics.perplexityBurstinessStd },
                          { k: 'Burstiness CV', v: report.forensics.perplexityBurstinessCV },
                          { k: 'Entropy', v: `${report.forensics.wordLengthEntropy}b` },
                        ].map((m) => (
                          <div key={m.k} className="rounded-lg border bg-muted/30 p-2.5">
                            <div className="text-[11px] text-muted-foreground">{m.k}</div>
                            <div className="mt-0.5 text-base font-semibold tabular-nums">{m.v}</div>
                          </div>
                        ))}
                      </div>
                      {report.forensics.mostPredictableSentences.length > 0 && (
                        <div className="space-y-1.5 border-t pt-2.5">
                          <p className="text-xs font-medium">Most predictable sentences</p>
                          <ul className="space-y-1">
                            {report.forensics.mostPredictableSentences.slice(0, 4).map((item, i) => (
                              <li key={i} className="flex items-start justify-between gap-2 rounded-lg bg-muted/40 p-2 text-xs">
                                <span className="leading-snug">{item.text}</span>
                                <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                                  PPL {item.perplexity}
                                </Badge>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </Card>
                  )}
                  <div className="grid gap-3 md:grid-cols-2">
                    <Card className="p-4">
                      <h3 className="mb-2 text-sm font-semibold">Readability</h3>
                      <dl className="grid grid-cols-2 gap-2 text-xs">
                        {[
                          { k: 'Flesch Ease', v: report.localAnalysis.readability.fleschReadingEase },
                          { k: 'FK Grade', v: report.localAnalysis.readability.fleschKincaidGrade },
                          { k: 'Avg Sentence', v: `${report.localAnalysis.readability.avgSentenceLength}w` },
                          { k: 'Burstiness', v: report.localAnalysis.readability.burstinessRatio },
                          { k: 'Passive Est.', v: `${report.localAnalysis.readability.passiveVoicePercent}%` },
                          { k: 'Vocab TTR', v: report.localAnalysis.readability.typeTokenRatio },
                        ].map((row) => (
                          <div key={row.k} className="rounded-lg border bg-muted/30 p-2">
                            <dt className="text-[11px] text-muted-foreground">{row.k}</dt>
                            <dd className="text-sm font-semibold tabular-nums">{row.v}</dd>
                          </div>
                        ))}
                      </dl>
                    </Card>
                    <Card className="space-y-3 p-4">
                      <div>
                        <h3 className="text-sm font-semibold">Formulaic Phrases</h3>
                        {report.localAnalysis.styleSignals.formulaicPhrases.length === 0 ? (
                          <p className="mt-1 text-xs text-muted-foreground">None found.</p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {report.localAnalysis.styleSignals.formulaicPhrases.map((h) => (
                              <Badge key={h.phrase} variant="soft" className="text-[11px]">
                                {h.phrase} ×{h.count}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="border-t pt-2.5">
                        <h3 className="text-sm font-semibold">Repeated Openers (3+)</h3>
                        {report.localAnalysis.styleSignals.repeatedStarters.length === 0 ? (
                          <p className="mt-1 text-xs text-muted-foreground">Good variety.</p>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {report.localAnalysis.styleSignals.repeatedStarters.map((r) => (
                              <Badge key={r.word} variant="outline" className="text-[11px]">
                                &ldquo;{r.word}&rdquo; ×{r.count}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </Card>
                  </div>
                </div>
              )}

              {/* TAB 3: Citations */}
              {activeTab === 'citations' && (
                <div className="grid gap-3 md:grid-cols-2">
                  <Card className="space-y-2.5 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                        <BookOpen className="h-4 w-4 text-primary" /> Citation Audit
                      </h3>
                      <Badge variant={report.localAnalysis.citations.commaConsistent ? 'success' : 'warning'}>
                        {report.localAnalysis.citations.commaConsistent ? 'Consistent' : 'Mixed commas'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {report.localAnalysis.citations.inTextCount} in-text ({report.localAnalysis.citations.uniqueInTextCount} unique) ·{' '}
                      {report.localAnalysis.citations.referenceCount} references
                    </p>
                    {report.localAnalysis.citations.styleIssues.map((iss, i) => (
                      <div key={i} className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 text-xs">
                        <code className="font-mono font-semibold">{iss.excerpt}</code> — {iss.message}
                      </div>
                    ))}
                    {report.localAnalysis.citations.unmatchedCitations.map((c, i) => (
                      <p key={i} className="text-xs text-destructive">• {c.message}</p>
                    ))}
                  </Card>
                  <Card className="space-y-2.5 p-4">
                    <h3 className="text-sm font-semibold">Reference List</h3>
                    {report.localAnalysis.citations.referenceCount === 0 ? (
                      <p className="text-xs text-muted-foreground">No separate References section detected.</p>
                    ) : report.localAnalysis.citations.uncitedReferences.length === 0 ? (
                      <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> Every detected reference is cited in prose.
                      </p>
                    ) : (
                      report.localAnalysis.citations.uncitedReferences.map((r, i) => (
                        <p key={i} className="rounded-lg border p-2 text-xs text-muted-foreground">{r.text}</p>
                      ))
                    )}
                  </Card>
                </div>
              )}

              {/* TAB 4: Proofreading */}
              {activeTab === 'proofreading' && (
                <Card className="space-y-2 p-4">
                  <h3 className="text-sm font-semibold">Proofreading Flags</h3>
                  {report.localAnalysis.proofreading.length === 0 ? (
                    <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" /> No duplicate words or typo patterns detected.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {report.localAnalysis.proofreading.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <div>
                            <code className="rounded bg-amber-200/70 px-1 font-mono font-semibold">{item.match}</code> →{' '}
                            <code className="rounded bg-emerald-100 px-1 font-mono font-semibold text-emerald-900">{item.suggestion}</code>{' '}
                            <span className="text-muted-foreground">— {item.message}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}

              {/* TAB 5: Prose Map */}
              {activeTab === 'sections' && (
                <Card className="overflow-x-auto p-4">
                  <h3 className="mb-2 text-sm font-semibold">Paragraph Localization</h3>
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-1.5 pr-2 font-medium">#</th>
                        <th className="py-1.5 pr-2 font-medium">Section</th>
                        <th className="py-1.5 pr-2 font-medium">Words</th>
                        <th className="py-1.5 pr-2 font-medium">CV</th>
                        <th className="py-1.5 pr-2 font-medium">Formulaic</th>
                        <th className="py-1.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {report.localAnalysis.sections.map((s) => (
                        <tr key={s.index}>
                          <td className="py-1.5 pr-2 tabular-nums text-muted-foreground">{s.index + 1}</td>
                          <td className="max-w-[260px] truncate py-1.5 pr-2 font-medium">{s.heading}</td>
                          <td className="py-1.5 pr-2 tabular-nums">{s.wordCount}</td>
                          <td className="py-1.5 pr-2 tabular-nums text-muted-foreground">
                            {s.qualifying ? (s.burstinessCV ?? '—') : '—'}
                          </td>
                          <td className="py-1.5 pr-2 tabular-nums text-muted-foreground">
                            {s.qualifying ? (s.formulaicCount ?? 0) : '—'}
                          </td>
                          <td className="py-1.5">
                            {!s.qualifying ? (
                              <Badge variant="outline" className="text-[10px]">Excluded</Badge>
                            ) : s.riskLevel === 'elevated' ? (
                              <Badge variant="warning" className="text-[10px]">Elevated</Badge>
                            ) : s.riskLevel === 'moderate' ? (
                              <Badge variant="soft" className="text-[10px]">Moderate</Badge>
                            ) : (
                              <Badge variant="success" className="text-[10px]">Low</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Info className="h-3 w-3" /> Cover metadata, tables, and references are excluded from scoring.
                  </p>
                </Card>
              )}
            </div>

            {/* RIGHT (~25–27%): Sticky Compact Run Summary & Passage Inspector */}
            <aside className="space-y-3 lg:sticky lg:top-20 print:hidden">
              <Card className="space-y-3 p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-foreground">Run Summary</h2>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {formatNumber(report.wordsAnalyzed)} / {formatNumber(report.totalWords)} w
                  </span>
                </div>

                {/* Compact dual detector rings */}
                <div className="space-y-2">
                  {report.providers
                    .filter((p) => p.status !== 'not_configured')
                    .map((p) => (
                      <CompactDetectorRow key={p.provider} p={p} />
                    ))}
                </div>

                {/* Forensics micro-strip */}
                {report.forensics && (
                  <div className="space-y-1.5 border-t pt-2.5 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Curvature (d)</span>
                      <span className={cn('font-semibold tabular-nums', curvatureMeta.color)}>
                        {report.forensics.curvatureScore ?? 'n/a'} · {curvatureMeta.label}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Perplexity / CV</span>
                      <span className="font-medium tabular-nums">
                        {report.forensics.documentPerplexity} / {report.forensics.perplexityBurstinessCV}
                      </span>
                    </div>
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div style={{ width: `${report.forensics.tokenRankBuckets.top10}%` }} className="bg-orange-400" />
                      <div style={{ width: `${report.forensics.tokenRankBuckets.top100}%` }} className="bg-amber-300" />
                      <div style={{ width: `${report.forensics.tokenRankBuckets.top1000}%` }} className="bg-emerald-300" />
                      <div style={{ width: `${report.forensics.tokenRankBuckets.surprisingGt1000}%` }} className="bg-emerald-600" />
                    </div>
                    <div className="flex justify-between text-[10px] text-muted-foreground tabular-nums">
                      <span>Top-10: {report.forensics.tokenRankBuckets.top10}%</span>
                      <span>Surprising: {report.forensics.tokenRankBuckets.surprisingGt1000}%</span>
                    </div>
                  </div>
                )}

                {/* Compact counts */}
                <div className="grid grid-cols-3 gap-1.5 border-t pt-2.5 text-center">
                  <div className="rounded-lg bg-muted/40 py-1.5">
                    <div className="text-sm font-semibold tabular-nums">{report.localAnalysis.documentStats.excludedWords}</div>
                    <div className="text-[10px] text-muted-foreground">Excluded</div>
                  </div>
                  <div className="rounded-lg bg-muted/40 py-1.5">
                    <div className="text-sm font-semibold tabular-nums">{report.localAnalysis.citations.inTextCount}</div>
                    <div className="text-[10px] text-muted-foreground">Citations</div>
                  </div>
                  <div className="rounded-lg bg-muted/40 py-1.5">
                    <div className="text-sm font-semibold tabular-nums">{report.localAnalysis.proofreading.length}</div>
                    <div className="text-[10px] text-muted-foreground">Typos</div>
                  </div>
                </div>

                {/* Tight caution note */}
                <p className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50/80 p-2 text-[11px] leading-snug text-amber-950">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    {hasBorderlineSignal
                      ? 'Borderline signal: lightly polished human prose can trigger false positives. '
                      : 'Estimates only — never proof of authorship. '}
                    <a href="/guide" className="font-semibold underline">Guide</a>
                  </span>
                </p>
              </Card>

              {/* Inline In-Place Fix Studio (edit, auto-fix, or paraphrase without leaving /detector) */}
              <div ref={inspectorRef}>
                <Card className="space-y-2.5 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold">Edit / Fix Sentence</h3>
                    {selectedAligned ? (
                      <Badge
                        variant={
                          selectedAligned.category === 'ai'
                            ? 'warning'
                            : selectedAligned.category === 'paraphrased'
                              ? 'soft'
                              : 'secondary'
                        }
                        className="text-[10px]"
                      >
                        {selectedAligned.category === 'ai'
                          ? 'Strong AI'
                          : selectedAligned.category === 'paraphrased'
                            ? 'Paraphrased'
                            : 'Low'}
                      </Badge>
                    ) : selectedLocal ? (
                      <Badge variant="soft" className="text-[10px] capitalize">
                        {selectedLocal.signalLevel}
                      </Badge>
                    ) : null}
                  </div>

                  {!(selectedAligned || selectedLocal) ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Click any highlighted sentence on the left to edit it manually, auto-fix it, or paraphrase it right here without losing your report.
                    </p>
                  ) : (
                    <>
                      {selectedAligned && (
                        <>
                          <div className="flex flex-wrap gap-1 text-[10px]">
                            {selectedAligned.primaryProb !== null && (
                              <Badge variant="outline" className="text-[10px]">
                                Primary {Math.round(selectedAligned.primaryProb * 100)}%
                              </Badge>
                            )}
                            {selectedAligned.paraphraseProb !== null && (
                              <Badge variant="outline" className="text-[10px]">
                                Resil {Math.round(selectedAligned.paraphraseProb * 100)}%
                              </Badge>
                            )}
                            {selectedAligned.perplexity !== null && (
                              <Badge variant="outline" className="font-mono text-[10px]">
                                PPL {selectedAligned.perplexity}
                              </Badge>
                            )}
                          </div>
                          {selectedAligned.patternReasons.length > 0 && (
                            <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-muted-foreground">
                              {selectedAligned.patternReasons.slice(0, 3).map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}

                      {selectedLocal && selectedLocal.reasons.length > 0 && (
                        <ul className="list-disc space-y-0.5 pl-4 text-[11px] leading-snug text-muted-foreground">
                          {selectedLocal.reasons.slice(0, 3).map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}

                      <textarea
                        aria-label="Edit selected sentence"
                        value={draftSentence}
                        onChange={(e) => setDraftSentence(e.target.value)}
                        rows={4}
                        className="w-full resize-y rounded-lg border border-input bg-background p-2.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-ring"
                      />

                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={isRewritingInline !== null}
                          onClick={() => void handleInlineRewrite('humanize')}
                        >
                          {isRewritingInline === 'humanize' ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <SlidersHorizontal className="h-3 w-3" />
                          )}
                          Auto-fix
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={isRewritingInline !== null}
                          onClick={() => void handleInlineRewrite('paraphrase')}
                        >
                          {isRewritingInline === 'paraphrase' ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Repeat2 className="h-3 w-3" />
                          )}
                          Paraphrase
                        </Button>
                      </div>

                      <Button
                        size="sm"
                        variant="brand"
                        className="h-8 w-full text-xs"
                        disabled={!draftSentence.trim() || draftSentence.trim() === activeSentenceText}
                        onClick={handleApplyInlineEdit}
                      >
                        <Check className="h-3.5 w-3.5" /> Apply to document
                      </Button>

                      {inlineNotice && (
                        <p className="text-[11px] leading-snug text-emerald-700 dark:text-emerald-400">
                          {inlineNotice}
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={() => sendToTool('humanizer', draftSentence.trim() || activeSentenceText)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-primary"
                      >
                        <ExternalLink className="h-3 w-3" /> Open in full Humanizer
                      </button>
                    </>
                  )}
                </Card>
              </div>
            </aside>
          </div>
        )}

        <TurnstileModal
          open={verifyOpen}
          action="detect"
          onClose={() => setVerifyOpen(false)}
          onVerified={(token) => {
            setVerifyOpen(false);
            void executeReview(token, true);
          }}
        />
      </div>
    </section>
  );
}
