const escape = text => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const normalized = text => text.replace(/\s*\u2047\s*/gu, ' ⁇ ').replace(/\s+/gu, ' ').trim();

// Reuse explicitly reviewed names, not an uppercase/name-detection heuristic.
// Ambiguous signatures and replacements unsupported by the French source stay
// untouched. These are traced draft repairs, not an editorial approval.
function repairDraftNameTokens(strings, identities, rows) {
  const raw = new Map(rows.map(row => [row.source, row.en]));
  const signatures = new Map();
  for (const [source, approved] of Object.entries(identities)) {
    const bad = raw.get(source);
    if (typeof bad !== 'string' || !bad.includes('\u2047') || (bad.match(/[\p{L}\p{N}]/gu) || []).length < 3) continue;
    const signature = normalized(bad);
    if (!signatures.has(signature)) signatures.set(signature, []);
    signatures.get(signature).push({ source, approved, signature });
  }
  const patterns = [...signatures.values()].filter(matches => new Set(matches.map(row => row.approved)).size === 1)
    .flat().sort((a, b) => b.source.length - a.source.length).map(row => ({
      ...row,
      sourcePattern: new RegExp('(?<![\\p{L}\\p{N}])' + escape(row.source) + '(?![\\p{L}\\p{N}])', 'u'),
      targetPattern: new RegExp('(?<![\\p{L}\\p{N}])' + escape(row.signature) + '(?![\\p{L}\\p{N}])', 'gu'),
    }));
  const result = { ...strings }, repairs = [];
  for (const [source, en] of Object.entries(strings)) {
    if (!en.includes('\u2047')) continue;
    let candidate = normalized(en);
    const start = repairs.length;
    for (const pattern of patterns) {
      if (!pattern.sourcePattern.test(source)) continue;
      candidate = candidate.replace(pattern.targetPattern, before => {
        repairs.push({ source, name: pattern.source, before, after: pattern.approved });
        return pattern.approved;
      });
    }
    if (repairs.length > start) result[source] = candidate;
  }
  return { strings: result, repairs };
}

module.exports = { repairDraftNameTokens };
