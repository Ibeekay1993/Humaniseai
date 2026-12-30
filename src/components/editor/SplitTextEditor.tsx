import React, { useMemo, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  FileSearch,
  FileUp,
  GitCompare,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { computeChangeStats, computeWordDiff } from '@/lib/diff';
import { extractDocumentFile } from '@/lib/api/client';
import { countChars, countWords, MAX_WORDS_PER_REQUEST } from '@/lib/validation/schemas';
import { downloadTextAsDocx } from '@/lib/report-export';
import { cn, downloadTextFile, formatNumber } from '@/lib/utils';
import type { IntegrityCheckResult } from '@/types';

export interface SplitTextEditorProps {
  toolLabel: string;
  submitLabel: string;
  submittingLabel: string;
  inputPlaceholder?: string;
  outputPlaceholder?: string;
  inputText: string;
  outputText: string;
  onInputChange: (val: string) => void;
  onOutputChange: (val: string) => void;
  onSubmit: () => void;
  onRegenerate?: () => void;
  onSave?: () => void;
  onLoadSample?: () => void;
  sampleLabel?: string;
  showUpload?: boolean;
  isProcessing: boolean;
  isSaving?: boolean;
  savedProjectId?: string | null;
  errorMessage?: string | null;
  lastLatencyMs?: number | null;
  lastModel?: string | null;
  lastProvider?: string | null;
  integrityCheck?: IntegrityCheckResult | null;
  protectedSectionsSkipped?: number | null;
  toolbar?: React.ReactNode;
}

export function SplitTextEditor({
  toolLabel,
  submitLabel,
  submittingLabel,
  inputPlaceholder = 'Paste your text here',
  outputPlaceholder = 'Rewritten text will appear here',
  inputText,
  outputText,
  onInputChange,
  onOutputChange,
  onSubmit,
  onRegenerate,
  onSave,
  onLoadSample,
  sampleLabel = 'Try a sample',
  showUpload = true,
  isProcessing,
  isSaving = false,
  savedProjectId,
  errorMessage,
  lastLatencyMs,
  integrityCheck,
  protectedSectionsSkipped,
  toolbar,
}: SplitTextEditorProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);

  const inputWords = useMemo(() => countWords(inputText), [inputText]);
  const inputChars = useMemo(() => countChars(inputText), [inputText]);
  const outputWords = useMemo(() => countWords(outputText), [outputText]);
  const overWordLimit = inputWords > MAX_WORDS_PER_REQUEST;

  const diffSegments = useMemo(() => {
    if (!showDiff || !outputText) return [];
    return computeWordDiff(inputText, outputText);
  }, [showDiff, inputText, outputText]);

  const stats = useMemo(() => {
    if (!outputText || !inputText) return null;
    return computeChangeStats(inputText, outputText);
  }, [inputText, outputText]);

  const handlePaste = async () => {
    setUploadNotice(null);
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) onInputChange(clip);
    } catch {
      setUploadNotice('Clipboard access was blocked by the browser. Use Ctrl+V / Cmd+V inside the editor.');
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadNotice(null);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['txt', 'md', 'docx', 'pdf'].includes(ext)) {
      setUploadNotice('Unsupported file type. Upload a .pdf, .docx, .txt, or .md file.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setUploadNotice('Files must be 15 MB or smaller.');
      return;
    }

    try {
      setUploadNotice(`Extracting text from ${file.name}…`);
      const extracted = await extractDocumentFile(file);
      if (!extracted.text.trim()) {
        setUploadNotice(`No selectable text was found in ${file.name}.`);
        return;
      }
      onInputChange(extracted.text);
      setUploadNotice(`Loaded ${formatNumber(extracted.wordCount)} words from ${file.name}.`);
    } catch (err) {
      setUploadNotice(err instanceof Error ? err.message : `Could not extract text from ${file.name}.`);
    }
  };

  const handleCopy = async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setUploadNotice('Could not copy automatically. Select the output text and press Ctrl+C / Cmd+C.');
    }
  };

  const handleDownload = async (ext: 'docx' | 'txt' | 'md') => {
    setDownloadMenuOpen(false);
    const slug = toolLabel.toLowerCase().replace(/\s+/g, '-');
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (ext === 'docx') {
      await downloadTextAsDocx(`${slug}-${dateStamp}.docx`, outputText, toolLabel);
      return;
    }
    downloadTextFile(`${slug}-${dateStamp}.${ext}`, outputText);
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-editor">
        {toolbar && (
          <div className="border-b border-border bg-card px-4 py-3.5 sm:px-5">
            {toolbar}
          </div>
        )}

        <div className="grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* LEFT: Input pane */}
          <div className="relative flex min-h-[340px] flex-col lg:min-h-[410px]">
            {inputText && !isProcessing && (
              <button
                type="button"
                aria-label="Clear input"
                onClick={() => {
                  onInputChange('');
                  setUploadNotice(null);
                }}
                className="absolute right-3 top-3 z-10 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            <textarea
              aria-label={`${toolLabel} input`}
              value={inputText}
              onChange={(e) => {
                onInputChange(e.target.value);
                if (uploadNotice) setUploadNotice(null);
              }}
              placeholder={inputPlaceholder}
              disabled={isProcessing}
              spellCheck
              className="w-full flex-1 resize-none bg-transparent p-5 pr-11 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 focus:outline-none disabled:opacity-70"
            />

            {!inputText && !isProcessing && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-wrap items-center justify-center gap-2 px-4">
                {onLoadSample && (
                  <button
                    type="button"
                    onClick={onLoadSample}
                    className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground shadow-sm transition-colors hover:border-brand-400 hover:text-primary"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
                    {sampleLabel}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePaste}
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground shadow-sm transition-colors hover:border-brand-400 hover:text-primary"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste here
                </button>
                {showUpload && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.md,.docx,.pdf"
                      className="hidden"
                      onChange={handleFileUpload}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground shadow-sm transition-colors hover:border-brand-400 hover:text-primary"
                    >
                      <FileUp className="h-3.5 w-3.5" />
                      Upload file
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span
                  className={cn(
                    'font-medium tabular-nums',
                    overWordLimit ? 'text-destructive' : 'text-foreground',
                  )}
                >
                  {formatNumber(inputWords)} words
                </span>
                {inputWords > 950 && (
                  <Badge variant="soft" className="text-[10px]">
                    Auto-chunked
                  </Badge>
                )}
                <span className="hidden text-muted-foreground tabular-nums sm:inline">
                  {formatNumber(inputChars)} chars
                </span>
              </div>

              <Button
                variant="brand"
                onClick={onSubmit}
                disabled={isProcessing || !inputText.trim() || overWordLimit}
                className="min-w-[132px]"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {submittingLabel}
                  </>
                ) : (
                  submitLabel
                )}
              </Button>
            </div>
          </div>

          {/* RIGHT: Output pane */}
          <div className="flex min-h-[340px] flex-col bg-slate-50/40 dark:bg-slate-900/20 lg:min-h-[410px]">
            {isProcessing ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-brand-500" />
                <div>
                  <p className="text-sm font-medium text-foreground">{submittingLabel}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Refining phrasing while keeping claims and citations intact.
                  </p>
                </div>
              </div>
            ) : showDiff && outputText ? (
              <div
                aria-label={`${toolLabel} diff view`}
                className="custom-scroll flex-1 overflow-y-auto whitespace-pre-wrap p-5 text-[15px] leading-relaxed"
              >
                {diffSegments.map((seg, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      seg.type === 'added' && 'diff-added',
                      seg.type === 'removed' && 'diff-removed',
                    )}
                  >
                    {seg.value}
                  </span>
                ))}
              </div>
            ) : (
              <textarea
                aria-label={`${toolLabel} output`}
                value={outputText}
                onChange={(e) => onOutputChange(e.target.value)}
                placeholder={outputPlaceholder}
                readOnly={!outputText}
                className="w-full flex-1 resize-none bg-transparent p-5 text-[15px] leading-relaxed text-foreground placeholder:text-muted-foreground/75 focus:outline-none"
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground tabular-nums">
                  {formatNumber(outputWords)} words
                </span>
                {stats && (
                  <Badge variant="soft" className="font-mono text-[10px] font-medium">
                    {stats.wordDelta > 0 ? `+${stats.wordDelta}` : stats.wordDelta} words · {stats.wordsChanged} changed
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {outputText && (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate('/detector', { state: { text: outputText, fromTool: toolLabel } })}
                      title="Scan this output with our free AI Detector & Document Review"
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
                    >
                      <FileSearch className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Check for AI</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowDiff((d) => !d)}
                      aria-pressed={showDiff}
                      title="Compare original and rewritten text"
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
                        showDiff
                          ? 'border-brand-400 bg-brand-50 text-brand-800 dark:border-brand-700 dark:bg-brand-950/60 dark:text-brand-200'
                          : 'border-border bg-background text-foreground hover:bg-muted',
                      )}
                    >
                      <GitCompare className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Compare</span>
                    </button>

                    {onRegenerate && (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={onRegenerate}
                        title="Regenerate output"
                        aria-label="Regenerate output"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleCopy}
                      title="Copy output"
                      aria-label="Copy output"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted"
                    >
                      {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setDownloadMenuOpen((o) => !o)}
                        title="Download output"
                        aria-label="Download output"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background text-foreground transition-colors hover:bg-muted"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      {downloadMenuOpen && (
                        <div
                          onMouseLeave={() => setDownloadMenuOpen(false)}
                          className="absolute bottom-full right-0 z-20 mb-1.5 w-36 rounded-lg border bg-card p-1 shadow-lg"
                        >
                          <button
                            type="button"
                            onClick={() => handleDownload('docx')}
                            className="w-full rounded-md px-2.5 py-1.5 text-left text-xs font-medium hover:bg-muted"
                          >
                            Download .docx
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload('txt')}
                            className="w-full rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-muted"
                          >
                            Download .txt
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownload('md')}
                            className="w-full rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-muted"
                          >
                            Download .md
                          </button>
                        </div>
                      )}
                    </div>

                    {onSave && (
                      <button
                        type="button"
                        disabled={isSaving || Boolean(savedProjectId)}
                        onClick={onSave}
                        title={savedProjectId ? 'Saved to history' : 'Save to history'}
                        aria-label={savedProjectId ? 'Saved to history' : 'Save to history'}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
                      >
                        {savedProjectId ? (
                          <BookmarkCheck className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <BookmarkPlus className="h-3.5 w-3.5" />
                        )}
                        <span className="hidden sm:inline">{savedProjectId ? 'Saved' : 'Save'}</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {(errorMessage || uploadNotice || integrityCheck || lastLatencyMs) && (
        <div className="mt-3 space-y-2">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            >
              {errorMessage}
            </div>
          )}
          {integrityCheck && (() => {
            const quotesOk = integrityCheck.quotesPreserved !== false;
            const urlsOk = integrityCheck.urlsPreserved !== false;
            const addedNums = integrityCheck.addedNumbers ?? [];
            const emDashes = integrityCheck.emDashCount ?? 0;
            const allOk =
              integrityCheck.citationsPreserved &&
              integrityCheck.numbersPreserved &&
              quotesOk &&
              urlsOk &&
              addedNums.length === 0 &&
              !integrityCheck.certaintyDrift &&
              emDashes === 0;
            return (
              <div
                role="status"
                className={cn(
                  'rounded-xl border px-4 py-2.5 text-xs',
                  allOk
                    ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
                )}
              >
                {allOk ? (
                  <p>
                    <strong>Integrity verified:</strong>{' '}
                    {integrityCheck.citationsChecked} citation year(s) and {integrityCheck.numbersChecked} clinical/numeric value(s)
                    {integrityCheck.quotesChecked ? `, ${integrityCheck.quotesChecked} quote(s)` : ''}
                    {integrityCheck.urlsChecked ? `, ${integrityCheck.urlsChecked} link(s)` : ''} preserved
                    {protectedSectionsSkipped ? ` · ${protectedSectionsSkipped} heading/reference/caption block(s) kept verbatim.` : '.'}
                  </p>
                ) : (
                  <p>
                    <strong>Review recommended:</strong>{' '}
                    {!integrityCheck.citationsPreserved && (
                      <>Missing citation year(s): <code className="font-mono">{integrityCheck.missingCitations.join(', ')}</code>. </>
                    )}
                    {!integrityCheck.numbersPreserved && (
                      <>Changed/missing value(s): <code className="font-mono">{integrityCheck.missingNumbers.join(', ')}</code>. </>
                    )}
                    {!quotesOk && (
                      <>Changed/missing direct quote(s): <code className="font-mono">{integrityCheck.missingQuotes?.length ?? 1}</code>. </>
                    )}
                    {!urlsOk && (
                      <>Missing link(s): <code className="font-mono">{integrityCheck.missingUrls?.join(', ')}</code>. </>
                    )}
                    {addedNums.length > 0 && (
                      <>New number(s) not in source: <code className="font-mono">{addedNums.join(', ')}</code>. </>
                    )}
                    {integrityCheck.certaintyDrift && (
                      <>Hedging/uncertainty wording dropped — verify claim strength. </>
                    )}
                    {emDashes > 0 && (
                      <>{emDashes} prose em-dash(es) found.</>
                    )}
                  </p>
                )}
              </div>
            );
          })()}
          {uploadNotice && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            >
              {uploadNotice}
            </div>
          )}
          {lastLatencyMs && !errorMessage && (
            <p className="text-right text-[11px] text-muted-foreground">
              Completed in {(lastLatencyMs / 1000).toFixed(2)}s
            </p>
          )}
        </div>
      )}

      <p className="mt-3 text-center text-[11px] text-muted-foreground">
        Verify facts &amp; citations.{' '}
        <Link to="/guide" className="font-medium text-primary hover:underline">How to use</Link>
      </p>
    </div>
  );
}
