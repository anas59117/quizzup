const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { fingerprintQuestion, createQuestionLocalizer } = require('../question-localization');
const { repairDraftTerminology } = require('./repair-quiz-terminology.cjs');
const q = { text: 'Qui est Fleur ?', answers: ['Fleur', 'Marge', 'Victoire', 'Scorpius'], correct: 0, image: '/photo.jpg' };
const corpus = buildTranslationCorpus({ hp: { label: 'HP', questions: [q] } }, { fingerprintQuestion });
const rows = [{ source: 'Fleur', en: 'Flower' }, { source: 'Marge', en: 'Margin' }, { source: q.text, en: 'Who is Flower?' }];
const dictionary = { version: 1, language: 'en', reviewStatus: 'draft-requires-semantic-review',
  strings: { ...Object.fromEntries(rows.map(x => [x.source, x.en])), Victoire: 'Victory', Scorpius: 'Scorpion' },
  topics: { hp: { strings: { Fleur: 'Fleur', Marge: 'Marge', Victoire: 'Victoire', Scorpius: 'Scorpius' } } }, questions: {} };

test('reviewed topic terms repair known model signatures inside source-supported prompts', () => {
  const { dictionary: repaired, repairs } = repairDraftTerminology(corpus, dictionary, { hp: { Fleur: 'Fleur' } }, rows);
  const view = createQuestionLocalizer(repaired).localizeQuestion(q, 'en', 'hp');
  assert.equal(view.text, 'Who is Fleur?');
  assert.deepEqual(view.answers, q.answers);
  assert.equal(view.correct, q.correct);
  assert.equal(view.image, q.image);
  assert.equal(repaired.reviewStatus, 'draft-requires-semantic-review');
  assert.equal(repairs.length, 1);
  assert.equal(dictionary.questions[corpus.topics[0].questions[0].fingerprint], undefined);
});

test('no change is permitted outside the topic or without the French source term', () => {
  assert.deepEqual(repairDraftTerminology(corpus, dictionary, { other: { Fleur: 'Fleur' } }, rows).repairs, []);
  assert.deepEqual(repairDraftTerminology(corpus, dictionary, { hp: { Marge: 'Marge' } }, rows).repairs, []);
});

test('ambiguous translated signatures and absent standalone translations remain for review', () => {
  const ambiguous = [...rows, { source: 'Autre nom', en: 'Flower' }];
  assert.deepEqual(repairDraftTerminology(corpus, dictionary, { hp: { Fleur: 'Fleur', 'Autre nom': 'Other name' } }, ambiguous).repairs, []);
  assert.deepEqual(repairDraftTerminology(corpus, dictionary, { hp: { Fleur: 'Fleur' } }, []).repairs, []);
});

test('an explicitly reviewed question has priority over inferred terminology repairs', () => {
  const edited = structuredClone(dictionary);
  edited.questions[fingerprintQuestion(q)] = { text: 'Which character is Flower?' };
  const result = repairDraftTerminology(corpus, edited, { hp: { Fleur: 'Fleur' } }, rows);
  assert.equal(result.dictionary.questions[fingerprintQuestion(q)].text, 'Which character is Flower?');
  assert.deepEqual(result.repairs, []);
});

test('a shared canonical fingerprint cannot leak topic-specific wording into another category', () => {
  const shared = buildTranslationCorpus({ hp: { label: 'HP', questions: [q] }, other: { label: 'Other', questions: [q] } }, { fingerprintQuestion });
  const result = repairDraftTerminology(shared, dictionary, { hp: { Fleur: 'Fleur' } }, rows);
  assert.deepEqual(result.repairs, []);
  assert.deepEqual(result.dictionary.questions, {});
});

test('reviewed whole-field mappings at global or topic scope cannot be overwritten by inferred terms', () => {
  const question = { ...q, text: 'Quelle fleur Fleur tient-elle ?' };
  const source = corpusForReview(question);
  const edited = structuredClone(dictionary);
  const text = 'Which flower does Fleur hold?';
  edited.strings[question.text] = text;
  for (const reviewed of [{ strings: { [question.text]: text } }, { topics: { hp: { strings: { [question.text]: text } } } }]) {
    const result = repairDraftTerminology(source, edited, { hp: { Fleur: 'Fleur' } }, rows, reviewed);
    assert.equal(createQuestionLocalizer(result.dictionary).localizeQuestion(question, 'en', 'hp').text, text);
    assert.deepEqual(result.repairs, []);
  }
});

function corpusForReview(question) {
  return buildTranslationCorpus({ hp: { label: 'HP', questions: [question] } }, { fingerprintQuestion });
}
