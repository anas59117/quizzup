import React from 'react';
import { useI18n } from './i18n';
import './web-parity.css';

const COPY = {
  fr: { posts:'Mes publications',postsEmpty:'Tes publications apparaîtront ici.',addFriend:'Ajouter un ami',sent:'Demande envoyée',rejected:'Cette demande n’a pas pu être envoyée.',offline:'Connexion indisponible. Réessaie.',pending:'Envoi en cours…',allFriends:'Voir tous',lessFriends:'Réduire',perTopic:'Ton niveau dans chaque quiz',explored:'Thèmes explorés',mastered:'Thèmes maîtrisés',discover:'À découvrir',level:'Niveau',correct:'de bonnes réponses',distinct:'questions différentes',provisional:'Ton niveau se précise en jouant.',help:'Le niveau évolue avec tes réponses et la difficulté des questions.',start:'Joue pour découvrir ton niveau dans ce thème.',reached:n=>`Niveau ${n} atteint !`,progress:'Ton niveau dans ce thème',tiers:{discovery:'Découverte',intermediate:'Confirmé',advanced:'Avancé',expert:'Expert'} },
  en: { posts:'My posts',postsEmpty:'Your posts will appear here.',addFriend:'Add a friend',sent:'Request sent',rejected:'The request could not be sent.',offline:'Connection unavailable. Please retry.',pending:'Sending…',allFriends:'See all',lessFriends:'Show less',perTopic:'Your level in each quiz',explored:'Topics explored',mastered:'Topics mastered',discover:'Not explored yet',level:'Level',correct:'correct',distinct:'different questions',provisional:'Your level becomes clearer as you play.',help:'Your level follows your answers and question difficulty.',start:'Play to discover your level in this topic.',reached:n=>`Level ${n} reached!`,progress:'Your level in this topic',tiers:{discovery:'Discovery',intermediate:'Intermediate',advanced:'Advanced',expert:'Expert'} },
  es: { posts:'Mis publicaciones',postsEmpty:'Tus publicaciones aparecerán aquí.',addFriend:'Añadir un amigo',sent:'Solicitud enviada',rejected:'No se pudo enviar la solicitud.',offline:'Conexión no disponible. Inténtalo de nuevo.',pending:'Enviando…',allFriends:'Ver todos',lessFriends:'Mostrar menos',perTopic:'Tu nivel en cada quiz',explored:'Temas explorados',mastered:'Temas dominados',discover:'Por descubrir',level:'Nivel',correct:'de respuestas correctas',distinct:'preguntas diferentes',provisional:'Tu nivel se precisa al jugar.',help:'El nivel evoluciona con tus respuestas y la dificultad de las preguntas.',start:'Juega para descubrir tu nivel en este tema.',reached:n=>`¡Nivel ${n} alcanzado!`,progress:'Tu nivel en este tema',tiers:{discovery:'Descubrimiento',intermediate:'Intermedio',advanced:'Avanzado',expert:'Experto'} },
};
export const profileCopy = lang => COPY[lang] || COPY.en;
const count = value => Math.max(0, Math.floor(Number(value) || 0));
export function masteryLevel(mastery, lang) {
  const c = profileCopy(lang);
  return mastery && Number.isFinite(mastery.level)
    ? `${c.level} ${Math.min(10, Math.max(1, Math.floor(mastery.level)))}` : c.discover;
}

// Experience totals remain server-side history, never a substitute for mastery.
export function PlayerProgress({ stats }) {
  const { lang } = useI18n(), c = profileCopy(lang);
  const summary = stats?.masterySummary;
  return <div className="mastery-summary" aria-label={c.perTopic}>
    <div><strong>{count(summary?.topicsPlayed)}</strong><span>{c.explored}</span></div>
    <div><strong>{count(summary?.mastered)}</strong><span>{c.mastered}</span></div>
  </div>;
}

export function TopicMasteryStatus({ mastery }) {
  const { lang } = useI18n(), c = profileCopy(lang);
  const known = mastery && Number.isFinite(mastery.level);
  const accuracy = Math.round(Math.max(0, Math.min(100, Number(mastery?.accuracy) || 0)));
  return <div className="mastery-status">
    <strong>{masteryLevel(mastery, lang)}</strong>
    {known ? <>
      <span className="mastery-tier">{c.tiers[mastery.tier] || c.tiers.discovery}</span>
      {count(mastery.distinctAnswered) > 0 && <p>{accuracy}% {c.correct} · {count(mastery.distinctAnswered)} {c.distinct}</p>}
      {mastery.provisional && <small>{c.provisional}</small>}
    </> : <p>{c.start}</p>}
    <small>{c.help}</small>
  </div>;
}

export function TopicMasteryResult({ progression, title }) {
  const { lang } = useI18n(), c = profileCopy(lang);
  if (!progression?.after || !Number.isFinite(progression.after.level)) return null;
  const improved = Number.isFinite(progression.before?.level) && progression.after.level > progression.before.level;
  return <section className="mastery-result" aria-label={c.progress}>
    {title && <p>{title}</p>}
    <h3>{improved ? c.reached(progression.after.level) : c.progress}</h3>
    <TopicMasteryStatus mastery={progression.after} />
  </section>;
}
