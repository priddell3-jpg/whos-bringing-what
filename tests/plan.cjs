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
const packs=new Map();
class Race extends Error {}
require.cache[require.resolve('@vercel/blob')]={loaded:true,exports:{
 BlobPreconditionFailedError:Race,
 head:async(path,opts)=>{
  if(path.includes('/private/'))return {etag:packs.get(path).version};
  assert.equal(opts.access,'private');assert.ok(blob);
  return {etag:blob.version};
 },
 get:async(path,opts)=>{
  assert.equal(opts.access,'private');assert.equal(opts.useCache,false);
  if(path.includes('/private/'))return packs.has(path)?{stream:new Response(JSON.stringify(packs.get(path))).body}:null;
  return blob?{stream:new Response(JSON.stringify(blob)).body,blob:{etag:'W/"'+blob.version+'-gzip"'}}:null;
 },
 put:async(path,body,opts)=>{
  if(path.includes('/private/')){
    assert.equal(opts.access,'private');
    if(packs.has(path)&&opts.ifMatch!==packs.get(path).version)throw new Race();
    packs.set(path,JSON.parse(body));return;
  }
  if(blob&&opts.ifMatch!==blob.version)throw new Race();
  if(blob)assert.equal(opts.allowOverwrite,true);
  assert.ok(blob||opts.allowOverwrite===false);blob=JSON.parse(body);
 }}};
