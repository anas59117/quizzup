// Compile the separately authored bilingual packs after editorial review.
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const assert = require('node:assert/strict');
const { CATEGORIES, isReleaseExcludedTopic } = require('../questions');
const { fingerprintQuestion, DEFAULT_DICTIONARY_FILE } = require('../question-localization');
const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { auditQuizLocalization } = require('./audit-quiz-localization.cjs');

const firstBatchKeys = ['japon', 'egypte_antique', 'grece_antique', 'rome_antique',
  'echecs', 'aviation', 'patisserie', 'meteo', 'volcans', 'insectes'];
const secondBatchKeys = require('../../scripts/batch2-topic-metadata.cjs').map(([key]) => key);
const thirdBatchKeys = process.argv.includes('--batch3')
  ? require('../../scripts/batch3-topic-metadata.cjs').map(([key]) => key)
  : [];
const keys = process.argv.includes('--batch3')
  ? [...firstBatchKeys, ...secondBatchKeys, ...thirdBatchKeys]
  : process.argv.includes('--batch2') ? [...firstBatchKeys, ...secondBatchKeys] : firstBatchKeys;
const dictionary = JSON.parse(fs.readFileSync(DEFAULT_DICTIONARY_FILE, 'utf8'));
const englishLabels = require('../data/localization/en-topic-labels.json');
let added = 0;
for (const key of keys) {
  dictionary.topics[key] = { ...(dictionary.topics[key] || {}), label: englishLabels[key] };
  const fr = CATEGORIES[key]?.questions;
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/new-topic-en', `${key}.json`), 'utf8'));
  assert.ok(fr && !isReleaseExcludedTopic(key), `Missing topic: ${key}`);
  assert.equal(fr.length, en.length, `Unmatched language lengths: ${key}`);
  assert.ok(fr.length >= 20, `Too few questions: ${key}`);
  const seen = new Set();
  for (let i = 0; i < fr.length; i++) {
    const source = fr[i], translation = en[i];
    const fingerprint = fingerprintQuestion(source);
    const prompt = source.text.trim().toLocaleLowerCase('fr');
    assert.ok(!seen.has(prompt), `Duplicate French prompt: ${key}/${i}`);
    seen.add(prompt);
    assert.equal(translation.answers.length, 4);
    assert.equal(new Set(translation.answers).size, 4);
    assert.equal(typeof translation.text, 'string');
    const override = { text: translation.text,
      answers: Object.fromEntries(source.answers.map((answer, index) => [answer, translation.answers[index]])) };
    if (dictionary.questions[fingerprint]) assert.deepEqual(dictionary.questions[fingerprint], override);
    dictionary.questions[fingerprint] = override;
    added++;
  }
}
const corpus = buildTranslationCorpus(CATEGORIES, { fingerprintQuestion,
  excludedTopicKeys: Object.keys(CATEGORIES).filter(isReleaseExcludedTopic),
  englishLabels });
dictionary.sourceDigest = corpus.sourceDigest;
const report = auditQuizLocalization(corpus, dictionary);
if (report.errors.length) throw Error(`English display integrity: ${report.errors.length} errors; first ${JSON.stringify(report.errors[0])}`);
const { review: previousReview, ...content } = dictionary;
dictionary.review = { ...previousReview, sourceDigest: corpus.sourceDigest,
  dictionaryDigest: crypto.createHash('sha256').update(JSON.stringify(content)).digest('hex'),
  date: new Date().toISOString().slice(0, 10),
  integrity: { ...previousReview.integrity, topics: report.topics, questions: report.questionsChecked },
  newTopicsReview: { keys, questions: added, scope: `${keys.length} new bilingual topic packs`,
    limitation: 'Automated structure and display checks do not prove factual accuracy' } };
fs.writeFileSync(DEFAULT_DICTIONARY_FILE, JSON.stringify(dictionary) + '\n');
console.log(JSON.stringify({ topics: keys.length, added, total: report.questionsChecked,
  warnings: report.warnings.length, errors: report.errors.length }));
