const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quizzup-mastery-wiring-'));process.env.DATA_DIR=dir;
const topics=require('./topic-stats'),game=require('./game');
const questions=Array.from({length:6},(_,i)=>({text:`Wiring item ${i}`,answers:['A','B','C','D'],correct:0,difficulty:'hard'}));
test.after(async()=>{await require('./json-writer').flushAllJsonWriters();fs.rmSync(dir,{recursive:true,force:true});});

function completed(uid,id,reason,mixed=false){
  const ws={readyState:1,messages:[],send(raw){this.messages.push(JSON.parse(raw));}};
  const g={id,status:'active',mode:'solo',categoryKey:'sports',players:[{id:uid,clientId:uid,name:'Player',avatar:'robot',score:120,ws}],
    roundResults:questions.map((q,i)=>[{clientId:uid,correct:true,question:{...q,...(mixed?{_categoryKey:i<3?'nba':'football'}:{})}}]),
    rematchRequests:new Set(),botTimers:[]};
  game.endGame(g,reason);clearTimeout(g.retentionTimer);
  return {g,result:ws.messages.find(m=>m.type==='game_end'),ws};
}
test('completed ordinary game sends frozen mastery, persists it once, and never derives it from XP',()=>{
  const {g,result,ws}=completed('live-mastery','mastery-live');
  assert.equal(result.topicProgression.before.distinctAnswered,0);
  assert.equal(result.topicProgression.after.distinctAnswered,6);
  assert.equal(result.stats.masterySummary.topicsPlayed,1);
  assert.equal(result.stats.masteryTopics[0].mastery.distinctAnswered,6);
  const snapshot=JSON.stringify(topics.getMasteryTopics('live-mastery'));
  game.endGame(g);assert.equal(ws.messages.filter(m=>m.type==='game_end').length,1);
  assert.equal(JSON.stringify(topics.getMasteryTopics('live-mastery')),snapshot);
});
test('forfeit cannot award mastery; mixed game credits the actual question themes',()=>{
  const quit=completed('quit-mastery','quit-result','opponent_disconnected');
  assert.equal(quit.result.topicProgression,undefined);
  assert.equal(topics.masterySummary('quit-mastery').topicsPlayed,0);
  const mixed=completed('mixed-mastery','mixed-result',undefined,true);
  assert.equal(mixed.result.topicProgression,undefined);
  const rows=topics.getMasteryTopics('mixed-mastery').filter(t=>t.mastery);
  assert.deepEqual(rows.map(t=>[t.key,t.mastery.distinctAnswered]),[['football',3],['nba',3]]);
});
test('first async finisher receives mastery without waiting; retries and reload preserve one assessment',async()=>{
  const {createAsyncChallenges}=require('./async-challenges');let clock=1000;
  const challenge={id:'mastery-async',fromId:'async-first',toId:'async-second',category:'sports',mode:'async',status:'accepted',expiresAt:999999};
  const options={file:path.join(dir,'runs.json'),now:()=>clock,friends:()=>true,getChallenge:()=>challenge,onComplete:()=>{}};
  let async=createAsyncChallenges(options);async.create(challenge,questions);
  async.play(challenge.fromId,challenge.id);let result;
  for(let i=0;i<6;i++){clock+=2050;result=async.answer(challenge.fromId,challenge.id,i,0);}
  assert.equal(result.status,'waiting');assert.equal(result.topicProgression.after.distinctAnswered,6);
  assert.equal(topics.masterySummary(challenge.toId).topicsPlayed,0);
  const before=JSON.stringify(topics.getMasteryTopics(challenge.fromId));
  await async.flush();async=createAsyncChallenges(options);
  assert.deepEqual(async.play(challenge.fromId,challenge.id).topicProgression,result.topicProgression);
  assert.equal(JSON.stringify(topics.getMasteryTopics(challenge.fromId)),before);
  const board=topics.getTopicLeaderboard('sports',50,null,'mastery');
  assert.ok(board.entries.some(e=>e.clientId===challenge.fromId));
  assert.ok(!topics.getTopicLeaderboard('sports').entries.some(e=>e.clientId===challenge.fromId));
});

test('real leaderboard transport includes mastery only on the explicit mastery ranking',async t=>{
  const {isolatedServer}=require('./test-support/isolated-server.cjs'),WebSocket=require('ws');
  const state=require('./mastery').finish(null,'skilled-wire','wire-match',questions.map(question=>({question,correct:true}))).state;
  const server=await isolatedServer({}, {'topic-stats':{
    'legacy-wire':{sports:{games:20,wins:10,xp:10000}},
    'skilled-wire':{sports:{games:1,wins:1,xp:1,masteryState:state}}
  }});
  const ws=new WebSocket(`ws://127.0.0.1:${server.port}/ws`),messages=[];
  t.after(async()=>{ws.terminate();await server.close();fs.rmSync(server.dir,{recursive:true,force:true});});
  ws.on('message',raw=>messages.push(JSON.parse(raw)));
  await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
  const wait=async type=>{
    for(let i=0;i<500;i++){
      const index=messages.findIndex(m=>m.type===type);if(index>=0)return messages.splice(index,1)[0];
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    throw Error(`Missing ${type}`);
  };
  const identity=await(await fetch(`http://127.0.0.1:${server.port}/auth/guest`,{method:'POST'})).json();
  ws.send(JSON.stringify({type:'identify',idToken:identity.token,name:'Tester',avatar:'robot'}));await wait('identified');
  ws.send(JSON.stringify({type:'leaderboard_list',category:'sports',ranking:'mastery'}));
  const mastery=await wait('leaderboard_list');
  assert.equal(mastery.entries.length,1);assert.equal(mastery.entries[0].id,'skilled-wire');
  assert.equal(mastery.entries[0].mastery.distinctAnswered,6);assert.equal(mastery.entries[0].xp,1);
  assert.ok(!JSON.stringify(mastery).includes('evidence'));
  ws.send(JSON.stringify({type:'leaderboard_list',category:'sports'}));
  const legacy=await wait('leaderboard_list');
  assert.equal(legacy.entries[0].id,'legacy-wire');assert.equal(legacy.entries[0].mastery,undefined);
});