const handler=require('../api/plan.js');
async function fetch(url,opts={}){
 assert.ok(['/api/plan','/api/plan?packing=1'].includes(url));
 let status=200,data,cookie;
 const req={query:url.includes('?')?{packing:'1'}:{},method:opts.method||'GET',headers:{cookie:opts.headers?.Cookie,'x-trip-name':opts.headers?.['X-Trip-Name'],'x-trip-pack':opts.headers?.['X-Trip-Pack'],'content-type':'application/json',authorization:opts.headers?.Authorization},body:opts.body&&JSON.parse(opts.body)};
 await handler(req,{status(n){status=n;return this},setHeader(k,v){if(k==='Set-Cookie')cookie=v;},json(d){data=structuredClone(d)}});
 return {status,cookie,ok:status===200,json:async()=>data};
}
function session(who,jar={}){
 const browserFetch=async(url,opts={})=>{
   const result=await fetch(url,{...opts,headers:{...opts.headers,Cookie:jar.cookie}});
   if(result.cookie){
     assert.match(result.cookie,/Path=\/; Secure; HttpOnly; SameSite=Strict/);
     jar.cookie=result.cookie.split(';')[0];
   }
   return result;
 };
 const app={},fields={},events={},messages=[];let timer;
 const store=()=>{const m=new Map();return {setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),get length(){return m.size},removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]}};
 const doc={getElementById:id=>id==='app'?app:fields[id],querySelectorAll:q=>q.startsWith('#ex-split')?['Pat','Bea'].map(name=>({checked:true,dataset:{name}})):[],body:{classList:{toggle(){}}},
 addEventListener(k,f){(events[k]??=[]).push(f)}};
 const context=vm.createContext({window:{WBW_FEEDBACK:{rooms,sharedPlan:true},addEventListener(){},scrollTo(){}},
  console,document:doc,crypto:webcrypto,confirm:()=>true,location:{pathname:'/',hash:''},Date,URL,
  localStorage:store(),sessionStorage:store(),keyBytes:Uint8Array.from(Buffer.from(key)).buffer,
  fetch:browserFetch,setInterval(fn){timer=fn},AbortSignal,messages});
 const run=s=>vm.runInContext(s,context);
 run(script);run("toast=(msg)=>messages.push(msg);submitName("+JSON.stringify(who)+");setTab('cars')");
 return {run,fields,app,messages,flush:()=>run('writeQueue'),refresh:()=>run('syncPlan(true)'),
 tick:()=>{run('lastPlanRead=0');return timer()},
 fill:(id,value)=>fields[id]={value,focus(){}},
 submit:(form,id,kind)=>events.submit.forEach(fn=>fn({preventDefault(){},target:{closest:()=>({dataset:{form,id,kind}})}})),
 click:(act,id)=>events.click.forEach(fn=>fn({target:{closest:q=>q==='[data-act]'?{dataset:{act,id}}:null}}))};
}
async function sharedSections(a,b){
 // Start from an existing car/competition-only deployment.
 const {version,cars,competition}=blob;
 blob={version,cars,competition};
 await Promise.all([a.refresh(),b.refresh()]);
 assert.deepEqual((await (await fetch('/api/plan')).json()).rooms,rooms);
 const post=async(area,data,admin=false)=>fetch('/api/plan',{method:'POST',headers:admin?{Authorization:'Bearer '+key}:{},
   body:JSON.stringify({actor:'Pat',version:blob.version,area,data})});
 assert.equal((await post('rooms',[])).status,403);
 assert.equal((await post('items',[{id:'t',title:'Forbidden',rooms:[],by:'Pat',note:'',broughtBy:null}])).status,422);
 assert.equal((await post('rooms',[...rooms,{...rooms[0],id:'other'}],true)).status,422);
 assert.equal((await post('attendees',[{name:'Pat',guests:1}])).status,422);
 assert.equal((await post('competition',{...competition,rooms:[]},true)).status,422);
 const doors=[{name:'Test East',street:'111 Sample Drive'},{name:'Test West',street:'113 Sample Drive'}];
 assert.equal((await post('duplex',doors)).status,403);
 assert.equal((await post('duplex',[doors[0],doors[0]],true)).status,422);
 assert.equal((await post('duplex',[doors[0],{...doors[1],url:'https://example.com'}],true)).status,422);
 const beforeDuplex=await (await fetch('/api/plan')).json();
 assert.equal((await post('duplex',doors,true)).status,200);
 assert.deepEqual(blob,{...beforeDuplex,duplex:doors,version:blob.version});
 await b.refresh();b.run("setTab('cars')");
 assert.match(b.app.innerHTML,/Directions &amp; parking/);
 let jumped=false;
 b.fields['ss-duplex']={focus(){},scrollIntoView(){jumped=true}};
 b.click('ss-duplex');
 assert.ok(jumped);
 assert.equal(b.run('state.tab'),'overview');
 const arrival=b.app.innerHTML;
 for(const s of ['111 Sample Drive','113 Sample Drive','Test East','Test West','Coquihalla','97C','Silver Star Road','Six spots','far left','Ski room','Walmart','DriveBC','Find liquor stores'])assert.ok(arrival.includes(s),s);
 const maps=[...arrival.matchAll(/href="(https:\/\/www.google.com\/maps\/[^"]+)"/g)].map(m=>new URL(m[1].replaceAll('&amp;','&')));
 assert.equal(maps.length,5);
 const route=maps.find(m=>m.pathname==='/maps/dir/').searchParams;
 assert.equal(route.get('destination'),'111 Sample Dr, Vernon, BC');
 assert.equal(route.get('travelmode'),'driving');
 assert.equal(route.get('waypoints'),'Harvey Ave & Richter St, Kelowna, BC');
 assert.ok(!route.has('origin'));
 const pins=maps.filter(m=>m.pathname==='/maps/search/').map(m=>m.searchParams.get('query'));
 assert.deepEqual(pins,['111 Sample Dr, Vernon, BC','113 Sample Dr, Vernon, BC','Walmart Supercentre, 2200 58 Ave, Vernon, BC','Liquor stores in Vernon, BC']);
 console.log('PASS: organizer-only duplex update, both local pins, Kelowna waypoint, store links and Cars shortcut.');
 assert.match(a.run('viewTripOverview(currentEvent())'),/No RSVP needed/);
 const kit=a.run(`viewBringing({...currentEvent(),items:["games","tech","kitchen","house","other"].map(
   (k,i)=>({id:"ss-"+k+"-test",title:"Test item "+i,by:"Pat",note:"",broughtBy:null}))})`);
 for(const title of ["Games","Music &amp; tech","Kitchen","House supplies","What to pack","Borrow gear"]){
   assert.ok(kit.includes(title),title);
 }
 assert.equal((kit.match(/data-act="claim"/g)||[]).length,5);
 assert.equal((kit.match(/<details class="supply-group" id="needs-/g)||[]).length,4);
 a.run("setTab('bringing')");b.run("setTab('bringing')");
 a.fill('it-title','Breakfast supplies');a.run("addItem('need')");
 b.fill('it-title','Tea');b.run("addItem('bring')");
 await Promise.all([a.flush(),b.flush()]);
 assert.equal(blob.items.length,2,a.messages+' '+b.messages);
 const refresh=async()=>Promise.all([a.refresh(),b.refresh()]);
 await refresh();
 const id=blob.items.find(r=>r.title==='Breakfast supplies').id;
 for(const s of [a,b]){
   assert.match(s.app.innerHTML,/Breakfast supplies/);
   assert.match(s.app.innerHTML,/Tea/);
   s.run('claim('+JSON.stringify(id)+')');
 }
 await Promise.all([a.flush(),b.flush()]);
 const winner=blob.items.find(r=>r.id===id).broughtBy;
 assert.ok(['Pat','Bea'].includes(winner));
 await refresh();
 for(const s of [a,b])assert.equal(s.run('currentEvent().items.find(r=>r.id==='+JSON.stringify(id)+').broughtBy'),winner);
 const owner=winner==='Pat'?a:b;
 owner.run('cancelClaim('+JSON.stringify(id)+')');await owner.flush();
 assert.equal(blob.items.find(r=>r.id===id).broughtBy,null);
 await refresh();
 for(const s of [a,b]){
   s.fill('cm-item-'+id,'From '+s.run('state.me'));s.submit('comment',id,'item');
 }
 await Promise.all([a.flush(),b.flush()]);
 assert.equal(blob.items.find(r=>r.id===id).comments.length,2);
 assert.equal((await post('items',blob.items.filter(r=>r.by!=='Bea'))).status,422);
 const myList=s=>s.run('myPacking(currentEvent())');
 assert.match(myList(b),/Tea/);assert.doesNotMatch(myList(a),/Tea/);
 a.run('claim('+JSON.stringify(id)+')');await a.flush();await b.refresh();
 assert.match(myList(a),/Breakfast supplies/);assert.doesNotMatch(myList(b),/Breakfast supplies/);
 a.run('cancelClaim('+JSON.stringify(id)+')');await a.flush();await b.refresh();
 assert.doesNotMatch(myList(a),/Breakfast supplies/);
 b.fill('it-title','Goggles');b.fill('it-note','Secret test note');await b.run("setAddMode('packing');addItem('need')");
 b.fill('gear-title','Gloves');b.submit('borrow-gear');
 await b.flush();await a.refresh();
 assert.match(myList(b),/Goggles/);assert.match(myList(b),/Secret test note/);
 assert.doesNotMatch(a.app.innerHTML,/Goggles|Secret test note/);assert.match(a.app.innerHTML,/Gloves/);
 assert.doesNotMatch(JSON.stringify(blob),/Goggles|Secret test note/);
 assert.doesNotMatch(JSON.stringify(await (await fetch('/api/plan')).json()),/Goggles|Secret test note/);
 assert.equal((await fetch('/api/plan?packing=1')).status,403);
 assert.equal((await post('items',[...blob.items,{id:'leak',personal:true,by:'Pat',owner:'Pat',broughtBy:null,title:'Private',note:''}])).status,422);
 const other=session('Bea');await other.refresh();other.run("setTab('bringing')");
 assert.doesNotMatch(myList(other),/Goggles/);
 other.fill('pack-code',b.run('packKey(state.me)'));await other.run('pairPacking()');
 assert.match(myList(other),/Goggles/);
 await other.run("editPacking({id:'one',title:'Boots',note:''})");
 await b.run('syncPack()');assert.match(myList(b),/Boots/);
 await b.run("editPacking({id:'one'},true)");await other.run('syncPack()');
 assert.doesNotMatch(myList(other),/Boots/);
 other.run("changeName();submitName('Pat');setTab('bringing')");await other.refresh();
 assert.doesNotMatch(other.app.innerHTML,/Goggles|Secret test note/);
 const gear=blob.gearRequests[0].id;
 a.fill('cm-gear-'+gear,'I have a spare pair');a.submit('comment',gear,'gear');await a.flush();await b.refresh();
 assert.match(b.app.innerHTML,/I have a spare pair/);
 assert.doesNotMatch(myList(a),/Gloves/);
 a.click('gear-lend',gear);await a.flush();await b.refresh();
 assert.equal(blob.gearRequests[0].lender,'Pat');assert.match(myList(a),/Gloves/);
 assert.match(b.app.innerHTML,/Covered by Pat/);assert.doesNotMatch(myList(b),/Gloves/);
 assert.equal((await fetch('/api/plan',{method:'POST',body:JSON.stringify({actor:'Cory',area:'gearRequests',version:blob.version,data:[{...blob.gearRequests[0],lender:'Cory'}]})})).status,422);
 a.click('gear-release',gear);await a.flush();await b.refresh();
 assert.doesNotMatch(myList(a),/Gloves/);assert.equal(blob.gearRequests[0].sorted,false);
 a.click('gear-lend',gear);await a.flush();await b.refresh();
 b.click('gear-sort',gear);await b.flush();await a.refresh();
 assert.doesNotMatch(myList(a),/Gloves/);assert.equal(blob.gearRequests[0].lender,undefined);
 b.click('gear-sort',gear);await b.flush();assert.equal(blob.gearRequests[0].sorted,true);
 console.log('PASS: isolated private items, same-name device, optional pairing, claimed supplies, lending, withdrawal and reopening.');
 a.run("rsvpIn()");b.run("rsvpIn()");
 await Promise.all([a.flush(),b.flush()]);assert.equal(blob.attendees.length,2);
 assert.equal((await post('attendees',[])).status,422);
 b.fill('tv-arrive-from','Test stop');b.submit('travel');
 a.fill('tv-arrive-from','Other stop');a.submit('travel');
 await Promise.all([a.flush(),b.flush()]);
 assert.equal(blob.travel.Bea.arrive.place,'Test stop');assert.equal(blob.travel.Pat.arrive.place,'Other stop');
 assert.equal((await post('travel',{})).status,422);
 a.fill('ex-title','Groceries');a.fill('ex-amount','20.00');a.submit('expense');
 a.fill('td-title','Hike');a.submit('idea');a.fill('task-title','Buy supplies');a.submit('task-add');
 await a.flush();await b.refresh();
 b.run("setTab('todo');toggleInterest(currentEvent().ideas[0].id)");
 b.click('task-toggle',blob.tasks[0].id);await b.flush();
 assert.equal(blob.tasks[0].done,true);assert.deepEqual(blob.ideas[0].interested,['Pat','Bea']);
 b.run("setTab('costs')");assert.match(b.app.innerHTML,/Groceries/);
 a.run("toggleSettled(currentEvent().expenses[0].id)");await a.flush();assert.equal(blob.expenses[0].settled,true);
 b.run("setTab('rooms');tripSaveRoom('test')");
 assert.doesNotMatch(b.app.innerHTML,/ss-edit-room/);
 a.run("setTab('more')");
 const previous={id:'silverstar2027',rooms:[{...rooms[0],name:'Local room'}]};
 a.run('localStorage.setItem(EKEY,'+JSON.stringify(JSON.stringify([previous]))+');render()');
 assert.match(a.app.innerHTML,/Use these assignments/);
 a.click('ss-publish',a.run('previousEntries(currentEvent())[0].key'));await a.flush();
 assert.equal(blob.rooms[0].name,'Local room');
 await b.tick();assert.match(b.app.innerHTML,/Local room/);
 a.run("setTab('rooms')");a.click('ss-edit-room','test');
 a.fill('ss-room-name-test','Garden room');a.fill('ss-room-side-test','Side A');
 a.fill('ss-room-cap-test','10');a.fill('ss-room-people-test',rooms[0].people.join(', '));
 b.run('document.hidden=true');
 a.submit('ss-room','test');await a.flush();await b.tick();
 assert.doesNotMatch(b.app.innerHTML,/Garden room/);
 b.run('document.hidden=false;document.activeElement={matches:()=>true}');
 await b.tick();
 assert.equal(b.run("currentEvent().rooms[0].name"),'Garden room');
 assert.equal(b.run("pendingRender"),true);assert.doesNotMatch(b.app.innerHTML,/Garden room/);
 b.run('document.activeElement=null;backgroundRender()');
 assert.match(b.app.innerHTML,/Garden room/);
 b.run("setTab('overview')");assert.match(b.app.innerHTML,/Side A · Garden room/);
 b.run("setTab('bringing')");assert.match(b.app.innerHTML,/Breakfast supplies/);
 assert.equal(b.run('localStorage.getItem(EKEY)'),undefined);
 assert.deepEqual(blob.cars,cars);assert.deepEqual(blob.competition,competition);
 const priorItems=structuredClone(blob.items);
 a.run("setTab('more')");assert.match(a.app.innerHTML,/Groceries/);
 for(const s of [a,b]){
   s.run("setTab('groceries')");
   assert.match(s.app.innerHTML,/two vegetarians/);
   assert.match(s.app.innerHTML,/Saf’s taking the lead on one dinner/);
   assert.equal(s.run("groceryMatch({items:[{title:'Aluminum foil'}],groceries:[]},'Tin foil','new')").includes('Bringing'),true);
 }
 a.fill('food-new','Eggs');a.fill('qty-new','2 dozen');a.submit('ss-grocery','new');
 b.fill('food-new','Bread');b.fill('qty-new','3 loaves');b.submit('ss-grocery','new');
 await Promise.all([a.flush(),b.flush()]);await refresh();
 assert.equal(blob.groceries.length,2);
 const eggs=blob.groceries.find(r=>r.title==='Eggs').id,bread=blob.groceries.find(r=>r.title==='Bread').id;
 b.fill('food-new','eggs');b.submit('ss-grocery','new');await b.flush();
 assert.equal(blob.groceries.length,2);assert.match(b.messages.at(-1),/Already on/);
 b.click('ss-food-edit',eggs);b.fill('food-'+eggs,'Eggs');b.fill('qty-'+eggs,'3 dozen');b.submit('ss-grocery',eggs);
 await b.flush();await a.refresh();
 assert.match(a.app.innerHTML,/3 dozen/);
 a.click('ss-food-shop',eggs);b.click('ss-food-home',eggs);
 await Promise.all([a.flush(),b.flush()]);await refresh();
 const eggRow=()=>blob.groceries.find(r=>r.id===eggs);
 const shopper=eggRow().who==='Pat'?a:b;
 assert.ok(['Pat','Bea'].includes(eggRow().who));
 shopper.click('ss-food-done',eggs);await shopper.flush();await refresh();
 assert.equal(eggRow().done,true);assert.match(b.app.innerHTML,/Bought or packed/);
 shopper.click('ss-food-done',eggs);shopper.click('ss-food-release',eggs);await shopper.flush();
 assert.equal(eggRow().who,null);
 b.click('ss-food-home',bread);await b.flush();await a.refresh();
 assert.match(a.app.innerHTML,/From home · Bea/);
 assert.equal((await post('groceries',blob.groceries.filter(r=>r.id!==bread))).status,422);
 b.click('ss-food-remove',bread);await b.flush();assert.equal(blob.groceries.length,1);
 assert.deepEqual(blob.items,priorItems);
 assert.deepEqual(blob.duplex,doors);
 console.log('PASS: grocery edits, cross-list foil check, simultaneous claims, shopping, packing, undo and release.');
 b.run("setTab('bringing')");
 const c=session('Cory');await c.refresh();
 c.run('setTab("rooms")');assert.match(c.app.innerHTML,/Garden room/);
 for(const tab of ['overview','cars','bringing','games','rooms','todo','more','travel','costs','groceries']){
   c.run('setTab('+JSON.stringify(tab)+')');
   assert.match(c.app.innerHTML,/Shared with the group/);
   assert.doesNotMatch(c.app.innerHTML,/stay on this device|On this device|ss-new-room/);
 }
 const old={id:'silverstar2027',items:[{id:'old',by:'Cory',title:'Old cocoa',note:'',broughtBy:'Cory',comments:[{by:'Ali',body:'Private test'}]},
   {id:'x',by:'Ali',title:'Other device entry'}],rooms:[{...rooms[0],name:'Old beds'}]};
 c.run('localStorage.setItem(EKEY,'+JSON.stringify(JSON.stringify([old]))+');setTab("more")');
 assert.match(c.app.innerHTML,/Old cocoa/);assert.doesNotMatch(c.app.innerHTML,/Other device entry|Old beds/);
 assert.doesNotMatch(JSON.stringify(blob),/Old cocoa|Private test/);
 c.click('ss-publish',c.run('previousEntries(currentEvent())[0].key'));await c.flush();await b.refresh();
 assert.match(b.app.innerHTML,/Old cocoa/);assert.doesNotMatch(JSON.stringify(blob),/Private test/);
 assert.equal(c.run('previousEntries(currentEvent()).length'),0);
 c.click("host-open");await c.run("openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})");
 assert.match(c.app.innerHTML,/shared bedrooms have changed/);
 assert.equal(c.run('previousEntries(currentEvent())[0].ready'),false);
 assert.doesNotMatch(JSON.stringify(blob),/Old beds/);
 b.run('const connected=fetch;fetch=async()=>{throw Error("offline")}');
 await b.refresh();assert.match(b.app.innerHTML,/Offline/);
 b.run('fetch=connected');await b.tick();assert.match(b.app.innerHTML,/Shared with the group/);
 console.log('PASS: upgrade, shared Bringing, simultaneous claims and replies, gear, packing, RSVP, travel, expenses, tasks, activities, bedrooms, guest safeguards and opt-in recovery.');
}
function testLounge(s){
 const games=JSON.parse(s.run("JSON.stringify(currentEvent().games)"));
 assert.equal(new Set(games.map(g=>g.id)).size,15);
 assert.match(s.app.innerHTML,/Got a game idea\? Message Pat/);
 assert.match(s.app.innerHTML,/Weekend picks<.*15 games/);
 for(const g of games)assert.equal(s.app.innerHTML.split('<h3>'+g.title+'</h3>').length,2,g.title);
 assert.equal(games.filter(g=>g.id.startsWith('ss-tv-')).length,4);
 assert.equal(games.filter(g=>g.id.startsWith('ss-party-')).length,3);
 for(const label of ['TV mode','Partner egg toss','SilverStar pub quiz','WorldGuessr','Bandle song challenge','Sporcle country relay','Karaoke panel','Flip cup tournament','Boat race relay','Cheers to the Governor','Fishbowl','Beer pong shootout'])assert.ok(s.app.innerHTML.includes(label),label);
 assert.doesNotMatch(s.app.innerHTML,/Medusa|Beer bong|Keg stand|TimeGuessr|JetPunk|Team dinner challenge|Darts-themed|>Boat race</);
 const dialog=s.fields['tv-view']={open:false,dataset:{},querySelector(){return null},
   showModal(){this.open=true;},close(){this.open=false;this.onclose?.()}};
 s.click('ss-tv-home');
 assert.equal(dialog.open,true);
 assert.match(dialog.innerHTML,/Pick a round/);
 assert.equal((dialog.innerHTML.match(/data-act="ss-tv-open"/g)||[]).length,4);
 for(const id of ['ss-tv-world','ss-tv-sporcle','ss-tv-song']){
   s.click('ss-tv-open',id);
   assert.match(dialog.innerHTML,/target="_blank" rel="noopener noreferrer" href="https:\/\//);
   assert.doesNotMatch(dialog.innerHTML,/ss-score-game|ss-new-team|organizer-file/);
 }
 s.click('ss-tv-open','ss-tv-quiz');
 const quiz=JSON.parse(s.run('JSON.stringify(pubQuestions)'));
 assert.equal(quiz.length,15);
 for(const [q,answer] of quiz){
   s.click('ss-tv-next');
   assert.ok(dialog.innerHTML.includes(q),q);
   assert.ok(!dialog.innerHTML.includes('class="screen-answer">'+answer+'</div>'));
   s.run("backgroundRender()");
   assert.ok(dialog.innerHTML.includes(q));
   s.click('ss-tv-next');
   assert.ok(dialog.innerHTML.includes('class="screen-answer">'+answer+'</div>'));
 }
 s.click('ss-tv-next');assert.match(dialog.innerHTML,/out of 15/);
 s.click('ss-tv-back');assert.ok(dialog.innerHTML.includes(quiz.at(-1)[1]));
 s.click('ss-tv-close');assert.equal(dialog.open,false);
 console.log('PASS: TV menu, external rounds, 15 questions, delayed reveals, background refresh and closing.');
}
async function testCarAccess(){
 const pat=session('Pat'),nelson=session('Nelson');
 await Promise.all([pat.refresh(),nelson.refresh()]);
 assert.doesNotMatch(pat.run("viewName()"),/>Preview</);
 const edit='data-act="ss-edit-car" data-id="ss-car-4"';
 assert.ok(!pat.app.innerHTML.includes(edit));
 assert.ok(nelson.app.innerHTML.includes(edit));
 assert.ok(pat.app.innerHTML.includes('id="ss-rider-ss-car-4"'));
 assert.match(pat.app.innerHTML,/Anyone can move passengers/);
 nelson.click('ss-edit-car','ss-car-4');
 nelson.fill('ss-label-ss-car-4','Rental SUV');
 nelson.fill('ss-seats-ss-car-4','3');
 nelson.fill('ss-drive-ss-car-4','All-wheel drive');
 nelson.fill('ss-tires-ss-car-4','Winter tires');
 nelson.submit('ss-car','ss-car-4');await nelson.flush();
 assert.equal(blob.cars[4].label,'Rental SUV');
 assert.equal(blob.cars[4].seats,3);
 await pat.refresh();
 const data=structuredClone(blob.cars);
 data[4].seats=2;
 assert.equal((await fetch('/api/plan',{method:'POST',body:JSON.stringify({version:blob.version,actor:'Pat',area:'cars',data})})).status,422);
 pat.run("tripJoinCar('ss-car-4','Bea')");await pat.flush();
 assert.deepEqual(blob.cars[4].riders,['Bea']);
 pat.run("setTab('more');state.ui.hostForm=true");
 await pat.run('openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})');
 pat.run("setTab('cars')");
 assert.ok(pat.app.innerHTML.includes(edit));
 pat.run("setVehicleOption('ss-car-4','tires','All-weather tires')");await pat.flush();
 await nelson.refresh();
 assert.equal(nelson.run('currentEvent().cars[4].tires'),'All-weather tires');
 assert.deepEqual(blob.cars[4].riders,['Bea']);
 blob=null;
 console.log('PASS: driver edits, passenger-only guest changes, organizer override, shared updates.');
}
async function testCosts(){
 const s=session('Pat');await s.refresh();s.run("setTab('costs');toggleExp(true)");
 assert.match(s.app.innerHTML,/Everyone \(9\)/);
 const people=Array.from({length:22},(_,i)=>'Guest'+i);
 const all={amount:100,paidBy:people[0],splitBetween:people};
 const subset={amount:9.99,paidBy:people[1],splitBetween:[people[2],people[3]]};
 function check(expenses){
   const result=JSON.parse(s.run('JSON.stringify(settleUp({expenses:'+JSON.stringify(expenses)+'}))'));
   const transfers=JSON.parse(s.run('JSON.stringify(settlePlan('+JSON.stringify(result.rows)+'))'));
   const net=new Map(result.rows.map(r=>[r.name,Math.round(r.bal*100)]));
   for(const t of transfers){
     net.set(t.from,net.get(t.from)+Math.round(t.amt*100));
     net.set(t.to,net.get(t.to)-Math.round(t.amt*100));
   }
   assert.ok([...net.values()].every(n=>n===0));
   return result;
 }
 const full=check([all]);
 assert.equal(full.rows.length,22);
 assert.equal(full.rows.reduce((a,r)=>a+Math.round(r.owed*100),0),10000);
 assert.equal(full.rows.filter(r=>r.owed===4.55).length,12);
 const small=check([subset]);assert.equal(small.rows.length,3);
 assert.equal(small.rows.find(r=>r.name===people[1]).owed,0);
 assert.equal(small.rows.find(r=>r.name===people[2]).owed,5);
 assert.equal(small.rows.find(r=>r.name===people[3]).owed,4.99);
 check([all,subset]);check([{...all,amount:0.01}]);
 assert.deepEqual(check([all,{...subset,settled:true}]).rows,full.rows);
 console.log('PASS: full roster without RSVP, 22-way cents, excluded payer, subsets, net repayments and settlement.');
}
async function testDeposits(){
 const guest=session('Bea'),host=session('Pat');
 const live=['Pat','Bea',...Array.from({length:18},(_,i)=>'Camper '+i)];
 const open=['Guest A (TBD)','Guest B (TBD)'];
 blob={version:'initial',rooms:[{...rooms[0],people:[...live,...open]}]};
 await Promise.all([host.refresh(),guest.refresh()]);
 host.run("setTab('more');state.ui.hostForm=true");
 await host.run('openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})');
 for(const user of [host,guest])user.run("setTab('costs')");
 assert.deepEqual(JSON.parse(host.run('JSON.stringify(competitionRoster(currentEvent()).sort())')),live.slice().sort());
 assert.match(host.run('weekendGuests(currentEvent())'),/20 people · 2 open/);
 assert.doesNotMatch(host.run('passengerNames(currentEvent()).join()'),/TBD|Cory/);
 host.fill('house-deposit','305');host.fill('house-total','6600.04');
 host.submit('ss-lodging');await host.flush();
 assert.deepEqual(blob.lodging,{deposit:30500,total:660004,collector:'Pat',paid:[],split:[]});
 assert.match(host.app.innerHTML,/0 of 20 paid/);
 host.click('ss-lodging-paid','Bea');await host.flush();await guest.refresh();
 assert.deepEqual(blob.lodging.paid,['Bea']);
 assert.doesNotMatch(guest.app.innerHTML,/Mark paid|Undo payment/);
 assert.equal(guest.run('currentEvent().lodging.paid'),undefined);
 assert.match(guest.app.innerHTML,/\$305 per person/);
 assert.equal(guest.run('settleUp(currentEvent()).count'),0);
 const edit=(version,area,data,organizer=false)=>fetch('/api/plan',{method:'POST',
   headers:organizer?{Authorization:'Bearer '+key}:{},body:JSON.stringify({version,area,data,actor:'Pat'})});
 assert.equal((await edit(blob.version,'lodging',blob.lodging)).status,403);
 const conflict=await edit('old','tasks',[]);assert.equal(conflict.status,409);
 assert.equal((await conflict.json()).lodging.paid,undefined);
 assert.equal((await edit(blob.version,'lodging',{...blob.lodging,paid:open},true)).status,422);
 host.click('ss-lodging-undo','Bea');await host.flush();assert.deepEqual(blob.lodging.paid,[]);
 host.click('ss-lodging-paid','Bea');await host.flush();
 host.click('ss-lodging-settle');await host.flush();await guest.refresh();
 assert.equal(blob.lodging.split.length,20);
 const balance=(session,name)=>session.run('settleUp(currentEvent()).rows.find(r=>r.name==='+JSON.stringify(name)+').bal');
 assert.ok([-25,-25.01].includes(balance(guest,'Bea')));
 guest.fill('ex-title','Food');guest.fill('ex-amount','10');guest.submit('expense');await guest.flush();
 assert.ok([-20,-20.01].includes(balance(guest,'Bea')));
 const summary=JSON.parse(guest.run('JSON.stringify(settleUp(currentEvent()))'));
 assert.equal(summary.total,6610.04);
 assert.equal(summary.rows.reduce((sum,r)=>sum+Math.round(r.bal*100),0),0);
 await host.refresh();host.click('ss-lodging-reopen');await host.flush();
 const updated=[{...rooms[0],people:live.filter(n=>n!=='Bea').concat(['New Guest',...open])}];
 assert.equal((await edit(blob.version,'rooms',updated,true)).status,200);await host.refresh();
 assert.match(host.app.innerHTML,/Paid · off roster/);
 host.click('ss-lodging-settle');await host.flush();await guest.refresh();
 assert.equal(balance(guest,'Bea'),310);
 assert.equal(blob.lodging.split.includes('New Guest'),true);
 blob=null;
 console.log('PASS: current roster, open beds, organizer receipts, undo, privacy, final splits, food and retained credits.');
}
async function testTransferContacts(){
 const a=session('Bea'),b=session('Pat'),other=session('Bea');
 await Promise.all([a.refresh(),b.refresh(),other.refresh()]);
 for(const client of [a,b,other])client.run("setTab('costs')");
 const save=async(client,email,phone)=>{
   client.fill('transfer-email',email);client.fill('transfer-phone',phone);
   client.submit('transfer-contact');await client.flush();
 };
 assert.match(a.app.innerHTML,/Email \(optional\)/);assert.match(a.app.innerHTML,/Phone \(optional\)/);
 await save(a,'','');assert.equal(blob,null);
 await save(a,'bad-address','');assert.equal(blob,null);
 await save(a,'','garbage');assert.equal(blob,null);
 await save(a,'bea@example.test','');assert.equal(blob.transferContacts[0].email,'bea@example.test');
 await b.refresh();
 const visible=await (await fetch('/api/plan')).json();
 assert.deepEqual(visible.transferContacts,[{name:'Bea',email:'bea@example.test',phone:''}]);
 assert.ok(!JSON.stringify(visible).includes(blob.transferContacts[0].owner));
 await other.refresh();await save(other,'other@example.test','');assert.equal(blob.transferContacts[0].email,'bea@example.test');
 await save(a,'','+1 (604) 555-0100');await b.refresh();
 b.run("currentEvent().expenses=[{amount:10,paidBy:'Bea',splitBetween:['Pat','Bea']}];render()");
 assert.match(b.app.innerHTML,/pays Bea/);assert.match(b.app.innerHTML,/E-transfer · \+1 \(604\) 555-0100/);
 await Promise.all([save(a,'bea@example.test','604-555-0100'),save(b,'pat@example.test','')]);
 await a.refresh();assert.equal(blob.transferContacts.length,2);
 assert.equal(blob.transferContacts.find(c=>c.name==='Bea').phone,'604-555-0100');
 await save(a,'','');assert.deepEqual(blob.transferContacts.map(c=>c.name),['Pat']);
 blob.lodging={deposit:10000,total:45000,paid:[],split:[],collector:'Pat'};blob.version='with-lodging';
 await b.refresh();assert.match(b.app.innerHTML,/E-transfer · pat@example.test/);
 assert.match(b.app.innerHTML,/id="transfer-phone"/);assert.match(b.app.innerHTML,/Payment roster/);
 await save(b,'edited@example.test','');assert.equal(blob.transferContacts[0].email,'pat@example.test');
 b.run("setTab('more');state.ui.hostForm=true");await b.run('openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})');
 b.run("setTab('costs')");await save(b,'edited@example.test','');assert.equal(blob.transferContacts[0].email,'edited@example.test');
 blob=null;
 console.log('PASS: optional contact fields, edits, removal, device ownership, collector access, concurrency and recipient display.');
}
async function testOrganizerDevices(){
 const jar={},phoneJar={};
 const host=session('Pat',jar);
 blob={version:'initial',rooms,lodging:{total:30000,deposit:10000,collector:'Pat',paid:[],split:[]}};
 await host.refresh();host.run("setTab('more')");
 assert.match(host.app.innerHTML,/id="transfer-phone"/);
 host.click('host-open');
 assert.match(host.app.innerHTML,/One-time code/);
 await host.run('openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})');
 await host.run('changeOrganizerAccess("remember")');
 assert.equal(host.run('planState.organizerSession'),true);
 assert.equal(blob.organizerSession,undefined);
 const restored=session('Pat',jar);
 await restored.refresh();restored.run("setTab('costs')");
 assert.equal(restored.run("adminFile"),'');assert.equal(restored.run("tripHost()"),true);
 assert.match(restored.app.innerHTML,/Mark paid for Bea/);
 restored.click('ss-lodging-paid','Bea');await restored.flush();assert.deepEqual(blob.lodging.paid,['Bea']);
 restored.fill('transfer-phone','604-555-0100');restored.fill('transfer-email','');restored.submit('transfer-contact');
 await restored.flush();assert.equal(blob.transferContacts[0].phone,'604-555-0100');
 const guest=session('Bea',jar);await guest.refresh();guest.run("setTab('costs')");
 assert.equal(guest.run('tripHost()'),false);assert.match(guest.app.innerHTML,/Payment roster/);
 assert.doesNotMatch(guest.app.innerHTML,/Mark paid for/);
 assert.match(guest.app.innerHTML,/id="transfer-phone"/);
 await restored.run('changeOrganizerAccess("invite")');
 const code=restored.run('organizerCode');assert.match(code,/^[A-F0-9]{4}(-[A-F0-9]{4}){3}$/);
 const publicPlan=await (await fetch('/api/plan')).json();
 assert.equal(publicPlan.organizerAccess,undefined);assert.equal(publicPlan.pairingCode,undefined);
 const wrong=session('Bea');await wrong.refresh();wrong.fill('host-code',code);await wrong.run('changeOrganizerAccess("redeem")');
 assert.equal(wrong.run('tripHost()'),false);
 const phone=session('Pat',phoneJar);await phone.refresh();phone.fill('host-code',code);await phone.run('changeOrganizerAccess("redeem")');
 assert.equal(phone.run('tripHost()'),true);assert.equal(blob.organizerAccess.invitation,null);
 const replay=session('Pat');await replay.refresh();replay.fill('host-code',code);await replay.run('changeOrganizerAccess("redeem")');
 assert.equal(replay.run('tripHost()'),false);assert.equal(blob.organizerAccess.devices.length,2);
 const later=session('Pat',phoneJar);await later.refresh();assert.equal(later.run('tripHost()'),true);
 await later.run('changeOrganizerAccess("forget")');
 assert.equal(blob.organizerAccess.devices.length,1);
 assert.equal(later.run('tripHost()'),false);assert.equal(later.run('currentEvent().lodging.paid'),undefined);
 await restored.run('changeOrganizerAccess("invite")');const expired=restored.run('organizerCode');
 blob.organizerAccess.invitation.until=Date.now()-1000;replay.fill('host-code',expired);
 await replay.run('changeOrganizerAccess("redeem")');assert.equal(replay.run('tripHost()'),false);
 blob=null;
 console.log('PASS: visible contact and roster, remembered organizer, two-device pairing, expiry, sign-out, and guest access.');
}
async function test(){
 await testOrganizerDevices();
 await testTransferContacts();
 await testDeposits();
 await testCosts();
 await testCarAccess();
 const a=session('Pat'),b=session('Bea');
 await Promise.all([a.refresh(),b.refresh()]);
 assert.equal(blob,null);
 assert.equal(a.run('tripTeams(currentEvent()).length'),0);
 assert.equal(a.run('tripGames(currentEvent()).length'),15);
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
 testLounge(b);
 assert.doesNotMatch(b.app.innerHTML,/ss-new-team|ss-score-game/);
 assert.equal((await fetch('/api/plan',{method:'POST',body:JSON.stringify({version:blob.version,actor:'Pat',area:'competition',data:{}})})).status,403);
 a.run("setTab('games');state.ui.hostForm=true");
 await a.run('openOrganizerFile({size:32,arrayBuffer:async()=>keyBytes})');
 assert.equal(a.run('tripHost()'),true);
 assert.match(a.app.innerHTML,/15-game limit/);
 assert.doesNotMatch(a.app.innerHTML,/ss-open-game/);
 const saved=structuredClone(blob);
 const oversized=JSON.parse(a.run('JSON.stringify(planSection(currentEvent(),"competition"))'));
 oversized.games.push({id:'new',title:'Extra',kind:'Outdoor',note:''});
 const over=await fetch('/api/plan',{method:'POST',headers:{Authorization:'Bearer '+key},
   body:JSON.stringify({version:blob.version,actor:'Pat',area:'competition',data:oversized})});
 assert.equal(over.status,422);assert.deepEqual(blob,saved);
 a.fill('ss-game-title','Extra');a.run('tripAddGame()');await a.flush();
 assert.deepEqual(blob,saved);
 a.click('ss-delete-game','ss-game-3');await a.flush();
 assert.equal(blob.competition.games.length,14);
 assert.match(a.app.innerHTML,/ss-open-game/);
 a.click('ss-open-game');a.fill('ss-game-title','Replacement');
 a.fill('ss-game-kind','Outdoor');a.fill('ss-game-note','Test');a.submit('ss-game');await a.flush();
 assert.equal(blob.competition.games.length,15);
 assert.equal(blob.competition.games.at(-1).title,'Replacement');
 assert.doesNotMatch(a.app.innerHTML,/ss-open-game/);
 blob=saved;await a.refresh();
 console.log('PASS: 15-game limit on client and server, unscored replacement, four TV games.');
 for(const name of ['Ali','Bea','Cory','Dara']){
  a.fields['ss-team-name-new']={value:'Team '+name};
  a.fields['ss-team-captain-new']={value:name};
  a.run("tripSaveTeam('new')");await a.flush();
 }
 assert.equal(blob.competition.teams.length,4,a.messages.join('|'));
 const score=async (places,id="ss-game-0")=>{
  blob.competition.teams.forEach((team,i)=>a.fields['rank-'+id+'-'+team.id]={value:String(places[i])});
  a.run(`state.ui.ssScoring='${id}';saveResult('${id}')`);await a.flush();
 };
 await score([1,2,3,4]);assert.deepEqual(blob.competition.scores.map(s=>s.value),[5,3,2,1],a.messages.join('|'));
 await score([2,1,3,3]);assert.deepEqual(blob.competition.scores.map(s=>s.value),[3,5,2,2]);
 await b.refresh();assert.equal(b.run('tripScore(currentEvent(),currentEvent().teams[1].id)'),5);
 assert.ok(b.app.innerHTML.indexOf('Team Bea')<b.app.innerHTML.indexOf('Team Ali'));
 a.click('ss-undo-result','ss-game-0');await a.flush();assert.equal(blob.competition.scores.length,0);
 for(const id of ['ss-tv-quiz','ss-tv-song','ss-pair-egg','ss-party-fish']){
   await score([1,2,3,4],id);await b.refresh();
   assert.equal(b.run("currentEvent().scores[0].gameId"),id);
   assert.deepEqual(blob.competition.scores.map(s=>s.value),[5,3,2,1]);
   a.click('ss-undo-result',id);await a.flush();assert.equal(blob.competition.scores.length,0);
 }
 await sharedSections(a,b);
 a.run("setTab('games');lockOrganizer();render()");assert.doesNotMatch(a.app.innerHTML,/ss-new-team|ss-score-game/);
 b.run("setTab('cars');tripRemoveRider('ss-car-1','Ali')");await b.flush();assert.deepEqual(blob.cars[1].riders,[]);
 assert.equal(blob.competition.teams.length,4);
 process.env.VERCEL_ENV='production';
 assert.equal((await fetch('/api/plan')).status,404);
 console.log('PASS: isolated preview API, two guest sessions, race handling, vehicle options, transfers, organizer-only draft, scores, tie, correction, undo and production isolation.');
}
test().catch(e=>{console.error(e.message.slice(0,450),e.stack?.split('\n').filter(l=>l.includes('at ')).slice(0,4));process.exitCode=1});
