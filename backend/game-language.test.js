const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { spawnSync } = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'quizz-game-language-'));
process.env.DATA_DIR = directory;
process.env.QUIZZUP_EN_TRANSLATIONS_FILE = path.join(directory, 'en.json');
const { CATEGORIES, questionKey } = require('./questions');
const strings = Object.fromEntries(CATEGORIES.movies.questions.flatMap(q =>
  [q.text, ...q.answers].map(text => [text, `EN: ${text}`])));
fs.writeFileSync(process.env.QUIZZUP_EN_TRANSLATIONS_FILE, JSON.stringify({
  version: 1, language: 'en', strings, topics: { movies: { label: 'Cinema' } }, questions: {},
}));
const game = require('./game');
const analytics = require('./category-stats');

function socket(lang) {
  return { questionLanguage: lang, presentationVersion: 1, readyState: 1, messages: [],
    send(value) { this.messages.push(JSON.parse(value)); } };
}
afterEach(() => {
  game.activeGames.clear(); game.playerSessions.clear(); game.startingClients.clear();
});

async function setup(t, languages = ['fr', 'en'], category = 'movies') {
  let now = 10000;
  const timers = [];
  t.mock.method(performance, 'now', () => now);
  t.mock.method(global, 'setTimeout', (fn, delay) => {
    const timer = { fn, delay, unref() {} }; timers.push(timer); return timer;
  });
  t.mock.method(global, 'clearTimeout', () => {});
  t.mock.method(analytics, 'recordStart', () => {});
  const players = languages.map((lang, i) => ({
    ws: socket(lang), id: `language-p${i}`, clientId: `language-u${i}`, name: `Player${i}`,
  }));
  await game.startGame(players, category);
  return { g: [...game.activeGames.values()][0], players, timers, tick: n => { now += n; } };
}

test('shared duel sends different text but identical answer positions, deadlines and scoring', async t => {
  const { g, players, timers, tick } = await setup(t);
  const canonical = structuredClone(g.questions[0]);
  assert.equal(players[0].ws.messages.find(m => m.type === 'round_intro').category, 'Cinéma');
  assert.equal(players[1].ws.messages.find(m => m.type === 'round_intro').category, 'Cinema');
  timers[0].fn();
  const fr = players[0].ws.messages.find(m => m.type === 'question');
  const en = players[1].ws.messages.find(m => m.type === 'question');
  assert.equal(fr.question, canonical.text);
  assert.equal(en.question, `EN: ${canonical.text}`);
  assert.deepEqual(fr.answers, canonical.answers);
  assert.deepEqual(en.answers, canonical.answers.map(answer => `EN: ${answer}`));
  assert.equal(en.timeLimit, fr.timeLimit);
  assert.equal(en.answerOpensInMs, fr.answerOpensInMs);
  assert.equal(en.remainingMs, fr.remainingMs);
  assert.equal(en.correct, undefined);
  assert.equal(en.fact, undefined);
  assert.equal(en._categoryKey, undefined);
  assert.equal(questionKey(g.questions[0]), questionKey(canonical));
  tick(2050);
  game.recordAnswer(g, players[0].id, canonical.correct);
  game.recordAnswer(g, players[1].id, canonical.correct);
  assert.equal(g.roundAnswers[players[0].id].points, g.roundAnswers[players[1].id].points);
  assert.equal(g.roundAnswers[players[1].id].correct, true);
  assert.deepEqual(g.questions[0], canonical);
  assert.equal(g.roundResults[0][1].question.text, canonical.text);
});

