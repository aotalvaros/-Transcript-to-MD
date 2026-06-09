const LanguageDetector = (() => {
  const ENGLISH_STOPWORDS = new Set([
    'the', 'is', 'are', 'was', 'were', 'this', 'that', 'with',
    'have', 'has', 'had', 'will', 'would', 'can', 'could',
    'from', 'they', 'them', 'their', 'what', 'which', 'who',
    'been', 'being', 'about', 'into', 'than', 'then', 'when',
  ]);

  const MIN_TOKENS = 30;
  const ENGLISH_THRESHOLD = 0.15;

  function detectLanguage(items) {
    const sample = items.slice(0, 60);
    const tokens = sample
      .flatMap(({ text }) => text.toLowerCase().match(/\b[a-z]{2,}\b/g) ?? []);

    if (tokens.length < MIN_TOKENS) return 'unknown';

    const hits = tokens.filter((t) => ENGLISH_STOPWORDS.has(t)).length;
    return hits / tokens.length >= ENGLISH_THRESHOLD ? 'en' : 'other';
  }

  return { detectLanguage };
})();
