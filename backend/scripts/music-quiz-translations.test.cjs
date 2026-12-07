const test = require('node:test');
const assert = require('node:assert/strict');
const { fingerprintQuestion, createQuestionLocalizer } = require('../question-localization');
const { reviewedMusicQuestions } = require('./music-quiz-translations.cjs');

const q = (text, answers = ['Comme prévu', 'Destin', 'M.I.L.S', 'Jefe']) => ({ text, answers, correct: 0 });
const corpus = (key, question) => ({ topics: [{ key, questions: [{ source: question, fingerprint: fingerprintQuestion(question) }] }] });

test('album and song names retain original spelling instead of literal translations', () => {
  const question = q('Sur quel album figure « Elle m\u0027a eu » ?');
  const questions = reviewedMusicQuestions(corpus('ninho', question));
  const en = createQuestionLocalizer({ version: 1, language: 'en', strings: {}, questions }).localizeQuestion(question, 'en', 'ninho');
  assert.equal(en.text, 'Which album features “Elle m\u0027a eu”?');
  assert.deepEqual(en.answers, question.answers);
  assert.equal(en.correct, question.correct);
});

test('opening-track and performer templates keep the album and track titles intact', () => {
  for (const [source, expected] of [
    ['Quel titre ouvre l\u0027album « Racine carrée » ?', 'Which track opens the album “Racine carrée”?'],
    ['Quel titre est interprété par le groupe Metallica ?', 'Which song is performed by the band Metallica?'],
    ['Quel titre solo est interprété par Jisoo ?', 'Which solo song is performed by Jisoo?'],
  ]) {
    const question = q(source);
    const override = reviewedMusicQuestions(corpus('music', question))[fingerprintQuestion(question)];
    assert.equal(override.text, expected);
    assert.deepEqual(Object.values(override.answers), question.answers);
  }
});

test('unrelated topics and prompts asking for a translation are not title identity evidence', () => {
  const question = q('Sur quel album figure « Elle m\u0027a eu » ?');
  assert.deepEqual(reviewedMusicQuestions(corpus('movies', question)), {});
  assert.deepEqual(reviewedMusicQuestions(corpus('ninho', q('Comment traduire ce titre en anglais ?'))), {});
});

test('reviewed legacy unquoted album prompts and ASCII-quoted song prompts retain work titles', () => {
  for (const [topic, source, expected] of [
    ['damso', "Quel titre ouvre l'album Batterie faible ?", 'Which track opens the album “Batterie faible”?'],
    ['damso', "Quel titre ouvre l'album Ipséité ?", 'Which track opens the album “Ipséité”?'],
    ['musique_annees_2010', 'Sur quel album figure Formation ?', 'Which album features “Formation”?'],
    ['drake', "Sur quel album figure le titre 'Hotline Bling' ?", 'Which album features “Hotline Bling”?'],
  ]) {
    const question = q(source);
    const override = reviewedMusicQuestions(corpus(topic, question))[fingerprintQuestion(question)];
    assert.equal(override?.text, expected);
    assert.deepEqual(Object.values(override.answers), question.answers);
  }
});
