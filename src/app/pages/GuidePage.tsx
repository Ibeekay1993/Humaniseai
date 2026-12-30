import { Link } from 'react-router-dom';
import {
  BookOpen,
  FileSearch,
  Repeat2,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/input';

export function GuidePage() {
  return (
    <section className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2.5 text-3xl font-semibold tracking-tight">
          <BookOpen className="h-7 w-7 text-primary" />
          How to use
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Everything you need to know about rewriting, checking AI likelihood, citations, and privacy.
        </p>
      </div>

      <Card className="space-y-3 p-6">
        <div className="flex items-center gap-2 font-bold">
          <SlidersHorizontal className="h-4 w-4 text-primary" />
          <h2>1. Humanize</h2>
        </div>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>Paste text or upload a <strong>.pdf, .docx, .txt, or .md</strong> file (up to <strong>3,000 words</strong> per run).</li>
          <li>Long documents are automatically split into balanced chunks, while headings, cover metadata, tables, and reference lists stay untouched verbatim.</li>
          <li>Choose <strong>Quality</strong> (light polish), <strong>Balanced</strong> (two-pass natural rewrite), or <strong>Max</strong> (deep restructuring).</li>
          <li>Toggle <strong>Custom style</strong> to paste a sample of your own writing so output mirrors your cadence.</li>
          <li>After processing, check the integrity banner to confirm every citation year and clinical/numeric value survived intact.</li>
          <li>Click <strong>Check for AI</strong> in the output bar to scan your rewritten result immediately.</li>
        </ul>
      </Card>

      <Card className="space-y-3 p-6">
        <div className="flex items-center gap-2 font-bold">
          <FileSearch className="h-4 w-4 text-primary" />
          <h2>2. Check AI &amp; Document Review</h2>
        </div>
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-muted-foreground">
          <li>Upload a document or paste text and click <strong>Run Document Review</strong>.</li>
          <li><strong>Academic Diagnostics</strong> appear instantly: qualifying prose vs excluded references/tables, readability, burstiness, formulaic phrases, citation-to-reference matching, and typo flags.</li>
          <li>Two independent AI classifiers scan qualifying prose using overlapping sliding windows (~200 words per window, stride 2 sentences). The first run after idle wakes the GPU in ~20–30 seconds.</li>
          <li>Click any highlighted sentence in <strong>Document &amp; Highlights</strong> to inspect it or send it straight to Humanize or Paraphraser.</li>
          <li>Click <strong>Export PDF Report</strong> to print or save a clean report.</li>
        </ul>
      </Card>

      <Card className="space-y-3 p-6">
        <div className="flex items-center gap-2 font-bold">
          <Repeat2 className="h-4 w-4 text-primary" />
          <h2>3. Paraphraser (7 modes)</h2>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Use <strong>Standard</strong> for balanced rewording, <strong>Academic</strong> for scholarly register,{' '}
          <strong>Formal</strong> for professional documents, <strong>Simple</strong> for clarity,{' '}
          <strong>Flowing</strong> for smoother transitions, <strong>Expand</strong> to elaborate without inventing facts,
          and <strong>Shorten</strong> to trim redundancy.
        </p>
      </Card>

      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-5 text-xs leading-relaxed text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <p className="font-semibold">Important academic integrity &amp; limitations notice</p>
          <p>
            AI detectors estimate statistical patterns and can produce false positives — especially on formal academic
            writing and non-native English. Treat every score as an indicator for human review, never proof of
            authorship or misconduct. We do not use Turnitin&apos;s proprietary model or claim guaranteed detector evasion.
            Always review rewritten text for factual accuracy, citations, and attribution.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <Link to="/humanizer"><Button variant="brand">Open Humanize</Button></Link>
        <Link to="/detector"><Button variant="outline">Open Check AI</Button></Link>
      </div>
    </section>
  );
}
