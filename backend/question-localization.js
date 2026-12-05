// Canonical French questions stay inside gameplay, moderation and saved runs.
// Localization projects display fields only; it never shuffles or re-scores.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_DICTIONARY_FILE = path.join(__dirname, 'data', 'localization', 'en.json');
const DISPLAY_FIELDS = ['text', 'answers', 'category', 'icon', 'difficulty',
  'image', 'credit', 'source', 'tags', 'format'];

function failure(code, detail) {
  const error = new Error(detail ? `${code}: ${detail}` : code);
  error.code = code;
  return error;
}

function normalizeQuestionLanguage(value) {
  return value === 'en' ? 'en' : 'fr';
}

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0;
const own = (value, key) => value != null && Object.hasOwn(value, key);

function canonicalText(question) {
  return question?.text || question?.question;
}

function validateQuestion(question) {
  if (!record(question) || !nonempty(canonicalText(question)) ||
      !Array.isArray(question.answers) || question.answers.length !== 4 ||
      !question.answers.every(nonempty) || new Set(question.answers).size !== 4 ||
      !Number.isInteger(question.correct) || question.correct < 0 || question.correct > 3 ||
      (question.image != null && typeof question.image !== 'string')) {
    throw failure('INVALID_QUESTION');
  }
}

// Original answer text, rather than its numeric index, makes this independent
// of the serve-time answer permutation and compatible with persisted async runs.
function fingerprintQuestion(question) {
  validateQuestion(question);
  return createHash('sha256').update(JSON.stringify([
    canonicalText(question), question.image || '', [...question.answers].sort(),
    question.answers[question.correct],
  ]), 'utf8').digest('hex');
}

function validateStrings(strings) {
  return record(strings) && Object.values(strings).every(nonempty);
}

function validateDictionary(dictionary) {
  if (!record(dictionary) || dictionary.version !== 1 || dictionary.language !== 'en' ||
      !validateStrings(dictionary.strings) ||
      (dictionary.topics !== undefined && !record(dictionary.topics)) ||
      (dictionary.questions !== undefined && !record(dictionary.questions))) {
    throw failure('INVALID_QUESTION_TRANSLATIONS');
  }
  for (const topic of Object.values(dictionary.topics || {})) {
    if (!record(topic) || (topic.label !== undefined && !nonempty(topic.label)) ||
        (topic.strings !== undefined && !validateStrings(topic.strings))) {
      throw failure('INVALID_QUESTION_TRANSLATIONS', 'invalid topic override');
    }
  }
  for (const [key, question] of Object.entries(dictionary.questions || {})) {
    if (!/^[a-f0-9]{64}$/.test(key) || !record(question) ||
        (question.text !== undefined && !nonempty(question.text)) ||
        (question.answers !== undefined && !validateStrings(question.answers))) {
      throw failure('INVALID_QUESTION_TRANSLATIONS', 'invalid question override');
    }
  }
}

function publicDisplay(localized) {
  return Object.fromEntries(DISPLAY_FIELDS.filter((key) => own(localized, key))
    .map((key) => [key, localized[key]]));
}

function createQuestionLocalizer(dictionary) {
  if (dictionary !== undefined) validateDictionary(dictionary);
  // Own the translation snapshot so a caller cannot change a live game by
  // subsequently mutating the injected dictionary.
  const data = dictionary === undefined ? undefined : structuredClone(dictionary);

  function localizeQuestion(question, language, categoryKey) {
    validateQuestion(question);
    const result = structuredClone(question);
    if (normalizeQuestionLanguage(language) === 'fr') return result;
    if (!data) throw failure('QUESTION_TRANSLATION_UNAVAILABLE');

    const key = fingerprintQuestion(question);
    const topic = own(data.topics, categoryKey) ? data.topics[categoryKey] : undefined;
    const override = own(data.questions, key) ? data.questions[key] : undefined;
    function translate(original, specific) {
      for (const strings of [specific, topic?.strings, data.strings]) {
        if (own(strings, original)) return strings[original];
      }
      // Identity translations (names, titles, symbols) must be explicit too.
      throw failure('QUESTION_TRANSLATION_MISSING', key);
    }

    result.text = override?.text || translate(canonicalText(question));
    if (own(question, 'question')) result.question = result.text;
    result.answers = question.answers.map((answer) => translate(answer, override?.answers));
    const visibleAnswers = result.answers.map((answer) =>
      answer.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase());
    if (new Set(visibleAnswers).size !== result.answers.length) {
      throw failure('QUESTION_TRANSLATION_DUPLICATE_ANSWERS', key);
    }
    if (question.category != null) {
      result.category = topic?.label || translate(question.category);
    }
    return result;
  }

  // Only this projection is suitable for direct outbound serialization.
  // localizeQuestion retains correct/internal metadata for trusted callers.
  function questionDisplay(question, language, categoryKey) {
    const localized = localizeQuestion(question, language, categoryKey);
    if (!own(localized, 'text')) localized.text = canonicalText(localized);
    return publicDisplay(localized);
  }
  return { localizeQuestion, questionDisplay };
}

function loadQuestionLocalizer({ file = DEFAULT_DICTIONARY_FILE } = {}) {
  const french = createQuestionLocalizer();
  let english;
  function select(language) {
    if (normalizeQuestionLanguage(language) === 'fr') return french;
    if (!english) {
      let raw;
      try {
        raw = fs.readFileSync(file, 'utf8');
      } catch {
        throw failure('QUESTION_TRANSLATION_UNAVAILABLE');
      }
      let dictionary;
      try {
        dictionary = JSON.parse(raw);
      } catch {
        throw failure('INVALID_QUESTION_TRANSLATIONS', 'invalid JSON');
      }
      // Compiled model drafts can be inspected with createQuestionLocalizer;
      // a live file loader must not mistake them for reviewed quiz content.
      if (dictionary?.reviewStatus !== undefined && dictionary.reviewStatus !== 'approved') {
        throw failure('QUESTION_TRANSLATION_UNAVAILABLE', 'translation review incomplete');
      }
      english = createQuestionLocalizer(dictionary);
    }
    return english;
  }
  return {
    localizeQuestion: (question, language, categoryKey) =>
      select(language).localizeQuestion(question, language, categoryKey),
    questionDisplay: (question, language, categoryKey) =>
      select(language).questionDisplay(question, language, categoryKey),
  };
}

module.exports = {
  normalizeQuestionLanguage, fingerprintQuestion,
  createQuestionLocalizer, loadQuestionLocalizer, DEFAULT_DICTIONARY_FILE,
};
