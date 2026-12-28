// Direction: warm editorial — existing ivory surfaces, crimson selection, gold launch.
// Rules: real friends and portraits, explicit consent, stable participant seats.
// Signature: the selected portrait row becomes the same four-seat party grid.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from './i18n';
import { PlayerAvatar } from './PlayerAvatar';
import { BrandLogo } from './Brand';
import { CATEGORIES, Icon } from './ui';
import { localizedTopicTitle } from './topicTitles';
import { getTopicCover } from './topicCovers';
import './friend-party.css';

export function pendingRoomInvitations(invitations, now = Date.now()) {
  return invitations.filter(invite => invite.status === 'pending' && invite.expiresAt > now);
}

export function mergeRoomInvitation(invitations, invitation) {
  if (!invitation?.id) return invitations;
  return [...invitations.filter(item => item.id !== invitation.id), invitation];
}

export function PartyTheme({ categoryKey, onChange, disabled }) {
  const { t, lang } = useI18n();
  const [editing, setEditing] = useState(false);
  const category = CATEGORIES.find(item => item.key === categoryKey);
  const title = category ? localizedTopicTitle(category, lang) : t('randomTopic');
  const cover = category && getTopicCover(category);
  return <section className="party-theme" aria-label={t('partyTheme')}>
    {cover?.src ? <img src={cover.src} alt="" /> : <Icon name="themes" size={32} />}
    <strong>{title}</strong>
    {onChange && <button type="button" className="party-link" disabled={disabled} onClick={() => setEditing(!editing)} aria-expanded={editing}>{t('partyModify')}</button>}
    {editing && <label className="party-theme-editor">{t('partyTheme')}<select value={categoryKey || ''} disabled={disabled} onChange={event => { onChange(event.target.value || null); setEditing(false); }}>
      <option value="">{t('randomTopic')}</option>
      {CATEGORIES.map(item => <option key={item.key} value={item.key}>{localizedTopicTitle(item, lang)}</option>)}
    </select></label>}
  </section>;
}

export function FriendPartyPicker({ friends = [], categoryKey, onCategoryChange, onInvite, onBack, onFindFriends, pending, error, maxSelection = 3, excludedIds = [] }) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const eligible = friends.filter(friend => !excludedIds.includes(friend.id));
  const selected = eligible.filter(friend => selectedIds.includes(friend.id));
  const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase();
  const visible = eligible.filter(friend => normalized(friend.name).includes(normalized(query.trim())));
  const titleRef = useRef(null);
  useEffect(() => { titleRef.current?.focus(); }, []);
  const toggle = id => setSelectedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : ids.length < maxSelection ? [...ids, id] : ids);
  return <main className="container party-screen" id="main-content" onKeyDown={event => { if (event.key === 'Escape' && !pending) onBack(); }}>
    <header className="party-header"><button type="button" className="party-back" onClick={onBack} aria-label={t('back')}><Icon name="arrow" /></button><BrandLogo /></header>
    <h1 ref={titleRef} tabIndex={-1}>{t('partyPlayFriends')}</h1>
    <p className="party-subtitle">{t('partyChooseUpTo', { n: maxSelection })}</p>
    <PartyTheme categoryKey={categoryKey} onChange={onCategoryChange} disabled={pending} />
    <label className="party-search"><Icon name="search" /><span className="screen-reader-only">{t('partySearch')}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('partySearch')} /></label>
    <div className="party-list-heading"><h2>{t('partyMyFriends')}</h2><span aria-live="polite">{t('partySelected', { n: selected.length })}</span></div>
    <div className="party-friends">
      {visible.map(friend => {
        const checked = selectedIds.includes(friend.id);
        return <button type="button" key={friend.id} className={`party-friend${checked ? ' is-selected' : ''}`} aria-pressed={checked} disabled={pending || (!checked && selected.length >= maxSelection)} onClick={() => toggle(friend.id)}>
          <PlayerAvatar avatar={friend.avatar} /><span className="party-friend-copy"><strong title={friend.name}>{friend.name}</strong><small><span className={`party-presence${friend.online ? ' is-online' : ''}`} />{t(friend.online ? 'online' : 'offline')}</small></span><span className="party-check" aria-hidden="true">{checked && <Icon name="check" />}</span>
        </button>;
      })}
      {!visible.length && <div className="party-empty"><p>{t(eligible.length ? 'partyNoSearchResults' : 'partyNoFriends')}</p>{!friends.length && onFindFriends && <button type="button" className="party-link" onClick={onFindFriends}>{t('partyFindFriends')}</button>}</div>}
    </div>
    <footer className="party-picker-footer">
      <div className="party-selected" aria-hidden="true">{selected.map(friend => <PlayerAvatar key={friend.id} avatar={friend.avatar} />)}</div>
      {error && <p className="party-error" role="alert">{error}</p>}
      <button type="button" className="party-primary" disabled={pending || !selected.length} onClick={() => onInvite(selected.map(friend => friend.id))}>{pending ? t('partySending') : t('partyInviteCount', { n: selected.length })}</button>
      <p className="party-subtitle">{t('partyTotal', { n: selected.length + 1 })}</p>
    </footer>
  </main>;
}

