const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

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

// Rebuild derived evidence from actual sources instead of trusting a matching
// digest field copied from another file. This also binds non-display metadata
// and catches stale per-question fingerprints and translation inventories.
function validateTranslationCorpus(corpus) {
  const invalid = detail => { throw new Error('Invalid translation corpus: ' + detail); };
  try {
    if (!corpus || corpus.version !== 1 || corpus.sourceLanguage !== 'fr' || corpus.targetLanguage !== 'en' ||
        typeof corpus.sourceDigest !== 'string' || !/^[a-f0-9]{64}$/u.test(corpus.sourceDigest) ||
        !Array.isArray(corpus.topics) || !Array.isArray(corpus.strings) || !corpus.stats) {
      invalid('invalid envelope');
    }
    const categories = Object.create(null);
    for (const topic of corpus.topics) {
      if (!topic || typeof topic.key !== 'string' || !topic.key || Object.hasOwn(categories, topic.key) ||
          !Array.isArray(topic.questions)) invalid('invalid or duplicate topic');
      categories[topic.key] = { label: topic.label, questions: topic.questions.map(row => row?.source) };
    }
    const { fingerprintQuestion } = require('../question-localization');
    const expected = buildTranslationCorpus(categories, { fingerprintQuestion });
    if (expected.sourceDigest !== corpus.sourceDigest) invalid('source digest mismatch');
    for (let index = 0; index < expected.topics.length; index++) {
      const actual = corpus.topics[index], topic = expected.topics[index];
      if (actual.key !== topic.key) invalid('topic order mismatch');
      for (let question = 0; question < topic.questions.length; question++) {
        const row = actual.questions[question], rebuilt = topic.questions[question];
        if (row.index !== rebuilt.index || row.fingerprint !== rebuilt.fingerprint) {
          invalid('question identity mismatch: ' + topic.key + '/' + question);
        }
      }
    }
    if (!isDeepStrictEqual(corpus.strings, expected.strings)) invalid('string inventory mismatch');
    if (!isDeepStrictEqual(corpus.stats, expected.stats)) invalid('statistics mismatch');
    return corpus;
  } catch (error) {
    if (error.message?.startsWith('Invalid translation corpus: ')) throw error;
    throw new Error('Invalid translation corpus: ' + error.message, { cause: error });
  }
}

module.exports = { buildTranslationCorpus, validateTranslationCorpus };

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
