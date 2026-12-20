/**
 * Google Gemini integration — server side only.
 * The API key is read from process.env.GEMINI_API_KEY and never leaves the server.
 */

const DEFAULT_MODEL = 'gemini-2.5-flash';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 90_000;

/**
 * Resolve an environment setting by canonical name, tolerating the spelling
 * variants hosting dashboards produce (GEMINI_API_KEY, gemini_api_key,
 * Gemini-API-Key, ...). Hosting settings are case-sensitive and may contain
 * dashes, so an exact-name lookup alone can miss a correctly saved value.
 */
export function resolveEnvValue(name, env = process.env) {
  if (env[name]) return env[name];
  const wanted = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string' && value.trim() && key.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() === wanted) {
      return value;
    }
  }
  return '';
}

export function resolveGeminiApiKey(env = process.env) {
  return resolveEnvValue('GEMINI_API_KEY', env).trim();
}

export function resolveGeminiModel(env = process.env) {
  return resolveEnvValue('GEMINI_MODEL', env).trim() || DEFAULT_MODEL;
}

// Model discovered from the key's own ListModels response when the configured
// default is no longer served (e.g. retired model, or restricted key).
const MODEL_CACHE = new Map();

function isTextGeminiModel(name) {
  const n = String(name || '').toLowerCase();
  if (!n.startsWith('gemini')) return false;
  return !/(embedding|embed|aqa|imagen|veo|tts|audio|live|image|native|vision|robotics|computer-use|deep-research|nano|banana|customtools)/.test(n);
}

function modelScore(name) {
  const n = String(name || '').toLowerCase();
  let score = 0;
  if (n.includes('flash')) score += 40;
  else if (n.includes('pro')) score += 15;
  if (n.includes('latest')) score += 15;
  if (/preview|experimental|-exp\b|\bexp-/.test(n)) score -= 15;
  // Cheaper/lighter variants ("-lite", "nano", "tiny", "-mini") are worse for
  // scoring essays. Note: "mini" alone would match inside "gemini".
  if (/[-_\s](lite|nano|tiny|mini)\b/.test(n)) score -= 60;
  const version = n.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (version) score += Number(version[1]) * 20 + Number(version[2] || 0) * 2;
  return score;
}

export function pickBestModel(available, requested) {
  if (!Array.isArray(available) || available.length === 0) return null;
  if (requested && available.includes(requested)) return requested;
  return [...available].sort((a, b) => modelScore(b) - modelScore(a))[0] || null;
}

/**
 * Google's 404 body often points at the replacement model, e.g.
 * "Please update your code to use models/gemini-3.5-flash-lite ...".
 */
export function extractRecommendedModel(message) {
  const text = String(message || '');
  const withPrefix = text.match(/\buse\s+models\/([A-Za-z0-9][\w.-]*)/i);
  if (withPrefix) return withPrefix[1];
  const plain = text.match(/\buse\s+(?:the\s+)?(gemini[\w.-]*)/i);
  return plain ? plain[1] : null;
}

/**
 * Ordered list of models to try after `failed` returned 404. The API's own
 * recommendation goes first, then the best remaining models. `failed` is
 * always excluded: ListModels keeps listing retired models that refuse
 * generateContent for new keys.
 */
