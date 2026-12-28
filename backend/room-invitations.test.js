const test = require('node:test');
const assert = require('node:assert/strict');
const { createRoomInvitations } = require('./room-invitations');

function fixture() {
  let time = 100;
  const friends = new Set(['a', 'b', 'c', 'd']);
  const busy = new Set(), blocks = new Set(), events = [];
  const room = { code: 'PARTY', categoryKey: 'sports', players: [{ clientId: 'host', ws: { readyState: 1 } }] };
  const rooms = new Map([[room.code, room]]);
  const api = createRoomInvitations({ roomOf: code => rooms.get(code),
    profileOf: id => ({ id, name: id, avatar: 'robot', private: 'secret' }),
    areFriends: (host, id) => friends.has(id), blockedPair: (a, b) => blocks.has(`${a}:${b}`),
    isBusy: id => busy.has(id), notify: (id, invitation) => events.push({ id, invitation }),
    changed: () => {}, now: () => time, ttlMs: 1000 });
  return { api, room, rooms, busy, friends, blocks, events, advance: n => { time += n; } };
}
const code = expected => error => error.code === expected;

test('selection validates atomically, rejects self, duplicates, strangers, busy users and reserves max four', () => {
  const { api, room, busy } = fixture();
  for (const ids of [[], ['host'], ['a', 'a'], ['a', 'b', 'c', 'd'], null]) assert.throws(() => api.invite(room, 'host', ids), code('INVALID_SELECTION'));
  assert.throws(() => api.invite(room, 'host', ['a', 'stranger']), code('NOT_FRIENDS'));
  assert.equal(api.list(room.code).length, 0);
  busy.add('b'); assert.throws(() => api.invite(room, 'host', ['a', 'b']), code('ALREADY_PLAYING')); busy.clear();
  api.invite(room, 'host', ['a', 'b', 'c']);
  api.invite(room, 'host', ['a']);
  assert.equal(api.list(room.code).length, 3);
  assert.equal(api.seats(room, 'outsider'), 4);
  assert.equal(api.seats(room, 'a'), 3);
  assert.throws(() => api.invite(room, 'host', ['d']), code('ROOM_FULL'));
  assert.deepEqual(Object.keys(api.list(room.code)[0].host).sort(), ['avatar', 'id', 'name']);
});

test('only recipient accepts/declines, only host cancels; retries preserve membership and terminal states', () => {
  const { api, room } = fixture(); api.invite(room, 'host', ['a']);
  const id = api.list(room.code)[0].id;
  assert.throws(() => api.accepting('b', id), code('INVITE_UNAVAILABLE'));
  assert.throws(() => api.decline('b', id), code('INVITE_UNAVAILABLE'));
  assert.throws(() => api.cancel(room, 'b', id), code('HOST_ONLY'));
  assert.throws(() => api.invite(room, 'b', ['c']), code('HOST_ONLY'));
  assert.equal(api.accepting('a', id).joined, false);
  room.players.push({ clientId: 'a' }); api.joined(room, 'a');
  assert.equal(api.accepting('a', id).joined, true);
  api.decline('a', id); assert.equal(api.list(room.code)[0].status, 'accepted');
  api.invite(room, 'host', ['b']); const second = api.list(room.code)[1].id;
  api.cancel(room, 'host', second); api.cancel(room, 'host', second);
  assert.throws(() => api.accepting('b', second), code('INVITE_UNAVAILABLE'));
});

test('expiry, closure, unfriend, participant block and busy invalidate stale invitations and snapshots', () => {
  for (const invalidate of [f => f.advance(1000), f => f.rooms.clear(), f => f.friends.delete('a'), f => f.blocks.add('host:a'), f => f.busy.add('a')]) {
    const f = fixture(); f.api.invite(f.room, 'host', ['a']); const id = f.api.list(f.room.code)[0].id;
    invalidate(f); assert.deepEqual(f.api.incoming('a'), []);
    assert.throws(() => f.api.accepting('a', id), code('INVITE_UNAVAILABLE'));
    assert.notEqual(f.events.at(-1).invitation.status, 'pending');
  }
});

test('decline releases reservation, category updates notify recipient and start cancels pending only', () => {
  const { api, room, events } = fixture(); api.invite(room, 'host', ['a', 'b', 'c']);
  const id = api.incoming('a')[0].id;
  api.decline('a', id); api.decline('a', id); api.invite(room, 'host', ['d']);
  room.categoryKey = null; api.update(room);
  assert.equal(api.incoming('b')[0].categoryKey, null);
  api.close(room.code); assert.deepEqual(api.incoming('b'), []);
  assert.equal(api.list(room.code).find(r => r.id === id).status, 'declined');
  assert.equal(events.at(-1).invitation.status, 'cancelled');
});

test('host reconnect grace preserves invitation but prevents acceptance while host offline', () => {
  const { api, room } = fixture(); api.invite(room, 'host', ['a']); const id = api.incoming('a')[0].id;
  room.players[0].connected = false;
  assert.throws(() => api.accepting('a', id), code('ROOM_UNAVAILABLE'));
  assert.equal(api.incoming('a').length, 1);
  room.players[0].connected = true; assert.equal(api.accepting('a', id).room, room);
});

test('departed guests lose accepted state and can be invited again; a joined participant block invalidates next guest', () => {
  const { api, room, blocks } = fixture(); api.invite(room, 'host', ['a', 'b']);
  const old = api.incoming('a')[0].id;
  room.players.push({ clientId: 'a' }); api.joined(room, 'a');
  blocks.add('a:b');
  assert.deepEqual(api.incoming('b'), []);
  assert.throws(() => api.invite(room, 'host', ['b']), code('NOT_FRIENDS'));
  room.players.pop(); api.left(room, 'a');
  assert.equal(api.list(room.code).find(r => r.id === old).status, 'unavailable');
  api.invite(room, 'host', ['a']);
  assert.notEqual(api.incoming('a')[0].id, old);
  assert.throws(() => api.accepting('a', old), code('INVITE_UNAVAILABLE'));
  assert.equal(api.accepting('a', api.incoming('a')[0].id).joined, false);
});
