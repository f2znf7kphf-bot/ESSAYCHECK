import test from 'node:test';
import assert from 'node:assert/strict';
import { countWords, validateSubmission, ESSAY_TYPES, LIMITS } from '../server/validation.js';
import { CRITERIA, MAX_TOTAL, clampScore, normalizeAnalysis, performanceLevel } from '../server/scoring.js';
import { stripCodeFence, RESPONSE_SCHEMA, buildUserPrompt, evaluateEssay, GeminiError, resolveGeminiApiKey, resolveGeminiModel, resolveEnvValue, pickBestModel, listAvailableModels, extractRecommendedModel, buildModelCandidates } from '../server/gemini.js';

const ESSAY = 'Smartphones have changed the way students learn in secondary schools across the world. '.repeat(6).trim();

test('countWords ignores extra whitespace', () => {
  assert.equal(countWords('  one   two\nthree\tfour '), 4);
  assert.equal(countWords(''), 0);
  assert.equal(countWords(undefined), 0);
});

test('validateSubmission rejects missing fields and short essays', () => {
  const empty = validateSubmission({});
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.topic);
  assert.ok(empty.errors.essayType);
  assert.ok(empty.errors.essay);

  const short = validateSubmission({ topic: 'Smartphone ban', essayType: ESSAY_TYPES[0], essay: 'This is too short.' });
  assert.equal(short.ok, false);
  assert.match(short.errors.essay, /at least/);
});

test('validateSubmission rejects unknown essay types', () => {
  const result = validateSubmission({ topic: 'Smartphone ban', essayType: 'Haiku', essay: ESSAY });
  assert.equal(result.ok, false);
  assert.ok(result.errors.essayType);
  assert.equal(ESSAY_TYPES.length, 6);
});

test('validateSubmission accepts a valid essay and returns normalised values', () => {
  const result = validateSubmission({ topic: '  Should schools ban phones?  ', essayType: ESSAY_TYPES[5], essay: `  ${ESSAY}\r\n` });
  assert.equal(result.ok, true);
  assert.equal(result.value.topic, 'Should schools ban phones?');
  assert.equal(result.value.essayType, ESSAY_TYPES[5]);
  assert.equal(result.value.wordCount, countWords(ESSAY));
  assert.ok(result.value.wordCount >= LIMITS.essayMinWords);
});

test('validateSubmission rejects essays that are too long', () => {
  const huge = Array.from({ length: LIMITS.essayMaxWords + 5 }, () => 'word').join(' ');
  const result = validateSubmission({ topic: 'Topic here', essayType: ESSAY_TYPES[1], essay: huge });
  assert.equal(result.ok, false);
  assert.match(result.errors.essay, /too long/);
});

test('rubric totals 100 points across five criteria of 20', () => {
  assert.equal(CRITERIA.length, 5);
  assert.equal(MAX_TOTAL, 100);
  for (const c of CRITERIA) assert.equal(c.max, 20);
});

test('clampScore bounds and rounds values', () => {
  assert.equal(clampScore(25), 20);
  assert.equal(clampScore(-4), 0);
  assert.equal(clampScore('14.6'), 15);
  assert.equal(clampScore(undefined), 0);
});

test('performanceLevel maps totals to bands', () => {
  assert.equal(performanceLevel(100).label, 'Excellent');
  assert.equal(performanceLevel(85).label, 'Very Good');
  assert.equal(performanceLevel(72).label, 'Good');
  assert.equal(performanceLevel(64).label, 'Satisfactory');
  assert.equal(performanceLevel(55).label, 'Developing');
  assert.equal(performanceLevel(20).label, 'Needs Significant Improvement');
});

