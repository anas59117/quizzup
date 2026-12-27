const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { isolatedServer } = require('./test-support/isolated-server.cjs');

async function connect(server, identity, sockets) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
  sockets.push(ws);
  const messages = [];
  ws.on('message', raw => messages.push(JSON.parse(raw)));
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  const peer = { ws, messages, send: data => ws.send(JSON.stringify(data)),
    wait: (type, predicate = () => true) => new Promise((resolve, reject) => {
      const start = Date.now();
      const timer = setInterval(() => {
        const index = messages.findIndex(m => m.type === type && predicate(m));
        if (index >= 0) { clearInterval(timer); resolve(messages.splice(index, 1)[0]); }
        else if (Date.now() - start > 5000) { clearInterval(timer); reject(new Error(`Missing ${type}: ${JSON.stringify(messages)}`)); }
      }, 10);
    }) };
  peer.send({ type: 'identify', idToken: identity.token, name: identity.name, avatar: 'robot', presentationVersion: 1, lang: 'fr' });
  await peer.wait('identified');
  return peer;
}

for (const count of [2, 3, 4]) test(`authenticated ${count}-player party preserves reservations, reconnects and shared private-safe gameplay`, { timeout: 25000 }, async () => {
  const server = await isolatedServer(); const sockets = [];
  try {
    const identities = [];
    for (let i = 0; i < 5; i++) identities.push({ ...await (await fetch(`http://127.0.0.1:${server.port}/auth/guest`, { method: 'POST' })).json(), name: `Party${i}` });
    const peers = [];
    for (const id of identities) peers.push(await connect(server, id, sockets));
    const [host, ...guests] = peers;
    // Use real authenticated social commands so invitations cannot fake edges.
    for (let i = 1; i < identities.length; i++) {
      host.send({ type: 'friend_request', targetId: identities[i].uid });
      await host.wait('friend_request_sent');
      peers[i].send({ type: 'friend_accept', requesterId: identities[0].uid });
      await host.wait('friend_added', m => m.friend.id === identities[i].uid);
    }
    host.send({ type: 'create_room', friendIds: identities.slice(1, 4).map(i => i.uid), name: 'Host', category: 'sports', presentationVersion: 1 });
    const created = await host.wait('room_created');
    assert.equal(created.maxPlayers, 4); assert.equal(created.categoryKey, 'sports');
    assert.equal(created.players[0].clientId, identities[0].uid);
    assert.equal(created.invitations.length, 3);
    assert.equal(created.invitations[0].host.id, identities[0].uid);
    peers[4].send({ type: 'join_room', code: created.code, name: 'Fifth' });
    await peers[4].wait('room_full');
    const invites = [];
    for (let i = 1; i <= 3; i++) invites[i] = (await peers[i].wait('room_invite', m => m.invitation.status === 'pending')).invitation;
    peers[4].send({ type: 'accept_room_invite', invitationId: invites[1].id });
    assert.equal((await peers[4].wait('room_invite_error')).code, 'INVITE_UNAVAILABLE');
    peers[1].send({ type: 'invite_room', code: created.code, friendIds: [identities[4].uid] });
    assert.equal((await peers[1].wait('room_invite_error')).code, 'HOST_ONLY');
    // Pending recipient reconnect receives the authoritative incoming snapshot.
    peers[1].ws.close(); await new Promise(resolve => peers[1].ws.once('close', resolve));
    peers[1] = await connect(server, identities[1], sockets);
    assert.equal((await peers[1].wait('room_invites')).invitations[0].id, invites[1].id);
    for (let i = 1; i < count; i++) {
      peers[i].send({ type: 'accept_room_invite', invitationId: invites[i].id, name: identities[i].name, avatar: 'robot', presentationVersion: 1, lang: 'fr' });
      await host.wait('room_update', m => m.players.length === i + 1);
    }
    peers[1].send({ type: 'accept_room_invite', invitationId: invites[1].id, presentationVersion: 1 });
    const retry = await peers[1].wait('room_update', m => m.players.length === count);
    assert.equal(new Set(retry.players.map(p => p.clientId)).size, count);
    host.send({ type: 'create_room', friendIds: identities.slice(1, 4).map(i => i.uid), presentationVersion: 1 });
    const recreated = await host.wait('room_created');
    assert.equal(recreated.code, created.code); assert.equal(recreated.players.length, count);
    assert.equal(recreated.invitations.length, 3);
    peers[4].send({ type: 'join_room', code: created.code, name: 'Fifth' });
    await peers[4].wait('room_full');
    peers[1].send({ type: 'leave_room' });
    await peers[1].wait('room_left');
    const departed = await host.wait('room_update', m => m.players.length === count - 1
      && m.invitations.some(r => r.id === invites[1].id && r.status === 'unavailable'));
    assert(!departed.players.some(p => p.clientId === identities[1].uid));
    host.send({ type: 'invite_room', code: created.code, friendIds: [identities[1].uid] });
    const replacement = (await peers[1].wait('room_invite', m => m.invitation.status === 'pending')).invitation;
    assert.notEqual(replacement.id, invites[1].id);
    peers[1].send({ type: 'accept_room_invite', invitationId: replacement.id, presentationVersion: 1 });
    await host.wait('room_update', m => m.players.length === count && m.invitations.some(r => r.id === replacement.id && r.status === 'accepted'));
    // Joined member also restores its lobby, preserving its stable identity.
    peers[1].ws.close(); await new Promise(resolve => peers[1].ws.once('close', resolve));
    peers[1] = await connect(server, identities[1], sockets);
    const restored = await peers[1].wait('room_update', m => m.players.some(p => p.clientId === identities[1].uid && p.connected));
    assert.equal(restored.players.length, count);
    host.send({ type: 'start_room', code: created.code });
    const starts = await Promise.all(peers.slice(0, count).map(p => p.wait('game_start')));
    assert.equal(new Set(starts.map(m => m.gameId)).size, 1);
    assert(starts.every(m => m.opponents.length === count - 1 && m.totalRounds === 6));
    const questions = await Promise.all(peers.slice(0, count).map(p => p.wait('question')));
    assert.equal(new Set(questions.map(m => m.question)).size, 1);
    assert(questions.every(m => m.round === 1 && !('correct' in m) && !('correctIndex' in m)));
    for (let i = count; i <= 3; i++) {
      await peers[i].wait('room_invite', m => m.invitation.status === 'cancelled');
      peers[i].send({ type: 'accept_room_invite', invitationId: invites[i].id });
      assert.equal((await peers[i].wait('room_invite_error')).code, 'INVITE_UNAVAILABLE');
    }
  } finally { sockets.forEach(ws => ws.terminate()); await server.close(); }
});

