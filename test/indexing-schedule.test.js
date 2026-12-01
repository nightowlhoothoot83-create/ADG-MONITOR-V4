import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import guardian from '../src/worker-adsense-guardian.js';
import worker from '../src/worker-auto.js';

test('hourly indexing routes nine budgeted slices per day to the indexing scheduler', async t => {
 const kv=new Map();const env={MONITOR_KV:{async get(k){return kv.get(k)??null},async put(k,v){kv.set(k,v)}}};
 const events=[];t.mock.method(worker,'scheduled',async(event)=>events.push(event));
 for(let hour=0;hour<24;hour++)await guardian.scheduled({cron:'15 * * * *',scheduledTime:Date.UTC(2026,11,1,hour,15)},env,{});
 assert.equal(events.length,9);assert.ok(events.every(e=>e.cron==='0 21 * * *'));
 assert.equal(JSON.parse(fs.readFileSync('wrangler.jsonc','utf8').replace(/"\$schema"[^\n]+\n/, '')).triggers.crons.filter(c=>c==='15 * * * *').length,1);
});