export function buildModelCandidates({ available = [], failed = null, recommended = null, limit = 6 } = {}) {
  const seen = new Set();
  const candidates = [];
  const push = (name) => {
    const value = String(name || '').replace(/^models\//, '').trim();
    if (!value || value === failed || seen.has(value) || !isTextGeminiModel(value)) return;
    seen.add(value);
    candidates.push(value);
  };
  push(recommended);
  [...new Set(available)]
    .filter((name) => name !== failed)
    .sort((a, b) => modelScore(b) - modelScore(a))
    .forEach(push);
  return candidates.slice(0, limit);
}

export function resolveActiveModel(apiKey = resolveGeminiApiKey()) {
  return (apiKey && MODEL_CACHE.get(apiKey)) || resolveGeminiModel();
}

export async function listAvailableModels({ apiKey, fetchImpl = fetch } = {}) {
  if (!apiKey) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetchImpl(`${ENDPOINT}?pageSize=200`, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: controller.signal,
    });
    if (!response.ok) {
      console.warn(`[gemini] ListModels returned HTTP ${response.status}`);
      return [];
    }
    const payload = await response.json().catch(() => null);
    const models = Array.isArray(payload?.models) ? payload.models : [];
    return models
      .filter((entry) => {
        const methods = entry?.supportedGenerationMethods || entry?.supportedActions;
        if (Array.isArray(methods) && methods.length > 0 && !methods.includes('generateContent')) return false;
        return true;
      })
      .map((entry) => String(entry?.name || '').replace(/^models\//, ''))
      .filter(isTextGeminiModel);
  } catch (error) {
    console.warn('[gemini] ListModels request failed:', error?.message || error);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export class GeminiError extends Error {
  constructor(message, { code = 'GEMINI_ERROR', status = 502, retryable = false } = {}) {
    super(message);
    this.name = 'GeminiError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

const stringArray = { type: 'ARRAY', items: { type: 'STRING' } };

const criterionSchema = (focus) => ({
  type: 'OBJECT',
  properties: {
    score: { type: 'INTEGER', description: `Score out of 20. ${focus}` },
    explanation: { type: 'STRING', description: 'Two or three sentences justifying the score, quoting evidence from the essay.' },
  },
  required: ['score', 'explanation'],
  propertyOrdering: ['score', 'explanation'],
});

export const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    overallEvaluation: { type: 'STRING', description: 'A short overall evaluation (3-5 sentences) tailored to this essay.' },
    criteria: {
      type: 'OBJECT',
      properties: {
        grammar: criterionSchema('Grammatical accuracy, verb tenses, articles/prepositions, sentence construction, subject-verb agreement, punctuation.'),
        vocabulary: criterionSchema('Vocabulary range, word choice, academic vocabulary, repetition, appropriate expressions.'),
        structure: criterionSchema('Introduction, thesis statement, body paragraphs, supporting arguments, conclusion, paragraph organisation.'),
        coherence: criterionSchema('Logical progression, linking words, paragraph transitions, connections between ideas, clarity.'),
        content: criterionSchema('Relevance to the assigned topic, development of ideas, quality of arguments, supporting examples, clarity of the main position.'),
      },
      required: ['grammar', 'vocabulary', 'structure', 'coherence', 'content'],
      propertyOrdering: ['grammar', 'vocabulary', 'structure', 'coherence', 'content'],
    },
    grammarCorrections: {
      type: 'ARRAY',
      description: 'Between 3 and 10 of the most important grammatical or mechanical errors. Copy the original sentence exactly from the essay.',
      items: {
        type: 'OBJECT',
        properties: {
          original: { type: 'STRING', description: 'The sentence exactly as written in the essay.' },
          corrected: { type: 'STRING', description: 'The corrected version of that sentence.' },
          explanation: { type: 'STRING', description: 'Why it is wrong and what rule applies.' },
          category: { type: 'STRING', description: 'Short label such as Tense, Articles, Agreement, Punctuation, Word form.' },
        },
        required: ['original', 'corrected', 'explanation', 'category'],
        propertyOrdering: ['original', 'corrected', 'explanation', 'category'],
      },
    },
    vocabularyAnalysis: {
      type: 'OBJECT',
      properties: {
        repeatedWords: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              word: { type: 'STRING' },
              count: { type: 'INTEGER' },
              alternatives: stringArray,
            },
            required: ['word', 'count', 'alternatives'],
            propertyOrdering: ['word', 'count', 'alternatives'],
          },
        },
        inappropriateExpressions: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              expression: { type: 'STRING', description: 'Expression copied from the essay.' },
              issue: { type: 'STRING', description: 'Why it is informal, vague or inappropriate for academic writing.' },
              alternative: { type: 'STRING', description: 'A better expression.' },
            },
            required: ['expression', 'issue', 'alternative'],
            propertyOrdering: ['expression', 'issue', 'alternative'],
          },
        },
        academicVocabulary: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              basicWord: { type: 'STRING', description: 'A basic word the student used.' },
              academicAlternatives: stringArray,
              example: { type: 'STRING', description: 'An example sentence from this essay rewritten with academic vocabulary.' },
            },
            required: ['basicWord', 'academicAlternatives', 'example'],
            propertyOrdering: ['basicWord', 'academicAlternatives', 'example'],
          },
        },
        summary: { type: 'STRING' },
      },
      required: ['repeatedWords', 'inappropriateExpressions', 'academicVocabulary', 'summary'],
      propertyOrdering: ['repeatedWords', 'inappropriateExpressions', 'academicVocabulary', 'summary'],
    },
    structureAnalysis: {
      type: 'OBJECT',
      properties: {
        introduction: { type: 'STRING' },
        thesisStatement: { type: 'STRING' },
        bodyParagraphs: { type: 'STRING' },
        conclusion: { type: 'STRING' },
        summary: { type: 'STRING' },
      },
      required: ['introduction', 'thesisStatement', 'bodyParagraphs', 'conclusion', 'summary'],
      propertyOrdering: ['introduction', 'thesisStatement', 'bodyParagraphs', 'conclusion', 'summary'],
    },
    coherenceAnalysis: {
      type: 'OBJECT',
      properties: {
        logicalOrganization: { type: 'STRING' },
        transitions: { type: 'STRING' },
        connections: { type: 'STRING' },
        summary: { type: 'STRING' },
      },
      required: ['logicalOrganization', 'transitions', 'connections', 'summary'],
      propertyOrdering: ['logicalOrganization', 'transitions', 'connections', 'summary'],
    },
    contentAnalysis: {
      type: 'OBJECT',
      properties: {
        relevance: { type: 'STRING' },
        argumentDevelopment: { type: 'STRING' },
        supportingExamples: { type: 'STRING' },
        summary: { type: 'STRING' },
      },
      required: ['relevance', 'argumentDevelopment', 'supportingExamples', 'summary'],
      propertyOrdering: ['relevance', 'argumentDevelopment', 'supportingExamples', 'summary'],
    },
    recommendations: {
      type: 'ARRAY',
      description: '3 to 5 specific, actionable recommendations addressing this student\u2019s actual weaknesses.',
      items: { type: 'STRING' },
    },
  },
  required: [
    'overallEvaluation',
    'criteria',
    'grammarCorrections',
    'vocabularyAnalysis',
    'structureAnalysis',
    'coherenceAnalysis',
    'contentAnalysis',
    'recommendations',
  ],
};

