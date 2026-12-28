const { createQuestionLocalizer } = require('../question-localization');
const { repairDraftNameTokens } = require('./repair-quiz-name-tokens.cjs');
const { repairDraftTerminology } = require('./repair-quiz-terminology.cjs');
const { validateTranslationCorpus } = require('./quiz-translation-corpus.cjs');

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const numbers = value => (value.match(/\d+(?:[.,]\d+)?/gu) || []).map(x => x.replace(',', '.')).sort().join('|');
const formula = value => /[=²³⁰¹⁴⁵⁶⁷⁸⁹√∑∫π≠≤≥]/u.test(value);

// Compilation proves source coverage and answer mapping, never semantic quality.
// The output remains a draft until a separate editorial review is completed.
function compileQuizTranslations(corpus, checkpoint, { englishLabels = {}, overrides = {}, identities = {} } = {}) {
  if (!corpus?.sourceDigest || corpus.sourceDigest !== checkpoint?.sourceDigest) throw new Error('Source digest mismatch');
  validateTranslationCorpus(corpus);
  if (!Array.isArray(checkpoint.rows)) throw new TypeError('Translation rows required');
  const known = new Set(corpus.strings.map(row => row.source));
  const strings = Object.create(null);
  for (const row of checkpoint.rows) {
    if (!nonempty(row.source) || !nonempty(row.en) || !known.has(row.source)) throw new Error('Invalid or unknown translation source');
    if (Object.hasOwn(strings, row.source) && strings[row.source] !== row.en) throw new Error('Conflicting translation: ' + row.source);
    strings[row.source] = row.en.trim();
  }
  Object.assign(strings, overrides.strings || {});
  const repaired = repairDraftNameTokens(strings, identities, checkpoint.rows);
  const topics = Object.fromEntries(corpus.topics.map(topic => [topic.key, {
    ...(overrides.topics?.[topic.key] || {}),
    label: englishLabels[topic.key] || overrides.topics?.[topic.key]?.label,
  }]));
  // Missing labels are recorded as failures; undefined is not a valid override.
  for (const topic of Object.values(topics)) if (topic.label === undefined) delete topic.label;
  const baseDictionary = { version: 1, language: 'en', sourceDigest: corpus.sourceDigest,
    reviewStatus: 'draft-requires-semantic-review', strings: repaired.strings, topics, questions: overrides.questions || {} };
  const terminology = repairDraftTerminology(corpus, baseDictionary, overrides.terminology || {}, checkpoint.rows, overrides);
  const dictionary = terminology.dictionary;
  const localizer = createQuestionLocalizer(dictionary);
  const failures = [], warnings = [], readyTopics = [];
  let translatedQuestions = 0;
  for (const topic of corpus.topics) {
    const before = failures.length;
    if (!nonempty(topics[topic.key].label)) failures.push({ topic: topic.key, code: 'TOPIC_LABEL_MISSING' });
    for (const row of topic.questions) {
      try {
        const view = localizer.localizeQuestion({ ...row.source, category: topic.label }, 'en', topic.key);
        if ([view.text, ...view.answers].some(text => /[\u2047\uFFFD]/u.test(text))) {
          throw Object.assign(new Error('Unknown translation token'), { code: 'UNKNOWN_TRANSLATION_TOKEN' });
        }
        translatedQuestions++;
        [row.source.text, ...row.source.answers].forEach((source, index) => {
          const en = index === 0 ? view.text : view.answers[index - 1];
          const position = index === 0 ? 'text' : 'answer-' + (index - 1);
          let code;
          if (formula(source) && source !== en) code = 'FORMULA_CHANGED';
          else if (numbers(source) !== numbers(en)) code = 'NUMBERS_CHANGED';
          else if (source === en && /\b(?:quel|quelle|quels|quelles|dans|avec|pour|est|sont|une|des|du|le|la|les)\b/iu.test(source)) code = 'UNCHANGED_FRENCH';
          else if (en.length > Math.max(100, source.length * 3) || en.includes('\u2047')) code = 'SUSPICIOUS_OUTPUT';
          if (code) warnings.push({ topic: topic.key, fingerprint: row.fingerprint, position, code, source, en });
        });
      } catch (error) {
        failures.push({ topic: topic.key, fingerprint: row.fingerprint, code: error.code || error.message });
      }
    }
    if (failures.length === before) readyTopics.push(topic.key);
  }
  return { dictionary, report: {
    status: 'draft-requires-semantic-review', sourceDigest: corpus.sourceDigest,
    structurallyComplete: failures.length === 0, topics: corpus.topics.length,
    questions: corpus.stats.questions, translatedQuestions, translatedStrings: Object.keys(strings).length,
    readyTopics, failures, warnings, nameRepairs: repaired.repairs, terminologyRepairs: terminology.repairs,
  } };
}

