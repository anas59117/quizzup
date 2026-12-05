const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { fingerprintQuestion, createQuestionLocalizer } = require('../question-localization');
const { compileQuizTranslations } = require('./compile-quiz-translations.cjs');

const original = { text: 'Quelle structure contient l’ADN ?', answers: ['Le noyau', 'La peau', 'Le sang', 'Le foie'], correct: 0,
  image: '/cell.jpg', credit: 'Photographer', fact: 'nucleus', angle: 'biology', difficulty: 2 };
function fixture() {
  const corpus = buildTranslationCorpus({ biology: { label: 'Biologie', questions: [original] } }, { fingerprintQuestion });
  return { corpus, sourceDigest: corpus.sourceDigest, rows: [
    { source: original.text, en: 'Which structure contains DNA?' }, { source: 'Le noyau', en: 'The nucleus' },
    { source: 'La peau', en: 'The skin' }, { source: 'Le sang', en: 'Blood' }, { source: 'Le foie', en: 'The liver' },
  ] };
}
const options = { englishLabels: { biology: 'Biology' } };

test('compiles source-bound drafts while preserving canonical answer identity and metadata', () => {
  const { corpus, rows, sourceDigest } = fixture();
  const result = compileQuizTranslations(corpus, { sourceDigest, rows }, options);
  assert.equal(result.report.structurallyComplete, true);
  assert.equal(result.report.status, 'draft-requires-semantic-review');
  const view = createQuestionLocalizer(result.dictionary).localizeQuestion({ ...original, category: 'Biologie' }, 'en', 'biology');
  assert.deepEqual(view.answers, ['The nucleus', 'The skin', 'Blood', 'The liver']);
  for (const key of ['correct', 'image', 'credit', 'fact', 'angle', 'difficulty']) assert.deepEqual(view[key], original[key]);
  assert.equal(view.category, 'Biology');
  assert.equal(original.answers[0], 'Le noyau');
});

test('rejects stale inputs and conflicting duplicate source translations', () => {
  const { corpus, rows, sourceDigest } = fixture();
  assert.throws(() => compileQuizTranslations(corpus, { sourceDigest: 'old', rows }, options), /Source digest/);
  assert.throws(() => compileQuizTranslations(corpus, { sourceDigest, rows: [...rows, { source: 'Le noyau', en: 'Kernel' }] }, options), /Conflicting translation/);
});

test('recorded digest cannot authorize changed scoring, metadata or string inventory', () => {
  const { corpus, rows, sourceDigest } = fixture();
  for (const tamper of [
    value => { value.topics[0].questions[0].source.correct = 1; },
    value => { value.topics[0].questions[0].source.credit = 'Different author'; },
    value => { value.topics[0].questions[0].fingerprint = '0'.repeat(64); },
    value => { value.strings.pop(); },
  ]) {
    const changed = structuredClone(corpus);
    tamper(changed);
    assert.throws(() => compileQuizTranslations(changed, { sourceDigest, rows }, options), /Invalid translation corpus/);
  }
});

test('reports incomplete coverage and English answer collisions rather than claiming readiness', () => {
  const { corpus, rows, sourceDigest } = fixture();
  const partial = compileQuizTranslations(corpus, { sourceDigest, rows: rows.slice(1) }, options);
  assert.equal(partial.report.structurallyComplete, false);
  assert.ok(partial.report.failures.some(row => row.code === 'QUESTION_TRANSLATION_MISSING'));
  rows[2].en = 'The nucleus';
  const collision = compileQuizTranslations(corpus, { sourceDigest, rows }, options);
  assert.equal(collision.report.structurallyComplete, false);
  assert.equal(collision.report.failures[0].code, 'QUESTION_TRANSLATION_DUPLICATE_ANSWERS');
});

test('unknown Unicode tokens and decoding corruption block structural readiness', () => {
  const { corpus, rows, sourceDigest } = fixture();
  for (const broken of ['The ⁇', 'The \uFFFD']) {
    rows[1].en = broken;
    const result = compileQuizTranslations(corpus, { sourceDigest, rows }, options);
    assert.equal(result.report.structurallyComplete, false);
    assert.equal(result.report.failures[0].code, 'UNKNOWN_TRANSLATION_TOKEN');
  }
});

test('topic and fingerprint corrections override model output without changing other topics', () => {
  const { corpus, rows, sourceDigest } = fixture();
  rows[1].en = 'The kernel';
  const overrides = { topics: { biology: { strings: { 'Le noyau': 'The nucleus' } } },
    questions: { [corpus.topics[0].questions[0].fingerprint]: { text: 'Where is DNA stored?' } } };
  const result = compileQuizTranslations(corpus, { sourceDigest, rows }, { ...options, overrides });
  const view = createQuestionLocalizer(result.dictionary).localizeQuestion(original, 'en', 'biology');
  assert.equal(view.text, 'Where is DNA stored?');
  assert.equal(view.answers[0], 'The nucleus');
});

test('flags numerical or formula corruption for semantic review', () => {
  const q = { text: 'Quelle équation ?', answers: ['x²+y²=r²', '3', '4', '5'], correct: 0 };
  const corpus = buildTranslationCorpus({ math: { label: 'Maths', questions: [q] } }, { fingerprintQuestion });
  const rows = [{ source: q.text, en: 'Which equation?' }, { source: q.answers[0], en: 'x2+y2=r2' },
    ...q.answers.slice(1).map(source => ({ source, en: source }))];
  const result = compileQuizTranslations(corpus, { sourceDigest: corpus.sourceDigest, rows }, { englishLabels: { math: 'Mathematics' } });
  assert.ok(result.report.warnings.some(row => row.code === 'FORMULA_CHANGED'));
  assert.equal(result.report.status, 'draft-requires-semantic-review');
});

test('reviewed name repairs preserve the answer mapping while the full dictionary stays a draft', () => {
  const questions = [
    { text: 'Où joue Paquetá ?', answers: ['Club A', 'Club B', 'Club C', 'Club D'], correct: 1 },
    { text: 'Quel nom ?', answers: ['Paquetá', 'A', 'B', 'C'], correct: 0 },
  ];
  const corpus = buildTranslationCorpus({ sports: { label: 'Sport', questions } }, { fingerprintQuestion });
  const strings = { 'Où joue Paquetá ?': 'Where does Package ⁇ play?', 'Quel nom ?': 'Which name?', Paquetá: 'Package ⁇' };
  for (const q of questions) for (const answer of q.answers) if (!strings[answer]) strings[answer] = answer;
  const rows = Object.entries(strings).map(([source, en]) => ({ source, en }));
  const result = compileQuizTranslations(corpus, { sourceDigest: corpus.sourceDigest, rows }, {
    englishLabels: { sports: 'Sport' }, identities: { Paquetá: 'Paquetá' },
  });
  assert.equal(result.report.structurallyComplete, true);
  assert.equal(result.dictionary.strings['Où joue Paquetá ?'], 'Where does Paquetá play?');
  assert.equal(result.dictionary.strings.Paquetá, 'Paquetá');
  assert.ok(result.report.nameRepairs.length >= 1);
  assert.equal(result.dictionary.reviewStatus, 'draft-requires-semantic-review');
});
