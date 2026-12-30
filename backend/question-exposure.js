const crypto = require('node:crypto');
const topicStats = require('./topic-stats');
const COOLDOWN = 36;
function keyOf(question) {
  const key = question?.image || question?.text;
  return typeof key === 'string' && key ? crypto.createHash('sha256').update(key).digest('hex') : null;
}
function record(clientId, categoryKey, question, deliveryId, seenAt = Date.now()) {
  const key = keyOf(question);
  if (key) topicStats.recordExposure(clientId, categoryKey, {key,deliveryId,seenAt});
}
function selection(clientIds, categoryKey) {
  const histories = [...new Set((clientIds || []).filter(id => typeof id === 'string' && id))]
    .map(id => topicStats.exposureHistory(id, categoryKey));
  const all = new Set(histories.flatMap(h => h.map(e => e.key)));
  const recent = new Set(histories.flatMap(h => h.slice(0, COOLDOWN).map(e => e.key)));
  const latest = new Map();
  const ratings = [...new Set((clientIds || []).filter(id => typeof id === 'string' && id))].map(id=>topicStats.masteryRating(id,categoryKey));
  histories.flat().forEach(e => latest.set(e.key, Math.max(latest.get(e.key) || 0,e.seenAt)));
  const tier = q => !all.has(keyOf(q)) ? 0 : recent.has(keyOf(q)) ? 2 : 1;
  return {
    targetSkill:ratings.length ? .25+.65*(ratings.reduce((a,b)=>a+b,0)/ratings.length) : null,
    unseen(items) { return items.filter(q => !all.has(keyOf(q))); },
    avoidRecent(items, remaining) {
      const cooled = items.filter(q => tier(q) < 2);
      return cooled.length >= remaining ? cooled : items;
    },
    prefer(items) {
      if (!histories.length || !items.length) return items;
      const best = Math.min(...items.map(tier));
      let candidates = items.filter(q => tier(q) === best);
      if (best > 0) {
        const oldest = Math.min(...candidates.map(q => latest.get(keyOf(q)) || 0));
        candidates = candidates.filter(q => (latest.get(keyOf(q)) || 0) === oldest);
      }
      return candidates;
    },
  };
}
module.exports = {keyOf,record,selection,COOLDOWN};
