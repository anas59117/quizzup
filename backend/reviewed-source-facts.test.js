const test = require('node:test');
const assert = require('node:assert/strict');
const { CATEGORIES } = require('./questions');
const { loadReviewedTranslationOverrides } = require('./scripts/compile-quiz-translations.cjs');
const { fingerprintQuestion } = require('./question-localization');

const cases = [
  ['premier_league', 'Quel joueur de Liverpool a marqué 32 buts en Premier League en 2017-2018 ?', 'Mohamed Salah', 2],
  ['la_liga', 'Quel joueur du Real Madrid a inscrit quatre buts lors de la victoire 4-3 contre Málaga en novembre 2008 ?', 'Gonzalo Higuaín', 2],
  ['fc_barcelone', 'Quel joueur a marqué un doublé lors de la victoire 3-0 du Barça contre Liverpool en demi-finale aller en 2019 ?', 'Lionel Messi', 2],
  ['foot_fr', "Quel joueur a inscrit le deuxième but de la victoire 3-0 de la France contre l'Ukraine en barrage retour du Mondial 2014 ?", 'Karim Benzema', 1],
  ['paris_saint_germain', 'Quel joueur a inscrit quatre buts lors de la victoire 5-0 du PSG contre Lyon en octobre 2018 ?', 'Kylian Mbappé', 0],
  ['natation_olympique', 'Quelle nageuse suédoise a établi aux Jeux de Rio 2016 un record du monde du 100 m papillon en 55,48 s ?', 'Sarah Sjöström', 2],
  ['real_madrid', 'Quelle compétition le Real Madrid a-t-il remportée trois fois consécutives entre 2016 et 2018 ?', 'La Ligue des Champions', 2],
  ['volleyball', 'Quel pays a remporté les titres olympiques de volleyball féminin en 1968, 1972, 1980 et 1988 ?', 'Union soviétique', 2],
  ['netflix', "Dans la première saison de Stranger Things, comment s'appelle le monstre humanoïde à la tête en forme de fleur ?", 'Le Demogorgon', 2],
  ['pokemon', 'Quel Pokémon change de forme grâce au talent Météo ?', 'Morphéo', 0],
  ['pokemon', 'Quelle compétition accessible après les huit badges inclut le Conseil des Quatre et le Maître de la Ligue ?', 'La Ligue Pokémon', 0],
  ['pokemon', 'Quel Pokémon de Galar est un canard qui utilise un poireau comme lance et bouclier ?', 'Palarticho', 0],
  ['pokemon', "Quel Pokémon porte un crâne sur la tête et brandit un os avant d'évoluer en Ossatueur ?", 'Osselait', 0],
  ['pokemon', 'Quel fondateur de la Team Plasma est le père adoptif de N ?', 'Ghetsis', 0],
  ['pokemon', "Quelle évolution finale d'un starter d'Alola est de type Plante/Spectre ?", 'Archéduc', 0],
  ['pokemon', 'Quelle capacité Z de type Électrik peut être déclenchée avec une Voltazélite ?', 'Gigavolt Ravageur', 1],
  ['naruto', 'Quelle technique à base de foudre Sasuke apprend-il auprès de Kakashi avant son combat contre Gaara ?', 'Le Chidori', 1],
  ['naruto', "Comment s'appelle le petit-fils du Troisième Hokage qui considère Naruto comme son mentor ?", 'Konohamaru', 0],
  ['naruto', "Quelle technique Gaï utilise-t-il après l'ouverture de la huitième porte pour projeter de l'air comprimé par un enchaînement de cinq coups de poing ?", 'Le Sekizô (Soir Éléphant)', 3],
  ['one_piece', 'Quel Haki permet de mettre K.O. des adversaires faibles par la seule volonté ?', 'Le Haki des Rois', 1],
  ['zelda', 'Dans Ocarina of Time, quelle ferme est associée à Malon et au cheval Epona ?', 'Le ranch Lon Lon', 3],
  ['manchester_united', "Lequel de ces joueurs portugais n'a jamais joué à Manchester United ?", 'Hugo Viana', 3],
  ['transferts_mercato', 'Quel joueur est retourné à la Juventus libre en 2022 après son passage à Manchester United ?', 'Paul Pogba', 0],
  ['fortnite', 'Quelle combattante de Street Fighter est apparue comme tenue dans Fortnite ?', 'Chun-Li', 1],
  ['fortnite', "Quel objet légendaire permettait d'invoquer un bombardement aérien ?", 'La frappe aérienne', 3],
  ['fortnite', 'Quel duo de personnages de The Walking Dead est devenu disponible en tenues dans Fortnite ?', 'Daryl Dixon et Rick Grimes', 0],
  ['fortnite', 'Quel duo de Saiyans a rejoint Fortnite lors de la première collaboration Dragon Ball en août 2022 ?', 'Son Goku et Vegeta', 1],
  ['fortnite', 'Quel événement en jeu a marqué la fin du Chapitre 3 de Fortnite ?', 'La Fracture', 1],
  ['marvel', 'Quel personnage joué par Jeff Goldblum règne sur Sakaar dans Thor: Ragnarok ?', 'Le Grand Maître', 3],
  ['marvel', 'Quel sorcier du MCU est interprété par Benedict Cumberbatch ?', 'Doctor Strange', 2],
  ['marvel', "Quel est le surnom du meilleur ami de Steve Rogers devenu le Soldat de l'hiver ?", 'Bucky', 3],
  ['marvel', "Quel personnage devient Captain America à la fin de la série « Falcon et le Soldat de l'hiver » ?", 'Sam Wilson', 3],
  ['fortnite', "Quel pouvoir permettait à Midas de transformer les armes qu'il ramassait en or ?", 'Le toucher de Midas', 3],
  ['fortnite', "Quel personnage au toucher doré dirige l'Agence dans le Chapitre 2 - Saison 2 ?", 'Midas', 1],
];

