/**
 * Local UI verification harness.
 * Runs the real Express app + built client with a deterministic stand-in for the
 * Gemini call, so the browser workflow can be exercised without an API key.
 * Usage: node tests/preview-server.js   (PORT defaults to 3100)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function mockEvaluate({ topic, essayType, essay, wordCount }) {
  const firstSentence = essay.split(/(?<=[.!?])\s+/)[0] || essay.slice(0, 80);
  const sentences = essay.split(/(?<=[.!?])\s+/).filter(Boolean);
  // Deterministic, content-derived numbers so the dashboard shows realistic variation.
  const seed = `${topic}|${essayType}|${essay}`.length;
  const bump = seed % 3;
  const raw = {
    overallEvaluation: `This ${essayType.toLowerCase()} on "${topic}" covers the prompt in ${sentences.length} sentence(s). The argument is easy to follow, though some sentences would benefit from tighter grammar and more varied academic vocabulary.`,
    criteria: {
      grammar: { score: 15 + bump, explanation: 'Verb tenses are mostly consistent; check subject-verb agreement and punctuation in longer sentences.' },
      vocabulary: { score: 14 + bump, explanation: 'Word choice is understandable but repeats common words; academic alternatives would raise the register.' },
      structure: { score: 16, explanation: 'The introduction states the topic clearly and body paragraphs follow a logical order.' },
      coherence: { score: 13 + bump, explanation: 'Ideas progress logically, but explicit linking words between paragraphs are scarce.' },
      content: { score: 16, explanation: `The essay stays on the assigned topic and develops its main position about ${topic}.` },
    },
    grammarCorrections: [
      {
        original: firstSentence,
        corrected: firstSentence.replace(/students has/g, 'students have').replace(/people is/g, 'people are'),
        explanation: 'Check subject-verb agreement: a plural subject takes a plural verb form.',
        category: 'Agreement',
      },
    ],
    vocabularyAnalysis: {
      repeatedWords: [{ word: 'important', count: 3, alternatives: ['significant', 'crucial', 'vital'] }],
      inappropriateExpressions: [{ expression: 'a lot of', issue: 'Too informal for academic writing.', alternative: 'numerous / a considerable number of' }],
      academicVocabulary: [{ basicWord: 'good', academicAlternatives: ['beneficial', 'advantageous'], example: 'Regular reading is beneficial for vocabulary growth.' }],
      summary: `Word choice is clear across ${wordCount} words, but the range stays at an intermediate level.`,
    },
    structureAnalysis: {
      introduction: 'Introduces the topic and signals the direction of the essay.',
      thesisStatement: 'A clear position is present, though it could be sharper and more specific.',
      bodyParagraphs: 'Body paragraphs develop one main idea each, with a supporting detail in most paragraphs.',
      conclusion: 'The conclusion restates the main point; it could end with a stronger final thought.',
      summary: 'Overall organisation is easy to follow for the chosen essay type.',
    },
    coherenceAnalysis: {
      logicalOrganization: 'The sequence of ideas moves from introduction to argument to conclusion without sudden jumps.',
      transitions: 'Add transitions such as "Furthermore", "In contrast" and "As a result" between paragraphs.',
      connections: 'Most supporting details connect back to the thesis, but a few stray from the main line of reasoning.',
      summary: 'Coherence is adequate; stronger linking words would make the flow smoother.',
    },
    contentAnalysis: {
      relevance: `Directly addresses "${topic}".`,
      argumentDevelopment: 'The main position is developed with explanations, but counter-arguments are not addressed.',
      supportingExamples: 'At least one supporting example is present; more concrete evidence would strengthen the case.',
      summary: 'Content is relevant and focused on the assigned prompt.',
    },
    recommendations: [
      'Add explicit linking words between paragraphs to make the argument flow.',
      'Replace repeated basic words with precise academic vocabulary.',
      'Proofread for subject-verb agreement and comma usage in long sentences.',
      'End with a conclusion that restates the thesis and offers a final insight.',
    ],
  };
  return { raw, model: 'mock-preview' };
}

const port = Number(process.env.PORT || 3100);
const app = createApp({ evaluate: mockEvaluate, distDir: path.join(root, 'dist') });
app.listen(port, '0.0.0.0', () => {
  console.log(`Preview server (mock AI) listening on http://127.0.0.1:${port}`);
});
