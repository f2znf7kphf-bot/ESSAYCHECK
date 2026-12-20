/**
 * Server-side assessment normalisation and scoring.
 *
 * The AI proposes evidence and per-criterion scores; the final grade is always
 * computed here from the five criteria so the reported total can never drift
 * from the breakdown. Pure functions, unit tested in tests/scoring.test.js.
 */

export const CRITERIA = [
  { key: 'grammar', label: 'Grammar', max: 20 },
  { key: 'vocabulary', label: 'Vocabulary', max: 20 },
  { key: 'structure', label: 'Essay Structure', max: 20 },
  { key: 'coherence', label: 'Coherence and Cohesion', max: 20 },
  { key: 'content', label: 'Content and Relevance', max: 20 },
];

export const MAX_TOTAL = CRITERIA.reduce((sum, c) => sum + c.max, 0); // 100

export const PERFORMANCE_LEVELS = [
  { min: 90, label: 'Excellent', tone: 'excellent' },
  { min: 80, label: 'Very Good', tone: 'very-good' },
  { min: 70, label: 'Good', tone: 'good' },
  { min: 60, label: 'Satisfactory', tone: 'satisfactory' },
  { min: 50, label: 'Developing', tone: 'developing' },
  { min: 0, label: 'Needs Significant Improvement', tone: 'needs-improvement' },
];

export function performanceLevel(total) {
  const value = Number(total) || 0;
  return PERFORMANCE_LEVELS.find((level) => value >= level.min) || PERFORMANCE_LEVELS[PERFORMANCE_LEVELS.length - 1];
}

export function clampScore(score, max = 20) {
  const numeric = typeof score === 'number' ? score : Number.parseFloat(score);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(max, Math.round(numeric)));
}

function text(value, fallback = '') {
  if (typeof value === 'string') return value.trim() || fallback;
  if (typeof value === 'number') return String(value);
  return fallback;
}

function list(value, max = 12) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, max);
}

function stringList(value, max = 8) {
  return list(value, max).map((item) => text(item)).filter(Boolean);
}

function normalizeObjectList(value, fields, max = 10) {
  return list(value, max)
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const out = {};
      for (const field of fields) {
        if (field === 'alternatives' || field === 'academicAlternatives') {
          out[field] = stringList(item[field], 6);
        } else if (field === 'count') {
          const n = Number(item[field]);
          out[field] = Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
        } else {
          out[field] = text(item[field]);
        }
      }
      const hasCore = Object.entries(out).some(([key, val]) => {
        if (Array.isArray(val)) return val.length > 0;
        return key !== 'count' && Boolean(val);
      });
      return hasCore ? out : null;
    })
    .filter(Boolean);
}

/** Fallback recommendations derived from the weakest criteria (never invented praise). */
function fallbackRecommendations(criteria) {
  const sorted = [...criteria].sort((a, b) => a.score / a.max - b.score / b.max);
  const advice = {
    grammar: 'Proofread for subject-verb agreement, verb tense consistency, articles and punctuation, then re-read each sentence aloud to catch errors.',
    vocabulary: 'Replace repeated general words with precise academic vocabulary and check that each word fits the register of an academic essay.',
    structure: 'Make sure the introduction presents a clear thesis statement and that every body paragraph opens with a topic sentence supporting it.',
    coherence: 'Add linking words and transition sentences so each paragraph connects logically to the next before the conclusion.',
    content: 'Develop each argument with specific evidence and concrete examples that directly answer the assigned essay question.',
  };
  return sorted.slice(0, 3).map((c) => advice[c.key]).filter(Boolean);
}

/**
 * Turn the raw model response into the assessment object the UI consumes.
 * Guarantees: 5 criteria clamped to 0..20, total recomputed (max 100),
 * performance level derived from the total, 3–5 recommendations.
 */
export function normalizeAnalysis(raw, meta = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const rawCriteria = source.criteria && typeof source.criteria === 'object' ? source.criteria : {};

  const criteria = CRITERIA.map(({ key, label, max }) => {
    const entry = rawCriteria[key];
    return {
      key,
      label,
      max,
      score: clampScore(entry && typeof entry === 'object' ? entry.score : entry, max),
      explanation: text(entry && typeof entry === 'object' ? entry.explanation : ''),
    };
  });

  const total = criteria.reduce((sum, c) => sum + c.score, 0);
  const level = performanceLevel(total);

  let recommendations = stringList(source.recommendations, 6);
  if (recommendations.length < 3) {
    const extra = fallbackRecommendations(criteria).filter((r) => !recommendations.includes(r));
    recommendations = [...recommendations, ...extra].slice(0, 5);
  }
  if (recommendations.length > 5) recommendations = recommendations.slice(0, 5);

  const vocab = source.vocabularyAnalysis && typeof source.vocabularyAnalysis === 'object' ? source.vocabularyAnalysis : {};
  const structure = source.structureAnalysis && typeof source.structureAnalysis === 'object' ? source.structureAnalysis : {};
  const coherence = source.coherenceAnalysis && typeof source.coherenceAnalysis === 'object' ? source.coherenceAnalysis : {};
  const content = source.contentAnalysis && typeof source.contentAnalysis === 'object' ? source.contentAnalysis : {};

  return {
    meta: {
      topic: text(meta.topic),
      essayType: text(meta.essayType),
      wordCount: Number.isFinite(meta.wordCount) ? meta.wordCount : 0,
      model: text(meta.model),
      evaluatedAt: meta.evaluatedAt || new Date().toISOString(),
    },
    total,
    maxTotal: MAX_TOTAL,
    percentage: total,
    level: level.label,
    levelTone: level.tone,
    overallEvaluation: text(source.overallEvaluation),
    criteria,
    grammarCorrections: normalizeObjectList(source.grammarCorrections, ['original', 'corrected', 'explanation', 'category'], 12).filter(
      (item) => item.original || item.corrected
    ),
    vocabularyAnalysis: {
      repeatedWords: normalizeObjectList(vocab.repeatedWords, ['word', 'count', 'alternatives'], 10).filter((item) => item.word),
      inappropriateExpressions: normalizeObjectList(vocab.inappropriateExpressions, ['expression', 'issue', 'alternative'], 10).filter(
        (item) => item.expression
      ),
      academicVocabulary: normalizeObjectList(vocab.academicVocabulary, ['basicWord', 'academicAlternatives', 'example'], 10).filter(
        (item) => item.basicWord
      ),
      summary: text(vocab.summary),
    },
    structureAnalysis: {
      introduction: text(structure.introduction),
      thesisStatement: text(structure.thesisStatement),
      bodyParagraphs: text(structure.bodyParagraphs),
      conclusion: text(structure.conclusion),
      summary: text(structure.summary),
    },
    coherenceAnalysis: {
      logicalOrganization: text(coherence.logicalOrganization),
      transitions: text(coherence.transitions),
      connections: text(coherence.connections),
      summary: text(coherence.summary),
    },
    contentAnalysis: {
      relevance: text(content.relevance),
      argumentDevelopment: text(content.argumentDevelopment),
      supportingExamples: text(content.supportingExamples),
      summary: text(content.summary),
    },
    recommendations,
  };
}
