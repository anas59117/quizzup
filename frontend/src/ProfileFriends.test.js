import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {I18nProvider} from './i18n';
import {ProfileFriends} from './ProfileFriends';
import {useSocial} from './social';
let container,root,social,socket;
function Harness(){social=useSocial(socket,'self');return <ProfileFriends social={social} clientId="self"/>;}
beforeEach(()=>{global.IS_REACT_ACT_ENVIRONMENT=true;jest.useFakeTimers();localStorage.setItem('quizzup-lang','fr');socket={current:{readyState:1,send:jest.fn()}};container=document.createElement('div');document.body.append(container);root=createRoot(container);act(()=>root.render(<I18nProvider><Harness/></I18nProvider>));act(()=>container.querySelector('.profile-add-friend').click());});
afterEach(()=>{act(()=>root.unmount());container.remove();jest.useRealTimers();});
const payloads=()=>socket.current.send.mock.calls.map(([value])=>JSON.parse(value));
function search(name='Sam'){
 const input=document.querySelector('#friend-player-name');
 act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,name);input.dispatchEvent(new Event('input',{bubbles:true}));});
 act(()=>jest.advanceTimersByTime(300));return payloads().filter(x=>x.type==='friend_search').at(-1);
}
function results(request,relationship='none'){
 act(()=>social.handleMessage({type:'friend_search_results',query:request.query,requestId:request.requestId,players:[{id:'canonical-friend',name:'Sam',avatar:'owl',relationship}]}));
}
test('username search sends only the chosen canonical ID, and confirms only after acknowledgement',()=>{
 const request=search();expect(request).toMatchObject({type:'friend_search',query:'Sam',requestId:expect.any(String)});
 expect(document.body.textContent).not.toContain('Mon code ami');results(request);
 act(()=>document.querySelector('.friend-search-player button').click());
 expect(payloads().at(-1)).toEqual({type:'friend_request',targetId:'canonical-friend'});
 expect(document.querySelector('[role="dialog"]').textContent).not.toContain('Demande envoyée');
 act(()=>social.handleMessage({type:'friend_request_sent',targetId:'canonical-friend'}));
 expect(document.querySelector('[role="dialog"]').textContent).toContain('Demande envoyée');
});
test('older search responses cannot restore a previous query; incoming requests use accept',()=>{
 const older=search('Sam');const latest=search('Cam');results(older);
 expect(document.querySelector('.friend-search-player')).toBeNull();
 results(latest,'incoming');act(()=>document.querySelector('.friend-search-player button').click());
 expect(payloads().at(-1)).toEqual({type:'friend_accept',requesterId:'canonical-friend'});
});
test('rate limits and a missing acknowledgement preserve the query and release retry controls',()=>{
 const request=search();results(request);act(()=>document.querySelector('.friend-search-player button').click());
 act(()=>social.handleMessage({type:'rate_limited',code:'FRIEND_REQUEST_RATE_LIMITED'}));
 expect(document.querySelector('#friend-player-name').value).toBe('Sam');
 expect(document.querySelector('.friend-search-player button').disabled).toBe(false);
 expect(document.querySelector('[role="alert"]').textContent).toContain('Patiente');
 act(()=>document.querySelector('.friend-search-player button').click());act(()=>jest.advanceTimersByTime(10000));
 expect(document.querySelector('.friend-search-player button').disabled).toBe(false);
 expect(document.querySelector('[role="alert"]').textContent).toContain('confirmée');
});
