import assert from 'node:assert/strict';
import worker from './worker.mjs';
const env={APP_TOKEN:'A'.repeat(40),SHORTCUT_TOKEN:'B'.repeat(40),NOTION_TOKEN:'mock-notion',NOTION_DATA_SOURCE_ID:'mock-source'};
let pages=[],calls=0,pid=0;
const rt=s=>({rich_text:[{text:{content:s}}]});
pages.push({id:'cat-1',properties:{Name:{title:[{text:{content:'工作'}}]},Type:{select:{name:'Category'}},'Record ID':rt('work'),'Category ID':rt('work'),Color:rt('#528b78')}});
globalThis.fetch=async(url,opt)=>{
  calls++;assert.equal(opt.headers.Authorization,'Bearer mock-notion');
  const body=opt.body?JSON.parse(opt.body):null;const path=new URL(url).pathname;
  if(path.endsWith('/query'))return Response.json({results:pages.filter(p=>!p.archived),has_more:false});
  if(path==='/v1/pages'){const p={id:'page-'+(++pid),properties:body.properties};pages.push(p);return Response.json(p)}
  if(path.startsWith('/v1/pages/')){const p=pages.find(x=>x.id===path.split('/').pop());if(body.archived)p.archived=true;if(body.properties)Object.assign(p.properties,body.properties);return Response.json(p)}
  throw Error(path);
};
async function req(path='/api/state',body,token=env.APP_TOKEN,origin='https://jy1148.github.io'){
  const r=await worker.fetch(new Request('https://mock.workers.dev'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);return {status:r.status,data:await r.json(),headers:r.headers};
}
assert.equal((await req('/api/state',null,'wrong')).status,401);
const savedToken=env.APP_TOKEN;delete env.APP_TOKEN;
assert.equal((await req('/api/state',null,savedToken)).status,503);
env.APP_TOKEN='  '+savedToken+'\n';
assert.equal((await req('/api/state',null,savedToken)).status,200);
env.APP_TOKEN=savedToken;calls=0;assert.equal(calls,0);assert.equal((await req('/api/state',null,env.APP_TOKEN,'https://evil.example')).status,403);
let r=await req();assert.equal(r.status,200);assert.equal(r.data.categories[0].name,'工作');assert.equal(r.headers.get('Access-Control-Allow-Origin'),'https://jy1148.github.io');
r=await req('/api/action',{op:'start',id:'s1',categoryId:'work',expectedActive:null});assert.equal(r.data.active.id,'s1');
r=await req('/api/action',{op:'start',id:'s2',categoryId:'work',expectedActive:null});assert.equal(r.status,409);
r=await req('/api/action',{op:'start',id:'s1',categoryId:'work',expectedActive:null});assert.equal(r.data.active.id,'s1');assert.equal(pages.length,2);
r=await req('/api/action',{op:'stop',id:'s1'});assert.equal(r.data.active,null);assert.equal(r.data.entries.length,1);
const end=Date.now()-1000,start=end-60000,record={op:'manual',id:'manual1',categoryId:'work',start,end};
r=await req('/api/action',record);assert.equal(r.data.entries.length,2);r=await req('/api/action',record);assert.equal(r.data.entries.length,2);
r=await req('/api/action',{op:'category',id:'newcat',name:'阅读',color:'#0088ff'});assert.equal(r.data.categories.length,2);
r=await req('/api/action',{op:'delete',id:'manual1'});assert.equal(r.data.entries.length,1);
r=await req('/api/shortcut',{op:'start',categoryId:'newcat',id:'shortcut1'},env.SHORTCUT_TOKEN,'');assert.equal(r.data.active.categoryId,'newcat');assert.equal(r.data.entries,undefined);
r=await req('/api/shortcut',{op:'stop'},env.SHORTCUT_TOKEN,'');assert.equal(r.data.active,null);
r=await req('/api/state',null,env.SHORTCUT_TOKEN,'');assert.equal(r.status,401);
console.log('PASS: authenticated reads, CORS rejection, category creation, start, stale active conflict, duplicate retries, stop, manual log, delete, restricted shortcut');