// Per-theme progression, like the original QuizUp: every finished game adds
// XP to the player's level *in that theme*, and each theme has its own
// leaderboard. Stored separately from stats.json with the same progression
// migration as global stats.

const { createJsonWriter, readJsonFileSync } = require('./json-writer');
const { getStorePath } = require('./store-path');
const { levelFromXp, normalizeProgression, newProgression } = require('./progression');
const mastery = require('./mastery');

const STORE = getStorePath('topic-stats.json');
const MAX_TOPICS_PER_PLAYER = 400;
const MAX_QUESTION_KEYS = 10000;
const MAX_EXPOSURES = 256;
function exposures(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.filter(e => e && typeof e.key === 'string' && /^[a-f0-9]{64}$/.test(e.key) && typeof e.deliveryId === 'string'
    && e.deliveryId.length > 0 && e.deliveryId.length <= 160 && Number.isSafeInteger(e.seenAt) && e.seenAt > 0)
    .sort((a,b) => b.seenAt - a.seenAt).filter(e => !seen.has(e.key) && seen.add(e.key))
    .slice(0, MAX_EXPOSURES).map(({key,deliveryId,seenAt}) => ({key,deliveryId,seenAt}));
}
function bankKeys(key) {
  const { CATEGORIES, questionKey } = require('./questions');
  return new Set((CATEGORIES[key]?.questions || []).map(questionKey).filter(k => typeof k === 'string'));
}
function progress(t = {}) {
  return { updatedAt: toCount(t.updatedAt), bestStreak: t.bestStreak == null ? null : toCount(t.bestStreak, 1e9), currentStreak: toCount(t.currentStreak, 1e9), correctlyAnswered: Array.isArray(t.correctlyAnswered) ? [...new Set(t.correctlyAnswered.filter(k => typeof k === 'string' && k.length <= 4096))].slice(0,MAX_QUESTION_KEYS) : null };
}
const KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const toCount = (v, max = Number.MAX_SAFE_INTEGER) => (
  Number.isFinite(Number(v)) && Number(v) > 0 ? Math.min(max, Math.floor(Number(v))) : 0
);

function normalize(raw) {
  const out = Object.create(null);
  if (!isPlainObject(raw)) return out;
  for (const [clientId, topics] of Object.entries(raw)) {
    if (!clientId || clientId.length > 128) continue;
    if (!isPlainObject(topics)) continue;
    const clean = Object.create(null);
    let n = 0;
    for (const [key, t] of Object.entries(topics)) {
      if (!KEY_RE.test(key) || !isPlainObject(t) || n >= MAX_TOPICS_PER_PLAYER) continue;
      const games = toCount(t.games, 1e9);
      clean[key] = { games, wins: Math.min(games, toCount(t.wins, 1e9)), xp: toCount(t.xp), ...normalizeProgression(t, toCount(t.xp)), ...progress(t), questionExposure: exposures(t.questionExposure), ...(t.masteryState?{masteryState:mastery.normalize(t.masteryState)}:{}) };
      n += 1;
    }
    out[clientId] = clean;
  }
  return out;
}

const store = normalize(readJsonFileSync(STORE, {}, isPlainObject));
const persist = createJsonWriter(STORE, () => store);
const { createLeaderboardCache } = require('./leaderboard-cache');
const leaderboardCache = createLeaderboardCache(rankTopicRows);

