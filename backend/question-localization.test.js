const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  normalizeQuestionLanguage, fingerprintQuestion,
  createQuestionLocalizer, loadQuestionLocalizer,
} = require('./question-localization');

const question = () => ({
  text: 'Quelle couleur ?', answers: ['Bleu', 'Rouge', 'Vert', 'Noir'], correct: 1,
  category: 'Couleurs', icon: '🎨', image: '/photo.png', credit: 'Photo © Léa',
  source: 'https://example.test/source', tags: ['couleurs'],
  difficulty: 'easy', fact: 'color-red', _categoryKey: 'colors', id: 2,
});
const dictionary = (overrides = {}) => ({
  version: 1, language: 'en',
  strings: { 'Quelle couleur ?': 'Which color?', Bleu: 'Blue', Rouge: 'Red',
    Vert: 'Green', Noir: 'Black', Couleurs: 'Colors' },
  topics: {}, questions: {}, ...overrides,
});

test('only an explicit supported English language selects English content', () => {
  assert.equal(normalizeQuestionLanguage('en'), 'en');
  for (const value of ['fr', 'es', 'EN', 'en-US', '', undefined, null, {}, 1]) {
    assert.equal(normalizeQuestionLanguage(value), 'fr');
  }
});

test('English display preserves answer order, correct index and canonical input', () => {
  const q = question();
  const original = structuredClone(q);
  const localized = createQuestionLocalizer(dictionary()).localizeQuestion(q, 'en', 'colors');
  assert.equal(localized.text, 'Which color?');
  assert.deepEqual(localized.answers, ['Blue', 'Red', 'Green', 'Black']);
  assert.equal(localized.correct, 1);
  assert.equal(localized.category, 'Colors');
  for (const field of ['image', 'credit', 'source', 'difficulty', 'fact', 'id', '_categoryKey']) {
    assert.equal(localized[field], original[field]);
  }
  assert.deepEqual(localized.tags, ['couleurs']);
  assert.deepEqual(q, original);
  localized.answers[0] = 'Changed';
  localized.tags.push('changed');
  assert.deepEqual(q, original);
});

test('French works without a dictionary and returns independent canonical content', () => {
  const q = question();
  const localizer = createQuestionLocalizer();
  for (const language of ['fr', 'es', undefined]) {
    const result = localizer.localizeQuestion(q, language);
    assert.deepEqual(result, q);
    assert.notEqual(result, q);
    assert.notEqual(result.answers, q.answers);
  }
  assert.throws(() => localizer.localizeQuestion(q, 'en'), { code: 'QUESTION_TRANSLATION_UNAVAILABLE' });
});

test('fingerprints survive the same answer shuffle and JSON legacy snapshots', () => {
  const q = question();
  const legacy = JSON.parse(JSON.stringify({ ...q,
    question: q.text, text: undefined,
    answers: ['Noir', 'Vert', 'Rouge', 'Bleu'], correct: 2,
    category: 'A renamed category', id: 5, difficulty: 'expert',
  }));
  assert.match(fingerprintQuestion(q), /^[a-f0-9]{64}$/);
  assert.equal(fingerprintQuestion(q), fingerprintQuestion(legacy));
  assert.notEqual(fingerprintQuestion(q), fingerprintQuestion({ ...q, correct: 0 }));
  assert.notEqual(fingerprintQuestion(q), fingerprintQuestion({ ...q, image: '/other.png' }));
  assert.notEqual(fingerprintQuestion(q), fingerprintQuestion({ ...q, text: 'Autre question' }));
  assert.notEqual(fingerprintQuestion(q), fingerprintQuestion({ ...q, answers: ['Bleu', 'Rouge', 'Vert', 'Blanc'] }));
});

test('question overrides beat topic strings and global strings after shuffling', () => {
  const q = question();
  const localizer = createQuestionLocalizer(dictionary({
    topics: { colors: { label: 'Color theory', strings: { Bleu: 'Azure', Rouge: 'Crimson' } } },
    questions: { [fingerprintQuestion(q)]: { text: 'Pick the color', answers: { Rouge: 'Scarlet' } } },
  }));
  const legacy = JSON.parse(JSON.stringify({ ...q, answers: ['Noir', 'Rouge', 'Bleu', 'Vert'] }));
  const result = localizer.localizeQuestion(legacy, 'en', 'colors');
  assert.equal(result.text, 'Pick the color');
  assert.equal(result.category, 'Color theory');
  assert.deepEqual(result.answers, ['Black', 'Scarlet', 'Azure', 'Green']);
  assert.equal(result.correct, 1);
});

test('English never silently falls back for missing prompts, choices or categories', () => {
  for (const missing of ['Quelle couleur ?', 'Rouge', 'Couleurs']) {
    const data = dictionary();
    delete data.strings[missing];
    const localizer = createQuestionLocalizer(data);
    assert.throws(() => localizer.localizeQuestion(question(), 'en', 'colors'),
      { code: 'QUESTION_TRANSLATION_MISSING' });
  }
});

