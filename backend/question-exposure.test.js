const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'quizzup-exposure-'));
process.env.DATA_DIR = dir;
const exposure = require('./question-exposure');
const topics = require('./topic-stats');
const questions = require('./questions');
const q = n => ({text:`Unique question ${n}`,answers:[`Answer ${n}`,'B','C','D'],correct:0,difficulty:['facile','moyen','difficile','expert'][n%4]});
test.after(async () => { await require('./json-writer').flushAllJsonWriters(); assert.equal(path.dirname(dir),path.resolve(os.tmpdir())); fs.rmSync(dir,{recursive:true,force:true}); });

test('French difficulty labels match English and numeric normalization without inventing unknown levels',() => {
  for(const [a,b] of [['facile','easy'],['moyen','medium'],['difficile','hard'],['expert','expert']]) {
    assert.equal(questions.normalizedDifficulty(a),questions.normalizedDifficulty(b));
  }
  assert.equal(questions.normalizedDifficulty(' MOYEN '),0.5);
  assert.equal(questions.normalizedDifficulty(1.7),1);
  for(const value of [undefined,null,'mystery',{},NaN]) assert.equal(questions.normalizedDifficulty(value),null);
});

test('exposure is bounded, reconnect-idempotent, persisted and private in public topic stats',async () => {
  for(let i=0;i<270;i++) exposure.record('persist','sports',q(i),`game:${i}`,1000+i);
  const history=topics.exposureHistory('persist','sports'); assert.equal(history.length,256);
  exposure.record('persist','sports',q(269),'game:269',99999);
  assert.deepEqual(topics.exposureHistory('persist','sports'),history);
  exposure.record('persist','sports',q(269),'old-replay',1);
  assert.deepEqual(topics.exposureHistory('persist','sports'),history);
  assert.ok(!JSON.stringify(topics.getTopic('persist','sports')).includes('questionExposure'));
  await require('./json-writer').flushAllJsonWriters();
  const {execFileSync}=require('node:child_process');
  const out=execFileSync(process.execPath,['-e',"console.log(JSON.stringify(require('./topic-stats').exposureHistory('persist','sports')))"],{cwd:__dirname,env:{...process.env,DATA_DIR:dir},encoding:'utf8'});
  assert.deepEqual(JSON.parse(out),history);
});

test('selection respects the union of both players and avoids the last36 when alternatives exist',() => {
  const bank=Array.from({length:80},(_,i)=>q(i));
  questions.CATEGORIES.exposure_test={label:'Exposure',questions:bank};
  for(let i=0;i<36;i++) exposure.record('A','exposure_test',bank[i],`A:${i}`,100+i);
  for(let i=36;i<72;i++) exposure.record('B','exposure_test',bank[i],`B:${i}`,100+i);
  const picked=questions.getQuestions(6,'exposure_test',()=>0,{participantIds:['A','B']});
  assert.equal(picked.length,6);
  assert.ok(picked.every(item=>bank.slice(72).some(other=>other.text===item.text)));
  delete questions.CATEGORIES.exposure_test;
});

test('small exhausted pools remain playable, prefer oldest reviews and never repeat inside the match',() => {
  const bank=Array.from({length:6},(_,i)=>q(i));
  questions.CATEGORIES.exhausted_test={label:'Exhausted',questions:bank};
  bank.forEach((item,i)=>exposure.record('exhausted','exhausted_test',item,`seen:${i}`,100+i));
  const chosen=questions.getQuestions(6,'exhausted_test',()=>0,{participantIds:['exhausted']});
  assert.equal(chosen.length,6);assert.equal(new Set(chosen.map(item=>item.text)).size,6);
  const ranked=exposure.selection(['exhausted'],'exhausted_test').prefer(bank);
  assert.deepEqual(ranked.map(item=>item.text),[bank[0].text]);
  delete questions.CATEGORIES.exhausted_test;
});

test('canonical linked accounts retain exposure and account deletion removes it',() => {
  const canonical='guest_abcdefghijklmnopqrstuvwxyz';
  exposure.record(canonical,'sports',q(1),'link:1',100);
  const links=require('./account-links');assert.equal(links.linkFirebaseIdentity('firebase-user',canonical).ok,true);
  assert.equal(topics.exposureHistory(links.canonicalForFirebase('firebase-user'),'sports').length,1);
  topics.deleteUser(canonical);assert.deepEqual(topics.exposureHistory(canonical,'sports'),[]);
});

test('async creation does not mark an invited player seen; serving a question does even before answering',() => {
  const {createAsyncChallenges}=require('./async-challenges');
  let now=1000;
  const challenge={id:'exposure-async',fromId:'async-A',toId:'async-B',category:'sports',mode:'async',status:'accepted',expiresAt:999999};
  const async=createAsyncChallenges({file:path.join(dir,'exposure-runs.json'),now:()=>now,friends:()=>true,getChallenge:()=>challenge});
  async.create(challenge,Array.from({length:6},(_,i)=>q(i)));
  assert.deepEqual(topics.exposureHistory('async-B','sports'),[]);
  async.play('async-A',challenge.id,'fr');
  assert.equal(topics.exposureHistory('async-A','sports').length,1);
  assert.deepEqual(topics.exposureHistory('async-B','sports'),[]);
  now+=200;async.play('async-A',challenge.id,'fr');
  assert.equal(topics.exposureHistory('async-A','sports').length,1);
});

test('a live wrong answer followed by quitting retains delivered exposure but not future questions',async () => {
  const game=require('./game');
  const ws={readyState:1,messages:[],send(raw){this.messages.push(JSON.parse(raw));}};
  const player={id:'exposure-player',clientId:'exposure-live',name:'Player',avatar:'robot',ws};
  await game.startGame([player],'sports');
  const active=[...game.activeGames.values()].find(g=>g.players.some(p=>p.id===player.id));
  try {
    for(let i=0;i<80 && !ws.messages.some(m=>m.type==='question');i++) await new Promise(resolve=>setTimeout(resolve,50));
    assert.ok(ws.messages.some(m=>m.type==='question'));
    assert.equal(topics.exposureHistory(player.clientId,'sports').length,1);
    game.recordAnswer(active,player.id,(active.questions[0].correct+1)%4);
    game.removePlayer(active,player.id);
    assert.equal(topics.exposureHistory(player.clientId,'sports').length,1);
    assert.equal(topics.getTopic(player.clientId,'sports').correctCount,0);
  } finally {
    clearTimeout(active.roundTimer);clearTimeout(active.retentionTimer);
    game.activeGames.delete(active.id);game.playerSessions.delete(player.id);
  }
});
