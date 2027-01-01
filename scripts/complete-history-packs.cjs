const fs = require('node:fs');
// Paired editorial rows: French prompt, English prompt, French answers, English answers.
const rows = {
  japon: [
    ['Quel volcan domine l’île de Honshu avec 3 776 mètres ?', 'Which volcano rises 3,776 metres above Honshu?', 'Mont Fuji|Mont Aso|Mont Ontake|Mont Asama', 'Mount Fuji|Mount Aso|Mount Ontake|Mount Asama'],
    ['Quelle ville abrite le château du Héron blanc ?', 'Which city is home to the White Heron Castle?', 'Himeji|Matsumoto|Osaka|Nagoya', 'Himeji|Matsumoto|Osaka|Nagoya'],
    ['Quel sanctuaire de Kyoto est célèbre pour ses milliers de portiques vermillon ?', 'Which Kyoto shrine is known for thousands of vermilion gates?', 'Fushimi Inari-taisha|Meiji-jingū|Itsukushima|Tōshō-gū', 'Fushimi Inari-taisha|Meiji Jingū|Itsukushima|Tōshō-gū'],
    ['Quel traité de 1854 ouvrit deux ports japonais aux navires américains ?', 'Which 1854 treaty opened two Japanese ports to American ships?', 'Convention de Kanagawa|Traité de Shimonoseki|Traité de Portsmouth|Traité de San Francisco', 'Convention of Kanagawa|Treaty of Shimonoseki|Treaty of Portsmouth|Treaty of San Francisco'],
    ['Quelle ville japonaise accueille le musée du Mémorial de la paix ?', 'Which Japanese city houses the Peace Memorial Museum?', 'Hiroshima|Nagasaki|Kobe|Kanazawa', 'Hiroshima|Nagasaki|Kobe|Kanazawa'],
    ['Quelle période précède immédiatement la période d’Edo ?', 'Which period immediately preceded the Edo period?', 'Azuchi-Momoyama|Meiji|Heian|Taishō', 'Azuchi-Momoyama|Meiji|Heian|Taishō'],
    ['Quel chef militaire unifia le Japon avant Tokugawa Ieyasu ?', 'Which military leader unified Japan before Tokugawa Ieyasu?', 'Toyotomi Hideyoshi|Minamoto no Yoritomo|Saigō Takamori|Ashikaga Takauji', 'Toyotomi Hideyoshi|Minamoto no Yoritomo|Saigō Takamori|Ashikaga Takauji'],
    ['Quel site de Nara est connu pour sa grande statue de Bouddha ?', 'Which site in Nara is known for its giant Buddha statue?', 'Tōdai-ji|Kinkaku-ji|Kiyomizu-dera|Senso-ji', 'Tōdai-ji|Kinkaku-ji|Kiyomizu-dera|Sensō-ji'],
    ['Quel archipel japonais est situé au sud de Kyushu ?', 'Which Japanese archipelago lies south of Kyushu?', 'Ryūkyū|Kouriles|Izu|Ogasawara', 'Ryukyu|Kuril|Izu|Ogasawara'],
    ['Dans quelle ville se trouve le temple Kinkaku-ji ?', 'In which city is the Kinkaku-ji temple?', 'Kyoto|Tokyo|Nara|Osaka', 'Kyoto|Tokyo|Nara|Osaka'],
  ],
  egypte_antique: [
    ['Quelle déesse à tête de lionne était associée à la puissance du soleil ?', 'Which lion-headed goddess was associated with the sun’s power?', 'Sekhmet|Isis|Nout|Nephthys', 'Sekhmet|Isis|Nut|Nephthys'],
    ['Quel pharaon fit construire la Grande Pyramide de Gizeh ?', 'Which pharaoh commissioned the Great Pyramid of Giza?', 'Khéops|Khéphren|Mykérinos|Djéser', 'Khufu|Khafre|Menkaure|Djoser'],
    ['Quelle pyramide à degrés est associée au roi Djéser ?', 'Which step pyramid is associated with King Djoser?', 'Saqqarah|Gizeh|Dahchour|Meïdoum', 'Saqqara|Giza|Dahshur|Meidum'],
    ['Quel architecte est traditionnellement associé à la pyramide de Djéser ?', 'Which architect is traditionally associated with Djoser’s pyramid?', 'Imhotep|Senenmout|Hemiounou|Amenhotep fils de Hapou', 'Imhotep|Senenmut|Hemiunu|Amenhotep son of Hapu'],
    ['Quelle reine fit édifier un temple funéraire à Deir el-Bahari ?', 'Which queen built a mortuary temple at Deir el-Bahari?', 'Hatchepsout|Cléopâtre VII|Néfertiti|Tiyi', 'Hatshepsut|Cleopatra VII|Nefertiti|Tiye'],
    ['Quel pharaon imposa un culte centré sur Aton ?', 'Which pharaoh promoted a cult centred on Aten?', 'Akhenaton|Toutânkhamon|Ramsès II|Thoutmôsis III', 'Akhenaten|Tutankhamun|Ramesses II|Thutmose III'],
    ['Quelle capitale Akhenaton fit-il construire ?', 'Which capital did Akhenaten build?', 'Akhetaton|Memphis|Thèbes|Pi-Ramsès', 'Akhetaten|Memphis|Thebes|Pi-Ramesses'],
    ['Quelle pierre a permis de déchiffrer les hiéroglyphes ?', 'Which stone helped scholars decipher hieroglyphs?', 'Pierre de Rosette|Pierre de Palerme|Stèle de Mérenptah|Stèle de la Tempête', 'Rosetta Stone|Palermo Stone|Merneptah Stele|Tempest Stele'],
    ['Quel savant déchiffra les hiéroglyphes au XIXe siècle ?', 'Which scholar deciphered hieroglyphs in the 19th century?', 'Jean-François Champollion|Howard Carter|Flinders Petrie|Auguste Mariette', 'Jean-François Champollion|Howard Carter|Flinders Petrie|Auguste Mariette'],
    ['Quel roi est associé au trésor découvert par Howard Carter en 1922 ?', 'Whose tomb treasure was discovered by Howard Carter in 1922?', 'Toutânkhamon|Ramsès III|Séthi Ier|Pépi II', 'Tutankhamun|Ramesses III|Seti I|Pepi II'],
    ['Quel dieu à tête de chacal est lié à l’embaumement ?', 'Which jackal-headed god is associated with embalming?', 'Anubis|Horus|Thot|Sobek', 'Anubis|Horus|Thoth|Sobek'],
    ['Quelle déesse est la sœur et épouse d’Osiris ?', 'Which goddess is Osiris’s sister and wife?', 'Isis|Hathor|Sekhmet|Maât', 'Isis|Hathor|Sekhmet|Ma’at'],
    ['Quel dieu est représenté avec une tête de faucon ?', 'Which god is represented with a falcon head?', 'Horus|Anubis|Khnoum|Sobek', 'Horus|Anubis|Khnum|Sobek'],
    ['Quel dieu du Nil est représenté avec une tête de crocodile ?', 'Which Nile god is depicted with a crocodile head?', 'Sobek|Thot|Ptah|Amon', 'Sobek|Thoth|Ptah|Amun'],
    ['Quel support d’écriture était fabriqué avec une plante du Nil ?', 'Which writing material was made from a Nile plant?', 'Papyrus|Parchemin|Vélin|Tablette de cire', 'Papyrus|Parchment|Vellum|Wax tablet'],
    ['Quelle ville était le centre du culte d’Amon au Nouvel Empire ?', 'Which city was a centre of Amun worship in the New Kingdom?', 'Thèbes|Alexandrie|Héliopolis|Bubastis', 'Thebes|Alexandria|Heliopolis|Bubastis'],
    ['Quel complexe religieux est lié à la ville de Louxor ?', 'Which temple complex is associated with Luxor?', 'Karnak|Abou Simbel|Philae|Edfou', 'Karnak|Abu Simbel|Philae|Edfu'],
    ['Quel pharaon fit bâtir les grands temples d’Abou Simbel ?', 'Which pharaoh built the great temples at Abu Simbel?', 'Ramsès II|Ramsès III|Amenhotep III|Snéfrou', 'Ramesses II|Ramesses III|Amenhotep III|Sneferu'],
    ['Quelle bataille de Ramsès II opposa l’Égypte aux Hittites ?', 'Which battle pitted Ramesses II’s Egypt against the Hittites?', 'Qadesh|Actium|Gaugamèles|Péluse', 'Kadesh|Actium|Gaugamela|Pelusium'],
    ['Quel royaume africain se trouvait au sud de l’Égypte ?', 'Which African kingdom lay south of Egypt?', 'Koush|Carthage|Axoum|Numidie', 'Kush|Carthage|Aksum|Numidia'],
    ['Quel souverain de la dynastie ptolémaïque fut la dernière reine d’Égypte ?', 'Which Ptolemaic ruler was Egypt’s last queen?', 'Cléopâtre VII|Bérénice II|Arsinoé II|Cléopâtre II', 'Cleopatra VII|Berenice II|Arsinoe II|Cleopatra II'],
  ],
  grece_antique: [
    ['Quelle cité grecque dominait la région de l’Attique ?', 'Which Greek city dominated Attica?', 'Athènes|Sparte|Corinthe|Thèbes', 'Athens|Sparta|Corinth|Thebes'],
    ['Quelle cité était réputée pour son éducation militaire ?', 'Which city-state was known for its military education?', 'Sparte|Athènes|Milet|Argos', 'Sparta|Athens|Miletus|Argos'],
    ['Quelle guerre opposa Athènes à Sparte au Ve siècle avant notre ère ?', 'Which war pitted Athens against Sparta in the 5th century BCE?', 'Guerre du Péloponnèse|Guerre de Troie|Guerre sacrée|Guerre de Lamia', 'Peloponnesian War|Trojan War|Sacred War|Lamian War'],
    ['Quel historien écrivit l’Histoire de la guerre du Péloponnèse ?', 'Which historian wrote History of the Peloponnesian War?', 'Thucydide|Hérodote|Xénophon|Polybe', 'Thucydides|Herodotus|Xenophon|Polybius'],
    ['Quel historien grec est l’auteur des Histoires sur les guerres médiques ?', 'Which Greek historian wrote The Histories about the Persian Wars?', 'Hérodote|Thucydide|Plutarque|Diodore', 'Herodotus|Thucydides|Plutarch|Diodorus'],
    ['Quel dirigeant athénien donna son nom au siècle d’or de la cité ?', 'Which Athenian leader gave his name to the city’s Golden Age?', 'Périclès|Solon|Dracon|Alcibiade', 'Pericles|Solon|Draco|Alcibiades'],
    ['Quel temple de l’Acropole était consacré à Athéna Parthénos ?', 'Which Acropolis temple was dedicated to Athena Parthenos?', 'Parthénon|Érechthéion|Héphaïstéion|Temple de Zeus', 'Parthenon|Erechtheion|Temple of Hephaestus|Temple of Zeus'],
    ['Quel sculpteur dirigea la décoration du Parthénon ?', 'Which sculptor supervised the Parthenon’s decoration?', 'Phidias|Praxitèle|Lysippe|Polyclète', 'Phidias|Praxiteles|Lysippos|Polykleitos'],
    ['Quel philosophe fut condamné à mort à Athènes en 399 avant notre ère ?', 'Which philosopher was sentenced to death in Athens in 399 BCE?', 'Socrate|Platon|Aristote|Épicure', 'Socrates|Plato|Aristotle|Epicurus'],
    ['Qui fonda l’Académie à Athènes ?', 'Who founded the Academy in Athens?', 'Platon|Aristote|Socrate|Zénon', 'Plato|Aristotle|Socrates|Zeno'],
    ['Qui fonda le Lycée à Athènes ?', 'Who founded the Lyceum in Athens?', 'Aristote|Platon|Épicure|Pythagore', 'Aristotle|Plato|Epicurus|Pythagoras'],
    ['Quel philosophe fonda le Jardin à Athènes ?', 'Which philosopher founded the Garden in Athens?', 'Épicure|Zénon|Diogène|Anaxagore', 'Epicurus|Zeno|Diogenes|Anaxagoras'],
    ['Quel savant grec est associé au principe de la poussée d’un fluide ?', 'Which Greek scientist is associated with the principle of buoyancy?', 'Archimède|Euclide|Hipparque|Démocrite', 'Archimedes|Euclid|Hipparchus|Democritus'],
    ['Quel mathématicien rédigea les Éléments ?', 'Which mathematician wrote Elements?', 'Euclide|Archimède|Pythagore|Ératosthène', 'Euclid|Archimedes|Pythagoras|Eratosthenes'],
    ['Quelle bataille navale de 480 avant notre ère opposa les Grecs aux Perses ?', 'Which naval battle in 480 BCE pitted Greeks against Persians?', 'Salamine|Marathon|Platées|Chéronée', 'Salamis|Marathon|Plataea|Chaeronea'],
    ['Quelle bataille de 490 avant notre ère opposa Athènes aux Perses ?', 'Which battle in 490 BCE pitted Athens against Persia?', 'Marathon|Salamine|Platées|Leuctres', 'Marathon|Salamis|Plataea|Leuctra'],
    ['Quel roi macédonien conquit l’Empire perse ?', 'Which Macedonian king conquered the Persian Empire?', 'Alexandre le Grand|Philippe II|Antigone Ier|Démétrios Ier', 'Alexander the Great|Philip II|Antigonus I|Demetrius I'],
    ['Quel père d’Alexandre le Grand fut roi de Macédoine ?', 'Which father of Alexander the Great ruled Macedon?', 'Philippe II|Amyntas III|Cassandre|Antigone II', 'Philip II|Amyntas III|Cassander|Antigonus II'],
    ['Quel sanctuaire grec était associé à la Pythie ?', 'Which Greek sanctuary was associated with the Pythia?', 'Delphes|Olympie|Éleusis|Délos', 'Delphi|Olympia|Eleusis|Delos'],
    ['Dans quelle cité les Jeux olympiques antiques avaient-ils lieu ?', 'At which ancient Greek site were the Olympic Games held?', 'Olympie|Delphes|Athènes|Sparte', 'Olympia|Delphi|Athens|Sparta'],
  ],
  rome_antique: [
    ['Quelle ville du nord de l’Italie fut la capitale impériale occidentale au Ve siècle ?', 'Which northern Italian city served as a western imperial capital in the 5th century?', 'Ravenne|Pompéi|Capoue|Pise', 'Ravenna|Pompeii|Capua|Pisa'],
    ['Quel général romain vainquit Vercingétorix à Alésia ?', 'Which Roman general defeated Vercingetorix at Alesia?', 'Jules César|Pompée|Scipion|Marius', 'Julius Caesar|Pompey|Scipio|Marius'],
    ['Quel empereur partagea la direction de l’Empire avec d’autres souverains dans la tétrarchie ?', 'Which emperor introduced the tetrarchy with other rulers?', 'Dioclétien|Auguste|Néron|Hadrien', 'Diocletian|Augustus|Nero|Hadrian'],
    ['Quel fleuve traverse la ville de Rome ?', 'Which river runs through Rome?', 'Tibre|Pô|Arno|Rubicon', 'Tiber|Po|Arno|Rubicon'],
    ['Quelle magistrature romaine comptait normalement deux titulaires élus chaque année sous la République ?', 'Which Roman magistracy normally had two annual officeholders during the Republic?', 'Consul|Censeur|Dictateur|Tribun de la plèbe', 'Consul|Censor|Dictator|Tribune of the plebs'],
    ['Quel organe politique conseillait les magistrats romains ?', 'Which political body advised Roman magistrates?', 'Sénat|Comices|Curie municipale|Collège des pontifes', 'Senate|Assemblies|Municipal council|College of Pontiffs'],
    ['Quelle charge protégeait les intérêts de la plèbe ?', 'Which office was created to defend plebeian interests?', 'Tribun de la plèbe|Censeur|Préteur|Édile', 'Tribune of the plebs|Censor|Praetor|Aedile'],
    ['Quel général franchit le Rubicon en 49 avant notre ère ?', 'Which general crossed the Rubicon in 49 BCE?', 'Jules César|Pompée|Crassus|Scipion', 'Julius Caesar|Pompey|Crassus|Scipio'],
    ['Quel général romain vainquit Hannibal à Zama ?', 'Which Roman general defeated Hannibal at Zama?', 'Scipion l’Africain|Jules César|Marius|Sylla', 'Scipio Africanus|Julius Caesar|Marius|Sulla'],
    ['Quel adversaire de Rome mena une armée avec des éléphants à travers les Alpes ?', 'Which enemy of Rome led an army with elephants across the Alps?', 'Hannibal|Pyrrhus|Mithridate|Vercingétorix', 'Hannibal|Pyrrhus|Mithridates|Vercingetorix'],
    ['Quel triumvirat réunissait César, Pompée et Crassus ?', 'Which triumvirate brought together Caesar, Pompey and Crassus?', 'Premier triumvirat|Second triumvirat|Décemvirat|Tétrarchie', 'First Triumvirate|Second Triumvirate|Decemvirate|Tetrarchy'],
    ['Quel homme devint le premier empereur romain après la fin de la République ?', 'Which man became Rome’s first emperor after the end of the Republic?', 'Auguste|Néron|Trajan|Vespasien', 'Augustus|Nero|Trajan|Vespasian'],
    ['Quelle bataille navale de 31 avant notre ère assura la victoire d’Octavien ?', 'Which naval battle in 31 BCE secured Octavian’s victory?', 'Actium|Zama|Salamine|Mylae', 'Actium|Zama|Salamis|Mylae'],
    ['Quel empereur ordonna la construction du mur romain dans le nord de la Bretagne ?', 'Which emperor ordered a wall built in northern Britain?', 'Hadrien|Trajan|Auguste|Tibère', 'Hadrian|Trajan|Augustus|Tiberius'],
    ['Quel empereur inaugura le Colisée en 80 de notre ère ?', 'Which emperor inaugurated the Colosseum in 80 CE?', 'Titus|Vespasien|Domitien|Néron', 'Titus|Vespasian|Domitian|Nero'],
    ['Sous quel empereur l’Empire romain atteignit-il sa plus grande extension ?', 'Under which emperor did the Roman Empire reach its greatest extent?', 'Trajan|Auguste|Hadrien|Constantin', 'Trajan|Augustus|Hadrian|Constantine'],
    ['Quel empereur fit de Constantinople sa nouvelle capitale ?', 'Which emperor established Constantinople as a new imperial capital?', 'Constantin Ier|Théodose Ier|Dioclétien|Justinien Ier', 'Constantine I|Theodosius I|Diocletian|Justinian I'],
    ['Quel édit de 313 accorda la tolérance aux chrétiens dans l’Empire romain ?', 'Which 313 CE edict granted toleration to Christians in the Roman Empire?', 'Édit de Milan|Édit de Thessalonique|Édit de Caracalla|Édit de Nantes', 'Edict of Milan|Edict of Thessalonica|Edict of Caracalla|Edict of Nantes'],
    ['Quel empereur rendit le christianisme nicéen religion officielle en 380 ?', 'Which emperor made Nicene Christianity the official imperial religion in 380?', 'Théodose Ier|Constantin Ier|Julien|Dioclétien', 'Theodosius I|Constantine I|Julian|Diocletian'],
    ['Quelle voie romaine reliait Rome au sud de l’Italie ?', 'Which Roman road connected Rome to southern Italy?', 'Via Appia|Via Flaminia|Via Aurelia|Via Egnatia', 'Via Appia|Via Flaminia|Via Aurelia|Via Egnatia'],
    ['Quel bâtiment romain accueillait les courses de chars ?', 'Which Roman building hosted chariot races?', 'Circus Maximus|Panthéon|Colisée|Curie', 'Circus Maximus|Pantheon|Colosseum|Curia'],
    ['Quel bâtiment de Rome est connu pour son grand dôme à oculus ?', 'Which Roman building is known for its dome with an oculus?', 'Panthéon|Colisée|Forum de Trajan|Curie Julia', 'Pantheon|Colosseum|Trajan’s Forum|Curia Julia'],
    ['Quelle ville fut ensevelie par l’éruption du Vésuve en 79 ?', 'Which city was buried by the eruption of Vesuvius in 79 CE?', 'Pompéi|Ostie|Ravenne|Brindisi', 'Pompeii|Ostia|Ravenna|Brindisi'],
  ],
};
for (const [key, entries] of Object.entries(rows)) {
  const frPath = `backend/data/${key}.json`, enPath = `backend/data/new-topic-en/${key}.json`;
  const fr = JSON.parse(fs.readFileSync(frPath, 'utf8'));
  const en = JSON.parse(fs.readFileSync(enPath, 'utf8'));
  if (fr.length !== en.length) throw Error(`Unpaired source: ${key}`);
  const prompts = new Set(fr.map(q => q.text.toLowerCase()));
  for (const [text, english, answers, translated] of entries) {
    if (prompts.has(text.toLowerCase())) continue;
    const a = answers.split('|'), b = translated.split('|');
    if (a.length !== 4 || b.length !== 4 || new Set(a).size !== 4 || new Set(b).size !== 4) throw Error(`Invalid choices: ${key}`);
    fr.push({ text, answers: a, correct: 0, difficulty: 'difficile' });
    en.push({ text: english, answers: b });
    prompts.add(text.toLowerCase());
  }
  fs.writeFileSync(frPath, JSON.stringify(fr, null, 2) + '\n');
  fs.writeFileSync(enPath, JSON.stringify(en, null, 2) + '\n');
  console.log(key, fr.length, en.length);
}
