import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useGameSocket } from './useGameSocket';

const photo = `/profile-photos/${'a'.repeat(24)}-${'b'.repeat(32)}.jpg`;
let root, container, transport, sockets, originalWebSocket;
const user = { uid: 'verified-owner', getIdToken: async () => 'verified-token' };
class BrowserSocket {
  constructor() { this.readyState = 0; this.messages = []; sockets.push(this); }
  send(value) { this.messages.push(JSON.parse(value)); }
  async open() { this.readyState = 1; await this.onopen(); }
  receive(message) { this.onmessage({ data: JSON.stringify(message) }); }
  close() { this.readyState = 3; this.onclose?.(); }
}
function Harness({ name = 'Old name', avatar = 'robot', lang }) {
  transport = useGameSocket({ name, avatar, lang, firebaseUser: user, shouldRecover: true,
    onMessageRef: { current: () => {} }, onFatalError: jest.fn(), onPendingClear: jest.fn() });
  return null;
}
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers(); sockets = [];
  originalWebSocket = global.WebSocket; global.WebSocket = BrowserSocket;
  container = document.createElement('div'); document.body.appendChild(container);
  root = createRoot(container); act(() => root.render(<Harness />));
});
afterEach(() => {
  act(() => root.unmount()); container.remove();
  global.WebSocket = originalWebSocket; jest.useRealTimers();
});
async function identify(socket) {
  await act(async () => socket.open());
  act(() => socket.receive({ type: 'identified', reconnected: false, roomReconnected: false }));
}

test('identified connection transmits edited name and uploaded photo without changing authenticated client ID', async () => {
  act(() => transport.connect({ type: 'identify' }));
  await identify(sockets[0]);
  act(() => transport.connect({ type: 'profile_update', name: 'Alex', avatar: photo, clientId: 'spoofed' }));
  expect(sockets[0].messages.at(-1)).toEqual({ type: 'profile_update', name: 'Alex', avatar: photo, clientId: user.uid });
  act(() => transport.connect({ type: 'profile_update', name: 'Alex', avatar: 'fox' }));
  expect(sockets[0].messages.at(-1).avatar).toBe('fox');
});

test('queued profile mutation retains its photo and edited name through reconnect and identity rerender', async () => {
  act(() => transport.connect({ type: 'identify' }));
  await identify(sockets[0]);
  act(() => sockets[0].close());
  act(() => jest.advanceTimersByTime(250));
  expect(sockets).toHaveLength(2);
  act(() => transport.connect({ type: 'profile_update', name: 'Alex', avatar: photo }));
  act(() => root.render(<Harness name="Restored name" avatar="owl" />));
  await identify(sockets[1]);
  expect(sockets[1].messages[0]).toMatchObject({ type: 'identify', name: 'Restored name', avatar: 'owl', idToken: 'verified-token' });
  expect(sockets[1].messages[1]).toEqual({ type: 'profile_update', name: 'Alex', avatar: photo, clientId: user.uid });
});

test('gameplay actions continue using current identity defaults rather than supplied stale fields', async () => {
  act(() => transport.connect({ type: 'join', name: 'stale', avatar: 'fox', clientId: 'spoofed' }));
  await identify(sockets[0]);
  expect(sockets[0].messages.at(-1)).toEqual({ type: 'join', name: 'Old name', avatar: 'robot', clientId: user.uid, lang: 'fr' });
});

test('English UI identifies and starts games in English without translating answer indices', async () => {
  act(() => root.render(<Harness lang="en" />));
  act(() => transport.connect({ type: 'solo', category: 'science' }));
  await identify(sockets[0]);
  expect(sockets[0].messages[0]).toMatchObject({ type: 'identify', lang: 'en' });
  expect(sockets[0].messages[1]).toMatchObject({ type: 'solo', category: 'science', lang: 'en' });
  act(() => transport.send({ type: 'answer', answerIndex: 2 }));
  expect(sockets[0].messages.at(-1)).toEqual({ type: 'answer', answerIndex: 2 });
});

test('a language toggle updates future choices without re-identifying or reopening the socket', async () => {
  act(() => transport.connect({ type: 'identify' }));
  await identify(sockets[0]);
  const before = sockets[0].messages.length;
  act(() => root.render(<Harness lang="en" />));
  expect(sockets).toHaveLength(1);
  expect(sockets[0].messages.slice(before)).toEqual([{ type: 'set_language', lang: 'en' }]);
  act(() => transport.send({ type: 'start_room', code: 'ABC123' }));
  expect(sockets[0].messages.at(-1)).toEqual({ type: 'start_room', code: 'ABC123', lang: 'en' });
});

test('queued gameplay keeps its selected language across a preference change and reconnect', async () => {
  act(() => root.render(<Harness lang="en" />));
  act(() => transport.connect({ type: 'join', category: 'movies' }));
  act(() => root.render(<Harness lang="fr" />));
  await identify(sockets[0]);
  expect(sockets[0].messages[0]).toMatchObject({ type: 'identify', lang: 'fr' });
  expect(sockets[0].messages.at(-1)).toMatchObject({ type: 'join', category: 'movies', lang: 'en' });
  act(() => root.render(<Harness lang="en" />));
  act(() => sockets[0].close());
  act(() => jest.advanceTimersByTime(250));
  await identify(sockets[1]);
  expect(sockets[1].messages[0]).toMatchObject({ type: 'identify', lang: 'en' });
});

test('a preference changed during the identify handshake is synchronized after acknowledgement', async () => {
  act(() => transport.connect({ type: 'identify' }));
  await act(async () => sockets[0].open());
  expect(sockets[0].messages[0]).toMatchObject({ type: 'identify', lang: 'fr' });
  act(() => root.render(<Harness lang="en" />));
  act(() => sockets[0].receive({ type: 'identified', reconnected: false, roomReconnected: false }));
  expect(sockets[0].messages.at(-1)).toEqual({ type: 'set_language', lang: 'en' });
});

test('unsupported UI languages keep the existing French question fallback', async () => {
  act(() => root.render(<Harness lang="es" />));
  act(() => transport.connect({ type: 'solo', category: 'movies' }));
  await identify(sockets[0]);
  expect(sockets[0].messages[0].lang).toBe('fr');
  expect(sockets[0].messages[1].lang).toBe('fr');
});
