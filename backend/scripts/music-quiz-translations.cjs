// These authored templates ask for original album/song titles. Translating a
// French title literally changes the work's name (e.g. Comme prévu/As planned).
// Topic membership and exact prompt templates provide identity evidence;
// capitalization alone never does.
const musicTopics = new Set([
  'music', 'rap_fr', 'kpop', 'k_pop_groupes_feminins', 'k_pop_groupes_masculins', 'bts', 'blackpink',
  'afrobeats', 'latin_pop_reggaeton', 'rap_us_legendes', 'r_b', 'variete_francaise',
  'chanson_francaise_classique', 'rock_francais', 'rock_legendes_anglo_us', 'metal', 'pop_rock_2000s',
  'electro_edm', 'house_techno', 'reggae_dancehall', 'jazz_legendes', 'compositeurs_classiques',
  'eurovision', 'festivals_de_musique', 'clips_iconiques', 'duos_collabs_celebres',
  'bandes_originales_de_films', 'comedies_musicales', 'girl_groups_boys_bands_2000s_2010s',
  'musique_annees_80', 'k_pop_rookies_2025_26', 'pop_us_montante', 'chappell_roan_pop_alternative',
  'rap_us_nouvelle_generation', 'drill_fr_uk', 'musique_annees_90', 'musique_annees_2010',
  'sons_viraux_tiktok', 'nouvelle_scene_rap_fr', 'musique_stars', 'booba', 'jul', 'pnl', 'ninho',
  'sch', 'damso', 'orelsan', 'gims', 'aya_nakamura', 'nekfeu', 'gazo', 'tiakola', 'lomepal', 'soprano',
  'drake', 'eminem', 'kanye_west', 'travis_scott', 'the_weeknd', 'rihanna', 'beyonce', 'taylor_swift',
  'michael_jackson', 'dua_lipa', 'billie_eilish', 'country_music', 'punk_grunge', 'musique_arabe_rai',
  'ariana_grande', 'bad_bunny', 'bruno_mars', 'rappeurs_uk', 'ed_sheeran', 'post_malone',
  'kendrick_lamar', 'j_cole', 'vald', 'laylow', 'plk', 'hamza', 'stromae', 'sdm', 'freeze_corleone',
  'werenoi', 'niska',
]);

function reviewedMusicQuestions(corpus) {
  const questions = {};
  for (const topic of corpus.topics) {
    if (!musicTopics.has(topic.key)) continue;
    for (const row of topic.questions) {
      const { source: q } = row;
      let text;
      const album = q.text.match(/^Sur quel album figure (?:le titre |le single )?«\s*([^»]+?)\s*»\s*\?$/u);
      const opener = q.text.match(/^Quel titre ouvre l'album «\s*([^»]+?)\s*»\s*\?$/u);
      const performer = q.text.match(/^Quel titre (solo )?est interprété par (.+?)\s*\?$/u);
      const legacyAlbum = topic.key === 'musique_annees_2010' && q.text.match(/^Sur quel album figure ([^«»"']+?)\s*\?$/u);
      const legacyOpener = topic.key === 'damso' && q.text.match(/^Quel titre ouvre l'album (Ipséité|Batterie faible)\s*\?$/u);
      const asciiAlbum = q.text.match(/^Sur quel album figure le titre '([^']+)'\s*\?$/u);
      if (album) text = `Which album features “${album[1]}”?`;
      else if (opener) text = `Which track opens the album “${opener[1]}”?`;
      else if (performer) text = `Which ${performer[1] ? 'solo ' : ''}song is performed by ${performer[2].replace(/^le groupe /u, 'the band ')}?`;
      else if (legacyAlbum || asciiAlbum) text = `Which album features “${(legacyAlbum || asciiAlbum)[1]}”?`;
      else if (legacyOpener) text = `Which track opens the album “${legacyOpener[1]}”?`;
      if (text) questions[row.fingerprint] = {
        text, answers: Object.fromEntries(q.answers.map(title => [title, title])),
      };
    }
  }
  return questions;
}

module.exports = { reviewedMusicQuestions };