test('normalizeAnalysis computes the total from the five criteria, ignoring a bogus AI total', () => {
  const raw = {
    total: 99,
    overallEvaluation: 'Solid draft with clear organisation.',
    criteria: {
      grammar: { score: 14, explanation: 'Tense slips in body paragraph two.' },
      vocabulary: { score: 18, explanation: 'Good range; "very important" repeated.' },
      structure: { score: 15, explanation: 'Clear thesis, weak conclusion.' },
      coherence: { score: 12, explanation: 'Missing transitions between paragraphs.' },
      content: { score: 17, explanation: 'Stays on topic with relevant examples.' },
    },
    grammarCorrections: [{ original: 'students has phones', corrected: 'students have phones', explanation: 'Plural subject.', category: 'Agreement' }],
    vocabularyAnalysis: { repeatedWords: [{ word: 'important', count: 5, alternatives: ['significant', 'crucial'] }], inappropriateExpressions: [], academicVocabulary: [], summary: 'Range is adequate.' },
    structureAnalysis: { introduction: 'Names the issue.', thesisStatement: 'Takes a position.', bodyParagraphs: 'Two arguments.', conclusion: 'Brief.', summary: 'Fine' },
    coherenceAnalysis: { logicalOrganization: 'Ordered.', transitions: 'Few.', connections: 'Some.', summary: 'Ok' },
    contentAnalysis: { relevance: 'On topic.', argumentDevelopment: 'Developed.', supportingExamples: 'One example.', summary: 'Ok' },
    recommendations: ['Use transitions.', 'Add evidence.', 'Vary verbs.', 'Check agreement.', 'Expand the conclusion.', 'Extra sixth one.'],
  };

  const result = normalizeAnalysis(raw, { topic: 'Phones', essayType: 'Argumentative Essay', wordCount: 78, model: 'gemini-2.5-flash' });

  assert.equal(result.total, 76);
  assert.equal(result.total, result.criteria.reduce((sum, c) => sum + c.score, 0));
  assert.equal(result.maxTotal, 100);
  assert.equal(result.level, 'Good');
  assert.equal(result.recommendations.length, 5);
  assert.equal(result.criteria.length, 5);
  assert.equal(result.grammarCorrections.length, 1);
  assert.equal(result.vocabularyAnalysis.repeatedWords[0].alternatives.length, 2);
  assert.equal(result.meta.wordCount, 78);
});

test('normalizeAnalysis clamps out-of-range criteria and pads missing recommendations', () => {
  const raw = {
    criteria: { grammar: { score: 40, explanation: 'x' }, vocabulary: { score: -3 } },
    recommendations: ['Only one.'],
  };
  const result = normalizeAnalysis(raw);
  const byKey = Object.fromEntries(result.criteria.map((c) => [c.key, c.score]));
  assert.equal(byKey.grammar, 20);
  assert.equal(byKey.vocabulary, 0);
  assert.equal(byKey.structure, 0);
  assert.equal(result.total, 20);
  assert.ok(result.recommendations.length >= 3 && result.recommendations.length <= 5);
  assert.deepEqual(result.grammarCorrections, []);
  assert.equal(typeof result.structureAnalysis.introduction, 'string');
});

test('stripCodeFence removes markdown fences and prompt includes topic and type', () => {
  assert.equal(stripCodeFence('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(stripCodeFence('{"a":1}'), '{"a":1}');

  const prompt = buildUserPrompt({ topic: 'Ban phones?', essayType: 'Opinion Essay', essay: 'Text here.', wordCount: 2 });
  assert.match(prompt, /Ban phones\?/);
  assert.match(prompt, /Opinion Essay/);
  assert.match(prompt, /Text here\./);
});

test('RESPONSE_SCHEMA requires the full assessment structure', () => {
  for (const key of ['criteria', 'grammarCorrections', 'vocabularyAnalysis', 'structureAnalysis', 'coherenceAnalysis', 'contentAnalysis', 'recommendations']) {
    assert.ok(RESPONSE_SCHEMA.required.includes(key), `schema should require ${key}`);
  }
  assert.deepEqual(Object.keys(RESPONSE_SCHEMA.properties.criteria.properties).sort(), ['coherence', 'content', 'grammar', 'structure', 'vocabulary']);
});

test('evaluateEssay calls the Gemini REST endpoint with the server key and parses structured output', async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        modelVersion: 'gemini-2.5-flash-001',
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"overallEvaluation":"ok","criteria":{}}' }] } }],
      }),
    };
  };

  const { raw, model } = await evaluateEssay(
    { topic: 'Ban phones?', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 },
    { apiKey: 'test-key-123', model: 'gemini-2.5-flash', fetchImpl: fakeFetch }
  );

  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-2\.5-flash:generateContent$/);
  assert.equal(calls[0].options.headers['x-goog-api-key'], 'test-key-123');
  assert.ok(!calls[0].url.includes('test-key-123'), 'API key must never appear in the URL');
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.ok(body.generationConfig.responseSchema);
  assert.ok(body.systemInstruction.parts[0].text.includes('20 points'));
  assert.equal(raw.overallEvaluation, 'ok');
  assert.equal(model, 'gemini-2.5-flash-001');
});

