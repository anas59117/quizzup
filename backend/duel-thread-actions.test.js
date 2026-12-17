const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quizzup-duel-actions-'));process.env.DATA_DIR=dir;
const {createChallenges}=require('./challenges');
const friends=(a,b)=>a!==b&&['a','b','c'].includes(a)&&['a','b','c'].includes(b);
const options=name=>({file:path.join(dir,`${name}.json`),friends});
test.after(async()=>{await require('./json-writer').flushAllJsonWriters();assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));assert.ok(path.basename(dir).startsWith('quizzup-duel-actions-'));fs.rmSync(dir,{recursive:true,force:true});});

test('create retries return the same invitation across restart and never silently change target or theme',async()=>{
  const opts=options('create');let store=createChallenges(opts);
  const first=store.create('a','b','nba','live','request-create');
  assert.equal(store.create('a','b','nba','live','request-create').id,first.id);
  for(const [to,category,mode] of [['c','nba','live'],['b','football','live'],['b','nba','async']])
    assert.throws(()=>store.create('a',to,category,mode,'request-create'),/REQUEST_CONFLICT/);
  await store.respond('b',first.id,false,{requestId:'decline'});
  await store.flush();store=createChallenges(opts);
  const replay=store.create('a','b','nba','live','request-create');
  assert.equal(replay.id,first.id);assert.equal(replay.status,'declined');
  assert.notEqual(store.create('a','b','nba','live','fresh-request').id,first.id);
});
test('response retry is owner-bound, conflict checked and concurrent acceptance starts once',async()=>{
  const store=createChallenges(options('respond'));const c=store.create('a','b','nba');let starts=0,resolve;
  const respond={requestId:'accept-once',available:()=>true,start:()=>{starts++;return new Promise(r=>resolve=r);}};
  const first=store.respond('b',c.id,true,respond),second=store.respond('b',c.id,true,respond);
  await assert.rejects(store.respond('a',c.id,true,respond),/FORBIDDEN/);
  await assert.rejects(store.respond('b',c.id,false,{requestId:'accept-once'}),/REQUEST_CONFLICT/);
  resolve({id:'game-once'});const [a,b]=await Promise.all([first,second]);
  assert.equal(starts,1);assert.equal(a.gameId,b.gameId);assert.equal(a.status,'accepted');
  assert.equal((await store.respond('b',c.id,true,respond)).gameId,'game-once');assert.equal(starts,1);
});
test('invalid request identifiers cannot mutate invitations; expired and failed actions remain truthful',async()=>{
  const store=createChallenges(options('invalid'));
  for(const value of ['', 'x'.repeat(81),{},3,'bad\nvalue'])assert.throws(()=>store.create('a','b','nba','live',value),/INVALID_REQUEST_ID/);
  const c=store.create('a','b','nba','live','good');
  await assert.rejects(store.respond('b',c.id,true,{requestId:'failed',available:()=>true,start:()=>{throw Error('START_FAILED');}}),/START_FAILED/);
  assert.equal(store.get(c.id).status,'pending');
  await store.respond('b',c.id,false,{requestId:'retry-decline'});await store.flush();
  const restored=createChallenges(options('invalid'));
  assert.equal((await restored.respond('b',c.id,false,{requestId:'retry-decline'})).status,'declined');
  await assert.rejects(restored.respond('b',c.id,true,{requestId:'retry-decline'}),/REQUEST_CONFLICT/);
  const expired=restored.create('a','b','nba');restored.get(expired.id).expiresAt=0;
  await assert.rejects(restored.respond('b',expired.id,true,{requestId:'too-late'}),/CHALLENGE_UNAVAILABLE/);
  assert.equal(restored.get(expired.id).status,'expired');
});

test('finished events preserve both perspectives and forfeit outcomes with one card across reordered replays',()=>{
  const social=require('./social'),messaging=require('./messaging'),history=require('./match-history');
  for(const id of ['result-a','result-b'])social.updateProfile(id,id,'robot');
  social.sendRequest('result-a','result-b');social.acceptRequest('result-b','result-a');
  const a={id:'transport-a',clientId:'result-a',name:'A',avatar:'robot',score:118};
  const b={id:'transport-b',clientId:'result-b',name:'B',avatar:'robot',score:96};
  const cases=[
    {id:'win',players:[a,b],outcomes:{'result-a':'win','result-b':'loss'}},
    {id:'tie',players:[{...a,score:96},b],outcomes:{'result-a':'tie','result-b':'tie'}},
    {id:'forfeit',players:[{...b,score:1}],departedPlayers:[{...a,score:100}],outcomes:{'result-a':'loss','result-b':'win'}}
  ];
  for(const item of cases){
    const game={...item,id:`result-${item.id}`,mode:'multiplayer',categoryKey:'nba'};
    // User-controlled text retry IDs cannot occupy a server event's namespace.
    messaging.send('result-a','result-b','hello',{clientMessageId:`result:${game.id}`});
    const results=history.resultsFor(game);messaging.recordMatchResults(game,results);messaging.recordMatchResults(game,[...results].reverse());
    const messages=messaging.history('result-a','result-b').messages.filter(m=>m.result?.gameId===game.id);
    assert.equal(messages.length,1);const result=messages[0].result;
    assert.deepEqual(Object.fromEntries(result.outcomes.map(r=>[r.id,r.outcome])),item.outcomes);
    assert.equal(result.category,'nba');assert.deepEqual(new Set(result.scores.map(r=>r.id)),new Set(['result-a','result-b']));
    assert.equal(messaging.history('result-b','result-a').messages.find(m=>m.id===messages[0].id).result.gameId,game.id);
  }
});
