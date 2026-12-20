# EssayCheck AI

**Your Personal AI-Powered English Essay Evaluator.**

Improve your English writing with intelligent feedback. Submit your essay, discover mistakes, receive detailed
corrections, and improve your academic writing skills.

## What it does

- **Homepage** — title, subtitle, description, three feature cards (Grammar Analysis, Vocabulary Assessment,
  Academic Writing Evaluation), the 100-point rubric and a prominent **Start Checking** button.
- **Essay submission** — Essay Topic field, Essay Type dropdown (Argumentative, Descriptive, Narrative, Expository,
  Opinion, Compare and Contrast), large essay textarea, live word counter, draft auto-save, client + server
  validation and duplicate-submission prevention.
- **AI evaluation** — every essay is sent to **Google Gemini** from the server and scored against a 100-point
  rubric: Grammar (20), Vocabulary (20), Essay Structure (20), Coherence and Cohesion (20),
  Content and Relevance (20).
- **Results dashboard** — overall score ring, performance level, general evaluation, per-criterion scores with
  progress bars, sentence-level grammar corrections, vocabulary analysis (repeated words, inappropriate
  expressions, academic upgrades), structure/coherence/content analysis, 3–5 personalised recommendations,
  **Check Another Essay** and **Print Results** (print dialog → save as PDF).

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Server-side Google Gemini API key (Google AI Studio). Never sent to the browser. Spelling variants such as `Gemini-API-Key` or `gemini_api_key` are also accepted, because hosted Settings are case-sensitive and allow dashes. |
| `GEMINI_MODEL` | no | Overrides the model, defaults to `gemini-2.5-flash`. |
| `PORT` | no | Server port, defaults to `3000`. |

Without `GEMINI_API_KEY` the site still loads and validates submissions, and returns a clear
"AI evaluation is not configured" message (HTTP 503) instead of scoring.

## Stack

- Node.js (ESM) + Express 5 serving the API and the built client on `0.0.0.0:$PORT`.
- React 19 + React Router 7, bundled with Vite.
- Plain CSS design system (white background, navy + light-blue accents, rounded cards/buttons, responsive).

## Project layout

```
server/
  index.js       Express app factory `createApp({ evaluate, distDir })`, routes, dedupe, rate limiting
  validation.js  Submission validation, essay types, word counting
  scoring.js     Rubric definition, score clamping, assessment normalisation, performance levels
  gemini.js      Gemini generateContent client with JSON response schema + error mapping
src/
  pages/         HomePage, CheckPage (form), ResultsPage, NotFoundPage
  components/    Icons, ScoreRing
  lib/           api.js (fetch helpers), validation.js (mirrors server rules)
  styles.css     Design system, responsive + print styles
tests/
  scoring.test.js  Unit tests: validation, scoring, Gemini request/response handling
  api.test.js      Endpoint tests: /api/health, /api/check-essay, dedupe, error mapping, /api/results/:id
  preview-server.js  Local UI harness that runs the real app with a deterministic mock evaluator
```

## API

- `GET /api/health` — service status, whether AI is configured, rubric and essay types.
- `POST /api/check-essay` — body `{ topic, essayType, essay }`; returns `{ result }` (validated 422 errors,
  deduplicated identical concurrent submissions, rate limited per client).
- `GET /api/results/:id` — retrieves a stored assessment (kept in memory for the process lifetime).

Scores are always computed server-side from the five criteria (each clamped 0–20), so the reported total out of
100 matches the breakdown. The AI supplies evidence and marks; it cannot inflate the total independently.

## Local development

```bash
npm install
npm run build      # builds the client into dist/
npm test           # node --test tests/
npm start          # serves dist/ + API on http://0.0.0.0:3000
```

For UI work without an API key:

```bash
npm run build
node tests/preview-server.js   # http://127.0.0.1:3100 with a mock evaluator
```

For hot-reload client development run `npm run dev` (Vite on 5173, proxying `/api` to port 3000) alongside
`npm start`.
