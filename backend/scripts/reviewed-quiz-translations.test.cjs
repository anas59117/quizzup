const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES, isReleaseExcludedTopic } = require('../questions');
const { createQuestionLocalizer } = require('../question-localization');
const overrides = require('../data/localization/en-reviewed-overrides.json');

test('reviewed corrections refer to released source content and never collapse answer choices', () => {
  const all = new Set(Object.entries(CATEGORIES).filter(([key]) => !isReleaseExcludedTopic(key))
    .flatMap(([, c]) => c.questions.flatMap(q => [q.text, ...q.answers])));
  for (const source of Object.keys(overrides.strings)) assert.ok(all.has(source), source);
  for (const [key, topic] of Object.entries(overrides.topics)) {
    assert.ok(!isReleaseExcludedTopic(key));
    const category = CATEGORIES[key];
    const bank = new Set(category.questions.flatMap(q => [q.text, ...q.answers]));
    for (const source of Object.keys(topic.strings)) assert.ok(bank.has(source), key + ': ' + source);
    const filler = Object.fromEntries([...bank].map(source => [source, 'UNREVIEWED: ' + source]));
    const localizer = createQuestionLocalizer({ version: 1, language: 'en', strings: { ...filler, ...overrides.strings },
      topics: { [key]: topic }, questions: {} });
    for (const q of category.questions) {
      const view = localizer.localizeQuestion(q, 'en', key);
      assert.equal(view.correct, q.correct);
      assert.equal(view.answers.length, 4);
    }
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
