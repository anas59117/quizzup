require('dotenv').config();
const storage = require('./storage/runtime');
storage.assertReady();
const express = require('express');
const { WebSocketServer } = require('ws');
const cors = require('cors');
const http = require('http');
const { listCategories, warmCache, questionKey, CATEGORIES, isReleaseExcludedTopic, assertReleaseTopicAllowed } = require('./questions');
const { normalizeQuestionLanguage, listQuestionCategories,
  assertQuestionLanguageAvailable, prepareQuestionDisplays, isTranslationFailure } = require('./quiz-language');
const reports = require('./reports');
const userReports = require('./user-reports');
const social = require('./social');
const posts = require('./posts');
const messaging = require('./messaging');
const challenges = require('./challenges');
const asyncChallenges = require('./async-challenges');
const matchHistory = require('./match-history');
const { mountMediaRoutes } = require('./community-media');
const game = require('./game');
const RateLimiter = require('./rate-limit');
const { getClientIp } = require('./client-ip');
const { flushAllJsonWriters } = require('./json-writer');
const { verifyIdToken, verifyFirebaseIdToken, sweepCache, revokeFirebaseIdentity, recentFirebaseLogin, isDeletedToken } = require('./auth');
const deleted = require('./deleted-identities');
const { contentAllowed } = require('./content-filter');
const { issueOrRefreshGuestToken, verifyGuestToken } = require('./guest-auth');
const { linkFirebaseIdentity, unlinkByCanonical } = require('./account-links');
const stats = require('./stats');
const { getAvatarItem } = require('./shop');
const categoryStats = require('./category-stats');
const topicStats = require('./topic-stats');
const follows = require('./follows');
const notifications = require('./notifications');
const crypto = require('crypto');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const redisAdapter = require('./redis-adapter');
const { ROOM_TTL_MS, CODE_ALPHABET, MAX_ROOM_PLAYERS } = require('./config');
const { randomRoomCode } = require('./ids');
const { cleanDisplayName, cleanAvatar, isPhotoPath } = require('./sanitize');
const { mountPhotoRoutes } = require('./profile-photos');

function boundedSetting(name, fallback, min, max) {
  const raw = String(process.env[name] || '').trim();
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
}
// A configurable admission bound, not a claim about a host's measured capacity.
const MAX_WS_CONNECTIONS = boundedSetting('MAX_WS_CONNECTIONS', 1000, 2, 100000);
const WS_IDENTIFY_TIMEOUT_MS = boundedSetting('WS_IDENTIFY_TIMEOUT_MS', 15000, 250, 60000);

const app = express();
const server = http.createServer(app);
let shuttingDown = false;
let activeHttpRequests = 0;
app.use((req, res, next) => {
  if (shuttingDown) return res.status(503).set('Retry-After', '5').json({ code: 'SERVER_RESTARTING' });
  activeHttpRequests++;
  let finished = false;
  const done = () => { if (!finished) { finished = true; activeHttpRequests--; } };
  res.once('finish', done); res.once('close', done);
  next();
});

function normalizeOrigin(origin) {
  if (!origin) return '';
  return String(origin).trim().replace(/\/$/, '');
}

const allowedOrigins = String(process.env.CORS_ORIGIN || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);
const allowAnyOrigin = allowedOrigins.includes('*');

function isAllowedOrigin(origin) {
  // Native clients may omit Origin. Browser clients still need an allowed
  // origin, and every socket must identify before using account/game actions.
  if (origin === undefined) return true;
  if (!allowedOrigins.length || allowAnyOrigin) return true;
  return !!origin && allowedOrigins.includes(normalizeOrigin(origin));
}

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 16 * 1024,
  verifyClient: ({ origin }, done) => {
    if (!isAllowedOrigin(origin)) return done(false, 403, 'Forbidden');
    if (shuttingDown || wss.clients.size >= MAX_WS_CONNECTIONS) {
      return done(false, 503, 'Server busy', { 'Retry-After': '5' });
    }
    done(true);
  },
});

const loopDelay = monitorEventLoopDelay({ resolution: 20 });
loopDelay.enable();
let loopSnapshot = { p99Ms: 0, maxMs: 0 };
const metricsTimer = setInterval(() => {
  loopSnapshot = { p99Ms: loopDelay.percentile(99) / 1e6, maxMs: loopDelay.max / 1e6 };
  loopDelay.reset();
}, 5000);
metricsTimer.unref();

app.use(cors(
  !allowedOrigins.length || allowAnyOrigin
    ? {}
    : { origin: allowedOrigins }
));

const PORT = process.env.PORT || 3001;
const configuredConnectionCap = Number(process.env.MAX_WS_CONNECTIONS_PER_IP);
const MAX_WS_CONNECTIONS_PER_IP = Number.isFinite(configuredConnectionCap)
  ? Math.max(0, Math.min(1000, configuredConnectionCap))
  : 100;
const WS_HEARTBEAT_MS = 30 * 1000;
const ROOM_RECONNECT_GRACE_MS = 15 * 1000;

if (process.env.NODE_ENV === 'production' && !allowedOrigins.length) {
  console.warn('CORS_ORIGIN is not configured; WebSocket origin checks are open.');
}
if (process.env.NODE_ENV === 'production' && !process.env.DATA_DIR) {
  console.warn('DATA_DIR is not configured; JSON persistence may be ephemeral on this host.');
}

const waitingPlayers = [];
// How long a quick-match player waits for a human before a bot opponent joins
// (random 6-10 s, so it feels like someone else just connected).
const botMatchDelayMs = () => 6000 + Math.floor(Math.random() * 4000);
const privateRooms = new Map();
const roomInvitations = require('./room-invitations').createRoomInvitations({
  roomOf: code => privateRooms.get(code), profileOf: social.profileOf,
  areFriends: social.areFriends, blockedPair: userReports.blockedPair,
  isBusy: id => isBusy(social.getWs(id)?.socialState?.playerId, id) || isWaiting(id),
  notify: (id, invitation) => game.send(social.getWs(id), { type: 'room_invite', invitation }),
  changed: room => broadcastRoomUpdate(room), maxPlayers: MAX_ROOM_PLAYERS,
});
const connectionsByIp = new Map();
const roomByClient = new Map();
const pendingPlayers = new Set();
const pendingClients = new Set();
let activeMessageHandlers = 0;
const limiter = new RateLimiter();
const ipLimiter = new RateLimiter(2000, 40);
const guestAuthLimiter = new RateLimiter(60 * 1000, 30);
const accountLinkLimiter = new RateLimiter(60 * 1000, 10);
const photoLimiter = new RateLimiter(60 * 1000, 8);
const photoStore = mountPhotoRoutes(app, { verifyIdToken, social, getClientIp, limiter: photoLimiter });

const mediaStore = mountMediaRoutes(app, { verifyIdToken, limiter: photoLimiter, getClientIp });

function ownedAvatar(value, uid, fallback = 'robot') {
  const avatar = cleanAvatar(value, fallback);
  if (isPhotoPath(avatar) && !photoStore.owns(uid, avatar)) return fallback;
  return canUseAvatarItem(avatar, uid) ? avatar : fallback;
}

function canUseAvatarItem(avatar, uid) {
  const item = getAvatarItem(avatar);
  return !item || stats.ownsItem(uid, item.id);
}

function gameplayAvatar(data, state) {
  // An already authenticated personal photo takes precedence over stale join
  // payloads queued before the persisted profile was restored.
  return isPhotoPath(state.avatar) ? state.avatar : ownedAvatar(data.avatar, state.clientId, state.avatar);
}

const actionLimiters = {
  identifySocket: new RateLimiter(60 * 1000, 6),
  identifyIp: new RateLimiter(60 * 1000, 30),
  friendRequest: new RateLimiter(60 * 1000, 10),
  friendSearch: new RateLimiter(60 * 1000, 60),
  friendMutation: new RateLimiter(60 * 1000, 30),
  profileUpdate: new RateLimiter(60 * 1000, 8),
  onboardingUpdate: new RateLimiter(60 * 1000, 30),
  dm: new RateLimiter(10 * 1000, 20),
  gameChat: new RateLimiter(10 * 1000, 12),
  roomJoin: new RateLimiter(30 * 1000, 10),
  roomJoinIp: new RateLimiter(30 * 1000, 30),
  roomInvitation: new RateLimiter(60 * 1000, 40),
  feedList: new RateLimiter(10 * 1000, 10),
  leaderboardList: new RateLimiter(10 * 1000, 8),
  playerProfile: new RateLimiter(10 * 1000, 15),
  follow: new RateLimiter(60 * 1000, 30),
  moderation: new RateLimiter(60 * 1000, 30),
  moderationIp: new RateLimiter(60 * 1000, 120),
  postCreate: new RateLimiter(60 * 1000, 5),
  postReact: new RateLimiter(10 * 1000, 30),
  postReport: new RateLimiter(60 * 1000, 20),
  shop: new RateLimiter(60 * 1000, 30),
};

function allowAction(limiterInstance, key, ws, code = 'RATE_LIMITED') {
  if (!key || limiterInstance.check(key)) return true;
  // Rate limiting is a recoverable action-level condition, not a fatal
  // transport/game error. Keep it out of the generic "error" message type
  // because the frontend intentionally sends those to the full error screen.
  game.send(ws, { type: 'rate_limited', code });
  return false;
}

function validCategoryKey(value) {
  return typeof value === 'string' && !isReleaseExcludedTopic(value) && Object.prototype.hasOwnProperty.call(CATEGORIES, value)
    ? value
    : null;
}

function newRoomCode() {
  let code;
  do {
    code = randomRoomCode(CODE_ALPHABET, 5);
  } while (privateRooms.has(code));
  return code;
}

function notifyPresence(clientId, isOnline) {
  if (!clientId) return;
  social.getFriendsList(clientId).forEach((f) => {
    const fws = social.getWs(f.id);
    if (fws) game.send(fws, { type: 'presence', id: clientId, online: isOnline });
  });
}

