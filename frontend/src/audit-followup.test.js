import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider } from './i18n';
import { CategoriesContent, ProfileContent } from './screens';
import { CategoryTile,FAMILIES } from './ui';
import { CategoryTileV4 } from './CategoryTileV4';
import { HomeLoading } from './HomeLoading';

let root, container;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.setItem('quizzup-lang','fr');container=document.createElement('div');document.body.append(container);root=createRoot(container);});
afterEach(()=>{act(()=>root.unmount());container.remove();});
const render=element=>act(()=>root.render(<I18nProvider>{element}</I18nProvider>));
const social={friends:[],requests:[],outgoingRequests:new Set()};
const profileProps={name:'Alex',avatar:'robot',clientId:'self',stats:{level:4,masterySummary:{topicsPlayed:2,mastered:0},masteryTopics:[{key:'rap_fr',mastery:{level:3,distinctAnswered:28}},{key:'minecraft',mastery:{level:2,distinctAnswered:12}}]},social};

test('profile exposes own publications and server-confirmed topic mastery without XP clutter',()=>{
 const open=jest.fn();render(<ProfileContent {...profileProps} onOpenOwnPosts={open} stats={{...profileProps.stats,games:12,xpIntoLevel:1260,xpForLevel:2400}} />);
 expect(container.querySelector('.profile-player-progress').textContent).toContain('2Thèmes explorés');
 expect(container.querySelector('.mastery-summary').textContent).not.toContain('1260');
 const posts=container.querySelector('.profile-own-posts');expect(posts).not.toBeNull();
 act(()=>posts.click());expect(open).toHaveBeenCalledTimes(1);
 expect([...container.querySelectorAll('button')].some(b=>b.textContent.includes('Modifier'))).toBe(true);
});

test('profile shows a compact friend preview and keeps the full list reachable',()=>{
 const friends=Array.from({length:6},(_,i)=>({id:'friend'+i,name:'Ami '+i,avatar:'fox'}));
 render(<ProfileContent {...profileProps} social={{...social,friends}} />);
 expect(container.querySelectorAll('.profile-friend-portrait')).toHaveLength(4);
 const all=container.querySelector('.profile-friends-all');expect(all).not.toBeNull();act(()=>all.click());
 expect(container.querySelector('.friends-screen').textContent).toContain('Ami 5');
 expect(container.querySelector('.profile-add-friend').textContent).toContain('Ajouter un ami');
});

test('profile themes identify the quiz and level and open the chosen quiz',()=>{
 const open=jest.fn();render(<ProfileContent {...profileProps} onOpenTopic={open} />);
 const topics=container.querySelectorAll('.pf-theme-tile');
 expect(topics[0].textContent).toContain('Rap Français');expect(topics[0].textContent).toContain('Niveau 3');
 expect(topics[1].textContent).toContain('Minecraft');act(()=>topics[1].click());expect(open).toHaveBeenCalledWith('minecraft');
});

test('player progression comes before Google backup and the account callback still works',()=>{
 const link=jest.fn();render(<ProfileContent {...profileProps} linkGoogle={link} />);
 const button=container.querySelector('.profile-account-action');expect(button.disabled).toBe(false);expect(button.textContent).toContain('Sauvegarder ma progression avec Google');
 expect(container.querySelector('.pf-level-card').compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 act(()=>button.click());expect(link).toHaveBeenCalledTimes(1);
 render(<ProfileContent {...profileProps} linkGoogle={link} linking />);expect(container.querySelector('.profile-account-action').disabled).toBe(true);
 render(<ProfileContent {...profileProps} linkGoogle={link} isGoogleLinked googleEmail="alex@example.test" />);
 expect(container.querySelector('.profile-account-action')).toBeNull();expect(container.querySelector('.profile-account-linked').textContent).toContain('alex@example.test');
});

test('a new player can start their first quiz before the Google backup action', () => {
  const discover = jest.fn();
  render(<ProfileContent {...profileProps} stats={{ level: 1, games: 0, topics: [] }} onDiscoverTopics={discover} />);
  const firstQuiz = container.querySelector('.profile-first-quiz');
  const backup = container.querySelector('.profile-account-action');
  expect(firstQuiz.compareDocumentPosition(backup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  act(() => firstQuiz.querySelector('button').click());
  expect(discover).toHaveBeenCalledTimes(1);
});

test('one category Back clears a global search and returns to all categories',()=>{
 function Browse(){const [family,setFamily]=React.useState('music');return <CategoriesContent family={family} onSelectFamily={setFamily} startWithCategory={jest.fn()} />;}
 render(<Browse />);expect(container.querySelectorAll('.back-link')).toHaveLength(1);expect(container.querySelector('.back-to-topics')).toBeNull();
 const input=container.querySelector('input[type=search]');expect(input.getAttribute('aria-describedby')).toBe('themes-search-scope');
 act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Minecraft');input.dispatchEvent(new Event('input',{bubbles:true}));});
 expect(container.querySelector('.tile-v4[data-topic=minecraft]')).not.toBeNull();
 act(()=>container.querySelector('.back-link').click());expect(input.value).toBe('');expect(container.querySelectorAll('.family-tile')).toHaveLength(FAMILIES.length);expect(container.querySelector('.back-link')).toBeNull();
});

test('legacy tags do not fabricate popularity or quiz-photo badges',()=>{
 for(const tag of ['🔥','📸']){render(<><CategoryTile c={{key:'booba',label:'Booba',family:'music',tag}} /><CategoryTileV4 c={{key:'booba',label:'Booba',family:'music',tag}} /></>);expect(container.querySelector('.tile-tag-badge,.tile-v4__badge')).toBeNull();expect(container.textContent).not.toMatch(/TOP|PHOTO/);}
});

test('session loading describes its state and offers no actions before recovery completes',()=>{
 render(<HomeLoading />);expect(container.querySelector('[aria-busy=true]')).not.toBeNull();expect(container.querySelector('[role=status]').textContent).toContain('Connexion');expect(container.querySelectorAll('button,a,input')).toHaveLength(0);
});
