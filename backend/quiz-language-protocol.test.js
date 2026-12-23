const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizz-language-ws-'));
process.env.DATA_DIR = dir;
const { CATEGORIES } = require('./questions');
const strings = Object.fromEntries(CATEGORIES.movies.questions.flatMap(q =>
  [q.text, ...q.answers].map(text => [text, `EN: ${text}`])));
const file = path.join(dir, 'en.json');
fs.writeFileSync(file, JSON.stringify({ version: 1, language: 'en', strings,
  topics: { movies: { label: 'Cinema' } }, questions: {} }));
let child, port, output = '';
const sockets = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

before(async () => {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await new Promise(resolve => probe.once('listening', resolve));
  port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  child = spawn(process.execPath, ['server.js'], { cwd: __dirname, windowsHide: true,
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, CORS_ORIGIN: '*',
      QUIZZUP_EN_TRANSLATIONS_FILE: file,
      GUEST_AUTH_SECRET: 'language-protocol-secret-at-least-32-characters' },
    stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(output)), 12000);
    child.once('error', reject);
    child.once('exit', code => { clearTimeout(timer); reject(Error(`Exit ${code}: ${output}`)); });
    child.stderr.on('data', data => { output += data; });
    child.stdout.on('data', data => {
      output += data;
      const match = output.match(/backend on http:\/\/localhost:(\d+)/);
      if (match) { port = Number(match[1]); clearTimeout(timer); resolve(); }
    });
  });
});
after(async () => {
  sockets.forEach(ws => ws.terminate());
  if (child && child.exitCode === null) {
    await new Promise(resolve => { child.once('exit', resolve); child.kill('SIGTERM'); });
  }
});

async function connect(lang, identity) {
  identity ||= await (await fetch(`http://127.0.0.1:${port}/auth/guest`, { method: 'POST' })).json();
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  sockets.push(ws);
  const messages = [];
  ws.on('message', data => messages.push(JSON.parse(data)));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const wait = async (type, predicate = () => true) => {
    const until = Date.now() + 5000;
    while (Date.now() < until) {
      const i = messages.findIndex(m => m.type === type && predicate(m));
      if (i >= 0) return messages.splice(i, 1)[0];
      await pause(10);
    }
    throw Error(`Missing ${type}: ${JSON.stringify(messages)}`);
  };
  const send = data => ws.send(JSON.stringify(data));
  send({ type: 'identify', idToken: identity.token, name: 'Reader', avatar: 'robot',
    presentationVersion: 1, ...(lang === undefined ? {} : { lang }) });
  const identified = await wait('identified');
  await wait('feed_list');
  return { ws, messages, wait, send, identity, identified };
}

test('English category endpoint exposes covered localized topics while default stays French', async () => {
  const french = await (await fetch(`http://127.0.0.1:${port}/categories`)).json();
  const english = await (await fetch(`http://127.0.0.1:${port}/categories?lang=en`)).json();
  assert.equal(french.find(c => c.key === 'movies').label, 'Cinéma');
  assert.ok(french.length > 400);
  assert.deepEqual(english, [{ key: 'movies', label: 'Cinema', icon: '🎬', count: CATEGORIES.movies.questions.length }]);
  const unsupported = await (await fetch(`http://127.0.0.1:${port}/categories?lang=es`)).json();
  assert.deepEqual(unsupported, french);
});

test('language preference failures leave queue usable and actions can select English', async () => {
  const c = await connect('en');
  c.send({ type: 'join', category: 'science' });
  assert.equal((await c.wait('error')).code, 'QUESTION_TRANSLATION_MISSING');
  c.send({ type: 'cancel_queue' });
  await c.wait('queue_cancelled');
  c.send({ type: 'set_language', lang: 'unknown' });
  assert.equal((await c.wait('language_updated')).lang, 'fr');
  c.send({ type: 'solo', category: 'movies', lang: 'en' });
  await c.wait('game_start');
  assert.equal((await c.wait('round_intro')).category, 'Cinema');
  c.send({ type: 'leave' });
});

test('shared duel keeps canonical moderation/scoring and frozen English through toggle/reconnect', async () => {
  const fr = await connect();
  const en = await connect('en');
  fr.send({ type: 'join', category: 'movies' });
  en.send({ type: 'join', category: 'movies' });
  await fr.wait('game_start'); await en.wait('game_start');
  assert.equal((await fr.wait('round_intro')).category, 'Cinéma');
  assert.equal((await en.wait('round_intro')).category, 'Cinema');
  en.send({ type: 'set_language', lang: 'fr' });
  await en.wait('language_updated');
  const fq = await fr.wait('question');
  const eq = await en.wait('question');
  assert.equal(eq.question, `EN: ${fq.question}`);
  assert.deepEqual(eq.answers, fq.answers.map(answer => `EN: ${answer}`));
  assert.equal(eq.timeLimit, fq.timeLimit);
  assert.equal(eq.correct, undefined);
  const canonical = CATEGORIES.movies.questions.find(q => q.text === fq.question);
  const index = fq.answers.indexOf(canonical.answers[canonical.correct]);
  await pause(2100);
  fr.send({ type: 'answer', answerIndex: index }); en.send({ type: 'answer', answerIndex: index });
  assert.equal((await fr.wait('answer_ack')).yourCorrect, true);
  assert.equal((await en.wait('answer_ack')).correctIndex, index);
  await en.wait('round_result');
  en.send({ type: 'report' }); await en.wait('report_ack');
  for (let tries = 0; tries < 150 && !fs.existsSync(path.join(dir, 'reports.json')); tries++) await pause(10);
  const reports = JSON.parse(fs.readFileSync(path.join(dir, 'reports.json'), 'utf8'));
  assert.equal(reports.counts[canonical.text], 1);
  assert.equal(reports.counts[eq.question], undefined);
  en.ws.terminate();
  await pause(40);
  const resumed = await connect('fr', en.identity);
  assert.equal(resumed.identified.reconnected, true);
  const replay = await resumed.wait('question');
  assert.equal(replay.question, eq.question);
  assert.deepEqual(replay.answers, eq.answers);
  assert.equal(replay.remainingMs, 0);
  fr.send({ type: 'leave' }); resumed.send({ type: 'leave' });
});
