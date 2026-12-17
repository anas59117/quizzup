const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quizzup-mastery-'));process.env.DATA_DIR=dir;
const mastery=require('./mastery'),difficulty=require('./question-difficulty'),topics=require('./topic-stats');
const q=(i,grade='hard')=>({text:`Mastery item ${i}`,answers:['A','B','C','D'],correct:0,...(grade?{difficulty:grade}:{})});
const answers=(start,grade='hard',correct=true)=>Array.from({length:6},(_,i)=>({question:q(start+i,grade),correct}));
test.after(async()=>{await require('./json-writer').flushAllJsonWriters();assert.equal(path.dirname(dir),path.resolve(os.tmpdir()));fs.rmSync(dir,{recursive:true,force:true});});

test('ordinary distinct correct answers grow mastery; repeats and duplicate matches cannot farm it',()=>{
  let state;
  const first=mastery.finish(state,'player','first',answers(0),'1000000');state=first.state;
  assert.equal(first.after.distinctAnswered,6);assert.equal(first.after.provisional,true);
  const repeated=mastery.finish(state,'player','repeat',answers(0),1000001);
  assert.equal(repeated.state.rating,state.rating);assert.equal(repeated.after.distinctAnswered,6);
  const duplicate=mastery.finish(state,'player','first',answers(6),1000002);
  assert.equal(duplicate.duplicate,true);assert.equal(duplicate.after.distinctAnswered,6);
  const second=mastery.finish(state,'player','second',answers(6),1000003);state=second.state;
  assert.equal(second.after.provisional,false);assert.equal(second.after.accuracy,100);
  const earned=second.after.level;
  const bad=mastery.finish(state,'player','bad',answers(12,'hard',false),1000004);
  assert.equal(bad.after.level,earned);assert.ok(bad.state.rating<state.rating);
});

test('unknown content supplies basic evidence but cannot unlock advanced or expert levels',()=>{
  let state;
  for(let i=0;i<16;i++)state=mastery.finish(state,'unknown',`u${i}`,answers(100+i*6,null),i+1).state;
  const out=mastery.snapshot(state);assert.ok(out.level<=2);assert.equal(out.provisional,true);assert.equal(out.distinctAnswered,96);
  assert.deepEqual(difficulty.get(q(888,null)),{score:.5,qualified:false});
});

test('expert mastery requires many distinct qualified hard answers rather than accumulated games',()=>{
  let state;
  for(let i=0;i<20;i++)state=mastery.finish(state,'expert',`x${i}`,answers(1000+i*6,'expert'),i+1).state;
  const out=mastery.snapshot(state);assert.ok(out.level>=9);assert.equal(out.tier,'expert');
  let easy;
  for(let i=0;i<20;i++)easy=mastery.finish(easy,'easy',`e${i}`,answers(2000+i*6,'easy'),i+1).state;
  assert.ok(mastery.snapshot(easy).level<=5);
});

test('spaced reassessment repairs mistakes without increasing distinct coverage or rewarding immediate repeats',()=>{
  let state=mastery.finish(null,'learner','wrong',answers(3000,'hard',false),1).state;
  state=mastery.finish(state,'learner','other1',answers(3010),2).state;
  state=mastery.finish(state,'learner','other2',answers(3020),3).state;
  const early=mastery.finish(state,'learner','early',[{question:q(3000),correct:true}],5000);
  assert.equal(early.state.evidence.find(e=>e.key===difficulty.keyOf(q(3000))).correct,false);
  let recovered=mastery.finish(state,'learner','learn1',[{question:q(3000),correct:true}],86400002).state;
  assert.equal(recovered.evidence.length,state.evidence.length);
  assert.equal(recovered.evidence.find(e=>e.key===difficulty.keyOf(q(3000))).correct,false);
  recovered=mastery.finish(recovered,'learner','between1',answers(3030),86400003).state;
  recovered=mastery.finish(recovered,'learner','between2',answers(3040),86400004).state;
  recovered=mastery.finish(recovered,'learner','learn2',[{question:q(3000),correct:true}],172800003).state;
  assert.equal(recovered.evidence.find(e=>e.key===difficulty.keyOf(q(3000))).correct,true);
});

