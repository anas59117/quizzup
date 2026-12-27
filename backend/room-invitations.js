'use strict';

const { randomUUID } = require('node:crypto');

// Invitation records reserve seats; the server's existing room maps remain the
// sole owner of membership and reconnect state. All identities come from auth.
function createRoomInvitations({ roomOf, profileOf, areFriends, blockedPair, isBusy,
  notify, changed, now = Date.now, ttlMs = 5 * 60 * 1000, maxPlayers = 4 }) {
  const records = new Map();
  const fail = code => { throw Object.assign(new Error(code), { code }); };
  const publicProfile = id => {
    const p = profileOf(id) || {};
    return { id, name: p.name || 'Player', avatar: p.avatar || 'robot' };
  };
  const view = record => ({ ...record, host: publicProfile(record.host.id), target: publicProfile(record.target.id) });
  const list = code => [...records.values()].filter(r => r.code === code).map(view);
  const pending = code => [...records.values()].filter(r => r.code === code && r.status === 'pending');
  function setStatus(record, status) {
    record.status = status;
    notify(record.target.id, view(record));
    const room = roomOf(record.code);
    if (room) changed(room);
  }
  function eligible(record, room) {
    return areFriends(record.host.id, record.target.id)
      && !room.players.some(p => blockedPair(p.clientId, record.target.id));
  }
  function sweep() {
    for (const record of records.values()) {
      if (record.status === 'pending') {
        const room = roomOf(record.code);
        if (now() >= record.expiresAt) setStatus(record, 'expired');
        else if (!room || room.players[0]?.clientId !== record.host.id || !eligible(record, room)) setStatus(record, 'unavailable');
        else if (isBusy(record.target.id)) setStatus(record, 'unavailable');
      }
      // Keep terminal states for the lobby and command retries, but bound memory.
      if (!roomOf(record.code) && now() >= record.expiresAt + ttlMs) records.delete(record.id);
    }
  }
  function validate(hostId, friendIds, room = null) {
    sweep();
    if (!Array.isArray(friendIds) || friendIds.length < 1 || friendIds.length > 3
      || friendIds.some(id => typeof id !== 'string' || !id || id === hostId)
      || new Set(friendIds).size !== friendIds.length) fail('INVALID_SELECTION');
    if (friendIds.some(id => !areFriends(hostId, id)
      || (room && room.players.some(p => blockedPair(p.clientId, id)))
      || friendIds.some(other => other !== id && blockedPair(other, id)))) fail('NOT_FRIENDS');
    if (friendIds.some(id => room?.players.some(p => p.clientId === id))) fail('INVALID_SELECTION');
    if (friendIds.some(id => isBusy(id))) fail('ALREADY_PLAYING');
    const reserved = room ? pending(room.code) : [];
    const additions = friendIds.filter(id => !reserved.some(r => r.target.id === id));
    if ((room?.players.length || 1) + reserved.length + additions.length > maxPlayers) fail('ROOM_FULL');
  }
  function invite(room, hostId, friendIds) {
    if (room.players[0]?.clientId !== hostId) fail('HOST_ONLY');
    validate(hostId, friendIds, room);
    for (const id of friendIds) {
      if (pending(room.code).some(r => r.target.id === id)) continue;
      const record = { id: randomUUID(), code: room.code, host: publicProfile(hostId),
        target: publicProfile(id), categoryKey: room.categoryKey ?? null, status: 'pending',
        createdAt: now(), expiresAt: now() + ttlMs };
      records.set(record.id, record);
      notify(id, view(record));
    }
    changed(room);
  }
  function incoming(id) { sweep(); return [...records.values()].filter(r => r.target.id === id && r.status === 'pending').map(view); }
  function recipient(id, invitationId) {
    sweep();
    const record = records.get(invitationId);
    if (!record || record.target.id !== id) fail('INVITE_UNAVAILABLE');
    return record;
  }
  function accepting(id, invitationId) {
    const record = recipient(id, invitationId);
    const room = roomOf(record.code);
    if (record.status === 'accepted' && room?.players.some(p => p.clientId === id)) return { record, room, joined: true };
    if (record.status !== 'pending' || !room) fail('INVITE_UNAVAILABLE');
    if (isBusy(id)) fail('ALREADY_PLAYING');
    if (!eligible(record, room)) { setStatus(record, 'unavailable'); fail('INVITE_UNAVAILABLE'); }
    if (!room.players[0]?.ws || room.players[0].connected === false || room.players[0].ws.readyState !== 1) fail('ROOM_UNAVAILABLE');
    if (room.players.length >= maxPlayers) { setStatus(record, 'unavailable'); fail('ROOM_FULL'); }
    return { record, room, joined: false };
  }
  function decline(id, invitationId) {
    const record = recipient(id, invitationId);
    if (record.status === 'pending') setStatus(record, 'declined');
  }
  function cancel(room, hostId, invitationId) {
    if (room.players[0]?.clientId !== hostId) fail('HOST_ONLY');
    const record = records.get(invitationId);
    if (!record || record.code !== room.code) fail('INVITE_UNAVAILABLE');
    if (record.status === 'pending') setStatus(record, 'cancelled');
  }
  function close(code, status = 'cancelled') { for (const record of pending(code)) setStatus(record, status); }
  function update(room) {
    for (const record of pending(room.code)) {
      record.categoryKey = room.categoryKey ?? null;
      notify(record.target.id, view(record));
    }
    changed(room);
  }
  function joined(room, id) { for (const r of pending(room.code)) if (r.target.id === id) setStatus(r, 'accepted'); }
  function left(room, id) {
    for (const record of records.values()) {
      if (record.code === room.code && record.target.id === id && record.status === 'accepted') setStatus(record, 'unavailable');
    }
  }
  function seats(room, id) { return room.players.length + pending(room.code).filter(r => r.target.id !== id).length; }
  return { validate, invite, incoming, accepting, decline, cancel, close, update, joined, left, seats, list, sweep };
}

module.exports = { createRoomInvitations };