test('proper names and symbols require explicit identity mappings and stay exact', () => {
  const q = { text: 'Qui ?', answers: ['Beyoncé', 'AC/DC', '2 + 2', '©'], correct: 0 };
  const localizer = createQuestionLocalizer(dictionary({ strings: {
    'Qui ?': 'Who?', Beyoncé: 'Beyoncé', 'AC/DC': 'AC/DC', '2 + 2': '2 + 2', '©': '©',
  } }));
  const result = localizer.localizeQuestion(q, 'en');
  assert.equal(result.text, 'Who?');
  assert.deepEqual(result.answers, ['Beyoncé', 'AC/DC', '2 + 2', '©']);
  assert.equal(result.correct, 0);
});

test('English rejects choices that become duplicates after translation', () => {
  for (const translation of ['Blue', ' BLUE ', 'blue']) {
    const data = dictionary();
    data.strings.Rouge = translation;
    assert.throws(() => createQuestionLocalizer(data).localizeQuestion(question(), 'en'),
      { code: 'QUESTION_TRANSLATION_DUPLICATE_ANSWERS' });
  }
});

test('public display serialization cannot expose correct answers or internal metadata', () => {
  const q = { ...question(), privateAnswer: 'secret', _answerOrder: [3, 0, 1, 2] };
  const display = createQuestionLocalizer(dictionary()).questionDisplay(q, 'en', 'colors');
  assert.deepEqual(display, {
    text: 'Which color?', answers: ['Blue', 'Red', 'Green', 'Black'], category: 'Colors',
    icon: '🎨', image: '/photo.png', credit: 'Photo © Léa', source: 'https://example.test/source',
    tags: ['couleurs'], difficulty: 'easy',
  });
  assert.equal(q.correct, 1);
  assert.equal(q.text, 'Quelle couleur ?');
  assert.equal(q._categoryKey, 'colors');
});

test('malformed dictionaries are rejected at the boundary', () => {
  const cases = [[], {}, dictionary({ version: 2 }), dictionary({ language: 'fr' }),
    dictionary({ strings: [] }), dictionary({ strings: { Bleu: '' } }),
    dictionary({ strings: { Bleu: 4 } }), dictionary({ topics: { colors: [] } }),
    dictionary({ topics: { colors: { label: 5 } } }),
    dictionary({ questions: { invalid: { text: 'Question' } } }),
    dictionary({ questions: { ['a'.repeat(64)]: { answers: [] } } }),
  ];
  for (const value of cases) {
    assert.throws(() => createQuestionLocalizer(value), { code: 'INVALID_QUESTION_TRANSLATIONS' });
  }
});

test('malformed canonical questions fail before translation or fingerprinting', () => {
  const localizer = createQuestionLocalizer(dictionary());
  for (const q of [null, {}, { ...question(), correct: 4 }, { ...question(), correct: '1' },
    { ...question(), answers: ['One'] }, { ...question(), text: '' },
    { ...question(), answers: ['Bleu', 'Bleu', 'Vert', 'Noir'] }]) {
    assert.throws(() => fingerprintQuestion(q), { code: 'INVALID_QUESTION' });
    assert.throws(() => localizer.localizeQuestion(q, 'en'), { code: 'INVALID_QUESTION' });
  }
});

test('dictionary ownership prevents later caller mutation changing live translations', () => {
  const data = dictionary();
  const localizer = createQuestionLocalizer(data);
  data.strings.Rouge = 'Wrong';
  assert.equal(localizer.localizeQuestion(question(), 'en').answers[1], 'Red');
});

test('file loading is lazy for French and explicit English exposes missing/corrupt data', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizzup-localization-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'en.json');
  const localizer = loadQuestionLocalizer({ file });
  assert.equal(localizer.localizeQuestion(question(), 'fr').text, 'Quelle couleur ?');
  assert.throws(() => localizer.localizeQuestion(question(), 'en'), { code: 'QUESTION_TRANSLATION_UNAVAILABLE' });
  fs.writeFileSync(file, '{');
  assert.throws(() => loadQuestionLocalizer({ file }).localizeQuestion(question(), 'en'),
    { code: 'INVALID_QUESTION_TRANSLATIONS' });
  fs.writeFileSync(file, JSON.stringify(dictionary()));
  assert.equal(loadQuestionLocalizer({ file }).localizeQuestion(question(), 'en').text, 'Which color?');
});

test('a generated draft remains auditable but cannot become a gameplay dictionary by copying its file', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizzup-draft-localization-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'en.json');
  const draft = dictionary({ reviewStatus: 'draft-requires-semantic-review' });
  assert.equal(createQuestionLocalizer(draft).localizeQuestion(question(), 'en').text, 'Which color?');
  fs.writeFileSync(file, JSON.stringify(draft));
  const loaded = loadQuestionLocalizer({ file });
  assert.equal(loaded.localizeQuestion(question(), 'fr').text, 'Quelle couleur ?');
  assert.throws(() => loaded.localizeQuestion(question(), 'en'), { code: 'QUESTION_TRANSLATION_UNAVAILABLE' });
  fs.writeFileSync(file, JSON.stringify({ ...draft, reviewStatus: 'approved' }));
  assert.equal(loaded.localizeQuestion(question(), 'en').text, 'Which color?');
});
