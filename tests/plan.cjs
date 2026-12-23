// Two browser-like sessions exercise the actual client and request handler.
// The Blob adapter runs in memory and all organizer credentials are throwaway.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {webcrypto,createHash,randomBytes}=require('node:crypto'),{gzipSync}=require('node:zlib');
const key=randomBytes(24).toString('base64url');
const hash=createHash('sha256').update(key).digest('hex');
const page=fs.readFileSync(require.resolve('../index.html'),'utf8').replace('__PREVIEW_KEY_HASH__',hash);
const script=page.split('<script>').at(-1).split('</script>')[0];
const rooms=[{id:'test',name:'Test',people:['Pat','Jer','Thomas','Jonah','Nelson','Ali','Bea','Cory','Dara']}];
Object.assign(process.env,{VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/silverstar-trip-hub-2027',
 SSPLAN_STORE_ID:'mock',SILVERSTAR_FEEDBACK_ROOMS:JSON.stringify(rooms),
 SILVERSTAR_FEEDBACK_HTML:gzipSync(page).toString('base64')});
let blob=null;
class Race extends Error {}
require.cache[require.resolve('@vercel/blob')]={loaded:true,exports:{
 BlobPreconditionFailedError:Race,
 get:async(path,opts)=>{
  assert.equal(opts.access,'private');assert.equal(opts.useCache,false);
  return blob?{stream:new Response(JSON.stringify(blob)).body,blob:{etag:blob.version}}:null;
 },
 put:async(path,body,opts)=>{
  if(blob&&opts.ifMatch!==blob.version)throw new Race();
  assert.ok(blob||opts.allowOverwrite===false);blob=JSON.parse(body);
 }}};
const handler=require('../api/plan.js');
async function fetch(url,opts={}){
 assert.equal(url,'/api/plan');
 let status=200,data;
 const req={method:opts.method||'GET',headers:{'content-type':'application/json',authorization:opts.headers?.Authorization},body:opts.body&&JSON.parse(opts.body)};
 await handler(req,{status(n){status=n;return this},setHeader(){},json(d){data=structuredClone(d)}});
 return {status,ok:status===200,json:async()=>data};
}
function session(who){
 const app={},fields={},events={},messages=[];
 const store=()=>{const m=new Map();return {setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),get length(){return m.size},removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]}};
 const doc={getElementById:id=>id==='app'?app:fields[id],querySelectorAll:()=>[],body:{classList:{toggle(){}}},
 addEventListener(k,f){(events[k]??=[]).push(f)}};
 const context=vm.createContext({window:{WBW_FEEDBACK:{rooms,sharedPlan:true},addEventListener(){},scrollTo(){}},
  console,document:doc,crypto:webcrypto,confirm:()=>true,location:{pathname:'/',hash:''},Date,URL,
  localStorage:store(),sessionStorage:store(),keyBytes:Uint8Array.from(Buffer.from(key)).buffer,
  fetch,setInterval(){},AbortSignal,messages});
 const run=s=>vm.runInContext(s,context);
 run(script);run("toast=(msg)=>messages.push(msg);submitName("+JSON.stringify(who)+");setTab('cars')");
 return {run,fields,app,messages,flush:()=>run('writeQueue'),refresh:()=>run('syncPlan(true)'),
 click:(act,id)=>events.click[0]({target:{closest:()=>({dataset:{act,id}})}})};
}
async function test(){
 const a=session('Pat'),b=session('Bea');
 await Promise.all([a.refresh(),b.refresh()]);
 assert.equal(blob,null);
 assert.equal(a.run('tripTeams(currentEvent()).length'),0);
 assert.equal(a.run('tripGames(currentEvent()).length'),12);
 assert.match(a.app.innerHTML,/All-wheel drive/);assert.doesNotMatch(b.app.innerHTML,/data-act="ss-vehicle"/);
 a.run("setVehicleOption('ss-car-0','drive','Two-wheel drive');setVehicleOption('ss-car-0','drive','All-wheel drive');setVehicleOption('ss-car-0','tires','Winter tires')");
 b.run("tripJoinCar('ss-car-0','Ali')");
 await Promise.all([a.flush(),b.flush()]);
 assert.equal(blob.cars[0].drive,'All-wheel drive');assert.equal(blob.cars[0].tires,'Winter tires');
 assert.deepEqual(blob.cars[0].riders,['Ali']);
 await b.refresh();b.run("tripJoinCar('ss-car-1','Ali')");await b.flush();
 assert.deepEqual(blob.cars[0].riders,[]);assert.deepEqual(blob.cars[1].riders,['Ali']);
 await a.refresh();assert.equal(a.run("currentEvent().cars[1].riders[0]"),'Ali');
 b.run("setTab('games');tripSaveTeam('new')");
 assert.doesNotMatch(b.app.innerHTML,/ss-new-team|ss-score-game/);
 assert.equal((await fetch('/api/plan',{method:'POST',body:JSON.stringify({version:blob.version,actor:'Pat',area:'competition',data:{}})})).status,403);
 a.run("setTab('games');state.ui.hostForm=true");
 await a.run('openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})');
 assert.equal(a.run('tripHost()'),true);
 for(const name of ['Ali','Bea','Cory','Dara']){
  a.fields['ss-team-name-new']={value:'Team '+name};
  a.fields['ss-team-captain-new']={value:name};
  a.run("tripSaveTeam('new')");await a.flush();
 }
 assert.equal(blob.competition.teams.length,4,a.messages.join('|'));
 const score=async places=>{
  blob.competition.teams.forEach((team,i)=>a.fields['rank-ss-game-0-'+team.id]={value:String(places[i])});
  a.run("state.ui.ssScoring='ss-game-0';saveResult('ss-game-0')");await a.flush();
 };
 await score([1,2,3,4]);assert.deepEqual(blob.competition.scores.map(s=>s.value),[5,3,2,1],a.messages.join('|'));
 await score([2,1,3,3]);assert.deepEqual(blob.competition.scores.map(s=>s.value),[3,5,2,2]);
 await b.refresh();assert.equal(b.run('tripScore(currentEvent(),currentEvent().teams[1].id)'),5);
 assert.ok(b.app.innerHTML.indexOf('Team Bea')<b.app.innerHTML.indexOf('Team Ali'));
 a.click('ss-undo-result','ss-game-0');await a.flush();assert.equal(blob.competition.scores.length,0);
 a.run("lockOrganizer();render()");assert.doesNotMatch(a.app.innerHTML,/ss-new-team|ss-score-game/);
 b.run("setTab('cars');tripRemoveRider('ss-car-1','Ali')");await b.flush();assert.deepEqual(blob.cars[1].riders,[]);
 assert.equal(blob.competition.teams.length,4);
 process.env.VERCEL_ENV='production';
 assert.equal((await fetch('/api/plan')).status,404);
 console.log('PASS: isolated preview API, two guest sessions, race handling, vehicle options, transfers, organizer-only draft, scores, tie, correction, undo and production isolation.');
}
test().catch(e=>{console.error(e.message.slice(0,450),e.stack?.split('\n').filter(l=>l.includes('at ')).slice(0,4));process.exitCode=1});
