const { createJsonWriter, readJsonFileSync } = require('./json-writer');
const { getStorePath } = require('./store-path');
const { randomId } = require('./ids');
function validateRequestId(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length < 1 || value.length > 80 || /[\s\x00-\x1f\x7f]/u.test(value)) throw Error('INVALID_REQUEST_ID');
  return value;
}
function createChallenges({
  file = getStorePath('challenges.json'),
  friends = require('./social').areFriends,
  notify = () => {},
} = {}) {
  const saved = readJsonFileSync(file, []);
  const items = new Map(
    (Array.isArray(saved) ? saved : [])
      .filter((c) => c && c.id)
      .slice(-5000)
      .map((c) => [c.id, c]),
  );
  const reserved = new Map();
  const persist = createJsonWriter(file, () => [...items.values()]);
  function update(c, status) {
    c.status = status;
    persist();
    notify({ ...c });
    return { ...c };
  }
  function get(id) {
    const c = items.get(id);
    if (
      (c?.status === 'pending' ||
        (c?.mode === 'async' && c.status === 'accepted')) &&
      c.expiresAt <= Date.now()
    )
      update(c, 'expired');
    return c;
  }
  function create(fromId, toId, category, mode = 'live', rawRequestId) {
    const requestId = validateRequestId(rawRequestId);
    if (!friends(fromId, toId)) throw Error('NOT_FRIENDS');
    const normalizedMode = mode === 'async' ? 'async' : 'live';
    if (requestId) {
      const old = [...items.values()].find(c => c.fromId === fromId && c.clientRequestId === requestId);
      if (old) {
        if (old.toId !== toId || old.category !== category || old.mode !== normalizedMode) throw Error('REQUEST_CONFLICT');
        return { ...get(old.id) };
      }
    }
    for (const id of items.keys()) {
      const c = get(id);
      if (
        c.status === 'pending' &&
        [c.fromId, c.toId].includes(fromId) &&
        [c.fromId, c.toId].includes(toId)
      )
        throw Error('CHALLENGE_PENDING');
    }
    const c = {
      id: randomId('challenge_'),
      fromId,
      toId,
      category,
      mode: normalizedMode,
      ...(requestId ? { clientRequestId: requestId } : {}),
      status: 'pending',
      createdAt: Date.now(),
      expiresAt: Date.now() + 86400000,
    };
    items.set(c.id, c);
    while (items.size > 5000) items.delete(items.keys().next().value);
    persist();
    return { ...c };
  }
  async function respond(uid, id, accept, { available, start, requestId: rawRequestId }) {
    const requestId = validateRequestId(rawRequestId);
    const c = get(id);
    if (!c || c.toId !== uid) throw Error('CHALLENGE_FORBIDDEN');
    if (!friends(c.fromId, c.toId)) throw Error('NOT_FRIENDS');
    if (requestId && c.responseRequestId === requestId) {
      if (c.responseAccept !== accept) throw Error('REQUEST_CONFLICT');
      return { ...c };
    }
    const pending = reserved.get(id);
    if (pending && requestId && pending.requestId === requestId) {
      if (pending.accept !== accept) throw Error('REQUEST_CONFLICT');
      return pending.promise;
    }
    if (c.status !== 'pending' || pending) throw Error('CHALLENGE_UNAVAILABLE');
    function confirmed(status) {
      if (requestId) { c.responseRequestId = requestId; c.responseAccept = accept; }
      return update(c, status);
    }
    if (!accept) return confirmed('declined');
    if (!available(c)) throw Error('PLAYERS_UNAVAILABLE');
    if (c.mode === 'async') return confirmed('accepted');
    const entry = { requestId, accept };
    entry.promise = Promise.resolve().then(async () => {
      try {
        const g = await start(c);
        if (!g || !items.has(id) || require('./deleted-identities').isDeleted(c.fromId) || require('./deleted-identities').isDeleted(c.toId)) throw Error('GAME_START_FAILED');
        g.challengeId = c.id; c.gameId = g.id;
        return confirmed('accepted');
      } finally { reserved.delete(id); }
    });
    reserved.set(id, entry);
    return entry.promise;
  }
  // Live matches cannot survive a process restart; async runs persist separately.
  for (const c of items.values()) {
    if (c.status === 'accepted' && c.mode !== 'async') update(c, 'expired');
  }
  return {
    deleteUser(uid) { for (const [id, c] of items) if ([c.fromId, c.toId].includes(uid)) { items.delete(id); reserved.delete(id); } persist(); },
    expire() {
      for (const id of items.keys()) get(id);
    },
    create,
    respond,
    get,
    complete(id) {
      const c = items.get(id);
      if (c) update(c, 'completed');
    },
    flush: persist.flush,
  };
}
const social = require('./social');
const { send } = require('./transport');
const instance = createChallenges({
  notify(challenge) {
    require('./messaging').updateChallenge(challenge);
    for (const id of [challenge.fromId, challenge.toId]) {
      const ws = social.getWs(id);
      send(ws, { type: 'challenge_updated', challenge });
    }
  },
});
module.exports = { ...instance, createChallenges, validateRequestId };
