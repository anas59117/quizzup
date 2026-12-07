const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { CATEGORIES, isReleaseExcludedTopic } = require('./questions');
const { createQuestionLocalizer, loadQuestionLocalizer } = require('./question-localization');
const { buildTranslationCorpus } = require('./scripts/quiz-translation-corpus.cjs');
const { fingerprintQuestion } = require('./question-localization');
const { auditQuizLocalization } = require('./scripts/audit-quiz-localization.cjs');
const dictionary = JSON.parse(fs.readFileSync(require('./question-localization').DEFAULT_DICTIONARY_FILE));

test('packaged English catalog matches every released French question and preserves shuffled scoring and images', () => {
  const corpus = buildTranslationCorpus(CATEGORIES, { fingerprintQuestion,
    excludedTopicKeys: Object.keys(CATEGORIES).filter(isReleaseExcludedTopic),
    englishLabels: require('./data/localization/en-topic-labels.json') });
  assert.equal(dictionary.reviewStatus, 'approved');
  assert.equal(dictionary.sourceDigest, corpus.sourceDigest, 'Rebuild and review translations after any canonical source change');
  const { review, ...content } = dictionary;
  assert.equal(review.dictionaryDigest, createHash('sha256').update(JSON.stringify(content)).digest('hex'));
  const report = auditQuizLocalization(corpus, dictionary);
  assert.deepEqual(report.errors, []);
  assert.equal(report.questionsChecked, corpus.stats.questions);
  assert.equal(report.topics, 492);
  assert.equal(report.questionsChecked, 39384);
  for (const key of Object.keys(dictionary.topics)) assert.equal(isReleaseExcludedTopic(key), false);
});

test('actual production loader serves reviewed English and preserves original music titles', () => {
  const localizer = loadQuestionLocalizer();
  const science = CATEGORIES.science.questions.find(q => q.text === 'Combien de planètes compte le système solaire ?');
  assert.equal(localizer.questionDisplay(science, 'en', 'science').text, 'How many planets are in the Solar System?');
  const ninho = CATEGORIES.ninho.questions.find(q => q.text === "Sur quel album figure « Elle m'a eu » ?");
  const en = localizer.localizeQuestion(ninho, 'en', 'ninho');
  assert.equal(en.text, 'Which album features “Elle m\u0027a eu”?');
  assert.equal(en.answers[en.correct], 'Comme prévu');
  const french = createQuestionLocalizer(dictionary).localizeQuestion(ninho, 'fr', 'ninho');
  assert.deepEqual(french, ninho);
});
