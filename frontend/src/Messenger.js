// Direction: warm editorial — ivory paper, charcoal ink, QuizzUp red.
// Rules: clear type, quiet hairlines, honest presence and persistent conversations.
// Signature: rose duel invitations embedded in the personal conversation.
import React, { useState, useEffect, useRef } from 'react';
import { useI18n } from './i18n';
import { Icon, CATEGORIES } from './ui';
import { PlayerAvatar } from './PlayerAvatar';
import { FriendInviteActions } from './FriendInviteActions';
import { SOCIAL_COPY } from './social-copy';
import './messenger.css';
import { AsyncChallenge } from './AsyncChallenge';
import { FriendSearchSheet, FRIEND_SEARCH_COPY } from './FriendSearchSheet';
import { MessengerDuelInvitation, MessengerDuelResult, DuelTopicHeading } from './MessengerDuelCards';
import { localizedTopicTitle } from './topicTitles';
import './messenger-parity.css';

export function Messenger({ social, onBack, onOpenPlayer, onInviteFriend, onJoinFriend, pending, initialPeerId, initialChallengePeer, onChallengeOpened, ownAvatar }) {
  const { lang } = useI18n();
  const c = SOCIAL_COPY[lang] || SOCIAL_COPY.fr;
  const [query, setQuery] = useState('');
  const [drafts, setDrafts] = useState({});
  const [chooser, setChooser] = useState(false);
  const [addingFriend, setAddingFriend] = useState(false);
  const [themeQuery, setThemeQuery] = useState('');
  const chooserRequest = useRef(null);
  const friendCopy = FRIEND_SEARCH_COPY[lang] || FRIEND_SEARCH_COPY.fr;
  const [mode, setMode] = useState('live');
  const asyncId = social.activeAsyncChallengeId;
  const [sendError, setSendError] = useState(false);
  const endRef = useRef(null);
  const submitted = useRef({});
  const shellRef = useRef(null);
  const id = social.activeConversationId;
  const messages = social.messages?.[id] || [];
  const conversations = social.conversations || [];
  const peers = [...new Map([...conversations.map(item => item.peer), ...social.friends].filter(Boolean).map(peer => [peer.id, peer])).values()];
  const peer = peers.find(item => item.id === id);
  const draft = drafts[id] || '';
  const back = () => { if (asyncId) social.closeAsyncChallenge(); else if (addingFriend) setAddingFriend(false); else if (chooser) setChooser(false); else if (id) social.closeConversation(); else onBack?.(); };
  useEffect(() => {
    social.requestConversations();
    if (initialPeerId) social.openConversation(initialPeerId);
    return () => { social.closeAsyncChallenge?.(); social.closeConversation(); };
    // A mounted messenger owns the visible thread; initial peer is consumed once.
    // eslint-disable-next-line
  }, []);
  useEffect(() => { setChooser(false); setSendError(false); }, [id]);
  useEffect(() => {
    if (!id || initialChallengePeer !== id) return;
    setMode('live');
    setChooser(true);
    onChallengeOpened?.();
  }, [id, initialChallengePeer, onChallengeOpened]);
  useEffect(() => {
    const pending = submitted.current[id];
    if (pending && messages.some(message => message.fromId === social.clientId && message.text === pending.text && !pending.ids.has(message.id))) {
      setDrafts(previous => previous[id]?.trim() === pending.text ? { ...previous, [id]: '' } : previous);
      delete submitted.current[id];
    }
  }, [id, messages, social.clientId]);
  useEffect(() => {
    const children = [...(shellRef.current?.children || [])].filter(child => !child.classList.contains('messenger-sheet') && !child.classList.contains('async-duel'));
    children.forEach(child => { child.inert = chooser || !!asyncId; });
    return () => children.forEach(child => { child.inert = false; });
  }, [chooser, asyncId]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => shellRef.current?.style.setProperty('--ms-viewport', `${viewport?.height || window.innerHeight}px`);
    update(); viewport?.addEventListener('resize', update);
    return () => viewport?.removeEventListener('resize', update);
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [id, messages.length]);
  useEffect(() => {
    const escape = event => { if (event.key === 'Escape') { event.preventDefault(); back(); } };
    const browserBack = event => {
      if (asyncId || chooser || id) { event.preventDefault(); back(); }
    };
    window.addEventListener('quizzup-messenger-back',browserBack);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('quizzup-messenger-back', browserBack);
    };
  });
  const date = value => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString(lang, { day: 'numeric', month: 'short' });
  };
  const time = value => {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  };
  const preview = message => !message ? c.newMessage : message.kind === 'challenge' ? c.invite : message.kind === 'result' ? c.result : message.text;
  const chooseTheme = category => {
    if (social.createChallenge(id, category, mode)) chooserRequest.current = { peer: id, category, mode };
  };
  useEffect(() => {
    const request = chooserRequest.current, action = social.duelAction;
    if (request && action?.status === 'confirmed' && action.targetId === request.peer && action.category === request.category && action.mode === request.mode) { setChooser(false); chooserRequest.current = null; }
  }, [social.duelAction]);
  const send = event => {
    event.preventDefault();
    if (!draft.trim() || social.pendingActions?.[id]) return;
    if (social.sendDM(id, draft)) { submitted.current[id] = { text: draft.trim(), ids: new Set(messages.map(message => message.id)) }; setSendError(false); }
    else setSendError(true);
  };
  return <main id="main-content" tabIndex={-1} ref={shellRef} className={`messenger ${id ? 'is-thread' : ''}`} aria-labelledby="messages-title">
    <header className="messenger-header">
      <button className="messenger-icon" aria-label={c.back} onClick={back}><span aria-hidden="true">←</span></button>
      {id ? <button className="messenger-peer" disabled={!onOpenPlayer} onClick={() => onOpenPlayer?.(id)} aria-label={`${c.profile} · ${peer?.name || ''}`}>
        <span className="messenger-avatar"><PlayerAvatar avatar={peer?.avatar} /></span><span><strong>{peer?.name || c.title}</strong><small>{peer?.online ? c.online : c.offline}</small></span>
      </button> : <div><span className="messenger-kicker">{c.eyebrow}</span><h1 id="messages-title" tabIndex={-1}>{c.title}{social.unreadCount > 0 && <span className="messenger-total">{social.unreadCount}</span>}</h1></div>}
      {!id && <button className="messenger-add-friend" type="button" onClick={() => setAddingFriend(true)}><Icon name="users" size={18}/><span>{friendCopy.title}</span></button>}
      {id && <button className="messenger-challenge" onClick={() => { setMode('live'); setChooser(true); }} aria-label={c.challenge}><Icon name="bolt" size={19} /><span>{c.challenge}</span></button>}
    </header>
    {id && <h1 id="messages-title" tabIndex={-1} className="screen-reader-only">{c.title} · {peer?.name || c.title}</h1>}
    {!social.connected && <p className="messenger-notice" role="status">{c.disconnected}</p>}
    {(social.error || sendError) && <div className="messenger-notice error" role="alert">{sendError ? c.failed : c.error}<button onClick={() => { setSendError(false); id ? social.requestHistory(id) : social.requestConversations(); }}>{c.retry}</button></div>}
    {id ? <>
      <div className="messenger-thread" role="log" aria-label={peer?.name || c.title} aria-live="polite">
        {social.hasMore?.[id] && <button className="messenger-more" disabled={social.loading?.[id]} onClick={() => social.requestHistory(id, messages[0]?.id)}>{c.more}</button>}
        {social.loading?.[id] && <p className="messenger-state" role="status">{c.loading}</p>}
        {!social.loading?.[id] && messages.length === 0 && <div className="messenger-empty"><Icon name="chat" size={34} /><h2>{c.start}</h2><p>{c.startHelp}</p></div>}
        {messages.map((message, index) => <React.Fragment key={message.id}>
          {(index === 0 || date(message.createdAt) !== date(messages[index - 1].createdAt)) && <p className="messenger-date">{date(message.createdAt)}</p>}
          <article className={`messenger-message ${message.fromId === social.clientId ? 'own' : ''}`}>
            {message.kind === 'challenge' ? <MessengerDuelInvitation message={message} social={social} peer={peer} lang={lang} copy={c}/> : message.kind === 'result' ? <MessengerDuelResult message={message} social={social} peer={peer} lang={lang} copy={c} ownAvatar={ownAvatar}/> : <p className="messenger-bubble">{message.text}</p>}
            <time dateTime={new Date(message.createdAt).toISOString()}>{time(message.createdAt)}</time>
          </article></React.Fragment>)}<div ref={endRef} />
      </div>
      <form className="messenger-composer" onSubmit={send}>
        <label className="messenger-sr" htmlFor="messenger-draft">{c.placeholder}</label>
        <textarea id="messenger-draft" rows={1} maxLength={200} value={draft} placeholder={c.placeholder} onChange={event => setDrafts(previous => ({ ...previous, [id]: event.target.value }))} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) send(event); }} />
        <button type="submit" disabled={!draft.trim() || !social.connected || social.pendingActions?.[id]} aria-label={social.pendingActions?.[id] ? c.sending : c.send}><Icon name="send" size={20} /></button>
      </form>
    </> : <div className={`messenger-inbox${peers.length === 0 ? ' is-empty' : ''}`}>
      <label className="messenger-search"><Icon name="search" size={20} /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={c.search} aria-label={c.search} /></label>
      {social.requests.length > 0 && <details className="messenger-requests" open><summary>{c.requests}<span>{social.requests.length}</span></summary>{social.requests.map(request => <div className="messenger-request" key={request.id}><span className="messenger-avatar"><PlayerAvatar avatar={request.avatar} /></span><strong>{request.name}</strong><button onClick={() => social.acceptFriend(request.id)}>{c.accept}</button><button aria-label={`${c.decline} ${request.name}`} onClick={() => social.declineFriend(request.id)}><Icon name="close" size={16} /></button></div>)}</details>}
      {social.loading?.conversations && <p className="messenger-state" role="status">{c.loading}</p>}
      {!social.loading?.conversations && peers.length === 0 && !query && <div className="messenger-empty"><span className="messenger-empty-symbol"><Icon name="chat" size={36} /></span><h2>{c.empty}</h2><p>{c.emptyHelp}</p></div>}
      {query && !peers.some(item => item.name?.toLocaleLowerCase().includes(query.toLocaleLowerCase())) && <p className="messenger-state">{c.noResults}</p>}
      <div className="messenger-conversations">{peers.filter(item => item.name?.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item => {
        const conversation = conversations.find(row => row.peer.id === item.id);
        return <button className="messenger-row" key={item.id} onClick={() => social.openConversation(item.id)}><span className={`messenger-avatar ${item.online ? 'online' : ''}`}><PlayerAvatar avatar={item.avatar} /></span><span className="messenger-row-copy"><strong>{item.name}</strong><span>{preview(conversation?.lastMessage)}</span><small>{item.online ? c.online : c.offline}</small></span><span className="messenger-row-meta"><time>{date(conversation?.lastMessage?.createdAt)}</time>{conversation?.unread > 0 && <b>{conversation.unread}</b>}</span></button>;
      })}</div>
      <FriendInviteActions onInviteFriend={onInviteFriend} onJoinFriend={onJoinFriend} pending={pending} />
    </div>}
    {chooser && <div className="messenger-sheet" role="dialog" aria-modal="true" aria-labelledby="messenger-choose" onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const buttons = [...event.currentTarget.querySelectorAll('button:not(:disabled)')];
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }}><header><h2 id="messenger-choose">{c.choose}</h2><button autoFocus className="messenger-icon" aria-label={c.cancel} onClick={() => setChooser(false)}><Icon name="close" size={20} /></button></header><div className="messenger-modes" role="group" aria-label={c.mode}><button aria-pressed={mode === 'live'} onClick={() => setMode('live')}>{c.liveMode}</button><button aria-pressed={mode === 'async'} onClick={() => setMode('async')}>{c.asyncMode}</button></div><p>{mode === 'async' ? c.asyncHelp : c.chooseHelp}</p><label className="messenger-search messenger-theme-search"><Icon name="search" size={18}/><input type="search" value={themeQuery} onChange={event => setThemeQuery(event.target.value)} placeholder={lang === 'fr' ? 'Rechercher un quiz' : lang === 'es' ? 'Buscar un tema' : 'Search topics'} aria-label={lang === 'fr' ? 'Rechercher un quiz' : lang === 'es' ? 'Buscar un tema' : 'Search topics'}/></label>{social.duelAction?.status === 'pending' && <p role="status">{c.sending}</p>}{social.duelAction?.status === 'error' && <p role="alert">{c.error}</p>}<div className="messenger-themes">{CATEGORIES.filter(category => localizedTopicTitle(category, lang).toLocaleLowerCase().includes(themeQuery.toLocaleLowerCase())).map(category => <button disabled={!social.connected || social.pendingActions?.[`challenge:${id}`]} key={category.key} onClick={() => chooseTheme(category.key)}><DuelTopicHeading categoryKey={category.key} lang={lang}/><Icon name="arrow" size={18} /></button>)}</div></div>}
    {addingFriend && <FriendSearchSheet social={social} onClose={() => setAddingFriend(false)}/>}
    {asyncId && <AsyncChallenge social={social} challengeId={asyncId} onClose={() => { social.closeAsyncChallenge(); shellRef.current?.querySelector('.messenger-challenge')?.focus(); }} />}
  </main>;
}
