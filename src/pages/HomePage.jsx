import { Link } from 'react-router-dom';
import { ArrowIcon, CheckIcon, GrammarIcon, RubricIcon, SparkIcon, VocabularyIcon } from '../components/Icons.jsx';

const FEATURES = [
  {
    icon: GrammarIcon,
    title: 'Grammar Analysis',
    text: 'Every sentence is checked for tense consistency, articles, prepositions, subject-verb agreement, sentence construction and punctuation — with the original and corrected version side by side.',
    points: ['Sentence-level corrections', 'Rule-by-rule explanations', 'Punctuation and mechanics'],
  },
  {
    icon: VocabularyIcon,
    title: 'Vocabulary Assessment',
    text: 'Discover overused words, informal expressions and missed opportunities, then receive precise academic alternatives you can actually use in your next draft.',
    points: ['Repeated word report', 'Academic word upgrades', 'Register and tone checks'],
  },
  {
    icon: RubricIcon,
    title: 'Academic Writing Evaluation',
    text: 'Your introduction, thesis, body paragraphs, transitions, argument quality and relevance to the assigned question are assessed against a 100-point academic rubric.',
    points: ['5 criteria × 20 points', 'Structure and cohesion review', 'Personalised action plan'],
  },
];

const STEPS = [
  { n: '01', title: 'Describe the task', text: 'Enter the assigned essay question and choose the essay type your teacher asked for.' },
  { n: '02', title: 'Paste your essay', text: 'Drop in your draft. The word counter keeps you informed as you write.' },
  { n: '03', title: 'Get your assessment', text: 'Receive a score out of 100, detailed feedback and a printable report in about half a minute.' },
];

const CRITERIA = [
  { label: 'Grammar', max: 20 },
  { label: 'Vocabulary', max: 20 },
  { label: 'Essay Structure', max: 20 },
  { label: 'Coherence and Cohesion', max: 20 },
  { label: 'Content and Relevance', max: 20 },
];

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="hero__glow" aria-hidden="true" />
        <div className="container hero__inner">
          <span className="eyebrow">
            <SparkIcon width={18} height={18} /> Powered by Google Gemini
          </span>
          <h1 className="hero__title">EssayCheck AI</h1>
          <p className="hero__subtitle">Your Personal AI-Powered English Essay Evaluator.</p>
          <p className="hero__description">
            Improve your English writing with intelligent feedback. Submit your essay, discover mistakes, receive detailed corrections, and improve your
            academic writing skills.
          </p>
          <div className="hero__actions">
            <Link to="/check" className="button button--primary button--lg">
              Start Checking <ArrowIcon width={20} height={20} />
            </Link>
            <a href="#rubric" className="button button--ghost button--lg">
              See the rubric
            </a>
          </div>
          <ul className="hero__trust">
            <li>
              <CheckIcon width={18} height={18} /> 100-point rubric
            </li>
            <li>
              <CheckIcon width={18} height={18} /> 5 assessment criteria
            </li>
            <li>
              <CheckIcon width={18} height={18} /> Print or save as PDF
            </li>
          </ul>
        </div>
      </section>

      <section className="section" id="features">
        <div className="container">
          <header className="section__head">
            <h2 className="section__title">Everything your teacher looks for</h2>
            <p className="section__lead">
              EssayCheck AI reads your actual essay and evaluates it against the conventions of the essay type you selected.
            </p>
          </header>
          <div className="grid grid--3">
            {FEATURES.map(({ icon: Icon, title, text, points }) => (
              <article className="card card--feature" key={title}>
                <div className="card__icon">
                  <Icon />
                </div>
                <h3 className="card__title">{title}</h3>
                <p className="card__text">{text}</p>
                <ul className="card__list">
                  {points.map((point) => (
                    <li key={point}>
                      <CheckIcon width={16} height={16} /> {point}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section section--tinted" id="rubric">
        <div className="container rubric">
          <div className="rubric__copy">
            <h2 className="section__title">A transparent 100-point rubric</h2>
            <p className="section__lead">
              Every essay is scored on five criteria worth 20 points each. The total is calculated automatically from the five scores, so you always know
              exactly where your marks come from.
            </p>
            <Link to="/check" className="button button--primary">
              Check My Essay <ArrowIcon width={20} height={20} />
            </Link>
          </div>
          <ul className="rubric__list">
            {CRITERIA.map((item) => (
              <li key={item.label} className="rubric__item">
                <span className="rubric__label">{item.label}</span>
                <span className="rubric__points">{item.max} pts</span>
              </li>
            ))}
            <li className="rubric__item rubric__item--total">
              <span className="rubric__label">Total score</span>
              <span className="rubric__points">100 pts</span>
            </li>
          </ul>
        </div>
      </section>

      <section className="section" id="how-it-works">
        <div className="container">
          <header className="section__head">
            <h2 className="section__title">How it works</h2>
          </header>
          <ol className="steps">
            {STEPS.map((step) => (
              <li className="step" key={step.n}>
                <span className="step__num">{step.n}</span>
                <h3 className="step__title">{step.title}</h3>
                <p className="step__text">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--cta">
        <div className="container cta">
          <div>
            <h2 className="cta__title">Ready for feedback on your essay?</h2>
            <p className="cta__text">Paste your draft and get a complete assessment report in less than a minute.</p>
          </div>
          <Link to="/check" className="button button--light button--lg">
            Start Checking <ArrowIcon width={20} height={20} />
          </Link>
        </div>
      </section>
    </>
  );
}
