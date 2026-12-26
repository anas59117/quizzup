// Direction: editorial gaming — rose invitations, real topic covers, honest scores.
// Rules: outcomes come from the server; incomplete results stay unlabelled.
// Signature: a compact cover-led match record inside the conversation.
import React from 'react';
import { Icon, CATEGORIES } from './ui';
import { localizedTopicTitle } from './topicTitles';
import { getTopicCover } from './topicCovers';
import { PlayerAvatar } from './PlayerAvatar';

export function duelOutcome(result, clientId) {
  if (Array.isArray(result.outcomes)) return result.outcomes.find(item => item.id === clientId)?.outcome;
  const scores = result.scores;
  if (!Array.isArray(scores) || scores.length !== 2 || scores[0].id === scores[1].id || !scores.every(item => Number.isFinite(item.score))) return undefined;
  const own = scores.find(item => item.id === clientId), other = scores.find(item => item.id !== clientId);
  return own && other ? own.score === other.score ? 'tie' : own.score > other.score ? 'win' : 'loss' : undefined;
}
export function DuelTopicHeading({ categoryKey, lang, label }) {
  const category = CATEGORIES.find(item => item.key === categoryKey);
  const cover = category && getTopicCover(category);
  return <div className="messenger-duel-topic"><span className="messenger-topic-cover" aria-hidden="true">{cover?.src ? <img src={cover.src} alt="" loading="lazy"/> : <Icon name="bolt" size={24}/>}</span><span>{label && <small>{label}</small>}<h3>{category ? localizedTopicTitle(category, lang) : categoryKey || 'Quiz'}</h3></span></div>;
}
const extraCopy = {
  fr: { victory: 'Victoire !', defeat: 'Défaite', tie: 'Égalité', forfeit: 'Duel terminé par forfait.', unavailable: 'Ce quiz n’est plus disponible.', waiting: name => `En attente de ${name}`, sending: 'Envoi…', failure: 'Envoi non confirmé. Tu peux réessayer.', play: 'Accepter et jouer' },
  en: { victory: 'Victory!', defeat: 'Defeat', tie: 'Draw', forfeit: 'Duel ended by forfeit.', unavailable: 'This quiz is no longer available.', waiting: name => `Waiting for ${name}`, sending: 'Sending…', failure: 'Delivery is not confirmed. You can retry.', play: 'Accept and play' },
  es: { victory: '¡Victoria!', defeat: 'Derrota', tie: 'Empate', forfeit: 'Duelo terminado por abandono.', unavailable: 'Este cuestionario ya no está disponible.', waiting: name => `Esperando a ${name}`, sending: 'Enviando…', failure: 'Envío sin confirmar. Puedes reintentarlo.', play: 'Aceptar y jugar' },
};
export function MessengerDuelInvitation({ message, social, peer, lang, copy: c }) {
  const challenge = message.challenge; if (!challenge) return null;
  const x = extraCopy[lang] || extraCopy.fr;
  const waiting = challenge.status === 'pending' && new Date(challenge.expiresAt).getTime() > Date.now();
  const status = challenge.status === 'pending' && !waiting ? 'expired' : challenge.status;
  const busy = social.pendingActions?.[challenge.id] || social.duelAction?.status === 'pending';
  const available = CATEGORIES.some(item => item.key === challenge.category);
  return <section className="messenger-duel" aria-label={c.invite}>
    <span className="messenger-kicker"><Icon name="bolt" size={16}/>{c.invite}</span>
    <DuelTopicHeading categoryKey={challenge.category} lang={lang}/>
    <p>{waiting && challenge.fromId === social.clientId ? x.waiting(peer?.name || c.title) : c[status] || status}</p>
    <small className="messenger-duel-mode">{challenge.mode === 'async' ? c.asyncMode : c.liveMode}</small>
    {waiting && challenge.toId === social.clientId && <div className="messenger-actions">
      <button disabled={busy || !social.connected || !available} onClick={() => social.respondChallenge(challenge.id, true)}>{busy ? x.sending : challenge.mode === 'async' ? c.accept : x.play}</button>
      <button className="quiet" disabled={busy || !social.connected} onClick={() => social.respondChallenge(challenge.id, false)}>{c.decline}</button>
    </div>}
    {challenge.mode === 'async' && (status === 'accepted' || (waiting && challenge.fromId === social.clientId) || status === 'completed') && <button disabled={!social.connected || social.asyncPending?.[challenge.id]} onClick={() => social.playAsyncChallenge(challenge.id)}>{status === 'completed' ? c.result : social.asyncRuns?.[challenge.id]?.status === 'waiting' ? c.asyncWaiting : c.asyncPlay}</button>}
    {['completed', 'declined', 'expired'].includes(status) && available && <button disabled={!social.connected || busy} onClick={() => social.createChallenge(peer.id, challenge.category, challenge.mode || 'live')}>{c.rematch}</button>}
    {!available && <p>{x.unavailable}</p>}
  </section>;
}
export function MessengerDuelResult({ message, social, peer, lang, copy: c, ownAvatar }) {
  const result = message.result || {}, x = extraCopy[lang] || extraCopy.fr;
  const own = result.scores?.find(item => item.id === social.clientId)?.score;
  const other = result.scores?.find(item => item.id === peer?.id)?.score;
  const outcome = duelOutcome(result, social.clientId);
  const title = outcome === 'win' ? x.victory : outcome === 'loss' ? x.defeat : outcome === 'tie' ? x.tie : c.completed;
  const available = CATEGORIES.some(item => item.key === result.category);
  const action = social.duelAction?.targetId === peer?.id && social.duelAction?.category === result.category ? social.duelAction : null;
  return <section className="messenger-duel messenger-result" aria-label={c.result}>
    <span className="messenger-kicker"><Icon name="trophy" size={16}/>{c.completed}</span>
    <DuelTopicHeading categoryKey={result.category} lang={lang}/><h4 className="messenger-outcome">{title}</h4>
    {Number.isFinite(own) && Number.isFinite(other) && <div className="messenger-result-players">
      <span>{ownAvatar ? <PlayerAvatar avatar={ownAvatar}/> : <Icon name="user" size={40}/>}<small>{c.you}</small><strong>{own}</strong></span><b aria-hidden="true">–</b><span><PlayerAvatar avatar={peer?.avatar}/><small>{peer?.name}</small><strong>{other}</strong></span>
    </div>}
    {['opponent_disconnected', 'opponent_left', 'forfeit'].includes(result.reason) && <p>{x.forfeit}</p>}
    {available ? <button disabled={!social.connected || action?.status === 'pending'} onClick={() => social.createChallenge(peer.id, result.category)}>{action?.status === 'pending' ? x.sending : c.rematch}</button> : <p>{x.unavailable}</p>}
    {action?.status === 'error' && <p role="alert">{x.failure}</p>}
  </section>;
}
