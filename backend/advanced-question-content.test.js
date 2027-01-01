const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizzup-advanced-content-'));
process.env.DATA_DIR = dir;
const packs = require('./advanced-question-content');
const { CATEGORIES, categoryPool, getQuestions, selectProgressiveQuestions, isReleaseExcludedTopic } = require('./questions');
const { validateQuestions } = require('./content-validator');
const difficulty = require('./question-difficulty');
const { loadQuestionLocalizer, fingerprintQuestion } = require('./question-localization');
const { buildTranslationCorpus } = require('./scripts/quiz-translation-corpus.cjs');
const localizer = loadQuestionLocalizer();
const normalize = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();

test.after(async () => {
  await require('./json-writer').flushAllJsonWriters();
  fs.rmSync(dir, { recursive: true, force: true });
});

for (const [key, rows] of Object.entries(packs)) {
  test(`${key}: forty distinct sourced advanced questions are loaded with explicit difficulty`, () => {
    assert.equal(rows.length, 40);
    assert.equal(rows.filter(row => row.fr.difficulty === 'hard').length, 20);
    assert.equal(rows.filter(row => row.fr.difficulty === 'expert').length, 20);
    assert.deepEqual(validateQuestions(CATEGORIES[key].questions, { key }), []);
    assert.equal(new Set(rows.map(row => row.fr.fact)).size, rows.length);
    assert.ok(new Set(rows.map(row => row.fr.angle)).size >= 4);
    const pool = categoryPool(key);
    for (const row of rows) {
      assert.deepEqual(CATEGORIES[key].questions.find(q => q.text === row.fr.text), row.fr);
      assert.match(row.fr.fact, /^adv-20261218-/);
      assert.equal(new URL(row.fr.editorialSource).protocol, 'https:');
      assert.equal(row.evidence.url, row.fr.editorialSource);
      assert.equal(Object.hasOwn(row.fr, 'source'), false, 'Editorial URLs must not use the public image-source field');
      assert.ok(row.evidence.claim.trim().length >= 20);
      const loaded = pool.find(q => q.text === row.fr.text);
      assert.deepEqual(difficulty.get(loaded), {
        score: row.fr.difficulty === 'expert' ? .95 : .75, qualified: true,
      });
    }
  });

  test(`${key}: real English loader preserves every answer and shuffled scoring`, () => {
    for (const { fr, en } of rows) {
      assert.equal(en.answers.length, 4);
      assert.equal(new Set(en.answers.map(normalize)).size, 4);
      assert.ok(!/\b(?:quelle?|combien|pourquoi)\b/iu.test(en.text));
      for (let shift = 0; shift < 4; shift++) {
        const q = { ...fr, answers: [...fr.answers.slice(shift), ...fr.answers.slice(0, shift)],
          correct: (fr.correct + 4 - shift) % 4, category: CATEGORIES[key].label };
        assert.equal(fingerprintQuestion(q), fingerprintQuestion(fr));
        const view = localizer.localizeQuestion(q, 'en', key);
        assert.equal(view.text, en.text);
        assert.deepEqual(view.answers, [...en.answers.slice(shift), ...en.answers.slice(0, shift)]);
        assert.equal(view.answers[view.correct], en.answers[fr.correct]);
        for (const language of ['fr', 'en']) {
          const display = localizer.questionDisplay(q, language, key);
          for (const field of ['correct', 'evidence', 'source', 'editorialSource', 'fact', 'angle']) {
            assert.equal(Object.hasOwn(display, field), false, `${key}/${language}: leaked ${field}`);
          }
        }
      }
    }
  });

  test(`${key}: advanced players actually receive new hard and expert material`, () => {
    const pool = categoryPool(key);
    const added = new Set(rows.map(row => row.fr.text));
    const seen = new Set();
    for (let seed = 1; seed <= 40; seed++) {
      let state = seed;
      const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
      const selected = selectProgressiveQuestions(pool, 6, random, CATEGORIES[key].variety, {
        targetSkill: .9, avoidRecent: items => items, prefer: items => items,
      });
      assert.equal(selected.length, 6);
      assert.equal(new Set(selected.map(q => q.image || q.text)).size, 6);
      assert.ok(selected.some(q => q.difficulty === 'expert'));
      for (const q of selected) if (added.has(q.text)) seen.add(q.text);
    }
    assert.ok(seen.size >= 15, `${key}: too few added questions reached advanced matches: ${seen.size}`);
    assert.ok(rows.some(row => row.fr.difficulty === 'hard' && seen.has(row.fr.text)));
    assert.ok(rows.some(row => row.fr.difficulty === 'expert' && seen.has(row.fr.text)));
  });

  test(`${key}: persisted mastery drives the real game selector towards harder questions`, () => {
    const topics = require('./topic-stats');
    const player = `advanced-content-${key}`;
    topics.recordMastery(player, key, `advanced-evidence-${key}`,
      rows.map(row => ({ question: row.fr, correct: true })), 100000);
    assert.ok(topics.masteryRating(player, key) > .7);
    const advanced = [], beginner = [];
    const seeded = seed => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    // New questions join the existing pool; no individual random match is
    // required to contain an addition rather than an older expert question.
    for (let seed = 1; seed <= 20; seed++) {
      advanced.push(...getQuestions(6, key, seeded(seed), { participantIds: [player] }));
      beginner.push(...getQuestions(6, key, seeded(seed), { participantIds: [`new-content-${key}`] }));
    }
    const average = questions => questions.reduce((n, q) => n + difficulty.get(q).score, 0) / questions.length;
    assert.ok(average(advanced) > average(beginner), `${key}: stored mastery did not increase difficulty`);
    assert.ok(advanced.some(q => q.difficulty === 'expert' && rows.some(row => row.fr.text === q.text)));
  });
}

