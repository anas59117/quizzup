import { PlaySheet } from './PlaySheet';
import React, { useState, useEffect, useCallback, useRef, useId, memo } from 'react';
import { useI18n } from './i18n';
import { getTopicCover } from './topicCovers';
import catalogueExpansion from './catalogueExpansion.json';
import releaseExcludedTopics from './releaseExcludedTopics.json';
const releaseExcludedTopicKeys = new Set(releaseExcludedTopics);
import topicPopularity from './topicPopularity.json';
import { FREE_AVATAR_IDS, PlayerAvatar } from './PlayerAvatar';
import { BrandLogo, BrandMark } from './Brand';
import { LeaveGameButton } from './LeaveGame';


export const Icon = memo(function Icon({ name, size = 20, className = '' }) {
  const paths = {
    home: <><path d="M3.5 10.5 12 3l8.5 7.5"/><path d="M5.5 9.8V21h13V9.8"/><path d="M9.5 21v-6h5v6"/></>,
    feed: <><path d="M5 5h14"/><path d="M5 12h14"/><path d="M5 19h10"/><circle cx="3" cy="5" r=".7" fill="currentColor" stroke="none"/><circle cx="3" cy="12" r=".7" fill="currentColor" stroke="none"/><circle cx="3" cy="19" r=".7" fill="currentColor" stroke="none"/></>,
    themes: <><rect x="4" y="4" width="6" height="6" rx="1.4"/><rect x="14" y="4" width="6" height="6" rx="1.4"/><rect x="4" y="14" width="6" height="6" rx="1.4"/><rect x="14" y="14" width="6" height="6" rx="1.4"/></>,
    profile: <><circle cx="12" cy="8" r="3.2"/><path d="M5.5 20c.8-4 3-6 6.5-6s5.7 2 6.5 6"/></>,
    bolt: <path d="m13.5 2-8 11H11l-.5 9 8-12H13l.5-8Z"/>,
    search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4 4"/></>,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="M16 9.5c1.3 1.3 1.3 3.7 0 5"/><path d="M18.5 7c2.7 2.7 2.7 7.3 0 10"/></>,
    mute: <><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="m17 10 4 4"/><path d="m21 10-4 4"/></>,
    sun: <><circle cx="12" cy="12" r="3.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
    moon: <path d="M20 15.5A8 8 0 0 1 8.5 4 8 8 0 1 0 20 15.5Z"/>,
    arrow: <><path d="M5 12h14"/><path d="m14 7 5 5-5 5"/></>,
    users: <><circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.5"/><path d="M3.5 20c.6-3.7 2.4-5.5 5.5-5.5s4.9 1.8 5.5 5.5"/><path d="M14 15.5c2.9-.7 5.1.8 6 4.5"/></>,
    key: <><circle cx="8.5" cy="12.5" r="4.5"/><path d="m12 10 8-8"/><path d="m16 6 2 2"/><path d="m18 4 2 2"/></>,
    check: <path d="m5 12.5 4 4L19 6.5"/>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 10v6"/><circle cx="12" cy="7" r=".8" fill="currentColor" stroke="none"/></>,
    close: <><path d="m7 7 10 10"/><path d="m17 7-10 10"/></>,
    trophy: <><path d="M8 4h8v4c0 4-1.8 6-4 6s-4-2-4-6V4Z"/><path d="M8 6H4v1c0 3 1.5 5 4 5"/><path d="M16 6h4v1c0 3-1.5 5-4 5"/><path d="M12 14v4"/><path d="M8.5 21h7"/><path d="M10 18h4"/></>,
    shop: <><path d="M4 8.5h16l-1 11H5l-1-11Z"/><path d="M8.5 9V6a3.5 3.5 0 0 1 7 0v3"/><path d="M9 14h6"/></>,
    coin: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6"/><path d="m10 12 1.4 1.4L14.5 10"/></>,
    edit: <><path d="m4 20 4.2-1 10.7-10.7-3.2-3.2L5 15.8 4 20Z"/><path d="m13.8 7 3.2 3.2"/></>,
    chat: <><path d="M5 5h14v10H9l-4 4V5Z"/><path d="M8 9h8"/><path d="M8 12h5"/></>,
    send: <><path d="m3 11 17-7-7 17-2.6-7.4L3 11Z"/><path d="m10.4 13.6 4.4-4.4"/></>,
    football: <><circle cx="12" cy="12" r="9"/><path d="m12 7 4.8 3.5-1.8 5.6H9l-1.8-5.6L12 7Zm0 0V3m4.8 7.5 3.7-1.2M15 16l2.4 3.3M9 16l-2.4 3.3m.6-8.8L3.5 9.3"/></>,
    cinema: <><rect x="3" y="7" width="18" height="14" rx="2"/><path d="m3 7 17-4 1 4M7 4l3 3m4-5 3 4M3 12h18"/></>,
    television: <><rect x="3" y="7" width="18" height="13" rx="3"/><path d="m8 3 4 4 4-4m-6 7 5 3-5 3v-6Z"/></>,
    music: <><path d="M9 17V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/></>,
    orbit: <><circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="11" ry="5" transform="rotate(-35 12 12)"/><path d="m16 3 .5 2 2 .5-2 .5-.5 2-.5-2-2-.5 2-.5.5-2Z"/></>,
    book: <><path d="M12 5C9 3 5 3 2 4v16c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1v16"/><path d="M5 8h3M5 12h3m8-4h3m-3 4h3"/></>,
    gamepad: <><path d="M7 7h10c3 0 4 3 5 10 .2 2-2 3-3 1l-3-3H8l-3 3c-1 2-3.2 1-3-1C3 10 4 7 7 7Z"/><path d="M7 9v5m-2.5-2.5h5"/><circle cx="16" cy="10" r=".8"/><circle cx="19" cy="13" r=".8"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6.5h14M5 17.5h14"/></>,
    heart: <path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>,
    share: <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.6l6.8-4M8.6 13.4l6.8 4"/></>,
  };
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.bolt}
    </svg>
  );
});

