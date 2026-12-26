import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useSocial } from './social';

let root, container, social, messages, socketRef;
function Harness({ lang = 'fr' }) {
  social = useSocial(socketRef, 'me', lang);
  return null;
}
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  messages = [];
  socketRef = { current: { readyState: 1, send: value => messages.push(JSON.parse(value)) } };
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Harness lang="en" />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  jest.useRealTimers();
});

test('English challenges are created, accepted and opened with the selected question language', () => {
  act(() => social.createChallenge('peer', 'science', 'async'));
  expect(messages.at(-1)).toMatchObject({ type: 'challenge_create', targetId: 'peer', category: 'science', mode: 'async', lang: 'en', requestId: expect.any(String) });
  act(() => social.respondChallenge('challenge', true));
  expect(messages.at(-1)).toMatchObject({ type: 'challenge_respond', challengeId: 'challenge', accept: true, lang: 'en', requestId: expect.any(String) });
  act(() => social.playAsyncChallenge('challenge'));
  expect(messages.at(-1)).toMatchObject({ type: 'async_challenge_play', challengeId: 'challenge', lang: 'en' });
});

test('duel retries reuse their request ID and unrelated acknowledgements cannot confirm them', () => {
  act(() => social.createChallenge('peer', 'science', 'live'));
  const first = messages.at(-1);
  act(() => social.handleMessage({ type: 'dm_sent', requestId: 'stale', message: { id: 'old', fromId: 'me', toId: 'peer' } }));
  expect(social.duelAction.status).toBe('pending');
  act(() => jest.advanceTimersByTime(12000));
  expect(social.duelAction.status).toBe('error');
  act(() => social.createChallenge('peer', 'science', 'live'));
  expect(messages.at(-1).requestId).toBe(first.requestId);
  act(() => social.handleMessage({ type: 'dm_sent', requestId: first.requestId, message: { id: 'confirmed', fromId: 'me', toId: 'peer' } }));
  expect(social.duelAction.status).toBe('confirmed');
});

test('language changes leave the active async question and deadline unchanged while new requests use the latest preference', () => {
  act(() => social.playAsyncChallenge('challenge'));
  act(() => social.handleMessage({ type: 'async_challenge_state', challengeId: 'challenge', status: 'playing', round: 0,
    question: { round: 0, question: 'Which city?', answers: ['Paris', 'Rome', 'Oslo', 'Lima'], remainingMs: 10000, opensInMs: 2050 } }));
  const attempt = social.asyncRuns.challenge;
  act(() => root.render(<Harness lang="fr" />));
  expect(social.asyncRuns.challenge).toBe(attempt);
  expect(social.asyncRuns.challenge.question.answers).toEqual(['Paris', 'Rome', 'Oslo', 'Lima']);
  act(() => social.answerAsyncChallenge('challenge', 0, 2));
  expect(messages.at(-1)).toMatchObject({ type: 'async_challenge_answer', challengeId: 'challenge', round: 0, answerIndex: 2, lang: 'fr' });
  act(() => social.handleMessage({ type: 'identified' }));
  expect(messages.filter(m => m.type === 'async_challenge_play').at(-1)).toMatchObject({ challengeId: 'challenge', lang: 'fr' });
});

test('unsupported UI languages select French questions and ordinary messages remain unchanged', () => {
  act(() => root.render(<Harness lang="es" />));
  act(() => social.createChallenge('peer', 'science', 'live'));
  expect(messages.at(-1).lang).toBe('fr');
  act(() => social.sendDM('peer', 'Hello'));
  expect(messages.at(-1)).not.toHaveProperty('lang');
});
