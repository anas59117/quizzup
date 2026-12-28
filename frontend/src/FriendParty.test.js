import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from './i18n';
import { FriendPartyPicker, FriendPartyLobby, PartyInvitationList, mergeRoomInvitation, pendingRoomInvitations } from './FriendParty';
import { PlayerHud } from './multiplayer';
import { QuestionContent } from './enhanced-QuestionContent';
import { GameFeelProvider } from './GameFeelProvider';

jest.mock('./sounds', () => ({ correct: jest.fn(), wrong: jest.fn(), tick: jest.fn() }));
let root, container;
const friends = ['Léa', 'SamiLeChampionTrèsLong', 'Inès', 'Hugo'].map((name, i) => ({ id: `friend-${i}`, name, avatar: ['owl', 'fox', 'ninja', 'robot'][i], online: i < 3 }));
const invite = (status = 'pending', target = friends[2]) => ({ id: `invite-${target.id}`, code: 'INTERNAL', host: { id: 'host', name: 'Alex', avatar: 'robot' }, target, status, categoryKey: 'sports', createdAt: Date.now(), expiresAt: Date.now() + 60000 });
const players = [{ id: 'host-seat', clientId: 'host', name: 'Alex', avatar: 'robot' }, ...friends.map((friend, i) => ({ ...friend, clientId: friend.id, id: `seat-${i}` }))];
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.setItem('quizzup-lang', 'fr');
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); jest.useRealTimers(); });
const render = child => act(() => root.render(<I18nProvider>{child}</I18nProvider>));
const click = element => act(() => element.click());
const button = text => [...document.querySelectorAll('button')].find(item => item.textContent.includes(text));
const selectInput = (input, value) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });

test('opening picker creates nothing; selects 1–3 real friends and submits their stable IDs', () => {
  const submit = jest.fn(); render(<FriendPartyPicker friends={friends} onInvite={submit} onBack={jest.fn()} />);
  expect(submit).not.toHaveBeenCalled(); expect(button('Inviter').disabled).toBe(true);
  const rows = [...container.querySelectorAll('.party-friend')];
  click(rows[0]); expect(button('Inviter un ami').disabled).toBe(false);
  click(rows[1]); click(rows[2]); expect(rows[3].disabled).toBe(true);
  expect(container.textContent).toContain('Vous serez 4 au total.');
  click(button('Inviter 3 amis')); expect(submit).toHaveBeenCalledWith(friends.slice(0, 3).map(friend => friend.id));
  click(rows[1]); expect(rows[3].disabled).toBe(false);
  expect(container.querySelector('.party-friend strong[title]').title).toBe('Léa');
  expect(container.querySelector('input[maxlength]')).toBeNull();
});

test('accent-insensitive friend search preserves selection and an honest no-result state', () => {
  render(<FriendPartyPicker friends={friends} onBack={jest.fn()} />);
  click(container.querySelector('.party-friend'));
  selectInput(container.querySelector('input'), 'lea');
  expect(container.querySelectorAll('.party-friend')).toHaveLength(1);
  expect(container.querySelector('.party-friend').getAttribute('aria-pressed')).toBe('true');
  selectInput(container.querySelector('input'), 'nobody');
  expect(container.textContent).toContain('Aucun ami ne correspond');
  expect(container.querySelectorAll('.party-selected .player-avatar')).toHaveLength(1);
});

