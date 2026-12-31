import type { DetectionReportResponse, DetectorProviderResult, TokenHighlight } from '@/lib/api/client';

export interface MergedGltrWord {
  text: string;
  leadingSpace: string;
  /** Most predictable (lowest) rank bucket among merged subwords */
  b: -1 | 0 | 1 | 2 | 3;
  r?: number;
  lp?: number;
}

/**
 * Merges GPT-2 subword tokens (e.g. "Home" + "ost" + "asis") into natural
 * whole words so the GLTR heatmap reads cleanly without broken word gaps.
 */
export function mergeGltrWords(tokens: TokenHighlight[]): MergedGltrWord[] {
  const out: MergedGltrWord[] = [];
  for (const tok of tokens) {
    const raw = tok.t ?? '';
    if (!raw) continue;
    if (/^\s+$/.test(raw)) {
      out.push({ text: raw, leadingSpace: '', b: -1 });
      continue;
    }
    const match = raw.match(/^(\s*)(.*)$/s);
    const leadingSpace = match?.[1] ?? '';
    const piece = match?.[2] ?? raw;
    const isPunctOnly = /^[,.;:!?)\]}"'—–-]+$/.test(piece);
    const prev = out[out.length - 1];
    const shouldMerge =
      prev &&
      !/^\s+$/.test(prev.text) &&
      leadingSpace === '' &&
      !isPunctOnly &&
      !/^[([{"'—–-]+$/.test(prev.text);

    if (shouldMerge && prev) {
      prev.text += piece;
      if (tok.b >= 0 && (prev.b < 0 || (tok.r ?? 999999) < (prev.r ?? 999999))) {
        prev.b = tok.b;
        prev.r = tok.r;
        prev.lp = tok.lp;
      }
    } else {
      out.push({ text: piece, leadingSpace, b: tok.b, r: tok.r, lp: tok.lp });
    }
  }
  return out;
}

export async function downloadTextAsDocx(
  filename: string,
  text: string,
  title?: string,
): Promise<void> {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const paragraphs = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const children: Array<InstanceType<typeof Paragraph>> = [];
  if (title) {
    children.push(
      new Paragraph({
        text: title,
        heading: HeadingLevel.HEADING_2,
        spacing: { after: 160 },
      }),
    );
  }
  for (const para of paragraphs) {
    const lines = para.split('\n');
    const runs: Array<InstanceType<typeof TextRun>> = [];
    lines.forEach((line, idx) => {
      if (idx > 0) runs.push(new TextRun({ break: 1 }));
      runs.push(new TextRun({ text: line, size: 22 }));
    });
    children.push(
      new Paragraph({
        spacing: { after: 160, line: 320 },
        children: runs,
      }),
    );
  }
  const doc = new Document({ sections: [{ properties: {}, children }] });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, filename);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normSentence(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

export type SentenceCategory = 'low' | 'paraphrased' | 'ai';

export interface AlignedSentence {
  text: string;
  primaryProb: number | null;
  primaryFlagged: boolean;
  paraphraseProb: number | null;
  paraphraseFlagged: boolean;
  flagCount: number;
  category: SentenceCategory;
  perplexity: number | null;
  localLevel: 'low' | 'moderate' | 'elevated';
  patternReasons: string[];
}

export function classifySentence3Way(input: {
  primaryProb: number | null;
  primaryFlagged: boolean;
  paraphraseProb: number | null;
  paraphraseFlagged: boolean;
  localLevel: 'low' | 'moderate' | 'elevated';
}): SentenceCategory {
  const { primaryProb, primaryFlagged, paraphraseProb, paraphraseFlagged, localLevel } = input;
  const hasDetector = primaryProb !== null || paraphraseProb !== null;
  if (!hasDetector) {
    if (localLevel === 'elevated') return 'paraphrased';
    return 'low';
  }
  if ((primaryFlagged && paraphraseFlagged) || (primaryProb !== null && primaryProb >= 0.85)) {
    return 'ai';
  }
  if (
    paraphraseFlagged ||
    primaryFlagged ||
    (primaryProb !== null && primaryProb >= 0.35) ||
    (paraphraseProb !== null && paraphraseProb >= 0.35)
  ) {
    return 'paraphrased';
  }
  return 'low';
}

export function alignSentenceSignals(report: DetectionReportResponse): AlignedSentence[] {
  const primary = report.providers.find((p) => p.provider === 'primary' && p.status === 'ok');
  const paraphrase = report.providers.find((p) => p.provider === 'paraphrase' && p.status === 'ok');
  const pplMap = new Map<string, number>();
  for (const sc of report.forensics?.sentenceScores ?? []) {
    pplMap.set(normSentence(sc.text), sc.perplexity);
  }
  const paraMap = new Map<string, { prob: number | null; flagged: boolean }>();
  for (const s of paraphrase?.sentences ?? []) {
    paraMap.set(normSentence(s.text), { prob: s.aiProbability, flagged: s.flagged });
  }
  const localMap = new Map<string, { level: 'low' | 'moderate' | 'elevated'; reasons: string[] }>();
  for (const s of report.localAnalysis.styleSignals.sentences) {
    localMap.set(normSentence(s.text), { level: s.signalLevel, reasons: s.reasons ?? [] });
  }

  const buildReasons = (
    pProb: number | null,
    pFlag: boolean,
    rProb: number | null,
    rFlag: boolean,
    ppl: number | null,
    localReasons: string[],
  ): string[] => {
    const reasons: string[] = [];
    if (pFlag && rFlag) {
      reasons.push('Both independent detectors flagged this sentence (>= 65%).');
    } else if (rFlag && !pFlag) {
      reasons.push('Paraphrase-Resilience flagged while Primary did not — common in AI-polished or paraphrased prose.');
    } else if (pFlag && !rFlag) {
      reasons.push('Primary detector flagged while Paraphrase-Resilience stayed lower.');
    } else if ((pProb !== null && pProb >= 0.35) || (rProb !== null && rProb >= 0.35)) {
      reasons.push('Borderline score (35–64%) — lightly edited human prose can trigger false positives.');
    }
    if (ppl !== null) {
      if (ppl < 30) reasons.push(`Very low perplexity (PPL ${ppl}) — phrasing closely follows predictable patterns.`);
      else if (ppl < 60) reasons.push(`Moderate perplexity (PPL ${ppl}) — smoother than typical unedited drafts.`);
      else if (ppl >= 100) reasons.push(`High perplexity (PPL ${ppl}) — unusual or natural human word choices.`);
    }
    for (const lr of localReasons) {
      if (!reasons.includes(lr)) reasons.push(lr);
    }
    return reasons;
  };

  const baseSentences =
    (primary?.sentences?.length ? primary.sentences : paraphrase?.sentences) ?? null;

  if (baseSentences && baseSentences.length > 0) {
    return baseSentences.map((s) => {
      const key = normSentence(s.text);
      const isPrimary = Boolean(primary?.sentences?.length);
      const pProb = isPrimary ? s.aiProbability : null;
      const pFlag = isPrimary ? s.flagged : false;
      const rInfo = isPrimary
        ? paraMap.get(key)
        : { prob: s.aiProbability, flagged: s.flagged };
      const rProb = rInfo?.prob ?? null;
      const rFlag = rInfo?.flagged ?? false;
      const flagCount = (pFlag ? 1 : 0) + (rFlag ? 1 : 0);
      const ppl = pplMap.get(key) ?? null;
      const local = localMap.get(key) ?? { level: 'low' as const, reasons: [] };
      const category = classifySentence3Way({
        primaryProb: pProb,
        primaryFlagged: pFlag,
        paraphraseProb: rProb,
        paraphraseFlagged: rFlag,
        localLevel: local.level,
      });
      return {
        text: s.text,
        primaryProb: pProb,
        primaryFlagged: pFlag,
        paraphraseProb: rProb,
        paraphraseFlagged: rFlag,
        flagCount,
        category,
        perplexity: ppl,
        localLevel: local.level,
        patternReasons: buildReasons(pProb, pFlag, rProb, rFlag, ppl, local.reasons),
      };
    });
  }

  return report.localAnalysis.styleSignals.sentences.map((s) => {
    const ppl = pplMap.get(normSentence(s.text)) ?? null;
    const category = classifySentence3Way({
      primaryProb: null,
      primaryFlagged: false,
      paraphraseProb: null,
      paraphraseFlagged: false,
      localLevel: s.signalLevel,
    });
    return {
      text: s.text,
      primaryProb: null,
      primaryFlagged: false,
      paraphraseProb: null,
      paraphraseFlagged: false,
      flagCount: 0,
      category,
      perplexity: ppl,
      localLevel: s.signalLevel,
      patternReasons: buildReasons(null, false, null, false, ppl, s.reasons ?? []),
    };
  });
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeBaseName(name: string | null): string {
  const cleaned = (name ?? 'document')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'document';
}

function svgRing(pct: number, color: string): string {
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
  return `<svg width="88" height="88" viewBox="0 0 88 88" xmlns="http://www.w3.org/2000/svg">
    <circle cx="44" cy="44" r="${r}" fill="none" stroke="#e5e7eb" stroke-width="8"/>
    <circle cx="44" cy="44" r="${r}" fill="none" stroke="${color}" stroke-width="8"
      stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
      stroke-linecap="round" transform="rotate(-90 44 44)"/>
    <text x="44" y="49" text-anchor="middle" font-family="system-ui,sans-serif" font-size="18" font-weight="600" fill="#111827">${pct}%</text>
  </svg>`;
}

function providerCardHtml(p: DetectorProviderResult): string {
  if (p.status !== 'ok' || typeof p.aiProbability !== 'number') {
    return `<div class="card"><h3>${escapeHtml(p.name)}</h3><p class="muted">${escapeHtml(p.message ?? 'Unavailable')}</p></div>`;
  }
  const pct = Math.round(p.aiProbability * 100);
  const color = pct >= 60 ? '#d97706' : pct >= 20 ? '#059669' : '#10b981';
  return `<div class="card ring-card">
    ${svgRing(pct, color)}
    <div>
      <h3>${escapeHtml(p.name)}</h3>
      <p class="class-line">Classification: <strong>${escapeHtml((p.classification ?? 'n/a').toUpperCase())}</strong></p>
      <p class="muted">${escapeHtml(p.summary ?? '')}</p>
    </div>
  </div>`;
}

export function downloadHighlightedHtmlReport(
  report: DetectionReportResponse,
  sourceName: string | null,
): void {
  const aligned = alignSentenceSignals(report);
  const liveDetectors = report.providers.filter(
    (p) => p.status === 'ok' && (p.provider === 'primary' || p.provider === 'paraphrase'),
  );

  const sentenceHtml = aligned
    .map((s) => {
      const cls =
        s.category === 'ai'
          ? 'sent-both'
          : s.category === 'paraphrased'
            ? 'sent-one'
            : 'sent-low';
      const catLabel =
        s.category === 'ai'
          ? 'Strong AI signal'
          : s.category === 'paraphrased'
            ? 'Paraphrased / AI-polished'
            : 'Low signal';
      const metaParts: string[] = [catLabel];
      if (s.primaryProb !== null) metaParts.push(`Primary ${Math.round(s.primaryProb * 100)}%`);
      if (s.paraphraseProb !== null) metaParts.push(`Resilience ${Math.round(s.paraphraseProb * 100)}%`);
      if (s.perplexity !== null) metaParts.push(`PPL ${s.perplexity}`);
      const tip = ` title="${escapeHtml(metaParts.join(' · '))}"`;
      return `<span class="sent ${cls}"${tip}>${escapeHtml(s.text)}</span> `;
    })
    .join('\n');

  const gltrHtml =
    report.forensics?.tokenHighlights && report.forensics.tokenHighlights.length > 0
      ? `<section class="box">
          <h2>Word-Level Predictability Heatmap (GLTR)</h2>
          <p class="muted">Colors show how predictable each next word is to a reference language model:
            <span class="gltr g0">Top-10</span>
            <span class="gltr g1">Top-100</span>
            <span class="gltr g2">Top-1000</span>
            <span class="gltr g3">Surprising (&gt;1000)</span>
          </p>
          <div class="gltr-body">${mergeGltrWords(report.forensics.tokenHighlights)
            .map((w) => {
              const cls = w.b >= 0 ? `gltr g${w.b}` : '';
              return `${escapeHtml(w.leadingSpace)}<span class="${cls}">${escapeHtml(w.text)}</span>`;
            })
            .join('')}</div>
        </section>`
      : '';

  const f = report.forensics;
  const forensicsHtml = f
    ? `<section class="box">
        <h2>Statistical Forensics</h2>
        <div class="grid-4">
          <div class="stat"><span>Perplexity</span><strong>${f.documentPerplexity}</strong></div>
          <div class="stat"><span>Curvature (d)</span><strong>${f.curvatureScore ?? 'n/a'}</strong></div>
          <div class="stat"><span>Burstiness CV</span><strong>${f.perplexityBurstinessCV}</strong></div>
          <div class="stat"><span>Word Entropy</span><strong>${f.wordLengthEntropy} bits</strong></div>
        </div>
        <p class="muted" style="margin-top:10px">
          Token predictability: Top-10 <strong>${f.tokenRankBuckets.top10}%</strong> ·
          Top-100 <strong>${f.tokenRankBuckets.top100}%</strong> ·
          Top-1000 <strong>${f.tokenRankBuckets.top1000}%</strong> ·
          Surprising (&gt;1000) <strong>${f.tokenRankBuckets.surprisingGt1000}%</strong>
          (${f.tokenRankBuckets.tokensAnalyzed} tokens analyzed)
        </p>
      </section>`
    : '';

  const proofHtml = report.localAnalysis.proofreading.length
    ? `<section class="box">
        <h2>Proofreading Flags (${report.localAnalysis.proofreading.length})</h2>
        <ul>${report.localAnalysis.proofreading
          .map(
            (i) =>
              `<li><strong>${escapeHtml(i.match)}</strong> → <code>${escapeHtml(i.suggestion)}</code> — ${escapeHtml(i.message)}</li>`,
          )
          .join('')}</ul>
      </section>`
    : '';

  const dateStr = new Date(report.scannedAt).toLocaleString();
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Humanize Workspace — AI Review Report</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #faf9f6; color: #18181b; line-height: 1.65; }
  .wrap { max-width: 960px; margin: 0 auto; padding: 36px 24px 64px; }
  header { border-bottom: 2px solid #059669; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 24px; font-weight: 600; }
  h2 { margin: 0 0 12px; font-size: 16px; font-weight: 600; }
  h3 { margin: 0 0 4px; font-size: 14px; font-weight: 600; }
  .meta { font-size: 12px; color: #52525b; }
  .caution { background: #fffbeb; border: 1px solid #fcd34d; color: #78350f; border-radius: 10px; padding: 12px 14px; font-size: 12px; margin-bottom: 20px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 14px; margin-bottom: 20px; }
  .card { background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; padding: 16px; }
  .ring-card { display: flex; gap: 16px; align-items: center; }
  .class-line { margin: 2px 0 4px; font-size: 12px; }
  .muted { font-size: 12px; color: #52525b; margin: 0; }
  .box { background: #fff; border: 1px solid #e4e4e7; border-radius: 12px; padding: 20px; margin-bottom: 20px; }
  .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
  .stat { background: #f4f4f5; border-radius: 8px; padding: 10px 12px; }
  .stat span { display: block; font-size: 11px; color: #52525b; }
  .stat strong { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; margin-bottom: 14px; }
  .swatch { padding: 2px 8px; border-radius: 5px; }
  .prose { font-size: 14px; line-height: 1.9; }
  .sent { padding: 1px 3px; border-radius: 4px; }
  .sent-both { background: #fecdd3; }
  .sent-one { background: #fde68a; }
  .sent-mod { background: #d1fae5; }
  .gltr-body { font-size: 14px; line-height: 2; white-space: pre-wrap; margin-top: 12px; }
  .gltr { padding: 1px 2px; border-radius: 3px; }
  .g0 { background: #fed7aa; }
  .g1 { background: #fef08a; }
  .g2 { background: #d1fae5; }
  .g3 { background: #a7f3d0; border-bottom: 2px solid #059669; }
  @media print {
    body { background: #fff; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .sent, .gltr, .swatch, .caution, .stat { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>Humanize Workspace — AI &amp; Writing Review Report</h1>
      <div class="meta">Document: ${escapeHtml(sourceName ?? 'Pasted text')} · Generated: ${escapeHtml(dateStr)}</div>
    </div>
    <div class="meta">${report.wordsAnalyzed} qualifying / ${report.totalWords} total words</div>
  </header>

  <div class="caution">
    <strong>Important notice:</strong> ${escapeHtml(report.caution)} Scores from independent detectors are shown separately and are never averaged into a single authoritative number.
  </div>

  <div class="cards">
    ${liveDetectors.map(providerCardHtml).join('\n')}
  </div>

  ${forensicsHtml}

  <section class="box">
    <h2>Highlighted Qualifying Prose</h2>
    <div class="legend">
      <span class="swatch sent-both">Strong AI signal</span>
      <span class="swatch sent-one">Paraphrased / AI-polished</span>
      <span class="swatch" style="border:1px solid #e4e4e7">Low signal</span>
    </div>
    <div class="prose">${sentenceHtml}</div>
  </section>

  ${gltrHtml}
  ${proofHtml}
</div>
</body>
</html>`;

  triggerDownload(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    `${safeBaseName(sourceName)}-ai-review.html`,
  );
}

export async function downloadHighlightedDocxReport(
  report: DetectionReportResponse,
  sourceName: string | null,
): Promise<void> {
  const {
    AlignmentType,
    Document,
    HeadingLevel,
    Packer,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = await import('docx');
  const aligned = alignSentenceSignals(report);
  const liveDetectors = report.providers.filter(
    (p) => p.status === 'ok' && (p.provider === 'primary' || p.provider === 'paraphrase'),
  );

  const summaryRows = [
    new TableRow({
      children: ['Detector / Metric', 'Estimate', 'Classification / Details'].map(
        (h) =>
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'ECFDF5' },
            children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, size: 20 })] })],
          }),
      ),
    }),
    ...liveDetectors.map(
      (p) =>
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: p.name, bold: true, size: 20 })] })] }),
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: typeof p.aiProbability === 'number' ? `${Math.round(p.aiProbability * 100)}%` : 'n/a',
                      bold: true,
                      size: 20,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${(p.classification ?? 'n/a').toUpperCase()} — ${p.summary ?? ''}`,
                      size: 18,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
    ),
  ];

  if (report.forensics) {
    summaryRows.push(
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: 'Statistical Forensics', bold: true, size: 20 })] })] }),
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: `PPL ${report.forensics.documentPerplexity}`, size: 20 })] })],
          }),
          new TableCell({
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `Curvature d=${report.forensics.curvatureScore ?? 'n/a'} · Burstiness CV=${report.forensics.perplexityBurstinessCV} · Top-10 tokens ${report.forensics.tokenRankBuckets.top10}%`,
                    size: 18,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
  }

  const proseRuns: Array<InstanceType<typeof TextRun>> = [];
  aligned.forEach((s) => {
    const highlight: 'red' | 'yellow' | undefined =
      s.category === 'ai' ? 'red' : s.category === 'paraphrased' ? 'yellow' : undefined;
    const suffix =
      s.category === 'ai' ? ' [AI]' : s.category === 'paraphrased' ? ' [Paraphrased]' : '';
    proseRuns.push(
      new TextRun({
        text: `${s.text}${suffix} `,
        size: 22,
        shading:
          highlight === 'red'
            ? { type: ShadingType.CLEAR, color: 'auto', fill: 'FECDD3' }
            : highlight === 'yellow'
              ? { type: ShadingType.CLEAR, color: 'auto', fill: 'FDE68A' }
              : undefined,
      }),
    );
  });

  const children: Array<InstanceType<typeof Paragraph> | InstanceType<typeof Table>> = [
    new Paragraph({
      text: 'Humanize Workspace — AI & Writing Review Report',
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 120 },
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `Document: ${sourceName ?? 'Pasted text'}   |   Date: ${new Date(report.scannedAt).toLocaleString()}   |   Qualifying prose: ${report.wordsAnalyzed} / ${report.totalWords} words`,
          color: '52525B',
          size: 18,
        }),
      ],
      spacing: { after: 200 },
    }),
    new Paragraph({
      shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FFFBEB' },
      children: [
        new TextRun({ text: 'Notice: ', bold: true, color: '78350F', size: 18 }),
        new TextRun({
          text: `${report.caution} Independent detector scores are reported separately and never averaged.`,
          color: '78350F',
          size: 18,
        }),
      ],
      spacing: { after: 240 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: summaryRows,
    }),
    new Paragraph({
      text: 'Highlighted Qualifying Prose',
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 300, after: 100 },
    }),
    new Paragraph({
      children: [
        new TextRun({ text: 'Pink = Strong AI signal   ', size: 18, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FECDD3' } }),
        new TextRun({ text: '  Amber = Paraphrased / AI-polished   ', size: 18, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FDE68A' } }),
        new TextRun({ text: '  Plain = Low signal', size: 18 }),
      ],
      spacing: { after: 180 },
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { line: 340, after: 240 },
      children: proseRuns.length
        ? proseRuns
        : [new TextRun({ text: 'No qualifying prose sentences found.', size: 22 })],
    }),
  ];

  if (report.forensics?.tokenHighlights && report.forensics.tokenHighlights.length > 0) {
    children.push(
      new Paragraph({
        text: 'Word-Level Predictability Heatmap (GLTR)',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 100 },
      }),
      new Paragraph({
        children: [
          new TextRun({ text: 'Orange = Top-10 predictable  ', size: 18, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FED7AA' } }),
          new TextRun({ text: ' Yellow = Top-100  ', size: 18, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FEF08A' } }),
          new TextRun({ text: ' Mint = Top-1000  ', size: 18, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'D1FAE5' } }),
          new TextRun({ text: ' Emerald = Surprising (>1000)', size: 18, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'A7F3D0' } }),
        ],
        spacing: { after: 140 },
      }),
      new Paragraph({
        spacing: { line: 340, after: 220 },
        children: mergeGltrWords(report.forensics.tokenHighlights).map(
          (w) =>
            new TextRun({
              text: `${w.leadingSpace}${w.text}`,
              size: 20,
              shading:
                w.b === 0
                  ? { type: ShadingType.CLEAR, color: 'auto', fill: 'FED7AA' }
                  : w.b === 1
                    ? { type: ShadingType.CLEAR, color: 'auto', fill: 'FEF08A' }
                    : w.b === 2
                      ? { type: ShadingType.CLEAR, color: 'auto', fill: 'D1FAE5' }
                      : w.b === 3
                        ? { type: ShadingType.CLEAR, color: 'auto', fill: 'A7F3D0' }
                        : undefined,
            }),
        ),
      }),
    );
  }

  if (report.localAnalysis.proofreading.length > 0) {
    children.push(
      new Paragraph({
        text: `Proofreading Flags (${report.localAnalysis.proofreading.length})`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 100 },
      }),
      ...report.localAnalysis.proofreading.map(
        (item) =>
          new Paragraph({
            spacing: { after: 80 },
            children: [
              new TextRun({ text: `• ${item.match} → ${item.suggestion}: `, bold: true, size: 19 }),
              new TextRun({ text: item.message, size: 19 }),
            ],
          }),
      ),
    );
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${safeBaseName(sourceName)}-ai-review.docx`);
}
