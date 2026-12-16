const difficulty=require('./question-difficulty');
const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,Number(n)||0));
function normalize(raw={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))raw={};
  const evidence=[],seen=new Set();
  for(const row of Array.isArray(raw.evidence)?raw.evidence:[]){
    if(!row||typeof row.key!=='string'||!/^[a-f0-9]{64}$/.test(row.key)||seen.has(row.key)||typeof row.correct!=='boolean')continue;
    seen.add(row.key);evidence.push({key:row.key,correct:row.correct,difficulty:clamp(row.difficulty),qualified:row.qualified===true,
      assessedAt:Math.max(0,Math.floor(Number(row.assessedAt)||0)),corrections:Math.floor(clamp(row.corrections,0,2))});
    if(evidence.length>=256)break;
  }
  return {version:1,rating:raw.version===1?clamp(raw.rating):.1,level:Math.floor(clamp(raw.level||1,1,10)),evidence,
    matches:[...new Set((Array.isArray(raw.matches)?raw.matches:[]).filter(s=>typeof s==='string'&&s.length>0&&s.length<=128))].slice(-128)};
}
function metrics(state){
  const known=state.evidence.filter(e=>e.qualified),hard=known.filter(e=>e.correct&&e.difficulty>=.7);
  const capacity=known.length<12?2:known.length<24||hard.length<6?5:known.length<60||hard.length<18?8:10;
  return {known,hard,capacity};
}
function snapshot(raw){
  const s=normalize(raw),m=metrics(s),recent=s.evidence.slice(-60);
  const next=s.level+1;
  const evidenceNeeded=next>=9?60:next>=6?24:next>=3?12:6;
  const hardNeeded=next>=9?18:next>=6?6:0;
  const sampleProgress=Math.min(1,(next<=2?s.evidence.length:m.known.length)/evidenceNeeded);
  const skillProgress=clamp((s.rating-(s.level-1)/10)/.1);
  return {level:s.level,tier:s.level<=2?'discovery':s.level<=5?'intermediate':s.level<=8?'advanced':'expert',
    provisional:m.known.length<12,accuracy:recent.length?Math.round(recent.filter(e=>e.correct).length/recent.length*100):0,
    distinctAnswered:s.evidence.length,progressToNext:s.level>=10?1:Math.min(sampleProgress,skillProgress,hardNeeded?m.hard.length/hardNeeded:1)};
}
function finish(raw,uid,matchId,answers,now=Date.now()){
  const state=normalize(raw),before=snapshot(state);
  if(typeof uid!=='string'||!uid||typeof matchId!=='string'||!matchId||matchId.length>128||state.matches.includes(matchId))return {state,before,after:before,duplicate:true};
  const known=new Set(state.evidence.map(e=>e.key)),ability=state.rating;
  let learntCorrect=0;
  for(const answer of (Array.isArray(answers)?answers:[]).slice(0,100)){
    const q=answer?.question,key=difficulty.keyOf(q);if(!key)continue;
    const index=state.evidence.findIndex(e=>e.key===key),previous=state.evidence[index];
    if(previous && (now-previous.assessedAt<86400000 || state.evidence.length-index-1<10))continue;
    const d=difficulty.get(q),correct=answer.correct===true;
    if(correct)learntCorrect++;
    const expected=.25+.75/(1+Math.exp(-(state.rating-d.score)*5));
    const recovery=previous && !previous.correct && correct;
    state.rating=clamp(state.rating+.09*(correct?1-expected:-expected)*(d.qualified?1:.25)*(recovery ? .25 : 1));
    const corrections=correct?Math.min(2,(previous?.corrections||0)+1):0;
    if(previous)state.evidence.splice(index,1);
    state.evidence.push({key,correct:correct&&(!recovery||corrections>=2),difficulty:d.score,qualified:d.qualified,assessedAt:now,corrections});
    if(!known.has(key))difficulty.observe(uid,q,correct,ability);
    known.add(key);
  }
  state.evidence=state.evidence.slice(-256);state.matches.push(matchId);state.matches=state.matches.slice(-128);
  const {capacity}=metrics(state);
  const supported=Math.min(capacity,Math.floor(state.evidence.length/6)+1,Math.floor(state.rating*10)+1,10);
  if(state.rating>=ability&&learntCorrect>0)state.level=Math.max(state.level,supported);
  return {state,before,after:snapshot(state),duplicate:false};
}
module.exports={normalize,snapshot,finish};