function record(clientId, categoryKey, { won = false, xp = 0, answers, updatedAt = Date.now() } = {}) {
  if (!clientId || typeof categoryKey !== 'string' || !KEY_RE.test(categoryKey)) return;
  const topics = store[clientId] || (store[clientId] = Object.create(null));
  if (!topics[categoryKey] && Object.keys(topics).length >= MAX_TOPICS_PER_PLAYER) return;
  const t = topics[categoryKey] || (topics[categoryKey] = { games: 0, wins: 0, xp: 0, ...newProgression(), ...progress() });
  t.games += 1;
  if (won) t.wins += 1;
  t.xp = Math.min(Number.MAX_SAFE_INTEGER, t.xp + toCount(xp));
  t.updatedAt = toCount(updatedAt);
  leaderboardCache.invalidate(categoryKey);
  if (Array.isArray(answers)) {
    const { questionKey } = require('./questions');
    const bank = bankKeys(categoryKey);
    const known = new Set(t.correctlyAnswered || []);
    t.bestStreak = t.bestStreak ?? 0;
    for (const answer of answers.slice(0,1000)) {
      t.currentStreak = answer?.correct === true ? Math.min(1e9,t.currentStreak + 1) : 0;
      t.bestStreak = Math.max(t.bestStreak,t.currentStreak);
      const key = answer?.question && questionKey(answer.question);
      if (answer?.correct === true && bank.has(key) && known.size < MAX_QUESTION_KEYS) known.add(key);
    }
    t.correctlyAnswered = [...known];
  }
  persist();
}

function withLevel(key, t) {
  const { level, xpIntoLevel, xpForLevel } = levelFromXp(t.xp, t);
  const p = progress(t);
  const bank = bankKeys(key);
  const correctCount = p.correctlyAnswered === null ? null : p.correctlyAnswered.filter(k => bank.has(k)).length;
  const questionCount = bank.size && bank.size <= MAX_QUESTION_KEYS ? bank.size : null;
  return { key, games: t.games, wins: t.wins, xp: t.xp, level, xpIntoLevel, xpForLevel, mastery:mastery.snapshot(t.masteryState), updatedAt:p.updatedAt || null, bestStreak:p.bestStreak, correctCount, questionCount, completion:correctCount === null || !questionCount ? null : Math.round(correctCount / questionCount * 100) };
}

// A player's themes, best first.
function getPlayerTopics(clientId, limit = 12) {
  const topics = (clientId && store[clientId]) || {};
  return Object.entries(topics)
    .map(([key, t]) => withLevel(key, t))
    .sort((a, b) => b.xp - a.xp || b.games - a.games || a.key.localeCompare(b.key))
    .slice(0, Math.max(1, Math.min(50, Math.floor(Number(limit) || 12))));
}

function getTopic(clientId, categoryKey) {
  const t = clientId && store[clientId] && store[clientId][categoryKey];
  return withLevel(categoryKey, t || { games: 0, wins: 0, xp: 0 });
}

function rankTopicRows(categoryKey, includeMastery = false) {
  const rows = [];
  for (const [id, topics] of Object.entries(store)) {
    const t = topics[categoryKey];
    if (t && (t.games > 0 || (includeMastery && t.masteryState?.evidence?.length))) rows.push({ clientId: id, ...withLevel(categoryKey, t) });
  }
  rows.sort((a, b) => b.xp - a.xp || b.wins - a.wins || a.games - b.games || a.clientId.localeCompare(b.clientId));
  rows.forEach((r, i) => {
    r.rank = i + 1;
    r.winRate = r.games ? Math.round((r.wins / r.games) * 100) : 0;
  });
  return rows;
}

function getTopicLeaderboard(categoryKey, limit = 50, clientId = null, ranking = 'xp') {
  if(ranking==='mastery'){
    const rows=rankTopicRows(categoryKey,true).filter(row=>row.mastery.distinctAnswered>0).sort((a,b)=>{
      const x=mastery.normalize(store[a.clientId]?.[categoryKey]?.masteryState),y=mastery.normalize(store[b.clientId]?.[categoryKey]?.masteryState);
      return y.level-x.level || y.rating-x.rating || b.mastery.accuracy-a.mastery.accuracy || b.mastery.distinctAnswered-a.mastery.distinctAnswered || a.clientId.localeCompare(b.clientId);
    });
    rows.forEach((row,index)=>row.rank=index+1);
    const own=rows.find(row=>row.clientId===clientId);
    return {entries:rows.slice(0,Math.max(1,Math.min(50,limit))),total:rows.length,yourRank:own?.rank??null};
  }
  return leaderboardCache.get(categoryKey, limit, clientId);
}

