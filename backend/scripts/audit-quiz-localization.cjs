const { isDeepStrictEqual } = require('node:util');
const { validateTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { createQuestionLocalizer, fingerprintQuestion } = require('../question-localization');

const signature = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
const frenchPrompt = /\b(?:quel|quelle|quels|quelles|comment|pourquoi|combien|dans|qui|je suis)\b/iu;
const frenchNegation = /(?:\bne\b|\bn['’])[^?]*\b(?:pas|jamais)\b/iu;
const englishNegation = /\b(?:not|no|never|except|without|neither|cannot|non)\b|n['’]t/iu;

// Exhaustive display/scoring checks cannot establish the factual accuracy of
// every question. Keep semantic warnings and editorial approval separate.
function auditQuizLocalization(corpus, dictionary) {
  validateTranslationCorpus(corpus);
  if (corpus.sourceDigest !== dictionary?.sourceDigest) throw Error('Source digest mismatch');
  const localizer = createQuestionLocalizer(dictionary);
  const errors = [], warnings = [], groups = new Map();
  let questionsChecked = 0;
  for (const topic of corpus.topics) for (const row of topic.questions) {
    const q = { ...row.source, category: topic.label };
    const context = { topic: topic.key, fingerprint: row.fingerprint, source: q.text };
    const error = (code, detail) => errors.push({ ...context, code, ...(detail && { detail }) });
    try {
      const before = structuredClone(q);
      const en = localizer.localizeQuestion(q, 'en', topic.key);
      questionsChecked++;
      for (const field of Object.keys(q).filter(key => !['text', 'question', 'answers', 'category'].includes(key))) {
        if (!isDeepStrictEqual(en[field], q[field])) error('METADATA_CHANGED', field);
      }
      if (!isDeepStrictEqual(q, before)) error('CANONICAL_SOURCE_MUTATED');
      if ([en.text, ...en.answers].some(text => /[\u2047\uFFFD]/u.test(text))) error('UNKNOWN_TRANSLATION_TOKEN');
      if (en.text === q.text && frenchPrompt.test(q.text)) error('UNTRANSLATED_QUESTION');
      if (frenchNegation.test(q.text) && !englishNegation.test(en.text)) {
        warnings.push({ ...context, code: 'NEGATION_REVIEW', en: en.text });
      }
      // Serve-time permutations must retain the translated correct entity.
      const rotated = { ...q, answers: [...q.answers.slice(1), q.answers[0]], correct: (q.correct + 3) % 4 };
      if (fingerprintQuestion(rotated) !== row.fingerprint) error('SHUFFLE_IDENTITY_CHANGED');
      const rotatedView = localizer.localizeQuestion(rotated, 'en', topic.key);
      if (rotatedView.text !== en.text || rotatedView.answers[rotatedView.correct] !== en.answers[en.correct] ||
          !isDeepStrictEqual(rotatedView.answers, [...en.answers.slice(1), en.answers[0]])) error('SHUFFLE_SCORING_CHANGED');
      const display = localizer.questionDisplay(q, 'en', topic.key);
      for (const field of ['correct', 'fact', 'angle', '_categoryKey', 'id', 'questionDisplays']) {
        if (Object.hasOwn(display, field)) error('PRIVATE_FIELD_EXPOSED', field);
      }
      const key = JSON.stringify([topic.key, q.image || '', signature(en.text), en.answers.map(signature).sort()]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ ...context, en: en.text, correct: en.answers[en.correct] });
    } catch (failure) {
      error(failure.code || 'LOCALIZATION_FAILED', failure.message);
    }
  }
  for (const rows of groups.values()) {
    if (new Set(rows.map(row => signature(row.correct))).size > 1) {
      errors.push({ code: 'CONFLICTING_CORRECT_ANSWERS', questions: rows });
    }
  }
  return { scope: 'automated-display-integrity-only', sourceDigest: corpus.sourceDigest,
    reviewStatus: dictionary.reviewStatus, topics: corpus.topics.length, questionsChecked, errors, warnings };
}

module.exports = { auditQuizLocalization };

if (require.main === module) {
  const fs = require('node:fs');
  const [corpusFile, dictionaryFile, reportFile] = process.argv.slice(2);
  if (!corpusFile || !dictionaryFile || !reportFile) {
    throw Error('Usage: audit-quiz-localization.cjs CORPUS DICTIONARY REPORT');
  }
  const report = auditQuizLocalization(JSON.parse(fs.readFileSync(corpusFile)), JSON.parse(fs.readFileSync(dictionaryFile)));
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ topics: report.topics, questions: report.questionsChecked,
    errors: report.errors.length, semanticWarnings: report.warnings.length, reviewStatus: report.reviewStatus }));
  if (report.errors.length) process.exitCode = 1;
}