export const CATEGORIES = [
  { key: 'movies', label: 'Films', icon: '\u{1F3AC}', grad: 'g1', tag: '\u{1F525}', desc: 'Blockbusters & classiques', family: 'cinema' },
  { key: 'music', label: 'Musique', icon: '\u{1F3B5}', grad: 'g2', desc: 'Artistes, albums & paroles', family: 'music' },
  { key: 'sports', label: 'Sports', icon: '⚽', grad: 'g3', desc: 'Équipes & champions', family: 'sport' },
  { key: 'geography', label: 'Géographie', icon: '\u{1F30D}', grad: 'g4', desc: 'Capitales & monuments', family: 'culture' },
  { key: 'gaming', label: 'Jeux vidéo', icon: '\u{1F3AE}', grad: 'g5', desc: 'Consoles & univers', family: 'gaming' },
  { key: 'science', label: 'Sciences', icon: '\u{1F9EC}', grad: 'g6', tag: '✨', desc: 'Espace, biologie & physique', family: 'culture' },
  { key: 'rap_fr', label: 'Rap Français', icon: '\u{1F3A4}', grad: 'g7', tag: '\u{1F525}', desc: 'PNL, Booba, Jul & co.', family: 'music', cover: '/images/players/booba.jpg' },
  { key: 'foot_fr', label: 'Foot Français', icon: '⚽', grad: 'g8', desc: 'Ligue 1, Bleus & légendes', family: 'football', cover: '/images/covers/foot_fr.jpg' },
  { key: 'cinema_fr', label: 'Cinéma Français', icon: '\u{1F3AD}', grad: 'g9', desc: 'Films, séries & acteurs', family: 'cinema' },
  { key: 'culture_fr', label: 'Culture Générale FR', icon: '\u{1F1EB}\u{1F1F7}', grad: 'g10', desc: 'Histoire, géo & traditions', family: 'culture' },
  { key: 'premier_league', label: 'Premier League', icon: '\u{1F981}', grad: 'g11', tag: '\u{1F4F8}', desc: 'Devine le joueur anglais', family: 'football' },
  { key: 'la_liga', label: 'La Liga', icon: '\u{1F402}', grad: 'g12', tag: '\u{1F4F8}', desc: 'Devine le joueur espagnol', family: 'football', cover: '/images/covers/la_liga.jpg' },
  { key: 'bundesliga', label: 'Bundesliga', icon: '\u{1F985}', grad: 'g25', tag: '\u{1F4F8}', desc: 'Devine le joueur allemand', family: 'football', cover: '/images/covers/bundesliga.jpg' },
  { key: 'serie_a', label: 'Serie A', icon: '\u{1F462}', grad: 'g26', tag: '\u{1F4F8}', desc: 'Devine le joueur italien', family: 'football' },
  { key: 'ligue_1', label: 'Ligue 1', icon: '\u{1F413}', grad: 'g27', tag: '\u{1F4F8}', desc: 'Devine le joueur français', family: 'football' },
  { key: 'bollywood', label: 'Bollywood', icon: '\u{1F1EE}\u{1F1F3}', grad: 'g28', tag: '\u{1F4F8}', desc: 'Devine la star indienne', family: 'cinema', cover: '/images/players/shahrukh_khan.jpg' },
  { key: 'actors', label: 'Acteurs', icon: '⭐', grad: 'g29', tag: '\u{1F4F8}', desc: 'Devine les stars du cinéma', family: 'cinema', cover: '/images/players/brad_pitt.jpg' },
  // `logo` (path under /images/logos/) shows the real brand mark once
  // provided; until then the emoji `icon` is the fallback.
  { key: 'netflix', label: 'Netflix', icon: '\u{1F3AC}', logo: null, grad: 'g13', desc: 'Séries & films Netflix', family: 'series' },
  { key: 'got', label: 'Game of Thrones', icon: '\u{1F409}', logo: null, grad: 'g14', desc: 'Le Trône de Fer', family: 'sagas' },
  { key: 'harry_potter', label: 'Harry Potter', icon: '\u{1FA84}', grad: 'g15', desc: 'Poudlard & sorcellerie', family: 'sagas' },
  { key: 'marvel', label: 'Marvel', icon: '\u{1F9B8}', grad: 'g16', desc: 'Avengers & super-héros', family: 'sagas' },
  { key: 'spider_man', label: 'Spider-Man', icon: '\u{1F577}\u{FE0F}', grad: 'g16', desc: 'Peter Parker, le Spider-Verse & ses ennemis', family: 'sagas' },
  { key: 'batman', label: 'Batman', icon: '\u{1F987}', grad: 'g130', desc: 'Gotham, alliés & ennemis', family: 'sagas' },
  { key: 'star_wars', label: 'Star Wars', icon: '\u{2694}\u{FE0F}', grad: 'g17', desc: 'Jedi, Sith & la Force', family: 'sagas' },
  { key: 'disney', label: 'Classiques Disney', icon: '\u{1F3F0}', grad: 'g18', desc: 'Contes animés cultes', family: 'cinema' },
  { key: 'pokemon', label: 'Pokémon', icon: '\u{26A1}', grad: 'g19', desc: 'Dresseurs & Pokéballs', family: 'gaming' },
  { key: 'f1', label: 'Formule 1', icon: '\u{1F3CE}\u{FE0F}', grad: 'g20', desc: 'Écuries & champions', family: 'sport' },
  { key: 'nba', label: 'Basket NBA', icon: '\u{1F3C0}', grad: 'g21', desc: 'Légendes du parquet', family: 'sport' },
  { key: 'tv_shows', label: 'Séries Cultes', icon: '\u{1F4FA}', grad: 'g22', desc: 'Friends, House & co.', family: 'series' },
  { key: 'histoire_fr', label: 'Histoire de France', icon: '\u{269C}\u{FE0F}', grad: 'g23', desc: 'Rois, guerres & dates', family: 'culture' },
  { key: 'retro_games', label: 'Jeux Vidéo Rétro', icon: '\u{1F47E}', grad: 'g24', desc: 'Mario, Sonic & arcade', family: 'gaming' },
  { key: 'seconde_guerre_mondiale', label: 'Seconde Guerre Mondiale', icon: '\u{2694}\u{FE0F}', grad: 'g31', desc: 'Dates, batailles & figures clés', family: 'culture' },
  { key: 'espace_astronomie', label: 'Espace & Astronomie', icon: '\u{1F680}', grad: 'g32', desc: 'Planètes, missions & étoiles', family: 'culture' },
  { key: 'corps_humain', label: 'Corps Humain', icon: '\u{1FAC0}', grad: 'g33', desc: 'Anatomie & physiologie', family: 'culture' },
  { key: 'ligue_champions', label: 'Ligue des Champions', icon: '\u{1F3C6}', grad: 'g34', desc: 'Finales, légendes & records', family: 'football' },
  { key: 'coupe_du_monde_histoire', label: 'Coupe du Monde (Histoire)', icon: '\u{1F30D}', grad: 'g35', desc: 'Vainqueurs & moments cultes', family: 'football' },
  { key: 'tour_de_france', label: 'Tour de France', icon: '\u{1F6B4}', grad: 'g36', desc: 'Maillots, cols & champions', family: 'sport' },
  { key: 'jo_ete_histoire', label: "JO d'Été (Histoire)", icon: '\u{1F947}', grad: 'g37', desc: 'Villes hôtes & exploits', family: 'sport' },
  { key: 'can_foot_africain', label: 'CAN (Foot Africain)', icon: '\u{1F30D}', grad: 'g38', desc: 'Palmarès & légendes africaines', family: 'football' },
  { key: 'copa_america', label: 'Copa América', icon: '\u{1F3C6}', grad: 'g39', desc: 'Argentine, Brésil & Uruguay', family: 'football' },
  { key: 'legendes_foot_allemand_anglais_italien', label: 'Légendes Foot ALL/ANG/ITA', icon: '\u{2B50}', grad: 'g40', desc: 'Beckenbauer, Best & Baggio', family: 'football' },
  { key: 'eredivisie', label: 'Eredivisie', icon: '\u{1F1F3}\u{1F1F1}', grad: 'g41', desc: 'Ajax, PSV & Feyenoord', family: 'football' },
  { key: 'tennis', label: 'Tennis', icon: '\u{1F3BE}', grad: 'g42', tag: '\u{1F4F8}', desc: 'Devine la légende du tennis', family: 'sport', cover: '/images/quizphotos/tennis/rafael_nadal.jpg' },
  { key: 'basketball', label: 'Basketteurs en photo', icon: '\u{1F3C0}', grad: 'g43', tag: '\u{1F4F8}', desc: 'Devine la légende du basket', family: 'sport', cover: '/images/quizphotos/basketball/michael_jordan.jpg' },
  { key: 'rugby', label: 'Rugby', icon: '\u{1F3C9}', grad: 'g44', tag: '\u{1F4F8}', desc: 'Devine la légende du rugby', family: 'sport', cover: '/images/quizphotos/rugby/antoine_dupont.jpg' },
  { key: 'boxe', label: 'Boxeurs en photo', icon: '\u{1F94A}', grad: 'g45', tag: '\u{1F4F8}', desc: 'Devine le champion de boxe', family: 'sport', cover: '/images/quizphotos/boxe/mohamed_ali.jpg' },
  { key: 'athletisme', label: 'Athlétisme', icon: '\u{1F3C3}', grad: 'g46', tag: '\u{1F4F8}', desc: "Devine la légende de l'athlé", family: 'sport', cover: '/images/quizphotos/athletisme/usain_bolt.jpg' },
  { key: 'science_stars', label: 'Savants Célèbres', icon: '\u{1F52C}', grad: 'g47', tag: '\u{1F4F8}', desc: 'Devine le grand scientifique', family: 'culture', cover: '/images/quizphotos/science/leonard_de_vinci.webp' },
  { key: 'humour', label: 'Humour', icon: '\u{1F602}', grad: 'g48', tag: '\u{1F4F8}', desc: 'Devine la légende comique', family: 'culture', cover: '/images/quizphotos/humour/charlie_chaplin.jpg' },
  { key: 'mode', label: 'Mode', icon: '\u{1F483}', grad: 'g49', tag: '\u{1F4F8}', desc: "Devine l'icône de mode", family: 'culture', cover: '/images/quizphotos/mode/marilyn_monroe.jpg' },
  { key: 'kpop', label: 'K-pop', icon: '\u{1F1F0}\u{1F1F7}', grad: 'g50', tag: '\u{1F4F8}', desc: 'Devine la star ou le groupe K-pop', family: 'music', cover: '/images/quizphotos/kpop/rm.jpg' },
  { key: 'series_ado_romance', label: 'Séries Ado & Romance', icon: '\u{1F495}', grad: 'g51', tag: '\u{1F4F8}', desc: "Devine l'acteur de ta série préférée", family: 'series', cover: '/images/quizphotos/series_ado_romance/zendaya.jpg' },
  { key: 'drapeaux', label: 'Drapeaux', icon: '\u{1F6A9}', grad: 'g52', desc: 'Devine le pays', family: 'culture' },
  { key: 'liga_portugal', label: 'Liga Portugal', icon: '\u{1F1F5}\u{1F1F9}', grad: 'g53', desc: 'Benfica, Porto & Sporting', family: 'football' },
  { key: 'mls', label: 'MLS', icon: '\u{1F1FA}\u{1F1F8}', grad: 'g54', desc: 'Foot US, expansion & stars', family: 'football' },
  { key: 'tennis_atp', label: 'Tennis ATP', icon: '\u{1F3BE}', grad: 'g55', desc: 'Grand Chelem & légendes', family: 'sport' },
  { key: 'tennis_wta', label: 'Tennis WTA', icon: '\u{1F3BE}', grad: 'g56', desc: 'Championnes & records', family: 'sport' },
  { key: 'roland_garros', label: 'Roland-Garros', icon: '\u{1F3BE}', grad: 'g57', desc: 'Terre battue & finales cultes', family: 'sport' },
  { key: 'wimbledon', label: 'Wimbledon', icon: '\u{1F3BE}', grad: 'g58', desc: 'Gazon, tradition & champions', family: 'sport' },
  { key: 'rugby_top_14', label: 'Rugby Top 14', icon: '\u{1F3C9}', grad: 'g59', desc: 'Clubs & champions de France', family: 'sport' },
  { key: 'mma_ufc', label: 'MMA/UFC', icon: '\u{1F94B}', grad: 'g60', desc: 'Octogone & champions', family: 'sport' },
  { key: 'legendes_du_cyclisme', label: 'Légendes du cyclisme', icon: '\u{1F6B4}', grad: 'g61', desc: 'Merckx, Hinault & co.', family: 'sport' },
  { key: 'natation_olympique', label: 'Natation olympique', icon: '\u{1F3CA}', grad: 'g62', desc: 'Records & champions du bassin', family: 'sport' },
  { key: 'jo_d_hiver_histoire', label: "JO d'hiver (histoire)", icon: '\u{2603}\u{FE0F}', grad: 'g63', desc: 'Villes hôtes & légendes de la neige', family: 'sport' },
  { key: 'volleyball', label: 'Volleyball', icon: '\u{1F3D0}', grad: 'g64', desc: 'Filet, smashs & champions', family: 'sport' },
  { key: 'ski_alpin', label: 'Ski alpin', icon: '\u{26F7}\u{FE0F}', grad: 'g65', desc: 'Slalom, descente & légendes', family: 'sport' },
  { key: 'sports_d_hiver', label: "Sports d'hiver", icon: '\u{1F94C}', grad: 'g66', desc: 'Biathlon, bobsleigh & patinage', family: 'sport' },
  { key: 'golf', label: 'Golf', icon: '\u{26F3}', grad: 'g67', desc: 'Majeurs & légendes du green', family: 'sport' },
  { key: 'nhl', label: 'NHL', icon: '\u{1F3D2}', grad: 'g68', desc: 'Coupe Stanley & légendes', family: 'sport' },
  { key: 'baseball_mlb', label: 'Baseball MLB', icon: '\u{26BE}', grad: 'g69', desc: 'World Series & légendes', family: 'sport' },
  { key: 'motogp', label: 'MotoGP', icon: '\u{1F3CD}\u{FE0F}', grad: 'g70', desc: 'Champions & circuits mythiques', family: 'sport' },
  { key: 'rallye_wrc', label: 'Rallye WRC', icon: '\u{1F3CE}\u{FE0F}', grad: 'g71', desc: 'Monte-Carlo, Safari & champions', family: 'sport' },
  { key: 'paris_saint_germain', label: 'Paris Saint-Germain', icon: '\u{1F534}', grad: 'g72', tag: '\u{1F525}', desc: 'Parc des Princes & légendes', family: 'football' },
  { key: 'real_madrid', label: 'Real Madrid', icon: '\u{26AA}', grad: 'g73', tag: '\u{1F525}', desc: 'Bernabéu & Ligue des Champions', family: 'football' },
  { key: 'lionel_messi', label: 'Lionel Messi', icon: '\u{1F410}', grad: 'g74', tag: '\u{1F525}', desc: 'La Pulga, Ballons d’Or & Mondial', family: 'football' },
  { key: 'cristiano_ronaldo', label: 'Cristiano Ronaldo', icon: '\u{1F410}', grad: 'g75', tag: '\u{1F525}', desc: 'CR7, buts & records', family: 'football' },
  { key: 'fortnite', label: 'Fortnite', icon: '\u{1FA82}', grad: 'g76', tag: '\u{1F525}', desc: 'Battle Royale, objets & personnages', family: 'gaming' },
  { key: 'minecraft', label: 'Minecraft', icon: '\u{26CF}\u{FE0F}', grad: 'g77', tag: '\u{1F525}', desc: 'Blocs, créatures & dimensions', family: 'gaming' },
  { key: 'gta', label: 'GTA', icon: '\u{1F698}', grad: 'g78', tag: '\u{1F525}', desc: 'Villes, personnages & missions', family: 'gaming' },
  { key: 'league_of_legends', label: 'League of Legends', icon: '\u{2694}\u{FE0F}', grad: 'g79', tag: '\u{1F525}', desc: 'Champions, rôles & Runeterra', family: 'gaming' },
  { key: 'valorant', label: 'VALORANT', icon: '\u{1F3AF}', grad: 'g80', tag: '\u{1F525}', desc: 'Agents, armes & cartes', family: 'gaming' },
  { key: 'roblox', label: 'Roblox', icon: '\u{1F9F1}', grad: 'g81', tag: '\u{1F525}', desc: 'Expériences, création & avatars', family: 'gaming' },
  { key: 'call_of_duty', label: 'Call of Duty', icon: '\u{1F396}\u{FE0F}', grad: 'g82', tag: '\u{1F525}', desc: 'Campagnes, Zombies & Warzone', family: 'gaming' },
  { key: 'genshin_impact', label: 'Genshin Impact', icon: '\u{2728}', grad: 'g83', tag: '\u{1F525}', desc: 'Teyvat, personnages & éléments', family: 'gaming' },
  { key: 'zelda', label: 'Zelda', icon: '\u{1F6E1}\u{FE0F}', grad: 'g84', tag: '\u{1F525}', desc: 'Hyrule, donjons & légendes', family: 'gaming' },
  { key: 'univers_mario', label: 'Univers Mario', icon: '\u{1F344}', grad: 'g85', tag: '\u{1F525}', desc: 'Royaumes, bonus & personnages', family: 'gaming' },
  { key: 'rugby_coupe_du_monde', label: 'Rugby Coupe du Monde', icon: '\u{1F3C9}', grad: 'g86', desc: 'Trophée Webb Ellis & grandes finales', family: 'sport' },
  { key: 'xv_de_france', label: 'XV de France', icon: '\u{1F413}', grad: 'g87', desc: 'Les Bleus, Tournoi & légendes', family: 'sport' },
  { key: 'boxe_champions', label: 'Boxe : champions & combats', icon: '\u{1F94A}', grad: 'g88', desc: 'Ceintures, combats & champions', family: 'sport' },
  { key: 'handball', label: 'Handball', icon: '\u{1F93E}', grad: 'g89', desc: 'Règles, sélections & grands titres', family: 'sport' },
  { key: 'nfl', label: 'NFL', icon: '\u{1F3C8}', grad: 'g90', desc: 'Super Bowl, franchises & légendes', family: 'sport' },
  { key: 'gymnastique', label: 'Gymnastique', icon: '\u{1F938}', grad: 'g91', desc: 'Agrès, figures & champions', family: 'sport' },
  { key: 'patinage_artistique', label: 'Patinage artistique', icon: '\u{26F8}\u{FE0F}', grad: 'g92', desc: 'Sauts, glace & champions', family: 'sport' },
  { key: 'sports_extremes', label: 'Sports extrêmes', icon: '\u{1FA82}', grad: 'g93', desc: 'Glisse, hauteur & adrénaline', family: 'sport' },
  { key: 'femmes_du_sport', label: 'Femmes du sport', icon: '\u{1F3C5}', grad: 'g94', desc: 'Championnes & exploits historiques', family: 'sport' },
  { key: 'jeunes_talents_du_sport', label: 'Jeunes talents du sport', icon: '\u{1F31F}', grad: 'g95', desc: 'Records précoces & révélations', family: 'sport' },
  { key: 'legendes_du_sport_francais', label: 'Légendes du sport français', icon: '\u{1F1EB}\u{1F1F7}', grad: 'g96', desc: 'Champions, records & exploits', family: 'sport' },
  { key: 'padel', label: 'Padel', icon: '\u{1F3BE}', grad: 'g97', desc: 'Règles, coups & champions', family: 'sport' },
  { key: 'beach_volley', label: 'Beach-volley', icon: '\u{1F3D0}', grad: 'g98', desc: 'Sable, règles & légendes', family: 'sport' },
  { key: 'k_pop_groupes_feminins', label: 'K-pop groupes féminins', icon: '\u{1F3A4}', grad: 'g99', desc: 'Groupes, débuts & fandoms', family: 'music' },
  { key: 'k_pop_groupes_masculins', label: 'K-pop groupes masculins', icon: '\u{1F3B6}', grad: 'g100', desc: 'Groupes, débuts & fandoms', family: 'music' },
  { key: 'bts', label: 'BTS', icon: '\u{1F49C}', grad: 'g101', tag: '\u{1F525}', desc: 'Membres, albums & chansons', family: 'music' },
  { key: 'blackpink', label: 'BLACKPINK', icon: '\u{1F5A4}', grad: 'g102', tag: '\u{1F525}', desc: 'Membres, albums & performances', family: 'music' },
  { key: 'afrobeats', label: 'Afrobeats', icon: '\u{1F30D}', grad: 'g103', desc: 'Artistes, albums & grands titres', family: 'music' },
  { key: 'latin_pop_reggaeton', label: 'Latin pop & reggaeton', icon: '\u{1F525}', grad: 'g104', desc: 'Hits, artistes & rythmes latinos', family: 'music' },
  { key: 'rap_us_legendes', label: 'Rap US légendes', icon: '\u{1F399}\u{FE0F}', grad: 'g105', desc: 'Albums, labels & classiques', family: 'music' },
  { key: 'r_b', label: 'R&B', icon: '\u{1F399}\u{FE0F}', grad: 'g106', desc: 'Voix, albums & grands classiques', family: 'music' },
  { key: 'variete_francaise', label: 'Variété française', icon: '\u{1F1EB}\u{1F1F7}', grad: 'g107', desc: 'Interprètes, albums & chansons', family: 'music' },
  { key: 'chanson_francaise_classique', label: 'Chanson française classique', icon: '\u{1F3BC}', grad: 'g108', desc: 'Piaf, Brel, Brassens & légendes', family: 'music' },
  { key: 'rock_francais', label: 'Rock français', icon: '\u{1F3B8}', grad: 'g109', desc: 'Groupes, albums & hymnes', family: 'music' },
  { key: 'rock_legendes_anglo_us', label: 'Rock légendes anglo-US', icon: '\u{1F918}', grad: 'g110', desc: 'Groupes cultes, albums & riffs', family: 'music' },
  { key: 'metal', label: 'Metal', icon: '\u{1F918}', grad: 'g111', desc: 'Groupes, albums & hymnes puissants', family: 'music' },
  { key: 'pop_rock_2000s', label: 'Pop rock 2000s', icon: '\u{1F3B8}', grad: 'g112', desc: 'Groupes, albums & tubes des années 2000', family: 'music' },
  { key: 'electro_edm', label: 'Electro/EDM', icon: '\u{1F39B}\u{FE0F}', grad: 'g113', desc: 'DJs, albums & classiques électroniques', family: 'music' },
  { key: 'house_techno', label: 'House & techno', icon: '\u{1F39A}\u{FE0F}', grad: 'g114', desc: 'Pionniers, clubs, labels & titres', family: 'music' },
  { key: 'reggae_dancehall', label: 'Reggae & dancehall', icon: '\u{1F1EF}\u{1F1F2}', grad: 'g115', desc: 'Artistes, albums & classiques jamaïcains', family: 'music' },
  { key: 'jazz_legendes', label: 'Jazz légendes', icon: '\u{1F3B7}', grad: 'g116', desc: 'Artistes, instruments & standards', family: 'music' },
  { key: 'compositeurs_classiques', label: 'Compositeurs classiques', icon: '\u{1F3BC}', grad: 'g117', desc: 'Époques, œuvres & grands maîtres', family: 'music' },
  { key: 'eurovision', label: 'Eurovision', icon: '\u{1F3A4}', grad: 'g118', desc: 'Vainqueurs, chansons & villes hôtes', family: 'music' },
  { key: 'festivals_de_musique', label: 'Festivals de musique', icon: '\u{1F3AA}', grad: 'g119', desc: 'Scènes, lieux & rendez-vous cultes', family: 'music' },
  { key: 'clips_iconiques', label: 'Clips iconiques', icon: '\u{1F3AC}', grad: 'g120', desc: 'Réalisateurs, images & chansons cultes', family: 'music' },
  { key: 'duos_collabs_celebres', label: 'Duos & collabs célèbres', icon: '\u{1F91D}', grad: 'g121', desc: 'Artistes, albums & collaborations cultes', family: 'music' },
  { key: 'bandes_originales_de_films', label: 'Bandes originales de films', icon: '\u{1F39E}\u{FE0F}', grad: 'g122', desc: 'Compositeurs, chansons & cinéma', family: 'music' },
  { key: 'comedies_musicales', label: 'Comédies musicales', icon: '\u{1F3AD}', grad: 'g123', desc: 'Scènes, auteurs & chansons', family: 'music' },
  { key: 'girl_groups_boys_bands_2000s_2010s', label: 'Girl groups & boys bands', icon: '\u{1F3A4}', grad: 'g124', desc: 'Groupes, membres & tubes 2000s-2010s', family: 'music' },
  { key: 'musique_annees_80', label: 'Musique années 80', icon: '\u{1F4FC}', grad: 'g125', desc: 'Albums, tubes & productions cultes', family: 'music' },
  { key: 'anime_shonen', label: 'Anime shōnen', icon: '\u{2694}\u{FE0F}', grad: 'g126', desc: 'Héros, pouvoirs & univers cultes', family: 'manga' },
  { key: 'studio_ghibli', label: 'Studio Ghibli', icon: '\u{1F331}', grad: 'g127', desc: 'Films, personnages & musiques', family: 'cinema' },
  { key: 'anime_cultes', label: 'Anime cultes', icon: '\u{1F4FA}', grad: 'g128', desc: 'Classiques, studios & personnages', family: 'manga' },
  { key: 'culture_manga', label: 'Culture manga', icon: '\u{1F4DA}', grad: 'g129', desc: 'Auteurs, magazines & personnages', family: 'manga' },
  { key: 'dc_comics', label: 'DC Comics', icon: '\u{1F9B8}', grad: 'g130', desc: 'Héros, identités & villes mythiques', family: 'sagas' },
  { key: 'films_pixar', label: 'Films Pixar', icon: '\u{1F4A1}', grad: 'g131', desc: 'Films, personnages & univers animés', family: 'cinema' },
  { key: 'films_dreamworks', label: 'Films DreamWorks', icon: '\u{1F319}', grad: 'g132', desc: 'Héros, réalisateurs & mondes animés', family: 'cinema' },
  { key: 'comedies_francaises', label: 'Comédies françaises', icon: '\u{1F1EB}\u{1F1F7}', grad: 'g133', desc: 'Films, acteurs & répliques cultes', family: 'cinema' },
  { key: 'comedies_us_cultes', label: 'Comédies US cultes', icon: '\u{1F602}', grad: 'g134', desc: 'Classiques, personnages & réalisateurs', family: 'cinema' },
  { key: 'films_d_horreur', label: "Films d'horreur", icon: '\u{1F47B}', grad: 'g135', desc: 'Monstres, lieux & classiques du genre', family: 'cinema' },
  { key: 'science_fiction', label: 'Science-fiction', icon: '\u{1F680}', grad: 'g136', desc: 'Futurs, vaisseaux & mondes imaginaires', family: 'cinema' },
  { key: 'films_cultes_90s', label: 'Films cultes 90s', icon: '\u{1F4FC}', grad: 'g137', desc: 'Classiques, personnages & réalisateurs', family: 'cinema' },
  { key: 'films_cultes_2000s', label: 'Films cultes 2000s', icon: '\u{1F4BF}', grad: 'g138', desc: 'Cinéma marquant des années 2000', family: 'cinema' },
  { key: 'oscars_histoire', label: 'Oscars — histoire', icon: '\u{1F3C6}', grad: 'g139', desc: 'Palmarès, acteurs & réalisateurs', family: 'cinema' },
  { key: 'cesars', label: 'Césars', icon: '\u{1F3AC}', grad: 'g140', desc: 'Films, cinéastes & interprètes français', family: 'cinema' },
  { key: 'k_pop_rookies_2025_26', label: 'K-pop rookies 2025-26', icon: '\u{1F31F}', grad: 'g141', desc: 'Débuts, groupes & nouvelles générations', family: 'music' },
  { key: 'pop_us_montante', label: 'Pop US montante', icon: '\u{1F399}\u{FE0F}', grad: 'g142', desc: 'Nouvelles voix, albums & succès', family: 'music' },
  { key: 'chappell_roan_pop_alternative', label: 'Chappell Roan & pop alternative', icon: '\u{1F496}', grad: 'g143', desc: 'Artistes, identités & titres alternatifs', family: 'music' },
  { key: 'rap_us_nouvelle_generation', label: 'Rap US nouvelle génération', icon: '\u{1F525}', grad: 'g144', desc: 'Flows, projets & nouveaux talents', family: 'music' },
  { key: 'drill_fr_uk', label: 'Drill FR/UK', icon: '\u{1F3A7}', grad: 'g145', desc: 'Scènes, artistes & projets majeurs', family: 'music' },
  { key: 'musique_annees_90', label: 'Musique années 90', icon: '\u{1F4BF}', grad: 'g146', desc: 'Groupes, tubes & albums emblématiques', family: 'music' },
  { key: 'musique_annees_2010', label: 'Musique années 2010', icon: '\u{1F3B5}', grad: 'g147', desc: 'Succès, artistes & albums de la décennie', family: 'music' },
  { key: 'sons_viraux_tiktok', label: 'Sons viraux TikTok', icon: '\u{1F4F1}', grad: 'g148', desc: 'Titres, tendances & percées virales', family: 'music' },
  { key: 'nouvelle_scene_rap_fr', label: 'Nouvelle scène rap FR', icon: '\u{1F680}', grad: 'g150', desc: 'Nouveaux flows, projets & révélations', family: 'music' },
  { key: 'wednesday', label: 'Wednesday', icon: '\u{1F5A4}', grad: 'g151', desc: 'Nevermore, mystères & famille Addams', family: 'series' },
  { key: 'stranger_things', label: 'Stranger Things', icon: '\u{1F6B2}', grad: 'g152', desc: 'Hawkins, personnages & Monde à l’envers', family: 'series' },
  { key: 'euphoria', label: 'Euphoria', icon: '\u{2728}', grad: 'g153', desc: 'Personnages, relations & East Highland', family: 'series' },
  { key: 'heartbreak_high', label: 'Heartbreak High', icon: '\u{1F494}', grad: 'g154', desc: 'Hartley High, amitiés & relations', family: 'series' },
  { key: 'xo_kitty', label: 'XO, Kitty', icon: '\u{1F48C}', grad: 'g155', desc: 'Séoul, KISS & histoires de cœur', family: 'series' },
  { key: 'sex_education', label: 'Sex Education', icon: '\u{1F33C}', grad: 'g156', desc: 'Moordale, relations & passage à l’âge adulte', family: 'series' },
  { key: 'k_dramas', label: 'K-dramas', icon: '\u{1F1F0}\u{1F1F7}', grad: 'g157', desc: 'Séries coréennes, personnages & intrigues', family: 'series' },
  { key: 'squid_game', label: 'Squid Game', icon: '\u{1F53A}', grad: 'g158', desc: 'Joueurs, épreuves & secrets du jeu', family: 'series' },
  { key: 'james_bond', label: 'James Bond', icon: '\u{1F378}', grad: 'g159', desc: 'Agents, adversaires & missions 007', family: 'sagas' },
  { key: 'fast_furious', label: 'Fast & Furious', icon: '\u{1F3CE}\u{FE0F}', grad: 'g160', desc: 'Pilotes, bolides & famille', family: 'sagas' },
  { key: 'films_de_braquage', label: 'Films de braquage', icon: '\u{1F4B0}', grad: 'g161', desc: 'Casses, équipes & plans mémorables', family: 'cinema' },
  { key: 'realisateurs_cultes', label: 'Réalisateurs cultes', icon: '\u{1F3A5}', grad: 'g162', desc: 'Films, styles & collaborations majeures', family: 'cinema' },
  { key: 'acteurs_hollywoodiens_actuels', label: 'Acteurs hollywoodiens actuels', icon: '\u{1F3AD}', grad: 'g163', desc: 'Rôles, films & récompenses', family: 'cinema' },
  { key: 'actrices_hollywoodiennes_actuelles', label: 'Actrices hollywoodiennes actuelles', icon: '\u{1F31F}', grad: 'g164', desc: 'Rôles, films & récompenses', family: 'cinema' },
  { key: 'stars_du_cinema_coreen', label: 'Stars du cinéma coréen', icon: '\u{1F3AC}', grad: 'g165', desc: 'Interprètes, cinéastes & films coréens', family: 'cinema' },
  { key: 'sitcoms_cultes', label: 'Sitcoms cultes', icon: '\u{1F4FA}', grad: 'g166', desc: 'Personnages, décors & séries comiques', family: 'series' },
  { key: 'tele_realite_fr', label: 'Télé-réalité FR', icon: '\u{1F3A6}', grad: 'g167', desc: 'Émissions, concepts & moments marquants', family: 'series' },
  { key: 'humoristes_francais', label: 'Humoristes français', icon: '\u{1F602}', grad: 'g168', desc: 'Sketches, spectacles & cinéma', family: 'culture' },
  { key: 'stand_up_us', label: 'Stand-up US', icon: '\u{1F399}\u{FE0F}', grad: 'g169', desc: 'Comiques, spectacles & styles', family: 'culture' },
  { key: 'youtubeurs_francais', label: 'YouTubeurs français', icon: '\u{25B6}\u{FE0F}', grad: 'g170', desc: 'Chaînes, formats & projets web', family: 'culture' },
  { key: 'streamers_twitch_fr', label: 'Streamers Twitch FR', icon: '\u{1F7E3}', grad: 'g171', desc: 'Lives, événements & scènes françaises', family: 'culture' },
  { key: 'streamers_internationaux', label: 'Streamers internationaux', icon: '\u{1F30D}', grad: 'g172', desc: 'Créateurs, jeux & collectifs mondiaux', family: 'culture' },
  { key: 'tiktokeurs_celebres', label: 'TikTokeurs célèbres', icon: '\u{1F4F1}', grad: 'g173', desc: 'Vidéos courtes, danses & humour', family: 'culture' },
  { key: 'influenceurs_beaute', label: 'Influenceurs beauté', icon: '\u{1F484}', grad: 'g174', desc: 'Maquillage, marques & tutoriels', family: 'culture' },
  { key: 'createurs_gaming', label: 'Créateurs gaming', icon: '\u{1F3AE}', grad: 'g175', desc: 'Jeux, critiques & formats vidéo', family: 'gaming' },
  { key: 'celebrites_reseaux_sociaux', label: 'Célébrités réseaux sociaux', icon: '\u{1F4F2}', grad: 'g176', desc: 'Plateformes, contenus & projets viraux', family: 'culture' },
  { key: 'mode_defiles', label: 'Mode & défilés', icon: '\u{1F457}', grad: 'g177', desc: 'Fashion Weeks, podiums & événements', family: 'culture' },
  { key: 'icones_de_la_mode', label: 'Icônes de la mode', icon: '\u{2728}', grad: 'g178', desc: 'Créateurs, mannequins & signatures', family: 'culture' },
  { key: 'emissions_jeunesse_cultes', label: 'Émissions jeunesse cultes', icon: '\u{1F4FA}', grad: 'g179', desc: 'Animateurs, chaînes & souvenirs télé', family: 'series' },
  { key: 'dessins_animes_90s_2000s', label: 'Dessins animés 90s-2000s', icon: '\u{1F58D}\u{FE0F}', grad: 'g180', desc: 'Héros, univers & classiques animés', family: 'series' },
  { key: 'disney_renaissance', label: 'Disney Renaissance', icon: '\u{1F3F0}', grad: 'g181', desc: 'Films, héros & chansons de 1989 à 1999', family: 'cinema' },
  { key: 'sagas_fantastiques', label: 'Sagas fantastiques', icon: '\u{1F409}', grad: 'g182', desc: 'Mondes, héros & objets légendaires', family: 'sagas' },
  { key: 'sherlock_holmes_enquetes', label: 'Sherlock Holmes & enquêtes', icon: '\u{1F50E}', grad: 'g183', desc: 'Affaires, indices & Baker Street', family: 'sagas' },
  { key: 'series_policieres', label: 'Séries policières', icon: '\u{1F694}', grad: 'g184', desc: 'Enquêteurs, villes & affaires', family: 'series' },
  { key: 'series_medicales', label: 'Séries médicales', icon: '\u{1FA7A}', grad: 'g185', desc: 'Médecins, hôpitaux & diagnostics', family: 'series' },
  { key: 'stars_bollywood', label: 'Stars Bollywood', icon: '\u{1F39E}\u{FE0F}', grad: 'g186', desc: 'Interprètes, rôles & cinéma hindi', family: 'cinema' },
  { key: 'cinema_d_auteur_francais', label: 'Cinéma d’auteur français', icon: '\u{1F1EB}\u{1F1F7}', grad: 'g187', desc: 'Cinéastes, films & Nouvelle Vague', family: 'cinema' },
  { key: 'palme_d_or_cannes', label: 'Palme d’Or Cannes', icon: '\u{1F33F}', grad: 'g188', desc: 'Lauréats, réalisateurs & palmarès', family: 'cinema' },
  { key: 'acteurs_britanniques', label: 'Acteurs britanniques', icon: '\u{1F1EC}\u{1F1E7}', grad: 'g189', desc: 'Rôles, films & récompenses', family: 'cinema' },
  { key: 'comediens_cultes', label: 'Comédiens cultes', icon: '\u{1F3AD}', grad: 'g190', desc: 'Personnages, duos & classiques comiques', family: 'cinema' },
  { key: 'personnages_de_contes_de_fees', label: 'Personnages de contes de fées', icon: '\u{1F9DA}', grad: 'g191', desc: 'Héros, objets magiques & récits classiques', family: 'culture' },
  { key: 'sagas_young_adult', label: 'Sagas young adult', icon: '\u{1F4DA}', grad: 'g192', desc: 'Héros, mondes & symboles littéraires', family: 'sagas' },
  { key: 'emissions_de_cuisine', label: 'Émissions de cuisine', icon: '\u{1F4FA}', grad: 'g193', desc: 'Concours, animateurs & concepts culinaires', family: 'series' },
  { key: 'chefs_celebres', label: 'Chefs célèbres', icon: '\u{1F468}\u{200D}\u{1F373}', grad: 'g194', desc: 'Restaurants, styles & parcours', family: 'culture' },
  { key: 'top_models', label: 'Top models', icon: '\u{1F4F8}', grad: 'g195', desc: 'Podiums, campagnes & supermodels', family: 'culture' },
  { key: 'miss_france', label: 'Miss France', icon: '\u{1F451}', grad: 'g196', desc: 'Lauréates, régions & parcours', family: 'culture' },
  { key: 'culture_meme_internet', label: 'Culture mème & Internet', icon: '\u{1F9E0}', grad: 'g197', desc: 'Images virales, formats & origines', family: 'culture' },
  { key: 'comedies_romantiques', label: 'Comédies romantiques', icon: '\u{1F49E}', grad: 'g198', desc: 'Couples, villes & classiques du genre', family: 'cinema' },
  { key: 'films_musicaux', label: 'Films musicaux', icon: '\u{1F3B6}', grad: 'g199', desc: 'Chansons, interprètes & mise en scène', family: 'cinema' },
  { key: 'biopics_celebres', label: 'Biopics célèbres', icon: '\u{1F3AC}', grad: 'g200', desc: 'Personnalités, acteurs & histoires vraies', family: 'cinema' },
  { key: 'capitales_du_monde', label: 'Capitales du monde', icon: '🌍', grad: 'g201', desc: 'Capitales, pays & repères mondiaux', family: 'culture' },
  { key: 'fleuves_montagnes', label: 'Fleuves & montagnes', icon: '🏔️', grad: 'g202', desc: 'Sommets, fleuves & grands reliefs', family: 'culture' },
  { key: 'europe_culture_histoire', label: 'Europe (culture/histoire)', icon: '🏰', grad: 'g203', desc: 'Événements, lieux & héritages européens', family: 'culture' },
  { key: 'afrique_culture_histoire', label: 'Afrique (culture/histoire)', icon: '🌍', grad: 'g204', desc: 'Royaumes, sites & histoire africaine', family: 'culture' },
  { key: 'asie_culture_histoire', label: 'Asie (culture/histoire)', icon: '🏯', grad: 'g205', desc: 'Civilisations, sites & histoire asiatique', family: 'culture' },
  { key: 'amerique_latine', label: 'Amérique latine', icon: '🌎', grad: 'g206', desc: 'Cultures, sites & histoire latino-américaine', family: 'culture' },
  { key: 'etats_unis_culture_generale', label: 'États-Unis (culture générale)', icon: '🗽', grad: 'g207', desc: 'Histoire, institutions & symboles américains', family: 'culture' },
  { key: 'histoire_antique', label: 'Histoire antique', icon: '🏛️', grad: 'g208', desc: 'Civilisations, dates & mondes antiques', family: 'culture' },
  { key: 'mythologie_grecque', label: 'Mythologie grecque', icon: '⚡', grad: 'g209', desc: 'Dieux, héros & récits helléniques', family: 'culture' },
  { key: 'mythologie_nordique', label: 'Mythologie nordique', icon: '🔨', grad: 'g210', desc: 'Ases, créatures & neuf mondes', family: 'culture' },
  { key: 'mythologie_egyptienne', label: 'Mythologie égyptienne', icon: '𓂀', grad: 'g211', desc: 'Divinités, symboles & rites antiques', family: 'culture' },
  { key: 'moyen_age', label: 'Moyen Âge', icon: '⚔️', grad: 'g212', desc: 'Dates, institutions & culture médiévale', family: 'culture' },
  { key: 'premiere_guerre_mondiale', label: 'Première Guerre mondiale', icon: '🪖', grad: 'g213', desc: 'Fronts, dates & diplomatie de 1914-1918', family: 'culture' },
  { key: 'revolutions_dans_le_monde', label: 'Révolutions dans le monde', icon: '✊', grad: 'g214', desc: 'Soulèvements, figures & tournants historiques', family: 'culture' },
  { key: 'grandes_explorations', label: 'Grandes explorations', icon: '🧭', grad: 'g215', desc: 'Voyages, navigateurs & découvertes', family: 'culture' },
  { key: 'litterature_francaise_classique', label: 'Littérature française classique', icon: '📖', grad: 'g216', desc: 'Œuvres majeures & auteurs français', family: 'culture' },
  { key: 'litterature_mondiale', label: 'Littérature mondiale', icon: '📚', grad: 'g217', desc: 'Romans, pièces & écrivains du monde', family: 'culture' },
  { key: 'philosophes_celebres', label: 'Philosophes célèbres', icon: '💭', grad: 'g218', desc: 'Concepts, écoles & grands penseurs', family: 'culture' },
  { key: 'peintres_oeuvres_d_art', label: 'Peintres & œuvres d\'art', icon: '🎨', grad: 'g219', desc: 'Tableaux, artistes & mouvements', family: 'culture' },
  { key: 'sculpteurs_monuments', label: 'Sculpteurs & monuments', icon: '🗿', grad: 'g220', desc: 'Sculptures, architecture & monuments', family: 'culture' },
  { key: 'architecture_celebre', label: "Architecture célèbre", icon: "🏛️", grad: 'g221', desc: "Bâtiments, architectes & styles", family: 'culture' },
  { key: 'merveilles_du_monde', label: "Merveilles du monde", icon: "🌐", grad: 'g222', desc: "Sites antiques, modernes & naturels", family: 'culture' },
  { key: 'animaux', label: "Animaux", icon: "🐾", grad: 'g223', desc: "Espèces, records & caractéristiques", family: 'culture' },
  { key: 'oceans', label: "Océans", icon: "🌊", grad: 'g224', desc: "Courants, fosses & espaces marins", family: 'culture' },
  { key: 'dinosaures', label: "Dinosaures", icon: "🦖", grad: 'g225', desc: "Espèces, fossiles & paléontologie", family: 'culture' },
  { key: 'environnement_ecologie', label: "Environnement & écologie", icon: "🌱", grad: 'g226', desc: "Climat, écosystèmes & solutions", family: 'culture' },
  { key: 'inventions_inventeurs', label: "Inventions & inventeurs", icon: "💡", grad: 'g227', desc: "Découvertes, techniques & pionniers", family: 'culture' },
  { key: 'prix_nobel', label: "Prix Nobel", icon: "🏅", grad: 'g228', desc: "Lauréats, disciplines & années", family: 'culture' },
  { key: 'langues_du_monde', label: "Langues du monde", icon: "🗣️", grad: 'g229', desc: "Langues, écritures & pays", family: 'culture' },
  { key: 'traditions_fetes_du_monde', label: "Traditions & fêtes du monde", icon: "🎊", grad: 'g230', desc: "Célébrations, rites & cultures", family: 'culture' },
  { key: 'gastronomie_francaise', label: "Gastronomie française", icon: "🥐", grad: 'g231', desc: "Plats, régions & spécialités", family: 'culture' },
  { key: 'gastronomie_du_monde', label: "Gastronomie du monde", icon: "🍜", grad: 'g232', desc: "Plats emblématiques & origines", family: 'culture' },
  { key: 'vins_terroirs', label: "Vins & terroirs", icon: "🍇", grad: 'g233', desc: "Appellations, cépages & régions", family: 'culture' },
  { key: 'hymnes_nationaux', label: "Hymnes nationaux", icon: "🎼", grad: 'g234', desc: "Titres, pays & symboles", family: 'culture' },
  { key: 'femmes_celebres_de_l_histoire', label: "Femmes célèbres de l'histoire", icon: "👩‍🏫", grad: 'g235', desc: "Pionnières, dirigeantes & militantes", family: 'culture' },
  { key: 'dates_cles_de_l_histoire', label: "Dates clés de l'histoire", icon: "📅", grad: 'g236', desc: "Événements & grands repères", family: 'culture' },
  { key: 'rois_reines_d_europe', label: "Rois & reines d'Europe", icon: "👑", grad: 'g237', desc: "Dynasties, règnes & souverains", family: 'culture' },
  { key: 'presidents_francais', label: "Présidents français", icon: "🇫🇷", grad: 'g238', desc: "Républiques, mandats & événements", family: 'culture' },
  { key: 'presidents_americains', label: "Présidents américains", icon: "🇺🇸", grad: 'g239', desc: "Présidents, doctrines & mandats", family: 'culture' },
  { key: 'grandes_villes_du_monde', label: "Grandes villes du monde", icon: "🏙️", grad: 'g240', desc: "Monuments, quartiers & métropoles", family: 'culture' },
  { key: 'especes_en_voie_de_disparition', label: "Espèces en voie de disparition", icon: "🐼", grad: 'g241', desc: "Faune menacée & habitats", family: 'culture' },
  { key: 'histoire_du_maroc', label: "Histoire du Maroc", icon: "🇲🇦", grad: 'g242', desc: "Dynasties, indépendance & repères", family: 'culture' },
  { key: 'histoire_de_l_algerie', label: "Histoire de l'Algérie", icon: "🇩🇿", grad: 'g243', desc: "Antiquité, colonisation & indépendance", family: 'culture' },
  { key: 'histoire_de_la_tunisie', label: "Histoire de la Tunisie", icon: "🇹🇳", grad: 'g244', desc: "Carthage, indépendance & République", family: 'culture' },
  { key: 'islam', label: "Islam", icon: "☪️", grad: 'g245', desc: "Textes, pratiques & histoire", family: 'culture' },
  { key: 'christianisme', label: "Christianisme", icon: "✝️", grad: 'g246', desc: "Textes, fêtes & traditions", family: 'culture' },
  { key: 'judaisme', label: "Judaïsme", icon: "✡️", grad: 'g247', desc: "Textes, fêtes & pratiques", family: 'culture' },
  { key: 'bouddhisme', label: "Bouddhisme", icon: "☸️", grad: 'g248', desc: "Enseignements, traditions & lieux", family: 'culture' },
  { key: 'hindouisme', label: "Hindouisme", icon: "🕉️", grad: 'g249', desc: "Textes, divinités & pratiques", family: 'culture' },
  { key: 'sonic', label: "Sonic", icon: "💨", grad: 'g250', desc: "Personnages, objets & jeux", family: 'gaming' },
  { key: 'fifa_ea_sports_fc', label: "FIFA/EA Sports FC", icon: "⚽", grad: 'g251', desc: "Modes, cartes & histoire de la série", family: 'gaming' },
  { key: 'assassin_s_creed', label: "Assassin's Creed", icon: "🗡️", grad: 'g252', desc: "Assassins, époques & personnages", family: 'gaming' },
  { key: 'the_witcher', label: "The Witcher", icon: "🐺", grad: 'g253', desc: "Sorceleurs, signes & Continents", family: 'gaming' },
  { key: 'elden_ring', label: "Elden Ring", icon: "💍", grad: 'g254', desc: "Boss, runes & Entre-terre", family: 'gaming' },
  { key: 'animal_crossing', label: "Animal Crossing", icon: "🏝️", grad: 'g256', desc: "Habitants, objets & villages", family: 'gaming' },
  { key: 'the_sims', label: "The Sims", icon: "💚", grad: 'g257', desc: "Sims, construction & simulation", family: 'gaming' },
  { key: 'overwatch', label: "Overwatch", icon: "🦸", grad: 'g258', desc: "Héros, cartes & organisations", family: 'gaming' },
  { key: 'counter_strike', label: "Counter-Strike", icon: "🎯", grad: 'g259', desc: "Armes, cartes & compétition", family: 'gaming' },
  { key: 'world_of_warcraft', label: "World of Warcraft", icon: "⚔️", grad: 'g260', desc: "Azeroth, héros & extensions", family: 'gaming' },
  { key: 'legendes_de_l_esport', label: "Légendes de l'esport", icon: "🏆", grad: 'g261', desc: "Champions, jeux & scènes esport", family: 'gaming' },
  { key: 'streamers_gaming_fr', label: "Streamers gaming FR", icon: "🎙️", grad: 'g262', desc: "Créateurs, jeux & événements", family: 'gaming' },
  { key: 'jeux_mobile_populaires', label: "Jeux mobile populaires", icon: "📱", grad: 'g263', desc: "Studios, hits & jeux nomades", family: 'gaming' },
  { key: 'histoire_des_consoles', label: "Histoire des consoles", icon: "🎮", grad: 'g264', desc: "Machines, constructeurs & générations", family: 'gaming' },
  { key: 'fc_barcelone', label: "FC Barcelone", icon: "🔵", grad: 'g265', desc: "Camp Nou, légendes & trophées", family: 'football' },
  { key: 'manchester_united', label: "Manchester United", icon: "🔴", grad: 'g266', desc: "Old Trafford, Busby & Ferguson", family: 'football' },
  { key: 'liverpool', label: "Liverpool", icon: "🔴", grad: 'g267', desc: "Anfield, légendes & Europe", family: 'football' },
  { key: 'bayern_munich', label: "Bayern Munich", icon: "🔴", grad: 'g268', desc: "Allianz Arena, légendes & titres", family: 'football' },
  { key: 'manchester_city', label: "Manchester City", icon: "🔵", grad: 'g269', desc: "Citizens, records & trophées", family: 'football' },
  { key: 'chelsea', label: "Chelsea", icon: "🔵", grad: 'g270', desc: "Stamford Bridge, Blues & Europe", family: 'football' },
  { key: 'arsenal', label: "Arsenal", icon: "🔴", grad: 'g271', desc: "Gunners, Highbury & Invincibles", family: 'football' },
  { key: 'inter_milan', label: "Inter Milan", icon: "🔵", grad: 'g272', desc: "Nerazzurri, derbys & triplé", family: 'football' },
  { key: 'borussia_dortmund', label: "Borussia Dortmund", icon: "🟡", grad: 'g273', desc: "Mur jaune, BVB & Europe", family: 'football' },
  { key: 'olympique_de_marseille', label: "Olympique de Marseille", icon: "⚪", grad: 'g275', desc: "Vélodrome, légendes & 1993", family: 'football' },
  { key: 'cyclisme_stars', label: "Cyclisme (Stars)", icon: "🚴", grad: 'g276', desc: "Champions, Grands Tours & classiques", family: 'sport' },
  { key: 'musique_stars', label: "Musique (Stars)", icon: "🎤", grad: 'g277', desc: "Icônes, chansons & albums", family: 'music' },
  // Catalogue expansion batch 1 — every topic has a reviewed, specific cover.
  { key: 'booba', label: "Booba", icon: "🎤", grad: 'g278', desc: "Lunatic, albums & classiques", family: 'music' },
  { key: 'jul', label: "JUL", icon: "🎤", grad: 'g279', desc: "Marseille, albums & hits", family: 'music' },
  { key: 'pnl', label: "PNL", icon: "🎤", grad: 'g280', desc: "QLF, albums & titres", family: 'music' },
  { key: 'ninho', label: "Ninho", icon: "🎤", grad: 'g281', desc: "M.I.L.S, albums & collaborations", family: 'music' },
  { key: 'sch', label: "SCH", icon: "🎤", grad: 'g282', desc: "JVLIVS, Marseille & classiques", family: 'music' },
  { key: 'damso', label: "Damso", icon: "🎤", grad: 'g283', desc: "Albums, morceaux & univers", family: 'music' },
  { key: 'orelsan', label: "Orelsan", icon: "🎤", grad: 'g284', desc: "Albums, Casseurs Flowters & textes", family: 'music' },
  { key: 'gims', label: "Gims", icon: "🎤", grad: 'g285', desc: "Sexion d’Assaut, albums & hits", family: 'music' },
  { key: 'aya_nakamura', label: "Aya Nakamura", icon: "🎤", grad: 'g286', desc: "Albums, tubes & collaborations", family: 'music' },
  { key: 'nekfeu', label: "Nekfeu", icon: "🎤", grad: 'g287', desc: "1995, albums & morceaux", family: 'music' },
  { key: 'gazo', label: "Gazo", icon: "🎤", grad: 'g288', desc: "Drill, projets & collaborations", family: 'music' },
  { key: 'tiakola', label: "Tiakola", icon: "🎤", grad: 'g289', desc: "4Keus, albums & morceaux", family: 'music' },
  { key: 'lomepal', label: "Lomepal", icon: "🎤", grad: 'g290', desc: "Albums, textes & influences", family: 'music' },
  { key: 'soprano', label: "Soprano", icon: "🎤", grad: 'g291', desc: "Psy 4, albums & tubes", family: 'music' },
  { key: 'drake', label: "Drake", icon: "🎤", grad: 'g292', desc: "Toronto, albums & classiques", family: 'music' },
  { key: 'eminem', label: "Eminem", icon: "🎤", grad: 'g293', desc: "Detroit, albums & morceaux", family: 'music' },
  { key: 'kanye_west', label: "Kanye West", icon: "🎤", grad: 'g294', desc: "Chicago, albums & productions", family: 'music' },
  { key: 'travis_scott', label: "Travis Scott", icon: "🎤", grad: 'g295', desc: "Houston, albums & morceaux", family: 'music' },
  { key: 'the_weeknd', label: "The Weeknd", icon: "🎤", grad: 'g296', desc: "Albums, univers & hits", family: 'music' },
  { key: 'rihanna', label: "Rihanna", icon: "🎤", grad: 'g297', desc: "Barbade, albums & tubes", family: 'music' },
  { key: 'beyonce', label: "Beyoncé", icon: "🎤", grad: 'g298', desc: "Destiny’s Child, albums & titres", family: 'music' },
  { key: 'taylor_swift', label: "Taylor Swift", icon: "🎤", grad: 'g299', desc: "Ères, albums & chansons", family: 'music' },
  { key: 'michael_jackson', label: "Michael Jackson", icon: "🎤", grad: 'g300', desc: "Jackson 5, albums & classiques", family: 'music' },
  { key: 'dua_lipa', label: "Dua Lipa", icon: "🎤", grad: 'g301', desc: "Albums, tubes & influences", family: 'music' },
  { key: 'billie_eilish', label: "Billie Eilish", icon: "🎤", grad: 'g302', desc: "Albums, Finneas & chansons", family: 'music' },
  { key: 'one_piece', label: "One Piece", icon: "📺", grad: 'g303', desc: "Équipage, Grand Line & mystères", family: 'manga' },
  { key: 'naruto', label: "Naruto", icon: "📺", grad: 'g304', desc: "Ninjas, villages & techniques", family: 'manga' },
  { key: 'dragon_ball', label: "Dragon Ball", icon: "📺", grad: 'g305', desc: "Saiyans, combats & Dragon Balls", family: 'manga' },
  { key: 'demon_slayer', label: "Demon Slayer", icon: "📺", grad: 'g306', desc: "Pourfendeurs, lunes & souffles", family: 'manga' },
  { key: 'jujutsu_kaisen', label: "Jujutsu Kaisen", icon: "📺", grad: 'g307', desc: "Exorcistes, fléaux & techniques", family: 'manga' },
  { key: 'attaque_des_titans', label: "L’Attaque des Titans", icon: "📺", grad: 'g308', desc: "Titans, bataillons & secrets", family: 'manga' },
  { key: 'hunter_x_hunter', label: "Hunter × Hunter", icon: "📺", grad: 'g309', desc: "Hunters, Nen & aventures", family: 'manga' },
  { key: 'my_hero_academia', label: "My Hero Academia", icon: "📺", grad: 'g310', desc: "Héros, alters & académies", family: 'manga' },
  { key: 'death_note', label: "Death Note", icon: "📺", grad: 'g311', desc: "Kira, enquête & shinigamis", family: 'manga' },
  { key: 'bleach', label: "Bleach", icon: "📖", grad: 'g101', desc: "Shinigami, hollows & zanpakutō", family: 'manga' },
  { key: 'fullmetal_alchemist', label: "Fullmetal Alchemist", icon: "📖", grad: 'g102', desc: "Frères Elric, alchimie & homonculus", family: 'manga' },
  { key: 'chainsaw_man', label: "Chainsaw Man", icon: "📖", grad: 'g103', desc: "Denji, démons & Sécurité publique", family: 'manga' },
  { key: 'spy_x_family', label: "Spy×Family", icon: "📖", grad: 'g104', desc: "Espion, tueuse & petite télépathe", family: 'manga' },
  { key: 'tokyo_revengers', label: "Tokyo Revengers", icon: "📖", grad: 'g105', desc: "Toman, gangs & voyages dans le temps", family: 'manga' },
  { key: 'haikyu', label: "Haikyū!!", icon: "📖", grad: 'g106', desc: "Karasuno, volley & rivalités", family: 'manga' },
  { key: 'blue_lock', label: "Blue Lock", icon: "📖", grad: 'g107', desc: "Égoïstes, attaquants & Neo Egoist League", family: 'manga' },
  { key: 'jojo', label: "JoJo's Bizarre Adventure", icon: "📖", grad: 'g108', desc: "Joestar, Stands & poses iconiques", family: 'manga' },
  { key: 'saint_seiya', label: "Saint Seiya (Chevaliers du Zodiaque)", icon: "📖", grad: 'g109', desc: "Chevaliers, armures & Athéna", family: 'manga' },
  { key: 'fairy_tail', label: "Fairy Tail", icon: "📖", grad: 'g110', desc: "Natsu, guildes & chasseurs de dragons", family: 'manga' },
  { key: 'captain_tsubasa', label: "Captain Tsubasa (Olive et Tom)", icon: "📖", grad: 'g111', desc: "Tsubasa, Genzō & tirs légendaires", family: 'manga' },
  { key: 'slam_dunk', label: "Slam Dunk", icon: "📖", grad: 'g112', desc: "Sakuragi, Shōhoku & basket", family: 'manga' },
  { key: 'berserk', label: "Berserk", icon: "📖", grad: 'g113', desc: "Guts, Griffith & Troupe du Faucon", family: 'manga' },
  { key: 'vinland_saga', label: "Vinland Saga", icon: "📖", grad: 'g114', desc: "Thorfinn, Vikings & quête du Vinland", family: 'manga' },
  { key: 'tokyo_ghoul', label: "Tokyo Ghoul", icon: "📖", grad: 'g115', desc: "Kaneki, goules & CCG", family: 'manga' },
  { key: 'black_clover', label: "Black Clover", icon: "📖", grad: 'g116', desc: "Asta, grimoires & Empereur-Mage", family: 'manga' },
  { key: 'dr_stone', label: "Dr. Stone", icon: "📖", grad: 'g117', desc: "Senkū, science & pétrification", family: 'manga' },
  { key: 'city_hunter', label: "City Hunter (Nicky Larson)", icon: "📖", grad: 'g118', desc: "Ryō Saeba, Shinjuku & XYZ", family: 'manga' },
  { key: 'detective_conan', label: "Détective Conan", icon: "📖", grad: 'g119', desc: "Conan, enquêtes & hommes en noir", family: 'manga' },
  { key: 'one_punch_man', label: "One-Punch Man", icon: "📖", grad: 'g120', desc: "Saitama, héros & un seul coup", family: 'manga' },
  { key: 'hokuto_no_ken', label: "Ken le Survivant (Hokuto no Ken)", icon: "📖", grad: 'g121', desc: "Kenshirō, Hokuto Shinken & Raoh", family: 'manga' },
  { key: 'doraemon', label: "Doraemon", icon: "📖", grad: 'g122', desc: "Nobita, gadgets & chat-robot du futur", family: 'manga' },
  { key: 'golgo_13', label: "Golgo 13", icon: "📖", grad: 'g123', desc: "Duke Tōgō, sniper légendaire", family: 'manga' },
  { key: 'kochikame', label: "KochiKame", icon: "📖", grad: 'g124', desc: "Ryō-san & le poste de police de Kameari", family: 'manga' },
  { key: 'crayon_shin_chan', label: "Crayon Shin-chan", icon: "📖", grad: 'g125', desc: "Shinnosuke, Kasukabe & famille Nohara", family: 'manga' },
  { key: 'oishinbo', label: "Oishinbo", icon: "📖", grad: 'g126', desc: "Gastronomie, Menu ultime & Yamaoka", family: 'manga' },
  { key: 'kingdom', label: "Kingdom", icon: "📖", grad: 'g127', desc: "Xin, Qin & Royaumes combattants", family: 'manga' },
  { key: 'astro_boy', label: "Astro Boy", icon: "📖", grad: 'g128', desc: "Le petit robot d'Osamu Tezuka", family: 'manga' },
  { key: 'baki', label: "Baki", icon: "📖", grad: 'g129', desc: "Hanma, arène souterraine & combats", family: 'manga' },
  { key: 'hajime_no_ippo', label: "Hajime no Ippo", icon: "📖", grad: 'g130', desc: "Ippo, boxe & salle Kamogawa", family: 'manga' },
  { key: 'kindaichi', label: "Les Enquêtes de Kindaichi", icon: "📖", grad: 'g131', desc: "Meurtres en chambre close & déductions", family: 'manga' },
  { key: 'touch', label: "Touch", icon: "📖", grad: 'g132', desc: "Jumeaux Uesugi, Minami & Kōshien", family: 'manga' },
  { key: 'breaking_bad', label: "Breaking Bad", icon: "🎬", grad: 'g312', desc: "Albuquerque, cartel & personnages", family: 'series' },
  { key: 'the_walking_dead', label: "The Walking Dead", icon: "🎬", grad: 'g313', desc: "Survivants, factions & rôdeurs", family: 'series' },
  { key: 'la_casa_de_papel', label: "La Casa de Papel", icon: "🎬", grad: 'g314', desc: "Braquages, masques & plans", family: 'series' },
  { key: 'peaky_blinders', label: "Peaky Blinders", icon: "🎬", grad: 'g315', desc: "Shelby, Birmingham & rivalités", family: 'series' },
  { key: 'the_boys', label: "The Boys", icon: "🎬", grad: 'g316', desc: "Supes, Vought & résistance", family: 'series' },
  { key: 'the_last_of_us_serie', label: "The Last of Us (série)", icon: "🎬", grad: 'g317', desc: "Infection, survivants & personnages", family: 'series' },
  { key: 'house_of_the_dragon', label: "House of the Dragon", icon: "🎬", grad: 'g318', desc: "Targaryen, dragons & succession", family: 'sagas' },
  { key: 'friends', label: "Friends", icon: "🎬", grad: 'g319', desc: "Central Perk, amis & répliques", family: 'series' },
  { key: 'the_office', label: "The Office", icon: "🎬", grad: 'g320', desc: "Dunder Mifflin, collègues & humour", family: 'series' },
  { key: 'vikings', label: "Vikings", icon: "🎬", grad: 'g321', desc: "Ragnar, conquêtes & légendes", family: 'series' },
  { key: 'prison_break', label: "Prison Break", icon: "🎬", grad: 'g322', desc: "Fox River, évasion & complots", family: 'series' },
  { key: 'black_mirror', label: "Black Mirror", icon: "🎬", grad: 'g323', desc: "Technologies, dystopies & épisodes", family: 'series' },
  { key: 'les_simpson', label: "Les Simpson", icon: "🎬", grad: 'g324', desc: "Springfield, famille & satire", family: 'series' },
  { key: 'south_park', label: "South Park", icon: "🎬", grad: 'g325', desc: "Colorado, satire & personnages", family: 'series' },
  { key: 'avatar_le_dernier_maitre_de_l_air', label: "Avatar : le dernier maître de l’air", icon: "🎬", grad: 'g326', desc: "Éléments, nations & aventures", family: 'series' },
  { key: 'bob_l_eponge', label: "Bob l’éponge", icon: "🎬", grad: 'g327', desc: "Bikini Bottom, personnages & aventures", family: 'series' },
  { key: "shrek", label: "Shrek", icon: "🎬", grad: 'g328', desc: "Personnages, scènes & secrets de la saga", family: 'sagas' },
  { key: "jurassic_park", label: "Jurassic Park", icon: "🎬", grad: 'g329', desc: "Personnages, scènes & secrets de la saga", family: 'sagas' },
  { key: "indiana_jones", label: "Indiana Jones", icon: "🎬", grad: 'g330', desc: "Personnages, scènes & secrets de la saga", family: 'sagas' },
  { key: "le_seigneur_des_anneaux", label: "Le Seigneur des anneaux", icon: "🎬", grad: 'g331', desc: "Personnages, scènes & secrets de la saga", family: 'sagas' },
  { key: "mission_impossible", label: "Mission: Impossible", icon: "🎬", grad: 'g332', desc: "Personnages, scènes & secrets de la saga", family: 'sagas' },
  { key: "gta_v", label: "GTA V", icon: "🎮", grad: 'g333', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "gta_san_andreas", label: "GTA: San Andreas", icon: "🎮", grad: 'g334', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "red_dead_redemption", label: "Red Dead Redemption", icon: "🎮", grad: 'g335', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "god_of_war", label: "God of War", icon: "🎮", grad: 'g336', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "resident_evil", label: "Resident Evil", icon: "🎮", grad: 'g337', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "final_fantasy", label: "Final Fantasy", icon: "🎮", grad: 'g338', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "brawl_stars", label: "Brawl Stars", icon: "🎮", grad: 'g339', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "clash_royale", label: "Clash Royale", icon: "🎮", grad: 'g340', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "rocket_league", label: "Rocket League", icon: "🎮", grad: 'g341', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "playstation", label: "PlayStation", icon: "🎮", grad: 'g342', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "nintendo", label: "Nintendo", icon: "🎮", grad: 'g343', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "xbox", label: "Xbox", icon: "🎮", grad: 'g344', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "super_smash_bros", label: "Super Smash Bros.", icon: "🎮", grad: 'g345', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "mario_kart", label: "Mario Kart", icon: "🎮", grad: 'g346', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "cyberpunk_2077", label: "Cyberpunk 2077", icon: "🎮", grad: 'g347', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "the_last_of_us_jeux", label: "The Last of Us (jeux)", icon: "🎮", grad: 'g348', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "uncharted", label: "Uncharted", icon: "🎮", grad: 'g349', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "metal_gear", label: "Metal Gear", icon: "🎮", grad: 'g350', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "tomb_raider", label: "Tomb Raider", icon: "🎮", grad: 'g351', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "street_fighter", label: "Street Fighter", icon: "🎮", grad: 'g352', desc: "Univers, personnages & mécaniques de jeu", family: 'gaming' },
  { key: "equipe_de_france_football", label: "Équipe de France de football", icon: "⚽", grad: 'g353', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "maroc_football", label: "Maroc — Lions de l’Atlas", icon: "⚽", grad: 'g354', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "algerie_football", label: "Algérie — Fennecs", icon: "⚽", grad: 'g355', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "portugal_football", label: "Portugal — Seleção", icon: "⚽", grad: 'g356', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "bresil_football", label: "Brésil — Seleção", icon: "⚽", grad: 'g357', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "argentine_football", label: "Argentine — Albiceleste", icon: "⚽", grad: 'g358', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "juventus", label: "Juventus", icon: "⚽", grad: 'g359', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "ac_milan", label: "AC Milan", icon: "⚽", grad: 'g360', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "atletico_de_madrid", label: "Atlético de Madrid", icon: "⚽", grad: 'g361', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "napoli", label: "Napoli", icon: "⚽", grad: 'g362', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "kylian_mbappe", label: "Kylian Mbappé", icon: "⚽", grad: 'g363', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "zinedine_zidane", label: "Zinédine Zidane", icon: "⚽", grad: 'g364', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "neymar", label: "Neymar", icon: "⚽", grad: 'g365', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "ronaldinho", label: "Ronaldinho", icon: "⚽", grad: 'g366', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "karim_benzema", label: "Karim Benzema", icon: "⚽", grad: 'g367', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "thierry_henry", label: "Thierry Henry", icon: "⚽", grad: 'g368', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "erling_haaland", label: "Erling Haaland", icon: "⚽", grad: 'g369', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "mohamed_salah", label: "Mohamed Salah", icon: "⚽", grad: 'g370', desc: "Histoire, légendes & grands moments", family: 'football' },
  { key: "lebron_james", label: "LeBron James", icon: "⚽", grad: 'g371', desc: "Histoire, légendes & grands moments", family: 'sport' },
  { key: "michael_jordan", label: "Michael Jordan", icon: "⚽", grad: 'g372', desc: "Histoire, légendes & grands moments", family: 'sport' },
  { key: "automobile", label: "Automobile", icon: "✨", grad: 'g373', desc: "Icônes, marques & culture populaire", family: 'culture' },
  { key: "logos_grandes_marques", label: "Logos et grandes marques", icon: "✨", grad: 'g374', desc: "Icônes, marques & culture populaire", family: 'culture' },
  { key: "sneakers", label: "Sneakers", icon: "✨", grad: 'g375', desc: "Icônes, marques & culture populaire", family: 'culture' },
  { key: "marques_de_luxe", label: "Marques de luxe", icon: "✨", grad: 'g376', desc: "Icônes, marques & culture populaire", family: 'culture' },
  { key: "smartphones", label: "Smartphones", icon: "✨", grad: 'g377', desc: "Icônes, marques & culture populaire", family: 'culture' },
  { key: "technologie_grand_public", label: "Technologie grand public", icon: "✨", grad: 'g378', desc: "Appareils, standards & innovations du quotidien", family: 'culture' },
  { key: "fast_food", label: "Fast-food", icon: "✨", grad: 'g379', desc: "Enseignes, spécialités & culture populaire", family: 'culture' },
  { key: "annees_2000", label: "Années 2000", icon: "✨", grad: 'g380', desc: "Technologie, musique, cinéma & souvenirs", family: 'culture' },
  { key: "internet_reseaux_sociaux", label: "Internet et réseaux sociaux", icon: "✨", grad: 'g381', desc: "Plateformes, protocoles & culture numérique", family: 'culture' },
  { key: "monuments_de_france", label: "Monuments de France", icon: "✨", grad: 'g382', desc: "Patrimoine, architecture & lieux emblématiques", family: 'culture' },
  { key: "geographie_de_france", label: "Géographie de France", icon: "🗺️", grad: 'g203', desc: "Fleuves, reliefs, départements & outre-mer", family: 'culture' },
  { key: "ballon_d_or", label: "Ballon d’Or", icon: "⚽", grad: 'g204', desc: "Lauréats, podiums & records", family: 'football' },
  { key: "kaamelott", label: "Kaamelott", icon: "🛡️", grad: 'g202', desc: "Répliques, personnages & quêtes du Graal", family: 'series' },
  { key: "lupin", label: "Lupin", icon: "🎩", grad: 'g205', desc: "Assane Diop, cambriolages & Parties 1 à 3", family: 'series' },
  { key: "arcane", label: "Arcane", icon: "⚡", grad: 'g201', desc: "Piltover, Zaun & héros de League of Legends", family: 'series' },
  { key: "bridgerton", label: "Bridgerton", icon: "👑", grad: 'g206', desc: "Bals, familles & intrigues de la Régence", family: 'series' },
  { key: "gossip_girl", label: "Gossip Girl", icon: "📱", grad: 'g209', desc: "Upper East Side, Constance & secrets", family: 'series' },
  { key: 'qui_suis_je_acteurs', label: "Qui suis-je ? Acteurs", icon: '🕵️', grad: 'g383', tag: '✨', desc: "Indices mystères sur les stars du cinéma", family: 'qui_suis_je' },
  { key: 'qui_suis_je_actrices', label: "Qui suis-je ? Actrices", icon: '🕵️', grad: 'g384', tag: '✨', desc: "Indices mystères sur les actrices", family: 'qui_suis_je' },
  { key: 'qui_suis_je_boissons', label: "Qui suis-je ? Boissons & sodas", icon: '🕵️', grad: 'g385', tag: '✨', desc: "Devine la boisson aux indices", family: 'qui_suis_je' },
  { key: 'qui_suis_je_boxe_ufc', label: "Qui suis-je ? Boxe & UFC", icon: '🕵️', grad: 'g386', tag: '✨', desc: "Devine le champion de boxe/UFC", family: 'qui_suis_je' },
  { key: 'qui_suis_je_disney', label: "Qui suis-je ? Personnages Disney", icon: '🕵️', grad: 'g387', tag: '✨', desc: "Devine le personnage Disney", family: 'qui_suis_je' },
  { key: 'qui_suis_je_f1', label: "Qui suis-je ? Pilotes F1", icon: '🕵️', grad: 'g388', tag: '✨', desc: "Devine le pilote de F1", family: 'qui_suis_je' },
  { key: 'qui_suis_je_fastfood', label: "Qui suis-je ? Fast-food", icon: '🕵️', grad: 'g389', tag: '✨', desc: "Devine la chaîne de fast-food", family: 'qui_suis_je' },
  { key: 'qui_suis_je_foot', label: "Qui suis-je ? Footballeurs", icon: '🕵️', grad: 'g390', tag: '✨', desc: "Devine le footballeur aux indices", family: 'qui_suis_je' },
  { key: 'qui_suis_je_groupes', label: "Qui suis-je ? Groupes de musique", icon: '🕵️', grad: 'g391', tag: '✨', desc: "Devine le groupe de musique", family: 'qui_suis_je' },
  { key: 'qui_suis_je_humoristes', label: "Qui suis-je ? Humoristes", icon: '🕵️', grad: 'g392', tag: '✨', desc: "Devine l'humoriste aux indices", family: 'qui_suis_je' },
  { key: 'qui_suis_je_influenceurs', label: "Qui suis-je ? Influenceurs & réseaux", icon: '🕵️', grad: 'g393', tag: '✨', desc: "Devine l'influenceur ou créateur", family: 'qui_suis_je' },
  { key: 'qui_suis_je_itgirls', label: "Qui suis-je ? Icônes glamour", icon: '🕵️', grad: 'g394', tag: '✨', desc: "Devine l'icône glamour", family: 'qui_suis_je' },
  { key: 'qui_suis_je_kpop', label: "Qui suis-je ? K-pop", icon: '🕵️', grad: 'g395', tag: '✨', desc: "Devine la star K-pop", family: 'qui_suis_je' },
  { key: 'qui_suis_je_mascottes', label: "Qui suis-je ? Mascottes & persos cultes", icon: '🕵️', grad: 'g396', tag: '✨', desc: "Devine la mascotte culte", family: 'qui_suis_je' },
  { key: 'qui_suis_je_memes', label: "Qui suis-je ? Memes", icon: '🕵️', grad: 'g397', tag: '✨', desc: "Devine le meme internet", family: 'qui_suis_je' },
  { key: 'qui_suis_je_nba', label: "Qui suis-je ? NBA", icon: '🕵️', grad: 'g398', tag: '✨', desc: "Devine le basketteur NBA", family: 'qui_suis_je' },
  { key: 'qui_suis_je_origine_plats', label: "Qui suis-je ? Plats du monde", icon: '🕵️', grad: 'g399', tag: '✨', desc: "Devine le plat à ses indices", family: 'qui_suis_je' },
  { key: 'qui_suis_je_pop_rock_anglo', label: "Qui suis-je ? Pop-rock anglo", icon: '🕵️', grad: 'g400', tag: '✨', desc: "Devine le chanteur pop/rock anglo", family: 'qui_suis_je' },
  { key: 'qui_suis_je_pop_stars', label: "Qui suis-je ? Pop stars", icon: '🕵️', grad: 'g401', tag: '✨', desc: "Devine la pop star mystère", family: 'qui_suis_je' },
  { key: 'qui_suis_je_rap_emergent', label: "Qui suis-je ? Rap émergent", icon: '🕵️', grad: 'g402', tag: '✨', desc: "Devine le rappeur émergent", family: 'qui_suis_je' },
  { key: 'qui_suis_je_rap_fr', label: "Qui suis-je ? Rap FR", icon: '🕵️', grad: 'g403', tag: '✨', desc: "Devine le rappeur français", family: 'qui_suis_je' },
  { key: 'qui_suis_je_rap_us', label: "Qui suis-je ? Rap US", icon: '🕵️', grad: 'g404', tag: '✨', desc: "Devine le rappeur américain", family: 'qui_suis_je' },
  { key: 'qui_suis_je_sauces', label: "Qui suis-je ? Sauces", icon: '🕵️', grad: 'g405', tag: '✨', desc: "Devine la sauce à ses indices", family: 'qui_suis_je' },
  { key: 'qui_suis_je_series_ado', label: "Qui suis-je ? Séries ado", icon: '🕵️', grad: 'g406', tag: '✨', desc: "Devine le perso de série ado", family: 'qui_suis_je' },
  { key: 'qui_suis_je_snacks', label: "Qui suis-je ? Snacks & bonbons", icon: '🕵️', grad: 'g407', tag: '✨', desc: "Devine le snack ou bonbon", family: 'qui_suis_je' },
  { key: 'qui_suis_je_superheros', label: "Qui suis-je ? Super-héros", icon: '🕵️', grad: 'g408', tag: '✨', desc: "Devine le super-héros Marvel/DC", family: 'qui_suis_je' },
  { key: 'qui_suis_je_telerealite', label: "Qui suis-je ? Télé-réalité", icon: '🕵️', grad: 'g409', tag: '✨', desc: "Devine la star de télé-réalité", family: 'qui_suis_je' },
  { key: 'qui_suis_je_tiktok', label: "Qui suis-je ? Tendances TikTok", icon: '🕵️', grad: 'g410', tag: '✨', desc: "Devine la tendance TikTok", family: 'qui_suis_je' },
  { key: 'qui_suis_je_variete', label: "Qui suis-je ? Variété française", icon: '🕵️', grad: 'g411', tag: '✨', desc: "Devine la chanteuse de variété", family: 'qui_suis_je' },
  { key: 'qui_suis_je_wwe', label: "Qui suis-je ? WWE", icon: '🕵️', grad: 'g412', tag: '✨', desc: "Devine le catcheur WWE", family: 'qui_suis_je' },
  { key: 'qui_suis_je_youtubeurs', label: "Qui suis-je ? Youtubeurs", icon: '🕵️', grad: 'g413', tag: '✨', desc: "Devine le youtubeur mystère", family: 'qui_suis_je' },
  ...catalogueExpansion,
].filter((category) => !releaseExcludedTopicKeys.has(category.key));

