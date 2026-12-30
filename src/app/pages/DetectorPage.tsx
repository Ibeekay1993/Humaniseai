import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  FileSearch,
  FileText,
  FileUp,
  Info,
  Loader2,
  Printer,
  Repeat2,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/input';
import { TURNSTILE_SITE_KEY, TurnstileWidget } from '@/components/shared/TurnstileWidget';
import {
  extractDocumentFile,
  runAIDetection,
  runDocumentAnalysis,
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

function ScoreRing({
  percentage,
  tone,
}: {
  percentage: number;
  tone: 'high' | 'medium' | 'low';
}) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const r = 34;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (clamped / 100) * circumference;
  const strokeColor =
    tone === 'high' ? '#e11d48' : tone === 'medium' ? '#d97706' : '#059669';

  return (
    <div className="relative flex h-[84px] w-[84px] shrink-0 items-center justify-center">
      <svg className="h-[84px] w-[84px] -rotate-90" viewBox="0 0 84 84" aria-hidden="true">
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          className="text-muted/80"
        />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="7"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-lg font-semibold tabular-nums text-foreground">
        {clamped}%
      </span>
    </div>
  );
}

function DetectorGaugeCard({ p }: { p: DetectorProviderResult }) {
  const aiPct = typeof p.aiProbability === 'number' ? Math.round(p.aiProbability * 100) : null;
  const displayName = p.provider === 'modal' ? 'AI Writing Detector' : p.name;
  const tone: 'high' | 'medium' | 'low' =
    aiPct !== null && aiPct >= 60 ? 'high' : aiPct !== null && aiPct >= 20 ? 'medium' : 'low';

  return (
    <Card className="flex flex-col justify-between p-5">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-semibold leading-snug">{displayName}</h3>
          {p.status === 'ok' ? (
            <Badge
              variant={tone === 'high' ? 'warning' : tone === 'medium' ? 'soft' : 'success'}
              className="shrink-0 whitespace-nowrap"
            >
              {p.classification ? p.classification : 'Live'}
            </Badge>
          ) : p.status === 'scanning' ? (
            <Badge variant="soft" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
              <Loader2 className="h-3 w-3 animate-spin" /> Scanning
            </Badge>
          ) : (
            <Badge variant="destructive" className="shrink-0 whitespace-nowrap">
              Unavailable
            </Badge>
          )}
        </div>

        {p.status === 'ok' && aiPct !== null ? (
          <div className="flex items-center gap-4">
            <ScoreRing percentage={aiPct} tone={tone} />
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-foreground">
                {aiPct >= 60
                  ? 'Elevated AI pattern signal'
                  : aiPct >= 20
                    ? 'Mixed / moderate signal'
                    : 'Low signal (<20% threshold)'}
              </p>
              <p className="text-[11px] leading-snug text-muted-foreground">
                {p.summary ?? 'Independent estimate across qualifying prose.'}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {p.message ?? 'Analysis unavailable.'}
          </p>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t pt-2.5 text-[11px] text-muted-foreground">
        <span>{p.status === 'ok' ? 'Overlapping sliding windows' : 'Estimate only'}</span>
        <span className="tabular-nums">{p.status === 'ok' && p.latencyMs ? `${(p.latencyMs / 1000).toFixed(1)}s` : ''}</span>
      </div>
    </Card>
  );
}

function curvatureInterpretation(d: number | undefined): { label: string; color: string } {
  if (typeof d !== 'number') return { label: 'n/a', color: 'text-muted-foreground' };
  if (d >= 0.4) return { label: 'High predictability', color: 'text-rose-600 dark:text-rose-400' };
  if (d >= -0.3) return { label: 'Borderline / mixed', color: 'text-amber-600 dark:text-amber-400' };
  return { label: 'Natural variation', color: 'text-emerald-700 dark:text-emerald-400' };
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
  const [activeTab, setActiveTab] = useState<ReportTab>('highlights');
  const [highlightMode, setHighlightMode] = useState<HighlightMode>('sentences');
  const [selectedSentenceIdx, setSelectedSentenceIdx] = useState<number | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isWarming, setIsWarming] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DetectionReportResponse | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);

  useEffect(() => {
    if (incomingState?.text && incomingState.text !== text) {
      setText(incomingState.text);
      setFilename(incomingState.fromTool ? `From ${incomingState.fromTool}` : null);
      setReport(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingState?.text]);

  const wc = countWords(text);

  const alignedSentences = useMemo<AlignedSentence[]>(
    () => (report ? alignSentenceSignals(report) : []),
    [report],
  );

  const hasDualScores = useMemo(
    () => alignedSentences.some((s) => s.primaryProb !== null || s.paraphraseProb !== null),
    [alignedSentences],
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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read document.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRunReview = async () => {
    if (!text.trim()) {
      setError('Paste text or upload a PDF, DOCX, TXT, or MD file first.');
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError('Please complete the verification check below first.');
      return;
    }
    setError(null);
    setIsScanning(true);
    setIsWarming(false);
    setSelectedSentenceIdx(null);
    try {
      // 1) Instant (<20ms) Zero-API academic diagnostics first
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
            message: 'Scanning qualifying prose with overlapping sliding windows…',
          },
          {
            provider: 'paraphrase',
            name: 'Paraphrase-Resilience Detector',
            status: 'scanning',
            message: 'Checking paraphrase and structural rewriting patterns…',
          },
        ],
        caution:
          'AI detectors can produce false positives, especially on formal academic writing and non-native English. Treat every score as an indicator requiring human review, never proof of misconduct.',
      });

      // 2) Live GPU dual-stage + neural forensics scan with automatic cold-start retry
      const res = await runAIDetection(text, undefined, {
        turnstileToken: turnstileToken ?? undefined,
        onWarming: () => {
          setIsWarming(true);
          setReport((prev) =>
            prev
              ? {
                  ...prev,
                  providers: prev.providers.map((p) => ({
                    ...p,
                    status: 'scanning',
                    message: 'Waking GPU engines after idle — retrying automatically…',
                  })),
                }
              : prev,
          );
        },
      });
      setReport(res);
      setHighlightMode('sentences');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setIsScanning(false);
      setIsWarming(false);
      if (TURNSTILE_SITE_KEY) setTurnstileReset((n) => n + 1);
    }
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

  const curvatureMeta = curvatureInterpretation(report?.forensics?.curvatureScore);

  return (
    <section className="dot-grid-bg min-h-[calc(100vh-4rem)] px-4 pb-16 pt-10 sm:px-6 sm:pt-12">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Check AI</h1>
          {report && (
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <Button
                variant="brand"
                size="sm"
                onClick={handleDownloadDocx}
                disabled={isExportingDocx}
              >
                {isExportingDocx ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                Download .docx
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadHighlightedHtmlReport(report, filename)}
              >
                <Download className="h-3.5 w-3.5" /> Download .html
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" /> Export PDF
              </Button>
            </div>
          )}
        </div>

        {/* Input / Upload card */}
        <Card className="overflow-hidden shadow-editor print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-3 sm:px-5">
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
                onClick={() => {
                  setFilename('Nursing-Case-Study-Excerpt.txt');
                  setText(NURSING_EXCERPT_SAMPLE);
                  setReport(null);
                  setError(null);
                }}
              >
                Load sample excerpt
              </Button>
              {filename && <Badge variant="secondary">{filename}</Badge>}
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="font-medium tabular-nums">{formatNumber(wc)} words</span>
              <Button variant="brand" size="sm" onClick={handleRunReview} disabled={isScanning || !text.trim()}>
                {isScanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
                {isWarming ? 'Waking GPU…' : isScanning ? 'Analyzing…' : 'Run Document Review'}
              </Button>
            </div>
          </div>

          <textarea
            aria-label="Document review input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste your essay, case study, or research paper here — or upload a .pdf, .docx, .txt, or .md file above"
            rows={7}
            className="w-full resize-y bg-transparent p-5 text-sm leading-relaxed focus:outline-none"
          />
        </Card>

        <TurnstileWidget
          action="detect"
          resetSignal={turnstileReset}
          onTokenChange={setTurnstileToken}
          className="print:hidden"
        />

        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            {error}
          </div>
        )}

        {report && (
          <div className="space-y-6">
            {/* Caution strip (includes APT-Eval borderline AI-polished warning when relevant) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              <span className="inline-flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  {hasBorderlineSignal
                    ? 'Mixed or borderline signal: lightly polished human writing (grammar or clarity edits) can trigger false positives. '
                    : 'Estimates only — never averaged into a single verdict. '}
                  {formatNumber(report.wordsAnalyzed)} qualifying / {formatNumber(report.totalWords)} total words.
                </span>
              </span>
              <a href="/guide" className="font-semibold underline print:hidden">How to interpret</a>
            </div>

            {/* Independent Detector Ring Gauges */}
            <div className="grid gap-4 md:grid-cols-3">
              {report.providers
                .filter((p) => p.status !== 'not_configured')
                .map((p) => (
                  <DetectorGaugeCard key={p.provider} p={p} />
                ))}

              <Card className="flex flex-col justify-between p-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Statistical Forensics</h3>
                    <Badge variant={report.forensics ? 'success' : 'soft'}>
                      {report.forensics ? 'Active' : 'Instant'}
                    </Badge>
                  </div>
                  {report.forensics ? (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Predictability curvature (d)</span>
                        <span className={cn('font-semibold tabular-nums', curvatureMeta.color)}>
                          {report.forensics.curvatureScore ?? 'n/a'} · {curvatureMeta.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Document perplexity</span>
                        <span className="font-semibold tabular-nums">{report.forensics.documentPerplexity}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">Burstiness ratio (CV)</span>
                        <span className="font-semibold tabular-nums">{report.forensics.perplexityBurstinessCV}</span>
                      </div>
                      <div className="pt-1">
                        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                          <div style={{ width: `${report.forensics.tokenRankBuckets.top10}%` }} className="bg-orange-400" title="Top-10 predictable" />
                          <div style={{ width: `${report.forensics.tokenRankBuckets.top100}%` }} className="bg-amber-300" title="Top-100" />
                          <div style={{ width: `${report.forensics.tokenRankBuckets.top1000}%` }} className="bg-emerald-300" title="Top-1000" />
                          <div style={{ width: `${report.forensics.tokenRankBuckets.surprisingGt1000}%` }} className="bg-emerald-600" title=">1000 surprising" />
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                          Top-10 predictable: {report.forensics.tokenRankBuckets.top10}% · Surprising: {report.forensics.tokenRankBuckets.surprisingGt1000}%
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Readability, burstiness, citation matching, and typo diagnostics ready. Token-level perplexity &amp; GLTR heatmap load with the scan.
                    </p>
                  )}
                </div>
                <p className="mt-3 border-t pt-2.5 text-[11px] text-muted-foreground tabular-nums">
                  {hasDualScores
                    ? `Sentences: ${consensusCounts.ai} AI · ${consensusCounts.paraphrased} paraphrased/mixed · ${consensusCounts.low} low`
                    : `${report.localAnalysis.styleSignals.elevatedSentenceCount} elevated · ${report.localAnalysis.styleSignals.moderateSentenceCount} moderate`}
                </p>
              </Card>
            </div>

            {/* Overview Stats */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                { label: 'Total words', value: formatNumber(report.localAnalysis.documentStats.totalWords) },
                { label: 'Qualifying prose', value: formatNumber(report.localAnalysis.documentStats.qualifyingWords) },
                { label: 'Excluded (refs/tables)', value: formatNumber(report.localAnalysis.documentStats.excludedWords) },
                { label: 'Citations found', value: formatNumber(report.localAnalysis.citations.inTextCount) },
                { label: 'Proofreading flags', value: formatNumber(report.localAnalysis.proofreading.length) },
              ].map((stat) => (
                <Card key={stat.label} className="p-4">
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">{stat.value}</p>
                </Card>
              ))}
            </div>

            {/* Report Tabs */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm print:hidden">
              {(
                [
                  { id: 'highlights', label: 'Highlights & AI Words' },
                  { id: 'readability', label: 'Forensics & Style' },
                  { id: 'citations', label: `Citations (${report.localAnalysis.citations.inTextCount})` },
                  { id: 'proofreading', label: `Proofreading (${report.localAnalysis.proofreading.length})` },
                  { id: 'sections', label: 'Prose Map' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'rounded-lg px-3.5 py-2 text-xs font-medium transition-colors',
                    activeTab === tab.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* TAB 1: Interactive 3-Mode Highlight Viewer */}
            {activeTab === 'highlights' && (
              <div className="grid gap-5 lg:grid-cols-3">
                <Card className="p-5 lg:col-span-2">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                    <div>
                      <h3 className="text-sm font-semibold">
                        {highlightMode === 'words'
                          ? 'Word-Level Predictability Heatmap (GLTR)'
                          : highlightMode === 'sentences'
                            ? 'Qualifying Prose — Dual-Detector Sentence Highlights'
                            : 'Qualifying Prose — Local Stylistic Signals'}
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {highlightMode === 'words'
                          ? 'Orange/yellow tokens ranked highly predictable by a reference language model; emerald tokens show surprising word choices.'
                          : highlightMode === 'sentences'
                            ? 'Click any sentence to inspect exact scores from both independent detectors and perplexity.'
                            : report.localAnalysis.disclaimer}
                      </p>
                    </div>

                    <div className="flex rounded-lg border bg-muted/40 p-0.5 print:hidden">
                      {(
                        [
                          { id: 'sentences', label: 'Sentences' },
                          {
                            id: 'words',
                            label: 'AI Words',
                            disabled: !(report.forensics?.tokenHighlights?.length),
                          },
                          { id: 'local', label: 'Local Signals' },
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
                            'rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40',
                            highlightMode === m.id
                              ? 'bg-card text-foreground shadow-sm'
                              : 'text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Color Legend */}
                  <div className="mb-4 flex flex-wrap items-center gap-2 text-[11px]">
                    {highlightMode === 'words' ? (
                      <>
                        <span className="rounded bg-orange-200 px-2 py-0.5 text-orange-950 dark:bg-orange-900/60 dark:text-orange-100">
                          Top-10 predictable
                        </span>
                        <span className="rounded bg-amber-200 px-2 py-0.5 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100">
                          Top-100
                        </span>
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-950 dark:bg-emerald-950/70 dark:text-emerald-200">
                          Top-1000
                        </span>
                        <span className="rounded border-b-2 border-emerald-600 bg-emerald-200/80 px-2 py-0.5 text-emerald-950 dark:bg-emerald-900/60 dark:text-emerald-100">
                          Surprising (&gt;1000)
                        </span>
                      </>
                    ) : highlightMode === 'sentences' ? (
                      <>
                        <span className="rounded bg-rose-200 px-2 py-0.5 text-rose-950 dark:bg-rose-950/70 dark:text-rose-200">
                          Strong AI signal ({consensusCounts.ai})
                        </span>
                        <span className="rounded bg-amber-200 px-2 py-0.5 text-amber-950 dark:bg-amber-900/50 dark:text-amber-100">
                          Paraphrased / AI-polished ({consensusCounts.paraphrased})
                        </span>
                        <span className="rounded border px-2 py-0.5 text-muted-foreground">
                          Low signal ({consensusCounts.low})
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                          Elevated ({report.localAnalysis.styleSignals.elevatedSentenceCount})
                        </span>
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200">
                          Moderate ({report.localAnalysis.styleSignals.moderateSentenceCount})
                        </span>
                      </>
                    )}
                  </div>

                  {/* Highlight Body */}
                  {highlightMode === 'words' && report.forensics?.tokenHighlights ? (
                    <div className="whitespace-pre-wrap text-sm leading-[2.05]">
                      {mergeGltrWords(report.forensics.tokenHighlights).map((w, i) => (
                        <span key={i}>
                          {w.leadingSpace}
                          <span
                            title={
                              w.r !== undefined
                                ? `Rank #${w.r} (log-prob ${w.lp})`
                                : undefined
                            }
                            className={cn(
                              w.b >= 0 && 'rounded-[3px] px-[2px] py-[1px]',
                              w.b === 0 && 'bg-orange-200/90 text-orange-950 dark:bg-orange-900/60 dark:text-orange-100',
                              w.b === 1 && 'bg-amber-200/80 text-amber-950 dark:bg-amber-900/45 dark:text-amber-100',
                              w.b === 2 && 'bg-emerald-100/80 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-200',
                              w.b === 3 && 'border-b-2 border-emerald-600 bg-emerald-200/80 text-emerald-950 dark:bg-emerald-900/50 dark:text-emerald-100',
                            )}
                          >
                            {w.text}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : highlightMode === 'sentences' ? (
                    <div className="space-y-1 text-sm leading-relaxed">
                      {alignedSentences.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setSelectedSentenceIdx(idx)}
                          className={cn(
                            'mr-1 inline rounded px-1 py-0.5 text-left transition-colors',
                            s.category === 'ai' &&
                              'bg-rose-200/85 hover:bg-rose-300/80 dark:bg-rose-950/70 dark:hover:bg-rose-900/60',
                            s.category === 'paraphrased' &&
                              'bg-amber-200/85 hover:bg-amber-300/80 dark:bg-amber-900/50 dark:hover:bg-amber-800/60',
                            s.category === 'low' && 'hover:bg-muted',
                            selectedSentenceIdx === idx && 'ring-2 ring-brand-500',
                          )}
                        >
                          {s.text}{' '}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1 text-sm leading-relaxed">
                      {report.localAnalysis.styleSignals.sentences.map((s) => (
                        <button
                          key={s.index}
                          type="button"
                          onClick={() => setSelectedSentenceIdx(s.index)}
                          className={cn(
                            'mr-1 inline rounded px-1 py-0.5 text-left transition-colors',
                            s.signalLevel === 'elevated' &&
                              'bg-amber-100/90 hover:bg-amber-200/80 dark:bg-amber-900/40 dark:hover:bg-amber-800/50',
                            s.signalLevel === 'moderate' &&
                              'bg-emerald-100/75 hover:bg-emerald-200/70 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/60',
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

                {/* Passage Inspector */}
                <Card className="h-fit space-y-4 p-5 print:hidden">
                  <h3 className="text-sm font-semibold">Passage Inspector</h3>
                  {selectedAligned ? (
                    <div className="space-y-3">
                      <Badge
                        variant={
                          selectedAligned.category === 'ai'
                            ? 'warning'
                            : selectedAligned.category === 'paraphrased'
                              ? 'soft'
                              : 'secondary'
                        }
                      >
                        {selectedAligned.category === 'ai'
                          ? 'Strong AI signal'
                          : selectedAligned.category === 'paraphrased'
                            ? 'Paraphrased / AI-polished'
                            : 'Low signal'}
                      </Badge>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedAligned.primaryProb !== null && (
                          <Badge variant={selectedAligned.primaryFlagged ? 'warning' : 'secondary'}>
                            Primary {Math.round(selectedAligned.primaryProb * 100)}%
                          </Badge>
                        )}
                        {selectedAligned.paraphraseProb !== null && (
                          <Badge variant={selectedAligned.paraphraseFlagged ? 'warning' : 'secondary'}>
                            Resilience {Math.round(selectedAligned.paraphraseProb * 100)}%
                          </Badge>
                        )}
                        {selectedAligned.perplexity !== null && (
                          <Badge variant="outline" className="font-mono text-[10px]">
                            PPL {selectedAligned.perplexity}
                          </Badge>
                        )}
                      </div>
                      <p className="rounded-lg bg-muted/60 p-3 text-xs leading-relaxed">
                        {selectedAligned.text}
                      </p>
                      {selectedAligned.patternReasons.length > 0 ? (
                        <div className="space-y-1">
                          <p className="text-[11px] font-semibold">Observable patterns</p>
                          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                            {selectedAligned.patternReasons.map((reason, i) => (
                              <li key={i}>{reason}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          No elevated predictability or formulaic patterns observed.
                        </p>
                      )}
                      <div className="flex flex-col gap-2 pt-1">
                        <Button size="sm" variant="brand" onClick={() => sendToTool('humanizer', selectedAligned.text)}>
                          <SlidersHorizontal className="h-3.5 w-3.5" /> Open in Humanizer
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => sendToTool('paraphraser', selectedAligned.text)}>
                          <Repeat2 className="h-3.5 w-3.5" /> Open in Paraphraser
                        </Button>
                      </div>
                    </div>
                  ) : selectedLocal ? (
                    <div className="space-y-3">
                      <Badge
                        variant={
                          selectedLocal.signalLevel === 'elevated'
                            ? 'warning'
                            : selectedLocal.signalLevel === 'moderate'
                              ? 'soft'
                              : 'secondary'
                        }
                        className="capitalize"
                      >
                        {selectedLocal.signalLevel} signal · {selectedLocal.wordCount} words
                      </Badge>
                      <p className="rounded-lg bg-muted/60 p-3 text-xs leading-relaxed">
                        {selectedLocal.text}
                      </p>
                      {selectedLocal.reasons.length > 0 ? (
                        <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                          {selectedLocal.reasons.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-muted-foreground">No formulaic patterns detected.</p>
                      )}
                      <div className="flex flex-col gap-2 pt-1">
                        <Button size="sm" variant="brand" onClick={() => sendToTool('humanizer', selectedLocal.text)}>
                          <SlidersHorizontal className="h-3.5 w-3.5" /> Open in Humanizer
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => sendToTool('paraphraser', selectedLocal.text)}>
                          <Repeat2 className="h-3.5 w-3.5" /> Open in Paraphraser
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {highlightMode === 'words'
                        ? 'Hover any word to see its exact token predictability rank and log-probability, or switch to Sentences to rewrite a flagged passage.'
                        : 'Click any sentence to inspect both detector scores, perplexity, and rewrite it in Humanize or Paraphraser.'}
                    </p>
                  )}
                </Card>
              </div>
            )}

            {/* TAB 2: Forensics & Style */}
            {activeTab === 'readability' && (
              <div className="space-y-4">
                {report.forensics && (
                  <Card className="space-y-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold">Neural Perplexity, Curvature &amp; Predictability</h3>
                        <p className="text-xs text-muted-foreground">
                          Single-pass token analysis on qualifying prose ({report.forensics.tokenRankBuckets.tokensAnalyzed} tokens).
                        </p>
                      </div>
                      <Badge variant="soft">Forensics Engine</Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                      {[
                        { k: 'Document Perplexity', v: report.forensics.documentPerplexity },
                        { k: 'Curvature (d)', v: report.forensics.curvatureScore ?? 'n/a' },
                        { k: 'Burstiness (SD)', v: report.forensics.perplexityBurstinessStd },
                        { k: 'Burstiness (CV)', v: report.forensics.perplexityBurstinessCV },
                        { k: 'Word Entropy', v: `${report.forensics.wordLengthEntropy} bits` },
                      ].map((m) => (
                        <div key={m.k} className="rounded-lg border bg-muted/30 p-3">
                          <div className="text-muted-foreground">{m.k}</div>
                          <div className="mt-1 text-lg font-semibold tabular-nums">{m.v}</div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-xs font-medium">Token predictability distribution (GLTR)</p>
                      <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                        <div style={{ width: `${report.forensics.tokenRankBuckets.top10}%` }} className="bg-orange-400" />
                        <div style={{ width: `${report.forensics.tokenRankBuckets.top100}%` }} className="bg-amber-300" />
                        <div style={{ width: `${report.forensics.tokenRankBuckets.top1000}%` }} className="bg-emerald-300" />
                        <div style={{ width: `${report.forensics.tokenRankBuckets.surprisingGt1000}%` }} className="bg-emerald-600" />
                      </div>
                      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground tabular-nums">
                        <span>Top-10: <strong className="text-foreground">{report.forensics.tokenRankBuckets.top10}%</strong></span>
                        <span>Top-100: <strong className="text-foreground">{report.forensics.tokenRankBuckets.top100}%</strong></span>
                        <span>Top-1000: <strong className="text-foreground">{report.forensics.tokenRankBuckets.top1000}%</strong></span>
                        <span>Surprising (&gt;1000): <strong className="text-emerald-700 dark:text-emerald-300">{report.forensics.tokenRankBuckets.surprisingGt1000}%</strong></span>
                      </div>
                    </div>

                    {report.forensics.mostPredictableSentences.length > 0 && (
                      <div className="space-y-2 border-t pt-3">
                        <p className="text-xs font-medium">Most predictable sentences (lowest perplexity)</p>
                        <ul className="space-y-1.5">
                          {report.forensics.mostPredictableSentences.map((item, i) => (
                            <li key={i} className="flex items-start justify-between gap-3 rounded-lg bg-muted/40 p-2.5 text-xs">
                              <span className="leading-relaxed">{item.text}</span>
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

                <div className="grid gap-4 md:grid-cols-2">
                  <Card className="space-y-3 p-5">
                    <h3 className="text-sm font-semibold">Readability &amp; Rhythm</h3>
                    <dl className="grid grid-cols-2 gap-3 text-xs">
                      {[
                        { k: 'Flesch Reading Ease', v: report.localAnalysis.readability.fleschReadingEase },
                        { k: 'Flesch-Kincaid Grade', v: report.localAnalysis.readability.fleschKincaidGrade },
                        { k: 'Avg Sentence Length', v: `${report.localAnalysis.readability.avgSentenceLength} words` },
                        { k: 'Length Std. Deviation', v: `${report.localAnalysis.readability.sentenceLengthStdDev}` },
                        { k: 'Burstiness Ratio', v: report.localAnalysis.readability.burstinessRatio },
                        { k: 'Passive Voice Est.', v: `${report.localAnalysis.readability.passiveVoicePercent}%` },
                        { k: 'Vocabulary Richness', v: report.localAnalysis.readability.typeTokenRatio },
                      ].map((row) => (
                        <div key={row.k} className="rounded-lg border bg-muted/30 p-3">
                          <dt className="text-muted-foreground">{row.k}</dt>
                          <dd className="mt-1 text-lg font-semibold tabular-nums">{row.v}</dd>
                        </div>
                      ))}
                    </dl>
                  </Card>

                  <Card className="space-y-4 p-5">
                    <div>
                      <h3 className="text-sm font-semibold">Formulaic / Transition Phrases</h3>
                      {report.localAnalysis.styleSignals.formulaicPhrases.length === 0 ? (
                        <p className="mt-2 text-xs text-muted-foreground">None of the tracked transitional clichés were found.</p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {report.localAnalysis.styleSignals.formulaicPhrases.map((h) => (
                            <Badge key={h.phrase} variant="soft">
                              {h.phrase} ×{h.count}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border-t pt-3">
                      <h3 className="text-sm font-semibold">Repeated Sentence Openers (3+)</h3>
                      {report.localAnalysis.styleSignals.repeatedStarters.length === 0 ? (
                        <p className="mt-2 text-xs text-muted-foreground">Good opener variety — no starter repeated 3+ times.</p>
                      ) : (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {report.localAnalysis.styleSignals.repeatedStarters.map((r) => (
                            <Badge key={r.word} variant="outline">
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
              <div className="grid gap-4 md:grid-cols-2">
                <Card className="space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                      <BookOpen className="h-4 w-4 text-primary" /> Citation Audit
                    </h3>
                    <Badge variant={report.localAnalysis.citations.commaConsistent ? 'success' : 'warning'}>
                      {report.localAnalysis.citations.commaConsistent ? 'Comma style consistent' : 'Mixed comma style'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Found {report.localAnalysis.citations.inTextCount} in-text citations ({report.localAnalysis.citations.uniqueInTextCount} unique) and{' '}
                    {report.localAnalysis.citations.referenceCount} reference entries.
                  </p>
                  {report.localAnalysis.citations.styleIssues.length > 0 && (
                    <div className="space-y-1.5 border-t pt-3">
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Style inconsistencies</p>
                      {report.localAnalysis.citations.styleIssues.map((iss, i) => (
                        <div key={i} className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs dark:border-amber-900 dark:bg-amber-950/40">
                          <code className="font-mono font-semibold">{iss.excerpt}</code> — {iss.message}
                        </div>
                      ))}
                    </div>
                  )}
                  {report.localAnalysis.citations.unmatchedCitations.length > 0 && (
                    <div className="space-y-1.5 border-t pt-3">
                      <p className="text-xs font-semibold text-destructive">Unmatched in-text citations</p>
                      {report.localAnalysis.citations.unmatchedCitations.map((c, i) => (
                        <p key={i} className="text-xs text-muted-foreground">• {c.message}</p>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="space-y-3 p-5">
                  <h3 className="text-sm font-semibold">Reference List Check</h3>
                  {report.localAnalysis.citations.referenceCount === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No separate &ldquo;References&rdquo; section detected in the submitted text.
                    </p>
                  ) : (
                    <>
                      <p className="text-xs text-muted-foreground">
                        References missing DOI/URL: <strong>{report.localAnalysis.citations.referencesWithoutLinkCount}</strong>
                      </p>
                      {report.localAnalysis.citations.uncitedReferences.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">Uncited references</p>
                          {report.localAnalysis.citations.uncitedReferences.map((r, i) => (
                            <p key={i} className="rounded-lg border p-2 text-xs text-muted-foreground">{r.text}</p>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" /> Every detected reference appears cited in prose.
                        </div>
                      )}
                    </>
                  )}
                </Card>
              </div>
            )}

            {/* TAB 4: Proofreading */}
            {activeTab === 'proofreading' && (
              <Card className="space-y-3 p-5">
                <h3 className="text-sm font-semibold">Proofreading &amp; Likely Typo Flags</h3>
                {report.localAnalysis.proofreading.length === 0 ? (
                  <p className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> No duplicate words or common typo patterns detected.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {report.localAnalysis.proofreading.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/30">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <div className="space-y-1">
                          <p>
                            Flagged <code className="rounded bg-amber-200/70 px-1 font-mono font-semibold dark:bg-amber-900/60">{item.match}</code> → suggestion:{' '}
                            <code className="rounded bg-emerald-100 px-1 font-mono font-semibold text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-200">{item.suggestion}</code>
                          </p>
                          <p className="text-muted-foreground">{item.message}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">…{item.excerpt}…</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}

            {/* TAB 5: Prose Map */}
            {activeTab === 'sections' && (
              <Card className="overflow-x-auto p-5">
                <h3 className="mb-3 text-sm font-semibold">Document Section Segmentation</h3>
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">#</th>
                      <th className="py-2 pr-3 font-medium">Section</th>
                      <th className="py-2 pr-3 font-medium">Type</th>
                      <th className="py-2 pr-3 font-medium">Words</th>
                      <th className="py-2 pr-3 font-medium">Burstiness CV</th>
                      <th className="py-2 pr-3 font-medium">Formulaic</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.localAnalysis.sections.map((s) => (
                      <tr key={s.index}>
                        <td className="py-2 pr-3 tabular-nums text-muted-foreground">{s.index + 1}</td>
                        <td className="max-w-[260px] truncate py-2 pr-3 font-medium">{s.heading}</td>
                        <td className="py-2 pr-3 capitalize text-muted-foreground">{s.type.replace(/_/g, ' ')}</td>
                        <td className="py-2 pr-3 tabular-nums">{s.wordCount}</td>
                        <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                          {s.qualifying ? (s.burstinessCV ?? '—') : '—'}
                        </td>
                        <td className="py-2 pr-3 tabular-nums text-muted-foreground">
                          {s.qualifying ? (s.formulaicCount ?? 0) : '—'}
                        </td>
                        <td className="py-2">
                          {!s.qualifying ? (
                            <Badge variant="outline">Excluded</Badge>
                          ) : s.riskLevel === 'elevated' ? (
                            <Badge variant="warning">Elevated</Badge>
                          ) : s.riskLevel === 'moderate' ? (
                            <Badge variant="soft">Moderate</Badge>
                          ) : (
                            <Badge variant="success">Low signal</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Info className="h-3.5 w-3.5" /> Cover metadata, figures/tables, and reference lists are excluded from prose scoring.
                </p>
              </Card>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