async function handleIdentify(ws, data, state) {
  const requestedName = cleanDisplayName(data.name, state.name);

  const uid = await verifyIdToken(data.idToken);
  // Verification can outlive the identification deadline or a network close.
  // Never register presence or recover a game onto an unusable transport.
  if (ws.readyState !== 1) return;
  if (!uid || deleted.isDeleted(uid)) {
    game.send(ws, { type: 'auth_required', code: await isDeletedToken(data.idToken) ? 'ACCOUNT_DELETED' : 'INVALID_TOKEN' });
    return;
  }
  // Recovery runs during identify, before a gameplay join can arrive.
  ws.presentationVersion = data.presentationVersion === 1 ? 1 : 0;
  ws.questionLanguage = normalizeQuestionLanguage(data.lang);

  // A live WebSocket is bound to one verified QuizzUp identity. Account
  // switching on the same transport creates ambiguous game/social ownership
  // and can bypass account-keyed abuse limits. Open a fresh socket instead.
  if (state.clientId && state.clientId !== uid) {
    game.send(ws, { type: 'auth_required', code: 'IDENTITY_SWITCH_NOT_ALLOWED' });
    ws.close(1008, 'Identity switch is not allowed on an authenticated socket');
    return;
  }

  // An earlier action may have changed memory while its durable write failed.
  // Only a successful flush allows identify to confirm that onboarding state.
  // Keep ordinary identification available during a storage outage.
  let onboardingDurable = true;
  try { await social.flush(); }
  catch { onboardingDurable = false; }
  if (ws.readyState !== 1 || deleted.isDeleted(uid) || (state.clientId && state.clientId !== uid)) return;

  const persistedProfile = social.profileOf(uid);
  if (!contentAllowed(persistedProfile?.name || requestedName)) { game.send(ws, { type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' }); return; }
  state.name = persistedProfile?.name || requestedName;
  // Keep existing profile appearances while checking ownership for new selections.
  state.avatar = persistedProfile && !isPhotoPath(persistedProfile.avatar)
    ? persistedProfile.avatar
    : ownedAvatar(persistedProfile?.avatar || data.avatar, uid);

  // Check the target identity before attaching it to this socket. This
  // prevents a rejected duplicate socket from marking the legitimate one
  // offline when its close event fires.
  let activeSession = game.findActiveSessionByClientId(uid);
  if (activeSession && activeSession.player.connected && activeSession.player.ws !== ws) {
    game.send(ws, { type: 'already_connected' });
    ws.close(1008, 'Account already connected to an active game');
    return;
  }

  let roomSession = findRoomSessionByClientId(uid);
  if (
    roomSession
    && roomSession.player.connected !== false
    && roomSession.player.ws
    && roomSession.player.ws !== ws
  ) {
    game.send(ws, { type: 'already_connected' });
    ws.close(1008, 'Account already connected to a private room');
    return;
  }

  if (data.recoverRoom === false && roomSession && roomSession.player.connected === false) {
    leaveRoomByClientId(uid);
    roomSession = null;
  }

  state.clientId = uid;
  const finishedSession = game.findFinishedSessionByClientId(uid);
  const recoverySession = activeSession || (
    data.recoverGame === false ? null : finishedSession
  );
  if (activeSession?.game.presentationVersion === 1 && ws.presentationVersion !== 1) {
    game.send(ws, {
      type: 'error', code: 'CLIENT_UPDATE_REQUIRED',
      message: 'Reload the app to rejoin this match.',
    });
    return;
  }
  const reconnected = !!(
    recoverySession
    && game.reconnectPlayer(uid, ws, state.playerId)
  );

  // If the result screen is already in browser memory, do not replay it, but
  // still attach the new socket to the retained finished game. This keeps a
  // genuine rematch possible after a brief connection drop on the result page.
  if (!reconnected && data.recoverGame === false && finishedSession) {
    game.reattachFinishedPlayer(uid, ws, state.playerId);
  }
  const roomReconnected = (
    !reconnected
    && data.recoverRoom !== false
    && reconnectRoomPlayer(uid, ws, state.playerId)
  );

  // On recovery, keep the identity already attached to the match/lobby
  // instead of overwriting it with a fresh tab's temporary defaults.
  if (reconnected && recoverySession) {
    state.name = recoverySession.player.name;
    state.avatar = recoverySession.player.avatar;
  } else if (roomReconnected && roomSession) {
    state.name = roomSession.player.name;
    state.avatar = roomSession.player.avatar;
  }

  social.setOnline(state.clientId, ws, state.name, state.avatar);
  game.send(ws, { type: 'identified', clientId: uid, reconnected, roomReconnected, profile: social.profileOf(uid), ...(onboardingDurable ? { onboarding: social.onboardingOf(uid) } : {}) });
  challenges.expire();
  game.send(ws, { type: 'conversations_list', ...messaging.summaries(state.clientId) });
  game.send(ws, { type: 'friends_list', friends: social.getFriendsList(state.clientId) });
  game.send(ws, { type: 'friend_requests', requests: social.getPendingRequests(state.clientId) });
  game.send(ws, { type: 'room_invites', invitations: roomInvitations.incoming(state.clientId) });
  game.send(ws, { type: 'stats', stats: fullStats(state.clientId) });
  game.send(ws, { type: 'feed_list', posts: posts.getFeed({ viewerId: state.clientId }) });
  const pending = notifications.take(state.clientId);
  if (pending.length) game.send(ws, { type: 'notifications', notifications: pending });
  notifyPresence(state.clientId, true);
}

function handleLeaderboard(ws, data, state) {
  if (data.type !== 'leaderboard_list') return false;

  const key = state.clientId || state.ip;
  if (!allowAction(actionLimiters.leaderboardList, key, ws, 'LEADERBOARD_RATE_LIMITED')) return true;

  const category = validCategoryKey(data.category);
  const board = category
    ? topicStats.getTopicLeaderboard(category, 50, state.clientId, data.ranking === 'mastery' ? 'mastery' : 'xp')
    : stats.getLeaderboard(50, state.clientId);
  const entries = board.entries.map((entry) => {
    const profile = social.profileOf(entry.clientId);
    return {
      id: entry.clientId,
      rank: entry.rank,
      name: profile?.name || 'Player',
      avatar: profile?.avatar || 'Q',
      games: entry.games,
      wins: entry.wins,
      streak: entry.streak,
      xp: entry.xp,
      level: entry.level,
      ...(category && data.ranking === 'mastery' ? { mastery: entry.mastery } : {}),
      winRate: entry.winRate,
      isYou: !!state.clientId && entry.clientId === state.clientId,
    };
  });

  game.send(ws, {
    type: 'leaderboard_list',
    category,
    entries,
    total: board.total,
    yourRank: board.yourRank,
  });
  return true;
}

// Coin shop (frames) and rewarded-ad payouts. Prices and ownership are
// validated in stats.js; the client only sends intents.
function handleShop(ws, data, state) {
  if (data.type !== 'shop_buy' && data.type !== 'shop_equip' && data.type !== 'ad_reward') return false;
  if (!requireAuth(ws, state)) return true;
  if (!allowAction(actionLimiters.shop, state.clientId, ws, 'SHOP_RATE_LIMITED')) return true;

  if (data.type === 'ad_reward') {
    const gameId = typeof data.gameId === 'string' ? data.gameId : '';
    const result = stats.claimAdReward(state.clientId, gameId);
    game.send(ws, { type: 'ad_reward_result', ok: result.ok, coins: result.coins || 0, error: result.error || null });
  } else {
    const itemId = typeof data.itemId === 'string' ? data.itemId.slice(0, 32) : '';
    const result = data.type === 'shop_buy'
      ? stats.buyFrame(state.clientId, itemId)
      : stats.equipFrame(state.clientId, itemId);
    game.send(ws, {
      type: 'shop_result', action: data.type === 'shop_buy' ? 'buy' : 'equip',
      itemId, ok: result.ok, error: result.error || null,
    });
  }
  game.send(ws, { type: 'stats', stats: fullStats(state.clientId) });
  return true;
}

function handleFeed(ws, data, state) {
  const { clientId } = state;
  if (data.type === 'post_get') {
    if (!clientId) {
      game.send(ws, { type: 'community_error', action: data.type, code: 'AUTH_REQUIRED' });
      return true;
    }
    if (!actionLimiters.feedList.check(clientId)) {
      game.send(ws, { type: 'community_error', action: data.type, code: 'FEED_RATE_LIMITED' });
      return true;
    }
    const postId = typeof data.postId === 'string' ? data.postId.slice(0, 100) : '';
    game.send(ws, { type: 'post_detail', postId, post: posts.getPost(postId, clientId) });
    return true;
  }
  if (data.type === 'feed_list') {
    if (data.scope === 'mine' && !clientId) {
      game.send(ws, { type: 'community_error', action: data.type, code: 'AUTH_REQUIRED' });
      return true;
    }
    const feedKey = clientId || state.ip;
    if (!allowAction(actionLimiters.feedList, feedKey, ws, 'FEED_RATE_LIMITED'))
      return true;
    const category = validCategoryKey(data.category);
    const scope = data.scope === 'mine' ? 'mine' : data.scope === 'topics' ? 'topics' : data.scope === 'following' && clientId ? 'following' : 'all';
    const categories = scope === 'topics'
      ? [...new Set((Array.isArray(data.categories) ? data.categories : []).map(validCategoryKey).filter(Boolean))].sort()
      : undefined;
    const feedPosts = posts.getFeed({
      limit: 40,
      viewerId: clientId,
      category,
      categories,
      authorIds:
        scope === 'mine' ? [clientId] : scope === 'following' ? follows.getFollowing(clientId) : undefined,
    });
    game.send(ws, { type: 'feed_list', posts: feedPosts, category, scope, ...(categories ? { categories } : {}) });
    return true;
  }
  if (data.type === 'post_create') {
    if (!clientId) {
      game.send(ws, { type: 'auth_required' });
      return true;
    }
    if (
      !allowAction(actionLimiters.postCreate, clientId, ws, 'POST_RATE_LIMITED')
    )
      return true;
    if (![data.text, data.question?.prompt, ...(Array.isArray(data.question?.answers) ? data.question.answers : [])].every(contentAllowed)) { game.send(ws, { type: 'community_error', action: data.type, code: 'CONTENT_NOT_ALLOWED' }); return true; }
    const category =
      typeof data.category === 'string' &&
      Object.prototype.hasOwnProperty.call(CATEGORIES, data.category)
        ? data.category
        : null;
    if (data.mediaUrl && !mediaStore.owns(clientId, data.mediaUrl)) {
      game.send(ws, {
        type: 'community_error',
        action: data.type,
        code: 'INVALID_MEDIA',
      });
      return true;
    }
    const post = posts.addPost(
      clientId,
      state.name,
      state.avatar,
      category,
      data.text,
      { mediaUrl: data.mediaUrl, question: data.question },
    );
    if (!post)
      game.send(ws, {
        type: 'community_error',
        action: data.type,
        code: 'INVALID_POST',
      });
    if (post)
      social
        .getAllOnline()
        .forEach(peer => {
          const visiblePost = posts.getPost(post.id, peer.socialState?.clientId);
          if (visiblePost) game.send(peer, { type: 'post_created', post: visiblePost });
        });
    return true;
  }
  if (
    ['post_comments', 'post_comment', 'comment_react', 'post_question_answer'].includes(
      data.type,
    )
  ) {
    if (!clientId) {
      game.send(ws, {
        type: 'community_error',
        action: data.type,
        code: 'AUTH_REQUIRED',
      });
      return true;
    }
    if (!actionLimiters.postReact.check(clientId)) {
      game.send(ws, {
        type: 'community_error',
        action: data.type,
        code: 'COMMUNITY_RATE_LIMITED',
      });
      return true;
    }
    if (data.type === 'post_comment' && !contentAllowed(data.text)) { game.send(ws, { type: 'community_error', action: data.type, code: 'CONTENT_NOT_ALLOWED' }); return true; }
    const postId = String(data.postId || '');
    const result =
      data.type === 'post_comments'
        ? posts.getComments(postId, clientId)
        : data.type === 'post_comment'
          ? posts.addComment(
              postId,
              clientId,
              state.name,
              state.avatar,
              data.text,
              data.parentId,
            )
          : data.type === 'comment_react'
            ? posts.toggleCommentReaction(postId, data.commentId, clientId)
            : posts.answerQuestion(postId, data.answerIndex, clientId);
    if (!result)
      game.send(ws, {
        type: 'community_error',
        action: data.type,
        code: 'INVALID_POST_ACTION',
      });
    else if (data.type === 'post_comments')
      game.send(ws, { type: 'post_comments', postId, comments: result });
    else if (data.type === 'post_comment')
      social
        .getAllOnline()
        .forEach((peer) => {
          const comments = posts.getComments(postId, peer.socialState?.clientId);
          const comment = comments?.find(c => c.id === result.comment.id);
          if (comment) game.send(peer, { type: 'post_commented', ...result, comment });
        });
    else if (data.type === 'comment_react')
      social.getAllOnline().forEach(peer => {
        const viewerId = peer.socialState?.clientId;
        if (userReports.blockedPair(viewerId, clientId)) return;
        const comments = posts.getComments(postId, viewerId);
        if (comments?.some(c => c.id === result.commentId))
          game.send(peer, { type: 'post_comment_reacted', ...result });
      });
    else game.send(ws, { type: 'post_question_result', ...result });
    return true;
  }
  if (data.type === 'post_react') {
    if (!clientId) return true;
    if (
      !allowAction(
        actionLimiters.postReact,
        clientId,
        ws,
        'REACTION_RATE_LIMITED',
      )
    )
      return true;
    const result = posts.toggleReaction(String(data.postId || ''), clientId);
    if (result)
      social
        .getAllOnline()
        .forEach(peer => {
          const viewerId = peer.socialState?.clientId;
          if (!userReports.blockedPair(viewerId, clientId) && posts.getPost(result.id, viewerId))
            game.send(peer, { type: 'post_reacted', ...result });
        });
    return true;
  }
  if (data.type === 'post_report') {
    if (!clientId) return true;
    if (
      !allowAction(
        actionLimiters.postReport,
        clientId,
        ws,
        'REPORT_RATE_LIMITED',
      )
    )
      return true;
    const result = posts.reportPost(String(data.postId || ''), clientId);
    if (result?.accepted)
      game.send(ws, { type: 'post_report_ack', id: result.id });
    if (result?.hidden) {
      social
        .getAllOnline()
        .forEach((peer) =>
          game.send(peer, { type: 'post_hidden', id: result.id }),
        );
    }
    return true;
  }
  return false;
}

// "Ton ami X t'a dépassé en NBA": when a player's theme XP passes a friend's,
// tell that friend now if online, otherwise on their next visit.

function notifyOvertakenFriends({ clientId, categoryKey, beforeXp, afterXp }) {
  const me = social.profileOf(clientId);
  if (!me) return;
  for (const friend of social.getFriendsList(clientId)) {
    const theirs = topicStats.getTopic(friend.id, categoryKey);
    if (!theirs.games || !(beforeXp <= theirs.xp && afterXp > theirs.xp)) continue;
    const notification = {
      type: 'friend_overtook',
      fromId: clientId,
      fromName: me.name,
      fromAvatar: me.avatar,
      category: categoryKey,
      at: Date.now(),
    };
    const ws = social.getWs(friend.id);
    if (ws && ws.readyState === 1) game.send(ws, { type: 'notification', notification });
    else notifications.push(friend.id, notification);
  }
}
game.setTopicProgressListener((event) => {
  try {
    notifyOvertakenFriends(event);
  } catch (err) {
    console.error('friend overtake notification failed:', err);
  }
});

function fullStats(clientId) {
  return {
    ...stats.getStats(clientId),
    topics: topicStats.getPlayerTopics(clientId, 12),
    masteryTopics: topicStats.getMasteryTopics(clientId),
    masterySummary: topicStats.masterySummary(clientId),
    followedThemes: messaging.getFollowedThemes(clientId),
    recentThemes: topicStats.getRecentTopics(clientId),
    ...follows.counts(clientId),
  };
}

function publicProfile(viewerId, targetId) {
  const profile = social.profileOf(targetId);
  if (!profile) return null;
  const s = stats.getStats(targetId);
  return {
    id: targetId,
    name: profile.name,
    avatar: profile.avatar,
    online: profile.online,
    level: s.level,
    games: s.games,
    wins: s.wins,
    ...follows.counts(targetId),
    topics: topicStats.getPlayerTopics(targetId, 6),
    masteryTopics: topicStats.getMasteryTopics(targetId).slice(0, 6),
    masterySummary: topicStats.masterySummary(targetId),
    isYou: viewerId === targetId,
    isFollowing: !!viewerId && follows.isFollowing(viewerId, targetId),
    isFriend: !!viewerId && social.areFriends(viewerId, targetId),
  };
}

function handleFollow(ws, data, state) {
  const { clientId } = state;
  if (data.type === 'player_profile') {
    const key = clientId || state.ip;
    if (!allowAction(actionLimiters.playerProfile, key, ws, 'PROFILE_RATE_LIMITED')) return true;
    const profile = publicProfile(clientId, String(data.targetId || ''));
    game.send(ws, profile
      ? { type: 'player_profile', profile }
      : { type: 'player_profile_unavailable', targetId: String(data.targetId || '') });
    return true;
  }
  if (data.type === 'follow' || data.type === 'unfollow') {
    if (!clientId) { game.send(ws, { type: 'auth_required', code: 'AUTH_REQUIRED' }); return true; }
    if (!allowAction(actionLimiters.follow, clientId, ws, 'FOLLOW_RATE_LIMITED')) return true;
    const targetId = String(data.targetId || '');
    if (!social.profileOf(targetId)) return true;
    if (data.type === 'follow' && userReports.blockedPair(clientId, targetId)) {
      game.send(ws, { type: 'follow_updated', targetId, isFollowing: false, ...follows.counts(targetId), mine: follows.counts(clientId), reason: 'blocked' });
      return true;
    }
    const result = data.type === 'follow' ? follows.follow(clientId, targetId) : follows.unfollow(clientId, targetId);
    game.send(ws, {
      type: 'follow_updated',
      targetId,
      isFollowing: follows.isFollowing(clientId, targetId),
      ...follows.counts(targetId),
      mine: follows.counts(clientId),
      reason: result.ok ? undefined : result.reason,
    });
    if (data.type === 'follow' && result.changed) {
      const me = social.profileOf(clientId);
      const targetWs = social.getWs(targetId);
      if (targetWs && me) game.send(targetWs, { type: 'new_follower', from: me, ...follows.counts(targetId) });
    }
    return true;
  }
  return false;
}

async function handleMessaging(ws, data, state) {
  if (
    ![
      'dm',
      'dm_history',
      'dm_read',
      'conversations_list',
      'challenge_create',
      'challenge_respond',
      'async_challenge_play',
      'async_challenge_answer',
      'theme_follow',
      'match_history',
    ].includes(data.type)
  )
    return false;
  const uid = state.clientId,
    targetId = typeof data.targetId === 'string' ? data.targetId : '';
  try {
    if (!uid) throw Error('AUTH_REQUIRED');
    challenges.expire();
    if (!actionLimiters.dm.check(uid)) throw Error('SOCIAL_RATE_LIMITED');
    if (data.type === 'conversations_list')
      game.send(ws, { type: data.type, ...messaging.summaries(uid) });
    if (data.type === 'dm_history')
      game.send(ws, {
        type: data.type,
        ...messaging.history(uid, targetId, data.before),
      });
    if (data.type === 'dm_read') {
      messaging.read(uid, targetId);
      game.send(ws, { type: data.type, targetId });
      game.send(ws, {
        type: 'conversations_list',
        ...messaging.summaries(uid),
      });
    }
    if (data.type === 'dm') {
      const message = messaging.send(uid, targetId, data.text, {
        clientMessageId: data.clientMessageId,
      });
      await messaging.flush();
      if (deleted.isDeleted(uid) || deleted.isDeleted(targetId)) return true;
      game.send(ws, { type: 'dm_sent', message });
      game.send(social.getWs(targetId), { type: 'dm', message });
    }
    if (data.type === 'theme_follow') {
      const category = validCategoryKey(data.category);
      if (!category || typeof data.following !== 'boolean')
        throw Error('INVALID_CATEGORY');
      messaging.setThemeFollowing(uid, category, data.following);
      game.send(ws, { type: 'stats', stats: fullStats(uid) });
    }
    if (data.type === 'match_history')
      game.send(ws, { type: 'match_history', matches: matchHistory.list(uid) });
    if (data.type === 'challenge_create') {
      const requestId = challenges.validateRequestId(data.requestId);
      const category = validCategoryKey(data.category);
      if (!category) throw Error('INVALID_CATEGORY');
      if (data.mode && !['live', 'async'].includes(data.mode))
        throw Error('INVALID_MODE');
      assertQuestionLanguageAvailable(ws.questionLanguage, category);
      const fixedQuestions = data.mode === 'async'
        ? require('./questions').getQuestions(6, category, Math.random, { participantIds: [uid, targetId] })
        : null;
      if (fixedQuestions && fixedQuestions.length !== 6)
        throw Error('INSUFFICIENT_QUESTIONS');
      if (fixedQuestions) prepareQuestionDisplays(fixedQuestions, ws.questionLanguage, category);
      const challenge = challenges.create(uid, targetId, category, data.mode, requestId);
      if (fixedQuestions) asyncChallenges.create(challenge, fixedQuestions);
      const message = messaging.send(uid, targetId, '', {
        kind: 'challenge',
        challenge,
        clientMessageId: `challenge:${challenge.id}`,
      });
      await Promise.all([
        messaging.flush(), challenges.flush(), asyncChallenges.flush(),
      ]);
      if (deleted.isDeleted(uid) || deleted.isDeleted(targetId)) return true;
      game.send(ws, { type: 'dm_sent', message, requestId });
      game.send(social.getWs(targetId), { type: 'dm', message });
      for (const id of [uid, targetId])
        game.send(social.getWs(id), { type: 'challenge_updated', challenge });
    }
    if (
      data.type === 'async_challenge_play' ||
      data.type === 'async_challenge_answer'
    ) {
      if (isBusy(state.playerId, uid) || isWaiting(uid))
        throw Error('PLAYERS_UNAVAILABLE');
      const result = data.type === 'async_challenge_play'
        ? asyncChallenges.play(uid, data.challengeId, ws.questionLanguage)
        : asyncChallenges.answer(uid, data.challengeId, data.round, data.answerIndex, ws.questionLanguage);
      await flushAllJsonWriters();
      game.send(ws, {
        type: 'async_challenge_state',
        ...result,
        ...(result.topicProgression ? { stats: fullStats(uid) } : {}),
        requestId: typeof data.requestId === 'string'
          ? data.requestId.slice(0, 80) : undefined,
      });
    }
    if (data.type === 'challenge_respond') {
      const requestId = challenges.validateRequestId(data.requestId);
      if (typeof data.accept !== 'boolean') throw Error('INVALID_RESPONSE');
      if (data.accept) assertReleaseTopicAllowed(challenges.get(data.challengeId)?.category);
      const challenge = await challenges.respond(uid, data.challengeId, data.accept, {
        requestId,
        available: (c) =>
          (c.mode === 'async' ? [c.toId] : [c.fromId, c.toId]).every((id) => {
            const peer = social.getWs(id),
              st = peer?.socialState;
            return (
              peer?.readyState === 1 &&
              st &&
              !isBusy(st.playerId, id) &&
              !isWaiting(id)
            );
          }),
        start: (c) => {
          const players = [c.fromId, c.toId].map((id) => {
            const peer = social.getWs(id),
              st = peer.socialState;
            return {
              ws: peer,
              id: st.playerId,
              clientId: id,
              name: st.name,
              avatar: st.avatar,
            };
          });
          players.forEach((p) =>
            game.send(p.ws, { type: 'joined', playerId: p.id, name: p.name }),
          );
          return startGameGuarded(players, c.category, {
            socialChallenge: true,
          }).then(() => game.findActiveSessionByClientId(c.fromId)?.game);
        },
      });
      await Promise.all([challenges.flush(), messaging.flush()]);
      if (deleted.isDeleted(uid) || deleted.isDeleted(challenge.fromId)) return true;
      if (requestId) game.send(ws, { type: 'challenge_action_confirmed', requestId, challenge });
    }
  } catch (err) {
    game.send(ws, {
      type: 'social_error',
      action: data.type,
      code: err.code || err.message || 'SOCIAL_FAILED',
      challengeId: data.challengeId,
      requestId: typeof data.requestId === 'string'
        ? data.requestId.slice(0, 80) : undefined,
      targetId,
    });
  }
  return true;
}

async function handleOnboarding(ws, data, state) {
  if (data.type !== 'onboarding_update') return false;
  const { clientId } = state;
  const fail = code => game.send(ws, { type: 'onboarding_update_failed', ...(clientId ? { clientId } : {}), code });
  if (!clientId) { fail('AUTH_REQUIRED'); return true; }
  if (!actionLimiters.onboardingUpdate.check(clientId)) { fail('ONBOARDING_RATE_LIMITED'); return true; }
  if (Object.keys(data).some(key => key !== 'type' && key !== 'action')) { fail('INVALID_PAYLOAD'); return true; }
  const result = social.updateOnboarding(clientId, data.action);
  if (!result.ok) { fail(result.code); return true; }
  try {
    await social.flush();
    if (ws.readyState === 1 && state.clientId === clientId && !deleted.isDeleted(clientId)) {
      game.send(ws, { type: 'onboarding_updated', clientId, onboarding: social.onboardingOf(clientId) });
    }
  } catch { fail('STORAGE_UNAVAILABLE'); }
  return true;
}

async function handleSocial(ws, data, state) {
  const { clientId } = state;
  if (handleFollow(ws, data, state)) return true;

  if (data.type === 'friend_search') {
    const query = typeof data.query === 'string' ? data.query.trim() : '';
    const requestId = typeof data.requestId === 'string' ? data.requestId.slice(0, 80) : null;
    const fail = code => game.send(ws, { type: 'friend_search_failed', query: [...query].slice(0, 20).join(''), requestId, code });
    if (!clientId) { fail('AUTH_REQUIRED'); return true; }
    if (!actionLimiters.friendSearch.check(clientId)) { fail('FRIEND_SEARCH_RATE_LIMITED'); return true; }
    if (typeof data.query !== 'string' || [...query].length > 20) { fail('INVALID_QUERY'); return true; }
    game.send(ws, { type: 'friend_search_results', query, requestId, players: social.searchPlayers(clientId, query) });
    return true;
  }

  if (data.type === 'profile_update') {
    if (!clientId) {
      game.send(ws, { type: 'auth_required', code: 'AUTH_REQUIRED' });
      return true;
    }
    if (!allowAction(actionLimiters.profileUpdate, clientId, ws, 'PROFILE_UPDATE_RATE_LIMITED')) {
      return true;
    }

    if (!contentAllowed(data.name)) { game.send(ws, { type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' }); return true; }
    const name = cleanDisplayName(data.name, state.name);
    if (isPhotoPath(data.avatar) && !photoStore.owns(clientId, data.avatar)) {
      game.send(ws, { type: 'profile_update_failed', code: 'INVALID_PHOTO' });
      return true;
    }
    const avatar = cleanAvatar(data.avatar, state.avatar);
    if (avatar !== social.profileOf(clientId)?.avatar && !canUseAvatarItem(avatar, clientId)) {
      game.send(ws, { type: 'profile_update_failed', code: 'AVATAR_NOT_OWNED' });
      return true;
    }
    state.name = name;
    state.avatar = avatar;
    const profile = social.updateProfile(clientId, name, avatar);
    social.completeOnboardingProfile(clientId);
    try { await social.flush(); }
    catch { game.send(ws, { type: 'profile_update_failed', code: 'STORAGE_UNAVAILABLE' }); return true; }
    if (ws.readyState !== 1 || state.clientId !== clientId || deleted.isDeleted(clientId)) return true;
    game.send(ws, { type: 'profile_updated', profile, onboarding: social.onboardingOf(clientId) });
    social.getFriendsList(clientId).forEach((friend) => {
      const friendWs = social.getWs(friend.id);
      if (friendWs) {
        game.send(friendWs, {
          type: 'friend_profile_updated',
          profile: { id: clientId, name, avatar, online: true },
        });
      }
    });
    return true;
  }

  if (data.type === 'friend_request') {
    const targetId = String(data.targetId || '');
    if (clientId && targetId) {
      if (!allowAction(actionLimiters.friendRequest, clientId, ws, 'FRIEND_REQUEST_RATE_LIMITED')) return true;
      const result = social.sendRequest(clientId, targetId);
      const me = result.ok && social.profileOf(clientId);
      const targetWs = result.ok && social.getWs(targetId);
      if (result.ok) {
        game.send(ws, { type: 'friend_request_sent', targetId });
        if (targetWs && me) game.send(targetWs, { type: 'friend_request_received', from: me });
      } else {
        game.send(ws, { type: 'friend_request_rejected', targetId, reason: result.reason || 'invalid' });
      }
    }
    return true;
  }
  if (data.type === 'friend_accept') {
    if (clientId && !allowAction(actionLimiters.friendMutation, clientId, ws, 'FRIEND_ACTION_RATE_LIMITED')) return true;
    const fromId = String(data.requesterId || '');
    if (clientId && fromId && social.acceptRequest(clientId, fromId)) {
      const them = social.profileOf(fromId);
      const me = social.profileOf(clientId);
      if (them) game.send(ws, { type: 'friend_added', friend: them });
      const fromWs = social.getWs(fromId);
      if (fromWs && me) game.send(fromWs, { type: 'friend_added', friend: me });
    }
    return true;
  }
  if (data.type === 'friend_decline') {
    if (clientId && !allowAction(actionLimiters.friendMutation, clientId, ws, 'FRIEND_ACTION_RATE_LIMITED')) return true;
    const fromId = String(data.requesterId || '');
    if (clientId && fromId && social.declineRequest(clientId, fromId)) {
      game.send(ws, { type: 'friend_declined', id: fromId });
    }
    return true;
  }
  if (data.type === 'friend_remove') {
    if (clientId && !allowAction(actionLimiters.friendMutation, clientId, ws, 'FRIEND_ACTION_RATE_LIMITED')) return true;
    const targetId = String(data.targetId || '');
    if (clientId && targetId && social.areFriends(clientId, targetId)) {
      social.removeFriend(clientId, targetId);
      roomInvitations.sweep();
      game.send(ws, { type: 'friend_removed', id: targetId });
      const targetWs = social.getWs(targetId);
      if (targetWs) game.send(targetWs, { type: 'friend_removed', id: clientId });
    }
    return true;
  }
  return false;
}

function roomView(room) {
  return room.players.map((p) => ({
    id: p.id,
    clientId: p.clientId,
    name: p.name,
    avatar: p.avatar,
    connected: p.connected !== false,
  }));
}

function roomCanStart(room) {
  return room.players.filter((p) => p.connected !== false && p.ws && p.ws.readyState === 1).length >= 2;
}

function findRoomSessionByClientId(clientId) {
  const code = clientId && roomByClient.get(clientId);
  const room = code && privateRooms.get(code);
  if (!room) {
    if (clientId && code) roomByClient.delete(clientId);
    return null;
  }
  const index = room.players.findIndex((p) => p.clientId === clientId);
  if (index === -1) {
    roomByClient.delete(clientId);
    return null;
  }
  return { code, room, player: room.players[index], index };
}

function removeRoom(code, { notify = false, exceptPlayerId = null } = {}) {
  const room = privateRooms.get(code);
  if (!room) return null;

  roomInvitations.close(code);

  privateRooms.delete(code);
  room.players.forEach((p) => {
    roomByClient.delete(p.clientId);
    if (p.reconnectTimer) {
      clearTimeout(p.reconnectTimer);
      p.reconnectTimer = null;
    }
  });

  if (notify) {
    room.players.forEach((p) => {
      if (p.id !== exceptPlayerId) game.send(p.ws, { type: 'room_closed' });
    });
  }
  return room;
}

function broadcastRoomUpdate(room) {
  if (!room.players.length) return;
  const view = roomView(room);
  const hostId = room.players[0].id;
  const canStart = roomCanStart(room);
  room.players.forEach((p) => {
    game.send(p.ws, {
      type: 'room_update', code: room.code, players: view,
      categoryKey: room.categoryKey ?? null, maxPlayers: MAX_ROOM_PLAYERS,
      invitations: roomInvitations.list(room.code),
      isHost: p.id === hostId, canStart,
    });
  });
}

function reconnectRoomPlayer(clientId, ws, newPlayerId) {
  const found = findRoomSessionByClientId(clientId);
  if (!found || found.player.connected !== false) return false;

  const { room, player } = found;
  if (player.reconnectTimer) clearTimeout(player.reconnectTimer);
  player.reconnectTimer = null;
  player.connected = true;
  player.ws = ws;
  player.id = newPlayerId;
  broadcastRoomUpdate(room);
  return true;
}

function disconnectRoomPlayer(clientId, ws) {
  const found = findRoomSessionByClientId(clientId);
  if (!found || found.player.ws !== ws || found.player.connected === false) return false;

  const { code, room, player, index } = found;
  player.connected = false;
  player.ws = null;
  if (player.reconnectTimer) clearTimeout(player.reconnectTimer);

  player.reconnectTimer = setTimeout(() => {
    const current = findRoomSessionByClientId(clientId);
    if (!current || current.player !== player || current.player.connected !== false) return;

    if (index === 0 || current.index === 0) {
      removeRoom(code, { notify: true });
      return;
    }

    current.room.players.splice(current.index, 1);
    roomByClient.delete(clientId);
    roomInvitations.left(current.room, clientId);
    broadcastRoomUpdate(current.room);
  }, ROOM_RECONNECT_GRACE_MS);

  broadcastRoomUpdate(room);
  return true;
}

function leaveRoomByClientId(clientId, exceptPlayerId = null) {
  const found = findRoomSessionByClientId(clientId);
  if (!found) return false;

  const { code, room, player, index } = found;
  if (player.reconnectTimer) clearTimeout(player.reconnectTimer);

  if (index === 0) {
    removeRoom(code, { notify: true, exceptPlayerId });
  } else {
    room.players.splice(index, 1);
    roomByClient.delete(clientId);
    roomInvitations.left(room, clientId);
    broadcastRoomUpdate(room);
  }
  return true;
}

function leaveRoom(clientId, playerId) {
  const found = findRoomSessionByClientId(clientId);
  if (!found || found.player.id !== playerId) return false;
  return leaveRoomByClientId(clientId, playerId);
}

function isInActiveGame(playerId) {
  const gameId = game.playerSessions.get(playerId);
  const g = gameId && game.activeGames.get(gameId);
  return !!(g && g.status === 'active');
}

function isGameBusy(playerId, clientId) {
  return isInActiveGame(playerId)
    || pendingPlayers.has(playerId)
    || (!!clientId && (
      pendingClients.has(clientId)
      || !!game.findActiveSessionByClientId(clientId)
      || game.startingClients.has(clientId)
    ));
}

function isWaiting(clientId) {
  return !!clientId && waitingPlayers.some((p) => p.clientId === clientId);
}

function isBusy(playerId, clientId) {
  return isGameBusy(playerId, clientId)
    || (!!clientId && roomByClient.has(clientId));
}

function requireAuth(ws, state) {
  if (state.clientId) return true;
  game.send(ws, { type: 'auth_required', code: 'IDENTIFY_FIRST' });
  return false;
}

function startGameGuarded(players, categoryKey, options = {}) {
  if (players.some((player, index) => players.slice(index + 1).some(peer => userReports.blockedPair(player.clientId, peer.clientId)))) {
    if (options.socialChallenge) return Promise.reject(Error('PLAYERS_UNAVAILABLE'));
    players.forEach(player => game.send(player.ws, { type: 'match_aborted', code: 'PLAYERS_UNAVAILABLE' }));
    return Promise.resolve(null);
  }
  players.forEach((p) => {
    pendingPlayers.add(p.id);
    if (p.clientId) pendingClients.add(p.clientId);
  });
  return game.startGame(players, categoryKey, options)
    .catch((err) => {
      const code = err.code || err.message || 'GAME_START_FAILED';
      if (isTranslationFailure(err)) {
        players.forEach(p => game.send(p.ws, { type: 'match_aborted', code }));
        if (options.socialChallenge) throw err;
        return;
      }
      if (options.socialChallenge) throw err;
      const recoverable = code === 'CLIENT_ALREADY_PLAYING';
      players.forEach((p) => game.send(
        p.ws,
        recoverable ? { type: 'already_playing' } : { type: 'error', code }
      ));
    })
    .finally(() => players.forEach((p) => {
      pendingPlayers.delete(p.id);
      if (p.clientId) pendingClients.delete(p.clientId);
    }));
}

function handleGameplay(ws, data, state) {
  const { playerId } = state;

  if (data.type === 'leave' && (data.gameId !== undefined || data.requestId !== undefined)) {
    const gameId = typeof data.gameId === 'string' ? data.gameId.slice(0, 128) : '';
    const requestId = typeof data.requestId === 'string' ? data.requestId.slice(0, 80) : '';
    const fail = code => game.send(ws, { type: 'leave_failed', gameId, requestId, code });
    if (!state.clientId) { fail('AUTH_REQUIRED'); return true; }
    if (!gameId || !requestId || data.gameId !== gameId || data.requestId !== requestId) {
      fail('INVALID_LEAVE_REQUEST'); return true;
    }
    // Resolve only the requested game and canonical owner. A delayed request
    // must never fall back to the player's newer session on another socket.
    const target = game.activeGames.get(gameId);
    if (target) {
      const owner = target.players.find(p => p.clientId === state.clientId && !p.isBot);
      const departed = target.departedPlayers?.some(p => p.clientId === state.clientId && !p.isBot);
      if (!owner && !departed) { fail('GAME_NOT_OWNED'); return true; }
      if (target.status === 'active' && owner) game.removePlayer(target, owner.id);
    }
    // An expired/already-left match is an idempotent success. Never touch any
    // other active match, even if its identity is the same account.
    game.send(ws, { type: 'left_game', gameId, requestId, stats: fullStats(state.clientId) });
    return true;
  }

  const gameplayTypes = new Set([
    'game_chat', 'solo', 'join', 'cancel_queue', 'answer', 'create_room', 'join_room',
    'start_room', 'leave_room', 'rematch', 'cancel_rematch', 'report', 'leave',
    'invite_room', 'cancel_room_invite', 'accept_room_invite', 'decline_room_invite', 'room_invites_list', 'update_room',
  ]);
  if (gameplayTypes.has(data.type) && !requireAuth(ws, state)) return true;
  if (['solo', 'join', 'create_room'].includes(data.type) && isReleaseExcludedTopic(data.category)) {
    game.send(ws, { type: 'error', code: 'CATEGORY_UNAVAILABLE', message: 'Ce thème est indisponible.' });
    return true;
  }
  if (['join', 'solo', 'create_room', 'join_room', 'accept_room_invite'].includes(data.type) && data.presentationVersion === 1) {
    ws.presentationVersion = 1;
  }
  if (['join', 'solo', 'create_room'].includes(data.type)) {
    assertQuestionLanguageAvailable(ws.questionLanguage, validCategoryKey(data.category));
  }

  if (data.type === 'game_chat') {
    if (!allowAction(actionLimiters.gameChat, state.clientId, ws, 'CHAT_RATE_LIMITED')) return true;
    const gameId = game.playerSessions.get(playerId);
    const g = gameId && game.activeGames.get(gameId);
    const text = typeof data.text === 'string' ? data.text.trim().slice(0, 200) : '';
    if (g && g.status === 'active' && text) {
      const sender = g.players.find((p) => p.id === playerId);
      g.players.filter((p) => p.id !== playerId && !userReports.blockedPair(state.clientId, p.clientId)).forEach((p) => game.send(p.ws, {
        type: 'game_chat', text, from: sender ? sender.name : 'Player',
      }));
      game.send(ws, { type: 'game_chat_sent', text });
    }
    return true;
  }

  if (data.type === 'solo') {
    if (isBusy(playerId, state.clientId) || isWaiting(state.clientId)) {
      game.send(ws, { type: 'already_playing' });
      return true;
    }
    if (!contentAllowed(data.name)) { game.send(ws, { type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' }); return true; }
    state.name = cleanDisplayName(data.name, state.name);
    const avatar = gameplayAvatar(data, state);
    const categoryKey = validCategoryKey(data.category);
    game.send(ws, { type: 'joined', playerId, name: state.name });
    startGameGuarded([{ ws, id: playerId, clientId: state.clientId, name: state.name, avatar }], categoryKey);
    return true;
  }

  if (data.type === 'join') {
    if (isBusy(playerId, state.clientId)) {
      game.send(ws, { type: 'already_playing' });
      return true;
    }
    if (waitingPlayers.some((w) => w.id === playerId || w.clientId === state.clientId)) {
      game.send(ws, { type: 'already_playing' });
      return true;
    }
    if (!contentAllowed(data.name)) { game.send(ws, { type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' }); return true; }
    state.name = cleanDisplayName(data.name, state.name);
    const avatar = gameplayAvatar(data, state);
    const categoryKey = validCategoryKey(data.category);
    game.send(ws, { type: 'joined', playerId, name: state.name });
    const oppIdx = waitingPlayers.findIndex((w) =>
      w.categoryKey === categoryKey
      && w.clientId !== state.clientId
      && !userReports.blockedPair(w.clientId, state.clientId)
      && w.ws.readyState === 1
      && !isBusy(w.id, w.clientId)
    );
    if (oppIdx !== -1) {
      const opp = waitingPlayers.splice(oppIdx, 1)[0];
      startGameGuarded([opp, { ws, id: playerId, clientId: state.clientId, name: state.name, avatar }], categoryKey);
    } else {
      const entry = { ws, id: playerId, clientId: state.clientId, name: state.name, avatar, categoryKey };
      waitingPlayers.push(entry);
      game.send(ws, { type: 'waiting' });
      // Nobody else online for this theme: after a short wait, a bot opponent
      // joins instead of leaving the player stuck.
      setTimeout(() => {
        const idx = waitingPlayers.indexOf(entry);
        if (idx === -1 || entry.ws.readyState !== 1 || isBusy(entry.id, entry.clientId)) return;
        waitingPlayers.splice(idx, 1);
        startGameGuarded([entry], categoryKey, { withBot: true });
      }, botMatchDelayMs());
    }
    return true;
  }

  if (data.type === 'cancel_queue') {
    const index = waitingPlayers.findIndex(
      (p) => p.id === playerId || p.clientId === state.clientId
    );
    if (index !== -1) {
      waitingPlayers.splice(index, 1);
      game.send(ws, { type: 'queue_cancelled' });
      return true;
    }

    const startAlreadyWonRace = (
      pendingClients.has(state.clientId)
      || game.startingClients.has(state.clientId)
      || !!game.findActiveSessionByClientId(state.clientId)
    );
    game.send(ws, {
      type: startAlreadyWonRace ? 'queue_cancel_failed' : 'queue_cancelled',
    });
    return true;
  }

  if (data.type === 'answer') {
    const gameId = game.playerSessions.get(playerId);
    const g = gameId && game.activeGames.get(gameId);
    if (g && g.status === 'active' && Number.isInteger(data.answerIndex) && data.answerIndex >= 0 && data.answerIndex <= 3) {
      game.recordAnswer(g, playerId, data.answerIndex);
    }
    return true;
  }

  if (['invite_room', 'cancel_room_invite', 'accept_room_invite', 'decline_room_invite', 'room_invites_list', 'update_room'].includes(data.type)) {
    const fail = code => game.send(ws, { type: 'room_invite_error', code });
    if (!actionLimiters.roomInvitation.check(state.clientId)) { fail('RATE_LIMITED'); return true; }
    try {
      roomInvitations.sweep();
      if (data.type === 'room_invites_list') {
        game.send(ws, { type: 'room_invites', invitations: roomInvitations.incoming(state.clientId) });
      } else if (data.type === 'decline_room_invite') {
        roomInvitations.decline(state.clientId, data.invitationId);
      } else if (data.type === 'accept_room_invite') {
        const { room, joined } = roomInvitations.accepting(state.clientId, data.invitationId);
        if (!joined) {
          assertQuestionLanguageAvailable(ws.questionLanguage, room.categoryKey);
          if (!contentAllowed(data.name)) { fail('INVALID_SELECTION'); return true; }
          state.name = cleanDisplayName(data.name, state.name);
          room.players.push({ ws, id: playerId, clientId: state.clientId, name: state.name,
            avatar: gameplayAvatar(data, state), connected: true, reconnectTimer: null });
          roomByClient.set(state.clientId, room.code);
          roomInvitations.joined(room, state.clientId);
        }
        broadcastRoomUpdate(room);
        roomInvitations.sweep();
      } else {
        const room = privateRooms.get(String(data.code || '').toUpperCase().trim());
        if (!room) { fail('ROOM_UNAVAILABLE'); return true; }
        if (room.players[0]?.clientId !== state.clientId || room.players[0]?.ws !== ws) { fail('HOST_ONLY'); return true; }
        if (data.type === 'invite_room') roomInvitations.invite(room, state.clientId, data.friendIds);
        if (data.type === 'cancel_room_invite') roomInvitations.cancel(room, state.clientId, data.invitationId);
        if (data.type === 'update_room') {
          if (data.category != null && !validCategoryKey(data.category)) { fail('INVALID_SELECTION'); return true; }
          const category = validCategoryKey(data.category);
          for (const p of room.players) assertQuestionLanguageAvailable(p.ws?.questionLanguage, category);
          room.categoryKey = category;
          roomInvitations.update(room);
        }
      }
    } catch (error) {
      if (isTranslationFailure(error)) throw error;
      if (!['INVALID_SELECTION', 'NOT_FRIENDS', 'ROOM_FULL', 'ROOM_UNAVAILABLE', 'ALREADY_PLAYING', 'INVITE_UNAVAILABLE', 'HOST_ONLY'].includes(error.code)) throw error;
      fail(error.code);
    }
    return true;
  }

  if (data.type === 'create_room') {
    if (data.friendIds !== undefined) {
      if (!actionLimiters.roomInvitation.check(state.clientId)) { game.send(ws, { type: 'room_invite_error', code: 'RATE_LIMITED' }); return true; }
    }
    const existingCode = roomByClient.get(state.clientId);
    const existing = existingCode && privateRooms.get(existingCode);
    if (existingCode && !existing) roomByClient.delete(state.clientId);
    if (existing) {
      const host = existing.players[0];
      if (host && host.id === playerId) {
        game.send(ws, { type: 'room_created', code: existing.code, players: roomView(existing), isHost: true, canStart: roomCanStart(existing), categoryKey: existing.categoryKey ?? null, maxPlayers: MAX_ROOM_PLAYERS, invitations: roomInvitations.list(existing.code) });
      } else {
        game.send(ws, { type: 'already_playing' });
      }
      return true;
    }
    if (isBusy(playerId, state.clientId) || isWaiting(state.clientId)) {
      game.send(ws, data.friendIds !== undefined ? { type: 'room_invite_error', code: 'ALREADY_PLAYING' } : { type: 'already_playing' });
      return true;
    }
    if (data.friendIds !== undefined) {
      try { roomInvitations.validate(state.clientId, data.friendIds); }
      catch (error) { game.send(ws, { type: 'room_invite_error', code: error.code }); return true; }
    }
    if (!contentAllowed(data.name)) { game.send(ws, { type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' }); return true; }
    state.name = cleanDisplayName(data.name, state.name);
    const avatar = gameplayAvatar(data, state);
    const categoryKey = validCategoryKey(data.category);
    const code = newRoomCode();
    const room = {
      code,
      players: [{
        ws, id: playerId, clientId: state.clientId, name: state.name, avatar,
        connected: true, reconnectTimer: null,
      }],
      categoryKey, createdAt: Date.now(),
    };
    privateRooms.set(code, room);
    roomByClient.set(state.clientId, code);
    if (data.friendIds !== undefined) roomInvitations.invite(room, state.clientId, data.friendIds);
    game.send(ws, { type: 'room_created', code, players: roomView(room), isHost: true, canStart: false, categoryKey: room.categoryKey ?? null, maxPlayers: MAX_ROOM_PLAYERS, invitations: roomInvitations.list(code) });
    return true;
  }

  if (data.type === 'join_room') {
    if (isBusy(playerId, state.clientId) || isWaiting(state.clientId)) {
      game.send(ws, { type: 'already_playing' });
      return true;
    }
    if (!allowAction(actionLimiters.roomJoin, state.clientId, ws, 'ROOM_JOIN_RATE_LIMITED')) return true;
    if (!allowAction(actionLimiters.roomJoinIp, state.ip, ws, 'ROOM_JOIN_RATE_LIMITED')) return true;
    const code = String(data.code || '').toUpperCase().trim();
    const room = privateRooms.get(code);
    if (!room) {
      game.send(ws, { type: 'room_not_found' });
      return true;
    }
    if (room.players[0].connected === false || !room.players[0].ws || room.players[0].ws.readyState !== 1) {
      // Preserve the room during the host's reconnect grace period. A third
      // party trying the code should not be able to destroy that recovery.
      game.send(ws, { type: 'room_unavailable' });
      return true;
    }
    if (room.players.some((p) => p.id === playerId || p.clientId === state.clientId)) {
      game.send(ws, { type: 'already_playing' });
      return true;
    }
    roomInvitations.sweep();
    if (roomInvitations.seats(room, state.clientId) >= MAX_ROOM_PLAYERS) { game.send(ws, { type: 'room_full' }); return true; }
    if (room.players.some(player => userReports.blockedPair(player.clientId, state.clientId))) {
      game.send(ws, { type: 'room_unavailable' }); return true;
    }
    if (!contentAllowed(data.name)) { game.send(ws, { type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' }); return true; }
    state.name = cleanDisplayName(data.name, state.name);
    const avatar = gameplayAvatar(data, state);
    room.players.push({
      ws, id: playerId, clientId: state.clientId, name: state.name, avatar,
      connected: true, reconnectTimer: null,
    });
    roomByClient.set(state.clientId, code);
    roomInvitations.joined(room, state.clientId);
    broadcastRoomUpdate(room);
    return true;
  }

  if (data.type === 'start_room') {
    const code = String(data.code || '').toUpperCase().trim();
    const room = privateRooms.get(code);
    if (!room || room.players[0].id !== playerId) return true;
    if (!roomCanStart(room) || room.players.length > MAX_ROOM_PLAYERS) return true;
    const participants = room.players.filter(p => p.connected !== false && p.ws && p.ws.readyState === 1);
    if (participants.some((p) => isGameBusy(p.id, p.clientId))) {
      room.players.forEach((p) => game.send(p.ws, { type: 'already_playing' }));
      return true;
    }
    removeRoom(code);
    startGameGuarded(participants, room.categoryKey);
    return true;
  }

  if (data.type === 'leave_room') {
    if (leaveRoom(state.clientId, playerId)) {
      game.send(ws, { type: 'room_left' });
    }
    return true;
  }

  if (data.type === 'rematch') {
    const request = game.requestRematch(state.clientId);
    if (request.status === 'unavailable') {
      game.send(ws, { type: 'rematch_unavailable' });
      return true;
    }
    if (request.status === 'waiting') {
      game.send(ws, { type: 'rematch_waiting' });
      return true;
    }

    if (request.withBot) {
      // A bot "thinks" a couple of seconds before accepting, like a person.
      game.send(ws, { type: 'rematch_waiting' });
      setTimeout(() => {
        const live = request.players.filter((p) => p.ws && p.ws.readyState === 1);
        if (live.length !== request.players.length) return;
        live.forEach((p) => game.send(p.ws, { type: 'rematch_starting' }));
        startGameGuarded(request.players, request.categoryKey, { withBot: true });
      }, 1500 + Math.floor(Math.random() * 2500));
      return true;
    }
    request.players.forEach((p) => game.send(p.ws, { type: 'rematch_starting' }));
    startGameGuarded(request.players, request.categoryKey);
    return true;
  }

  if (data.type === 'cancel_rematch') {
    game.cancelRematch(state.clientId);
    game.send(ws, { type: 'rematch_cancelled' });
    return true;
  }

  if (data.type === 'report') {
    const gameId = game.playerSessions.get(playerId);
    const g = gameId && game.activeGames.get(gameId);
    // Reporting is intentionally limited to the reveal window, when the
    // player has actually seen both the prompt and the authoritative answer.
    // A crafted client can no longer mass-flag unseen questions during play.
    if (g && g.status === 'active' && g.phase === 'revealed' && g.currentRound >= 0) {
      const key = `${state.clientId}:${g.currentRound}`;
      if (!g.reported.has(key)) {
        const q = g.questions[g.currentRound];
        const accepted = q && reports.report(questionKey(q));
        if (accepted) {
          g.reported.add(key);
          game.send(ws, { type: 'report_ack' });
        }
      }
    }
    return true;
  }

  if (data.type === 'leave') {
    const gameId = game.playerSessions.get(playerId);
    const g = gameId && game.activeGames.get(gameId);
    if (g && g.status === 'active') game.removePlayer(g, playerId);
    return true;
  }

  return false;
}

wss.on('connection', (ws, req) => {
  // Protocol errors (including maxPayload) belong to this connection, not
  // the Node process. ws already initiates the protocol close itself.
  ws.on('error', () => {});
  const ip = getClientIp(req);
  const currentConnections = connectionsByIp.get(ip) || 0;
  if (MAX_WS_CONNECTIONS_PER_IP > 0 && currentConnections >= MAX_WS_CONNECTIONS_PER_IP) {
    ws.close(1008, 'Too many connections');
    return;
  }
  connectionsByIp.set(ip, currentConnections + 1);

  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  const state = {
    playerId: game.rid('player_'),
    name: 'Player' + Math.floor(1000 + Math.random() * 9000),
    clientId: null,
    avatar: '\u{1F43A}',
    ip,
  };

  ws.socialState = state;
  const identifyDeadline = setTimeout(() => {
    if (!state.clientId) ws.close(1008, 'Identification timeout');
  }, WS_IDENTIFY_TIMEOUT_MS);
  identifyDeadline.unref();
  ws.once('close', () => clearTimeout(identifyDeadline));
  game.send(ws, { type: 'session', playerId: state.playerId });

  ws.on('message', async (raw) => {
    if (shuttingDown) return;
    if (!limiter.check(state.playerId) || !ipLimiter.check(ip)) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data || typeof data.type !== 'string') return;
    if (state.clientId && deleted.isDeleted(state.clientId)) { game.send(ws, { type: 'auth_required', code: 'ACCOUNT_DELETED' }); ws.close(1008, 'Account deleted'); return; }

    activeMessageHandlers++;
    try {
      if (data.type === 'identify') {
        if (
          !actionLimiters.identifySocket.check(state.playerId)
          || !actionLimiters.identifyIp.check(ip)
        ) {
          game.send(ws, { type: 'auth_required', code: 'AUTH_RATE_LIMITED' });
          return;
        }
        await handleIdentify(ws, data, state);
        if (state.clientId) clearTimeout(identifyDeadline);
        return;
      }
      if (data.type === 'set_language') {
        if (!requireAuth(ws, state)) return;
        ws.questionLanguage = normalizeQuestionLanguage(data.lang);
        game.send(ws, { type: 'language_updated', lang: ws.questionLanguage });
        return;
      }
      if (state.clientId && Object.hasOwn(data, 'lang')) {
        ws.questionLanguage = normalizeQuestionLanguage(data.lang);
      }
      if (await handleMessaging(ws, data, state)) return;
      if (await handleOnboarding(ws, data, state)) return;
      if (await handleSocial(ws, data, state)) return;
      if (handleLeaderboard(ws, data, state)) return;
      if (handleShop(ws, data, state)) return;
      if (handleFeed(ws, data, state)) return;
      handleGameplay(ws, data, state);
      roomInvitations.sweep();
    } catch (err) {
      if (isTranslationFailure(err)) {
        game.send(ws, { type: 'error', code: err.code, message: err.code });
        return;
      }
      console.error(`[ws] handler error for "${data.type}":`, err);
      game.send(ws, { type: 'error', message: 'Internal error' });
    } finally {
      activeMessageHandlers--;
    }
  });

  ws.on('close', () => {
    try {
      const remainingConnections = Math.max(0, (connectionsByIp.get(ip) || 1) - 1);
      if (remainingConnections === 0) connectionsByIp.delete(ip);
      else connectionsByIp.set(ip, remainingConnections);

      limiter.remove(state.playerId);
      if (shuttingDown) return;
      if (state.clientId) {
        social.setOffline(state.clientId, ws);
        if (!social.isOnline(state.clientId)) notifyPresence(state.clientId, false);
      }

      const wi = waitingPlayers.findIndex((w) => w.id === state.playerId);
      if (wi !== -1) waitingPlayers.splice(wi, 1);

      if (state.clientId) disconnectRoomPlayer(state.clientId, ws);

      const gameId = game.playerSessions.get(state.playerId);
      const g = gameId && game.activeGames.get(gameId);
      if (g && g.status === 'active') {
        game.disconnectPlayer(g, state.playerId);
      } else if (g && g.status === 'finished' && state.clientId) {
        game.cancelRematch(state.clientId);
      }
    } catch (err) {
      console.error('[ws] close handler error:', err);
    }
  });
});

function authorizationBearer(req) {
  const header = String(req.headers.authorization || '');
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

app.post('/auth/guest', (req, res) => {
  const ip = getClientIp(req);
  if (!guestAuthLimiter.check(ip)) {
    res.status(429).json({ code: 'RATE_LIMITED' });
    return;
  }

  const issued = issueOrRefreshGuestToken(authorizationBearer(req));
  if (!issued) {
    res.status(503).json({ code: 'GUEST_AUTH_NOT_CONFIGURED' });
    return;
  }

  res.set('Cache-Control', 'no-store');
  res.json({
    uid: issued.uid,
    token: issued.token,
    expiresAt: issued.expiresAt,
  });
});

app.post('/auth/link-google', async (req, res) => {
  const ip = getClientIp(req);
  if (!accountLinkLimiter.check(ip)) {
    res.status(429).json({ code: 'RATE_LIMITED' });
    return;
  }

  const guestToken = authorizationBearer(req);
  const firebaseToken = String(req.headers['x-firebase-id-token'] || '');
  const guestUid = verifyGuestToken(guestToken);
  if (!guestUid) {
    res.status(401).json({ code: 'INVALID_GUEST_TOKEN' });
    return;
  }

  const firebaseUid = await verifyFirebaseIdToken(firebaseToken);
  if (shuttingDown || res.destroyed) {
    if (!res.destroyed) res.status(503).json({ code: 'SERVER_RESTARTING' });
    return;
  }
  if (deleted.isDeleted(guestUid)) {
    res.status(401).json({ code: 'INVALID_GUEST_TOKEN' });
    return;
  }
  if (!firebaseUid || deleted.isDeleted(firebaseUid)) {
    res.status(401).json({ code: 'INVALID_FIREBASE_TOKEN' });
    return;
  }

  const linked = linkFirebaseIdentity(firebaseUid, guestUid);
  if (!linked.ok) {
    res.status(409).json({ code: linked.reason || 'LINK_CONFLICT' });
    return;
  }

  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, uid: guestUid });
});

// Resumable erasure: persist revocation before cancelling sessions or deleting data.
const deletionJobs = new Map();
function cancelIdentitySessions(uid) {
  game.cancelForIdentity(uid);
  for (let i = waitingPlayers.length - 1; i >= 0; i--) if (waitingPlayers[i].clientId === uid) waitingPlayers.splice(i, 1);
  leaveRoomByClientId(uid);
  pendingClients.delete(uid);
  for (const ws of wss.clients) if (ws.socialState?.clientId === uid) {
    game.send(ws, { type: 'auth_required', code: 'ACCOUNT_DELETED' });
    ws.socialState.clientId = null;
    ws.close(1008, 'Account deleted');
  }
}
async function eraseAccount(record) {
  if (record.done) return;
  const uid = record.canonicalId;
  if (deletionJobs.has(uid)) return deletionJobs.get(uid);
  const job = (async () => {
    await deleted.flush();
    for (const firebaseId of record.firebaseIds) revokeFirebaseIdentity(firebaseId);
    for (const identity of new Set([uid, ...record.firebaseIds])) {
      cancelIdentitySessions(identity);
      for (const store of [social, stats, topicStats, notifications, follows, matchHistory, posts, messaging, challenges, asyncChallenges, userReports, require('./question-difficulty')]) store.deleteUser(identity);
      await require('./erase-account-files').eraseUploads(identity);
    }
    unlinkByCanonical(uid);
    await flushAllJsonWriters();
    deleted.complete(record);
    await deleted.flush();
  })().finally(() => deletionJobs.delete(uid));
  deletionJobs.set(uid, job);
  return job;
}
app.post('/auth/delete-account', async (req, res) => {
  if (!accountLinkLimiter.check(getClientIp(req))) return res.status(429).json({ code: 'RATE_LIMITED' });
  const token = authorizationBearer(req);
  if (!token) return res.status(401).json({ code: 'MISSING_TOKEN' });
  try {
    let record = deleted.receipt(token);
    if (!record) {
      const firebaseUid = await verifyFirebaseIdToken(token);
      if (!firebaseUid) return res.status(401).json({ code: 'INVALID_TOKEN' });
      if (shuttingDown || res.destroyed) return res.destroyed ? undefined : res.status(503).json({ code: 'SERVER_RESTARTING' });
      record = deleted.forIdentity(firebaseUid);
      if (!record && !recentFirebaseLogin(token)) return res.status(401).json({ code: 'RECENT_LOGIN_REQUIRED' });
      const links = require('./account-links');
      const uid = record?.canonicalId || links.canonicalForFirebase(firebaseUid);
      record = deleted.begin(uid, [...links.firebaseIdsForCanonical(uid), firebaseUid], token);
    }
    await eraseAccount(record);
    await deleted.flush();
    await require('./erase-account-files').eraseStoreBackups();
    res.set('Cache-Control', 'no-store').json({ ok: true });
  } catch { if (!res.destroyed) res.status(503).json({ code: 'STORAGE_UNAVAILABLE' }); }
});

// --- User report & block (Guideline 1.2) ---

async function moderateUser(req, res, action) {
  if (!actionLimiters.moderationIp.check(getClientIp(req))) return res.status(429).set('Retry-After', '60').json({ code: 'MODERATION_RATE_LIMITED' });
  const token = authorizationBearer(req);
  if (!token) return res.status(401).json({ code: 'UNAUTHORIZED' });
  try {
    const uid = await verifyIdToken(token);
    if (shuttingDown || res.destroyed) {
      if (!res.destroyed) res.status(503).json({ code: 'SERVER_RESTARTING' });
      return;
    }
    if (!uid) return res.status(401).json({ code: 'INVALID_TOKEN' });
    if (!actionLimiters.moderation.check(uid)) return res.status(429).set('Retry-After', '60').json({ code: 'MODERATION_RATE_LIMITED' });
    let { targetId } = req.body || {};
    const { targetName, reason } = req.body || {};
    // Older clients send the opponent's transport ID instead of their account ID.
    if (typeof targetId === 'string' && targetId.startsWith('player_') && !social.profileOf(targetId)) {
      const session = game.findActiveSessionByClientId(uid) || game.findFinishedSessionByClientId(uid);
      targetId = session?.game.players.find(player => player.id === targetId)?.clientId;
    }
    if (typeof targetId !== 'string' || !targetId.trim() || targetId.length > 200 || targetId === uid || deleted.isDeleted(targetId))
      return res.status(400).json({ code: 'INVALID_TARGET' });
    if (action === 'block') {
      social.removeFriend(uid, targetId);
      social.declineRequest(uid, targetId); social.declineRequest(targetId, uid);
      follows.unfollow(uid, targetId); follows.unfollow(targetId, uid);
    }
    const ok = action === 'block' ? userReports.blockUser(uid, targetId)
      : userReports.reportUser(uid, targetId, targetName, reason);
    if (action === 'block') roomInvitations.sweep();
    await flushAllJsonWriters();
    if (action === 'block') {
      game.send(social.getWs(uid), { type: 'friend_removed', id: targetId });
      game.send(social.getWs(targetId), { type: 'friend_removed', id: uid });
    }
    res.set('Cache-Control', 'no-store').json({ ok });
  } catch {
    if (!res.destroyed) res.status(503).json({ code: 'STORAGE_UNAVAILABLE' });
  }
}
app.post('/users/report', express.json(), (req, res) => moderateUser(req, res, 'report'));
app.post('/users/block', express.json(), (req, res) => moderateUser(req, res, 'block'));

app.get('/health', (req, res) =>
  res.json({
    status: 'ok',
    activeGames: game.activeGames.size,
    waiting: waitingPlayers.length,
    connections: wss.clients.size,
    acceptingConnections: !shuttingDown && wss.clients.size < MAX_WS_CONNECTIONS,
    persistentStorageConfigured: !!process.env.DATA_DIR,
    guestAuthConfigured: !!process.env.GUEST_AUTH_SECRET,
    storage: storage.info(),
    redis: redisAdapter.ready ? 'connected' : 'standalone',
  })
);
app.get('/categories', (req, res) => {
  try {
    res.json(listQuestionCategories(req.query.lang));
  } catch (error) {
    if (!isTranslationFailure(error)) throw error;
    res.status(503).json({ code: error.code });
  }
});
app.get('/reports/stats', (req, res) => res.json(reports.stats()));

// Admin-only analytics: which quiz themes are actually played.
// Disabled (404) unless ADMIN_STATS_TOKEN is set. Usage:
//   curl -H "Authorization: Bearer <token>" https://<backend>/admin/category-stats?days=7
function adminTokenOk(req) {
  const expected = process.env.ADMIN_STATS_TOKEN || '';
  if (expected.length < 16) return false;
  const header = String(req.get('authorization') || '');
  const given = header.startsWith('Bearer ') ? header.slice(7) : String(req.query.token || '');
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.get('/admin/category-stats', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.ADMIN_STATS_TOKEN) return res.status(404).json({ error: 'not_found' });
  if (!adminTokenOk(req)) return res.status(401).json({ error: 'unauthorized' });
  const labels = Object.fromEntries(
    Object.entries(CATEGORIES).map(([key, c]) => [key, c && c.label ? c.label : key])
  );
  res.json(categoryStats.getReport({ days: req.query.days, labels }));
});

app.get('/admin/runtime', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.ADMIN_STATS_TOKEN) return res.status(404).json({ error: 'not_found' });
  if (!adminTokenOk(req)) return res.status(401).json({ error: 'unauthorized' });
  const memory = process.memoryUsage();
  res.json({
    uptimeSeconds: Math.floor(process.uptime()),
    revision: process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 12) || null,
    connections: wss.clients.size, connectionLimit: MAX_WS_CONNECTIONS,
    activeMatches: [...game.activeGames.values()].filter(g => g.status === 'active').length,
    waitingPlayers: waitingPlayers.length, privateRooms: privateRooms.size,
    memory: { rssMB: memory.rss / 1048576, heapUsedMB: memory.heapUsed / 1048576 },
    eventLoopDelay: { windowSeconds: 5, ...loopSnapshot },
    trustProxy: process.env.TRUST_PROXY === 'true',
    acceptingConnections: !shuttingDown && wss.clients.size < MAX_WS_CONNECTIONS,
  });
});


const heartbeatTimer = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) {
      ws.terminate();
      return;
    }
    ws.isAlive = false;
    try { ws.ping(); } catch { ws.terminate(); }
  });
}, WS_HEARTBEAT_MS);

setInterval(() => {
  const now = Date.now();
  roomInvitations.sweep();
  for (const [code, room] of privateRooms) {
    if (now - room.createdAt > ROOM_TTL_MS) {
      removeRoom(code, { notify: true });
    }
  }
  limiter.sweep();
  ipLimiter.sweep();
  Object.values(actionLimiters).forEach((rl) => rl.sweep());
  guestAuthLimiter.sweep();
  accountLinkLimiter.sweep();
  photoLimiter.sweep();
  sweepCache();
}, 60 * 1000);

server.on('close', () => { clearInterval(heartbeatTimer); clearInterval(metricsTimer); loopDelay.disable(); });

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; flushing persistent state before shutdown...`);

  // Ask clients to reconnect to the replacement instance instead of waiting
  // for the process to be killed underneath an apparently-open socket.
  wss.clients.forEach((ws) => {
    try { ws.close(1012, 'Server restart'); } catch {}
  });

  // Stop round/recovery timers before taking the final durable snapshot.
  for (const g of game.activeGames.values()) {
    clearTimeout(g.roundTimer);
    (g.botTimers || []).forEach(clearTimeout);
    (g.players || []).forEach(p => clearTimeout(p.reconnectTimer));
  }

  const forceExit = setTimeout(() => {
    console.error('Graceful shutdown timed out.');
    process.exit(1);
  }, 25000);
  forceExit.unref();

  try {
    const networkClosed = new Promise(resolve => server.close(resolve));
    server.closeIdleConnections?.();
    while (activeMessageHandlers || activeHttpRequests) await new Promise(resolve => setTimeout(resolve, 10));
    await flushAllJsonWriters();
    await redisAdapter.disconnect();
    await storage.close();
    wss.clients.forEach(ws => ws.terminate());
    server.closeAllConnections?.();
    await networkClosed;
    clearTimeout(forceExit);
    process.exit(0);
  } catch (err) {
    console.error('Failed to flush persistent state during shutdown:', storage.postgres() ? (err.code || 'STORAGE_FLUSH_FAILED') : err);
    clearTimeout(forceExit);
    process.exit(1);
  }
}

process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.once('SIGINT', () => gracefulShutdown('SIGINT'));

posts.seedStarterPosts();
server.listen(PORT, async () => {
  console.log(`\u{1F3AE} QuizzUp backend on http://localhost:${PORT}`);
  warmCache();
  // Connect Redis for horizontal scaling (optional — no-op without REDIS_URL)
  if (process.env.REDIS_URL) {
    const connected = await redisAdapter.connect(process.env.REDIS_URL);
    if (connected) {
      await redisAdapter.subscribe('quizzup:matchmaking', (data) => {
        // Cross-instance matchmaking events can be handled here
        console.log('[redis] matchmaking event from', data._from);
      });
    }
  }
});
