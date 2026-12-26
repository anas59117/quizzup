import { mergeResultOpponents } from './match-result';
test('a forfeit keeps the departed opponent identity for the result and conversation link', () => {
  const known = [{ id:'socket-a', clientId:'friend-a', name:'Camille', score:12 }];
  expect(mergeResultOpponents(known, [])).toEqual(known);
  expect(mergeResultOpponents(known, [{id:'socket-a',score:20}])).toEqual([{...known[0],score:20}]);
  expect(known[0].score).toBe(12);
});