export function buildSystemInstruction() {
  return [
    'You are a strict but encouraging English for Academic Purposes examiner.',
    'You evaluate a single student essay against a 100-point rubric: 20 points each for Grammar, Vocabulary, Essay Structure, Coherence and Cohesion, and Content and Relevance.',
    'Rules:',
    '1. Judge the essay against the specific topic and essay type the student gives you. If the essay ignores the assigned topic or the conventions of the chosen essay type, reflect that in Content and Structure.',
    '2. Every comment must be grounded in the text actually submitted. Never use generic filler, and never claim the presence of words, sentences or arguments that do not appear in the essay.',
    '3. grammarCorrections.original must be an exact quotation from the essay. List the most important errors only (3-10). If the essay has no notable errors, return fewer items rather than inventing mistakes.',
    '4. repeatedWords.count must be the number of times that word or its simple inflection genuinely appears in the essay. Only list words repeated three or more times.',
    '5. academicVocabulary.basicWord must be a word the student actually used; example must rewrite one of the student\u2019s own sentences more academically.',
    '6. Scores must be integers from 0 to 20 for each criterion and consistent with the explanations. Be realistic: typical first-draft student writing earns 12-16 per criterion.',
    '7. recommendations must contain 3 to 5 specific actions tied to this essay, not general advice.',
    'Write all feedback in clear, formal English addressed to the student. Return JSON that matches the schema.',
  ].join('\n');
}

