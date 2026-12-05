const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES } = require('./questions');
const { loadReviewedTranslationOverrides } = require('./scripts/compile-quiz-translations.cjs');

const cases = [
  ['premier_league', 'Quel joueur de Liverpool a marqué 32 buts en Premier League en 2017-2018 ?', 'Mohamed Salah', 2],
  ['la_liga', 'Quel joueur du Real Madrid a inscrit quatre buts lors de la victoire 4-3 contre Málaga en novembre 2008 ?', 'Gonzalo Higuaín', 2],
  ['fc_barcelone', 'Quel joueur a marqué un doublé lors de la victoire 3-0 du Barça contre Liverpool en demi-finale aller en 2019 ?', 'Lionel Messi', 2],
  ['foot_fr', "Quel joueur a inscrit le deuxième but de la victoire 3-0 de la France contre l'Ukraine en barrage retour du Mondial 2014 ?", 'Karim Benzema', 1],
  ['paris_saint_germain', 'Quel joueur a inscrit quatre buts lors de la victoire 5-0 du PSG contre Lyon en octobre 2018 ?', 'Kylian Mbappé', 0],
];

test('reviewed match facts retain their valid answer identity in French and have reviewed English prompts', () => {
  const { strings } = loadReviewedTranslationOverrides();
  for (const [topic, text, player, index] of cases) {
    const matches = CATEGORIES[topic].questions.filter(q => q.text === text);
    assert.equal(matches.length, 1, topic);
    assert.equal(matches[0].answers[matches[0].correct], player);
    assert.equal(matches[0].correct, index);
    assert.ok(strings[text], 'Reviewed English prompt missing: ' + topic);
  }
});

test('impossible four-goal match descriptions do not return through source-bank regeneration', () => {
  const texts = new Set(Object.values(CATEGORIES).flatMap(category => category.questions.map(q => q.text)));
  for (const old of [
    'Quel joueur de Manchester City a marqué 36 buts en Premier League en 2017-2018 ?',
    "Quel joueur du Real Madrid a inscrit un quadruplé lors d'un Clásico en février 2009 ?",
    'Quel joueur a marqué un quadruplé lors de ce fameux Barça-Liverpool de 2019 (match aller) ?',
    'Quel joueur a inscrit un quadruplé lors de France-Ukraine en barrage du Mondial 2014 ?',
    'Quel joueur a inscrit un quadruplé lors du match PSG 9-0 Guingamp en Ligue 1 en 2019 ?',
  ]) assert.equal(texts.has(old), false, old);
});