test('reviewed source facts retain their valid answer identity in French and have reviewed English prompts', () => {
  const { strings, topics, questions } = loadReviewedTranslationOverrides();
  for (const [topic, text, player, index] of cases) {
    const matches = CATEGORIES[topic].questions.filter(q => q.text === text);
    assert.equal(matches.length, 1, topic);
    assert.equal(matches[0].answers[matches[0].correct], player);
    assert.equal(matches[0].correct, index);
    const english = questions[fingerprintQuestion(matches[0])]?.text || topics[topic]?.strings?.[text] || strings[text];
    assert.ok(english, 'Reviewed English prompt missing: ' + topic);
  }
});

test('incorrect historical descriptions do not return through source-bank regeneration', () => {
  const texts = new Set(Object.values(CATEGORIES).flatMap(category => category.questions.map(q => q.text)));
  for (const old of [
    'Quel joueur de Manchester City a marqué 36 buts en Premier League en 2017-2018 ?',
    "Quel joueur du Real Madrid a inscrit un quadruplé lors d'un Clásico en février 2009 ?",
    'Quel joueur a marqué un quadruplé lors de ce fameux Barça-Liverpool de 2019 (match aller) ?',
    'Quel joueur a inscrit un quadruplé lors de France-Ukraine en barrage du Mondial 2014 ?',
    'Quel joueur a inscrit un quadruplé lors du match PSG 9-0 Guingamp en Ligue 1 en 2019 ?',
    'Quelle nageuse suédoise a établi en 2017 un record du monde du 100 m papillon en 55,48 s ?',
    'Quelle compétition le Real Madrid a-t-il remporté un record de 5 fois consécutives entre 2016 et 2022 ?',
    'Quel pays a dominé le volleyball féminin dans les années 1980 avec 3 titres olympiques ?',
  ]) assert.equal(texts.has(old), false, old);
});
