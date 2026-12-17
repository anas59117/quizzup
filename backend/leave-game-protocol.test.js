const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { isolatedServer } = require('./test-support/isolated-server.cjs');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(t) {
  const server = await isolatedServer();
  const sockets = [];
  t.after(async () => {
    sockets.forEach(ws => ws.terminate()); await server.close();
    assert.equal(path.dirname(server.dir), path.resolve(os.tmpdir()));
    assert.ok(path.basename(server.dir).startsWith('quizzup-capacity-'));
    fs.rmSync(server.dir, { recursive: true, force: true });
  });
  const guest = async () => (await fetch(`http://127.0.0.1:${server.port}/auth/guest`, { method: 'POST' })).json();
  async function connect(token) {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), messages = [];
    sockets.push(ws); ws.on('message', raw => messages.push(JSON.parse(raw)));
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    const send = payload => ws.send(JSON.stringify(payload));
    async function wait(type) {
      for (let i = 0; i < 500; i++) {
        const index = messages.findIndex(message => message.type === type);
        if (index >= 0) return messages.splice(index, 1)[0];
        await pause(10);
      }
      throw Error(`Missing ${type}: ${messages.map(message => message.type)}`);
    }
    if (token) { send({ type: 'identify', idToken: token, name: 'Tester', avatar: 'robot' }); await wait('identified'); }
    async function solo() { send({ type: 'solo', category: 'sports', name: 'Tester' }); return (await wait('game_start')).gameId; }
    async function leave(gameId, requestId) { send({ type: 'leave', gameId, requestId }); return wait('left_game'); }
    return { ws, messages, send, wait, solo, leave };
  }
  return { guest, connect };
}

test('tagged solo leave acknowledges current stats once; a stale leave never removes a newer match', async t => {
  const f = await fixture(t), p = await f.connect((await f.guest()).token);
  const first = await p.solo(), ack = await p.leave(first, 'first');
  assert.equal(ack.gameId, first); assert.equal(ack.requestId, 'first'); assert.equal(ack.stats.games, 1);
  assert.equal((await p.leave(first, 'retry')).stats.games, 1);
  const second = await p.solo(); assert.notEqual(second, first);
  assert.equal((await p.leave(first, 'late')).stats.games, 1);
  p.send({ type: 'solo', category: 'sports' }); await p.wait('already_playing');
  assert.equal((await p.leave(second, 'second')).stats.games, 2);
  assert.equal((await p.leave('expired-match', 'expired')).stats.games, 2);
});

test('leave resolves the canonical owner after a new socket reconnects', async t => {
  const f = await fixture(t), identity = await f.guest(), p = await f.connect(identity.token);
  const gameId = await p.solo(); p.ws.terminate();
  const recovered = await f.connect(identity.token);
  assert.equal((await recovered.wait('game_reconnected')).gameId, gameId);
  const ack = await recovered.leave(gameId, 'new-socket');
  assert.equal(ack.stats.games, 1);
  const replacement = await recovered.solo();
  assert.equal((await recovered.leave(replacement, 'done')).stats.games, 2);
});

test('duel leave notifies the opponent and forged identities cannot leave someone else’s game', async t => {
  const f = await fixture(t), aIdentity = await f.guest();
  const a = await f.connect(aIdentity.token), b = await f.connect((await f.guest()).token);
  a.send({ type: 'join', category: 'sports', name: 'A' }); await a.wait('waiting');
  b.send({ type: 'join', category: 'sports', name: 'B' });
  const gameId = (await a.wait('game_start')).gameId;
  assert.equal((await b.wait('game_start')).gameId, gameId);
  const attacker = await f.connect((await f.guest()).token);
  attacker.send({ type: 'leave', gameId, requestId: 'forged', clientId: aIdentity.uid });
  assert.equal((await attacker.wait('leave_failed')).code, 'GAME_NOT_OWNED');
  const ack = await a.leave(gameId, 'duel'); assert.equal(ack.stats.games, 1);
  assert.equal((await b.wait('game_end')).reason, 'opponent_disconnected');
  assert.equal((await a.leave(gameId, 'again')).stats.games, 1);
});

test('tagged leave requires verified auth and bounded correlation fields; legacy leave still works', async t => {
  const f = await fixture(t), unauthenticated = await f.connect();
  unauthenticated.send({ type: 'leave', gameId: 'x', requestId: 'auth', clientId: 'forged' });
  const denied = await unauthenticated.wait('leave_failed');
  assert.equal(denied.code, 'AUTH_REQUIRED'); assert.equal(denied.requestId, 'auth');
  const p = await f.connect((await f.guest()).token), gameId = await p.solo();
  for (const bad of [{ gameId: 'x'.repeat(129), requestId: 'bad' }, { gameId, requestId: 'x'.repeat(81) }, { gameId }, { gameId: {}, requestId: 'bad' }]) {
    p.send({ type: 'leave', ...bad }); assert.equal((await p.wait('leave_failed')).code, 'INVALID_LEAVE_REQUEST');
  }
  p.send({ type: 'leave' });
  const ack = await p.leave(gameId, 'legacy-confirmation'); assert.equal(ack.stats.games, 1);
});

test('a private-room game can be quit and a stale leave preserves a subsequently created room', async t => {
  const f = await fixture(t), a = await f.connect((await f.guest()).token), b = await f.connect((await f.guest()).token);
  a.send({ type: 'create_room', category: 'sports', name: 'A' });
  const room = await a.wait('room_created');
  b.send({ type: 'join_room', code: room.code, name: 'B' });
  await b.wait('room_update');
  a.send({ type: 'start_room', code: room.code });
  const gameId = (await a.wait('game_start')).gameId;
  await b.wait('game_start');
  await a.leave(gameId, 'private-quit'); await b.wait('game_end');
  // start_room already removes the room before starting its shared game.
  // Tagged leave must not globally clear room membership after that point.
  a.send({ type: 'create_room', category: 'sports', name: 'A' });
  const nextRoom = await a.wait('room_created');
  await a.leave(gameId, 'late-private');
  a.send({ type: 'create_room', category: 'sports', name: 'A' });
  assert.equal((await a.wait('room_created')).code, nextRoom.code);
  a.send({ type: 'leave_room' }); await a.wait('room_left');
  const nextGame = await a.solo();
  assert.equal((await a.leave(nextGame, 'next-quiz')).stats.games, 2);
});
