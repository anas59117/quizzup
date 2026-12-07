const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { fingerprintQuestion } = require('../question-localization');
const { auditQuizLocalization } = require('./audit-quiz-localization.cjs');

function fixture() {
  const q = { text: 'Quelle couleur ?', answers: ['Bleu', 'Rouge', 'Vert', 'Noir'], correct: 1,
    image: '/photo.jpg', credit: { author: 'A' }, fact: 'red', difficulty: 'easy' };
  const corpus = buildTranslationCorpus({ colors: { label: 'Couleurs', questions: [q] } }, { fingerprintQuestion });
  const dictionary = { version: 1, language: 'en', sourceDigest: corpus.sourceDigest,
    reviewStatus: 'draft-requires-semantic-review', strings: {
      'Quelle couleur ?': 'Which color?', Bleu: 'Blue', Rouge: 'Red', Vert: 'Green', Noir: 'Black',
    }, topics: { colors: { label: 'Colors' } } };
  return { corpus, dictionary };
}

test('audits all display fields and shuffled scoring without approving a draft', () => {
  const { corpus, dictionary } = fixture();
  const before = structuredClone({ corpus, dictionary });
  const report = auditQuizLocalization(corpus, dictionary);
  assert.equal(report.questionsChecked, 1);
  assert.equal(report.errors.length, 0);
  assert.equal(report.warnings.length, 0);
  assert.equal(report.reviewStatus, 'draft-requires-semantic-review');
  assert.equal(report.scope, 'automated-display-integrity-only');
  assert.deepEqual({ corpus, dictionary }, before);
});

test('rejects stale dictionary provenance and tampered corpus before auditing', () => {
  const { corpus, dictionary } = fixture();
  assert.throws(() => auditQuizLocalization(corpus, { ...dictionary, sourceDigest: 'old' }), /Source digest/);
  corpus.topics[0].questions[0].source.correct = 2;
  assert.throws(() => auditQuizLocalization(corpus, dictionary), /Invalid translation corpus/);
});

test('reports missing translations, decoding corruption and unchanged French prompts', () => {
  for (const [value, code] of [[undefined, 'QUESTION_TRANSLATION_MISSING'], ['Which ⁇?', 'UNKNOWN_TRANSLATION_TOKEN'],
    ['Quelle couleur ?', 'UNTRANSLATED_QUESTION']]) {
    const { corpus, dictionary } = fixture();
    if (value === undefined) delete dictionary.strings['Quelle couleur ?'];
    else dictionary.strings['Quelle couleur ?'] = value;
    const report = auditQuizLocalization(corpus, dictionary);
    assert.ok(report.errors.some(error => error.code === code));
  }
});

test('detects cross-question translated answer conflicts with identical visible choices', () => {
  const { corpus: initial, dictionary } = fixture();
  const q = initial.topics[0].questions[0].source;
  const corpus = buildTranslationCorpus({ colors: { label: 'Couleurs', questions: [q, { ...q, correct: 2 }] } }, { fingerprintQuestion });
  dictionary.sourceDigest = corpus.sourceDigest;
  const report = auditQuizLocalization(corpus, dictionary);
  assert.ok(report.errors.some(error => error.code === 'CONFLICTING_CORRECT_ANSWERS'));
});

test('lost negation is a review warning even with complete structural coverage', () => {
  const { corpus: initial, dictionary } = fixture();
  const text = "Quelle couleur n'est pas présente ?";
  const q = { ...initial.topics[0].questions[0].source, text };
  const corpus = buildTranslationCorpus({ colors: { label: 'Couleurs', questions: [q] } }, { fingerprintQuestion });
  dictionary.sourceDigest = corpus.sourceDigest;
  dictionary.strings[text] = 'Which color is present?';
  const report = auditQuizLocalization(corpus, dictionary);
  assert.equal(report.errors.length, 0);
  assert.ok(report.warnings.some(warning => warning.code === 'NEGATION_REVIEW'));
});
