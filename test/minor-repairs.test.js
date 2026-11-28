import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyAlias, appendRedirects, checksAllowMerge, runMinorRepairs } from '../src/minor-repairs.js';
import worker from '../src/worker-adsense-guardian.js';
const site={url:'https://mycalctools.net'};
function memory(values={}){const map=new Map(Object.entries(values).map(([k,v])=>[k,JSON.stringify(v)]));return {map,async get(k,type){return map.has(k)?type==='json'?JSON.parse(map.get(k)):map.get(k):null},async put(k,v){map.set(k,v)},async delete(k){map.delete(k)}}}
test('only an exact same-origin legacy path can become a clean alias',()=>{
 assert.deepEqual(legacyAlias('/bmi-calculator.html',site),{source:'/bmi-calculator.html',target:'/bmi-calculator'});
 assert.deepEqual(legacyAlias('/index.html',site),{source:'/index.html',target:'/'});
 for(const raw of ['https://evil.test/a.html','//evil.test/a.html','/a.html?token=1','/a.html#x','/a%2ehtml','/../a.html','/style.css','/a/*','/a.html\n/evil'])assert.equal(legacyAlias(raw,site),null,raw);
});
test('only append-only redirect lines are permitted; conflicting rules are held',()=>{
 const old='# existing rules\n/old /existing 301\n';const a={source:'/tool.html',target:'/tool'};
 assert.equal(appendRedirects(old,[a]).content,old+'/tool.html /tool 301\n');
 assert.equal(appendRedirects(old+'/tool.html /tool 301\n',[a]).changes.length,0);
 for(const aliases of [[{source:'/tool.html',target:'https://evil.test'}],[{source:'/tool.html',target:'/other'}],Array(4).fill(a)])assert.throws(()=>appendRedirects(old,aliases));
 assert.throws(()=>appendRedirects('/* /index.html 200\n',[a]));assert.throws(()=>appendRedirects('/tool /else 301\n',[a]));
});
test('pending, skipped, failed, absent or truncated CI can never authorize merge',()=>{
 const good={total_count:1,check_runs:[{status:'completed',conclusion:'success'}]};assert.equal(checksAllowMerge(good,{statuses:[]}),true);
 for(const bad of [{check_runs:[]},{total_count:2,check_runs:good.check_runs},{check_runs:[{status:'in_progress',conclusion:null}]},{check_runs:[{status:'completed',conclusion:'failure'}]},{check_runs:[{status:'completed',conclusion:'skipped'}]}])assert.equal(checksAllowMerge(bad,{statuses:[]}),false);
 assert.equal(checksAllowMerge(good,{statuses:[{state:'pending'}]}),false);
});
test('automatic writes are disabled unless the exact approved policy is configured',async t=>{
 t.mock.method(globalThis,'fetch',()=>{throw Error('Network must not run')});
 const r=await runMinorRepairs({MONITOR_KV:memory()},'mycalctools',{apply:true});assert.equal(r.results[0].status,'approval_required');
});
test('public callers cannot execute repairs; broad repairs stay locked',async()=>{
 const env={MONITOR_KV:memory(),MINOR_REPAIRS_PREAPPROVED:'redirects-v1',REPAIR_APPROVAL_KEY:'test-key'};
 assert.equal((await worker.fetch(new Request('https://monitor.test/repair/minor/run?site=mycalctools',{method:'POST'}),env,{})).status,403);
 assert.equal((await worker.fetch(new Request('https://monitor.test/repair/run',{method:'POST',headers:{Authorization:'Bearer test-key'}}),env,{})).status,423);
 const scan=await worker.fetch(new Request('https://monitor.test/repair/scan'),env,{});assert.equal(scan.status,200);assert.equal((await scan.json()).results[0].status,'fresh_scan_required');
});
test('a real repair proposal changes only _redirects and records its exact hash',async t=>{
 const now=new Date().toISOString();const quality={sites:[{id:'mycalctools',run_at:now,pages:[{url:'https://mycalctools.net/tool',final_url:'https://mycalctools.net/tool',passed:true,audited_at:now},{url:'https://mycalctools.net/',audited_at:now,legacy_internal_links:[{resolved:'https://mycalctools.net/tool.html'}]}]}]};
 const kv=memory({'latest-quality-report-v1':quality});const writes=[];
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
 const u=new URL(input);if(u.hostname==='mycalctools.net')return u.pathname.endsWith('.html')?new Response('missing',{status:404}):new Response('<link rel="canonical" href="https://mycalctools.net/tool">',{headers:{'content-type':'text/html'}});
 const path=u.pathname;
 let body;if(path.endsWith('/git/ref/heads/main'))body={object:{sha:'base'}};
 else if(path.endsWith('/contents/_redirects')&&options.method!=='PUT')body={sha:'file',content:btoa('# existing\n')};
 else if(path.endsWith('/git/refs'))body={ref:'created'};
 else if(path.endsWith('/contents/_redirects')){const update=JSON.parse(options.body);writes.push(update);body={commit:{sha:'head'}};}
 else if(path.endsWith('/pulls'))body={number:7,html_url:'https://github.com/example/pull/7'};
 else throw Error('Unexpected '+path);
 return Response.json(body);
 });
 const r=await runMinorRepairs({MONITOR_KV:kv,GITHUB_TOKEN:'test',MINOR_REPAIRS_PREAPPROVED:'redirects-v1'},'mycalctools',{apply:true});assert.equal(r.results[0].status,'waiting_for_checks');assert.equal(writes.length,1);assert.equal(atob(writes[0].content),'# existing\n/tool.html /tool 301\n');assert.ok(kv.map.has('minor-repair-audit-v1:mycalctools:head'));
});
test('changed base blocks merging and an exact successful proposal is verified after deployment',async t=>{
 const content='# existing\n/tool.html /tool 301\n';
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(content))).toString('hex');
 const pending={number:7,base:'base',head:'head',content_hash:hash,aliases:[{source:'/tool.html',target:'/tool'}],changes:['/tool.html /tool 301']};
 const kv=memory({'minor-repair-pending-v1:mycalctools':pending});let base='changed',merges=0;
 t.mock.method(globalThis,'fetch',async(input,options={})=>{
  const u=new URL(input);if(u.hostname==='mycalctools.net')return u.pathname.endsWith('.html')?new Response(null,{status:301,headers:{Location:'/tool'}}):new Response('ok');
  const p=u.pathname;let body;
  if(p.endsWith('/pulls/7'))body={state:'open',head:{sha:'head'},base:{sha:base},html_url:'https://github.com/example/pull/7'};
  else if(p.endsWith('/files'))body=[{filename:'_redirects',status:'modified'}];
  else if(p.endsWith('/contents/_redirects'))body={content:btoa(content)};
  else if(p.endsWith('/check-runs'))body={total_count:1,check_runs:[{status:'completed',conclusion:'success'}]};
  else if(p.endsWith('/status'))body={statuses:[]};
  else if(p.endsWith('/merge')){assert.equal(JSON.parse(options.body).sha,'head');merges++;body={merged:true,sha:'merge'};}
  else throw Error('Unexpected '+p);
  return Response.json(body);
 });
 const env={MONITOR_KV:kv,GITHUB_TOKEN:'test',MINOR_REPAIRS_PREAPPROVED:'redirects-v1'};
 assert.equal((await runMinorRepairs(env,'mycalctools',{apply:true})).results[0].status,'head_or_base_changed');assert.equal(merges,0);
 base='base';assert.equal((await runMinorRepairs(env,'mycalctools',{apply:true})).results[0].status,'merged_pending_live_check');assert.equal(merges,1);
 assert.equal((await runMinorRepairs(env,'mycalctools',{apply:true})).results[0].status,'live_verified');assert.equal(merges,1);
 assert.ok(kv.map.has('minor-repair-verification-v1:mycalctools:merge'));
});
