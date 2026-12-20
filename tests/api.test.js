import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { createApp } from '../server/index.js';
import { GeminiError } from '../server/gemini.js';

const ESSAY = 'Smartphones have changed the way students learn in secondary schools across the world. '.repeat(6).trim();

async function withServer(evaluate, fn) {
  const app = createApp({ evaluate, distDir: path.join(os.tmpdir(), 'no-dist-here') });
  const server = await new Promise((resolve) => {
    // Bind like production does (all interfaces); the test client still dials loopback.
    const s = app.listen(0, '0.0.0.0', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const goodRaw = {
  overallEvaluation: 'A clear draft with a steady argument.',
  criteria: {
    grammar: { score: 16, explanation: 'Minor tense slips.' },
    vocabulary: { score: 15, explanation: 'Adequate academic range.' },
    structure: { score: 17, explanation: 'Clear introduction and thesis.' },
    coherence: { score: 14, explanation: 'Transitions are limited.' },
    content: { score: 16, explanation: 'Relevant examples used.' },
  },
  grammarCorrections: [
    { original: 'students has phones', corrected: 'students have phones', explanation: 'Plural subject needs "have".', category: 'Agreement' },
  ],
  vocabularyAnalysis: {
    repeatedWords: [{ word: 'important', count: 4, alternatives: ['significant', 'crucial'] }],
    inappropriateExpressions: [{ expression: 'a lot of', issue: 'Too informal.', alternative: 'numerous' }],
    academicVocabulary: [{ basicWord: 'big', academicAlternatives: ['substantial'], example: 'A substantial number of students…' }],
    summary: 'Vocabulary is adequate.',
  },
  structureAnalysis: { introduction: 'Introduces the issue.', thesisStatement: 'Present and arguable.', bodyParagraphs: 'Two developed paragraphs.', conclusion: 'Summarises well.', summary: 'Sound structure.' },
  coherenceAnalysis: { logicalOrganization: 'Ideas progress logically.', transitions: 'Few linking words.', connections: 'Ideas relate to the thesis.', summary: 'Reasonably coherent.' },
  contentAnalysis: { relevance: 'Answers the question.', argumentDevelopment: 'Arguments are developed.', supportingExamples: 'One example given.', summary: 'Relevant content.' },
  recommendations: ['Add linking words.', 'Vary repeated vocabulary.', 'Correct subject-verb agreement.'],
};

test('GET /api/health reports configuration state without exposing secrets', async () => {
  await withServer(async () => ({ raw: goodRaw, model: 'gemini-2.5-flash' }), async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.maxScore, 100);
    assert.equal(body.essayTypes.length, 6);
    assert.equal(body.criteria.length, 5);
    assert.equal(typeof body.aiConfigured, 'boolean');
    // The response may expose a boolean flag and model name, never the credential itself.
    assert.equal(body.apiKey, undefined);
    assert.equal(body.geminiApiKey, undefined);
    const serialised = JSON.stringify(body);
    const configuredKey = process.env.GEMINI_API_KEY;
    assert.ok(!/api[-_]?key/i.test(serialised.replace(/"key"/g, '')), 'no API key field should be serialised');
    if (configuredKey) assert.ok(!serialised.includes(configuredKey));
  });
});

test('POST /api/check-essay validates input and reports field errors', async () => {
  let called = false;
  await withServer(
    async () => {
      called = true;
      return { raw: goodRaw, model: 'gemini-2.5-flash' };
    },
    async (base) => {
      const res = await fetch(`${base}/api/check-essay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: '', essayType: 'Poem', essay: 'Tiny.' }),
      });
      assert.equal(res.status, 422);
      const body = await res.json();
      assert.equal(body.error.code, 'VALIDATION_ERROR');
      assert.ok(body.error.fields.topic && body.error.fields.essayType && body.error.fields.essay);
      assert.equal(called, false, 'AI must not be called for invalid input');
    }
  );
});

test('POST /api/check-essay returns a 100-point assessment built from the submitted essay', async () => {
  const received = [];
  await withServer(
    async (payload) => {
      received.push(payload);
      return { raw: goodRaw, model: 'gemini-2.5-flash-001' };
    },
    async (base) => {
      const res = await fetch(`${base}/api/check-essay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Should schools ban phones?', essayType: 'Argumentative Essay', essay: ESSAY }),
      });
      assert.equal(res.status, 200);
      const { result } = await res.json();

      assert.equal(received.length, 1);
      assert.equal(received[0].topic, 'Should schools ban phones?');
      assert.equal(received[0].essayType, 'Argumentative Essay');
      assert.equal(received[0].essay, ESSAY);
      assert.ok(received[0].wordCount > 25);

      assert.equal(result.total, 78);
      assert.equal(result.maxTotal, 100);
      assert.equal(result.level, 'Good');
      assert.equal(result.criteria.length, 5);
      assert.equal(result.criteria.reduce((s, c) => s + c.score, 0), 78);
      assert.equal(result.grammarCorrections[0].corrected, 'students have phones');
      assert.equal(result.recommendations.length, 3);
      assert.ok(result.id);

      // The stored result is retrievable for refresh / print.
      const again = await fetch(`${base}/api/results/${result.id}`);
      assert.equal(again.status, 200);
      const stored = await again.json();
      assert.equal(stored.result.total, 78);
      assert.equal(stored.result.meta.topic, 'Should schools ban phones?');
    }
  );
});

test('POST /api/check-essay blocks duplicate submissions and reuses one AI call', async () => {
  let calls = 0;
  await withServer(
    async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 60));
      return { raw: goodRaw, model: 'gemini-2.5-flash' };
    },
    async (base) => {
      const payload = { topic: 'Should schools ban phones?', essayType: 'Argumentative Essay', essay: ESSAY };
      const send = () =>
        fetch(`${base}/api/check-essay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const [a, b] = await Promise.all([send(), send()]);
      assert.equal(a.status, 200);
      assert.equal(b.status, 200);
      const [ra, rb] = await Promise.all([a.json(), b.json()]);
      assert.equal(calls, 1, 'identical concurrent submissions share one evaluation');
      assert.equal(ra.result.id, rb.result.id);
      assert.equal(ra.result.total, rb.result.total);
    }
  );
});

test('POST /api/check-essay maps AI failures to clear, non-leaking errors', async () => {
  await withServer(
    async () => {
      throw new GeminiError('The AI evaluation service is not configured on this server. Add GEMINI_API_KEY to the environment.', {
        code: 'AI_NOT_CONFIGURED',
        status: 503,
      });
    },
    async (base) => {
      const res = await fetch(`${base}/api/check-essay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: 'Should schools ban phones?', essayType: 'Argumentative Essay', essay: ESSAY }),
      });
      assert.equal(res.status, 503);
      const body = await res.json();
      assert.equal(body.error.code, 'AI_NOT_CONFIGURED');
      assert.match(body.error.message, /GEMINI_API_KEY/);
    }
  );
});

test('unknown results and unknown API routes return JSON 404s', async () => {
  await withServer(async () => ({ raw: goodRaw, model: 'm' }), async (base) => {
    const missing = await fetch(`${base}/api/results/does-not-exist`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, 'NOT_FOUND');

    const api404 = await fetch(`${base}/api/nope`);
    assert.equal(api404.status, 404);
    assert.equal((await api404.json()).error.code, 'NOT_FOUND');
  });
});
