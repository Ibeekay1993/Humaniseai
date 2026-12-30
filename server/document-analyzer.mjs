/**
 * Zero-API Local Academic Document Analyzer
 *
 * IMPORTANT: This module computes deterministic, observable writing, readability,
 * citation, proofreading, and stylistic-signal diagnostics purely in Node.js.
 * It is NOT an AI detector and NEVER claims to produce Turnitin/GPTZero probabilities.
 */

const FORMULAIC_PHRASES = [
  'furthermore',
  'moreover',
  'additionally',
  'in conclusion',
  'it is essential that',
  'it is important to note',
  'it is worth noting',
  'fundamentally',
  'comprehensive',
  'delve into',
  'underscores the',
  'demonstrates why',
  'pivotal role',
  'multifaceted',
  'meticulous',
  'seamlessly',
  'as illustrated in',
  'provides a structured',
  'must also be considered',
  'cannot safely be attributed',
  'remains limited',
  'plays a crucial role',
  'in order to ensure',
  'on the other hand',
  'plays an important role',
  'ongoing evaluation',
  'enduring',
  'intricate',
  'tapestry',
  'testament to',
  'realm',
  'foster',
  'harness',
  'at its core',
  'what really matters',
  'serves as',
  'stands as',
  "here's the thing",
  "let's dive in",
  "i'm not saying",
  'that is the real win',
];

const STRUCTURAL_TELL_RULES = [
  {
    regex: /\bnot (?:just|only|merely|simply)\b[^.?!]{1,90}\b(?:but|rather)\b|\bmore than just\b[^.?!]{1,80}\b(?:it is|it's|they are)\b|\bit is not\b[^.?!]{1,60},\s*it is\b/i,
    reason: 'Negative parallelism ("not just X, but Y")',
    weight: 0.28,
  },
  {
    regex: /,\s*(?:highlighting|underscoring|reflecting|symbolizing|showcasing|emphasizing|illustrating|reinforcing)\b/i,
    reason: 'Trailing participial commentary (", highlighting/underscoring…")',
    weight: 0.22,
  },
  {
    regex: /\b(?:could potentially|might potentially|may potentially|might arguably|could arguably|arguably may)\b/i,
    reason: 'Stacked qualifier / double hedge',
    weight: 0.2,
  },
  {
    regex: /\b(?:great question|you(?:'re| are) absolutely right|i hope this helps|let me know if you(?:'d| would) like|as an ai)\b/i,
    reason: 'Possible chatbot residue phrase',
    weight: 0.35,
  },
];

const COMMON_TYPO_PATTERNS = [
  { regex: /\bhuman boy\b/gi, suggestion: 'human body', reason: 'Likely clinical/anatomical typo ("boy" vs "body").' },
  { regex: /\bany anything\b/gi, suggestion: 'anything', reason: 'Repeated prefix/word sequence.' },
  { regex: /\breciev(e|ed|ing)\b/gi, suggestion: 'receiv$1', reason: 'Common spelling error (i before e except after c).' },
  { regex: /\bseperat(e|ed|ely|ion)\b/gi, suggestion: 'separat$1', reason: 'Common spelling error.' },
  { regex: /\boccured\b/gi, suggestion: 'occurred', reason: 'Missing doubled consonant.' },
  { regex: /\bdefinately\b/gi, suggestion: 'definitely', reason: 'Common spelling error.' },
  { regex: /\bteh\b/gi, suggestion: 'the', reason: 'Transposed letters.' },
  { regex: /\badn\b/gi, suggestion: 'and', reason: 'Transposed letters.' },
  { regex: /\benviroment\b/gi, suggestion: 'environment', reason: 'Missing "n".' },
  { regex: /\bassesment\b/gi, suggestion: 'assessment', reason: 'Missing "s".' },
  { regex: /\btemperatue\b/gi, suggestion: 'temperature', reason: 'Missing "r".' },
];

const PASSIVE_REGEX = /\b(am|is|are|was|were|be|been|being)\s+([a-z]+ed|known|shown|given|taken|seen|made|done|found|used|built|held|kept|left|lost|sent|set|written|chosen|broken|driven|spoken|drawn|grown|thrown|worn)\b/gi;

function countSyllables(word) {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function countWords(text) {
  const t = text.trim();
  return t ? t.split(/\s+/).filter(Boolean).length : 0;
}

function splitSentences(text) {
  const protectedText = text
    .replace(/\bet al\./gi, 'et al\u0000')
    .replace(/\b(e\.g|i\.e|Dr|Mr|Mrs|Ms|Prof|Fig|St|vs|No|pp)\./gi, '$1\u0000')
    .replace(/(\d)\.(\d)/g, '$1\u0000$2');

  const raw = protectedText.match(/[^.!?\n]+[.!?]+|[^.!?\n]+$/g) ?? [];
  return raw
    .map((s) => s.replace(/\u0000/g, '.').trim())
    .filter((s) => s.length > 0 && /[a-zA-Z0-9]/.test(s));
}

function segmentSections(rawText) {
  const paragraphs = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const sections = [];
  let inReferences = false;
  let currentHeading = 'Document Body';

  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i];
    const firstLine = p.split('\n')[0].trim();
    const wc = countWords(p);

    if (/^(references|bibliography|works cited|reference list)\s*:?$/i.test(firstLine)) {
      inReferences = true;
      sections.push({ index: i, type: 'references_heading', heading: 'References', text: p, wordCount: wc, qualifying: false });
      continue;
    }

    if (inReferences) {
      sections.push({ index: i, type: 'reference_entry', heading: 'References', text: p, wordCount: wc, qualifying: false });
      continue;
    }

    if (/^(table\s+\d+|figure\s+\d+|fig\.\s+\d+)\b/i.test(firstLine) && wc < 90) {
      sections.push({ index: i, type: 'figure_or_table', heading: firstLine.slice(0, 60), text: p, wordCount: wc, qualifying: false });
      continue;
    }

    // Detect cover-page metadata blocks near start of document
    if (i <= 2 && wc <= 45 && /(student name|student id|module:|submission date|submission id|page \d+ of)/i.test(p)) {
      sections.push({ index: i, type: 'cover_metadata', heading: 'Cover / Metadata', text: p, wordCount: wc, qualifying: false });
      continue;
    }

    // Detect standalone headings (numbered or short title line)
    const isHeading =
      (p.split('\n').length === 1 && wc <= 12 && !/[.!?]$/.test(p) && (/^\d+\.?\s+[A-Z]/.test(p) || /^(abstract|introduction|conclusion|discussion|methods?|results?|appendix|priority\s+\d+)/i.test(p)));
    if (isHeading) {
      currentHeading = p.slice(0, 80);
      sections.push({ index: i, type: 'heading', heading: currentHeading, text: p, wordCount: wc, qualifying: false });
      continue;
    }

    // Short fragment under 8 words
    sections.push({
      index: i,
      type: 'prose',
      heading: currentHeading,
      text: p,
      wordCount: wc,
      qualifying: wc >= 8,
    });
  }

  return sections;
}