function getRecentTopics(clientId, limit = 12) {
 return Object.entries((clientId && store[clientId]) || {}).map(([key,t]) => withLevel(key,t)).filter(t => t.updatedAt).sort((a,b) => b.updatedAt-a.updatedAt || a.key.localeCompare(b.key)).slice(0,Math.max(1,Math.min(50,Number(limit)||12)));
}

function deleteUser(clientId) { delete store[clientId]; leaderboardCache.invalidate(); persist(); }

function recordExposure(clientId, categoryKey, entry) {
  if (typeof clientId !== 'string' || !clientId || clientId.length > 128 || typeof categoryKey !== 'string' || !KEY_RE.test(categoryKey) || require('./deleted-identities').isDeleted(clientId)) return;
  const valid = exposures([entry]); if (!valid.length) return;
  const topics = store[clientId] || (store[clientId] = Object.create(null));
  if (!topics[categoryKey] && Object.keys(topics).length >= MAX_TOPICS_PER_PLAYER) return;
  const t = topics[categoryKey] || (topics[categoryKey] = { games:0,wins:0,xp:0,...newProgression(),...progress() });
  const previous = (t.questionExposure || []).find(e => e.key === entry.key);
  if (previous && (previous.deliveryId === entry.deliveryId || previous.seenAt >= entry.seenAt)) return;
  t.questionExposure = exposures([entry,...(t.questionExposure || [])]); persist();
}
function exposureHistory(clientId, categoryKey) {
  return exposures(store[clientId]?.[categoryKey]?.questionExposure);
}
function recordMastery(clientId,categoryKey,matchId,answers,now=Date.now()) {
  if(typeof clientId!=='string'||!clientId||clientId.length>128||typeof categoryKey!=='string'||!KEY_RE.test(categoryKey)||require('./deleted-identities').isDeleted(clientId))return null;
  const topics=store[clientId]||(store[clientId]=Object.create(null));
  if(!topics[categoryKey]&&Object.keys(topics).length>=MAX_TOPICS_PER_PLAYER)return null;
  const t=topics[categoryKey]||(topics[categoryKey]={games:0,wins:0,xp:0,...newProgression(),...progress()});
  const result=mastery.finish(t.masteryState,clientId,matchId,answers,now);
  if(!result.duplicate){t.masteryState=result.state;persist();leaderboardCache.invalidate(categoryKey);}
  return {categoryKey,before:result.before,after:result.after,correctAnswers:answers.filter(a=>a.correct===true).length,totalQuestions:answers.length};
}
function masterySummary(clientId) {
  const rows=Object.values(store[clientId]||{}).map(t=>mastery.snapshot(t.masteryState)).filter(m=>m.distinctAnswered>0);
  return {topicsPlayed:rows.length,mastered:rows.filter(m=>m.level>=9).length,bestTopicLevel:Math.max(1,...rows.map(m=>m.level))};
}
function masteryRating(clientId,key){return mastery.normalize(store[clientId]?.[key]?.masteryState).rating;}
function getMasteryTopics(clientId) {
  return Object.entries(store[clientId]||{}).map(([key,t])=>{
    const row=withLevel(key,t);
    return {key,level:row.level,mastery:row.mastery.distinctAnswered?row.mastery:null,completion:row.completion,bestStreak:row.bestStreak};
  }).sort((a,b)=>(b.mastery?.level||0)-(a.mastery?.level||0)||(b.mastery?.distinctAnswered||0)-(a.mastery?.distinctAnswered||0)||a.key.localeCompare(b.key));
}

module.exports = { deleteUser, getRecentTopics, record, getPlayerTopics, getTopic, getTopicLeaderboard, normalize, recordExposure, exposureHistory,recordMastery,masterySummary,masteryRating,getMasteryTopics };
