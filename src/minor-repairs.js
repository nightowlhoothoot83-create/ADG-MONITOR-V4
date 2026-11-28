import { SITES } from './repair.js';

export const MINOR_POLICY = Object.freeze({
  id: 'redirects-v1', approved_at: '2026-11-28',
  approved_by: 'Owner request: allow minor page repairs such as redirects; no style changes.',
  scope: 'Append at most three exact same-site .html aliases to _redirects per proposal. Target must be a current sitemap URL, return HTTP 200 directly and declare its own canonical.',
  file: '_redirects', status: 301, max_changes: 3,
  excluded: ['CSS, fonts, colours, images and layout', 'page content and calculations', 'external or wildcard redirects', 'existing redirect replacements', 'baseline changes', 'unchecked merges']
});
const OWNER='nightowlhoothoot83-create';
const REPORT_KEY='minor-repair-report-v1';
const PENDING_PREFIX='minor-repair-pending-v1:';
const MAX_REPORT_AGE=48*60*60*1000;
const fresh=value=>Number.isFinite(Date.parse(value))&&Date.parse(value)<=Date.now()+300000&&Date.now()-Date.parse(value)<=MAX_REPORT_AGE;
const jsonHeaders={'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'ADG-Minor-Repair/1.0'};
const validPath=p=>typeof p==='string'&&/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*(?:\.html)?\/?$/.test(p)&&!p.includes('//');
export function legacyAlias(raw,site){
  if(typeof raw!=='string'||/\s/.test(raw)||raw.includes('%')||raw.includes('\\')||raw.includes('..'))return null;
  let u;try{u=new URL(raw,site.url)}catch{return null}
  if(u.origin!==new URL(site.url).origin||u.search||u.hash||!validPath(u.pathname)||!u.pathname.endsWith('.html'))return null;
  const source=u.pathname;
  const target=source.endsWith('/index.html')?source.slice(0,-10):source.slice(0,-5);
  if(!target||source===target||!validPath(target))return null;
  return {source,target};
}
export function appendRedirects(content,aliases){
  if(typeof content!=='string'||content.length>200000)throw Error('Redirect file is absent or too large');
  if(!Array.isArray(aliases)||aliases.length>MINOR_POLICY.max_changes)throw Error('Minor repair limit exceeded');
  const existing=content.split(/\r?\n/).map(l=>l.trim()).filter(l=>l&&!l.startsWith('#')).map(l=>l.split(/\s+/));
  const changes=[];const seen=new Set();
  for(const a of aliases){
    if(!validPath(a.source)||!validPath(a.target)||!/[a-z0-9-]+\.html$/.test(a.source)||a.source===a.target)throw Error('Unsafe redirect');
    const expected=a.source.endsWith('/index.html')?a.source.slice(0,-10):a.source.slice(0,-5);
    if(a.target!==expected)throw Error('Target is not the matching clean alias');
    if(seen.has(a.source)||existing.some(row=>row[0]===a.source))continue;
    // A path wildcard could shadow or interact with a new rule. Leave it for approval.
    if(existing.some(row=>row[0].startsWith('/')&&/[*:]/.test(row[0])))throw Error('Existing path pattern requires manual review');
    if(existing.some(row=>row[0]===a.target))throw Error('Target has its own redirect/rewrite; manual review required');
    seen.add(a.source);changes.push(`${a.source} ${a.target} 301`);
  }
  const newline=content.includes('\r\n')?'\r\n':'\n';
  return {changes,content:changes.length?content+(content.endsWith('\n')?'':newline)+changes.join(newline)+newline:content};
}
async function digest(s){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g,'')),c=>c.charCodeAt(0)));
const encode=s=>btoa(Array.from(new TextEncoder().encode(s),b=>String.fromCharCode(b)).join(''));
async function gh(env,site,path,init={}){
  const response=await fetch(`https://api.github.com/repos/${OWNER}/${site.repo}${path}`,{...init,headers:{...jsonHeaders,'Authorization':`Bearer ${env.GITHUB_TOKEN}`,'Content-Type':'application/json',...init.headers}});
  const body=await response.json().catch(()=>null);if(!response.ok)throw Error(`GitHub ${response.status}: ${body?.message||path}`);return body;
}
async function evidence(site,alias){
  const target=site.url+alias.target;
  const r=await fetch(target,{redirect:'manual'});const ct=r.headers.get('content-type')||'';
  if(r.status!==200||!ct.includes('text/html')){await r.body?.cancel();return false}
  const html=await r.text();const c=html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i);
  if(!c||new URL(c[1],target).href!==target)return false;
  const source=await fetch(site.url+alias.source,{redirect:'manual'});const location=source.headers.get('location');await source.body?.cancel();
  if([301,302,307,308].includes(source.status)&&location&&new URL(location,site.url+alias.source).href===target)return false;
  return [200,404,410].includes(source.status);
}
export async function latestMinorRepairs(env){return await env.MONITOR_KV?.get(REPORT_KEY,'json')||{status:'not_scanned',policy:MINOR_POLICY,preapproved:env.MINOR_REPAIRS_PREAPPROVED===MINOR_POLICY.id,results:[]}}
async function saveReport(env,result){
  const prior=await latestMinorRepairs(env);
  const report={policy:MINOR_POLICY,preapproved:env.MINOR_REPAIRS_PREAPPROVED===MINOR_POLICY.id,run_at:new Date().toISOString(),results:[...(prior.results||[]).filter(r=>r.site!==result.site),result]};
  await env.MONITOR_KV?.put(REPORT_KEY,JSON.stringify(report));return report;
}
export async function scanMinorRepairs(env,siteId){
  const site=SITES.find(s=>s.id===siteId);if(!site)throw Error('Unknown site');
  const report=await env.MONITOR_KV?.get('latest-quality-report-v1','json');const quality=report?.sites?.find(s=>s.id===site.id);
  if(!quality||!fresh(quality.run_at))return {site:site.id,status:'fresh_scan_required',changes:[]};
  const known=new Set((quality.pages||[]).filter(p=>p.passed&&fresh(p.audited_at)).map(p=>p.final_url||p.url));
  const aliases=[];const sources=new Set();
  for(const page of quality.pages||[]){
    if(!fresh(page.audited_at))continue;
    for(const link of page.legacy_internal_links||[]){
      const alias=legacyAlias(link.resolved||link.raw,site);
      if(alias&&known.has(site.url+alias.target)&&!sources.has(alias.source)){aliases.push(alias);sources.add(alias.source)}
      if(aliases.length>=MINOR_POLICY.max_changes)break;
    }
    if(aliases.length>=MINOR_POLICY.max_changes)break;
  }
  const candidates=[];for(const alias of aliases)if(await evidence(site,alias))candidates.push(alias);
  return {site:site.id,status:candidates.length?'proposal_ready':'no_changes',aliases:candidates,changes:candidates.map(a=>`${a.source} ${a.target} 301`),checked_at:new Date().toISOString()};
}
export function checksAllowMerge(checks,statuses){
  const runs=checks?.check_runs;const states=statuses?.statuses||[];
  return Array.isArray(runs)&&runs.length>0&&(checks.total_count===undefined||checks.total_count===runs.length)&&runs.every(r=>r.status==='completed'&&r.conclusion==='success')&&states.every(s=>s.state==='success');
}
async function advancePending(env,site,pending){
  const pull=await gh(env,site,`/pulls/${pending.number}`);
  if(pull.merged){await env.MONITOR_KV.put('minor-repair-verify-v1:'+site.id,JSON.stringify({...pending,merge_sha:pull.merge_commit_sha,merged_at:new Date().toISOString(),pull_request:pull.html_url}));await env.MONITOR_KV.delete(PENDING_PREFIX+site.id);return {site:site.id,status:'merged_pending_live_check',pull_request:pull.html_url,merge_sha:pull.merge_commit_sha,changes:pending.changes}}
  if(pull.state!=='open')return {site:site.id,status:'closed_requires_review',pull_request:pull.html_url};
  if(pull.head?.sha!==pending.head||pull.base?.sha!==pending.base)return {site:site.id,status:'head_or_base_changed',pull_request:pull.html_url};
  const files=await gh(env,site,`/pulls/${pending.number}/files?per_page=10`);
  if(files.length!==1||files[0].filename!=='_redirects'||files[0].status!=='modified')throw Error('Pending repair changed an unapproved file');
  const file=await gh(env,site,`/contents/_redirects?ref=${pending.head}`);
  if(await digest(decode(file.content))!==pending.content_hash)throw Error('Pending repair no longer matches the recorded diff');
  const checks=await gh(env,site,`/commits/${pending.head}/check-runs?per_page=100`);const statuses=await gh(env,site,`/commits/${pending.head}/status?per_page=100`);
  if(!checksAllowMerge(checks,statuses))return {site:site.id,status:'waiting_for_checks',pull_request:pull.html_url,changes:pending.changes};
  for(const alias of pending.aliases){const r=await fetch(site.url+alias.target,{redirect:'manual'});await r.body?.cancel();if(r.status!==200)throw Error('Target changed before merge')}
  const merged=await gh(env,site,`/pulls/${pending.number}/merge`,{method:'PUT',body:JSON.stringify({sha:pending.head,merge_method:'merge',commit_title:`ADG Monitor: preapproved exact redirect aliases for ${site.name}`})});
  if(!merged.merged)throw Error('GitHub did not merge the repair');
  await env.MONITOR_KV.put('minor-repair-verify-v1:'+site.id,JSON.stringify({...pending,merge_sha:merged.sha,merged_at:new Date().toISOString(),pull_request:pull.html_url}));
  await env.MONITOR_KV.delete(PENDING_PREFIX+site.id);
  return {site:site.id,status:'merged_pending_live_check',pull_request:pull.html_url,merge_sha:merged.sha,changes:pending.changes};
}
export async function runMinorRepairs(env,siteId,{apply=false}={}){
  const site=SITES.find(s=>s.id===siteId);if(!site)throw Error('Unknown site');
  if(apply&&env.MINOR_REPAIRS_PREAPPROVED!==MINOR_POLICY.id)return saveReport(env,{site:site.id,status:'approval_required',changes:[]});
  try{
    const verification=await env.MONITOR_KV?.get('minor-repair-verify-v1:'+site.id,'json');
    if(verification){
      let passed=true;
      for(const alias of verification.aliases){const r=await fetch(site.url+alias.source,{redirect:'manual'});const location=r.headers.get('location');await r.body?.cancel();passed=passed&&r.status===301&&Boolean(location)&&new URL(location,site.url+alias.source).href===site.url+alias.target;}
      const status=passed?'live_verified':Date.now()-Date.parse(verification.merged_at)<15*60*1000?'awaiting_deployment':'post_deploy_check_failed';
      const result={site:site.id,status,merge_sha:verification.merge_sha,pull_request:verification.pull_request,changes:verification.changes};
      if(passed){await env.MONITOR_KV.delete('minor-repair-verify-v1:'+site.id);await env.MONITOR_KV.put(`minor-repair-verification-v1:${site.id}:${verification.merge_sha}`,JSON.stringify({...result,checked_at:new Date().toISOString()}));}
      return saveReport(env,result);
    }
    const pending=await env.MONITOR_KV?.get(PENDING_PREFIX+site.id,'json');
    if(pending&&apply){if(!env.GITHUB_TOKEN)throw Error('GitHub credential is not configured');return saveReport(env,await advancePending(env,site,pending))}
    const proposal=await scanMinorRepairs(env,site.id);
    if(!apply||proposal.status!=='proposal_ready')return saveReport(env,proposal);
    if(!env.GITHUB_TOKEN||!env.MONITOR_KV)throw Error('GitHub credential and scoped repair storage are required');
    const ref=await gh(env,site,'/git/ref/heads/main');const base=ref.object.sha;
    const file=await gh(env,site,`/contents/_redirects?ref=${base}`);
    const edit=appendRedirects(decode(file.content),proposal.aliases);
    if(!edit.changes.length)return saveReport(env,{...proposal,status:'no_changes',changes:[]});
    const branch=`repair/adg-minor-${site.id}-${Date.now()}`;
    await gh(env,site,'/git/refs',{method:'POST',body:JSON.stringify({ref:'refs/heads/'+branch,sha:base})});
    const update=await gh(env,site,'/contents/_redirects',{method:'PUT',body:JSON.stringify({message:`Append preapproved exact redirect aliases for ${site.name}`,content:encode(edit.content),sha:file.sha,branch})});
    const pull=await gh(env,site,'/pulls',{method:'POST',body:JSON.stringify({head:branch,base:'main',title:`Minor redirect repair: ${site.name}`,body:`Owner-preapproved policy ${MINOR_POLICY.id}. Only _redirects is changed; existing lines are preserved.\n\n${edit.changes.map(c=>'- '+c).join('\n')}\n\nThe monitor will merge only this exact diff after all checks succeed and the base and head remain unchanged.`})});
    const record={number:pull.number,base,head:update.commit.sha,content_hash:await digest(edit.content),aliases:proposal.aliases,changes:edit.changes,policy:MINOR_POLICY.id,created_at:new Date().toISOString()};
    await env.MONITOR_KV.put(PENDING_PREFIX+site.id,JSON.stringify(record));
    await env.MONITOR_KV.put(`minor-repair-audit-v1:${site.id}:${record.head}`,JSON.stringify({...record,pull_request:pull.html_url}));
    return saveReport(env,{site:site.id,status:'waiting_for_checks',pull_request:pull.html_url,changes:edit.changes});
  }catch(error){return saveReport(env,{site:site.id,status:'manual_review_required',error:error.message,changes:[]})}
}
