const { loadQuestionLocalizer, normalizeQuestionLanguage } = require('./question-localization');
const { CATEGORIES, listCategories, questionKey } = require('./questions');
const reports = require('./reports');
const { GAME_CONFIG } = require('./config');

// Server configuration only. A WebSocket or HTTP caller cannot select a file.
const localizer = loadQuestionLocalizer(process.env.QUIZZUP_EN_TRANSLATIONS_FILE
  ? { file: process.env.QUIZZUP_EN_TRANSLATIONS_FILE } : {});
let coveredCategories;

function translationFailure(code) {
  return Object.assign(new Error(code), { code });
}
function isTranslationFailure(error) {
  return /^QUESTION_TRANSLATION_|^INVALID_QUESTION_TRANSLATIONS$/.test(error?.code || '');
}

function prepareQuestionDisplays(questions, language, categoryKey) {
  // French-only callers retain their existing permissive question shapes.
  if (normalizeQuestionLanguage(language) !== 'en') return undefined;
  return questions.map(question => localizer.questionDisplay(question, 'en', categoryKey));
}

function usableCount(key) {
  return new Set(CATEGORIES[key].questions.map(questionKey)
    .filter(identity => !reports.isQuarantined(identity))).size;
}

function listQuestionCategories(language) {
  if (normalizeQuestionLanguage(language) !== 'en') return listCategories();
  if (!coveredCategories) {
    const covered = [];
    for (const category of listCategories()) {
      try {
        const questions = CATEGORIES[category.key].questions;
        const displays = prepareQuestionDisplays(questions.map(q => ({
          ...q, category: category.label,
        })), 'en', category.key);
        if (displays.length >= GAME_CONFIG.ROUNDS) {
          covered.push({ ...category, label: displays[0].category });
        }
      } catch (error) {
        if (error.code === 'QUESTION_TRANSLATION_UNAVAILABLE' ||
            error.code === 'INVALID_QUESTION_TRANSLATIONS' || !isTranslationFailure(error)) throw error;
        // Partial or ambiguous translations do not make a playable topic.
      }
    }
    coveredCategories = covered;
  }
  // Quarantine can shrink a bank while the immutable translation/source
  // coverage snapshot stays cached. It must not advertise an unfillable match.
  return coveredCategories.filter(category => usableCount(category.key) >= GAME_CONFIG.ROUNDS)
    .map(category => ({ ...category }));
}

function assertQuestionLanguageAvailable(language, categoryKey) {
  if (normalizeQuestionLanguage(language) !== 'en') return;
  const categories = listQuestionCategories('en');
  if (!categories.length || (categoryKey && !categories.some(c => c.key === categoryKey))) {
    throw translationFailure('QUESTION_TRANSLATION_MISSING');
  }
}

function questionView(game, player, round = game.currentRound) {
  // Stored English projections are frozen for this attempt; a new socket's
  // preference or a subsequent dictionary release cannot change its questions.
  return player.questionDisplays?.[round] || game.questions[round];
}

module.exports = {
  normalizeQuestionLanguage, prepareQuestionDisplays, questionView,
  listQuestionCategories, assertQuestionLanguageAvailable, isTranslationFailure,
};
