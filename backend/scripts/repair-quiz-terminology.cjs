const escape = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const normalized = text => text.replace(/\s+/gu, ' ').trim();
const boundary = text => '(?<![\\p{L}\\p{N}])' + escape(text) + '(?![\\p{L}\\p{N}])';

// Draft-only, source-supported terminology repair. A reviewed spelling and a
// known model signature are both required; context never comes from capitals.
function repairDraftTerminology(corpus, dictionary, terminology, rows, reviewed = {}) {
  const raw = new Map(rows.map(row => [row.source, row.en]));
  const owners = new Map();
  for (const topic of corpus.topics) for (const row of topic.questions) {
    if (!owners.has(row.fingerprint)) owners.set(row.fingerprint, new Set());
    owners.get(row.fingerprint).add(topic.key);
  }
  const questions = structuredClone(dictionary.questions || {}), repairs = [];
  for (const topic of corpus.topics) {
    const groups = new Map();
    for (const [source, approved] of Object.entries(terminology[topic.key] || {})) {
      const bad = raw.get(source);
      if (typeof bad !== 'string' || (bad.match(/[\p{L}\p{N}]/gu) || []).length < 3 || bad === approved) continue;
      const signature = normalized(bad);
      const key = signature.toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ source, approved, signature, sourcePattern: new RegExp(boundary(source), 'u') });
    }
    const patterns = [...groups.values()].filter(group => new Set(group.map(row => row.approved)).size === 1)
      .flat().sort((a, b) => b.signature.length - a.signature.length);
    if (!patterns.length) continue;
    for (const row of topic.questions) {
      if (owners.get(row.fingerprint).size > 1) continue;
      const initial = dictionary.questions?.[row.fingerprint];
      const repair = (source, field, alreadyReviewed) => {
        if (alreadyReviewed || Object.hasOwn(reviewed.strings || {}, source)
          || Object.hasOwn(reviewed.topics?.[topic.key]?.strings || {}, source)) return;
        const en = dictionary.topics?.[topic.key]?.strings?.[source] || dictionary.strings[source];
        if (typeof en !== 'string') return;
        const supported = patterns.filter(pattern => pattern.sourcePattern.test(source));
        if (!supported.length) return;
        const candidates = new Map(supported.map(pattern => [pattern.signature.toLowerCase(), pattern]));
        const regex = new RegExp(supported.map(pattern => boundary(pattern.signature)).join('|'), 'giu');
        const start = repairs.length;
        const candidate = normalized(en).replace(regex, before => {
          const pattern = candidates.get(before.toLowerCase());
          if (!pattern || before === pattern.approved) return before;
          repairs.push({ topic: topic.key, fingerprint: row.fingerprint, field, term: pattern.source, before, after: pattern.approved });
          return pattern.approved;
        });
        return repairs.length > start ? candidate : undefined;
      };
      const text = repair(row.source.text, 'text', initial?.text);
      const answers = {};
      for (const source of row.source.answers) {
        const en = repair(source, 'answer', initial?.answers?.[source]);
        if (en) answers[source] = en;
      }
      if (text || Object.keys(answers).length) questions[row.fingerprint] = {
        ...questions[row.fingerprint], ...(text ? { text } : {}),
        answers: { ...questions[row.fingerprint]?.answers, ...answers },
      };
    }
  }
  return { dictionary: { ...dictionary, questions }, repairs };
}

module.exports = { repairDraftTerminology };
