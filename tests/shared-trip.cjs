const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8').split('<script>').at(-1).split('</script>')[0];
const clone = value => JSON.parse(JSON.stringify(value));
const doc = {addEventListener(){},getElementById(){return null},querySelectorAll(){return []}};
const ctx = vm.createContext({console,document:doc,window:{},location:{hash:'',pathname:'/'},localStorage:{getItem(){}},URL,Date});
const run = code=>vm.runInContext(code,ctx);
run(source.slice(0, source.indexOf('const local = loadLocal();')));
run('render=()=>{};toast=()=>{};setConn=()=>{};save=()=>{};');
const seed=run('makeSilverstarEvent()');
assert.equal(seed.cars.length,5);
assert.ok(seed.cars.every(c=>c.seats===null && !c.riders.length));
assert.equal(seed.rooms.length,0);
assert.equal(run("state.me='Pat';tripHost()"),false);
assert.equal(run("tripRooms({bedrooms:[{title:'Loft',occupants:['Guest']} ]})[0].title"),'Loft');
run("state.events=[makeSilverstarEvent()];state.currentId=SILVERSTAR_ID;state.view='event';state.me='Guest';");
assert.match(run('viewName()'),/Join the weekend/);
assert.match(run('viewTripOverview(currentEvent())'),/Jan 28 – 31/);
for(const tab of ['overview','cars','rooms','bringing','games','more','travel','costs','todo']){
  assert.ok(run('state.tab='+JSON.stringify(tab)+';viewTripEvent(currentEvent())').includes('trip-dock'));
}
run("state.me='Pat';rsvpIn();setGuests(2);");
assert.equal(run("myRsvp(currentEvent()).guests"),0);
assert.doesNotMatch(run("rsvpCard(currentEvent())"),/Extra guests|One more guest|data-act="guests"/);
assert.match(run("rsvpCard(currentEvent())"),/Cancel RSVP/);
assert.match(run("viewTripCars(currentEvent())"),/ss-add-rider/);
assert.doesNotMatch(run("viewTripCars(currentEvent())"),/ss-delete-car|ss-join-car/);
assert.doesNotMatch(run("viewTripRooms(currentEvent())"),/ss-new-room|ss-edit-room/);
run("currentEvent().cars[0].seats=2;tripJoinCar('ss-car-0','Alice');tripRemoveCar('ss-car-0')");
assert.equal(run("currentEvent().cars.length"),5);
assert.equal(run("currentEvent().cars[0].riders.length"),1);
run("tripRemoveRider('ss-car-0','Alice');organizer=true;currentEvent().cars[0].seats=null;tripJoinCar('ss-car-0','A');");
assert.deepEqual(clone(run('currentEvent().cars[0].riders')),['A']);
run("tripRemoveRider('ss-car-0','A')");
run("currentEvent().cars[0].seats=1;tripJoinCar('ss-car-0','Alice');tripJoinCar('ss-car-0','Bob');");
assert.deepEqual(clone(run('currentEvent().cars[0].riders')),['Alice']);
run("state.me='Alice';organizer=false;tripRemoveRider('ss-car-0','Alice')");
assert.equal(run('currentEvent().cars[0].riders.length'),0);
run("organizer=true;tripRemoveRider('ss-car-0','Alice');tripJoinCar('ss-car-0','Jer')");
assert.equal(run('currentEvent().cars[0].riders.length'),0);
run("organizer=false;state.me='Guest';const testCars=currentEvent().cars;currentEvent().rooms=[{people:['Alice','Bob','Jer']}];");
assert.equal(run('viewTripCars(currentEvent()).match(/ss-add-rider/g).length'),5);
assert.doesNotMatch(run('viewTripCars(currentEvent())'),/ss-edit-car|ss-delete-car|value="Jer"/);
run("tripJoinCar('ss-car-0',' alice ');tripJoinCar('ss-car-0','Alice');tripJoinCar('ss-car-1','Unknown');tripJoinCar('ss-car-1','Bob')");
assert.deepEqual(clone(run('testCars.map(c=>c.riders)')),[['Alice'],['Bob'],[],[],[]]);
ctx.confirm=()=>false;
run("tripJoinCar('ss-car-1','Alice')");
assert.deepEqual(clone(run('testCars.map(c=>c.riders)')),[['Alice'],['Bob'],[],[],[]]);
ctx.confirm=()=>true;
run("tripJoinCar('ss-car-0','Bob')");
assert.deepEqual(clone(run('testCars.map(c=>c.riders)')),[['Alice'],['Bob'],[],[],[]]);
run("tripJoinCar('ss-car-1','Alice')");
assert.deepEqual(clone(run('testCars.map(c=>c.riders)')),[[],['Bob','Alice'],[],[],[]]);
run("tripRemoveRider('ss-car-1','Bob');tripJoinCar('ss-car-1','Alice');tripJoinCar('ss-car-3','Jer');tripRemoveCar('ss-car-1')");
assert.deepEqual(clone(run('testCars.map(c=>c.riders)')),[[],['Alice'],[],[],[]]);
const plan=run('weekendPlan()');
for(const detail of ['5–6 hours','after work','4 PM','10 AM','Quiet House','Ski day 1','Ski day 2','throughout the day','Brewer’s Pond','Tube Park','Snowshoeing','Village stroll','Options to be discussed'])assert.ok(plan.includes(detail),detail);
assert.equal(plan.match(/après/g).length,2);
assert.equal(plan.match(/Breakfast at the house/g).length,3);
assert.equal(plan.match(/shop\.skisilverstar\.com\/s\/lift-tickets\/tube-town\//g).length,2);
assert.doesNotMatch(plan,/pizza|brunch|ski Sunday|Friday arrivals/i);

async function concurrency(){
  let row={id:seed.id,data:clone(seed),updated_at:new Date().toISOString()},writes=0,failRead=false;
  const db={
    from(){
      const conditions={}; let payload;
      return {
        eq(k,v){conditions[k]=v;return this},is(k,v){conditions[k]=v;return this},
        update(v){payload=v;return this},
        select(){
          if(!payload)return this;
          if(conditions.updated_at!==row.updated_at)return Promise.resolve({data:[]});
          row={...row,...clone(payload)};writes++;return Promise.resolve({data:[{id:row.id}]});
        },
        single(){return Promise.resolve(failRead?{error:{message:'offline'}}:{data:clone(row)});}
      };
    }
  };
  const session=()=>{
    const env=vm.createContext({console,Date,document:doc,window:{WBW_CONFIG:{SUPABASE_URL:'test',SUPABASE_ANON_KEY:'public-test'},supabase:{createClient:()=>db}}});
    vm.runInContext(source.slice(0,source.indexOf('const local = loadLocal();')),env);
    return (edit)=>{env.edit=edit;return vm.runInContext('writeChange(SILVERSTAR_ID,edit)',env)};
  };
  const first=session(),second=session();
  await Promise.all([first(e=>e.items.push({id:'test-item'})),second(e=>e.attendees.push({name:'Test'}))]);
  assert.equal(writes,2);assert.equal(row.data.attendees.length,1);assert.equal(row.data.items.length,1);
  assert.deepEqual(row.data.cars,clone(seed.cars));
  failRead=true;
  await assert.rejects(first(e=>e.items.push({id:'offline-item'})),/read the latest/);
  assert.equal(writes,2);
}
concurrency().then(()=>console.log('PASS: itinerary, guest routes, roster, passenger transfers, capacity, cancellations, organizer restrictions, concurrent edits and failed reads.')).catch(err=>{console.error(err);process.exitCode=1});
