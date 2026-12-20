/**
 * Input validation for essay submissions.
 * Pure functions — no I/O — so they can be unit tested directly.
 */

export const ESSAY_TYPES = [
  'Argumentative Essay',
  'Descriptive Essay',
  'Narrative Essay',
  'Expository Essay',
  'Opinion Essay',
  'Compare and Contrast Essay',
];

export const LIMITS = {
  topicMin: 4,
  topicMax: 400,
  essayMinWords: 25,
  essayMaxWords: 3000,
  essayMaxChars: 30000,
};

/** Count words the way a word processor does: whitespace separated tokens. */
export function countWords(text) {
  if (typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/** Normalise essays for duplicate detection. */
export function submissionKey(topic, essayType, essay) {
  return [topic, essayType, essay]
    .map((part) => String(part || '').replace(/\s+/g, ' ').trim().toLowerCase())
    .join('\u0000');
}

export function validateSubmission(body) {
  const errors = {};
  const source = body && typeof body === 'object' ? body : {};

  const topic = typeof source.topic === 'string' ? source.topic.replace(/\s+/g, ' ').trim() : '';
  const essayType = typeof source.essayType === 'string' ? source.essayType.trim() : '';
  const essay = typeof source.essay === 'string' ? source.essay.replace(/\r\n/g, '\n').trim() : '';

  if (!topic) {
    errors.topic = 'Please enter the essay topic or assignment question.';
  } else if (topic.length < LIMITS.topicMin) {
    errors.topic = `The topic must be at least ${LIMITS.topicMin} characters long.`;
  } else if (topic.length > LIMITS.topicMax) {
    errors.topic = `The topic must be shorter than ${LIMITS.topicMax} characters.`;
  }

  if (!essayType) {
    errors.essayType = 'Please choose the essay type.';
  } else if (!ESSAY_TYPES.includes(essayType)) {
    errors.essayType = 'Please choose one of the listed essay types.';
  }

  const words = countWords(essay);
  if (!essay) {
    errors.essay = 'Please paste your essay before requesting a check.';
  } else if (essay.length > LIMITS.essayMaxChars || words > LIMITS.essayMaxWords) {
    errors.essay = `Your essay is too long. Please submit at most ${LIMITS.essayMaxWords} words.`;
  } else if (words < LIMITS.essayMinWords) {
    errors.essay = `Your essay needs at least ${LIMITS.essayMinWords} words for a meaningful evaluation (currently ${words}).`;
  }

  const ok = Object.keys(errors).length === 0;
  return {
    ok,
    errors,
    value: ok ? { topic, essayType, essay, wordCount: words } : null,
    wordCount: words,
  };
}
