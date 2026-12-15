const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { isolatedServer } = require('./test-support/isolated-server.cjs');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(t) {
  const server = await isolatedServer({}, { social: {
    profiles: {
      offline: { name: 'Éva', avatar: 'owl', email: 'never-return@example.invalid' },
      duplicate: { name: 'EVA', avatar: 'robot' },
      short: { name: 'X', avatar: 'robot' },
      broad: { name: 'Xavier', avatar: 'robot' },
    }, friends: {}, requests: {},
  } });
  const sockets = [];
  t.after(async () => {
    sockets.forEach(ws => ws.terminate()); await server.close();
    assert.equal(path.dirname(server.dir), path.resolve(os.tmpdir()));
    fs.rmSync(server.dir, { recursive: true, force: true });
  });
  const guest = async () => (await fetch(`http://127.0.0.1:${server.port}/auth/guest`, { method: 'POST' })).json();
  async function connect(token) {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`), messages = [];
    sockets.push(ws); ws.on('message', raw => messages.push(JSON.parse(raw)));
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    const send = payload => ws.send(JSON.stringify(payload));
    async function wait(predicate) {
      for (let i = 0; i < 400; i++) {
        const index = messages.findIndex(typeof predicate === 'string' ? p => p.type === predicate : predicate);
        if (index >= 0) return messages.splice(index, 1)[0];
        await pause(10);
      }
      throw Error('Expected friend search response did not arrive');
    }
    if (token) { send({ type: 'identify', idToken: token, name: 'New Player', avatar: 'robot' }); await wait('identified'); }
    const search = async (query, requestId, extra = {}) => {
      send({ type: 'friend_search', query, requestId, ...extra });
      return wait(p => p.requestId === requestId && ['friend_search_results', 'friend_search_failed'].includes(p.type));
    };
    return { ws, send, wait, search };
  }
  return { server, connect, guest };
}

test('search requires verified identity, echoes request, and returns only bounded public nickname results', { timeout: 20000 }, async t => {
  const f = await fixture(t);
  const stranger = await f.connect();
  const denied = await stranger.search('Eva', 'unauthorized', { clientId: 'offline', idToken: 'forged' });
  assert.equal(denied.code, 'AUTH_REQUIRED'); assert.equal(denied.players, undefined);
  const identity = await f.guest(), client = await f.connect(identity.token);
  const response = await client.search('  éVA  ', 'current-request');
  assert.equal(response.type, 'friend_search_results'); assert.equal(response.query, 'éVA');
  assert.equal(response.requestId, 'current-request');
  assert.deepEqual(response.players.map(p => p.id), ['duplicate', 'offline']);
  assert.ok(response.players.every(p => p.online === false && p.relationship === 'none'));
  assert.ok(response.players.every(p => Object.keys(p).sort().join(',') === 'avatar,id,name,online,relationship'));
  assert.ok(!JSON.stringify(response).includes('email') && !JSON.stringify(response).includes('onboarding'));
  assert.deepEqual((await client.search('', 'empty')).players, []);
  assert.deepEqual((await client.search('x', 'one')).players.map(p => p.id), ['short']);
  assert.equal((await client.search('a'.repeat(21), 'long')).code, 'INVALID_QUERY');
  assert.equal((await client.search({}, 'object')).code, 'INVALID_QUERY');
  assert.deepEqual((await client.search('offline', 'internal-id')).players, []);

  client.send({ type: 'friend_request', targetId: 'offline' }); await client.wait('friend_request_sent');
  const spoofed = await client.search('Eva', 'spoof', { clientId: 'duplicate' });
  assert.equal(spoofed.players.find(p => p.id === 'offline').relationship, 'outgoing');
  const otherIdentity = await f.guest(), other = await f.connect(otherIdentity.token);
  other.send({ type: 'profile_update', name: 'Eva', avatar: 'robot' }); await other.wait('profile_updated');
  const current = await client.search('Eva', 'live');
  assert.equal(current.players.find(p => p.id === otherIdentity.uid).online, true);
  const ownSearch = await other.search('Eva', 'own');
  assert.ok(!ownSearch.players.some(p => p.id === otherIdentity.uid));
});

test('friend search rate limit survives reconnect and is scoped to the verified account', { timeout: 25000 }, async t => {
  const f = await fixture(t), identity = await f.guest(), client = await f.connect(identity.token);
  for (let i = 0; i < 60; i++) {
    const result = await client.search('Eva', `rate-${i}`);
    assert.equal(result.type, 'friend_search_results');
    await pause(160); // Respect the generic socket/IP burst limits.
  }
  assert.equal((await client.search('Eva', 'limited')).code, 'FRIEND_SEARCH_RATE_LIMITED');
  const reconnect = await f.connect(identity.token);
  assert.equal((await reconnect.search('Eva', 'reconnected')).code, 'FRIEND_SEARCH_RATE_LIMITED');
  const different = await f.connect((await f.guest()).token);
  assert.equal((await different.search('Eva', 'independent')).type, 'friend_search_results');
});