test('evaluateEssay surfaces a clear error when the API key is missing', async () => {
  await assert.rejects(
    () => evaluateEssay({ topic: 't', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 }, { apiKey: '', fetchImpl: async () => assert.fail('should not fetch') }),
    (error) => error instanceof GeminiError && error.code === 'AI_NOT_CONFIGURED' && error.status === 503
  );
});

test('evaluateEssay maps 429 and invalid-key responses to helpful errors', async () => {
  const rateLimited = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'Quota exceeded' } }) });
  await assert.rejects(
    () => evaluateEssay({ topic: 't', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 }, { apiKey: 'k', fetchImpl: rateLimited }),
    (error) => error.code === 'AI_RATE_LIMIT' && error.status === 429
  );

  const badKey = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid. Please pass a valid API key.' } }) });
  await assert.rejects(
    () => evaluateEssay({ topic: 't', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 }, { apiKey: 'k', fetchImpl: badKey }),
    (error) => error.code === 'AI_KEY_INVALID' && error.status === 503
  );
});

test('evaluateEssay reports blocked or unparseable responses', async () => {
  const blocked = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'SAFETY' }] }) });
  await assert.rejects(
    () => evaluateEssay({ topic: 't', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 }, { apiKey: 'k', fetchImpl: blocked }),
    (error) => error.code === 'AI_BLOCKED'
  );

  const garbage = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'not json' }] } }] }) });
  await assert.rejects(
    () => evaluateEssay({ topic: 't', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 }, { apiKey: 'k', fetchImpl: garbage }),
    (error) => error.code === 'AI_UNPARSEABLE'
  );
});

test('credential lookup accepts hosting spelling variants of GEMINI_API_KEY', () => {
  assert.equal(resolveEnvValue('GEMINI_API_KEY', { GEMINI_API_KEY: 'exact' }), 'exact');
  assert.equal(resolveEnvValue('GEMINI_API_KEY', { 'Gemini-API-Key': 'dashed' }), 'dashed');
  assert.equal(resolveEnvValue('GEMINI_API_KEY', { gemini_api_key: 'lower' }), 'lower');
  assert.equal(resolveEnvValue('GEMINI_API_KEY', { GEMINI_API_KEY: '', 'Gemini-API-Key': 'fallback' }), 'fallback');
  assert.equal(resolveEnvValue('GEMINI_API_KEY', { OTHER_SECRET: 'nope' }), '');
  assert.equal(resolveEnvValue('GEMINI_API_KEY', { 'Gemini-API-Key': '   ' }), '');

  assert.equal(resolveGeminiApiKey({ 'Gemini-API-Key': ' abc123 ' }), 'abc123');
  assert.equal(resolveGeminiApiKey({}), '');
  assert.equal(resolveGeminiModel({}), 'gemini-2.5-flash');
  assert.equal(resolveGeminiModel({ 'Gemini-Model': 'gemini-2.5-pro' }), 'gemini-2.5-pro');
});

