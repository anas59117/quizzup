import { createLeaveGameController } from './LeaveGame';

function setup() {
  const sent = [], left = jest.fn(), timers = [];
  const controller = createLeaveGameController({ send: message => { sent.push(message); return true; },
    onLeft: left, setTimer: callback => { timers.push(callback); return timers.length; }, clearTimer: jest.fn() });
  controller.consume({ type: 'game_start', gameId: 'owned-game', opponents: [] });
  return { controller, sent, left, timers };
}
test('leaving waits for its correlated server acknowledgement and blocks intervening gameplay', () => {
  const x = setup(); x.controller.request();
  expect(x.sent[0]).toMatchObject({ type: 'leave', gameId: 'owned-game' });
  expect(x.sent[0].requestId).toBeTruthy();
  expect(x.controller.consume({ type: 'game_end' })).toBe(true);
  x.controller.consume({ type: 'left_game', gameId: 'other', requestId: x.sent[0].requestId });
  expect(x.left).not.toHaveBeenCalled();
  x.controller.consume({ ...x.sent[0], type: 'left_game' });
  expect(x.left).toHaveBeenCalledTimes(1);
  expect(x.controller.consume({ type: 'question' })).toBe(true);
  expect(x.controller.consume({ type: 'game_reconnected', gameId: 'owned-game' })).toBe(true);
  x.controller.consume({ type: 'game_start', gameId: 'new-game', opponents: [{}] });
  expect(x.controller.consume({ type: 'question' })).toBe(false);
});
test('timeout preserves the idempotent request for a retry without claiming departure', () => {
  const x = setup(); x.controller.request(); x.timers[0]();
  expect(x.left).not.toHaveBeenCalled(); expect(x.controller.state().error).toBe(true);
  x.controller.request(); expect(x.sent[1]).toEqual(x.sent[0]);
});
test('a late acknowledgement cannot abandon a different new game', () => {
  const x = setup(); x.controller.request(); const old = x.sent[0]; x.timers[0]();
  x.controller.consume({ type: 'game_start', gameId: 'new-game', opponents: [] });
  x.controller.consume({ ...old, type: 'left_game' });
  expect(x.left).not.toHaveBeenCalled(); expect(x.controller.state().gameId).toBe('new-game');
});
