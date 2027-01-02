// Time Tracker API — deploy as a Cloudflare ES module Worker.
// Required secrets: NOTION_TOKEN, APP_TOKEN. Optional SHORTCUT_TOKEN, COUNTER_TOKEN.
// Required variable: NOTION_DATA_SOURCE_ID. Never put secrets in source control.
const ORIGIN = 'https://jy1148.github.io';
const NV = '2025-09-03';
const ID = /^[a-zA-Z0-9_-]{1,80}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };
function equalSecret(a,b) {
  if(typeof b!=='string'||b.length<32||typeof a!=='string')return false;
  const x=new TextEncoder().encode(a), y=new TextEncoder().encode(b);
  let diff=x.length^y.length;
  if(x.length>512||y.length>512)return false;
  for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x[i]||0)^(y[i]||0);
  return diff===0;
}
function reply(data,status=200,origin='') {
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  if(origin===ORIGIN){headers['Access-Control-Allow-Origin']=ORIGIN;headers['Access-Control-Allow-Methods']='GET, POST, OPTIONS';headers['Access-Control-Allow-Headers']='Authorization, Content-Type';}
  return new Response(JSON.stringify(data),{status,headers});
}
const rt=s=>({rich_text:[{text:{content:s}}]});
const title=s=>({title:[{text:{content:s}}]});
const date=t=>({date:t==null?null:{start:new Date(t).toISOString()}});
const getText=(p,k)=>(p[k]?.rich_text||p[k]?.title||[]).map(x=>x.plain_text??x.text?.content??'').join('');
function timestamp(x){return Number.isFinite(x)&&x>=0&&x<=Date.now()+60000;}
function validateId(x){if(typeof x!=='string'||!ID.test(x))fail(400,'Invalid record or category ID');return x;}
async function notion(env,path,method='GET',body) {
  if(!env.NOTION_TOKEN||!env.NOTION_DATA_SOURCE_ID)fail(503,'Notion connection not configured');
  const res=await fetch('https://api.notion.com/v1'+path,{method,headers:{Authorization:'Bearer '+env.NOTION_TOKEN,'Notion-Version':NV,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  if(!res.ok){
    // Do not return or log upstream bodies that could contain private information.
    if(res.status===429)fail(429,'Notion rate limit; wait and refresh before retrying');
    if(res.status===401||res.status===403||res.status===404)fail(502,'Notion connection not authorized; check integration and data source');
    fail(502,'Notion request failed (HTTP '+res.status+'); refresh before retrying');
  }
  return res.json();
}
function row(page){
  const p=page.properties||{}, id=getText(p,'Record ID'),categoryId=getText(p,'Category ID'),name=getText(p,'Name'),kind=p.Type?.select?.name;
  if(!ID.test(id))return null;
  if(kind==='Category'&&name&&COLOR.test(getText(p,'Color')))return {kind,id,name,color:getText(p,'Color'),pageId:page.id};
  if(kind==='Session'&&ID.test(categoryId)){
    const start=Date.parse(p.Start?.date?.start||''),end=p.End?.date?Date.parse(p.End.date.start):null;
    if(Number.isFinite(start)&&(end===null||(Number.isFinite(end)&&end>=start)))return {kind,id,categoryId,start,end,pageId:page.id};
  }
  return null;
}
async function snapshot(env){
  let rows=[],cursor;do{
    const q={page_size:100};if(cursor)q.start_cursor=cursor;
    const data=await notion(env,'/data_sources/'+encodeURIComponent(env.NOTION_DATA_SOURCE_ID)+'/query','POST',q);
    for(const page of data.results){const r=row(page);if(r)rows.push(r);else if(['Session','Category'].includes(page.properties?.Type?.select?.name))fail(409,'A managed Notion row has invalid fields; correct it before syncing');}cursor=data.has_more?data.next_cursor:null;
    if(rows.length>12000)fail(503,'Prototype history limit reached; date-window pagination is required');
  }while(cursor);
  return rows;
}
function stateOf(rows){
  const seen=new Set(),active=[];
  for(const r of rows){if(seen.has(r.id))fail(409,'Duplicate record ID in Notion; inspect the database before continuing');seen.add(r.id);if(r.kind==='Session'&&r.end===null)active.push(r);}
  if(active.length>1)fail(409,'More than one active timer in Notion; end the extra session(s) in Notion and refresh');
  const {categories,entries}=rows.reduce((a,r)=>{
    if(r.kind==='Category')a.categories.push({id:r.id,name:r.name,color:r.color});
    else if(r.end!==null)a.entries.push({id:r.id,categoryId:r.categoryId,start:r.start,end:r.end});
    return a;
  },{categories:[],entries:[]});
  const a=active[0];
  return {categories,entries,active:a?{id:a.id,categoryId:a.categoryId,start:a.start}:null};
}
async function create(env,props){
  const page=await notion(env,'/pages','POST',{parent:{type:'data_source_id',data_source_id:env.NOTION_DATA_SOURCE_ID},properties:props});
  const r=row(page);if(!r)fail(502,'Created row could not be read; refresh before retrying');return r;
}
async function close(env,r,now){
  const end=Math.max(now,r.start);
  await notion(env,'/pages/'+r.pageId,'PATCH',{properties:{End:date(end),'Duration (min)':{number:(end-r.start)/60000}}});
  r.end=end;
}
function category(rows,id){
  validateId(id);const c=rows.find(r=>r.id===id&&r.kind==='Category');if(!c)fail(400,'Unknown category');return c;
}
async function action(env,rows,input,shortcut=false){
  const st=stateOf(rows),op=input.op;
  const find=id=>rows.find(r=>r.id===id);
  if(op==='category'&&!shortcut){
    const id=validateId(input.id),name=typeof input.name==='string'?input.name.trim():'',color=input.color;
    if(!name||name.length>30||!COLOR.test(color||''))fail(400,'Invalid category');
    const exists=find(id);if(exists){if(exists.kind==='Category'&&exists.name===name&&exists.color===color)return stateOf(rows);fail(409,'Record ID conflict');}
    rows.push(await create(env,{Name:title(name),Type:{select:{name:'Category'}},'Record ID':rt(id),'Category ID':rt(id),Color:rt(color)}));
  }else if(op==='manual'&&!shortcut){
    const id=validateId(input.id),c=category(rows,input.categoryId),{start,end}=input;
    if(!timestamp(start)||!timestamp(end)||end<=start||end-start>45*86400000||end>Date.now()+1000)fail(400,'Invalid time range');
    const exists=find(id);if(exists){if(exists.kind==='Session'&&exists.categoryId===c.id&&exists.start===start&&exists.end===end)return stateOf(rows);fail(409,'Record ID conflict');}
    rows.push(await create(env,{Name:title(c.name),Type:{select:{name:'Session'}},'Record ID':rt(id),'Category ID':rt(c.id),Start:date(start),End:date(end),'Duration (min)':{number:(end-start)/60000}}));
  }else if(op==='start'){
    const c=category(rows,input.categoryId),id=validateId(input.id);
    const exists=find(id);if(exists){if(exists.kind==='Session'&&exists.categoryId===c.id)return stateOf(rows);fail(409,'Record ID conflict');}
    if(st.active?.categoryId===c.id&&shortcut)return stateOf(rows);
    if(!shortcut&&(input.expectedActive??null)!==(st.active?.id??null))fail(409,'Timer changed on another device; refresh and try again');
    const now=Date.now();if(st.active)await close(env,find(st.active.id),now);
    rows.push(await create(env,{Name:title(c.name),Type:{select:{name:'Session'}},'Record ID':rt(id),'Category ID':rt(c.id),Start:date(now)}));
  }else if(op==='stop'){
    if(!shortcut){const id=validateId(input.id),r=find(id);if(r?.kind==='Session'&&r.end!==null)return stateOf(rows);if(st.active?.id!==id)fail(409,'Timer changed on another device; refresh and try again');}
    if(st.active)await close(env,find(st.active.id),Date.now());
  }else if(op==='delete'&&!shortcut){
    const id=validateId(input.id),r=find(id);if(!r)return stateOf(rows);
    if(r.kind!=='Session'||r.end===null)fail(400,'Only completed sessions can be removed');
    await notion(env,'/pages/'+r.pageId,'PATCH',{archived:true});
    rows.splice(rows.indexOf(r),1);
  }else fail(400,'Unsupported action');
  return stateOf(rows);
}

// Counter endpoints. Each increment is an append-only event, not a read/modify/write total.
const typeFilter=kind=>({property:'Type',select:{equals:kind}});
const idFilter=id=>({property:'Record ID',rich_text:{equals:id}});
function counterRow(page){
  const p=page.properties||{},kind=p.Type?.select?.name;
  if(kind==='Category'){const r=row(page);if(!r)fail(409,'Invalid category in Notion');return r}
  if(kind!=='Count')return null;
  const id=getText(p,'Record ID'),categoryId=getText(p,'Category ID'),at=Date.parse(p.Start?.date?.start||'');
  const count=p.Count?.number;
  if(!ID.test(id)||!ID.test(categoryId)||!Number.isFinite(at)||!Number.isInteger(count)||count<1||count>10)fail(409,'Invalid counter event in Notion');
  return {kind,id,categoryId,at,count,pageId:page.id};
}
async function counterRows(env,filter){
  const rows=[];let cursor,steps=0;do{
    const query={page_size:100,filter};if(cursor)query.start_cursor=cursor;
    const data=await notion(env,'/data_sources/'+encodeURIComponent(env.NOTION_DATA_SOURCE_ID)+'/query','POST',query);
    for(const p of data.results){const r=counterRow(p);if(r)rows.push(r)}
    cursor=data.has_more?data.next_cursor:null;
    if(++steps>=20&&cursor)fail(503,'Too many records for this request; narrow the date range');
  }while(cursor);
  const seen=new Set();for(const r of rows){if(seen.has(r.id))fail(409,'Duplicate record ID in Notion; inspect the database');seen.add(r.id)}
  return rows;
}
const counterCategory=r=>({id:r.id,name:r.name,color:r.color});
const counterEvent=r=>({id:r.id,categoryId:r.categoryId,at:r.at,count:r.count});
async function counterState(env,params){
  const fromRaw=params.get('from'),toRaw=params.get('to'),from=Number(fromRaw),to=Number(toRaw);
  if(fromRaw===null||toRaw===null||!Number.isFinite(from)||!Number.isFinite(to)||from<0||to<=from||to-from>172800000||from>Date.now()+172800000)fail(400,'Invalid counter date window');
  const rows=await counterRows(env,{or:[typeFilter('Category'),{and:[typeFilter('Count'),{property:'Start',date:{on_or_after:new Date(from).toISOString()}},{property:'Start',date:{before:new Date(to).toISOString()}}]}]});
  return {categories:rows.filter(r=>r.kind==='Category').map(counterCategory),events:rows.filter(r=>r.kind==='Count').map(counterEvent)};
}
async function counterCreate(env,properties){
  const page=await notion(env,'/pages','POST',{parent:{type:'data_source_id',data_source_id:env.NOTION_DATA_SOURCE_ID},properties});
  const r=counterRow(page);if(!r)fail(502,'Created counter record could not be read; refresh before retrying');return r;
}
async function counterAction(env,input,shortcut=false){
  const op=shortcut?'increment':input.op;
  if(op==='increment'){
    const id=validateId(input.id||(shortcut?crypto.randomUUID():'')),categoryId=validateId(input.categoryId);
    const amount=input.amount===undefined?1:input.amount;
    if(!Number.isInteger(amount)||amount<1||amount>10)fail(400,'Invalid count amount');
    const at=input.at===undefined?Date.now():input.at;
    if(!timestamp(at)||at<0)fail(400,'Invalid counter timestamp');
    const rows=await counterRows(env,{or:[{and:[typeFilter('Category'),idFilter(categoryId)]},{and:[typeFilter('Count'),idFilter(id)]}]});
    const previous=rows.find(r=>r.kind==='Count'&&r.id===id);
    const cat=category(rows,categoryId);
    if(previous){if(previous.categoryId!==categoryId||previous.count!==amount||(input.at!==undefined&&previous.at!==at))fail(409,'Counter record ID conflict');return {ok:true,category:cat.name,event:counterEvent(previous)}}
    const r=await counterCreate(env,{Name:title(cat.name),Type:{select:{name:'Count'}},'Record ID':rt(id),'Category ID':rt(categoryId),Start:date(at),Count:{number:amount}});
    return {ok:true,category:cat.name,event:counterEvent(r)};
  }
  if(shortcut)fail(400,'Shortcut can only increment a counter');
  if(op==='category'){
    const id=validateId(input.id),name=typeof input.name==='string'?input.name.trim():'',color=input.color;
    if(!name||name.length>30||!COLOR.test(color||''))fail(400,'Invalid category');
    const rows=await counterRows(env,{and:[typeFilter('Category'),idFilter(id)]});
    if(rows.length){const c=rows[0];if(c.name!==name||c.color!==color)fail(409,'Category ID conflict');return {ok:true,category:counterCategory(c)}}
    const r=await counterCreate(env,{Name:title(name),Type:{select:{name:'Category'}},'Record ID':rt(id),'Category ID':rt(id),Color:rt(color)});
    return {ok:true,category:counterCategory(r)};
  }
  if(op==='delete'){
    const id=validateId(input.id),rows=await counterRows(env,{and:[typeFilter('Count'),idFilter(id)]});
    if(rows.length)await notion(env,'/pages/'+rows[0].pageId,'PATCH',{archived:true});
    return {ok:true,id};
  }
  fail(400,'Unsupported counter action');
}

export default {
  async fetch(req,env){
    const origin=req.headers.get('Origin')||'',path=new URL(req.url).pathname;
    if(origin&&origin!==ORIGIN)return reply({error:'Origin not allowed'},403);
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:reply({},200,origin).headers});
    if(path==='/'&&req.method==='GET')return reply({service:'Time Tracker API',version:4},200,origin);
    const authorization=req.headers.get('Authorization')||'';const token=authorization.startsWith('Bearer ')?authorization.slice(7):'';
    const shortcut=path==='/api/shortcut'||path==='/api/shortcut/count'||path==='/api/shortcut/widget';
    const counterClient=path==='/api/shortcut/count'||path==='/api/shortcut/widget';
    const configured=counterClient?env.COUNTER_TOKEN:shortcut?env.SHORTCUT_TOKEN:env.APP_TOKEN;
    const secret=typeof configured==='string'?configured.trim():'';
    const legacyCounter=path==='/api/shortcut/count'&&equalSecret(token.trim(),env.SHORTCUT_TOKEN);
    if((secret.length<32||new TextEncoder().encode(secret).length>512)&&!legacyCounter)return reply({error:counterClient?'COUNTER_TOKEN is not configured correctly in the deployed Worker':shortcut?'SHORTCUT_TOKEN is not configured correctly in the deployed Worker':'APP_TOKEN is missing or invalid in the deployed Worker. Check production Variables and Secrets, then deploy again.'},503,origin);
    if(!equalSecret(token.trim(),secret)&&!legacyCounter)return reply({error:'Unauthorized: access key does not match the deployed Worker secret'},401,origin);
    try{
      // Read-only widget summary with the restricted shortcut credential.
      if(path==='/api/shortcut/widget'&&req.method==='GET'){
        const params=new URL(req.url).searchParams;
        const data=await counterState(env,params);
        const totals=Object.create(null);
        for(const event of data.events)totals[event.categoryId]=(totals[event.categoryId]||0)+event.count;
        return reply({categories:data.categories,totals},200,origin);
      }
      if(path==='/api/counters'&&req.method==='GET')return reply(await counterState(env,new URL(req.url).searchParams),200,origin);
      if((path==='/api/counters/action'||path==='/api/shortcut/count')&&req.method==='POST'){
        const raw=await req.text();if(raw.length>8192)fail(413,'Request is too large');
        let input;try{input=JSON.parse(raw)}catch{fail(400,'Invalid JSON')};if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Invalid request');
        return reply(await counterAction(env,input,path==='/api/shortcut/count'),200,origin);
      }
      if(path==='/api/state'&&req.method==='GET')return reply(stateOf(await snapshot(env)),200,origin);
      if((path==='/api/action'||path==='/api/shortcut')&&req.method==='POST'){
        const raw=await req.text();if(raw.length>8192)fail(413,'Request is too large');
        let input;try{input=JSON.parse(raw)}catch{fail(400,'Invalid JSON')};if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'Invalid request');
        if(shortcut&&!['start','stop'].includes(input.op))fail(400,'Shortcut can only start or stop timers');
        if(shortcut&&input.op==='start'&&!input.id)input.id=crypto.randomUUID();
        const state=await action(env,await snapshot(env),input,shortcut);
        return reply(shortcut?{ok:true,active:state.active}:state,200,origin);
      }
      return reply({error:'Not found'},404,origin);
    }catch(e){return reply({error:e.status?e.message:'Internal error'},e.status||500,origin);}
  }
};
