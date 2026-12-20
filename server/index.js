import express from 'express';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ESSAY_TYPES, validateSubmission, submissionKey } from './validation.js';
import { CRITERIA, normalizeAnalysis } from './scoring.js';
import { evaluateEssay, GeminiError, resolveGeminiApiKey, resolveGeminiModel } from './gemini.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

export function createApp({ evaluate = evaluateEssay, distDir = DIST } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  // ---- in-memory stores (single instance, short lived by design) ----
  const results = new Map(); // id -> { result, createdAt }
  const RESULT_TTL_MS = 6 * 60 * 60 * 1000;
  const MAX_RESULTS = 300;
  const inFlight = new Map(); // submissionKey -> { at, promise }
  const DEDUPE_WINDOW_MS = 90_000;
  const recentKeys = new Map(); // submissionKey -> { at, id }

  function pruneResults() {
    const now = Date.now();
    for (const [id, entry] of results) {
      if (now - entry.createdAt > RESULT_TTL_MS) results.delete(id);
    }
    while (results.size > MAX_RESULTS) {
      const oldest = results.keys().next().value;
      results.delete(oldest);
    }
  }

  // ---- lightweight per-IP rate limit ----
  const hits = new Map();
  const WINDOW_MS = 10 * 60 * 1000;
  const MAX_PER_WINDOW = 25;
  app.use('/api/check-essay', (req, res, next) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = hits.get(ip) || { count: 0, resetAt: now + WINDOW_MS };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + WINDOW_MS;
    }
    entry.count += 1;
    hits.set(ip, entry);
    if (entry.count > MAX_PER_WINDOW) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many essays checked from this connection. Please wait a few minutes and try again.' },
      });
    }
    return next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      rev: 'rev-32-diag',
      aiConfigured: Boolean(resolveGeminiApiKey()),
      model: resolveGeminiModel(),
      essayTypes: ESSAY_TYPES,
      criteria: CRITERIA,
      maxScore: 100,
    });
  });

  app.get('/api/config', (_req, res) => {
    res.json({ essayTypes: ESSAY_TYPES, criteria: CRITERIA, maxScore: 100 });
  });

  app.get('/api/results/:id', (req, res) => {
    const entry = results.get(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'That assessment is no longer available. Please submit the essay again.' } });
    }
    return res.json({ result: entry.result });
  });

  app.post('/api/check-essay', async (req, res) => {
    const check = validateSubmission(req.body);
    if (!check.ok) {
      return res.status(422).json({
        error: { code: 'VALIDATION_ERROR', message: 'Please correct the highlighted fields and try again.', fields: check.errors },
      });
    }

    const { topic, essayType, essay, wordCount } = check.value;
    const key = crypto.createHash('sha256').update(submissionKey(topic, essayType, essay)).digest('hex');
    const now = Date.now();
    console.log(`[check-essay] received words=${wordCount} type=${essayType}`);

    // Duplicate submission prevention: reuse the in-flight promise or a recent identical result.
    const pending = inFlight.get(key);
    if (pending && now - pending.at < DEDUPE_WINDOW_MS) {
      try {
        const shared = await pending.promise;
        return res.json({ result: shared, deduplicated: true });
      } catch (error) {
        // fall through and retry fresh below
      }
    }
    const recent = recentKeys.get(key);
    if (recent && now - recent.at < DEDUPE_WINDOW_MS && results.has(recent.id)) {
      return res.json({ result: results.get(recent.id).result, deduplicated: true });
    }

    const task = (async () => {
      console.log('[check-essay] calling Gemini');
      const { raw, model } = await evaluate({ topic, essayType, essay, wordCount });
      console.log(`[check-essay] Gemini returned model=${model}`);
      const result = normalizeAnalysis(raw, {
        topic,
        essayType,
        wordCount,
        model,
        evaluatedAt: new Date().toISOString(),
      });
      const id = crypto.randomUUID();
      pruneResults();
      results.set(id, { result: { ...result, id }, createdAt: Date.now() });
      recentKeys.set(key, { at: Date.now(), id });
      if (recentKeys.size > 200) recentKeys.delete(recentKeys.keys().next().value);
      return { ...result, id };
    })();

    inFlight.set(key, { at: now, promise: task });
    try {
      const result = await task;
      return res.json({ result });
    } catch (error) {
      if (error instanceof GeminiError) {
        console.error(`[check-essay] Gemini error code=${error.code} status=${error.status} message=${error.message}`);
        return res.status(error.status || 502).json({ error: { code: error.code, message: error.message } });
      }
      console.error('[check-essay] unexpected error:', error);
      return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong while evaluating your essay. Please try again.' } });
    } finally {
      inFlight.delete(key);
      console.log(`[check-essay] request finished sent=${res.headersSent} ended=${res.writableEnded}`);
    }
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API endpoint not found.' } });
  });

  if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders(res, filePath) {
          if (/assets\//.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          else res.setHeader('Cache-Control', 'no-cache');
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.use((_req, res) => {
      res
        .status(503)
        .type('text/plain')
        .send('The EssayCheck AI client has not been built yet. Run "npm run build" and restart the server.');
    });
  }

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  process.on('unhandledRejection', (reason) => console.error('[process] unhandledRejection', reason));
  process.on('uncaughtException', (error) => console.error('[process] uncaughtException', error));
  const port = Number(process.env.PORT) || 3000;
  const app = createApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`EssayCheck AI server listening on http://0.0.0.0:${port}`);
    if (!resolveGeminiApiKey()) {
      console.warn('GEMINI_API_KEY is not set — /api/check-essay will return 503 until it is configured.');
    }
  });
}