function loadReviewedTranslationOverrides(corpus) {
  const science = require('../data/localization/en-science-reviewed.json');
  const reviewed = require('../data/localization/en-reviewed-overrides.json');
  const semantic = require('../data/localization/en-reviewed-semantic.json');
  const canonBatches = [require('../data/localization/en-reviewed-anime.json'),
    require('../data/localization/en-reviewed-entertainment.json'), require('../data/localization/en-reviewed-nintendo.json'),
    require('../data/localization/en-reviewed-film-geography.json'), require('../data/localization/en-reviewed-final-canon.json'),
    require('../data/localization/en-reviewed-avatar-spongebob.json'), require('../data/localization/en-reviewed-final-checks.json')];
  const terminology = Object.fromEntries(Object.entries(semantic.topics).map(([key, topic]) => [key, { ...topic.strings }]));
  for (const [key, strings] of Object.entries(require('../data/localization/en-reviewed-topic-terms.json'))) {
    terminology[key] = { ...terminology[key], ...strings };
  }
  for (const batch of canonBatches) for (const [key, topic] of Object.entries(batch.topics)) {
    terminology[key] = { ...terminology[key], ...topic.strings };
  }
  const topics = structuredClone(science.topics || {});
  for (const [key, strings] of Object.entries(terminology)) topics[key] = { ...topics[key], strings: { ...topics[key]?.strings, ...strings } };
  for (const [key, topic] of Object.entries(reviewed.topics)) topics[key] = { ...topics[key], ...topic,
    strings: { ...topics[key]?.strings, ...topic.strings } };
  const portraits = require('./portrait-quiz-translations.cjs');
  if (!corpus) {
    const { CATEGORIES, isReleaseExcludedTopic } = require('../questions');
    const { fingerprintQuestion } = require('../question-localization');
    corpus = { topics: Object.entries(CATEGORIES).filter(([key]) => !isReleaseExcludedTopic(key))
      .map(([key, category]) => ({ key, label: category.label,
        questions: category.questions.map(source => ({ source, fingerprint: fingerprintQuestion(source) })) })) };
  }
  const questions = { ...portraits.reviewedPortraitQuestions(corpus),
    ...require('./music-quiz-translations.cjs').reviewedMusicQuestions(corpus), ...structuredClone(science.questions) };
  for (const batch of [...canonBatches, reviewed, require('../data/localization/en-reviewed-language-questions.json')]) {
    for (const [key, correction] of Object.entries(batch.questions || {})) {
      questions[key] = { ...questions[key], ...correction,
        answers: { ...questions[key]?.answers, ...correction.answers } };
    }
  }
  // Keep the reviewed additions when rebuilding a draft, not only in the
  // packaged production dictionary. Restrict additions to this source corpus.
  const { fingerprintQuestion } = require('../question-localization');
  const included = new Set(corpus.topics.flatMap(topic => topic.questions.map(row => row.fingerprint)));
  // Keep the Neymar editorial repair when recompiling translations, while
  // respecting a caller's narrowed source corpus.
  for (const [fingerprint, translation] of Object.entries(require('../data/localization/en-neymar-reviewed.json').questions)) {
    if (included.has(fingerprint)) questions[fingerprint] = structuredClone(translation);
  }
  for (const edits of Object.values(require('../question-clarity-content').patches)) {
    for (const { fr, en } of edits) {
      const fingerprint = fingerprintQuestion(fr);
      if (!included.has(fingerprint)) continue;
      questions[fingerprint] = { text: en.text,
        answers: Object.fromEntries(fr.answers.map((answer, i) => [answer, en.answers[i]])) };
    }
  }
  // Keep the forty wording repairs when rebuilding a scoped translation draft.
  // Their old fingerprints remain in the packaged dictionary for saved games.
  for (const { fr, en } of require('../data/wording-patches/20261228.json').edits) {
    const fingerprint = fingerprintQuestion(fr);
    if (!included.has(fingerprint)) continue;
    questions[fingerprint] = { text: en.text,
      answers: Object.fromEntries(fr.answers.map((answer, i) => [answer, en.answers[i]])) };
  }
  for (const rows of Object.values(require('../advanced-question-content'))) {
    for (const { fr, en } of rows) {
      const fingerprint = fingerprintQuestion(fr);
      if (!included.has(fingerprint)) continue;
      const translation = { text: en.text,
        answers: Object.fromEntries(fr.answers.map((answer, i) => [answer, en.answers[i]])) };
      if (questions[fingerprint]) require('node:assert/strict').deepEqual(questions[fingerprint], translation);
      questions[fingerprint] = translation;
    }
  }
  const strings = { ...require('../data/localization/en-reviewed-identities.json'),
    ...require('../data/localization/en-reviewed-texts.json'), ...require('../data/localization/en-reviewed-final-prompts-a.json'),
    ...require('../data/localization/en-reviewed-final-prompts-b.json'), ...semantic.strings, ...reviewed.strings };
  // Source review files retain history, but a new compilation must only use
  // corrections present in its own corpus. The production dictionary separately
  // retains old translations for already-created games.
  const sources = new Set(corpus.topics.flatMap(topic => [topic.label,
    ...topic.questions.flatMap(row => [row.source.text, ...row.source.answers])]));
  const scopedTopics = {};
  const scopedTerminology = {};
  for (const topic of corpus.topics) {
    const bank = new Set(topic.questions.flatMap(row => [row.source.text, ...row.source.answers]));
    const present = entries => Object.fromEntries(Object.entries(entries || {}).filter(([source]) => bank.has(source)));
    if (topics[topic.key]) scopedTopics[topic.key] = { ...topics[topic.key], strings: present(topics[topic.key].strings) };
    if (terminology[topic.key]) scopedTerminology[topic.key] = present(terminology[topic.key]);
  }
  return { strings: Object.fromEntries(Object.entries(strings).filter(([source]) => sources.has(source))),
    topics: scopedTopics, questions: Object.fromEntries(Object.entries(questions).filter(([key]) => included.has(key))),
    terminology: scopedTerminology, reviewSources: [...reviewed.reviewSources, ...portraits.reviewSources] };
}

