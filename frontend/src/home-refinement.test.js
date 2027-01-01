import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from './i18n';
import { HomeContent, CategoriesContent } from './screens';
import { Messenger } from './Messenger';
import { NavBar, TopControls } from './ui';
let root, container;
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; localStorage.setItem('quizzup-lang','fr'); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(() => { act(() => root.unmount()); container.remove(); });
const render = element => act(() => root.render(<I18nProvider>{element}</I18nProvider>));
const click = text => act(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes(text)).click());

test('first home covers load eagerly, with high priority limited to the first row', () => {
  render(<HomeContent stats={{ followedThemes: ['kaamelott', 'bts', 'harry_potter', 'marvel'] }} />);
  const images = [...container.querySelectorAll('.topics-grid-v4 img')];
  expect(images).toHaveLength(4);
  expect(images.map(img => img.getAttribute('loading'))).toEqual(['eager', 'eager', 'eager', 'eager']);
  expect(images.map(img => img.getAttribute('fetchpriority'))).toEqual(['high', 'high', null, null]);
});

test('new players see the four most played quizzes first and can start one', () => {
  const start = jest.fn();
  render(<HomeContent stats={{}} startWithCategory={start} />);
  expect(container.querySelector('#home-my-themes').textContent).toBe('Les plus joués');
  expect([...container.querySelectorAll('.topics-grid-v4 .tile-v4')].map(card => card.dataset.topic))
    .toEqual(['drapeaux', 'harry_potter', 'culture_fr', 'capitales_du_monde']);
  act(() => container.querySelector('.topics-grid-v4 .tile-v4').click());
  expect(start).toHaveBeenCalledWith('drapeaux');
});

test('the starter selection and titles are available in English', () => {
  localStorage.setItem('quizzup-lang', 'en');
  render(<HomeContent stats={{}} />);
  expect(container.querySelector('#home-my-themes').textContent).toBe('Most played');
  const cards = [...container.querySelectorAll('.topics-grid-v4 .tile-v4')];
  expect(cards).toHaveLength(4);
  expect(cards[0].textContent).toContain('Flags of the World');
  expect(cards[2].textContent).toContain('French General Knowledge');
  expect(cards[3].textContent).toContain('World Capitals');
});

test('theme grids defer covers beyond their first four cards', () => {
  render(<CategoriesContent family="football" />);
  const cards = [...container.querySelectorAll('.tile-v4')];
  for (const [index, card] of cards.entries()) {
    const image = card.querySelector('img');
    if (!image) continue;
    expect(image.getAttribute('loading')).toBe(index < 4 ? 'eager' : 'lazy');
  }
});
test('personal topics precede distinct discovery and expose only known topic levels', () => {
  render(<HomeContent stats={{followedThemes:['rap_fr','minecraft'],recentThemes:[{key:'harry_potter',level:3}],topics:[{key:'rap_fr',level:5}]}} />);
  expect([...container.querySelectorAll('.topics-grid-v4 .tile-v4')].map(el=>el.dataset.topic)).toEqual(['rap_fr','minecraft','harry_potter','spider_man']);
  expect([...container.querySelectorAll('.personal-theme-level')].map(el=>el.textContent)).toEqual(['Niveau 5','Niveau 3']);
  const all = [...container.querySelectorAll('.tile-v4')].map(el=>el.dataset.topic); expect(new Set(all).size).toBe(all.length);
});

test('home names and real levels share a clickable caption outside the artwork', () => {
  const open = jest.fn();
  render(<HomeContent startWithCategory={open} stats={{ followedThemes: ['culture_fr', 'rap_fr'], topics: [{ key: 'culture_fr', level: 2 }] }} />);
  const card = container.querySelector('button[data-topic="culture_fr"]');
  const caption = card.querySelector('.tile-v4__caption');
  expect(caption.querySelector('.tile-v4__label').textContent).toBe('Culture Générale FR');
  expect(caption.querySelector('.personal-theme-level').textContent).toBe('Niveau 2');
  expect(card.querySelector('.tile-v4__art').contains(caption)).toBe(false);
  expect(container.querySelectorAll('.personal-theme-level')).toHaveLength(1);
  act(() => caption.querySelector('.personal-theme-level').click());
  expect(open).toHaveBeenCalledWith('culture_fr');
});

test('a failed home cover retains its separate title and quiz action', () => {
  const open = jest.fn();
  render(<HomeContent startWithCategory={open} stats={{ followedThemes: ['rap_fr'] }} />);
  const card = container.querySelector('button[data-topic="rap_fr"]');
  act(() => card.querySelector('img').dispatchEvent(new Event('error')));
  expect(card.querySelector('img')).toBeNull();
  expect(card.querySelector('.tile-v4__caption').textContent).toContain('Rap Français');
  act(() => card.click());
  expect(open).toHaveBeenCalledWith('rap_fr');
});
test('community teaser uses real content and opens its post', () => {
  const open=jest.fn(); render(<HomeContent stats={{}} communityPost={{id:'real',authorName:'Nadia',authorAvatar:'fox',category:'rap_fr',text:'Ton meilleur concert ?',commentsCount:7}} onOpenCommunity={open} />);
  expect(container.querySelector('.home-community-teaser').textContent).toContain('Nadia');
  expect(container.querySelector('.home-community-teaser').textContent).toContain('7 réponses');
  expect(container.querySelector('.home-community-avatar .player-avatar').dataset.avatar).toBe('fox');
  click('Ton meilleur concert'); expect(open).toHaveBeenCalledWith('real');
});
test('home exposes a community shortcut before search and keeps section headings semantic', () => {
  const community = jest.fn(), seeAll = jest.fn();
  render(<HomeContent stats={{}} onOpenCommunity={community} onSeeAll={seeAll} />);
  const actions = [...container.querySelectorAll('.home-actions button')];
  expect(actions[0].getAttribute('aria-label')).toBe('Communauté');
  act(() => actions[0].click());
  expect(community.mock.calls).toEqual([[]]);
  act(() => actions[1].click());
  expect(seeAll).toHaveBeenCalledWith(null, true);
  expect(container.querySelector('h1').className).toBe('screen-reader-only');
  expect([...container.querySelectorAll('section')].every(section => section.querySelector('h2')?.id === section.getAttribute('aria-labelledby'))).toBe(true);
  expect(container.querySelectorAll('.home-explore-row > section')).toHaveLength(2);
});