function analyzeCitations(qualifyingText, referenceBlocks) {
  const inTextParenMatches = qualifyingText.match(/\([^)]*\b(?:19|20)\d{2}[a-z]?\b[^)]*\)/g) ?? [];
  const narrativeMatches = qualifyingText.match(/\b[A-Z][a-zA-Z'’-]+(?:\s+(?:and|&)\s+[A-Z][a-zA-Z'’-]+|\s+et al\.?)?\s*\((?:19|20)\d{2}[a-z]?\)/g) ?? [];

  const parsedInText = [];
  let withComma = 0;
  let withoutComma = 0;
  const styleIssues = [];

  for (const paren of inTextParenMatches) {
    const inner = paren.slice(1, -1);
    const items = inner.split(';').map((s) => s.trim()).filter(Boolean);
    for (const item of items) {
      const m = item.match(/([A-Z][a-zA-Z'’-]+).*?\b((?:19|20)\d{2}[a-z]?)\b/);
      if (!m) continue;
      parsedInText.push({ raw: item, author: m[1].toLowerCase(), year: m[2] });
      if (/,\s*(?:19|20)\d{2}/.test(item)) {
        withComma++;
      } else if (/[A-Za-z]\s+(?:19|20)\d{2}/.test(item)) {
        withoutComma++;
        styleIssues.push({
          type: 'citation_comma',
          excerpt: `(${item})`,
          message: 'Missing comma before publication year (inconsistent with "(Author, Year)" style).',
        });
      }
    }
  }

  for (const narr of narrativeMatches) {
    const m = narr.match(/^([A-Z][a-zA-Z'’-]+).*?\(((?:19|20)\d{2}[a-z]?)\)/);
    if (m) parsedInText.push({ raw: narr, author: m[1].toLowerCase(), year: m[2] });
  }

  // Split reference text into individual entries if grouped together
  const refEntriesRaw = [];
  for (const block of referenceBlocks) {
    const lines = block.text.split(/\n(?=[A-Z][a-zA-Z'’\-]+,|[A-Z][A-Za-z\s]+\((?:19|20)\d{2}\))/).map((s) => s.trim()).filter(Boolean);
    refEntriesRaw.push(...lines);
  }

  const parsedRefs = refEntriesRaw.map((entry) => {
    const authorMatch = entry.match(/^([A-Za-zÀ-ÖØ-öø-ÿ'’-]+)/);
    const yearMatch = entry.match(/\(((?:19|20)\d{2}[a-z]?)\)/);
    const hasDoiOrUrl = /(https?:\/\/|doi\.org|10\.\d{4,})/i.test(entry);
    const accessMatch = entry.match(/Accessed:\s*([^)]+)/i);
    return {
      text: entry.slice(0, 220),
      author: authorMatch ? authorMatch[1].toLowerCase() : '',
      year: yearMatch ? yearMatch[1] : '',
      hasDoiOrUrl,
      accessDate: accessMatch ? accessMatch[1].trim() : null,
    };
  });

  // Cross-match unique citations vs references
  const uniqueInText = new Map();
  for (const c of parsedInText) {
    uniqueInText.set(`${c.author}:${c.year}`, c);
  }

  const unmatchedCitations = [];
  if (parsedRefs.length > 0) {
    for (const [, cite] of uniqueInText) {
      const found = parsedRefs.some(
        (r) => (r.author.includes(cite.author) || r.text.toLowerCase().includes(cite.author)) && r.year === cite.year,
      );
      if (!found) {
        unmatchedCitations.push({
          raw: cite.raw,
          author: cite.author,
          year: cite.year,
          message: `In-text citation "${cite.raw}" did not match an entry in the References section.`,
        });
      }
    }
  }

  const uncitedReferences = [];
  for (const ref of parsedRefs) {
    if (!ref.author || !ref.year) continue;
    const found = [...uniqueInText.values()].some(
      (c) => (ref.author.includes(c.author) || ref.text.toLowerCase().includes(c.author)) && c.year === ref.year,
    );
    if (!found) {
      uncitedReferences.push({
        text: ref.text,
        author: ref.author,
        year: ref.year,
        message: 'Listed in References but no matching in-text citation was detected in qualifying prose.',
      });
    }
  }

  return {
    inTextCount: parsedInText.length,
    uniqueInTextCount: uniqueInText.size,
    referenceCount: parsedRefs.length,
    commaConsistent: !(withComma > 0 && withoutComma > 0),
    withCommaCount: withComma,
    withoutCommaCount: withoutComma,
    styleIssues: styleIssues.slice(0, 20),
    unmatchedCitations: unmatchedCitations.slice(0, 20),
    uncitedReferences: uncitedReferences.slice(0, 20),
    referencesWithoutLinkCount: parsedRefs.filter((r) => !r.hasDoiOrUrl).length,
    references: parsedRefs.slice(0, 60),
  };
}

function findProofreadingIssues(text) {
  const issues = [];

  // Duplicate consecutive identical words
  const dupRegex = /\b([a-zA-Z]{2,})\s+\1\b/gi;
  let m;
  while ((m = dupRegex.exec(text)) !== null) {
    issues.push({
      type: 'duplicate_word',
      severity: 'warning',
      excerpt: text.slice(Math.max(0, m.index - 25), Math.min(text.length, m.index + m[0].length + 25)),
      match: m[0],
      suggestion: m[1],
      message: `Repeated word "${m[0]}".`,
    });
  }

  // Known academic/clinical typo patterns (incl. "any anything", "human boy")
  for (const rule of COMMON_TYPO_PATTERNS) {
    const finder = new RegExp(rule.regex.source, 'gi');
    const replacer = new RegExp(rule.regex.source, 'i');
    while ((m = finder.exec(text)) !== null) {
      issues.push({
        type: 'possible_typo',
        severity: 'warning',
        excerpt: text.slice(Math.max(0, m.index - 25), Math.min(text.length, m.index + m[0].length + 25)),
        match: m[0],
        suggestion: m[0].replace(replacer, rule.suggestion),
        message: rule.reason,
      });
    }
  }

  return issues.slice(0, 40);
}

export function analyzeDocumentLocally(rawText) {
  const cleaned = String(rawText ?? '').replace(/\r\n/g, '\n').trim();
  const sections = segmentSections(cleaned);
  const proseSections = sections.filter((s) => s.qualifying);
  const referenceBlocks = sections.filter((s) => s.type === 'reference_entry');

  const qualifyingText = proseSections.map((s) => s.text).join('\n\n') || cleaned;
  const totalWordCount = countWords(cleaned);
  const qualifyingWordCount = countWords(qualifyingText);
  const excludedWordCount = Math.max(0, totalWordCount - qualifyingWordCount);

  const sentences = splitSentences(qualifyingText);
  const sentenceLengths = sentences.map((s) => countWords(s)).filter((n) => n > 0);
  const sentenceCount = sentenceLengths.length;
  const avgSentenceLength = sentenceCount ? sentenceLengths.reduce((a, b) => a + b, 0) / sentenceCount : 0;

  // Burstiness / sentence-length variance
  const variance = sentenceCount
    ? sentenceLengths.reduce((sum, n) => sum + (n - avgSentenceLength) ** 2, 0) / sentenceCount
    : 0;
  const sentenceLengthStdDev = Math.sqrt(variance);
  const burstinessRatio = avgSentenceLength > 0 ? sentenceLengthStdDev / avgSentenceLength : 0;

  // Readability (Flesch)
  const words = qualifyingText.match(/[A-Za-zÀ-ÖØ-öø-ÿ'’-]+/g) ?? [];
  const totalSyllables = words.reduce((sum, w) => sum + countSyllables(w), 0);
  const syllablesPerWord = words.length ? totalSyllables / words.length : 0;
  const fleschReadingEase =
    words.length && sentenceCount
      ? Math.max(0, Math.min(100, 206.835 - 1.015 * avgSentenceLength - 84.6 * syllablesPerWord))
      : 0;
  const fleschKincaidGrade =
    words.length && sentenceCount
      ? Math.max(0, 0.39 * avgSentenceLength + 11.8 * syllablesPerWord - 15.59)
      : 0;

  // Vocabulary richness (unique words / total words)
  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));
  const typeTokenRatio = words.length ? uniqueWords.size / words.length : 0;

  // Passive voice estimate
  const passiveMatches = qualifyingText.match(PASSIVE_REGEX) ?? [];
  const passiveRatio = sentenceCount ? Math.min(1, passiveMatches.length / sentenceCount) : 0;

  // Repetitive sentence starters
  const starterCounts = new Map();
  for (const s of sentences) {
    const first = s.split(/\s+/)[0]?.replace(/[^A-Za-z]/g, '').toLowerCase();
    if (first && first.length >= 2) {
      starterCounts.set(first, (starterCounts.get(first) ?? 0) + 1);
    }
  }
  const repeatedStarters = [...starterCounts.entries()]
    .filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word, count]) => ({ word, count }));

  // Formulaic/AI-associated transition phrase matches
  const lowerQualifying = qualifyingText.toLowerCase();
  const formulaicHits = [];
  for (const phrase of FORMULAIC_PHRASES) {
    const rx = new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    const hits = lowerQualifying.match(rx);
    if (hits && hits.length > 0) {
      formulaicHits.push({ phrase, count: hits.length });
    }
  }
  formulaicHits.sort((a, b) => b.count - a.count);

  // Per-sentence LOCAL stylistic signals (explicitly NOT an AI detector probability!)
  const sentenceSignals = [];
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i];
    const len = countWords(s);
    const reasons = [];
    let signalStrength = 0;

    const lowerS = s.toLowerCase();
    for (const phrase of FORMULAIC_PHRASES) {
      if (lowerS.includes(phrase)) {
        reasons.push(`Contains formulaic phrase "${phrase}"`);
        signalStrength += 0.28;
      }
    }

    for (const rule of STRUCTURAL_TELL_RULES) {
      if (rule.regex.test(s)) {
        reasons.push(rule.reason);
        signalStrength += rule.weight;
      }
    }

    const emDashHits = (s.match(/\u2014|\s--\s/g) ?? []).length;
    if (emDashHits >= 2) {
      reasons.push('Multiple em-dashes chaining clauses');
      signalStrength += 0.22;
    } else if (emDashHits === 1) {
      reasons.push('Em-dash (—) in prose; prefer comma, colon, parentheses, or full stop');
      signalStrength += 0.1;
    }

    if (PASSIVE_REGEX.test(s)) {
      PASSIVE_REGEX.lastIndex = 0;
      reasons.push('Uses passive construction');
      signalStrength += 0.14;
    }

    // Compare length uniformity to nearby sentences
    const neighbors = [sentenceLengths[i - 1], sentenceLengths[i + 1]].filter((n) => typeof n === 'number');
    if (len >= 16 && neighbors.length > 0 && neighbors.every((n) => Math.abs(n - len) <= 4)) {
      reasons.push('Uniform sentence length compared with adjacent sentences');
      signalStrength += 0.18;
    }

    // Formal academic semicolon/balancing cadence
    if (s.includes(';') && len >= 24) {
      reasons.push('Long balanced multi-clause sentence');
      signalStrength += 0.15;
    }

    const firstWord = s.split(/\s+/)[0]?.replace(/[^A-Za-z]/g, '').toLowerCase();
    const prev1Word = i >= 1 ? sentences[i - 1].split(/\s+/)[0]?.replace(/[^A-Za-z]/g, '').toLowerCase() : null;
    const prev2Word = i >= 2 ? sentences[i - 2].split(/\s+/)[0]?.replace(/[^A-Za-z]/g, '').toLowerCase() : null;
    if (firstWord && firstWord === prev1Word && firstWord === prev2Word) {
      reasons.push(`Three consecutive sentences start with "${firstWord}"`);
      signalStrength += 0.24;
    } else if (firstWord && (starterCounts.get(firstWord) ?? 0) >= 4) {
      reasons.push(`Repeated sentence opener "${firstWord}"`);
      signalStrength += 0.12;
    }

    const clamped = Math.min(1, Number(signalStrength.toFixed(2)));
    const level = clamped >= 0.45 ? 'elevated' : clamped >= 0.22 ? 'moderate' : 'low';

    sentenceSignals.push({
      index: i,
      text: s,
      wordCount: len,
      signalLevel: level,
      signalScore: clamped,
      reasons,
    });
  }

  const citations = analyzeCitations(qualifyingText, referenceBlocks);
  const proofreading = findProofreadingIssues(qualifyingText);

  return {
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Local stylistic signals, readability, proofreading, and citation checks are deterministic diagnostics — NOT an AI detector probability or Turnitin score.',
    documentStats: {
      totalWords: totalWordCount,
      totalChars: cleaned.length,
      qualifyingWords: qualifyingWordCount,
      excludedWords: excludedWordCount,
      paragraphCount: sections.length,
      proseParagraphCount: proseSections.length,
      sentenceCount,
      referenceCount: citations.referenceCount,
    },
    readability: {
      fleschReadingEase: Number(fleschReadingEase.toFixed(1)),
      fleschKincaidGrade: Number(fleschKincaidGrade.toFixed(1)),
      avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
      sentenceLengthStdDev: Number(sentenceLengthStdDev.toFixed(1)),
      burstinessRatio: Number(burstinessRatio.toFixed(2)),
      typeTokenRatio: Number(typeTokenRatio.toFixed(2)),
      passiveVoicePercent: Math.round(passiveRatio * 100),
    },
    styleSignals: {
      repeatedStarters,
      formulaicPhrases: formulaicHits.slice(0, 15),
      elevatedSentenceCount: sentenceSignals.filter((s) => s.signalLevel === 'elevated').length,
      moderateSentenceCount: sentenceSignals.filter((s) => s.signalLevel === 'moderate').length,
      sentences: sentenceSignals,
    },
    sections: sections.map((s) => {
      if (!s.qualifying) {
        return {
          index: s.index,
          type: s.type,
          heading: s.heading,
          wordCount: s.wordCount,
          qualifying: s.qualifying,
          preview: s.text.slice(0, 140),
          sentenceCount: 0,
          avgSentenceLength: 0,
          burstinessCV: 0,
          formulaicCount: 0,
          riskLevel: 'low',
        };
      }
      const pSents = splitSentences(s.text);
      const pLens = pSents.map((sent) => countWords(sent)).filter((n) => n > 0);
      const pAvg = pLens.length ? pLens.reduce((a, b) => a + b, 0) / pLens.length : 0;
      const pVar = pLens.length ? pLens.reduce((sum, n) => sum + (n - pAvg) ** 2, 0) / pLens.length : 0;
      const pCv = pAvg > 0 ? Math.sqrt(pVar) / pAvg : 0;
      const pLower = s.text.toLowerCase();
      let pForm = 0;
      for (const phrase of FORMULAIC_PHRASES) {
        if (pLower.includes(phrase)) pForm++;
      }
      const uniform = pLens.length >= 2 && pCv < 0.28 && pAvg >= 14;
      const riskLevel =
        pForm >= 2 || (pForm >= 1 && uniform)
          ? 'elevated'
          : pForm >= 1 || uniform
            ? 'moderate'
            : 'low';
      return {
        index: s.index,
        type: s.type,
        heading: s.heading,
        wordCount: s.wordCount,
        qualifying: s.qualifying,
        preview: s.text.slice(0, 140),
        sentenceCount: pLens.length,
        avgSentenceLength: Number(pAvg.toFixed(1)),
        burstinessCV: Number(pCv.toFixed(2)),
        formulaicCount: pForm,
        riskLevel,
      };
    }),
    citations,
    proofreading,
  };
}
