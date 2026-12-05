const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { fingerprintQuestion, createQuestionLocalizer } = require('../question-localization');
const { reviewedPortraitQuestions } = require('./portrait-quiz-translations.cjs');

const source = { text: 'Qui est ce joueur ?', answers: ['Granit Xhaka', 'Konrad Laimer', 'Kylian Mbappé', 'Pierre-Emerick Aubameyang'],
  correct: 2, image: '/player.jpg', format: 'portrait', fact: 'portrait:/player.jpg', credit: { author: 'Photo author' } };
const corpusFor = questions => buildTranslationCorpus({ people: { label: 'Personnes', questions } }, { fingerprintQuestion });

test('portrait names and reviewed prompts preserve scoring, order and artwork without global word overrides', () => {
  const corpus = corpusFor([source]);
  const questions = reviewedPortraitQuestions(corpus);
  const localizer = createQuestionLocalizer({ version: 1, language: 'en', strings: {}, questions });
  const view = localizer.localizeQuestion(source, 'en', 'people');
  assert.equal(view.text, 'Who is this player?');
  assert.deepEqual(view.answers, source.answers);
  assert.equal(view.correct, source.correct);
  assert.deepEqual(view.credit, source.credit);
  assert.equal(view.image, source.image);
  assert.equal(source.text, 'Qui est ce joueur ?');
});

test('person-name copying requires authored portrait metadata and an explicitly reviewed person prompt', () => {
  for (const change of [{ format: undefined }, { image: undefined }, { text: 'Quel pays est-ce ?' }, { text: 'Qui est cette personne inconnue ?' }]) {
    assert.deepEqual(reviewedPortraitQuestions(corpusFor([{ ...source, ...change }])), {});
  }
});

test('reviewed English scientific names take precedence over French exonyms', () => {
  const q = { ...source, text: 'Qui est ce/cette scientifique ?',
    answers: ['Galilée', 'Léonard de Vinci', 'Jean Bernoulli', 'Constantin Tsiolkovski'] };
  const questions = reviewedPortraitQuestions(corpusFor([q]));
  const view = createQuestionLocalizer({ version: 1, language: 'en', strings: {}, questions }).localizeQuestion(q, 'en');
  assert.equal(view.text, 'Who is this scientist?');
  assert.deepEqual(view.answers, ['Galileo', 'Leonardo da Vinci', 'Johann Bernoulli', 'Konstantin Tsiolkovsky']);
  assert.equal(view.correct, 2);
});
