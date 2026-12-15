// Friends graph and online presence. Friend edges persist to a local JSON
// file (same pattern as reports.js); presence is always in-memory since it
// can't outlive a live WebSocket connection anyway.

const { createJsonWriter, readJsonFileSync } = require('./json-writer');
const { getStorePath } = require('./store-path');
const { normalizeSocialStore } = require('./store-normalize');
const { blockedPair } = require('./user-reports');
const { normalizeOnboarding, applyOnboardingAction } = require('./onboarding');

const STORE = getStorePath('social.json');
const MAX_FRIENDS = 200;
const MAX_PENDING_REQUESTS = 100;

const savedSocial = normalizeSocialStore(
  readJsonFileSync(
    STORE,
    { profiles: {}, friends: {}, requests: {} },
    (value) => !!value && typeof value === 'object' && !Array.isArray(value)
  ),
  { maxFriends: MAX_FRIENDS, maxRequests: MAX_PENDING_REQUESTS }
);
let profiles = savedSocial.profiles; // clientId -> { name, avatar, onboarding (private) }
let friends = savedSocial.friends; // clientId -> [clientId, ...]
let requests = savedSocial.requests; // clientId -> incoming requester ids

const persist = createJsonWriter(
  STORE,
  () => ({ profiles, friends, requests })
);

const online = new Map(); // clientId -> ws

function setOnline(clientId, ws, name, avatar) {
  if (!clientId || require('./deleted-identities').isDeleted(clientId)) return;
  online.set(clientId, ws);
  profiles[clientId] = { name, avatar, onboarding: profiles[clientId]?.onboarding || normalizeOnboarding(null, 'pending') };
  persist();
}

function updateProfile(clientId, name, avatar) {
  if (!clientId || require('./deleted-identities').isDeleted(clientId)) return null;
  profiles[clientId] = { name, avatar, onboarding: profiles[clientId]?.onboarding || normalizeOnboarding(null, 'pending') };
  persist();
  return profileOf(clientId);
}

function onboardingOf(clientId) {
  const state = profiles[clientId]?.onboarding;
  return state ? { ...state } : null;
}

function updateOnboarding(clientId, action) {
  if (!profiles[clientId] || require('./deleted-identities').isDeleted(clientId)) return { ok: false, code: 'ACCOUNT_DELETED' };
  const result = applyOnboardingAction(profiles[clientId].onboarding, action);
  if (result.ok) {
    profiles[clientId].onboarding = result.onboarding;
    persist();
  }
  return result;
}

function completeOnboardingProfile(clientId) {
  if (!profiles[clientId] || require('./deleted-identities').isDeleted(clientId)) return;
  profiles[clientId].onboarding = { ...profiles[clientId].onboarding, profileComplete: true };
  persist();
}

function setOffline(clientId, ws = null) {
  if (!clientId) return;
  // Do not let a late close event from an old socket erase a newer
  // connection that has already registered for the same account.
  if (!ws || online.get(clientId) === ws) online.delete(clientId);
}

function isOnline(clientId) {
  const ws = online.get(clientId);
  return !!ws && ws.readyState === 1;
}

function getWs(clientId) {
  return online.get(clientId) || null;
}

// All currently-connected sockets — used for feed broadcasts, which (unlike
// friend requests/DMs) go out to everyone rather than one target.
function getAllOnline() {
  return [...online.values()];
}

function profileOf(clientId) {
  const p = profiles[clientId];
  return p ? { id: clientId, name: require('./content-filter').contentAllowed(p.name) ? p.name : 'Player', avatar: p.avatar, online: isOnline(clientId) } : null;
}

function areFriends(a, b) {
  return !!(
    !blockedPair(a, b) && friends[a] && friends[a].includes(b)
    && friends[b] && friends[b].includes(a)
  );
}

const searchKey = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/gu, ' ').trim();

