// Run only after editorial review of the bilingual records and their sources:
// node scripts/package-advanced-content.cjs --reviewed REPORT_PATH
// Technical integrity checks do not replace factual or linguistic review.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
if (process.argv[2] !== '--reviewed' || !process.argv[3]) {
  throw Error('Usage after editorial review: package-advanced-content.cjs --reviewed REPORT_PATH');
}
const reportFile = path.resolve(process.argv[3]);
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'quizzup-package-advanced-'));
const reviewDate = new Date().toISOString().slice(0, 10);
process.env.DATA_DIR = temp;
try {
  const packs = require('../advanced-question-content');
  const { CATEGORIES, isReleaseExcludedTopic } = require('../questions');
  const { fingerprintQuestion, DEFAULT_DICTIONARY_FILE } = require('../question-localization');
  const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
  const { auditQuizLocalization } = require('./audit-quiz-localization.cjs');
  const dictionary = JSON.parse(fs.readFileSync(DEFAULT_DICTIONARY_FILE));
  assert.equal(dictionary.reviewStatus, 'approved', 'This operation extends the existing reviewed dictionary');
  let added = 0;
  for (const [key, rows] of Object.entries(packs)) {
    assert.ok(CATEGORIES[key] && !isReleaseExcludedTopic(key));
    for (const { fr, en } of rows) {
      assert.equal(en.answers.length, 4);
      assert.equal(new Set(en.answers).size, 4);
      const fingerprint = fingerprintQuestion(fr);
      const translation = { text: en.text,
        answers: Object.fromEntries(fr.answers.map((answer, i) => [answer, en.answers[i]])) };
      const previous = dictionary.questions[fingerprint];
      if (previous) assert.deepEqual(previous, translation, `Conflicting translation: ${key}/${fingerprint}`);
      dictionary.questions[fingerprint] = translation;
      added++;
    }
  }
  const corpus = buildTranslationCorpus(CATEGORIES, { fingerprintQuestion,
    excludedTopicKeys: Object.keys(CATEGORIES).filter(isReleaseExcludedTopic),
    englishLabels: require('../data/localization/en-topic-labels.json') });
  dictionary.sourceDigest = corpus.sourceDigest;
  const report = auditQuizLocalization(corpus, dictionary);
  assert.deepEqual(report.errors, [], 'English display integrity check failed');
  const { review: previousReview, ...content } = dictionary;
  dictionary.review = { ...previousReview, sourceDigest: corpus.sourceDigest,
    dictionaryDigest: crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex'),
    date: reviewDate, integrity: { ...previousReview.integrity,
      topics: report.topics, questions: report.questionsChecked },
    advancedContentReview: {
      date: reviewDate, topics: Object.keys(packs), addedQuestions: added,
      method: 'Source-linked bilingual authoring, independent editorial review and automated display/scoring validation',
      difficulty: 'Editorial hard/expert estimates; not empirical calibration',
      scopeLimit: 'Review applies to this added batch; legacy factual accuracy is not re-certified',
    },
  };
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  fs.writeFileSync(DEFAULT_DICTIONARY_FILE, JSON.stringify(dictionary) + '\n');
  console.log(JSON.stringify({ topics: Object.keys(packs).length, addedQuestions: added,
    totalQuestions: report.questionsChecked, displayErrors: report.errors.length,
    semanticWarnings: report.warnings.length, sourceDigest: corpus.sourceDigest }));
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
