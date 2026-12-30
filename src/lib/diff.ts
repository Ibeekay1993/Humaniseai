export interface DiffSegment {
  type: 'equal' | 'added' | 'removed';
  value: string;
}

/**
 * Word-level LCS diff optimized for typical editor passages (up to ~1,500 words).
 * Falls back cleanly to a single block diff when token product is very large to keep UI responsive.
 */
export function computeWordDiff(original: string, revised: string): DiffSegment[] {
  if (!original && !revised) return [];
  if (original === revised) return [{ type: 'equal', value: revised }];
  if (!original) return [{ type: 'added', value: revised }];
  if (!revised) return [{ type: 'removed', value: original }];

  const a = original.split(/(\s+)/).filter((t) => t.length > 0);
  const b = revised.split(/(\s+)/).filter((t) => t.length > 0);

  // Safety guard against excessive memory allocation on very large inputs
  if (a.length * b.length > 260000) {
    return [
      { type: 'removed', value: original },
      { type: 'added', value: revised },
    ];
  }

  const m = a.length;
  const n = b.length;
  const dp: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'equal', value: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', value: a[i] });
      i++;
    } else {
      raw.push({ type: 'added', value: b[j] });
      j++;
    }
  }
  while (i < m) raw.push({ type: 'removed', value: a[i++] });
  while (j < n) raw.push({ type: 'added', value: b[j++] });

  // Merge adjacent segments of the same type
  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.value += seg.value;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

export function computeChangeStats(original: string, revised: string): {
  wordsChanged: number;
  wordDelta: number;
  similarityPercent: number;
} {
  const diff = computeWordDiff(original, revised);
  let equalWords = 0;
  let addedWords = 0;
  let removedWords = 0;

  for (const seg of diff) {
    const wc = seg.value.trim() ? seg.value.trim().split(/\s+/).length : 0;
    if (seg.type === 'equal') equalWords += wc;
    else if (seg.type === 'added') addedWords += wc;
    else removedWords += wc;
  }

  const totalOrig = equalWords + removedWords;
  const totalNew = equalWords + addedWords;
  const denom = Math.max(totalOrig, totalNew, 1);

  return {
    wordsChanged: Math.max(addedWords, removedWords),
    wordDelta: totalNew - totalOrig,
    similarityPercent: Math.round((equalWords / denom) * 100),
  };
}