export function PartyInvitationList({ invitations = [], onAccept, onDecline, pending, compact = false }) {
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const active = pendingRoomInvitations(invitations, now);
  if (compact && !active.length) return null;
  const content = <section className={`party-incoming${compact ? ' party-incoming--toast' : ''}`} aria-label={t('partyInvitations')}>
    {!compact && <h1 tabIndex={-1}>{t('partyInvitations')}</h1>}
    {!active.length && <p className="party-empty">{t('partyNoInvitations')}</p>}
    {active.map(invite => <article className="party-invite" key={invite.id}>
      <div className="party-invite-host"><PlayerAvatar avatar={invite.host.avatar} /><div><strong>{invite.host.name}</strong><p>{t('partyInvitesYou')}</p></div></div>
      <PartyTheme categoryKey={invite.categoryKey} />
      <div className="party-invite-actions"><button type="button" className="party-primary" disabled={pending} onClick={() => onAccept(invite.id)}>{t('partyJoin')}</button><button type="button" className="party-link" disabled={pending} onClick={() => onDecline(invite.id)}>{t('partyDecline')}</button></div>
    </article>)}
  </section>;
  return compact ? createPortal(content, document.body) : content;
}

export function FriendPartyLobby({ players = [], invitations = [], isHost, canStart, myId, categoryKey, onCategoryChange, onStart, onCancel, onCancelInvite, onReplace, onAddFriends, pending, error }) {
  const { t } = useI18n();
  const connected = players.filter(player => player.connected !== false).length;
  const playerIds = new Set(players.map(player => player.clientId));
  const candidates = invitations.filter(invite => !playerIds.has(invite.target.id) && invite.status !== 'accepted');
  const liveSeats = candidates.filter(invite => invite.status === 'pending');
  const historical = candidates.filter(invite => invite.status !== 'pending').sort((a, b) => b.createdAt - a.createdAt);
  const seats = [...liveSeats, ...historical].filter((invite, index, list) => list.findIndex(item => item.target.id === invite.target.id) === index).slice(0, Math.max(0, 4 - players.length));
  const available = Math.max(0, 4 - players.length - liveSeats.length);
  const statusKey = status => ({ pending: 'partyInviteSent', declined: 'partyDeclined', cancelled: 'partyCancelled', expired: 'partyExpired', unavailable: 'partyUnavailable' }[status] || 'partyUnavailable');
  return <main id="main-content" className="container party-screen party-lobby">
    <header className="party-header"><button type="button" className="party-back" onClick={onCancel} aria-label={t('back')}><Icon name="arrow" /></button><BrandLogo /></header>
    <div className="party-lobby-heading"><h1>{t('partyLobby')}</h1><span>{t('partyPresentCount', { n: connected })}</span></div>
    <h2 className="party-wait-title">{t(liveSeats.length ? 'partyStillWaiting' : connected >= 2 ? 'partyReady' : 'partyWaitingFriends')}</h2>
    <p className="party-subtitle">{t(connected >= 2 ? 'partyCanStartCount' : 'partyNeedTwo', { n: connected })}</p>
    <PartyTheme categoryKey={categoryKey} onChange={isHost ? onCategoryChange : undefined} disabled={pending} />
    <div className="party-seats" aria-live="polite">
      {players.map((player, index) => <article className={`party-seat${player.id === myId ? ' is-me' : ''}`} key={player.id}>
        <div className="lobby-ava"><PlayerAvatar avatar={player.avatar} /></div><strong title={player.name}>{player.name}</strong>
        <small>{index === 0 ? t(isHost ? 'partyHost' : 'partyHostOther') : player.id === myId ? t('you') : '\u00a0'}</small><span className={player.connected === false ? 'party-seat-status' : 'party-seat-status is-joined'}>{player.connected === false ? t('partyReconnecting') : t('partyJoined')}</span>
      </article>)}
      {seats.map(invite => <article className="party-seat" key={invite.id}>
        <div className="lobby-ava"><PlayerAvatar avatar={invite.target.avatar} /></div><strong title={invite.target.name}>{invite.target.name}</strong><span className="party-seat-status">{t(statusKey(invite.status))}</span>
        {isHost && <div className="party-seat-actions"><button type="button" className="party-outline" disabled={pending} onClick={() => onReplace(invite)}>{t('partyReplace')}</button>{invite.status === 'pending' && <button type="button" className="party-link" disabled={pending} onClick={() => onCancelInvite(invite.id)}>{t('cancel')}</button>}</div>}
      </article>)}
      {isHost && available > 0 && players.length + seats.length < 4 && <button type="button" className="party-seat party-seat-add" onClick={onAddFriends} disabled={pending}><Icon name="users" size={32} /><span>{t('partyAddFriends')}</span></button>}
    </div>
    <p className="party-rules">{t('partyRules')}</p>
    {error && <p className="party-error" role="alert">{error}</p>}
    {isHost ? <><button type="button" className="party-primary party-launch" disabled={!canStart || connected < 2 || pending} onClick={onStart}><Icon name="bolt" />{t('partyStartCount', { n: connected })}</button>{liveSeats.length > 0 && <p className="party-subtitle">{t('partyEarlyStart')}</p>}</> : <p className="party-subtitle">{t('waitingHost')}</p>}
    <button type="button" className="party-link party-exit" onClick={onCancel}>{t('partyLeave')}</button>
  </main>;
}
