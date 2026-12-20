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
};

export function countWords(text) {
  if (typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function validate({ topic, essayType, essay }) {
  const errors = {};
  const cleanTopic = (topic || '').replace(/\s+/g, ' ').trim();
  const cleanEssay = (essay || '').replace(/\r\n/g, '\n').trim();
  const words = countWords(cleanEssay);

  if (!cleanTopic) errors.topic = 'Please enter the essay topic or assignment question.';
  else if (cleanTopic.length < LIMITS.topicMin) errors.topic = `The topic must be at least ${LIMITS.topicMin} characters long.`;
  else if (cleanTopic.length > LIMITS.topicMax) errors.topic = `The topic must be shorter than ${LIMITS.topicMax} characters.`;

  if (!essayType) errors.essayType = 'Please choose the essay type.';
  else if (!ESSAY_TYPES.includes(essayType)) errors.essayType = 'Please choose one of the listed essay types.';

  if (!cleanEssay) errors.essay = 'Please paste your essay before requesting a check.';
  else if (words < LIMITS.essayMinWords) errors.essay = `Your essay needs at least ${LIMITS.essayMinWords} words for a meaningful evaluation (currently ${words}).`;
  else if (words > LIMITS.essayMaxWords) errors.essay = `Your essay is too long. Please submit at most ${LIMITS.essayMaxWords} words.`;

  const ok = Object.keys(errors).length === 0;
  return { ok, errors, value: ok ? { topic: cleanTopic, essayType, essay: cleanEssay, wordCount: words } : null, wordCount: words };
}
