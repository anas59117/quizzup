const test = require('node:test');
const assert = require('node:assert/strict');
const questions = require('./data/neymar.json');
const { validateQuestions } = require('./content-validator');
const { loadQuestionLocalizer, fingerprintQuestion } = require('./question-localization');

test('Neymar questions are direct, self-contained prompts with comparable choices', () => {
  assert.equal(questions.length, 50);
  assert.deepEqual(validateQuestions(questions, { key: 'neymar', minimum: 50 }), []);
  for (const q of questions) {
    assert.doesNotMatch(q.text, /Dans «|quelle description correspond|quel repère/iu);
    assert.match(q.text, /Neymar/iu, 'The question must make sense without relying on the topic title');
    assert(q.text.length <= 165, q.text);
  }
  // A club question must not suggest countries, trophies or score lines.
  const santos = questions.find(q => /Avec quel club.*Libertadores/iu.test(q.text));
  assert(santos, 'A clear Libertadores club question is required');
  assert.deepEqual(new Set(santos.answers), new Set(['Santos', 'Flamengo', 'Palmeiras', 'Corinthians']));
  assert.equal(santos.answers[santos.correct], 'Santos');
  const comeback = questions.find(q => /score.*remontada/iu.test(q.text));
  assert(comeback);
  assert(comeback.answers.every(a => /^\d+-\d+$/u.test(a)));
  assert.equal(comeback.answers[comeback.correct], '6-1');
  const record = questions.find(q => /septembre 2023.*quel joueur/iu.test(q.text));
  assert(record);
  assert(record.answers.every(a => !/record/iu.test(a)), 'A player question needs player names, not record descriptions');
  assert.equal(record.answers[record.correct], 'Pelé');
});

test('Neymar English questions preserve the answer when choices are shuffled and keep sources private', () => {
  const localizer = loadQuestionLocalizer();
  for (const q of questions) {
    const en = localizer.localizeQuestion(q, 'en', 'neymar');
    assert.notEqual(en.text, q.text);
    assert.doesNotMatch(en.text, /which (?:career landmark|description)|In [«“]Neymar/iu);
    for (let shift = 1; shift < 4; shift++) {
      const shuffled = { ...q, answers: [...q.answers.slice(shift), ...q.answers.slice(0, shift)], correct: (q.correct - shift + 4) % 4 };
      assert.equal(fingerprintQuestion(shuffled), fingerprintQuestion(q));
      const translated = localizer.localizeQuestion(shuffled, 'en', 'neymar');
      assert.equal(translated.answers[translated.correct], en.answers[en.correct]);
    }
    const display = localizer.questionDisplay(q, 'en', 'neymar');
    for (const privateField of ['correct', 'fact', 'editorialSource']) assert(!Object.hasOwn(display, privateField));
  }
});

test('translation rebuilds keep the reviewed Neymar repairs and respect a narrowed corpus', () => {
  const { loadReviewedTranslationOverrides } = require('./scripts/compile-quiz-translations.cjs');
  const reviewed = require('./data/localization/en-neymar-reviewed.json').questions;
  const overrides = loadReviewedTranslationOverrides();
  const dictionary = require('./data/localization/en.json');
  assert.equal(Object.keys(reviewed).length, 39);
  const returnToSantos = questions.find(q => q.text === 'Quel club Neymar a-t-il retrouvé en 2025 ?');
  assert.equal(reviewed[fingerprintQuestion(returnToSantos)].text, 'Which club did Neymar return to in 2025?');
  for (const [key, translation] of Object.entries(reviewed)) {
    assert.deepEqual(overrides.questions[key], translation);
    assert.deepEqual(dictionary.questions[key], translation);
  }
  const q = questions[2], key = fingerprintQuestion(q);
  const limited = loadReviewedTranslationOverrides({ topics: [{ key: 'neymar', questions: [{ source: q, fingerprint: key }] }] });
  assert.deepEqual(limited.questions[key], reviewed[key]);
  assert.equal(limited.questions[fingerprintQuestion(questions[3])], undefined);
});
