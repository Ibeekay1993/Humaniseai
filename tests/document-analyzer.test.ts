import { describe, expect, it } from 'vitest';
import { analyzeDocumentLocally } from '../server/document-analyzer.mjs';

const SAMPLE = `1. Introduction

Homeostasis is the regulation of the body's internal environment so that the cells and organs can work efficiently. Negative feedback means that when there is a change, the receptor detects this, sends info to the control centre, which then makes the effector work against the change (Hall and Hall 2021; Waugh and Grant 2022).

3. Pathophysiology

In adults, core temperature is commonly maintained within approximately 36.5 to 37.5°C any anything higher can result in an emergency, although it varies with time of day (Hall and Hall, 2021). Thermoregulation of a human boy depends on temperature receptors and the hypothalamus (Tansey and Johnson, 2015).

Furthermore, it is essential that clinical observations are interpreted together.

References

Hall, J.E. and Hall, M.E. (2021) Guyton and Hall textbook of medical physiology. 14th edn. Philadelphia: Elsevier.

Tansey, E.A. and Johnson, C.D. (2015) 'Recent advances in thermoregulation', Advances in Physiology Education, 39(3), pp. 139-148. Available at: https://doi.org/10.1152/advan.00126.2014`;

describe('Local zero-API document analyzer', () => {
  it('separates qualifying prose from headings and references', () => {
    const res = analyzeDocumentLocally(SAMPLE);
    expect(res.documentStats.qualifyingWords).toBeGreaterThan(0);
    expect(res.documentStats.excludedWords).toBeGreaterThan(0);
    expect(res.citations.referenceCount).toBe(2);
  });

  it('catches real proofreading typos and mixed citation comma styles from the nursing case study', () => {
    const res = analyzeDocumentLocally(SAMPLE);
    const matches = res.proofreading.map((p: { match: string }) => p.match.toLowerCase());
    expect(matches).toContain('any anything');
    expect(matches).toContain('human boy');
    expect(res.citations.commaConsistent).toBe(false);
    expect(res.citations.unmatchedCitations.length).toBeGreaterThan(0); // Waugh and Grant 2022 omitted from excerpt refs
  });

  it('flags formulaic phrases and returns explicit non-detector disclaimer', () => {
    const res = analyzeDocumentLocally(SAMPLE);
    expect(res.styleSignals.formulaicPhrases.some((f: { phrase: string }) => f.phrase === 'furthermore')).toBe(true);
    expect(res.disclaimer).toMatch(/NOT an AI detector/i);
  });

  it('detects structural AI-writing tells without falsely flagging plain prose', () => {
    const text = [
      'It is not just a faster build tool, but a workflow upgrade, underscoring strong execution.',
      'This could potentially help teams ship — faster than before — with fewer retries.',
      'I hope this helps with your revision.',
      'We restarted the worker and measured response times across 40 requests.',
    ].join(' ');
    const res = analyzeDocumentLocally(text);
    const sents = res.styleSignals.sentences;
    expect(sents[0].reasons.some((r: string) => r.includes('Negative parallelism'))).toBe(true);
    expect(sents[0].reasons.some((r: string) => r.includes('Trailing participial'))).toBe(true);
    expect(sents[1].reasons.some((r: string) => r.includes('Stacked qualifier'))).toBe(true);
    expect(sents[1].reasons.some((r: string) => r.includes('Multiple em-dashes'))).toBe(true);
    expect(sents[2].reasons.some((r: string) => r.includes('chatbot residue'))).toBe(true);
    expect(sents[3].signalLevel).toBe('low');
    expect(sents[3].reasons).toEqual([]);
  });

  it('flags single prose em-dashes, missing buzzwords, and 3 consecutive identical openers', () => {
    const text = [
      'This approach helps — within minutes.',
      'This change fosters clarity across the realm.',
      'This keeps nursing teams aligned.',
    ].join(' ');
    const res = analyzeDocumentLocally(text);
    const sents = res.styleSignals.sentences;
    expect(sents[0].reasons.some((r: string) => r.includes('Em-dash'))).toBe(true);
    expect(sents[1].reasons.some((r: string) => r.includes('"realm"'))).toBe(true);
    expect(sents[2].reasons.some((r: string) => r.includes('Three consecutive sentences start with "this"'))).toBe(true);
  });
});
