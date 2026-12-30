// Render isolated examples of each trip view for browser checks without writing to a trip.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const doc=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const source=doc.split('<script>').at(-1).split('</script>')[0];
const context=vm.createContext({window:{WBW_FEEDBACK:{rooms:[]}},document:{addEventListener(){}},location:{protocol:'https:',href:'https://example.test/'},URL,Date});
const run=script=>vm.runInContext(script,context);
run(source.slice(0,source.indexOf('const local = loadLocal();')).replace('__PREVIEW_KEY_HASH__','0'.repeat(64)));
run('state.view="event";state.currentId=SILVERSTAR_ID;const e=makeSilverstarEvent();state.events=[e];');
let cases=[];
function show(name,expression,mode=true){
 const markup=run(expression);
 cases.push({name,mode,markup});
}
show('Join','viewName()',false);
show('Name confirmation','state.ui.nameClash="Example";viewName()',false);
show('Join error','state.ui.nameClash=null;state.ui.error="Example";viewName()',false);
show('Event list','state.ui.error=null;state.me="Example";viewHome()',false);
show('New event','state.ui.newEventOpen=true;viewHome()',false);
const showTab=(tab,desc='')=>show(tab+desc,'state.tab='+JSON.stringify(tab)+';viewTripEvent(e)');
for(const tab of ['overview','cars','bringing','rooms','travel','todo','costs','more'])showTab(tab);
run(`const sample=seedEvents()[1];Object.assign(e,{items:sample.items,attendees:sample.attendees,travel:sample.travel,expenses:sample.expenses,ideas:sample.ideas});
state.me="Sam"; e.rooms=[{id:"room",side:"Loud House",name:"Loft",people:["Sam"]}];
e.gearRequests=[{id:"jacket",by:"Sam",title:"Jacket",comments:[{by:"Example",body:"I have one",at:new Date().toISOString()}]}];
e.items.push({id:"personal",title:"Socks",personal:true,owner:"Sam"});
e.expenses.push({id:"done",title:"Sample",paidBy:"Sam",amount:12,splitBetween:["Sam"],settled:true});
e.tasks=[{id:"task",title:"Sample",done:true}];state.ui.threads=e.items.map(i=>"item:"+i.id);
e.cars[0].riders=["Sam"];e.cars[0].seats=3;`);
for(const tab of ['overview','cars','bringing','rooms','travel','todo','costs'])showTab(tab,' populated');
run('Object.assign(state.ui,{addOpen:true,expOpen:true,ideaOpen:true,travelEditing:true,hostForm:true})');
for(const tab of ['bringing','travel','todo','costs','more'])showTab(tab,' form');
run('state.ui.addMode="packing"');showTab('bringing',' personal');
run('organizer=true;e.teams=[{id:"one",name:"Example",members:["Sam"]}];Object.assign(state.ui,{ssRoomEdit:"room",ssCarEdit:"ss-car-0",ssShowPoints:true,ssShowGame:true,ssTeamEdit:"new"})');
for(const tab of ['cars','rooms','games','more'])showTab(tab,' organizer');
const report=`<script>
const cases=${JSON.stringify(cases).replaceAll('<','\\u003c')};
let results=[];
for(const c of cases){
 document.body.className=c.mode?'trip-mode':'';
 const root=document.getElementById('app');
 root.innerHTML=c.markup;
 const issues=new Set();
 for(const el of root.querySelectorAll('*')){
  const cs=getComputedStyle(el);
  if(!el.getClientRects().length)continue;
  const bg=cs.backgroundColor.match(/[0-9.]+/g)?.map(Number)||[];
  if((bg[3]??1)>.5 && bg[0]>210 && bg[1]>210 && bg[2]>210)issues.add('light '+el.tagName+'.'+el.className);
  if(el.getBoundingClientRect().right>innerWidth+2&&!el.classList.contains('sr-only'))issues.add('overflow '+el.tagName+'.'+el.className);
 }
 results.push(c.name+' '+(issues.size?[...issues].join(', '):'OK'));
}
document.getElementById('app').innerHTML='<pre style="white-space:pre-wrap">'+results.join('\\n')+'</pre>';
</script>`;
const target=process.argv[2];
fs.mkdirSync(target,{recursive:true});
fs.writeFileSync(path.join(target,'index.html'),doc.split('</head>')[0]+'</head><body><div id="app"></div>'+report+'</body></html>');
fs.cpSync(path.join(__dirname,'../assets'),path.join(target,'assets'),{recursive:true});
