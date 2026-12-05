const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { buildTranslationCorpus, validateTranslationCorpus } = require('./quiz-translation-corpus.cjs');

const fingerprintQuestion = q => crypto.createHash('sha256').update(JSON.stringify([
  q.text, q.image || '', [...q.answers].sort(), q.answers[q.correct],
])).digest('hex');
const question = () => ({ text: 'Quelle structure contient l’ADN ?', answers: ['Le noyau', 'La peau', 'Le sang', 'Le foie'], correct: 0,
  image: '/images/cellule.jpg', credit: { author: 'Source', licence: 'CC BY' }, angle: 'biology', fact: 'cell-nucleus', difficulty: 2 });
const options = { fingerprintQuestion, excludedTopicKeys: ['hidden'], englishLabels: { bio: 'Biology' } };

test('exports released questions with canonical identity and all metadata without mutating French content', () => {
  const categories = { bio: { label: 'Biologie', questions: [question()] }, hidden: { label: 'Excluded', questions: [question()] } };
  const before = structuredClone(categories);
  const out = buildTranslationCorpus(categories, options);
  assert.deepEqual(categories, before);
  assert.equal(out.topics.length, 1);
  assert.equal(out.topics[0].englishLabel, 'Biology');
  assert.deepEqual(out.topics[0].questions[0].source, before.bio.questions[0]);
  assert.equal(out.topics[0].questions[0].fingerprint, fingerprintQuestion(question()));
  assert.deepEqual(out.stats, { topics: 1, questions: 1, strings: 6 });
  assert.equal(out.strings.some(row => row.source === 'cell-nucleus'), false);
  assert.equal(out.strings.some(row => row.source === '/images/cellule.jpg'), false);
});

test('deduplicates translation strings while retaining roles and topic contexts', () => {
  const categories = { bio: { label: 'Biologie', questions: [question(), question()] }, other: { label: 'Autre', questions: [question()] } };
  const out = buildTranslationCorpus(categories, options);
  const row = out.strings.find(row => row.source === 'Le noyau');
  assert.equal(row.occurrences, 3);
  assert.deepEqual(row.roles, ['answer']);
  assert.deepEqual(row.topics, ['bio', 'other']);
  assert.equal(out.stats.questions, 3);
});

test('source digest is deterministic but invalidates stale translations after text or answer changes', () => {
  const a = { bio: { label: 'Biologie', questions: [question()] } };
  const first = buildTranslationCorpus(a, options);
  assert.equal(buildTranslationCorpus(structuredClone(a), options).sourceDigest, first.sourceDigest);
  a.bio.questions[0].answers[0] = 'Le noyau cellulaire';
  const changed = buildTranslationCorpus(a, options);
  assert.notEqual(changed.sourceDigest, first.sourceDigest);
  assert.notEqual(changed.topics[0].questions[0].fingerprint, first.topics[0].questions[0].fingerprint);
});

test('rejects invalid source questions rather than exporting corrupted answer mappings', () => {
  for (const patch of [{ correct: 4 }, { answers: ['a', 'a', 'c', 'd'] }, { text: '' }]) {
    assert.throws(() => buildTranslationCorpus({ bio: { label: 'Biologie', questions: [{ ...question(), ...patch }] } }, options), /Invalid source question/);
  }
});

const fixture = () => buildTranslationCorpus({ bio: { label: 'Biologie', questions: [question()] },
  other: { label: 'Autre', questions: [question()] } }, options);

test('validates a serialized corpus without mutation and returns the verified input', () => {
  const corpus = JSON.parse(JSON.stringify(fixture()));
  const before = structuredClone(corpus);
  assert.equal(validateTranslationCorpus(corpus), corpus);
  assert.deepEqual(corpus, before);
});

test('actual source changes invalidate a previously recorded digest including non-display metadata', () => {
  for (const patch of [{ text: 'Autre question ?' }, { correct: 1 },
    { answers: ['Noyau', 'Peau', 'Sang', 'Foie'] }, { image: '/other.jpg' },
    { credit: { author: 'Changed', licence: 'CC BY' } }, { angle: 'changed' },
    { fact: 'changed' }, { difficulty: 3 }]) {
    const corpus = fixture();
    Object.assign(corpus.topics[0].questions[0].source, patch);
    assert.throws(() => validateTranslationCorpus(corpus), /Invalid translation corpus/);
  }
});

test('checks stored fingerprints, indices, topic identity and inventory against real source content', () => {
  const mutations = [
    c => { c.topics[0].questions[0].fingerprint = 'a'.repeat(64); },
    c => { c.topics[0].questions[0].index = 8; },
    c => { c.topics[0].key = 'renamed'; },
    c => { c.topics[0].label = 'Changed'; },
    c => { c.topics[1].key = c.topics[0].key; },
    c => { c.topics.reverse(); },
    c => { c.strings.pop(); },
    c => { c.strings.push({ source: 'Injected', occurrences: 1, roles: ['answer'], topics: ['bio'] }); },
    c => { c.strings[0].source = 'Changed'; },
    c => { c.strings[0].occurrences++; },
    c => { c.strings[0].roles = ['wrong']; },
    c => { c.strings[0].topics = ['wrong']; },
    c => { c.stats.topics++; }, c => { c.stats.questions++; }, c => { c.stats.strings++; },
    c => { c.sourceDigest = 'a'.repeat(64); },
  ];
  for (const mutate of mutations) {
    const corpus = fixture(); mutate(corpus);
    assert.throws(() => validateTranslationCorpus(corpus), /Invalid translation corpus/);
  }
});

test('rejects malformed or wrong-language corpus envelopes', () => {
  for (const patch of [{ version: 2 }, { sourceLanguage: 'en' }, { targetLanguage: 'de' },
    { topics: {} }, { strings: null }, { stats: null }, { sourceDigest: undefined }]) {
    assert.throws(() => validateTranslationCorpus({ ...fixture(), ...patch }), /Invalid translation corpus/);
  }
  assert.throws(() => validateTranslationCorpus(null), /Invalid translation corpus/);
});