// Search public nicknames only. Keep at most twenty candidates in memory;
// account IDs remain internal request targets, never alternate search terms.
function searchPlayers(clientId, query) {
  const deleted = require('./deleted-identities');
  if (!profiles[clientId] || deleted.isDeleted(clientId) || typeof query !== 'string') return [];
  const trimmed = query.trim();
  if (!trimmed || [...trimmed].length > 20) return [];
  const key = searchKey(trimmed);
  if (!key) return [];
  const exactOnly = [...key].length === 1;
  const candidates = [];
  for (const [id, profile] of Object.entries(profiles)) {
    // Onboarding metadata is private guidance, not profile visibility: web
    // players can already have a public nickname while this flag is pending.
    if (id === clientId || deleted.isDeleted(id) || blockedPair(clientId, id)) continue;
    if (typeof profile.name !== 'string' || !require('./content-filter').contentAllowed(profile.name)) continue;
    const nameKey = searchKey(profile.name);
    const rank = nameKey === key ? 0 : exactOnly ? -1 : nameKey.startsWith(key) ? 1 : nameKey.includes(key) ? 2 : -1;
    if (rank < 0) continue;
    candidates.push({ id, nameKey, rank });
    candidates.sort((a, b) => a.rank - b.rank || a.nameKey.localeCompare(b.nameKey) || a.id.localeCompare(b.id));
    if (candidates.length > 20) candidates.pop();
  }
  return candidates.map(({ id }) => ({
    ...profileOf(id),
    relationship: areFriends(clientId, id) ? 'friends'
      : (requests[clientId] || []).includes(id) ? 'incoming'
        : (requests[id] || []).includes(clientId) ? 'outgoing' : 'none',
  }));
}

function sendRequest(fromId, toId) {
  if (!fromId || !toId || fromId === toId) return { ok: false };
  if (blockedPair(fromId, toId)) return { ok: false, reason: 'blocked' };
  if (!profiles[toId]) return { ok: false, reason: 'unknown_user' };
  if (areFriends(fromId, toId)) return { ok: false, reason: 'already_friends' };
  requests[toId] = requests[toId] || [];
  if (requests[toId].includes(fromId)) return { ok: false, reason: 'already_sent' };
  if (requests[toId].length >= MAX_PENDING_REQUESTS) return { ok: false, reason: 'request_inbox_full' };
  if ((friends[toId] || []).length >= MAX_FRIENDS) return { ok: false, reason: 'friend_list_full' };
  if ((friends[fromId] || []).length >= MAX_FRIENDS) return { ok: false, reason: 'friend_list_full' };
  requests[toId].push(fromId);
  persist();
  return { ok: true };
}

// Only creates the friendship if `fromId` is actually a pending requester of
// `id` — without this check, any authenticated client could send
// { type: 'friend_accept', requesterId: '<anyone>' } and force a mutual
// friendship (and therefore DM access, gated by areFriends()) with a victim
// who never sent a request.
function acceptRequest(id, fromId) {
  if (blockedPair(id, fromId)) return false;
  if (!(requests[id] || []).includes(fromId)) return false;
  friends[id] = friends[id] || [];
  friends[fromId] = friends[fromId] || [];
  if (friends[id].length >= MAX_FRIENDS || friends[fromId].length >= MAX_FRIENDS) return false;
  requests[id] = requests[id].filter((r) => r !== fromId);
  if (!friends[id].includes(fromId)) friends[id].push(fromId);
  if (!friends[fromId].includes(id)) friends[fromId].push(id);
  persist();
  return true;
}

function declineRequest(id, fromId) {
  const current = requests[id] || [];
  if (!current.includes(fromId)) return false;
  requests[id] = current.filter((r) => r !== fromId);
  persist();
  return true;
}

function removeFriend(id, otherId) {
  if (!areFriends(id, otherId)) return false;
  friends[id] = (friends[id] || []).filter((f) => f !== otherId);
  friends[otherId] = (friends[otherId] || []).filter((f) => f !== id);
  persist();
  return true;
}

function getFriendsList(clientId) {
  return (friends[clientId] || [])
    .filter((id) => areFriends(clientId, id))
    .map((id) => profileOf(id))
    .filter(Boolean);
}

function getPendingRequests(clientId) {
  return (requests[clientId] || []).filter(id => !blockedPair(clientId, id)).map((id) => profileOf(id)).filter(Boolean);
}

function deleteUser(clientId) {
  if (!clientId) return;
  // Remove profile
  delete profiles[clientId];
  // Remove from all friends lists (both directions)
  const myFriends = friends[clientId] || [];
  for (const fid of myFriends) {
    if (friends[fid]) friends[fid] = friends[fid].filter((f) => f !== clientId);
  }
  delete friends[clientId];
  // Remove from all pending requests (both sent and received)
  delete requests[clientId];
  for (const [id, list] of Object.entries(requests)) {
    if (list.includes(clientId)) {
      requests[id] = list.filter((r) => r !== clientId);
      if (!requests[id].length) delete requests[id];
    }
  }
  // Remove online presence
  online.delete(clientId);
  persist();
}

module.exports = {
  setOnline, updateProfile, setOffline, isOnline, getWs, getAllOnline, areFriends,
  sendRequest, acceptRequest, declineRequest, removeFriend,
  getFriendsList, getPendingRequests, profileOf, deleteUser, searchPlayers,
  onboardingOf, updateOnboarding, completeOnboardingProfile, flush: persist.flush,
};
