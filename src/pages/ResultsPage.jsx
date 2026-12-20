import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  AlertIcon,
  ArrowIcon,
  CheckIcon,
  GrammarIcon,
  PrintIcon,
  RefreshIcon,
  RubricIcon,
  SparkIcon,
  VocabularyIcon,
} from '../components/Icons.jsx';
import ScoreRing from '../components/ScoreRing.jsx';
import { fetchResult } from '../lib/api.js';

const LAST_RESULT_KEY = 'essaycheck:last-result';

function ProgressBar({ value, max, tone }) {
  const pct = Math.max(0, Math.min(100, (Number(value) / Number(max || 1)) * 100 || 0));
  return (
    <div className="progress" role="progressbar" aria-valuemin="0" aria-valuemax={max} aria-valuenow={value} aria-label={`${value} out of ${max}`}>
      <span className={`progress__fill progress__fill--${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function formatDate(iso) {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

function empty(value, fallback = 'No specific observations were returned for this part.') {
  return value && String(value).trim() ? value : fallback;
}

function toneFor(score, max) {
  const pct = score / max;
  if (pct >= 0.85) return 'score-tone--high';
  if (pct >= 0.7) return 'score-tone--mid';
  if (pct >= 0.5) return 'score-tone--low';
  return 'score-tone--weak';
}

function readCached(id) {
  try {
    const raw = sessionStorage.getItem(LAST_RESULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.id === id ? parsed : null;
  } catch {
    return null;
  }
}

export default function ResultsPage() {
  const { id } = useParams();
  const location = useLocation();
  const stateResult = location.state?.result?.id === id ? location.state.result : null;
  const [result, setResult] = useState(() => stateResult || readCached(id));
  const [status, setStatus] = useState(() => (stateResult || readCached(id) ? 'ready' : 'loading'));
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setError('');
    if (!stateResult && !readCached(id)) setStatus('loading');
    fetchResult(id)
      .then((fresh) => {
        if (!alive) return;
        setResult(fresh);
        setStatus('ready');
        try {
          sessionStorage.setItem(LAST_RESULT_KEY, JSON.stringify(fresh));
        } catch {
          /* optional cache */
        }
      })
      .catch((err) => {
        if (!alive) return;
        if (stateResult || readCached(id)) return; // cached copy still usable
        setError(err?.message || 'This assessment could not be loaded.');
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [id, stateResult]);

  const handlePrint = useCallback(() => window.print(), []);

  const vocab = result?.vocabularyAnalysis || {};
  const structure = result?.structureAnalysis || {};
  const coherence = result?.coherenceAnalysis || {};
  const content = result?.contentAnalysis || {};
  const meta = result?.meta || {};

  const summarySentence = useMemo(() => {
    if (!result) return '';
    const strongest = [...result.criteria].sort((a, b) => b.score - a.score)[0];
    const weakest = [...result.criteria].sort((a, b) => a.score - b.score)[0];
    if (!strongest || !weakest) return '';
    return `Strongest area: ${strongest.label} (${strongest.score}/${strongest.max}). Priority for revision: ${weakest.label} (${weakest.score}/${weakest.max}).`;
  }, [result]);

  if (status === 'loading') {
    return (
      <section className="section section--page">
        <div className="container">
          <div className="card report-loading" role="status" aria-live="polite">
            <div className="spinner" aria-hidden="true" />
            <h1 className="page-title">Loading your assessment…</h1>
            <p className="page-lead">Fetching your evaluation report.</p>
          </div>
        </div>
      </section>
    );
  }

  if (status === 'error' || !result) {
    return (
      <section className="section section--page">
        <div className="container">
          <div className="card empty-state">
            <AlertIcon width={38} height={38} />
            <h1 className="section__title">We could not load that assessment</h1>
            <p className="section__lead">{error || 'The report may have expired. Assessments are kept for a few hours on the server.'}</p>
            <div className="empty-state__actions">
              <Link to="/check" className="button button--primary">
                Check Another Essay
              </Link>
              <Link to="/" className="button button--ghost">
                Back to home
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const { criteria, grammarCorrections, recommendations } = result;

  return (
    <section className="section section--page results">
      <div className="container">
        <nav className="breadcrumb no-print" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Assessment Report</span>
        </nav>

        <header className="page-head report-head">
          <div>
            <span className="eyebrow">
              <SparkIcon width={18} height={18} /> Assessment Report
            </span>
            <h1 className="page-title">Essay Evaluation</h1>
            <p className="page-lead">{meta.topic || 'Essay topic not recorded'}</p>
          </div>
          <dl className="report-meta">
            <div>
              <dt>Essay type</dt>
              <dd>{meta.essayType || '—'}</dd>
            </div>
            <div>
              <dt>Word count</dt>
              <dd>{meta.wordCount || 0} words</dd>
            </div>
            <div>
              <dt>Evaluated</dt>
              <dd>{formatDate(meta.evaluatedAt)}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{meta.model || 'Gemini'}</dd>
            </div>
          </dl>
        </header>

        <div className="report-actions no-print">
          <Link to="/check" className="button button--primary">
            <RefreshIcon width={18} height={18} /> Check Another Essay
          </Link>
          <button type="button" className="button button--secondary" onClick={handlePrint}>
            <PrintIcon width={18} height={18} /> Print Results
          </button>
          <span className="report-actions__hint">Use your browser print dialog to save the report as a PDF.</span>
        </div>

        <div className="card overall-card">
          <div className="overall-card__score">
            <ScoreRing score={result.total} max={result.maxTotal} level={result.level} />
            <span className={`badge badge--${result.levelTone}`}>{result.level}</span>
          </div>
          <div className="overall-card__body">
            <h2 className="card__heading">Overall Score</h2>
            <p className="overall-card__total">
              <strong>{result.total}</strong> out of {result.maxTotal} points
            </p>
            <p className="overall-card__eval">{empty(result.overallEvaluation, 'The evaluator did not return a general comment for this essay.')}</p>
            <p className="overall-card__summary">{summarySentence}</p>
          </div>
        </div>

        <section className="report-section" aria-labelledby="breakdown-title">
          <div className="report-section__head">
            <h2 className="report-title" id="breakdown-title">
              Assessment Breakdown
            </h2>
            <span className="report-total-pill">
              Total {result.total} / {result.maxTotal}
            </span>
          </div>
          <div className="breakdown-grid">
            {criteria.map((c) => (
              <article className={`card criterion-card ${toneFor(c.score, c.max)}`} key={c.key}>
                <div className="criterion-card__top">
                  <h3 className="criterion-card__label">{c.label}</h3>
                  <span className="criterion-card__score">
                    <strong>{c.score}</strong>
                    <span>/ {c.max} pts</span>
                  </span>
                </div>
                <ProgressBar value={c.score} max={c.max} tone={toneFor(c.score, c.max).replace('score-tone--', '')} />
                <p className="criterion-card__text">{empty(c.explanation)}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="report-section" aria-labelledby="grammar-title">
          <div className="report-section__head">
            <h2 className="report-title" id="grammar-title">
              <GrammarIcon /> Grammar Corrections
            </h2>
            <span className="count-pill">{grammarCorrections.length} {grammarCorrections.length === 1 ? 'correction' : 'corrections'}</span>
          </div>
          {grammarCorrections.length === 0 ? (
            <div className="card soft-note">
              <CheckIcon width={20} height={20} /> No significant grammatical errors were found in this essay. Keep checking your sentences carefully as you
              revise.
            </div>
          ) : (
            <ol className="corrections">
              {grammarCorrections.map((item, index) => (
                <li className="card correction" key={`${item.original}-${index}`}>
                  <div className="correction__row">
                    <span className="correction__tag correction__tag--original">Original</span>
                    <p className="correction__text correction__text--original">{item.original}</p>
                  </div>
                  <div className="correction__row">
                    <span className="correction__tag correction__tag--corrected">Corrected</span>
                    <p className="correction__text correction__text--corrected">{item.corrected}</p>
                  </div>
                  <div className="correction__explain">
                    {item.category ? <span className="chip">{item.category}</span> : null}
                    <p>{item.explanation}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="report-section" aria-labelledby="vocab-title">
          <div className="report-section__head">
            <h2 className="report-title" id="vocab-title">
              <VocabularyIcon /> Vocabulary Analysis
            </h2>
          </div>
          {vocab.summary ? <p className="report-intro">{vocab.summary}</p> : null}
          <div className="analysis-grid">
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Repeated Words</h3>
              {vocab.repeatedWords?.length ? (
                <ul className="word-list">
                  {vocab.repeatedWords.map((item) => (
                    <li key={item.word}>
                      <div className="word-list__head">
                        <span className="word-list__word">{item.word}</span>
                        {item.count ? <span className="count-pill count-pill--small">×{item.count}</span> : null}
                      </div>
                      {item.alternatives?.length ? (
                        <p className="word-list__alts">
                          Try instead: {item.alternatives.map((alt, i) => (
                            <span className="chip chip--alt" key={alt}>
                              {alt}
                              {i < item.alternatives.length - 1 ? '' : ''}
                            </span>
                          ))}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No word was repeated three or more times in a way that weakens the essay.</p>
              )}
            </article>

            <article className="card analysis-card">
              <h3 className="analysis-card__title">Inappropriate Expressions</h3>
              {vocab.inappropriateExpressions?.length ? (
                <ul className="expression-list">
                  {vocab.inappropriateExpressions.map((item) => (
                    <li key={`${item.expression}-${item.alternative}`}>
                      <p className="expression-list__expr">“{item.expression}”</p>
                      <p className="expression-list__issue">{item.issue}</p>
                      {item.alternative ? (
                        <p className="expression-list__alt">
                          <CheckIcon width={16} height={16} /> {item.alternative}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No informal or inappropriate expressions were flagged in this essay.</p>
              )}
            </article>

            <article className="card analysis-card analysis-card--wide">
              <h3 className="analysis-card__title">Academic Vocabulary Improvements</h3>
              {vocab.academicVocabulary?.length ? (
                <div className="table-wrap">
                  <table className="vocab-table">
                    <thead>
                      <tr>
                        <th scope="col">Your word</th>
                        <th scope="col">Academic alternatives</th>
                        <th scope="col">Example in your essay</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vocab.academicVocabulary.map((item) => (
                        <tr key={item.basicWord}>
                          <td className="vocab-table__word">{item.basicWord}</td>
                          <td>
                            <div className="chip-row">
                              {item.academicAlternatives?.length ? (
                                item.academicAlternatives.map((alt) => (
                                  <span className="chip chip--alt" key={alt}>
                                    {alt}
                                  </span>
                                ))
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </div>
                          </td>
                          <td>{item.example || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">No academic vocabulary upgrades were suggested for this essay.</p>
              )}
            </article>
          </div>
        </section>

        <section className="report-section" aria-labelledby="structure-title">
          <div className="report-section__head">
            <h2 className="report-title" id="structure-title">
              <RubricIcon /> Structure Analysis
            </h2>
          </div>
          {structure.summary ? <p className="report-intro">{structure.summary}</p> : null}
          <div className="analysis-grid analysis-grid--2">
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Introduction</h3>
              <p>{empty(structure.introduction)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Thesis Statement</h3>
              <p>{empty(structure.thesisStatement)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Body Paragraphs</h3>
              <p>{empty(structure.bodyParagraphs)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Conclusion</h3>
              <p>{empty(structure.conclusion)}</p>
            </article>
          </div>
        </section>

        <section className="report-section" aria-labelledby="coherence-title">
          <div className="report-section__head">
            <h2 className="report-title" id="coherence-title">
              <RubricIcon /> Coherence and Cohesion
            </h2>
          </div>
          {coherence.summary ? <p className="report-intro">{coherence.summary}</p> : null}
          <div className="analysis-grid analysis-grid--3">
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Logical Organisation</h3>
              <p>{empty(coherence.logicalOrganization)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Transitions</h3>
              <p>{empty(coherence.transitions)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Connections Between Ideas</h3>
              <p>{empty(coherence.connections)}</p>
            </article>
          </div>
        </section>

        <section className="report-section" aria-labelledby="content-title">
          <div className="report-section__head">
            <h2 className="report-title" id="content-title">
              <SparkIcon /> Content Analysis
            </h2>
          </div>
          {content.summary ? <p className="report-intro">{content.summary}</p> : null}
          <div className="analysis-grid analysis-grid--3">
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Relevance to the Topic</h3>
              <p>{empty(content.relevance)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Argument Development</h3>
              <p>{empty(content.argumentDevelopment)}</p>
            </article>
            <article className="card analysis-card">
              <h3 className="analysis-card__title">Supporting Examples</h3>
              <p>{empty(content.supportingExamples)}</p>
            </article>
          </div>
        </section>

        <section className="report-section" aria-labelledby="recs-title">
          <div className="report-section__head">
            <h2 className="report-title" id="recs-title">
              <SparkIcon /> Personalized Recommendations
            </h2>
          </div>
          <ol className="recommendations">
            {recommendations.map((rec, index) => (
              <li className="card recommendation" key={`${index}-${rec.slice(0, 24)}`}>
                <span className="recommendation__num">{String(index + 1).padStart(2, '0')}</span>
                <p>{rec}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="report-footer no-print">
          <Link to="/check" className="button button--primary button--lg">
            Check Another Essay <ArrowIcon width={20} height={20} />
          </Link>
          <button type="button" className="button button--secondary button--lg" onClick={handlePrint}>
            <PrintIcon width={20} height={20} /> Print Results
          </button>
        </div>

        <p className="disclaimer">
          This report was generated by an AI model based on the essay you submitted. Use it as formative feedback and confirm important corrections with your
          teacher before final submission.
        </p>
      </div>
    </section>
  );
}
