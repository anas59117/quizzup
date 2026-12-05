const crypto = require('node:crypto');

function buildTranslationCorpus(categories, { fingerprintQuestion, excludedTopicKeys = [], englishLabels = {} } = {}) {
  if (typeof fingerprintQuestion !== 'function') throw new TypeError('Canonical question fingerprint function required');
  const excluded = new Set(excludedTopicKeys);
  const strings = new Map();
  const collect = (source, role, key) => {
    let row = strings.get(source);
    if (!row) {
      row = { source, occurrences: 0, roles: new Set(), topics: new Set() };
      strings.set(source, row);
    }
    row.occurrences++;
    row.roles.add(role);
    row.topics.add(key);
  };
  const topics = [];
  for (const key of Object.keys(categories).sort()) {
    if (excluded.has(key)) continue;
    const category = categories[key];
    if (typeof category.label !== 'string' || !category.label.trim() || !Array.isArray(category.questions)) {
      throw new Error('Invalid source category: ' + key);
    }
    collect(category.label, 'label', key);
    const questions = category.questions.map((q, index) => {
      if (typeof q.text !== 'string' || !q.text.trim() || !Array.isArray(q.answers) || q.answers.length !== 4
        || !q.answers.every(a => typeof a === 'string' && a.trim()) || new Set(q.answers).size !== 4
        || !Number.isInteger(q.correct) || q.correct < 0 || q.correct >= 4) {
        throw new Error('Invalid source question: ' + key + '/' + index);
      }
      collect(q.text, 'text', key);
      q.answers.forEach(answer => collect(answer, 'answer', key));
      return { index, fingerprint: fingerprintQuestion(q), source: structuredClone(q) };
    });
    topics.push({ key, label: category.label, englishLabel: englishLabels[key] || null, questions });
  }
  const sourceDigest = crypto.createHash('sha256').update(JSON.stringify(topics.map(topic => ({
    key: topic.key, label: topic.label, questions: topic.questions.map(row => row.source),
  })))).digest('hex');
  const rows = [...strings.values()].map(row => ({
    source: row.source, occurrences: row.occurrences, roles: [...row.roles].sort(), topics: [...row.topics].sort(),
  })).sort((a, b) => a.source < b.source ? -1 : a.source > b.source ? 1 : 0);
  return {
    version: 1, sourceLanguage: 'fr', targetLanguage: 'en', sourceDigest,
    stats: { topics: topics.length, questions: topics.reduce((sum, topic) => sum + topic.questions.length, 0), strings: rows.length },
    topics, strings: rows,
  };
}

module.exports = { buildTranslationCorpus };

if (require.main === module) {
  const fs = require('node:fs');
  const path = require('node:path');
  const { CATEGORIES, isReleaseExcludedTopic } = require('../questions');
  const { fingerprintQuestion } = require('../question-localization');
  const output = process.argv[2];
  if (!output) throw new Error('Usage: node scripts/quiz-translation-corpus.cjs OUTPUT.json');
  const corpus = buildTranslationCorpus(CATEGORIES, {
    fingerprintQuestion, excludedTopicKeys: Object.keys(CATEGORIES).filter(isReleaseExcludedTopic),
    englishLabels: require('../data/localization/en-topic-labels.json'),
  });
  fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(corpus));
  console.log(JSON.stringify({ ...corpus.stats, sourceDigest: corpus.sourceDigest, saved: path.resolve(output) }));
}