export function buildUserPrompt({ topic, essayType, essay, wordCount }) {
  return [
    `Essay topic (assigned question): ${topic}`,
    `Essay type: ${essayType}`,
    `Word count: ${wordCount}`,
    '',
    'Essay:',
    '"""',
    essay,
    '"""',
    '',
    'Evaluate this essay now and return only the structured JSON assessment.',
  ].join('\n');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Call Gemini generateContent with a JSON response schema.
 * @returns {Promise<{raw: object, model: string}>}
 */
export async function evaluateEssay(essayPayload, { apiKey = resolveGeminiApiKey(), model = resolveGeminiModel(), fetchImpl = fetch, skipDiscovery = false } = {}) {
  if (!apiKey) {
    throw new GeminiError('The AI evaluation service is not configured on this server. Add GEMINI_API_KEY to the environment.', {
      code: 'AI_NOT_CONFIGURED',
      status: 503,
    });
  }

  // Once a model has been discovered as available for this key, keep using it.
  if (!skipDiscovery && MODEL_CACHE.has(apiKey)) model = MODEL_CACHE.get(apiKey);

  const requestBody = {
    systemInstruction: { parts: [{ text: buildSystemInstruction() }] },
    contents: [{ role: 'user', parts: [{ text: buildUserPrompt(essayPayload) }] }],
    generationConfig: {
      temperature: 0.35,
      topP: 0.95,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetchImpl(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const apiMessage = payload?.error?.message || `HTTP ${response.status}`;
        if (response.status === 400 && /api key not valid/i.test(apiMessage)) {
          throw new GeminiError('The configured Gemini API key was rejected. Check the GEMINI_API_KEY value.', {
            code: 'AI_KEY_INVALID',
            status: 503,
          });
        }
        if (response.status === 401 || response.status === 403) {
          throw new GeminiError(`The AI service refused the request: ${apiMessage}`, { code: 'AI_AUTH', status: 503 });
        }
        if (response.status === 404) {
          console.warn(`[gemini] model "${model}" returned 404: ${apiMessage}`);
          if (!skipDiscovery) {
            const available = await listAvailableModels({ apiKey, fetchImpl });
            const recommended = extractRecommendedModel(apiMessage);
            const candidates = buildModelCandidates({ available, failed: model, recommended });
            console.log(`[gemini] "${model}" unavailable; trying: ${candidates.join(', ') || 'none'}`);
            MODEL_CACHE.delete(apiKey);
            for (const candidate of candidates) {
              try {
                const result = await evaluateEssay(essayPayload, { apiKey, model: candidate, fetchImpl, skipDiscovery: true });
                MODEL_CACHE.set(apiKey, candidate);
                console.log(`[gemini] using available model "${candidate}"`);
                return result;
              } catch (error) {
                if (error instanceof GeminiError && error.code === 'AI_MODEL') continue;
                throw error;
              }
            }
          }
          throw new GeminiError(`The AI model "${model}" is not available for this API key. Set GEMINI_MODEL to a model your key can use.`, { code: 'AI_MODEL', status: 502 });
        }
        if (response.status === 429) {
          lastError = new GeminiError('The AI service is rate limited or out of quota. Please try again in a minute.', {
            code: 'AI_RATE_LIMIT',
            status: 429,
            retryable: true,
          });
        } else if (response.status >= 500) {
          lastError = new GeminiError('The AI service is temporarily unavailable. Please try again shortly.', {
            code: 'AI_UNAVAILABLE',
            status: 502,
            retryable: true,
          });
        } else {
          throw new GeminiError(`The AI service returned an error: ${apiMessage}`, { code: 'AI_BAD_REQUEST', status: 502 });
        }
        if (!lastError.retryable || attempt === 1) throw lastError;
        await sleep(1200);
        continue;
      }

      const candidate = payload?.candidates?.[0];
      const finishReason = candidate?.finishReason;
      if (finishReason && !['STOP', 'MAX_TOKENS'].includes(finishReason)) {
        throw new GeminiError(
          finishReason === 'SAFETY'
            ? 'The essay could not be evaluated because the content was blocked by safety filters.'
            : `The AI response stopped unexpectedly (${finishReason}). Please try again.`,
          { code: 'AI_BLOCKED', status: 422 }
        );
      }

      const parts = candidate?.content?.parts || [];
      const rawText = parts.map((part) => part?.text || '').join('').trim();
      if (!rawText) {
        throw new GeminiError('The AI service returned an empty response. Please try again.', { code: 'AI_EMPTY', status: 502 });
      }

      let parsed;
      try {
        parsed = JSON.parse(stripCodeFence(rawText));
      } catch {
        throw new GeminiError('The AI response could not be read as structured assessment data. Please try again.', {
          code: 'AI_UNPARSEABLE',
          status: 502,
        });
      }

      return { raw: parsed, model: payload?.modelVersion || model };
    } catch (error) {
      if (error instanceof GeminiError) throw error;
      if (error?.name === 'AbortError') {
        lastError = new GeminiError('The AI evaluation timed out. Please try again.', { code: 'AI_TIMEOUT', status: 504, retryable: true });
      } else {
        lastError = new GeminiError('Could not reach the AI service. Please check the connection and try again.', {
          code: 'AI_NETWORK',
          status: 502,
          retryable: true,
        });
      }
      if (attempt === 1) throw lastError;
      await sleep(800);
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new GeminiError('Unknown AI error', { code: 'AI_UNKNOWN' });
}

export function stripCodeFence(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed.startsWith('```')) return trimmed;
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim();
}
