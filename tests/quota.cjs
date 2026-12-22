'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const src = file => fs.readFileSync(path.resolve(__dirname,'../extension',file+'.js'),'utf8');
const code = src('quota')+'\n'+src('reader')+'\n;({Quota, readQuota})';
const make = fetch => vm.runInNewContext(code,{fetch, AbortController, setTimeout, clearTimeout});
const {Quota:q} = make();
const now = Date.UTC(2026,11,22,8);
const five = {used_percent:48,limit_window_seconds:18000,reset_after_seconds:2700};
const weekly = {used_percent:19,limit_window_seconds:604800,reset_at:now/1000+100000};
function parse(a=five,b=weekly,extra=[]) {
 return q.parse({rate_limit:{primary_window:a,secondary_window:b},additional_rate_limits:extra},now);
}
test('order, remaining and relative reset',()=>{
 const snap = parse(weekly,five);
 assert.match(q.summary(snap,now),/残52%.*あと45分.*残81%/);
 assert.equal(snap.base.rows[1].reset,now+100000000);
 assert.equal(snap.base.rows[0].reset,now+2700000);
});
test('zero, full, fraction, optional time',()=>{
 for(const [used,left] of [[100,0],[0,100],[99.75,0.25]]) {
  const r=parse({...five,used_percent:used,reset_after_seconds:undefined}).base.rows[0];
  assert.equal(r.left,left); assert.equal(r.reset,null);
 }
});
test('malformed input cannot become a percentage',()=>{
 for(const value of ['62',null,NaN,-1,101,true,undefined,Infinity]) {
  assert.equal(parse({...five,used_percent:value}).base.rows[0],null);
 }
 for(const bad of [null,{},false,{rate_limit:true},{additional_rate_limits:[null]}]) {
  assert.match(q.summary(q.parse(bad,now),now),/取得不能/);
 }
});
test('extra limits, missing durations and duplicate periods cannot replace base',()=>{
 const snap=parse({...five,limit_window_seconds:3600},null,[{rate_limit:{primary_window:five},limit_name:'private'}]);
 assert.equal(snap.base.rows[0],null);
 assert.equal(snap.extra[0].rows[0].left,52);
 assert.doesNotMatch(JSON.stringify(snap),/private/);
 assert.equal(parse(five,five).base.rows[0],null);
});
test('old, bad, elapsed, future and stale snapshots',()=>{
 const snap=parse({...five,reset_at:now+1000});
 assert.ok(q.valid(snap,now+999));
 assert.ok(!q.valid(snap,now+1000));
 assert.ok(!q.valid(snap,now-1));
 assert.ok(!q.valid(parse(),now+90000));
 for(const v of [now-1,now+9999999999,'0',0]) assert.equal(parse({...five,reset_at:v}).base.rows[0],null);
 assert.doesNotMatch(q.details(snap,now+2000),/52%/);
});
async function request(mode) {
 const paths=[];
 const {readQuota}=make(async (url,options)=>{
  paths.push(url);
  assert.equal(options.method,'GET'); assert.equal(options.redirect,'error');
  assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');
  if(paths.length===1) return Response.json(mode==='logged-out'?{}:{account:{id:'mock-id'},accessToken:'mock-secret'});
  assert.equal(options.headers.Authorization,'Bearer mock-secret');
  assert.equal(options.headers['ChatGPT-Account-Id'],'mock-id');
  if(mode==='ok'||mode==='mismatch') return Response.json({account_id:mode==='ok'?'mock-id':'other',rate_limit:{primary_window:five}});
  if(mode==='bad') return new Response('not json');
  if(mode==='throw') throw new Error('mock-secret');
  return new Response('',{status:mode, headers:{'Retry-After':'600'}});
 });
 const result=await readQuota();
 assert.deepEqual(paths,['https://chatgpt.com/api/auth/session','https://chatgpt.com/backend-api/wham/usage'].slice(0,mode==='logged-out'?1:2));
 assert.doesNotMatch(JSON.stringify(result),/mock-/);
 return result;
}
test('own session, sanitized result',async()=>assert.equal((await request('ok')).snapshot.base.rows[0].left,52));
test('failure paths contain no reading or private error text',async()=>{
 for(const mode of [401,403,429,500,'logged-out','mismatch','bad','throw']) {
  const r=await request(mode);assert.ok(r.error);assert.ok(!r.snapshot);
  if(mode===429) assert.equal(r.backoff,600000);
 }
});
test('feedback is a single line with both values and absolute reset times',()=>{
 const snap=parse(weekly,five);
 const line=q.feedback(snap,now);
 assert.equal(line,'[Resource Bridge: 5時間枠残52%（'+qClock(now+2700000)+' リセット） / 週間枠残81%（'+qClock(now+100000000)+' リセット）]');
 function qClock(ms) {const d=new Date(ms);return (d.getMonth()+1)+'/'+d.getDate()+' '+[d.getHours(),d.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':');}
});
test('missing, additional, expired and partial windows cannot supply stale numbers',()=>{
 const fail='[Resource Bridge: 残量取得不能]';
 assert.equal(q.feedback(null,now),fail);
 assert.equal(q.feedback(parse(null,null,[{rate_limit:{primary_window:five}}]),now),fail);
 assert.equal(q.feedback(parse(),now+90000),fail);
 assert.equal(q.feedback(parse({...five,reset_after_seconds:3}),now+3000),fail);
 assert.equal(q.feedback(parse({...five,reset_after_seconds:undefined},null),now),'[Resource Bridge: 5時間枠残52% / 週間枠取得不能]');
});
