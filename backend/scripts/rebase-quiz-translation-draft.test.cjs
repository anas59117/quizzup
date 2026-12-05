const test = require('node:test');
const assert = require('node:assert/strict');
const { buildTranslationCorpus } = require('./quiz-translation-corpus.cjs');
const { fingerprintQuestion } = require('../question-localization');
const { rebaseTranslationDraft } = require('./rebase-quiz-translation-draft.cjs');
const corpus = answers => buildTranslationCorpus({ one: { label: 'Thème', questions: [{ text: 'Quelle réponse ?', answers, correct: 0 }] } }, { fingerprintQuestion });
const previous = corpus(['A', 'B', 'C', 'D']);
const next = corpus(['A', 'E', 'C', 'D']);

test('only exact source strings survive a source-bank correction and changed questions remain flagged for review', () => {
  const rows = [{ source: 'Quelle réponse ?', en: 'Which answer?' }, { source: 'A', en: 'A', method: 'reviewed' }, { source: 'B', en: 'B' }];
  const original = structuredClone(rows);
  const result = rebaseTranslationDraft(previous, next, { sourceDigest: previous.sourceDigest, rows });
  assert.deepEqual(rows, original);
  assert.equal(result.sourceDigest, next.sourceDigest);
  assert.deepEqual(result.rows.map(row => row.source), ['Quelle réponse ?', 'A']);
  assert.equal(result.rows[1].method, 'reviewed');
  assert.ok(result.report.pendingStrings.includes('E'));
  assert.equal(result.report.removedRows, 1);
  assert.equal(result.report.changedQuestions.length, 1);
  assert.equal(result.report.changedQuestions[0].fingerprint, next.topics[0].questions[0].fingerprint);
  assert.equal(result.report.status, 'draft-requires-semantic-review');
});

test('stale manifests, unknown rows and conflicting translations cannot be rebound as trusted new content', () => {
  assert.throws(() => rebaseTranslationDraft(previous, next, { sourceDigest: 'wrong', rows: [] }), /Source digest/);
  assert.throws(() => rebaseTranslationDraft(previous, next, { sourceDigest: previous.sourceDigest, rows: [{ source: 'Not in source', en: 'x' }] }), /Unknown source/);
  assert.throws(() => rebaseTranslationDraft(previous, next, { sourceDigest: previous.sourceDigest,
    rows: [{ source: 'A', en: 'A' }, { source: 'A', en: 'Other' }] }), /Conflicting translation/);
  assert.throws(() => rebaseTranslationDraft(previous, { ...next, targetLanguage: 'de' }, { sourceDigest: previous.sourceDigest, rows: [] }), /Language mismatch/);
});

test('rebase verifies actual old and new corpus content before binding a checkpoint digest', () => {
  for (const position of ['previous', 'next']) {
    for (const mutate of [
      c => { c.topics[0].questions[0].source.correct = 1; },
      c => { c.topics[0].questions[0].source.image = '/changed.jpg'; },
      c => { c.topics[0].questions[0].fingerprint = 'a'.repeat(64); },
      c => { c.strings[0].source = 'Injected'; },
      c => { c.stats.questions++; },
    ]) {
      const oldCorpus = structuredClone(previous), newCorpus = structuredClone(next);
      mutate(position === 'previous' ? oldCorpus : newCorpus);
      assert.throws(() => rebaseTranslationDraft(oldCorpus, newCorpus,
        { sourceDigest: previous.sourceDigest, rows: [] }), /Invalid translation corpus/);
    }
  }
});
