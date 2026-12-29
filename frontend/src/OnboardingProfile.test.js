import { createOnboardingProfileController } from './OnboardingProfile';

function fixture(sendResult = true) {
  const sent = [], timers = [], saved = jest.fn(), states = [];
  const controller = createOnboardingProfileController({
    send: message => { sent.push(message); return sendResult; }, onSaved: saved,
    onState: state => states.push(state), setTimer: callback => { timers.push(callback); return timers.length; }, clearTimer: jest.fn(),
  });
  return { controller, sent, timers, saved, states };
}

test('a chosen onboarding nickname is persisted through profile_update before completion', () => {
  const x = fixture();
  expect(x.controller.request('  Quiz   Alice  ', 'robot')).toBe(true);
  expect(x.sent).toEqual([{ type: 'profile_update', name: 'Quiz Alice', avatar: 'robot' }]);
  expect(x.saved).not.toHaveBeenCalled();
  x.controller.consume({ type: 'identified', profile: { name: 'Joueur1234', avatar: 'robot' } });
  x.controller.consume({ type: 'profile_updated', profile: { name: 'Another name', avatar: 'robot' } });
  expect(x.saved).not.toHaveBeenCalled();
  x.controller.consume({ type: 'profile_updated', profile: { name: 'Quiz Alice', avatar: 'robot' } });
  expect(x.saved).toHaveBeenCalledWith({ name: 'Quiz Alice', avatar: 'robot' });
  expect(x.states.at(-1)).toEqual({ pending: false, error: null });
});

test('double submit and duplicate acknowledgements cannot finish onboarding twice', () => {
  const x = fixture(); x.controller.request('Alice', 'robot');
  expect(x.controller.request('Alice', 'robot')).toBe(false); expect(x.sent).toHaveLength(1);
  const ack = { type: 'profile_updated', profile: { name: 'Alice', avatar: 'robot' } };
  x.controller.consume(ack); x.controller.consume(ack); expect(x.saved).toHaveBeenCalledTimes(1);
});

test('a rejected nickname keeps onboarding incomplete and permits a corrected retry', () => {
  const x = fixture(); x.controller.request('Alice', 'robot');
  x.controller.consume({ type: 'profile_update_failed', code: 'CONTENT_NOT_ALLOWED' });
  expect(x.saved).not.toHaveBeenCalled();
  expect(x.states.at(-1)).toEqual({ pending: false, error: 'CONTENT_NOT_ALLOWED' });
  expect(x.controller.request('Bob', 'robot')).toBe(true);
  x.controller.consume({ type: 'profile_updated', profile: { name: 'Bob', avatar: 'robot' } });
  expect(x.saved).toHaveBeenCalledTimes(1);
});

test('offline transport and a missing acknowledgement show retryable errors without claiming a save', () => {
  const offline = fixture(false); expect(offline.controller.request('Alice', 'robot')).toBe(false);
  expect(offline.saved).not.toHaveBeenCalled();
  expect(offline.states.at(-1)).toEqual({ pending: false, error: 'PROFILE_UNAVAILABLE' });
  const x = fixture(); x.controller.request('Alice', 'robot'); x.timers[0]();
  expect(x.saved).not.toHaveBeenCalled();
  expect(x.states.at(-1)).toEqual({ pending: false, error: 'PROFILE_UNAVAILABLE' });
  x.controller.consume({ type: 'profile_updated', profile: { name: 'Alice', avatar: 'robot' } });
  expect(x.saved).not.toHaveBeenCalled(); expect(x.controller.request('Alice', 'robot')).toBe(true);
});

test('invalid names and a disposed request never complete onboarding', () => {
  const x = fixture(); expect(x.controller.request('x', 'robot')).toBe(false); expect(x.sent).toEqual([]);
  x.controller.request('Alice', 'robot'); x.controller.dispose();
  x.controller.consume({ type: 'profile_updated', profile: { name: 'Alice', avatar: 'robot' } });
  expect(x.saved).not.toHaveBeenCalled();
});
