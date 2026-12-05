// Only authored person/band portraits qualify. A capitalized answer elsewhere
// (e.g. Winter, Mode, or a fictional character) is not evidence of a name.
const prompts = {
  'Qui est cet acteur ?': 'Who is this actor?',
  'Qui est cette actrice ?': 'Who is this actress?',
  'Quel acteur/actrice est-ce ?': 'Who is this actor or actress?',
  'Qui est cet athlète ?': 'Who is this athlete?',
  'Qui est cette athlète ?': 'Who is this athlete?',
  'Qui est ce joueur ?': 'Who is this player?',
  'Qui est cet humoriste ?': 'Who is this comedian?',
  'Qui est cette humoriste ?': 'Who is this comedian?',
  'Qui/quel groupe est-ce ?': 'Who is this artist or group?',
  'Qui est cette icône de la mode ?': 'Who is this fashion icon?',
  'Qui est ce joueur de rugby ?': 'Who is this rugby player?',
  'Qui est cette joueuse de rugby ?': 'Who is this rugby player?',
  'Qui est ce/cette scientifique ?': 'Who is this scientist?',
  'Qui est ce joueur de tennis ?': 'Who is this tennis player?',
  'Qui est cette joueuse de tennis ?': 'Who is this tennis player?',
};

const englishNames = {
  'Galilée': 'Galileo', 'Léonard de Vinci': 'Leonardo da Vinci', 'Jean Bernoulli': 'Johann Bernoulli',
  'Vitali Guinzbourg': 'Vitaly Ginzburg', 'Constantin Tsiolkovski': 'Konstantin Tsiolkovsky',
  'Sergueï Korolev': 'Sergei Korolev', 'Mikhaïl Lomonossov': 'Mikhail Lomonosov',
  'Sergueï Bubka': 'Sergey Bubka', 'Aleksandr Golovine': 'Aleksandr Golovin',
  'Andriy Lounine': 'Andriy Lunin', 'Alekseï Miranchuk': 'Aleksei Miranchuk',
  'Ademola Lookman Triplé': 'Ademola Lookman',
};

const reviewSources = [
  'https://mathshistory.st-andrews.ac.uk/Biographies/Bernoulli_Johann/',
  'https://www.nobelprize.org/prizes/physics/2003/ginzburg/biographical/',
  'https://www.nasa.gov/history/space-station-20th-historical-origins-of-iss/',
  'https://worldathletics.org/athletes/-/14229786',
];

function reviewedPortraitQuestions(corpus) {
  const questions = {};
  for (const topic of corpus.topics) for (const row of topic.questions) {
    const q = row.source;
    if (q.format !== 'portrait' || !q.image || !Object.hasOwn(prompts, q.text)) continue;
    questions[row.fingerprint] = {
      text: prompts[q.text], answers: Object.fromEntries(q.answers.map(name => [name, englishNames[name] || name])),
    };
  }
  return questions;
}

module.exports = { reviewedPortraitQuestions, reviewSources };