test('pickBestModel prefers a current flash model and honours an available request', () => {
  const available = ['gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-3-flash-preview', 'gemini-3-flash', 'gemini-2.5-flash-lite', 'gemini-embedding-001'];
  assert.equal(pickBestModel(available, 'gemini-2.5-flash'), 'gemini-3-flash');
  assert.equal(pickBestModel(available, 'gemini-2.5-pro'), 'gemini-2.5-pro');
  assert.equal(pickBestModel([], 'gemini-2.5-flash'), null);
  assert.equal(pickBestModel(['gemini-2.5-flash-lite'], 'gemini-2.5-flash'), 'gemini-2.5-flash-lite');
});

test('listAvailableModels filters out non-text models and records failures as empty', async () => {
  const fakeFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      models: [
        { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
      ],
    }),
  });
  const listed = await listAvailableModels({ apiKey: 'k', fetchImpl: fakeFetch });
  assert.deepEqual(listed, ['gemini-3-flash', 'gemini-2.5-flash']);
  const failed = await listAvailableModels({ apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 403 }) });
  assert.deepEqual(failed, []);
});

test('evaluateEssay falls back to an available model when the default returns 404', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('pageSize=200')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ models: [
          { name: 'models/gemini-3-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-pro', supportedGenerationMethods: ['generateContent'] },
        ] }),
      };
    }
    if (url.includes('gemini-2.5-flash:generateContent')) {
      return { ok: false, status: 404, json: async () => ({ error: { message: 'models/gemini-2.5-flash is not found for API version v1beta' } }) };
    }
    if (url.includes('gemini-3-flash:generateContent')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          modelVersion: 'gemini-3-flash-001',
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"overallEvaluation":"fallback ok","criteria":{}}' }] } }],
        }),
      };
    }
    throw new Error(`unexpected URL ${url}`);
  };

  const { raw, model } = await evaluateEssay(
    { topic: 'Ban phones?', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 },
    { apiKey: 'fallback-key-test', model: 'gemini-2.5-flash', fetchImpl: fakeFetch }
  );

  assert.equal(raw.overallEvaluation, 'fallback ok');
  assert.equal(model, 'gemini-3-flash-001');
  assert.equal(calls.length, 3);
  assert.ok(calls[1].includes('pageSize=200'), 'second call lists models');
  assert.ok(calls[2].includes('/gemini-3-flash:generateContent'));
});

test('buildModelCandidates excludes the failed model and tries the API recommendation first', async () => {
  assert.equal(
    extractRecommendedModel('models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features.'),
    'gemini-3.5-flash-lite'
  );
  assert.equal(extractRecommendedModel('models/gemini-2.5-flash is not found for API version v1beta'), null);

  const candidates = buildModelCandidates({
    available: ['gemini-2.5-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-nano-banana-2.1'],
    failed: 'gemini-2.5-flash',
    recommended: 'gemini-3.5-flash-lite',
  });
  assert.equal(candidates[0], 'gemini-3.5-flash-lite');
  assert.ok(!candidates.includes('gemini-2.5-flash'), 'retired model is never retried');
  assert.ok(!candidates.includes('gemini-nano-banana-2.1'));

  // A 404 listing the failed model still triggers a switch to the recommended one.
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url.includes('pageSize=200')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ models: [
          { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3-flash-preview', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
        ] }),
      };
    }
    if (url.includes('gemini-2.5-flash:generateContent')) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features.' } }),
      };
    }
    if (url.includes('gemini-3.5-flash-lite:generateContent')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          modelVersion: 'gemini-3.5-flash-lite',
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"overallEvaluation":"recommended ok","criteria":{}}' }] } }],
        }),
      };
    }
    throw new Error(`unexpected URL ${url}`);
  };

  const { raw, model } = await evaluateEssay(
    { topic: 'Ban phones?', essayType: 'Opinion Essay', essay: ESSAY, wordCount: 60 },
    { apiKey: 'recommendation-key-test', model: 'gemini-2.5-flash', fetchImpl: fakeFetch }
  );
  assert.equal(raw.overallEvaluation, 'recommended ok');
  assert.equal(model, 'gemini-3.5-flash-lite');
  assert.equal(calls.length, 3, 'one failed call, one ListModels call, one successful call');
  assert.ok(calls[2].includes('/gemini-3.5-flash-lite:generateContent'));
});
