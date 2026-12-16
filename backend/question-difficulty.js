const crypto = require('node:crypto');
const {createJsonWriter,readJsonFileSync}=require('./json-writer');
const file=require('./store-path').getStorePath('question-difficulty.json');
const clamp=n=>Math.max(0,Math.min(1,Number(n)||0));
const object=v=>v && typeof v==='object' && !Array.isArray(v);
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function keyOf(q){const key=q?.image||q?.text;return typeof key==='string' && key ? hash(key) : null;}
function authored(q){
  if(Object.hasOwn(q||{},'difficultyEvidence')) return typeof q.difficultyEvidence==='number' && Number.isFinite(q.difficultyEvidence) ? clamp(q.difficultyEvidence) : null;
  const raw=q?.difficulty;
  if(typeof raw==='number' && Number.isFinite(raw))return clamp(raw);
  return ({easy:.15,facile:.15,medium:.5,moyen:.5,hard:.75,difficile:.75,expert:.95})[String(raw||'').trim().toLowerCase()]??null;
}
function normalize(raw){
  const out=Object.create(null);
  for(const [key,row] of Object.entries(object(raw)?raw:{}).slice(0,60000)){
    if(!/^[a-f0-9]{64}$/.test(key)||!object(row))continue;
    const observations=Object.create(null);
    for(const [uid,o] of Object.entries(object(row.observations)?row.observations:{}).slice(0,32)){
      if(/^[a-f0-9]{64}$/.test(uid)&&object(o)&&typeof o.correct==='boolean') observations[uid]={correct:o.correct,ability:clamp(o.ability)};
    }
    out[key]={observations};
  }
  return out;
}
const store=normalize(readJsonFileSync(file,{},object));
let rowCount=Object.keys(store).length;
const persist=createJsonWriter(file,()=>store);
function estimate(row){
  const values=Object.values(row?.observations||{});
  // Conservative medium prior and first observations only. Adjust each result
  // against the player's pre-match ability, without rewarding speed.
  let score=.5;
  for(const o of values){
    const expected=.25+.75/(1+Math.exp(-(o.ability-score)*5));
    score=clamp(score+.045*(expected-(o.correct?1:0)));
  }
  return {score,qualified:values.length>=15};
}
function get(q){
  const explicit=authored(q);
  if(explicit!==null)return {score:explicit,qualified:true};
  const observed=estimate(store[keyOf(q)]);
  return observed.qualified ? observed : {score:.5,qualified:false};
}
function observe(uid,q,correct,ability){
  const key=keyOf(q);
  if(typeof uid!=='string'||!uid||!key||require('./deleted-identities').isDeleted(uid))return;
  const user=hash(uid);
  if(!store[key] && rowCount>=60000)return;
  if(!store[key]){store[key]={observations:Object.create(null)};rowCount++;}
  const row=store[key];
  if(row.observations[user]||Object.keys(row.observations).length>=32)return;
  row.observations[user]={correct:correct===true,ability:clamp(ability)};persist();
}
function deleteUser(uid){
  const user=hash(uid);let changed=false;
  for(const [key,row] of Object.entries(store))if(Object.hasOwn(row.observations,user)){
    delete row.observations[user];if(!Object.keys(row.observations).length){delete store[key];rowCount--;}changed=true;
  }
  if(changed)persist();
}
module.exports={get,observe,deleteUser,keyOf,authored,normalize,flush:persist.flush};
