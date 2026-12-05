const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizz-async-language-'));
process.env.DATA_DIR = dir;
process.env.QUIZZUP_EN_TRANSLATIONS_FILE = path.join(dir, 'en.json');
fs.writeFileSync(process.env.QUIZZUP_EN_TRANSLATIONS_FILE, JSON.stringify({
  version: 1, language: 'en',
  strings: { 'Qui ?': 'Who?', 'Un': 'One', Deux: 'Two', Trois: 'Three', Quatre: 'Four' },
  topics: {}, questions: {},
}));
const { createAsyncChallenges } = require('./async-challenges');
const questions = Array.from({ length: 6 }, () => ({
  question: 'Qui ?', answers: ['Trois', 'Un', 'Quatre', 'Deux'], correct: 3,
  image: '/legacy.png', credit: 'Legacy photographer',
}));

function setup(suffix) {
  let now = 1000;
  const challenge = { id: suffix, fromId: 'a', toId: 'b', category: 'movies',
    mode: 'async', status: 'accepted', expiresAt: 999999 };
  const options = { file: path.join(dir, `${suffix}.json`), now: () => now,
    friends: () => true, getChallenge: () => challenge, onComplete() {} };
  const store = createAsyncChallenges(options);
  store.create(challenge, questions);
  return { store, options, challenge, tick: n => { now += n; } };
}

test('async participants share shuffled canonical choices with independent frozen languages', async () => {
  const x = setup('mixed');
  const fr = x.store.play('a', 'mixed', 'fr');
  const en = x.store.play('b', 'mixed', 'en');
  assert.equal(fr.question.question, 'Qui ?');
  assert.equal(en.question.question, 'Who?');
  assert.deepEqual(en.question.answers, ['Three', 'One', 'Four', 'Two']);
  assert.equal(en.question.image, '/legacy.png');
  assert.equal(en.question.credit, 'Legacy photographer');
  assert.equal(en.question.correct, undefined);
  assert.equal(en.question.opensInMs, fr.question.opensInMs);
  x.tick(2050);
  const frNext = x.store.answer('a', 'mixed', 0, 3, 'en');
  const enNext = x.store.answer('b', 'mixed', 0, 3, 'fr');
  assert.equal(frNext.question.question, 'Qui ?');
  assert.equal(enNext.question.question, 'Who?');
  assert.equal(enNext.feedback.correctIndex, 3);
  assert.equal(enNext.feedback.correct, true);
  assert.equal(frNext.score, enNext.score);
  await x.store.flush();
  const persisted = JSON.parse(fs.readFileSync(x.options.file, 'utf8'))[0];
  assert.equal(persisted.questions[0].question, 'Qui ?');
  assert.deepEqual(persisted.questions[0].answers, ['Trois', 'Un', 'Quatre', 'Deux']);
  assert.equal(persisted.players[1].questionLanguage, 'en');
  assert.equal(persisted.players[1].questionDisplays[0].text, 'Who?');
});

test('persisted English attempt resumes without its dictionary and ignores a new preference', async () => {
  const x = setup('restart');
  x.store.play('b', 'restart', 'en');
  await x.store.flush();
  const script = `const {createAsyncChallenges}=require('./async-challenges');
    const c=${JSON.stringify(x.challenge)};
    const s=createAsyncChallenges({file:${JSON.stringify(x.options.file)},now:()=>2000,
      friends:()=>true,getChallenge:()=>c,onComplete(){}});
    process.stdout.write(JSON.stringify(s.play('b','restart','fr')));`;
  const child = spawnSync(process.execPath, ['-e', script], { cwd: __dirname,
    env: { ...process.env, QUIZZUP_EN_TRANSLATIONS_FILE: path.join(dir, 'missing.json') },
    encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  const resumed = JSON.parse(child.stdout);
  assert.equal(resumed.question.question, 'Who?');
  assert.deepEqual(resumed.question.answers, ['Three', 'One', 'Four', 'Two']);
  assert.equal(resumed.question.opensInMs, 1050);
});

test('legacy already-open async attempts stay French while untouched legacy attempts may choose English', async () => {
  const x = setup('legacy');
  await x.store.flush();
  const data = JSON.parse(fs.readFileSync(x.options.file, 'utf8'));
  data[0].players[0].opensAt = 3050;
  fs.writeFileSync(x.options.file, JSON.stringify(data));
  const resumed = createAsyncChallenges(x.options);
  assert.equal(resumed.play('a', 'legacy', 'en').question.question, 'Qui ?');
  assert.equal(resumed.play('b', 'legacy', 'en').question.question, 'Who?');
});

test('missing async translation fails before opening or freezing the attempt', async () => {
  const x = setup('missing');
  const bad = questions.map((q, i) => i === 5 ? { ...q, question: 'Absent' } : q);
  const store = createAsyncChallenges({ ...x.options, file: path.join(dir, 'bad.json') });
  store.create(x.challenge, bad);
  assert.throws(() => store.play('a', 'missing', 'en'), { code: 'QUESTION_TRANSLATION_MISSING' });
  await store.flush();
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'bad.json'), 'utf8'))[0];
  assert.equal(saved.players[0].opensAt, null);
  assert.equal(saved.players[0].questionLanguage, undefined);
  assert.equal(store.play('a', 'missing', 'fr').question.question, 'Qui ?');
});

test('incomplete persisted English display snapshots fail instead of reverting to French', async () => {
  const x = setup('incomplete');
  x.store.play('a', 'incomplete', 'en');
  await x.store.flush();
  const saved = JSON.parse(fs.readFileSync(x.options.file, 'utf8'));
  const displays = saved[0].players[0].questionDisplays;
  for (const broken of [[], [null, ...displays.slice(1)], [{ ...displays[0], answers: ['Same', ' same ', 'B', 'C'] }, ...displays.slice(1)]]) {
    saved[0].players[0].questionDisplays = broken;
    fs.writeFileSync(x.options.file, JSON.stringify(saved));
    const resumed = createAsyncChallenges(x.options);
    assert.throws(() => resumed.play('a', 'incomplete', 'fr'), { code: 'QUESTION_TRANSLATION_UNAVAILABLE' });
  }
});
