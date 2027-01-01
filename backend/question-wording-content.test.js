const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES, isReleaseExcludedTopic } = require('./questions');
const { fingerprintQuestion, loadQuestionLocalizer } = require('./question-localization');
const { buildTranslationCorpus } = require('./scripts/quiz-translation-corpus.cjs');
const { loadReviewedTranslationOverrides } = require('./scripts/compile-quiz-translations.cjs');
const batch = require('./data/wording-patches/20261228.json');

test('forty wording repairs are bilingual, shuffle-safe and compatible with saved source questions', () => {
  assert.equal(batch.edits.length, 40);
  assert.equal(new Set(batch.edits.map(e => `${e.topic}/${e.index}`)).size, 40);
  const localizer = loadQuestionLocalizer();
  for (const { topic, index, original, fr, en } of batch.edits) {
    const q = CATEGORIES[topic].questions[index];
    assert.deepEqual(q, fr, `${topic}/${index}: source bank was not updated`);
    assert.equal(q.correct, original.correct, 'Preserve the scoring slot');
    assert.equal(q.difficulty, original.difficulty, 'Do not silently regrade difficulty');
    assert.notEqual(fingerprintQuestion(q), fingerprintQuestion(original));
    for (const answers of [fr.answers, en.answers]) {
      assert.equal(answers.length, 4);
      assert.equal(new Set(answers.map(a => a.normalize('NFKC').trim().toLowerCase())).size, 4);
    }
    const translated = localizer.localizeQuestion(q, 'en', topic);
    assert.equal(translated.text, en.text);
    assert.deepEqual(translated.answers, en.answers);
    // Existing async runs retain their old source snapshots and must still load.
    assert.doesNotThrow(() => localizer.localizeQuestion(original, 'en', topic));
    for (let shift = 0; shift < 4; shift++) {
      const shuffled = { ...q, answers: [...q.answers.slice(shift), ...q.answers.slice(0, shift)],
        correct: (q.correct - shift + 4) % 4 };
      const display = localizer.localizeQuestion(shuffled, 'en', topic);
      assert.equal(display.answers[display.correct], en.answers[q.correct]);
    }
    for (const language of ['fr', 'en']) {
      const publicQuestion = localizer.questionDisplay(q, language, topic);
      for (const field of ['correct', 'fact', 'editorialSource']) assert.equal(Object.hasOwn(publicQuestion, field), false);
    }
  }
});

test('translation recompilation preserves the repairs and respects a narrowed corpus', () => {
  const rebuilt = loadReviewedTranslationOverrides();
  for (const { fr, en } of batch.edits) {
    assert.deepEqual(rebuilt.questions[fingerprintQuestion(fr)], {
      text: en.text, answers: Object.fromEntries(fr.answers.map((a, i) => [a, en.answers[i]])),
    });
  }
  const first = batch.edits[0];
  const fingerprint = fingerprintQuestion(first.fr);
  const narrowed = loadReviewedTranslationOverrides({ topics: [{ key: first.topic,
    questions: [{ source: first.fr, fingerprint }] }] });
  assert.deepEqual(Object.keys(narrowed.questions), [fingerprint]);
  assert.deepEqual(narrowed.questions[fingerprint], rebuilt.questions[fingerprint]);
});

test('all other questions keep the exact pre-wording catalog content and metadata', () => {
  const edited = new Set(batch.edits.map(e => `${e.topic}/${e.index}`));
  const newKeys = new Set(['japon', 'egypte_antique', 'grece_antique', 'rome_antique', 'echecs', 'aviation', 'patisserie', 'meteo', 'volcans', 'insectes',
    ...require('../scripts/batch2-topic-metadata.cjs').map(([key]) => key),
    ...require('../scripts/batch3-topic-metadata.cjs').map(([key]) => key)]);
  const untouched = Object.fromEntries(Object.entries(CATEGORIES).filter(([key]) => !newKeys.has(key)).map(([key, category]) => [key, {
    ...category, questions: category.questions.filter((q, index) => !edited.has(`${key}/${index}`)),
  }]));
  const corpus = buildTranslationCorpus(untouched, { fingerprintQuestion,
    excludedTopicKeys: Object.keys(untouched).filter(isReleaseExcludedTopic) });
  assert.equal(corpus.sourceDigest, batch.untouchedSourceDigest);
  assert.equal(corpus.stats.questions, batch.untouchedQuestions);
  assert.equal(corpus.stats.questions, 41955);
});
