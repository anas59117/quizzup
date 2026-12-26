// Direction: editorial gaming — a quiet player directory with one rose action.
// Rules: names instead of codes; server-confirmed states; generous tap targets.
// Signature: portrait-led search results that make duplicate names distinguishable.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from './i18n';
import { Icon } from './ui';
import { PlayerAvatar, avatarId } from './PlayerAvatar';
import { normalizeFriendQuery } from './friend-search-data';
import './friend-search.css';

export const FRIEND_SEARCH_COPY = {
  fr: { title: 'Ajouter un ami', close: 'Fermer', label: 'Le pseudo de ton ami', placeholder: 'Rechercher un pseudo', help: 'Saisis son pseudo, puis ajoute le bon profil.', players: 'Joueurs', loading: 'Recherche…', empty: 'Aucun joueur trouvé. Vérifie son pseudo.', retry: 'Réessayer', error: 'Recherche indisponible. Réessaie dans un instant.', limited: 'Trop de recherches. Patiente un instant.', failed: 'La demande n’a pas été confirmée. Réessaie.', sending: 'Envoi…', add: 'Ajouter', accept: 'Accepter', friends: 'Amis', outgoing: 'Demande envoyée', offline: 'Reconnecte-toi pour rechercher un ami.', profile: 'Profil' },
  en: { title: 'Add a friend', close: 'Done', label: "Your friend’s player name", placeholder: 'Search a player name', help: 'Enter their player name, then add the right profile.', players: 'Players', loading: 'Searching…', empty: 'No players found. Check their player name.', retry: 'Try again', error: 'Search is unavailable. Try again shortly.', limited: 'Too many searches. Please wait a moment.', failed: 'The request was not confirmed. Please retry.', sending: 'Sending…', add: 'Add', accept: 'Accept', friends: 'Friends', outgoing: 'Request sent', offline: 'Reconnect to search for a friend.', profile: 'Profile' },
  es: { title: 'Añadir un amigo', close: 'Cerrar', label: 'El nombre de tu amigo', placeholder: 'Buscar un nombre', help: 'Escribe su nombre y añade el perfil correcto.', players: 'Jugadores', loading: 'Buscando…', empty: 'No hay jugadores. Comprueba su nombre.', retry: 'Reintentar', error: 'La búsqueda no está disponible. Inténtalo más tarde.', limited: 'Demasiadas búsquedas. Espera un momento.', failed: 'La solicitud no se ha confirmado. Reinténtalo.', sending: 'Enviando…', add: 'Añadir', accept: 'Aceptar', friends: 'Amigos', outgoing: 'Solicitud enviada', offline: 'Vuelve a conectarte para buscar amigos.', profile: 'Perfil' },
};

const portraitNames = {
  fr: ['renard','robot','cerveau','astronaute','ninja','dragon','chat','hibou','fantôme','lion'],
  en: ['fox','robot','brain','astronaut','ninja','dragon','cat','owl','ghost','lion'],
  es: ['zorro','robot','cerebro','astronauta','ninja','dragón','gato','búho','fantasma','león'],
};
function playerLabel(player, lang) {
  const names = portraitNames[lang] || portraitNames.fr;
  const ids = ['fox','robot','brain','astronaut','ninja','dragon','cat','owl','ghost','lion'];
  const portrait = player.avatar?.startsWith('/profile-photos/') ? (lang === 'fr' ? 'photo de profil' : lang === 'es' ? 'foto de perfil' : 'profile photo') : names[ids.indexOf(avatarId(player.avatar))];
  return `${player.name}, ${portrait}`;
}

export function FriendSearchSheet({ social, onClose }) {
  const { lang } = useI18n(), c = FRIEND_SEARCH_COPY[lang] || FRIEND_SEARCH_COPY.fr;
  const [query, setQuery] = useState('');
  const state = social.friendSearch || { players: [], pending: {} };
  const dialog = useRef(null), input = useRef(null), overlay = useRef(null);
  const search = social.searchFriends, clear = social.clearFriendSearch;
  useEffect(() => {
    clear?.(); const previous = document.activeElement;
    const siblings = [...document.body.children].filter(element => element !== overlay.current);
    const old = siblings.map(element => [element, element.inert]);
    siblings.forEach(element => { element.inert = true; }); input.current?.focus();
    return () => { clear?.(); old.forEach(([element, inert]) => { element.inert = inert; }); previous?.focus?.(); };
  }, [clear]);
  useEffect(() => {
    const q = normalizeFriendQuery(query); if (!q) return undefined;
    const timer = setTimeout(() => search?.(q), 300);
    return () => clearTimeout(timer);
  }, [query, search, social.connected]);
  const change = value => {
    const next = [...value].slice(0, 20).join(''); setQuery(next);
    social.prepareFriendSearch?.(next);
  };
  const keydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key !== 'Tab') return;
    const controls = [...dialog.current.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  };
  return createPortal(<div ref={overlay} className="friend-search-overlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialog} className="friend-search-sheet" role="dialog" aria-modal="true" aria-labelledby="friend-search-title" onKeyDown={keydown}>
      <header><span className="friend-search-eyebrow">QUIZZUP</span><button type="button" className="friend-search-close" onClick={onClose} aria-label={c.close}><Icon name="close" size={20}/></button><h2 id="friend-search-title">{c.title}</h2><p>{c.help}</p></header>
      <form onSubmit={event => { event.preventDefault(); search?.(normalizeFriendQuery(query)); }}>
        <label htmlFor="friend-player-name">{c.label}</label>
        <div className="friend-search-input"><Icon name="search" size={20}/><input ref={input} id="friend-player-name" type="search" value={query} onChange={event => change(event.target.value)} placeholder={c.placeholder} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}/></div>
      </form>
      {!social.connected && <p className="friend-search-notice" role="status">{c.offline}</p>}
      <div className="friend-search-results" aria-live="polite" aria-busy={!!state.loading}>
        {state.query && <h3>{c.players}</h3>}
        {state.loading ? <p role="status">{c.loading}</p> : state.error ? <div role="alert"><p>{state.error === 'FRIEND_SEARCH_RATE_LIMITED' ? c.limited : c.error}</p><button type="button" onClick={() => search?.(normalizeFriendQuery(query))}>{c.retry}</button></div> : state.query && !state.players?.length ? <p>{c.empty}</p> : state.players?.map(player => {
          const sending = state.pending?.[player.id], done = ['friends', 'outgoing'].includes(player.relationship);
          const label = sending ? c.sending : done ? c[player.relationship] : player.relationship === 'incoming' ? c.accept : c.add;
          return <div className="friend-search-player" key={player.id} role="group" aria-label={playerLabel(player,lang)}><span className="friend-search-portrait"><PlayerAvatar avatar={player.avatar}/></span><strong>{player.name}</strong>
            {done ? <span className="friend-search-confirmed"><Icon name="check" size={16}/>{label}</span> : <button type="button" disabled={!!sending || !social.connected} onClick={() => social.sendFriendSearchRequest?.(player.id)} aria-label={`${label} · ${playerLabel(player,lang)}`}>{label}</button>}
          </div>;
        })}
      </div>
      {state.actionError && <p className="friend-search-notice" role="alert">{state.actionError.includes('RATE_LIMITED') ? c.limited : c.failed}</p>}
    </section>
  </div>, document.body);
}