test('empirical qualification needs15 different players; observations are bounded and deletable',()=>{
  const item=q(9000,null);
  for(let i=0;i<30;i++)difficulty.observe('same-user',item,false,.9);
  assert.equal(difficulty.get(item).qualified,false);
  for(let i=0;i<14;i++)difficulty.observe(`calibration-${i}`,item,false,.9);
  assert.equal(difficulty.get(item).qualified,true);assert.ok(difficulty.get(item).score>.5);
  difficulty.deleteUser('same-user');assert.equal(difficulty.get(item).qualified,false);
  assert.equal(difficulty.get({...item,difficulty:'facile'}).score,.15);
});

test('mastery rankings are explicit, legacyXP order and private state remain compatible',()=>{
  topics.record('legacy','sports',{xp:10000});topics.record('skilled','sports',{xp:1});
  for(let i=0;i<3;i++)topics.recordMastery('skilled','sports',`rank-${i}`,answers(10000+i*6),i+1);
  assert.equal(topics.getTopicLeaderboard('sports',50,null).entries[0].clientId,'legacy');
  assert.equal(topics.getTopicLeaderboard('sports',50,null,'mastery').entries[0].clientId,'skilled');
  assert.equal(topics.getTopicLeaderboard('sports',50,null,'mastery').entries.length,1);
  const out=topics.getMasteryTopics('skilled');assert.equal(out.length,1);assert.ok(out[0].mastery.level>1);
  assert.ok(!JSON.stringify(out).includes('evidence'));assert.ok(!JSON.stringify(out).includes('matches'));
  assert.deepEqual(topics.masterySummary('skilled'),{topicsPlayed:1,mastered:0,bestTopicLevel:out[0].mastery.level});
});

test('earned skill selects harder authored questions while unknown difficulty stays unqualified',()=>{
  const questions=require('./questions');
  const bank=Array.from({length:80},(_,i)=>q(20000+i,['easy','medium','hard','expert'][Math.floor(i/20)]));
  questions.CATEGORIES.mastery_test={label:'Mastery',questions:bank};
  try{
    for(let i=0;i<20;i++)topics.recordMastery('advanced-picker','mastery_test',`pick-${i}`,answers(30000+i*6,'expert'),i+1);
    const novice=questions.getQuestions(6,'mastery_test',()=>.5,{participantIds:['novice-picker']});
    const advanced=questions.getQuestions(6,'mastery_test',()=>.5,{participantIds:['advanced-picker']});
    const mean=items=>items.reduce((sum,item)=>sum+difficulty.get(item).score,0)/items.length;
    assert.ok(mean(advanced)>mean(novice)+.2);
    assert.ok(advanced.every(item=>item.difficultyQualified));
    questions.CATEGORIES.mastery_unknown={label:'Unknown',questions:bank.map(({difficulty,...item})=>item)};
    const unknown=questions.getQuestions(6,'mastery_unknown',()=>.5,{participantIds:['advanced-picker']});
    assert.ok(unknown.every(item=>item.difficulty==='medium'&&!item.difficultyQualified));
  }finally{delete questions.CATEGORIES.mastery_test;delete questions.CATEGORIES.mastery_unknown;}
});

test('all assessed themes remain visible beyond the legacy50 cap; exposure-only themes stay undiscovered',()=>{
  for(let i=0;i<65;i++)topics.recordMastery('wide-player',`theme_${i}`,`wide-${i}`,answers(40000+i*6),i+1);
  topics.recordExposure('wide-player','unplayed',{key:'a'.repeat(64),deliveryId:'seen',seenAt:1});
  const rows=topics.getMasteryTopics('wide-player');
  assert.equal(rows.filter(row=>row.mastery).length,65);
  assert.equal(rows.find(row=>row.key==='unplayed').mastery,null);
  assert.equal(topics.masterySummary('wide-player').topicsPlayed,65);
});
