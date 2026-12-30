import { describe, expect, it } from 'vitest';
import {
  countChars,
  countWords,
  humanizeInputSchema,
  MAX_STYLE_SAMPLE_WORDS,
  MAX_WORDS_PER_REQUEST,
  paraphraseInputSchema,
} from '@/lib/validation/schemas';
import { computeChangeStats, computeWordDiff } from '@/lib/diff';

describe('Word & Character counting', () => {
  it('handles empty and whitespace-only strings', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   \n\t  ')).toBe(0);
    expect(countChars('')).toBe(0);
  });

  it('counts words accurately across punctuation and newlines', () => {
    expect(countWords('Hello world.\n\nSecond paragraph here!')).toBe(5);
    expect(countChars('abc 123')).toBe(7);
  });
});

describe('Humanizer validation schema', () => {
  it('accepts valid settings across all tones, rewrite levels, and writing levels', () => {
    const tones = ['natural', 'academic', 'professional', 'conversational', 'formal', 'simple', 'persuasive'] as const;
    const levels = ['quality', 'balanced', 'max'] as const;
    const writingLevels = ['default', 'easy', 'fairly_easy', 'fairly_difficult', 'very_difficult'] as const;

    for (const tone of tones) {
      for (const rewriteLevel of levels) {
        const res = humanizeInputSchema.safeParse({
          text: 'Sample sentence for validation.',
          tone,
          rewriteLevel,
          writingLevel: writingLevels[0],
          language: 'en',
          saveHistory: false,
        });
        expect(res.success).toBe(true);
      }
    }
  });

  it('rejects empty text and over-limit word counts', () => {
    expect(
      humanizeInputSchema.safeParse({
        text: '   ',
        rewriteLevel: 'balanced',
        writingLevel: 'default',
        tone: 'natural',
        language: 'en',
        saveHistory: false,
      }).success,
    ).toBe(false);

    const tooMany = Array.from({ length: MAX_WORDS_PER_REQUEST + 1 }, () => 'word').join(' ');
    expect(
      humanizeInputSchema.safeParse({
        text: tooMany,
        rewriteLevel: 'balanced',
        writingLevel: 'default',
        tone: 'natural',
        language: 'en',
        saveHistory: false,
      }).success,
    ).toBe(false);
  });

  it('rejects custom style samples above max words', () => {
    const bigStyle = Array.from({ length: MAX_STYLE_SAMPLE_WORDS + 5 }, () => 'tone').join(' ');
    expect(
      humanizeInputSchema.safeParse({
        text: 'Valid input.',
        rewriteLevel: 'balanced',
        writingLevel: 'default',
        tone: 'natural',
        language: 'en',
        customStyle: bigStyle,
        saveHistory: false,
      }).success,
    ).toBe(false);
  });
});

describe('Paraphraser validation schema', () => {
  it('accepts all seven paraphrasing modes', () => {
    const modes = ['standard', 'academic', 'formal', 'simple', 'flowing', 'expand', 'shorten'] as const;
    for (const mode of modes) {
      const res = paraphraseInputSchema.safeParse({
        text: 'Academic clarity matters.',
        mode,
        language: 'en',
        saveHistory: true,
      });
      expect(res.success).toBe(true);
    }
  });

  it('rejects unknown modes', () => {
    const res = paraphraseInputSchema.safeParse({
      text: 'Test.',
      mode: 'undetectable',
      language: 'en',
      saveHistory: false,
    });
    expect(res.success).toBe(false);
  });
});

describe('Diff utilities', () => {
  it('identifies equal, removed, and added tokens cleanly', () => {
    const diff = computeWordDiff('The quick brown fox', 'The fast brown dog');
    expect(diff.some((s) => s.type === 'removed' && s.value.includes('quick'))).toBe(true);
    expect(diff.some((s) => s.type === 'added' && s.value.includes('fast'))).toBe(true);
    const stats = computeChangeStats('The quick brown fox', 'The fast brown dog');
    expect(stats.wordsChanged).toBe(2);
    expect(stats.wordDelta).toBe(0);
    expect(stats.similarityPercent).toBe(50);
  });

  it('returns identical single segment when text is unchanged', () => {
    const diff = computeWordDiff('Same text', 'Same text');
    expect(diff).toEqual([{ type: 'equal', value: 'Same text' }]);
  });
});
