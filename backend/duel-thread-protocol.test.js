const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),WebSocket=require('ws');
const {isolatedServer}=require('./test-support/isolated-server.cjs');

test('authenticated invitation retry, receiver ownership and confirmed response work over the actual socket',{timeout:45000},async t=>{
  const server=await isolatedServer(),sockets=[];
  t.after(async()=>{for(const socket of sockets)socket.terminate();await server.close();assert.equal(path.dirname(server.dir),path.resolve(os.tmpdir()));assert.ok(path.basename(server.dir).startsWith('quizzup-capacity-'));fs.rmSync(server.dir,{recursive:true,force:true});});
  async function connect(token){
    const ws=new WebSocket(`ws://127.0.0.1:${server.port}/ws`),messages=[];sockets.push(ws);
    ws.on('message',raw=>messages.push(JSON.parse(raw)));
    await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});
    const send=data=>ws.send(JSON.stringify(data));
    async function wait(type,predicate=()=>true){
      for(let i=0;i<500;i++){
        const index=messages.findIndex(m=>m.type===type&&predicate(m));if(index>=0)return messages.splice(index,1)[0];
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      throw Error(`Missing ${type}: ${messages.map(m=>m.type)}`);
    }
    if(token){send({type:'identify',idToken:token,name:'Tester',avatar:'robot'});await wait('identified');}
    return {ws,messages,send,wait};
  }
  const guest=async()=>await(await fetch(`http://127.0.0.1:${server.port}/auth/guest`,{method:'POST'})).json();
  const anonymous=await connect();anonymous.send({type:'challenge_create',targetId:'x',category:'nba',requestId:'anonymous'});
  assert.equal((await anonymous.wait('social_error')).code,'AUTH_REQUIRED');
  const aIdentity=await guest(),bIdentity=await guest(),a=await connect(aIdentity.token),b=await connect(bIdentity.token);
  a.send({type:'challenge_create',targetId:bIdentity.uid,category:'nba',requestId:'stranger'});
  assert.equal((await a.wait('social_error')).code,'NOT_FRIENDS');
  a.send({type:'friend_request',targetId:bIdentity.uid});await b.wait('friend_request_received');
  b.send({type:'friend_accept',requesterId:aIdentity.uid});await a.wait('friend_added');await b.wait('friend_added');
  const invitation={type:'challenge_create',targetId:bIdentity.uid,category:'nba',requestId:'invite-once'};
  a.send(invitation);const created=await a.wait('dm_sent',m=>m.requestId==='invite-once');
  assert.equal(created.message.challenge.status,'pending');
  a.send(invitation);const replay=await a.wait('dm_sent',m=>m.requestId==='invite-once');
  assert.equal(created.message.id,replay.message.id);assert.equal(created.message.challenge.id,replay.message.challenge.id);
  a.send({...invitation,category:'minecraft'});assert.equal((await a.wait('social_error')).code,'REQUEST_CONFLICT');
  a.send({type:'challenge_respond',challengeId:created.message.challenge.id,accept:true,requestId:'forged'});
  assert.equal((await a.wait('social_error')).code,'CHALLENGE_FORBIDDEN');
  b.send({type:'challenge_respond',challengeId:created.message.challenge.id,accept:false,requestId:'decline-once'});
  const declined=await b.wait('challenge_action_confirmed');assert.equal(declined.requestId,'decline-once');assert.equal(declined.challenge.status,'declined');
  b.send({type:'challenge_respond',challengeId:created.message.challenge.id,accept:false,requestId:'decline-once'});
  assert.equal((await b.wait('challenge_action_confirmed')).challenge.status,'declined');
  a.send({type:'dm_history',targetId:bIdentity.uid});const history=await a.wait('dm_history');
  assert.equal(history.messages.filter(m=>m.challenge).length,1);assert.equal(history.messages[0].challenge.status,'declined');
  a.send({...invitation,requestId:'new-match'});const next=await a.wait('dm_sent',m=>m.requestId==='new-match');
  b.send({type:'challenge_respond',challengeId:next.message.challenge.id,accept:true,requestId:'accept-once'});
  const started=await b.wait('game_start');const accepted=await b.wait('challenge_action_confirmed');
  assert.equal(accepted.challenge.status,'accepted');assert.equal(accepted.challenge.gameId,started.gameId);
  b.send({type:'challenge_respond',challengeId:next.message.challenge.id,accept:true,requestId:'accept-once'});
  assert.equal((await b.wait('challenge_action_confirmed')).challenge.gameId,started.gameId);
  await new Promise(resolve=>setTimeout(resolve,50));assert.equal(b.messages.filter(m=>m.type==='game_start').length,0);
});