test('pending home keeps all six topic actions disabled and community available', () => {
  const start = jest.fn(), community = jest.fn();
  render(<HomeContent stats={{}} pending startWithCategory={start} onOpenCommunity={community} />);
  const cards = [...container.querySelectorAll('.tile-v4')];
  expect(cards).toHaveLength(6);
  expect(cards.every(card => card.disabled)).toBe(true);
  act(() => cards[0].click());
  expect(start).not.toHaveBeenCalled();
  act(() => container.querySelector('.home-community-teaser').click());
  expect(community).toHaveBeenCalledWith(undefined);
});

test('home settings show one gear and put sound inside', () => {
  const mute=jest.fn(),theme=jest.fn(); render(<TopControls home muted toggleMute={mute} theme="dark" toggleTheme={theme} />);
  expect(container.querySelectorAll('button')).toHaveLength(1); act(()=>container.querySelector('button').click()); click('Activer le son'); click('Mode clair');
  expect(mute).toHaveBeenCalledTimes(1); expect(theme).toHaveBeenCalledTimes(1); expect(container.textContent).toContain('Changer de langue');
});
test('messages has current-page state and capped unread badge; play choices call real callbacks', () => {
  const quick=jest.fn(),invite=jest.fn(),join=jest.fn(); render(<NavBar active="messages" unreadCount={123} onNav={jest.fn()} onQuickMatch={quick} onInviteFriend={invite} onJoinFriend={join} />);
  expect(container.querySelector('[aria-current=page]').textContent).toContain('Messages'); expect(container.querySelector('.nav-unread').textContent).toBe('99+');
  for (const label of ['Solo','Duel rapide','Jouer avec des amis','Invitations reçues']) { act(()=>container.querySelector('.nav-bolt').click()); click(label); expect(document.querySelector('[role=dialog]')).toBeNull(); }
  expect(quick.mock.calls).toEqual([['solo'],['duel']]); expect(invite).toHaveBeenCalledTimes(1); expect(join).toHaveBeenCalledTimes(1);
});
test('sheet traps focus and Escape restores trigger', () => {
  render(<NavBar onNav={jest.fn()} onQuickMatch={jest.fn()} />); const trigger=container.querySelector('.nav-bolt'); trigger.focus(); act(()=>trigger.click());
  const dialog=document.querySelector('[role=dialog]'), buttons=[...dialog.querySelectorAll('button')]; expect(document.activeElement).toBe(buttons[0]);
  act(()=>buttons[0].dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}))); expect(document.activeElement).toBe(buttons[buttons.length-1]);
  act(()=>dialog.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))); expect(document.querySelector('[role=dialog]')).toBeNull(); expect(document.activeElement).toBe(trigger);
});

test('pending play action is disabled and sheet Back dismisses before navigation', () => {
  render(<NavBar onNav={jest.fn()} onQuickMatch={jest.fn()} pending />);
  expect(container.querySelector('.nav-bolt').disabled).toBe(true);
  render(<NavBar onNav={jest.fn()} onQuickMatch={jest.fn()} />);
  act(()=>container.querySelector('.nav-bolt').click());
  const back = new Event('quizzup-play-back',{cancelable:true});
  act(()=>window.dispatchEvent(back));
  expect(back.defaultPrevented).toBe(true); expect(document.querySelector('[role=dialog]')).toBeNull();
  act(()=>container.querySelector('.nav-bolt').click());
  act(()=>document.querySelector('.play-sheet-backdrop').click());
  expect(document.querySelector('[role=dialog]')).toBeNull();
});


test('Escape closes Play over the real Messages inbox without navigating Home', () => {
  const social = { friends: [], requests: [], conversations: [], messages: {}, connected: true,
    requestConversations: jest.fn(), closeConversation: jest.fn(), closeAsyncChallenge: jest.fn() };
  function InboxWithNavigation() {
    const [stage, setStage] = React.useState('messages');
    return <>{stage === 'messages' && <Messenger social={social} onBack={() => setStage('home')} />}<NavBar active={stage} onNav={setStage} onQuickMatch={jest.fn()} /></>;
  }
  render(<InboxWithNavigation />);
  const trigger = container.querySelector('.nav-bolt');
  trigger.focus(); act(() => trigger.click());
  expect(document.querySelector('[role=dialog]')).not.toBeNull();
  act(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  expect(document.querySelector('[role=dialog]')).toBeNull();
  expect(container.querySelector('.messenger-inbox')).not.toBeNull();
  expect(container.querySelector('[aria-current=page]').textContent).toBe('Messages');
  expect(document.activeElement).toBe(trigger);
});
