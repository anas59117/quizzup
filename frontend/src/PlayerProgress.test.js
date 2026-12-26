import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {I18nProvider} from './i18n';
import {PlayerProgress,TopicMasteryStatus,TopicMasteryResult} from './PlayerProgress';
let root,container;
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;localStorage.setItem('quizzup-lang','fr');container=document.createElement('div');document.body.append(container);root=createRoot(container);});
afterEach(()=>{act(()=>root.unmount());container.remove();});
const render=node=>act(()=>root.render(<I18nProvider>{node}</I18nProvider>));
test('profile uses authoritative topic mastery instead of legacy global XP',()=>{
 render(<PlayerProgress stats={{level:90,xp:999999,masterySummary:{topicsPlayed:8,mastered:2}}}/>);
 expect(container.textContent).toContain('8Thèmes explorés');expect(container.textContent).toContain('2Thèmes maîtrisés');
 expect(container.textContent).not.toMatch(/XP|999999|Niveau 90/);expect(container.querySelector('progress')).toBeNull();
});
test('unknown mastery is not invented from a legacy level',()=>{
 render(<TopicMasteryStatus/>);expect(container.textContent).toContain('À découvrir');expect(container.textContent).not.toContain('Niveau 1');
});
test('confirmed topic progress names the earned level and actual question evidence',()=>{
 render(<TopicMasteryResult progression={{before:{level:4},after:{level:5,tier:'advanced',accuracy:86,distinctAnswered:42,provisional:false}}} title="Sciences"/>);
 expect(container.textContent).toContain('Niveau 5 atteint');expect(container.textContent).toContain('86%');expect(container.textContent).toContain('42 questions différentes');
 render(<TopicMasteryResult progression={{after:{level:5,tier:'advanced'}}}/>);expect(container.textContent).not.toContain('atteint');
});