test('preference changes and reconnect preserve the participant language for every replay', async t => {
  const { g, players, timers, tick } = await setup(t);
  const canonical = structuredClone(g.questions[0]);
  players[1].ws.questionLanguage = 'fr';
  timers[0].fn();
  const start = g.questionStart;
  g.players[1].connected = false; g.players[1].ws = null;
  const reconnected = socket('fr');
  tick(1000);
  assert.equal(game.reconnectPlayer(players[1].clientId, reconnected, 'en-reconnected'), true);
  const replay = reconnected.messages.find(m => m.type === 'question');
  assert.equal(replay.question, `EN: ${canonical.text}`);
  assert.deepEqual(replay.answers, canonical.answers.map(a => `EN: ${a}`));
  assert.equal(g.questionStart, start);
  assert.equal(replay.answerOpensInMs, 1050);
  tick(1050);
  game.recordAnswer(g, players[0].id, canonical.correct);
  game.recordAnswer(g, 'en-reconnected', canonical.correct);
  g.players[1].connected = false; g.players[1].ws = null;
  const revealed = socket('fr');
  game.reconnectPlayer(players[1].clientId, revealed, 'en-revealed');
  assert.equal(revealed.messages.find(m => m.type === 'question').question, `EN: ${canonical.text}`);
  assert.equal(revealed.messages.find(m => m.type === 'question').remainingMs, 0);
  assert.equal(revealed.messages.at(-1).correctIndex, canonical.correct);
});

test('missing English topic coverage leaves no active or starting session', async t => {
  await assert.rejects(() => setup(t, ['fr', 'en'], 'science'), { code: 'QUESTION_TRANSLATION_MISSING' });
  assert.equal(game.activeGames.size, 0);
  assert.equal(game.playerSessions.size, 0);
  assert.equal(game.startingClients.size, 0);
});

test('random bilingual matches choose only usable English topics', async t => {
  const { g } = await setup(t, ['en', 'fr'], null);
  assert.equal(g.categoryKey, 'movies');
});

test('old and unsupported-language clients keep permissive French presentation', async t => {
  const { g, players, timers } = await setup(t, [undefined, 'es']);
  g.questions[0].answers = ['a', 'b', 'c'];
  timers[0].fn();
  for (const player of players) {
    const payload = player.ws.messages.find(m => m.type === 'question');
    assert.equal(payload.question, g.questions[0].text);
    assert.deepEqual(payload.answers, ['a', 'b', 'c']);
  }
});

test('English-only source selection cannot refill from untranslatable OpenTDB questions', async t => {
  const { getMixedQuestions } = require('./questions');
  const reports = require('./reports');
  const trivia = require('./trivia-api');
  const allowed = new Set(CATEGORIES.movies.questions.slice(0, 5).map(questionKey));
  t.mock.method(reports, 'isQuarantined', key => !allowed.has(key) && key !== 'External emergency question');
  t.mock.method(trivia, 'takeFromCache', () => [{ text: 'External emergency question',
    answers: ['First', 'Second', 'Third', 'Fourth'], correct: 0 }]);
  const englishSafe = await getMixedQuestions(6, 'movies', { allowExternal: false });
  assert.equal(englishSafe.length, 5);
  assert.ok(englishSafe.every(q => allowed.has(questionKey(q))));
  const legacy = await getMixedQuestions(6, 'movies');
  assert.equal(legacy.length, 6);
  assert.equal(legacy[5].text, 'External emergency question');
});

test('missing English dataset fails clearly and releases every starting identity', () => {
  const script = `const g=require('./game');
    g.startGame([{id:'p',clientId:'missing-data-player',
      ws:{readyState:1,questionLanguage:'en'}}],'movies').then(()=>process.exit(2)).catch(e=>{
      process.stdout.write(JSON.stringify({code:e.code,active:g.activeGames.size,
        sessions:g.playerSessions.size,starting:g.startingClients.size}));});`;
  const child = spawnSync(process.execPath, ['-e', script], { cwd: __dirname,
    env: { ...process.env, QUIZZUP_EN_TRANSLATIONS_FILE: path.join(directory, 'missing.json') },
    windowsHide: true, encoding: 'utf8' });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), {
    code: 'QUESTION_TRANSLATION_UNAVAILABLE', active: 0, sessions: 0, starting: 0,
  });
});

test('English catalog coverage is cached and callers cannot mutate its labels', () => {
  const { listQuestionCategories } = require('./quiz-language');
  const first = listQuestionCategories('en');
  first[0].label = 'Changed';
  fs.writeFileSync(process.env.QUIZZUP_EN_TRANSLATIONS_FILE, '{');
  assert.equal(listQuestionCategories('en')[0].label, 'Cinema');
});
