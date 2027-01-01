const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES, isReleaseExcludedTopic } = require('./questions');
const { manifest, patches } = require('./question-clarity-content');
const { fingerprintQuestion, loadQuestionLocalizer } = require('./question-localization');
const { buildTranslationCorpus } = require('./scripts/quiz-translation-corpus.cjs');
const association = /^Dans «[^»]+», .*(?:correspond à cette description|quelle description correspond)/u;

test('all 1012 association repairs are direct bilingual questions with four distinct answers', () => {
  const localizer = loadQuestionLocalizer();
  assert.equal(Object.keys(patches).length, 32);
  let count = 0;
  for (const [topic, edits] of Object.entries(patches)) {
    assert.equal(edits.length, manifest.topics[topic]);
    assert.equal(new Set(edits.map(edit => edit.index)).size, edits.length);
    const bank = require(`./data/${topic}.json`);
    const prompts = new Set();
    for (const { index, originalText, fr, en } of edits) {
      count++;
      assert.match(originalText, association);
      assert.doesNotMatch(fr.text, association);
      assert.match(fr.editorialSource, /^https:\/\//u);
      assert.equal(Object.hasOwn(fr, 'source'), false);
      const q = bank[index];
      for (const field of Object.keys(fr)) assert.deepEqual(q[field], fr[field], `${topic}/${index}: ${field}`);
      assert(Number.isInteger(fr.correct) && fr.correct >= 0 && fr.correct < 4);
      for (const choices of [fr.answers, en.answers]) {
        assert.equal(choices.length, 4);
        assert.equal(new Set(choices.map(a => a.normalize('NFC').trim().toLowerCase())).size, 4);
        assert(choices.every(a => typeof a === 'string' && a.trim()));
      }
      assert(!prompts.has(fr.text), `${topic}/${index}: duplicate prompt`);
      prompts.add(fr.text);
      const translated = localizer.localizeQuestion(q, 'en', topic);
      assert.equal(translated.text, en.text);
      assert.deepEqual(translated.answers, en.answers);
      for (let shift = 0; shift < 4; shift++) {
        const rotated = { ...q, answers: [...q.answers.slice(shift), ...q.answers.slice(0, shift)],
          correct: (q.correct - shift + 4) % 4 };
        assert.equal(fingerprintQuestion(rotated), fingerprintQuestion(q));
        const view = localizer.localizeQuestion(rotated, 'en', topic);
        assert.equal(view.answers[view.correct], en.answers[q.correct]);
      }
      for (const language of ['fr', 'en']) {
        const display = localizer.questionDisplay(q, language, topic);
        for (const field of ['correct', 'fact', 'editorialSource']) assert.equal(Object.hasOwn(display, field), false);
      }
    }
  }
  assert.equal(count, 1012);
});

test('unrelated questions and advanced additions keep the pre-repair catalog digest', () => {
  // The separately tested wording batch intentionally edits forty other rows.
  // Restore their exact snapshots here so this older baseline stays meaningful.
  const wording = require('./data/wording-patches/20261228.json').edits;
  const newKeys = new Set(['japon', 'egypte_antique', 'grece_antique', 'rome_antique', 'echecs', 'aviation', 'patisserie', 'meteo', 'volcans', 'insectes',
    ...require('../scripts/batch2-topic-metadata.cjs').map(([key]) => key),
    ...require('../scripts/batch3-topic-metadata.cjs').map(([key]) => key)]);
  const untouched = Object.fromEntries(Object.entries(CATEGORIES).filter(([key]) => !newKeys.has(key)).map(([key, category]) => {
    const changed = new Set((patches[key] || []).map(edit => edit.index));
    const originals = new Map(wording.filter(edit => edit.topic === key).map(edit => [edit.index, edit.original]));
    return [key, { ...category, questions: category.questions.map((q, index) => originals.get(index) || q)
      .filter((q, index) => !changed.has(index)) }];
  }));
  const corpus = buildTranslationCorpus(untouched, { fingerprintQuestion,
    excludedTopicKeys: Object.keys(untouched).filter(isReleaseExcludedTopic) });
  assert.equal(corpus.sourceDigest, manifest.untouchedSourceDigest);
  assert.equal(corpus.stats.questions, 40983);
  assert.equal(corpus.stats.topics, 492);
  for (const [key, category] of Object.entries(CATEGORIES)) {
    if (isReleaseExcludedTopic(key)) continue;
    for (const q of category.questions) assert.doesNotMatch(q.text, association, key);
  }
});

test('translation rebuilds preserve every clarity correction and respect narrowed scope', () => {
  const { loadReviewedTranslationOverrides } = require('./scripts/compile-quiz-translations.cjs');
  const reviewed = loadReviewedTranslationOverrides();
  for (const [topic, edits] of Object.entries(patches)) for (const { index, fr, en } of edits) {
    const q = CATEGORIES[topic].questions[index];
    assert.deepEqual(reviewed.questions[fingerprintQuestion(q)], {
      text: en.text, answers: Object.fromEntries(fr.answers.map((answer, i) => [answer, en.answers[i]])),
    });
  }
  const q = CATEGORIES.shrek.questions[patches.shrek[0].index];
  const fingerprint = fingerprintQuestion(q);
  const scoped = loadReviewedTranslationOverrides({ topics: [{ key: 'shrek', questions: [{ source: q, fingerprint }] }] });
  assert.deepEqual(Object.keys(scoped.questions), [fingerprint]);
  assert.deepEqual(scoped.questions[fingerprint], reviewed.questions[fingerprint]);
});
