import {duelOutcome} from './MessengerDuelCards';
test('server forfeit outcome wins over points; incomplete legacy scores never invent an outcome',()=>{
 const scores=[{id:'me',score:900},{id:'peer',score:200}];
 expect(duelOutcome({scores,outcomes:[{id:'me',outcome:'loss'}]},'me')).toBe('loss');
 expect(duelOutcome({scores},'me')).toBe('win');
 expect(duelOutcome({scores:[scores[0]]},'me')).toBeUndefined();
 expect(duelOutcome({scores,outcomes:[]},'me')).toBeUndefined();
});
