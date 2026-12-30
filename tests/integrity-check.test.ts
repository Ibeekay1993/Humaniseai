import { describe, expect, it } from 'vitest';
import { verifyRewriteIntegrity } from '../server/shared-prompts.mjs';

describe('Rewrite fidelity integrity checks (STE80-inspired)', () => {
  it('passes when citations, units, quotes, URLs, and hedges are preserved', () => {
    const src =
      'Temperature may stay near 37.2°C and could fluctuate slightly. As NICE notes, "early escalation prevents deterioration" (NICE, 2016). See https://doi.org/10.1000/xyz.';
    const out =
      'Core temperature may hold around 37.2°C, and small shifts could occur. NICE states "early escalation prevents deterioration" (NICE, 2016). Details: https://doi.org/10.1000/xyz.';
    const res = verifyRewriteIntegrity(src, out);
    expect(res.citationsPreserved).toBe(true);
    expect(res.numbersPreserved).toBe(true);
    expect(res.quotesPreserved).toBe(true);
    expect(res.urlsPreserved).toBe(true);
    expect(res.addedNumbers).toEqual([]);
    expect(res.certaintyDrift).toBe(false);
  });

  it('catches dropped quotes, missing URLs, fabricated numbers, and dropped hedging', () => {
    const src =
      'The protocol may reduce delays and could lower readmissions. The authors wrote "clinicians must monitor fluid balance closely" (Hall, 2021). Ref: https://example.org/study.';
    const out =
      'The protocol reduces delays by 42% and prevents readmissions. Authors emphasize fluid checks (Hall, 2021).';
    const res = verifyRewriteIntegrity(src, out);
    expect(res.quotesPreserved).toBe(false);
    expect(res.missingQuotes?.length).toBe(1);
    expect(res.urlsPreserved).toBe(false);
    expect(res.missingUrls).toContain('https://example.org/study');
    expect(res.addedNumbers).toContain('42%');
    expect(res.certaintyDrift).toBe(true);
  });

  it('counts prose em-dashes while ignoring direct quotes and en-dash numeric ranges', () => {
    const src = 'Temperature stays 36.5–37.5°C. The author wrote "clear — calm phrasing" (Hall, 2021).';
    const cleanOut = 'Body temperature stays 36.5–37.5°C. The author wrote "clear — calm phrasing" (Hall, 2021).';
    const dashedOut = 'Body temperature stays 36.5–37.5°C — within range — all day (Hall, 2021).';
    expect(verifyRewriteIntegrity(src, cleanOut).emDashCount).toBe(0);
    expect(verifyRewriteIntegrity(src, dashedOut).emDashCount).toBe(2);
  });
});
