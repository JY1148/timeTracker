import assert from 'node:assert/strict';
import worker from './worker.mjs';
const env={APP_TOKEN:'A'.repeat(40),SHORTCUT_TOKEN:'B'.repeat(40),COUNTER_TOKEN:'C'.repeat(40),NOTION_TOKEN:'mock',NOTION_DATA_SOURCE_ID:'source'};
const p=(id,kind,categoryId,name,at=null)=>({id:'p-'+id,properties:{Name:{title:[{text:{content:name}}]},Type:{select:{name:kind}},'Record ID':{rich_text:[{text:{content:id}}]},'Category ID':{rich_text:[{text:{content:categoryId}}]},Color:{rich_text:[{text:{content:'#123456'}}]},Start:{date:at===null?null:{start:new Date(at).toISOString()}},Count:{number:kind==='Count'?1:null}}});
const now=Date.now(),past=now-172800000;let pages=[p('work','Category','work','Work'),p('learn','Category','learn','Learn'),p('yesterday','Count','work','Work',past),p('legacy','Session','work','Work',now-100000)];
function match(r,f){if(!f)return true;if(f.or)return f.or.some(c=>match(r,c));if(f.and)return f.and.every(c=>match(r,c));const v=r.properties[f.property];if(f.select)return v?.select?.name===f.select.equals;if(f.rich_text)return v?.rich_text?.[0]?.text?.content===f.rich_text.equals;if(f.date){const t=Date.parse(v?.date?.start);return (!f.date.on_or_after||t>=Date.parse(f.date.on_or_after))&&(!f.date.before||t<Date.parse(f.date.before))}throw Error('bad filter')}
let calls=0;
globalThis.fetch=async(url,opt)=>{calls++;const path=new URL(url).pathname,b=opt.body?JSON.parse(opt.body):null;if(path.endsWith('/query'))return Response.json({results:pages.filter(p=>!p.archived&&match(p,b.filter)),has_more:false});if(path==='/v1/pages'){const id='created-'+pages.length,r={id,properties:b.properties};pages.push(r);return Response.json(r)}if(path.startsWith('/v1/pages/')){const r=pages.find(p=>p.id===path.split('/').pop());r.archived=b.archived;return Response.json(r)}throw Error(path)};
async function req(path,body,token=env.APP_TOKEN,origin='https://jy1148.github.io'){const r=await worker.fetch(new Request('https://mock.workers.dev'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);return {status:r.status,data:await r.json()}}
const window='/api/counters?from='+(now-3600000)+'&to='+(now+3600000);
assert.equal((await req(window,null,'bad')).status,401);assert.equal(calls,0);assert.equal((await req(window,null,env.APP_TOKEN,'https://evil.example')).status,403);
let r=await req(window);assert.equal(r.status,200);assert.equal(r.data.events.length,0);assert.equal(r.data.categories.length,2);
const event={op:'increment',id:'c1',categoryId:'work',at:now};r=await req('/api/counters/action',event);assert.equal(r.data.event.count,1);assert.equal(r.data.event.at,now);assert.equal((await req('/api/counters/action',event)).status,200);assert.equal(pages.filter(p=>p.properties['Record ID'].rich_text[0].text.content==='c1').length,1);
await req('/api/counters/action',{...event,id:'c2',categoryId:'learn'});r=await req(window);assert.equal(r.data.events.length,2);assert.equal(r.data.events.filter(x=>x.categoryId==='work').length,1);
assert.equal((await req('/api/counters/action',{op:'increment',id:'bad',categoryId:'unknown'})).status,400);
r=await req('/api/counters/action',{op:'category',id:'reading',name:'Reading',color:'#117755'});assert.equal(r.data.category.id,'reading');
r=await req('/api/shortcut/count',{categoryId:'reading',id:'short1'},env.COUNTER_TOKEN,'');assert.equal(r.data.category,'Reading');assert.equal(r.data.event.count,1);
const multi=await req('/api/shortcut/count',{categoryId:'work',id:'five1',amount:5},env.COUNTER_TOKEN,'');assert.equal(multi.data.event.count,5);
assert.equal((await req('/api/shortcut/count',{categoryId:'work',id:'five1',amount:5},env.COUNTER_TOKEN,'')).data.event.count,5);
assert.equal((await req('/api/shortcut/count',{categoryId:'work',id:'five1',amount:1},env.COUNTER_TOKEN,'')).status,409);
assert.equal((await req('/api/shortcut/count',{categoryId:'work',amount:11},env.COUNTER_TOKEN,'')).status,400);
const todayStart=new Date();todayStart.setHours(0,0,0,0);
const todayEnd=new Date(todayStart);todayEnd.setDate(todayEnd.getDate()+1);
const widget=await req('/api/shortcut/widget?from='+todayStart.getTime()+'&to='+todayEnd.getTime(),null,env.COUNTER_TOKEN,'');
assert.equal(widget.status,200);assert.equal(widget.data.totals.work,6);
assert.equal((await req('/api/shortcut/widget',null,env.COUNTER_TOKEN,'')).status,400);
assert.equal((await req('/api/shortcut/widget?from='+todayStart.getTime()+'&to='+todayEnd.getTime(),null,env.SHORTCUT_TOKEN,'')).status,401);
assert.equal((await req('/api/shortcut/count',{categoryId:'reading',id:'legacy-shortcut'},env.SHORTCUT_TOKEN,'')).status,200);
assert.equal((await req(window,null,env.SHORTCUT_TOKEN,'')).status,401);assert.equal((await req('/api/counters/action',{op:'delete',id:'short1'},env.SHORTCUT_TOKEN,'')).status,401);
await req('/api/counters/action',{op:'delete',id:'c1'});r=await req(window);assert.equal(r.data.events.length,4);assert.equal(pages.find(x=>x.id==='p-legacy').archived,undefined);assert.equal(pages.find(x=>x.id==='p-yesterday').archived,undefined);
console.log('PASS counter: date filters, repeated ID, independent categories, create category, shortcut isolation, undo, historical sessions untouched')
