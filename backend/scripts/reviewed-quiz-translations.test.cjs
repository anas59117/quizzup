const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES, isReleaseExcludedTopic } = require('../questions');
const { createQuestionLocalizer, fingerprintQuestion } = require('../question-localization');
const { loadReviewedTranslationOverrides } = require('./compile-quiz-translations.cjs');
const overrides = loadReviewedTranslationOverrides();

test('reviewed corrections refer to released source content and never collapse answer choices', () => {
  const all = new Set(Object.entries(CATEGORIES).filter(([key]) => !isReleaseExcludedTopic(key))
    .flatMap(([, c]) => c.questions.flatMap(q => [q.text, ...q.answers])));
  for (const source of Object.keys(overrides.strings)) assert.ok(all.has(source), source);
  for (const [key, topic] of Object.entries(overrides.topics)) {
    assert.ok(!isReleaseExcludedTopic(key));
    const category = CATEGORIES[key];
    const bank = new Set(category.questions.flatMap(q => [q.text, ...q.answers]));
    for (const source of Object.keys(topic.strings || {})) assert.ok(bank.has(source), key + ': ' + source);
    const filler = Object.fromEntries([...bank].map(source => [source, 'UNREVIEWED: ' + source]));
    const localizer = createQuestionLocalizer({ version: 1, language: 'en', strings: { ...filler, ...overrides.strings },
      topics: { [key]: topic }, questions: {} });
    for (const q of category.questions) {
      const view = localizer.localizeQuestion(q, 'en', key);
      assert.equal(view.correct, q.correct);
      assert.equal(view.answers.length, 4);
    }
  }
  const released = new Map(Object.entries(CATEGORIES).filter(([key]) => !isReleaseExcludedTopic(key))
    .flatMap(([, c]) => c.questions).map(q => [fingerprintQuestion(q), q]));
  for (const [fingerprint, override] of Object.entries(overrides.questions)) {
    const q = released.get(fingerprint);
    assert.ok(q, 'Unknown question fingerprint: ' + fingerprint);
    for (const answer of Object.keys(override.answers || {})) assert.ok(q.answers.includes(answer), answer);
    const filler = Object.fromEntries([q.text, ...q.answers].map(text => [text, 'UNREVIEWED: ' + text]));
    const view = createQuestionLocalizer({ version: 1, language: 'en', strings: filler, questions: { [fingerprint]: override } })
      .localizeQuestion(q, 'en');
    assert.equal(view.correct, q.correct);
  }
});

test('domain corrections preserve scientific meaning and localized character identities', () => {
  assert.equal(overrides.topics.corps_humain.strings['Le noyau'], 'The nucleus');
  assert.equal(overrides.topics.harry_potter.strings['Un basilic'], 'A basilisk');
  assert.equal(overrides.topics.harry_potter.strings['Severus Rogue'], 'Severus Snape');
  assert.equal(overrides.topics.pokemon.strings.Bulbizarre, 'Bulbasaur');
  assert.equal(overrides.topics.logos_grandes_marques.strings.Mode, 'Fashion');
  assert.match(overrides.strings['Sur « Hurry Up Tomorrow », quel titre suit « Given Up On Me » ?'], /comes after Given Up On Me/);
});

test('all legacy and advanced Science questions have reviewed prompts and four choices with canonical scoring and image metadata', () => {
  const localizer = createQuestionLocalizer({ version: 1, language: 'en', ...overrides });
  assert.equal(CATEGORIES.science.questions.length, 50 + 58 + (require('../advanced-question-content').science || []).length);
  for (const q of CATEGORIES.science.questions) {
    const en = localizer.localizeQuestion({ ...q, category: 'Science' }, 'en', 'science');
    assert.notEqual(en.text, q.text);
    assert.equal(en.correct, q.correct);
    assert.equal(en.image, q.image);
    assert.deepEqual(en.credit, q.credit);
    assert.equal(en.answers.length, 4);
    assert.equal(en.category, 'Science');
  }
  const planets = CATEGORIES.science.questions.find(q => q.text === 'Combien de planètes compte le système solaire ?');
  const en = localizer.localizeQuestion(planets, 'en', 'science');
  assert.equal(en.text, 'How many planets are in the Solar System?');
  assert.equal(en.answers[en.correct], '8');
});

test('translation rebuilds preserve every advanced bilingual record and respect corpus scope', () => {
  const packs = require('../advanced-question-content');
  for (const rows of Object.values(packs)) for (const { fr, en } of rows) {
    assert.deepEqual(overrides.questions[fingerprintQuestion(fr)], {
      text: en.text, answers: Object.fromEntries(fr.answers.map((answer, i) => [answer, en.answers[i]])),
    });
  }
  const first = packs.science[0].fr;
  const fingerprint = fingerprintQuestion(first);
  const limited = loadReviewedTranslationOverrides({ topics: [{ key: 'science',
    questions: [{ source: first, fingerprint }] }] });
  assert.deepEqual(limited.questions[fingerprint], overrides.questions[fingerprint]);
  assert.equal(limited.questions[fingerprintQuestion(packs.science[1].fr)], undefined);
});
