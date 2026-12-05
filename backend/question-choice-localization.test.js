const test = require('node:test');
const assert = require('node:assert/strict');

const cases = [
  { bank: require('./data/apex_legends.json'), text: 'Quel est le nom du vaisseau depuis lequel les joueurs sautent en début de partie ?',
    correct: 'Le Vaisseau de Largage', english: {
      'Le Vaisseau de Largage': 'The dropship', 'Le Dropship': 'The dropship', 'Le Trident': 'The Trident', 'Le Titan': 'The Titan', "L'Arche": 'The Ark',
    } },
  { bank: require('./data/phenomenes_naturels.json'), text: "Comment appelle-t-on les aurores dans l'hémisphère sud ?",
    correct: 'Les aurores australes', english: {
      'Les aurores australes': 'Southern lights', 'Les aurores antarctiques': 'Southern lights',
      'Les aurores méridionales': 'Southern lights', 'Les aurores du sud': 'Southern lights',
      'Les aurores boréales': 'Northern lights', 'Les nuages noctulescents': 'Noctilucent clouds', 'Les arcs-en-ciel lunaires': 'Moonbows',
    } },
  { bank: require('./data/mathematiques_logique.json'), text: "Comment appelle-t-on la méthode d'Ératosthène pour trouver les nombres premiers ?",
    correct: "Le crible d'Ératosthène", english: {
      "Le crible d'Ératosthène": 'The sieve of Eratosthenes', "Le tamis d'Ératosthène": 'The sieve of Eratosthenes',
      "L'algorithme d'Euclide": 'The Euclidean algorithm', 'Le triangle de Pascal': "Pascal's triangle", 'La suite de Fibonacci': 'The Fibonacci sequence',
    } },
];

for (const row of cases) test('canonical options describe four distinct answers in both languages: ' + row.text, () => {
  const q = row.bank.find(q => q.text === row.text);
  assert.ok(q);
  assert.equal(q.answers[q.correct], row.correct);
  const answers = q.answers.map(answer => row.english[answer]);
  assert.ok(answers.every(Boolean));
  assert.equal(new Set(answers.map(answer => answer.toLowerCase())).size, 4,
    'Synonyms of the correct answer must not become false distractors');
});
