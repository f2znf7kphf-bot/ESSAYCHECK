import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertIcon, ArrowIcon, CheckIcon, SparkIcon } from '../components/Icons.jsx';
import { submitEssay, fetchHealth } from '../lib/api.js';
import { ESSAY_TYPES, LIMITS, countWords, validate } from '../lib/validation.js';

const DRAFT_KEY = 'essaycheck:draft';
const LAST_RESULT_KEY = 'essaycheck:last-result';

const LOADING_STEPS = [
  'Reading your essay and the assigned topic…',
  'Analysing grammar, tense and punctuation…',
  'Measuring vocabulary range and repetition…',
  'Reviewing structure, thesis and paragraphs…',
  'Checking coherence and logical flow…',
  'Scoring content and relevance to the question…',
  'Preparing your personalised recommendations…',
];

function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return { topic: '', essayType: '', essay: '' };
    const parsed = JSON.parse(raw);
    return {
      topic: typeof parsed.topic === 'string' ? parsed.topic : '',
      essayType: ESSAY_TYPES.includes(parsed.essayType) ? parsed.essayType : '',
      essay: typeof parsed.essay === 'string' ? parsed.essay : '',
    };
  } catch {
    return { topic: '', essayType: '', essay: '' };
  }
}

export default function CheckPage() {
  const navigate = useNavigate();
  const draft = useMemo(loadDraft, []);
  const [topic, setTopic] = useState(draft.topic);
  const [essayType, setEssayType] = useState(draft.essayType);
  const [essay, setEssay] = useState(draft.essay);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [aiConfigured, setAiConfigured] = useState(true);
  const submittingRef = useRef(false);
  const abortRef = useRef(null);
  const topicRef = useRef(null);
  const typeRef = useRef(null);
  const essayRef = useRef(null);
  const aliveRef = useRef(true);

  const wordCount = countWords(essay);
  const charCount = essay.trim().length;

  useEffect(() => {
    aliveRef.current = true;
    fetchHealth().then((health) => {
      if (aliveRef.current && health) setAiConfigured(Boolean(health.aiConfigured));
    });
    return () => {
      aliveRef.current = false;
      if (abortRef.current) abortRef.current.abort();
    };
  }, []);

  // Keep a local draft so students do not lose their essay by accident.
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ topic, essayType, essay }));
      } catch {
        /* storage full or unavailable — draft persistence is optional */
      }
    }, 400);
    return () => clearTimeout(id);
  }, [topic, essayType, essay]);

  useEffect(() => {
    if (!loading) {
      setStepIndex(0);
      return undefined;
    }
    const id = setInterval(() => {
      setStepIndex((i) => (i + 1) % LOADING_STEPS.length);
    }, 4200);
    return () => clearInterval(id);
  }, [loading]);

  const handleSubmit = useCallback(
    async (event) => {
      event?.preventDefault?.();
      if (submittingRef.current || loading) return;

      const check = validate({ topic, essayType, essay });
      if (!check.ok) {
        setErrors(check.errors);
        setServerError('');
        const firstKey = Object.keys(check.errors)[0];
        const target = firstKey === 'topic' ? topicRef.current : firstKey === 'essayType' ? typeRef.current : essayRef.current;
        target?.focus();
        return;
      }

      submittingRef.current = true;
      setErrors({});
      setServerError('');
      setLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const { result } = await submitEssay({ topic: check.value.topic, essayType: check.value.essayType, essay: check.value.essay }, { signal: controller.signal });
        try {
          sessionStorage.setItem(LAST_RESULT_KEY, JSON.stringify(result));
        } catch {
          /* results page re-fetches from the server if storage is unavailable */
        }
        navigate(`/results/${result.id}`, { state: { result, fresh: true } });
      } catch (error) {
        if (error?.name === 'AbortError') return;
        if (error?.fields) setErrors(error.fields);
        setServerError(error?.message || 'Your essay could not be evaluated. Please try again.');
      } finally {
        submittingRef.current = false;
        setLoading(false);
        abortRef.current = null;
      }
    },
    [essay, essayType, loading, navigate, topic]
  );

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const wordCountTone = wordCount === 0 ? '' : wordCount < LIMITS.essayMinWords ? 'word-counter--low' : wordCount > LIMITS.essayMaxWords ? 'word-counter--over' : 'word-counter--ok';

  return (
    <section className="section section--page">
      <div className="container">
        <nav className="breadcrumb no-print" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Check an Essay</span>
        </nav>

        <header className="page-head">
          <span className="eyebrow">
            <SparkIcon width={18} height={18} /> AI Essay Check
          </span>
          <h1 className="page-title">Submit your essay</h1>
          <p className="page-lead">
            Tell us the assignment and paste your draft. EssayCheck AI evaluates your writing on grammar, vocabulary, structure, coherence and content, then
            returns a full report out of 100.
          </p>
        </header>

        <div className="check-layout">
          <form className="card form-card" onSubmit={handleSubmit} noValidate aria-busy={loading}>
            <div className="field">
              <label className="field__label" htmlFor="topic">
                Essay Topic
              </label>
              <p className="field__hint" id="topic-hint">
                The essay question or prompt your teacher assigned.
              </p>
              <input
                id="topic"
                ref={topicRef}
                name="topic"
                type="text"
                className={`input ${errors.topic ? 'input--invalid' : ''}`}
                placeholder="e.g. Should schools ban smartphones during class time?"
                value={topic}
                maxLength={LIMITS.topicMax}
                onChange={(e) => {
                  setTopic(e.target.value);
                  if (errors.topic) setErrors((prev) => ({ ...prev, topic: undefined }));
                }}
                aria-describedby={`topic-hint${errors.topic ? ' topic-error' : ''}`}
                aria-invalid={Boolean(errors.topic)}
                disabled={loading}
              />
              {errors.topic ? (
                <p className="field__error" id="topic-error" role="alert">
                  <AlertIcon width={16} height={16} /> {errors.topic}
                </p>
              ) : null}
            </div>

            <div className="field">
              <label className="field__label" htmlFor="essayType">
                Essay Type
              </label>
              <p className="field__hint" id="essayType-hint">
                The AI evaluates your essay according to the conventions of this type.
              </p>
              <div className="select-wrap">
                <select
                  id="essayType"
                  ref={typeRef}
                  name="essayType"
                  className={`input select ${errors.essayType ? 'input--invalid' : ''}`}
                  value={essayType}
                  onChange={(e) => {
                    setEssayType(e.target.value);
                    if (errors.essayType) setErrors((prev) => ({ ...prev, essayType: undefined }));
                  }}
                  aria-describedby={`essayType-hint${errors.essayType ? ' essayType-error' : ''}`}
                  aria-invalid={Boolean(errors.essayType)}
                  disabled={loading}
                >
                  <option value="">Select an essay type…</option>
                  {ESSAY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>
              {errors.essayType ? (
                <p className="field__error" id="essayType-error" role="alert">
                  <AlertIcon width={16} height={16} /> {errors.essayType}
                </p>
              ) : null}
            </div>

            <div className="field">
              <div className="field__row">
                <label className="field__label" htmlFor="essay">
                  Your Essay
                </label>
                <span className={`word-counter ${wordCountTone}`} aria-live="polite">
                  {wordCount} {wordCount === 1 ? 'word' : 'words'}
                </span>
              </div>
              <p className="field__hint" id="essay-hint">
                Paste or type your English essay. Minimum {LIMITS.essayMinWords} words, maximum {LIMITS.essayMaxWords.toLocaleString('en-US')} words.
              </p>
              <textarea
                id="essay"
                ref={essayRef}
                name="essay"
                className={`input textarea ${errors.essay ? 'input--invalid' : ''}`}
                placeholder="Paste your essay here…"
                value={essay}
                rows={14}
                onChange={(e) => {
                  setEssay(e.target.value);
                  if (errors.essay) setErrors((prev) => ({ ...prev, essay: undefined }));
                }}
                aria-describedby={`essay-hint${errors.essay ? ' essay-error' : ''}`}
                aria-invalid={Boolean(errors.essay)}
                disabled={loading}
                spellCheck="true"
              />
              {errors.essay ? (
                <p className="field__error" id="essay-error" role="alert">
                  <AlertIcon width={16} height={16} /> {errors.essay}
                </p>
              ) : null}
              <div className="field__meta">
                <span>{charCount.toLocaleString('en-US')} characters</span>
                <span>Target: {wordCount}/{LIMITS.essayMaxWords.toLocaleString('en-US')} words</span>
              </div>
            </div>

            {!aiConfigured ? (
              <div className="notice notice--warn" role="status">
                <AlertIcon width={18} height={18} />
                <div>
                  <strong>AI evaluation is not connected yet.</strong> The server is missing its <code>GEMINI_API_KEY</code> environment variable, so essays
                  cannot be scored until an administrator adds it.
                </div>
              </div>
            ) : null}

            {serverError ? (
              <div className="notice notice--error" role="alert">
                <AlertIcon width={18} height={18} />
                <div>{serverError}</div>
              </div>
            ) : null}

            <div className="form-actions">
              <button type="submit" className="button button--primary button--lg" disabled={loading}>
                {loading ? 'Checking…' : 'Check My Essay'}
                {!loading ? <ArrowIcon width={20} height={20} /> : null}
              </button>
              {loading ? (
                <button type="button" className="button button--ghost" onClick={handleCancel}>
                  Cancel
                </button>
              ) : (
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => {
                    setTopic('');
                    setEssayType('');
                    setEssay('');
                    setErrors({});
                    setServerError('');
                  }}
                >
                  Clear form
                </button>
              )}
            </div>
          </form>

          <aside className="check-aside">
            <div className="card aside-card">
              <h2 className="aside-card__title">What you will receive</h2>
              <ul className="aside-list">
                {[
                  'Overall score out of 100 with a performance level',
                  'Five criterion scores with progress bars and explanations',
                  'Grammar corrections with the corrected sentence',
                  'Vocabulary analysis and academic word suggestions',
                  'Structure, coherence and content feedback',
                  '3–5 personalised recommendations',
                ].map((item) => (
                  <li key={item}>
                    <CheckIcon width={16} height={16} /> <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="card aside-card aside-card--tip">
              <h2 className="aside-card__title">Tips for a fair evaluation</h2>
              <p className="aside-card__text">
                Submit the essay exactly as you wrote it, including mistakes. Include your full essay rather than an outline, and make sure the topic matches
                what the essay actually responds to.
              </p>
            </div>
          </aside>
        </div>
      </div>

      {loading ? (
        <div className="loading-overlay" role="status" aria-live="polite" aria-label="Evaluating your essay">
          <div className="loading-card">
            <div className="loading-rings" aria-hidden="true">
              <span className="ring ring--1" />
              <span className="ring ring--2" />
              <span className="ring ring--3" />
              <SparkIcon className="loading-spark" width={30} height={30} />
            </div>
            <h2 className="loading-title">EssayCheck AI is evaluating your essay</h2>
            <p className="loading-step" key={stepIndex}>
              {LOADING_STEPS[stepIndex]}
            </p>
            <div className="loading-bar" aria-hidden="true">
              <span />
            </div>
            <p className="loading-note">This usually takes 20–45 seconds. Please keep this tab open.</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