test('empty picker, keyboard back, pending and replacement capacity stay actionable', () => {
  const back = jest.fn(), find = jest.fn();
  render(<FriendPartyPicker friends={[]} onBack={back} onFindFriends={find} error="Erreur explicite" />);
  expect(container.textContent).toContain('Ajoute des amis'); click(button('Trouver des amis')); expect(find).toHaveBeenCalledTimes(1);
  expect(container.querySelector('[role=alert]').textContent).toBe('Erreur explicite');
  act(() => container.querySelector('main').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  expect(back).toHaveBeenCalledTimes(1);
  render(<FriendPartyPicker friends={friends} maxSelection={1} excludedIds={[friends[0].id]} pending onBack={back} />);
  expect(container.querySelectorAll('.party-friend')).toHaveLength(3);
  expect([...container.querySelectorAll('.party-friend')].every(item => item.disabled)).toBe(true);
});

test('invitation receipt never accepts; only explicit join or decline acts and expired invitations disappear', () => {
  jest.useFakeTimers(); const accept = jest.fn(), decline = jest.fn(); const invitation = invite();
  render(<PartyInvitationList invitations={[invitation]} onAccept={accept} onDecline={decline} />);
  expect(accept).not.toHaveBeenCalled(); expect(decline).not.toHaveBeenCalled();
  expect(container.textContent).not.toContain('INTERNAL');
  click(button('Rejoindre')); expect(accept).toHaveBeenCalledWith(invitation.id);
  click(button('Refuser')); expect(decline).toHaveBeenCalledWith(invitation.id);
  act(() => jest.advanceTimersByTime(60001));
  expect(button('Rejoindre')).toBeUndefined(); expect(container.textContent).toContain('Aucune invitation');
});

test('incoming updates replace by ID, invalidate declined invitations and refresh from reconnect snapshot', () => {
  let state = mergeRoomInvitation([], invite());
  state = mergeRoomInvitation(state, { ...invite(), categoryKey: 'gaming' });
  expect(state).toHaveLength(1); expect(state[0].categoryKey).toBe('gaming');
  state = mergeRoomInvitation(state, invite('cancelled'));
  expect(pendingRoomInvitations(state)).toEqual([]);
  render(<PartyInvitationList invitations={[]} />); expect(container.textContent).toContain('Aucune invitation');
  render(<PartyInvitationList invitations={[invite()]} pending />);
  expect(button('Rejoindre').disabled).toBe(true);
  render(<PartyInvitationList invitations={[invite('unavailable')]} />); expect(button('Rejoindre')).toBeUndefined();
});

test.each([2, 3, 4])('lobby starts with %i connected participants and only host can mutate', count => {
  const start = jest.fn(), cancel = jest.fn();
  render(<FriendPartyLobby players={players.slice(0, count)} invitations={[]} isHost canStart onStart={start} onCancel={cancel} myId="host-seat" />);
  expect(container.querySelectorAll('.party-seat:not(button)')).toHaveLength(count);
  expect(container.textContent).toContain(`${count}/4 présents`);
  expect(container.textContent).not.toContain('INTERNAL');
  click(button(`Lancer à ${count}`)); expect(start).toHaveBeenCalledTimes(1);
  click(button('Quitter le salon')); expect(cancel).toHaveBeenCalledTimes(1);
  render(<FriendPartyLobby players={players.slice(0, count)} invitations={[]} isHost={false} canStart />);
  expect(button('Lancer')).toBeUndefined(); expect(button('Modifier')).toBeUndefined(); expect(button('Ajouter')).toBeUndefined();
});

test('pending invitation exposes replacement, cancellation and early-start consequence; joined deduplicates invite', () => {
  const replace = jest.fn(), cancel = jest.fn(); const invitation = invite();
  render(<FriendPartyLobby players={players.slice(0, 3)} invitations={[invitation]} isHost canStart onReplace={replace} onCancelInvite={cancel} />);
  expect(container.querySelectorAll('.party-seat')).toHaveLength(4);
  expect(container.textContent).toContain('Invitation envoyée'); expect(container.textContent).toContain('seront annulées');
  click(button('Remplacer')); expect(replace).toHaveBeenCalledWith(invitation);
  click(button('Annuler')); expect(cancel).toHaveBeenCalledWith(invitation.id);
  render(<FriendPartyLobby players={players.slice(0, 4)} invitations={[{ ...invitation, status: 'accepted' }]} isHost canStart />);
  expect(container.querySelectorAll('.party-seat')).toHaveLength(4);
  expect(container.textContent).not.toContain('Invitation envoyée');
});

test('declined and unavailable invitations stay explained without ghost accepted players or inflated seats', () => {
  render(<FriendPartyLobby players={players.slice(0, 2)} invitations={[invite('declined'), invite('unavailable', friends[3]), invite('accepted', friends[1])]} isHost />);
  expect(container.textContent).toContain('Invitation refusée'); expect(container.textContent).toContain('Indisponible');
  expect(container.querySelectorAll('.party-seat:not(button)')).toHaveLength(4);
  expect(container.querySelectorAll('.party-seat')).toHaveLength(4);
  expect(button('Remplacer')).toBeDefined();
  expect(button('Lancer à 2').disabled).toBe(true);
});

test('disconnected participants are excluded from launch count and host-only topic changes send selected key', () => {
  const change = jest.fn();
  render(<FriendPartyLobby players={[players[0], { ...players[1], connected: false }]} categoryKey="sports" onCategoryChange={change} isHost canStart={false} />);
  expect(button('Lancer à 1').disabled).toBe(true); expect(container.textContent).toContain('Reconnexion');
  click(button('Modifier'));
  act(() => { const select = container.querySelector('select'); select.value = 'gaming'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(change).toHaveBeenCalledWith('gaming');
});

test.each([2, 3])('group HUD keeps %i opponent seats ordered and conceals every correctness flag until reveal', count => {
  const props = { me: { name: 'Alex', avatar: 'robot', correct: true, answered: true, score: 36 }, others: friends.slice(0, count).map(friend => ({ ...friend, correct: false, answered: true, score: 24 })) };
  render(<PlayerHud {...props} />);
  const names = () => [...container.querySelectorAll('.hud-chip-name')].map(item => item.textContent);
  const before = names(); expect(container.querySelectorAll('.correct,.wrong')).toHaveLength(0);
  expect(container.querySelector('.duel-hud--group')).not.toBeNull();
  render(<PlayerHud {...props} revealing />); expect(names()).toEqual(before);
  expect(container.querySelector('.hud-chip.mine').dataset.state).toBe('correct');
  expect(container.querySelector('.hud-chip:not(.mine)').dataset.state).toBe('wrong');
});

test('group acknowledgement stays neutral across answer, score, accessible feedback and effects until common reveal', () => {
  const props = { question: { question: 'Qui ?', answers: ['A', 'B', 'C', 'D'], timeLimit: 10, round: 1, totalRounds: 6 },
    timeLeft: 7, selected: 0, avatar: 'robot', name: 'Alex', score: 40, answer: jest.fn(), GameChat: () => null,
    opponents: friends.slice(0, 2).map(friend => ({ ...friend, answered: true, score: 15 })),
    reveal: { round: 1, yourCorrect: true, yourAnswer: 0, correctIndex: 0, pointsEarned: 12, yourScore: 40 } };
  render(<GameFeelProvider><QuestionContent {...props} /></GameFeelProvider>);
  expect(container.querySelector('.answer.selected')).not.toBeNull(); expect(container.querySelector('.answer.correct,.answer.wrong')).toBeNull();
  expect(container.querySelector('.hud-chip.mine .hud-chip-score').textContent).toBe('28');
  expect(container.querySelector('.mobile-answer-feedback').textContent).toContain('Réponse enregistrée3/3 joueurs ont répondu');
  expect(container.querySelector('.qu-float-point-global')).toBeNull();
  render(<GameFeelProvider><QuestionContent {...props} reveal={{ ...props.reveal, others: [] }} /></GameFeelProvider>);
  expect(container.querySelector('.answer.correct')).not.toBeNull();
  expect(container.querySelector('.hud-chip.mine .hud-chip-score').textContent).toBe('40');
});