// Big topic families (QuizUp-style browsing: tap a broad category to see
// every quiz inside it) — labels/descriptions are translated UI chrome,
// unlike the quiz-specific CATEGORIES labels above.
export const FAMILIES = [
  { key: 'football', mark: 'FB', grad: 'g8' },
  { key: 'culture', mark: 'IQ', grad: 'g10' },
  { key: 'cinema', mark: 'CI', grad: 'g13' },
  { key: 'series', mark: 'SE', grad: 'g22' },
  { key: 'sagas', mark: 'SA', grad: 'g15' },
  { key: 'manga', mark: 'MG', grad: 'g9' },
  { key: 'music', mark: 'MU', grad: 'g7' },
  { key: 'sport', mark: 'SP', grad: 'g3' },
  { key: 'gaming', mark: 'GG', grad: 'g5' },
  { key: 'qui_suis_je', mark: 'QI', grad: 'g383' },
];

const topicRanks = new Map(Object.values(topicPopularity).flatMap(
  (keys) => keys.map((key, index) => [key, index])
));

export function categoriesInFamily(familyKey) {
  return CATEGORIES.filter((c) => c.family === familyKey).sort(
    (a, b) => (topicRanks.get(a.key) ?? CATEGORIES.length) - (topicRanks.get(b.key) ?? CATEGORIES.length)
  );
}