module.exports = { compileQuizTranslations, loadReviewedTranslationOverrides };

if (require.main === module) {
  const fs = require('node:fs');
  const path = require('node:path');
  const [corpusPath, checkpointPath, outputPath, overridesPath] = process.argv.slice(2);
  if (!corpusPath || !checkpointPath || !outputPath || !/draft/i.test(path.basename(outputPath))) {
    throw new Error('Usage: compile-quiz-translations.cjs CORPUS CHECKPOINT OUTPUT-draft.json [OVERRIDES]');
  }
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = fs.readFileSync(checkpointPath, 'utf8').trim().split(/\r?\n/u).filter(Boolean).map(line => JSON.parse(line));
  const corpus = read(corpusPath);
  const meta = read(checkpointPath + '.meta.json');
  const result = compileQuizTranslations(corpus, { sourceDigest: meta.sourceDigest, rows }, {
    englishLabels: require('../data/localization/en-topic-labels.json'),
    identities: require('../data/localization/en-reviewed-identities.json'),
    overrides: overridesPath ? read(overridesPath) : loadReviewedTranslationOverrides(corpus),
  });
  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  fs.writeFileSync(outputPath, JSON.stringify(result.dictionary) + '\n');
  fs.writeFileSync(outputPath + '.report.json', JSON.stringify(result.report, null, 2) + '\n');
  console.log(JSON.stringify({ complete: result.report.structurallyComplete, translatedQuestions: result.report.translatedQuestions,
    failures: result.report.failures.length, warnings: result.report.warnings.length, status: result.report.status }));
  if (!result.report.structurallyComplete) process.exitCode = 1;
}
