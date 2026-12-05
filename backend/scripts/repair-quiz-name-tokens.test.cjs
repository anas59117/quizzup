const test = require('node:test');
const assert = require('node:assert/strict');
const { repairDraftNameTokens } = require('./repair-quiz-name-tokens.cjs');

test('repairs a known corrupt model spelling only when the reviewed name occurs in the source', () => {
  const source = 'Où joue Paquetá ?';
  const strings = { [source]: 'Where does Package ⁇ play?', 'Quel colis ?': 'Which Package ⁇?' };
  const rows = [{ source: 'Paquetá', en: 'Package ⁇' }];
  const result = repairDraftNameTokens(strings, { 'Paquetá': 'Paquetá' }, rows);
  assert.equal(result.strings[source], 'Where does Paquetá play?');
  assert.equal(result.strings['Quel colis ?'], 'Which Package ⁇?');
  assert.equal(strings[source], 'Where does Package ⁇ play?');
  assert.equal(result.repairs.length, 1);
});

test('generic unknown tokens and ambiguous corruption signatures cannot substitute arbitrary characters', () => {
  const strings = { 'Où sont Öland et Åland ?': 'Where are ⁇ land and ⁇ land?', 'Quel symbole € ?': 'Which symbol ⁇?' };
  const rows = [{ source: 'Öland', en: '⁇ land' }, { source: 'Åland', en: '⁇ land' }, { source: '€', en: '⁇' }];
  const result = repairDraftNameTokens(strings, { 'Öland': 'Öland', 'Åland': 'Åland', '€': '€' }, rows);
  assert.deepEqual(result.strings, strings);
  assert.equal(result.repairs.length, 0);
});

test('names must match complete terms rather than prefixes of another person name', () => {
  const result = repairDraftNameTokens({ 'Que chante Juanes ?': 'What does Ju ⁇ sing?' }, { Juan: 'Juan' }, [{ source: 'Juan', en: 'Ju ⁇' }]);
  assert.equal(result.repairs.length, 0);
});

test('longest complete names are repaired first and spelling corrections never alter answer order', () => {
  const source = 'Lucas Paquetá et Paquetá';
  const result = repairDraftNameTokens({ [source]: 'Lucas Paquet ⁇ and Package ⁇' },
    { 'Paquetá': 'Paquetá', 'Lucas Paquetá': 'Lucas Paquetá' },
    [{ source: 'Paquetá', en: 'Package ⁇' }, { source: 'Lucas Paquetá', en: 'Lucas Paquet ⁇' }]);
  assert.equal(result.strings[source], 'Lucas Paquetá and Paquetá');
  assert.equal(result.repairs.length, 2);
});

test('valid English text and names absent from the model checkpoint remain unchanged', () => {
  const strings = { 'Où joue Kaká ?': 'Where does Kaká play?', 'Que fait Raúl ?': 'What does ⁇ do?' };
  const result = repairDraftNameTokens(strings, { Kaká: 'Kaká', 'Raúl': 'Raúl' }, [{ source: 'Kaká', en: 'Kak ⁇' }]);
  assert.deepEqual(result.strings, strings);
  assert.equal(result.repairs.length, 0);
});