// Strips accents so "francais" matches "Français" — search shouldn't
// require the visitor to type the exact diacritics of an on-screen label.
export function normalizeForSearch(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function famLabel(t, key, suffix = '') {
  return t(`fam${key[0].toUpperCase()}${key.slice(1)}${suffix}`);
}

function topicMark(label) {
  const words = String(label).replace(/\([^)]*\)/g, '').trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return words[0]?.slice(0, 2).toUpperCase() || 'QZ';
}


export const Toast = memo(function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  const tone = toast.tone || 'info';
  return (
    <div className={`toast toast-${tone}`} role={tone === 'error' ? 'alert' : 'status'} aria-live="polite">
      <span className="toast-icon">
        <Icon name={tone === 'success' ? 'check' : 'info'} size={17} />
      </span>
      <span className="toast-text">{toast.message}</span>
      <button className="toast-close" onClick={onDismiss} aria-label="Dismiss">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
});

export const JoinScreen = memo(function JoinScreen({ name, setName, avatar, setAvatar, onContinue }) {
  const { t } = useI18n();
  return (
    <div className="container center">
      <BrandMark className="join-brandmark" />
      <div className="badge">{t('legendBack')}</div>
      <h1 className="logo">QuizzUp</h1>
      <p className="tagline">{t('tagline')}</p>
      <div className="join-panel">
        <input className="input" placeholder={t('usernamePlaceholder')} value={name} maxLength={20}
          onChange={(e) => setName(e.target.value)} />
        <div className="avatar-picker">
        {FREE_AVATAR_IDS.map((a, index) => (
          <button
            key={a}
            className={`avatar-opt ${avatar === a ? 'active' : ''}`}
            onClick={() => setAvatar(a)}
            aria-label={`Avatar ${index + 1}`}
            aria-pressed={avatar === a}
          >
            <PlayerAvatar avatar={a} />
          </button>
        ))}
        </div>
        <button className="btn" disabled={!name.trim()} onClick={onContinue}>{t('continue')} <Icon name="arrow" size={18} /></button>
      </div>
    </div>
  );
});