test('a joined guest block invalidates a third guest and unfriend invalidates fresh invitations immediately', { timeout: 20000 }, async () => {
  const server = await isolatedServer(); const sockets = [];
  try {
    const ids = [], peers = [];
    for (let i = 0; i < 3; i++) {
      const id = { ...await (await fetch(`http://127.0.0.1:${server.port}/auth/guest`, { method: 'POST' })).json(), name: `Block${i}` };
      ids.push(id); peers.push(await connect(server, id, sockets));
    }
    const [host, first, third] = peers;
    for (let i = 1; i < 3; i++) {
      host.send({ type: 'friend_request', targetId: ids[i].uid }); await host.wait('friend_request_sent');
      peers[i].send({ type: 'friend_accept', requesterId: ids[0].uid }); await host.wait('friend_added');
    }
    host.send({ type: 'create_room', friendIds: ids.slice(1).map(id => id.uid), name: 'Host', presentationVersion: 1 });
    const { code: roomCode } = await host.wait('room_created');
    const one = (await first.wait('room_invite', m => m.invitation.status === 'pending')).invitation;
    const two = (await third.wait('room_invite', m => m.invitation.status === 'pending')).invitation;
    first.send({ type: 'accept_room_invite', invitationId: one.id, presentationVersion: 1 });
    await host.wait('room_update', m => m.players.length === 2);
    const response = await fetch(`http://127.0.0.1:${server.port}/users/block`, {
      method: 'POST', headers: { authorization: `Bearer ${ids[1].token}`, 'content-type': 'application/json' }, body: JSON.stringify({ targetId: ids[2].uid }),
    });
    assert.equal(response.status, 200);
    await third.wait('room_invite', m => m.invitation.id === two.id && m.invitation.status === 'unavailable');
    third.send({ type: 'accept_room_invite', invitationId: two.id, presentationVersion: 1 });
    assert.equal((await third.wait('room_invite_error')).code, 'INVITE_UNAVAILABLE');
    host.send({ type: 'invite_room', code: roomCode, friendIds: [ids[2].uid] });
    assert.equal((await host.wait('room_invite_error')).code, 'NOT_FRIENDS');
    first.send({ type: 'leave_room' }); await first.wait('room_left');
    host.send({ type: 'invite_room', code: roomCode, friendIds: [ids[2].uid] });
    const fresh = (await third.wait('room_invite', m => m.invitation.status === 'pending')).invitation;
    host.send({ type: 'friend_remove', targetId: ids[2].uid });
    await third.wait('room_invite', m => m.invitation.id === fresh.id && m.invitation.status === 'unavailable');
    host.send({ type: 'invite_room', code: roomCode, friendIds: [ids[1].uid] });
    const rejoin = (await first.wait('room_invite', m => m.invitation.status === 'pending')).invitation;
    first.send({ type: 'accept_room_invite', invitationId: rejoin.id, presentationVersion: 1 });
    await host.wait('room_update', m => m.players.length === 2 && m.invitations.some(r => r.id === rejoin.id && r.status === 'accepted'));
    const joinedBlock = await fetch(`http://127.0.0.1:${server.port}/users/block`, {
      method: 'POST', headers: { authorization: `Bearer ${ids[1].token}`, 'content-type': 'application/json' }, body: JSON.stringify({ targetId: ids[0].uid }),
    });
    assert.equal(joinedBlock.status, 200);
    host.send({ type: 'start_room', code: roomCode });
    await Promise.all([host.wait('match_aborted'), first.wait('match_aborted')]);
    assert(!host.messages.some(m => m.type === 'game_start'));
    assert(!first.messages.some(m => m.type === 'game_start'));
  } finally { sockets.forEach(ws => ws.terminate()); await server.close(); }
});
