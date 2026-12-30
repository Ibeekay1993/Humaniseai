import { describe, expect, it } from 'vitest';
import { analyzeDocumentLocally } from '../server/document-analyzer.mjs';
import { alignSentenceSignals, classifySentence3Way } from '@/lib/report-export';
import type { DetectionReportResponse } from '@/lib/api/client';

describe('3-way sentence classification (Human / Paraphrased / AI)', () => {
  it('labels both-flagged or very-high primary sentences as strong AI signal', () => {
    expect(
      classifySentence3Way({
        primaryProb: 0.78,
        primaryFlagged: true,
        paraphraseProb: 0.71,
        paraphraseFlagged: true,
        localLevel: 'low',
      }),
    ).toBe('ai');
    expect(
      classifySentence3Way({
        primaryProb: 0.91,
        primaryFlagged: true,
        paraphraseProb: 0.2,
        paraphraseFlagged: false,
        localLevel: 'low',
      }),
    ).toBe('ai');
  });

  it('labels divergent paraphrase-flagged and borderline sentences as paraphrased/AI-polished', () => {
    expect(
      classifySentence3Way({
        primaryProb: 0.22,
        primaryFlagged: false,
        paraphraseProb: 0.84,
        paraphraseFlagged: true,
        localLevel: 'low',
      }),
    ).toBe('paraphrased');
    expect(
      classifySentence3Way({
        primaryProb: 0.42,
        primaryFlagged: false,
        paraphraseProb: 0.18,
        paraphraseFlagged: false,
        localLevel: 'low',
      }),
    ).toBe('paraphrased');
  });

  it('labels low-scoring human sentences as low signal', () => {
    expect(
      classifySentence3Way({
        primaryProb: 0.12,
        primaryFlagged: false,
        paraphraseProb: 0.04,
        paraphraseFlagged: false,
        localLevel: 'low',
      }),
    ).toBe('low');
  });

  it('attaches explainable pattern reasons including divergence and perplexity', () => {
    const sample =
      'Furthermore, it is essential that clinical observations are interpreted carefully across each shift.';
    const localAnalysis = analyzeDocumentLocally(sample);
    const report: DetectionReportResponse = {
      scannedAt: new Date().toISOString(),
      wordsAnalyzed: localAnalysis.documentStats.qualifyingWords,
      totalWords: localAnalysis.documentStats.totalWords,
      localAnalysis,
      caution: 'Estimate only.',
      providers: [
        {
          provider: 'primary',
          name: 'Primary AI Detector',
          status: 'ok',
          aiProbability: 0.2,
          sentences: [{ text: sample, aiProbability: 0.2, flagged: false }],
        },
        {
          provider: 'paraphrase',
          name: 'Paraphrase-Resilience Detector',
          status: 'ok',
          aiProbability: 0.82,
          sentences: [{ text: sample, aiProbability: 0.82, flagged: true }],
        },
      ],
      forensics: {
        qualifyingWords: 12,
        excludedWords: 0,
        documentPerplexity: 24.5,
        meanSentencePerplexity: 24.5,
        perplexityBurstinessStd: 0,
        perplexityBurstinessCV: 0,
        minSentencePerplexity: 24.5,
        maxSentencePerplexity: 24.5,
        wordLengthEntropy: 3.1,
        tokenRankBuckets: { top10: 70, top100: 15, top1000: 10, surprisingGt1000: 5, tokensAnalyzed: 14 },
        sentenceScores: [{ text: sample, perplexity: 24.5 }],
        mostPredictableSentences: [{ text: sample, perplexity: 24.5 }],
      },
    };
    const aligned = alignSentenceSignals(report);
    expect(aligned).toHaveLength(1);
    expect(aligned[0].category).toBe('paraphrased');
    expect(aligned[0].patternReasons.some((r) => r.includes('Paraphrase-Resilience flagged'))).toBe(true);
    expect(aligned[0].patternReasons.some((r) => r.includes('PPL 24.5'))).toBe(true);
  });
});

describe('Instant paragraph-level localization (Prose Map)', () => {
  it('flags formulaic uniform paragraphs higher than varied conversational paragraphs', () => {
    const text = [
      'Furthermore, it is essential that organizations maintain consistent protocols across every operational division. Additionally, research consistently shows that standardized monitoring enhances quality and improves overall reliability. Moreover, comprehensive documentation remains crucial for ensuring transparent accountability throughout each process.',
      'I dropped my coffee right before the morning meeting. Nobody minded, thankfully, and Sam handed me a spare mug from the cupboard while laughing about how Mondays always start sideways.',
    ].join('\n\n');
    const res = analyzeDocumentLocally(text);
    const prose = res.sections.filter((s: { qualifying: boolean }) => s.qualifying);
    expect(prose.length).toBeGreaterThanOrEqual(2);
    expect(prose[0].formulaicCount).toBeGreaterThanOrEqual(2);
    expect(prose[0].riskLevel).toBe('elevated');
    expect(prose[1].riskLevel).toBe('low');
  });
});