export const ErrorScreen = memo(function ErrorScreen({ reason = 'connection', code = '', onRetry }) {
  const { t } = useI18n();
  const isAuth = reason === 'auth';
  const showDebugCode = (
    process.env.NODE_ENV !== 'production'
    || new URLSearchParams(window.location.search).has('debug')
  );
  return (
    <div className="container center">
      <h2 className="logo">{t(isAuth ? 'authProblem' : 'connectionLost')}</h2>
      <p className="tagline">{t(isAuth ? 'authUnavailable' : 'serverUnreachable')}</p>
      {showDebugCode && code && <div className="error-code">{String(code).slice(0, 120)}</div>}
      <button className="btn" onClick={onRetry}>{t('retry')}</button>
    </div>
  );
});

export function useTheme() {
  const [preference, setPreference] = useState(() => {
    try {
      const saved = localStorage.getItem('quizzup-theme');
      return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'system';
    } catch { return 'system'; }
  });
  const [systemTheme, setSystemTheme] = useState(() => window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return undefined;
    const update = event => setSystemTheme(event.matches ? 'dark' : 'light');
    media.addEventListener?.('change', update);
    return () => media.removeEventListener?.('change', update);
  }, []);
  const theme = preference === 'system' ? systemTheme : preference;
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.style.colorScheme = theme;
  }, [theme]);
  const toggle = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setPreference(next);
    try { localStorage.setItem('quizzup-theme', next); } catch {}
  }, [theme]);
  return [theme, toggle];
}