test('editorial source URLs never reveal answers in async challenge payloads', async () => {
  const { createAsyncChallenges } = require('./async-challenges');
  const challenge = { id: 'editorial-source-privacy', fromId: 'source-a', toId: 'source-b',
    category: 'qui_suis_je_nba', mode: 'async', status: 'accepted', expiresAt: 999999 };
  const file = path.join(dir, 'editorial-source-privacy.json');
  const store = createAsyncChallenges({ file, now: () => 1000, friends: () => true,
    getChallenge: () => challenge, onComplete() {} });
  store.create(challenge, packs.qui_suis_je_nba.slice(0, 6).map(row => row.fr));
  for (const [id, language] of [['source-a', 'fr'], ['source-b', 'en']]) {
    const payload = store.play(id, challenge.id, language).question;
    for (const field of ['source', 'editorialSource', 'fact', 'angle', 'correct', 'evidence']) {
      assert.equal(Object.hasOwn(payload, field), false, `${language}: leaked ${field}`);
    }
    assert.equal(JSON.stringify(payload).includes('hoophall.com'), false);
  }
  await store.flush();
});

test('legacy catalog matches the reviewed clarity corrections without changing the advanced additions', () => {
  const wording = require('./data/wording-patches/20261228.json').edits;
  const newKeys = new Set(['japon', 'egypte_antique', 'grece_antique', 'rome_antique', 'echecs', 'aviation', 'patisserie', 'meteo', 'volcans', 'insectes',
    ...require('../scripts/batch2-topic-metadata.cjs').map(([key]) => key),
    ...require('../scripts/batch3-topic-metadata.cjs').map(([key]) => key)]);
  const legacy = Object.fromEntries(Object.entries(CATEGORIES).filter(([key]) => !newKeys.has(key)).map(([key, category]) => [key, {
    ...category, questions: (packs[key] ? category.questions.slice(0, -packs[key].length) : category.questions)
      .map((q, index) => wording.find(edit => edit.topic === key && edit.index === index)?.original || q),
  }]));
  const corpus = buildTranslationCorpus(legacy, { fingerprintQuestion,
    excludedTopicKeys: Object.keys(legacy).filter(isReleaseExcludedTopic) });
  // Rebaseline the intentional 2026-12-26 clarity repairs in 32 banks.
  // Untouched rows have a separate pre-repair digest in question-clarity-content.test.js.
  // The added advanced packs are still checked separately above.
  assert.equal(corpus.sourceDigest, '80e520ba38a3b369de208b7d2f5635def84cb81d72f75b8ed2ee7f0ebf124df6');
  assert.equal(corpus.stats.questions, 40475);
});
