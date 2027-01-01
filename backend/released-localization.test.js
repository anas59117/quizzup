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
  const secondBatch = require('../scripts/batch2-topic-metadata.cjs').map(([key]) => key);
  const thirdBatch = require('../scripts/batch3-topic-metadata.cjs').map(([key]) => key);
  assert.equal(report.topics, 502 + secondBatch.filter(key => CATEGORIES[key]).length +
    thirdBatch.filter(key => CATEGORIES[key]).length);
  const added = Object.values(require('./advanced-question-content')).reduce((n, rows) => n + rows.length, 0);
  assert.equal(report.questionsChecked, 40475 + added + 600 +
    secondBatch.reduce((count, key) => count + (CATEGORIES[key]?.questions.length || 0), 0) +
    thirdBatch.reduce((count, key) => count + (CATEGORIES[key]?.questions.length || 0), 0));
  for (const key of Object.keys(dictionary.topics)) assert.equal(isReleaseExcludedTopic(key), false);
});

test('flag bank and English displays omit the removed territory without changing answer validity', () => {
  const bank = require('./data/drapeaux.json');
  const localizer = loadQuestionLocalizer();
  const removed = /western.?sahara|sahara.?occidental|الصحراء الغربية/iu;
  for (const question of bank) {
    assert.ok(!removed.test(JSON.stringify(question)));
    assert.equal(new Set(question.answers).size, 4);
    assert.ok(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < 4);
    const english = localizer.localizeQuestion(question, 'en', 'drapeaux');
    assert.ok(!removed.test(JSON.stringify(english)));
    assert.equal(new Set(english.answers).size, 4);
  }
  assert.equal(fs.existsSync(require('node:path').join(__dirname, '../frontend/public/images/quizphotos/drapeaux/western_sahara.png')), false);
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