export function BrowseHeader({ controls }) {
  return <header className="browse-header">
    <BrandLogo />
    {controls}
  </header>;
}

export const TopControls = memo(function TopControls({ muted, toggleMute, theme, toggleTheme, playing = false, home = false, onCommunity, onLeave, leaving, leaveError, solo }) {
  const { lang, toggleLang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const panelId = useId();
  useEffect(() => { if (playing) setOpen(false); }, [playing]);
  useEffect(() => {
    if (!open) return undefined;
    const dismiss = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  const langLabel = { fr: 'FR', en: 'EN', es: 'ES' }[lang] || lang.toUpperCase();
  const nextLang = { fr: 'EN', en: 'ES', es: 'FR' }[lang] || 'FR';
  return (
    <div ref={rootRef} className={`top-controls mobile-controls${playing ? ' mobile-controls--playing' : ''}`}>
      {playing && onLeave && <LeaveGameButton onLeave={onLeave} pending={leaving} error={leaveError} solo={solo} />}
      {!home && <button type="button" className="ctrl-btn" onClick={toggleMute}
        aria-label={muted ? t('enableSound') : t('muteSound')}>
        <Icon name={muted ? 'mute' : 'volume'} size={18} />
      </button>}
      {!playing && <>
        {onCommunity && <button type="button" className="ctrl-btn ctrl-community" onClick={onCommunity} aria-label={t('communityTitle')} title={t('communityTitle')}>
          <Icon name="users" size={24} />
        </button>}
        <button ref={triggerRef} type="button" className="ctrl-btn" aria-expanded={open}
          aria-controls={panelId} aria-label={t('settingsLabel')} onClick={() => setOpen(!open)}>
          <svg className="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {home ? <><path d="m10.14 5.05-.12-2.34h3.96l-.12 2.34a7.2 7.2 0 0 1 3.23 1.86l1.97-1.27 1.98 3.42-2.09 1.08a7.2 7.2 0 0 1 0 3.72l2.09 1.08-1.98 3.42-1.97-1.27a7.2 7.2 0 0 1-3.23 1.86l.12 2.34h-3.96l.12-2.34a7.2 7.2 0 0 1-3.23-1.86l-1.97 1.27-1.98-3.42 2.09-1.08a7.2 7.2 0 0 1 0-3.72L2.96 9.06l1.98-3.42 1.97 1.27a7.2 7.2 0 0 1 3.23-1.86Z"/><circle cx="12" cy="12" r="3"/></> : <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor"/><circle cx="15" cy="17" r="3" fill="currentColor"/></>}
          </svg>
        </button>
        {open && <div id={panelId} className="mobile-controls-panel" role="group" aria-label={t('settingsLabel')}>
          {home && <button type="button" onClick={toggleMute}><Icon name={muted ? 'mute' : 'volume'} size={18} />{muted ? t('enableSound') : t('muteSound')}</button>}
          <button type="button" onClick={toggleTheme}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
            {theme === 'dark' ? t('lightMode') : t('darkMode')}
          </button>
          <button type="button" onClick={toggleLang}>
            <span aria-hidden="true">{langLabel}→{nextLang}</span>{t('langSwitchLabel')}
          </button>
        </div>}
      </>}
    </div>
  );
});

export const SoloToggle = memo(function SoloToggle({ solo, onChange }) {
  const { t } = useI18n();
  return (
    <div className="solo-toggle" role="group" aria-label={`${t('multiplayer')} / ${t('solo')}`}>
      <button
        type="button"
        className={!solo ? 'active' : ''}
        aria-pressed={!solo}
        onClick={() => onChange(false)}
      >
        {t('multiplayer')}
      </button>
      <button
        type="button"
        className={solo ? 'active' : ''}
        aria-pressed={solo}
        onClick={() => onChange(true)}
      >
        {t('solo')}
      </button>
    </div>
  );
});

// "Guess the player" rounds carry an optional photo, shown fully sharp
// throughout the round, then with its required CC attribution once revealed.
export const PlayerPhoto = memo(function PlayerPhoto({ image, credit, timeLeft, timeLimit, revealed }) {
  if (!image) return null;
  return (
    <div className="player-photo-wrap">
      <img src={image} alt="Guess the player" className="player-photo" />
      {revealed && credit && <div className="photo-credit">{credit}</div>}
    </div>
  );
});

// Post-match level-up ring: a conic-gradient arc (no SVG needed) showing
// progress toward the next level, with the level number in the center.
export const LevelRing = memo(function LevelRing({ level, xpIntoLevel, xpForLevel }) {
  const pct = xpForLevel ? Math.round((xpIntoLevel / xpForLevel) * 100) : 0;
  return (
    <div className="level-ring" style={{ background: `conic-gradient(var(--accent) ${pct}%, rgba(255,255,255,0.15) ${pct}%)` }}>
      <div className="level-ring-inner">{level}</div>
    </div>
  );
});

// A single home-screen topic tile: square icon + label underneath, matching
// the original QuizUp's dense topic grid rather than a big descriptive card.
// `cover` (a real photo already in the game's own asset set) replaces the
// flat gradient with a full-bleed illustration — the emoji `icon` is only
// shown on tiles WITHOUT a cover, so a photo tile isn't cluttered with a
// small floating emoji on top of the artwork.
export const CategoryTile = memo(function CategoryTile({ c, onClick, disabled }) {
  const cover = getTopicCover(c);
  return (
    <button className="topic-tile" onClick={onClick} disabled={disabled}>
      <span
        className={`tile-icon-sq ${c.grad} ${cover ? 'has-cover' : ''}`}
        style={cover ? { '--cover-focal': cover.focal, '--cover-fit': cover.fit || 'cover' } : undefined}
      >
        <span className="tile-monogram tile-cover-fallback">{topicMark(c.label)}</span>
        {cover ? (
          <img
            src={cover.src}
            srcSet={cover.srcSet}
            sizes="(max-width: 600px) 50vw, 320px"
            alt=""
            className="tile-cover-img"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(event) => { event.currentTarget.hidden = true; }}
          />
        ) : c.logo ? (
          <img src={c.logo} alt={c.label} className="tile-logo-img" />
        ) : null}
      </span>
      <span className="tile-label">{c.label}</span>
    </button>
  );
});

// A big "family" card — the QuizUp-style broad topic (Sport, Music...) that
// opens onto every specific quiz inside it, rather than listing all quizzes
// flat on one screen.
export const FamilyTile = memo(function FamilyTile({ fam, label, desc, count, onClick }) {
  const symbols = { sport: 'trophy', football: 'football', cinema: 'cinema', series: 'television', music: 'music', sagas: 'orbit', manga: 'book', gaming: 'gamepad', culture: 'globe', qui_suis_je: 'search' };
  return (
    <button className="family-tile" data-family={fam.key} onClick={onClick}>
      <span className={`family-icon ${fam.grad}`}><Icon name={symbols[fam.key]} size={28} /></span>
      <span className="family-info">
        <span className="family-label">{label}</span>
        <span className="family-desc">{desc}</span>
      </span>
      <span className="family-count">{count}</span>
    </button>
  );
});

// Shared by Home's "All Topics" section and the Themes screen's overview —
// keeps both in sync instead of duplicating the same map/props in two files.
export const FamilyGrid = memo(function FamilyGrid({ onSelect }) {
  const { t } = useI18n();
  return (
    <div className="family-list">
      {FAMILIES.map((fam) => (
        <FamilyTile key={fam.key} fam={fam} label={famLabel(t, fam.key)} desc={famLabel(t, fam.key, 'Desc')}
          count={t('quizCount', { n: categoriesInFamily(fam.key).length })}
          onClick={() => onSelect(fam.key)} />
      ))}
    </div>
  );
});

export const SearchBar = memo(function SearchBar({ value, onChange, placeholder, describedBy }) {
  return (
    <div className="search-bar">
      <span className="search-icon" aria-hidden="true"><Icon name="search" size={17} /></span>
      <input
        className="search-input"
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        aria-describedby={describedBy}
      />
    </div>
  );
});

export const NavBar = memo(function NavBar({ active, onNav, onQuickMatch, onInviteFriend, onJoinFriend, unreadCount = 0, pending = false }) {
  const { t } = useI18n();
  const [playOpen, setPlayOpen] = useState(false);
  return (<>
    <nav className="navbar" aria-label={t('navHome')}>
      <button aria-current={active === 'home' ? 'page' : undefined} className={`nav-item ${active === 'home' ? 'active' : ''}`} onClick={() => onNav('home')}>
        <span className="nav-ic"><Icon name="home" size={20} /></span><span className="nav-lbl">{t('navHome')}</span>
      </button>
      <button aria-current={active === 'categories' ? 'page' : undefined} className={`nav-item ${active === 'categories' ? 'active' : ''}`} onClick={() => onNav('categories')}>
        <span className="nav-ic"><Icon name="themes" size={20} /></span><span className="nav-lbl">{t('navThemes')}</span>
      </button>
      <button className="nav-bolt" onClick={() => setPlayOpen(true)} aria-haspopup="dialog" aria-expanded={playOpen} disabled={pending} aria-label={t('playNow')}><Icon name="bolt" size={22} /><span className="nav-play-label">{t('play')}</span></button>
      <button aria-current={active === 'messages' ? 'page' : undefined} className={`nav-item ${active === 'messages' ? 'active' : ''}`} onClick={() => onNav('messages')}>
        <span className="nav-ic"><Icon name="chat" size={20} />{unreadCount > 0 && <b className="nav-unread" aria-label={`${unreadCount} messages non lus`}>{unreadCount > 99 ? '99+' : unreadCount}</b>}</span><span className="nav-lbl">Messages</span>
      </button>
      <button aria-current={active === 'profile' ? 'page' : undefined} className={`nav-item ${active === 'profile' ? 'active' : ''}`} onClick={() => onNav('profile')}>
        <span className="nav-ic"><Icon name="profile" size={20} /></span><span className="nav-lbl">{t('navProfile')}</span>
      </button>
    </nav>
    {playOpen && <PlaySheet pending={pending} onClose={() => setPlayOpen(false)} onDuel={() => { setPlayOpen(false); onQuickMatch('duel'); }} onSolo={() => { setPlayOpen(false); onQuickMatch('solo'); }} onInvite={() => { setPlayOpen(false); onInviteFriend?.(); }} onJoin={() => { setPlayOpen(false); onJoinFriend?.(); }} />}
  </>);
});


