export function analyzeDocumentLocally(rawText: string): {
  generatedAt: string;
  disclaimer: string;
  documentStats: {
    totalWords: number;
    qualifyingWords: number;
    excludedWords: number;
  };
  citations: {
    referenceCount: number;
    commaConsistent: boolean;
    unmatchedCitations: Array<{ raw: string; message: string }>;
  };
  proofreading: Array<{ match: string; suggestion: string; message: string }>;
  styleSignals: {
    formulaicPhrases: Array<{ phrase: string; count: number }>;
  };
};
