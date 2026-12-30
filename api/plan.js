const {get,head,put,BlobPreconditionFailedError}=require('@vercel/blob');
const {randomUUID,randomBytes,createHash,timingSafeEqual}=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const name='silverstar-2027/plan.json';
const options={access:'private',storeId:process.env.SSPLAN_STORE_ID};
const clean=n=>String(n??'').trim().toLowerCase();
const text=(s,max=100)=>typeof s==='string'&&s.length<=max;
const validId=s=>typeof s==='string'&&/^[\w-]{1,60}$/.test(s);
const unique=xs=>new Set(xs).size===xs.length;
const allowed=(obj,keys)=>Object.keys(obj).every(k=>keys.includes(k));
function isHost(req){
  const key=/^Bearer ([\w-]{32})$/.exec(req.headers.authorization||'')?.[1];
  if(!key)return false;
  const html=gunzipSync(Buffer.from(process.env.SILVERSTAR_FEEDBACK_HTML,'base64')).toString();
  const expected=html.match(/const previewKeyHash="([a-f0-9]{64})"/)?.[1];
  return !!expected&&timingSafeEqual(Buffer.from(expected,'hex'),createHash('sha256').update(key).digest());
}
const deviceCookie='__Host-ss-organizer';
const deviceLifetime=60*24*60*60*1000;
const fingerprint=value=>createHash('sha256').update(value).digest('hex');
function rememberedDevice(req,plan){
  const token=/(?:^|;\s*)__Host-ss-organizer=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
  if(!token)return null;
  const hash=fingerprint(token);
  return plan.organizerAccess?.devices.find(d=>d.until>Date.now()&&d.hash===hash&&
    encodeURIComponent(d.name)===req.headers['x-trip-name']&&(!req.body||d.name===req.body.actor));
}
function changeAccess(req,plan,admin,device){
  const {actor,data}=req.body,now=Date.now();
  if(!record(data)||!allowed(data,['action','code']))return {status:422};
  let devices=(plan.organizerAccess?.devices||[]).filter(d=>d.until>now);
  let invitation=plan.organizerAccess?.invitation||null;
  let cookie,code,remembered=!!device;
  if(data.action==='redeem'){
    if(!invitation||invitation.name!==actor||invitation.until<=now||typeof data.code!=='string'||
      !/^[A-F0-9]{16}$/.test(data.code)||fingerprint(data.code)!==invitation.hash)return {status:403};
    invitation=null;
  }else if(!admin)return {status:403};
  switch(data.action){
    case 'remember':
    case 'redeem': {
      const token=randomBytes(32).toString('hex');
      if(device)devices=devices.filter(d=>d.hash!==device.hash);
      devices.push({name:actor,hash:fingerprint(token),until:now+deviceLifetime});
      cookie=token;remembered=true;break;
    }
    case 'invite':
      code=randomBytes(8).toString('hex').toUpperCase();
      invitation={name:actor,hash:fingerprint(code),until:now+600000};break;
    case 'forget':
      devices=devices.filter(d=>d.hash!==device?.hash);
      invitation=null;cookie='';remembered=false;break;
    default:return {status:422};
  }
  return {value:{devices,invitation},cookie,code,remembered};
}
function startingCars(){
  return ['Pat','Jer','Thomas','Jonah','Nelson'].map((driver,i)=>({id:'ss-car-'+i,driver,
    label:driver==='Nelson'?'Rental vehicle':'Vehicle',seats:null,riders:[],notes:''}));
}
function validCars(cars,prior,actor,admin,people){
  if(!Array.isArray(cars)||cars.length>people.size||!unique(cars.map(c=>c.id)))return false;
  if(!admin&&prior.some(c=>!cars.some(n=>n.id===c.id&&n.driver===c.driver)))return false;
  const occupied=[];
  for(const c of cars){
    if(!allowed(c,['id','driver','label','seats','riders','notes','drive','tires','returnPlan'])||
      !validId(c.id)||!people.has(c.driver)||!Array.isArray(c.riders)||c.riders.some(n=>!people.has(n))||
      !(c.seats===null||(Number.isInteger(c.seats)&&c.seats>=c.riders.length&&c.seats<=30))||
      !text(c.label)||!text(c.notes,600)||!text(c.returnPlan??'',300)||
      !['','All-wheel drive','Two-wheel drive'].includes(c.drive??'')||
      !['','Winter tires','All-weather tires'].includes(c.tires??''))return false;
    const before=prior.find(b=>b.id===c.id);
    if(!admin&&clean(c.driver)!==clean(actor)&&(!before||
      ['driver','label','seats','notes','drive','tires','returnPlan'].some(k=>before[k]!==c[k])))return false;
    occupied.push(c.driver,...c.riders);
  }
  return unique(occupied.map(clean));
}
function validCompetition(data,people){
  if(!record(data)||!allowed(data,['teams','games','scores']))return false;
  const {teams,games,scores}=data;
  if(![teams,games,scores].every(rows=>Array.isArray(rows)&&rows.every(x=>validId(x.id))&&unique(rows.map(x=>x.id))))return false;
  if(teams.length>4||games.length>15||scores.length>600||!unique(teams.map(t=>clean(t.name))))return false;
  const players=[];
  for(const t of teams){
    if(!allowed(t,['id','name','theme','captain','members'])||!text(t.name,42)||!clean(t.name)||!text(t.theme,100)||
      !Array.isArray(t.members)||t.members.some(n=>!people.has(n))||(t.captain&&!people.has(t.captain)))return false;
    players.push(...t.members,...(t.captain?[t.captain]:[]));
  }
  if(!unique(players)||!games.every(g=>allowed(g,['id','title','kind','note'])&&text(g.title,120)&&text(g.kind)&&text(g.note,600)))return false;
  const seen=new Set();
  return scores.every(s=>{
    if(!allowed(s,['id','teamId','gameId','place','reason','value','at','by'])||!teams.some(t=>t.id===s.teamId)||
      !Number.isInteger(s.value)||Math.abs(s.value)>1000||!text(s.reason,200)||!text(s.at)||!text(s.by,60))return false;
    if(!s.gameId)return !('place' in s);
    const k=s.gameId+':'+s.teamId;
    if(seen.has(k)||!games.some(g=>g.id===s.gameId)||!Number.isInteger(s.place)||s.value!==[0,5,3,2,1][s.place])return false;
    seen.add(k);return true;
  });
}
// Publish only the selected section. The organizer file and browser session never enter the plan.
const areas=['cars','competition','rooms','items','gearRequests','attendees','travel','tasks','ideas','expenses','groceries','duplex','lodging','transferContacts','organizerAccess'];
const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const person=n=>text(n,60)&&n.trim()===n&&n!==''&&!(n in Object.prototype);
const names=(xs,max=80)=>Array.isArray(xs)&&xs.length<=max&&xs.every(person)&&unique(xs.map(clean));
const title=s=>text(s,240)&&!!clean(s);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rows=(list,max)=>Array.isArray(list)&&list.length<=max&&list.every(x=>record(x)&&validId(x.id))&&unique(list.map(x=>x.id));
const roster=()=>JSON.parse(process.env.SILVERSTAR_FEEDBACK_ROOMS);
function validRooms(list){
  return rows(list,50)&&list.every(r=>allowed(r,['id','name','side','capacity','people','notes'])&&
    title(r.name)&&text(r.side??'')&&text(r.notes??'',1200)&&names(r.people,25)&&
    (r.capacity==null||(Number.isInteger(r.capacity)&&r.capacity>0&&r.capacity<=25&&r.people.length<=r.capacity)))&&
    unique(list.flatMap(r=>r.people).map(clean));
}
function validTravel(next,old,actor){
  if(!record(next)||Object.keys(next).length>80)return false;
  for(const who of new Set([...Object.keys(old),...Object.keys(next)])){
    if(!person(who)||(who!==actor&&!same(old[who],next[who])))return false;
  }
  if(!Object.hasOwn(next,actor))return true;
  const p=next[actor],r=p?.ride;
  return record(p)&&allowed(p,['arrive','depart','ride','updatedAt'])&&text(p.updatedAt)&&
    [p.arrive,p.depart].every(leg=>record(leg)&&allowed(leg,['date','time','method','place','details'])&&
      text(leg.date,10)&&text(leg.time,8)&&text(leg.method)&&text(leg.place,240)&&text(leg.details,1200))&&
    record(r)&&allowed(r,['offer','need','note'])&&typeof r.offer==='boolean'&&typeof r.need==='boolean'&&text(r.note,1200);
}
function validComments(next=[],old=[],actor){
  if(!rows(next,150))return false;
  const prior=new Map(old.map(c=>[c.id,c]));
  return old.every(c=>c.by===actor||next.some(n=>n.id===c.id))&&next.every(c=>
    prior.has(c.id)?same(c,prior.get(c.id)):
    allowed(c,['id','by','body','at'])&&c.by===actor&&text(c.body,1600)&&clean(c.body)&&text(c.at));
}
function validList(area,next,old,actor,admin){
  if(!rows(next,500))return false;
  const prior=new Map(old.map(r=>[r.id,r]));
  const ids=new Set(next.map(r=>r.id));
  for(const r of old){
    if(ids.has(r.id))continue;
    if(area==='items'&&(r.personal?r.owner===actor:r.by===actor||admin))continue;
    if(area==='expenses'&&r.paidBy===actor||area==='ideas'&&r.by===actor)continue;
    return false;
  }
  return next.every(r=>{
    const was=prior.get(r.id);
    if(was&&same(r,was))return true;
    if(!title(r.title)||!validComments(r.comments,was?.comments,actor))return false;
    const fixed=keys=>!was||keys.every(k=>was[k]===r[k]);
    switch(area){
      case 'items':
        return allowed(r,['id','by','title','note','broughtBy','comments'])&&
          text(r.note,1200)&&fixed(['title','note','by'])&&(was||r.by===actor)&&
          Object.hasOwn(r,'broughtBy')&&
          (was?.broughtBy===r.broughtBy||(!was?.broughtBy||was.broughtBy===actor)&&(r.broughtBy===actor||r.broughtBy===null));
      case 'gearRequests': {
        if(!allowed(r,['id','title','by','sorted','comments','lender'])||!fixed(['title','by'])||
            typeof r.sorted!=='boolean')return false;
        if(!was)return r.by===actor&&r.lender===undefined;
        if(r.lender===was.lender)return r.sorted===was.sorted||(!r.lender&&actor===r.by);
        if(was.lender)return r.lender===undefined&&!r.sorted&&[was.lender,r.by].includes(actor);
        return !was.sorted&&r.sorted&&r.lender===actor&&clean(actor)!==clean(r.by);
      }
      case 'tasks':
        return allowed(r,['id','title','done'])&&fixed(['title'])&&typeof r.done==='boolean';
      case 'ideas':
        return allowed(r,['id','title','by','note','link','interested','comments'])&&fixed(['title','by','note','link'])&&
          (was||r.by===actor)&&text(r.note,1200)&&text(r.link,1500)&&(!r.link||/^https?:\/\//i.test(r.link))&&
          names(r.interested)&&same(r.interested.filter(n=>n!==actor),(was?.interested||[]).filter(n=>n!==actor));
      case 'expenses':
        return allowed(r,['id','title','paidBy','splitBetween','settled','amount','comments'])&&
          person(r.paidBy)&&Number.isFinite(r.amount)&&r.amount>0&&r.amount<1e7&&Math.round(r.amount*100)/100===r.amount&&names(r.splitBetween)&&r.splitBetween.length>0&&
          typeof r.settled==='boolean'&&fixed(['title','paidBy','amount'])&&
          (!was||same(was.splitBetween,r.splitBetween)&&(was.settled===r.settled||actor===r.paidBy));
      default:return false;
    }
  });
}
function validGroceries(next,old,actor,admin){
  if(!rows(next,350))return false;
  const prior=new Map(old.map(r=>[r.id,r]));
  const ids=new Set(next.map(r=>r.id));
  if(!admin&&old.some(r=>!ids.has(r.id)&&(r.by!==actor||r.who&&r.who!==actor)))return false;
  if(!next.every(r=>{
    if(!allowed(r,['id','title','qty','by','who','source','done'])||!title(r.title)||!text(r.qty,80)||typeof r.done!=='boolean')return false;
    const was=prior.get(r.id);
    if(was&&same(was,r))return true;
    if(was?r.by!==was.by:r.by!==actor)return false;
    if(r.who===null){
      if(r.source!==''||r.done)return false;
    }else if(!person(r.who)||!['home','shop'].includes(r.source))return false;
    // Anyone can adjust quantities. A claimed item stays with its shopper until released.
    if(!was)return !r.who||r.who===actor;
    if(!admin&&was.who&&was.who!==actor){
      return r.title===was.title&&r.source===was.source&&r.who===was.who&&r.done===was.done&&!was.done;
    }
    return !r.who||r.who===actor||r.who===was.who;
  }))return false;
  return unique(next.map(r=>clean(r.title).replace(/\s+/g,' ')));
}
function validLodging(data,plan){
  if(!record(data)||!allowed(data,['deposit','total','collector','paid','split'])||
    ![data.deposit,data.total].every(n=>Number.isSafeInteger(n)&&n>0&&n<1e9)||
    !person(data.collector)||!names(data.paid)||!names(data.split))return false;
  const confirmed=plan.rooms.flatMap(room=>room.people).filter(n=>!/\(TBD\)$/i.test(n));
  const prior=plan.lodging;
  if(!prior&&!confirmed.includes(data.collector))return false;
  if(prior&&['deposit','total','collector'].some(k=>prior[k]!==data[k]))return false;
  // Keep a received deposit even if its guest later gives up the bed.
  if(data.paid.some(n=>!confirmed.includes(n)&&!prior?.paid.includes(n)))return false;
  return !data.split.length||same(data.split,prior?.split)||
    (data.split.length===confirmed.length&&confirmed.every(n=>data.split.includes(n)));
}
function visiblePlan(plan,admin){
  const result={...plan};
  delete result.organizerAccess;
  if(plan.transferContacts){
    result.transferContacts=plan.transferContacts.map(({name,email,phone})=>({name,email,phone}));
  }
  if(!admin&&plan.lodging&&!plan.lodging.split.length){
    const {paid,...summary}=plan.lodging;
    result.lodging=summary;
  }
  return result;
}
function updateTransferContact(req,plan,admin){
  const {actor,data}=req.body;
  const contacts=plan.transferContacts||[];
  const previous=contacts.find(c=>c.name===actor);
  const listed=plan.rooms.some(room=>room.people.includes(actor))&&!/\(TBD\)$/i.test(actor);
  if(!listed&&!previous)return {status:422};
  if(!record(data)||!allowed(data,['email','phone'])||!text(data.email,254)||!text(data.phone,32))return {status:422};
  const {email,phone}=data;
  if(email&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(email))return {status:422};
  if(phone&&(!/^\+?[\d(). -]+$/.test(phone)||!/^\d{7,15}$/.test(phone.replace(/\D/g,''))))return {status:422};
  const key=req.headers['x-trip-pack']||'';
  if(!/^[a-f0-9]{64}$/.test(key))return {status:403};
  const owner=createHash('sha256').update('transfer-contact:'+key).digest('hex');
  if(!admin&&((previous&&previous.owner!==owner)||actor===plan.lodging?.collector))return {status:403};
  const entries=contacts.filter(c=>c.name!==actor);
  if(email||phone)entries.push({name:actor,email,phone,owner:previous?.owner||owner});
  return {entries};
}
function validSection({area,data,actor},plan,admin){
  const old=plan[area];
  // The organizer supplies only two destination labels and street addresses.
  // Links are constructed by the app, never supplied by a guest.
  if(area==='duplex')return admin&&Array.isArray(data)&&data.length===2&&
    data.every(d=>record(d)&&allowed(d,['name','street'])&&person(d.name)&&
      text(d.street,80)&&/^\d{1,6} [\p{L}\d .'-]+$/u.test(d.street))&&
    unique(data.map(d=>clean(d.name)))&&unique(data.map(d=>clean(d.street)));
  if(area==='lodging')return admin&&validLodging(data,plan);
  if(area==='rooms')return admin&&validRooms(data);
  if(area==='competition'||area==='cars'){
    const people=new Set(plan.rooms.flatMap(r=>r.people).filter(n=>!/\(TBD\)$/i.test(n)));
    // Removing a temporary bed must not invalidate an existing car or team.
    for(const car of plan.cars)for(const n of [car.driver,...car.riders])people.add(n);
    for(const team of plan.competition?.teams||[])for(const n of [...team.members,team.captain])if(n)people.add(n);
    return area==='cars'?validCars(data,old,actor,admin,people):admin&&validCompetition(data,people);
  }
  if(area==='groceries')return validGroceries(data,old,actor,admin);
  if(area==='travel')return validTravel(data,old,actor);
  if(area==='attendees'){
    const others=list=>list.filter(a=>clean(a.name)!==clean(actor));
    return Array.isArray(data)&&data.every(a=>record(a)&&allowed(a,['name','guests'])&&a.guests===0)&&
      names(data.map(a=>a.name))&&same(others(data),others(old));
  }
  return validList(area,data,old,actor,admin);
}
async function read(){
  const file=await get(name,{...options,useCache:false});
  // Older plans have just cars and competition. Seed missing fields without writing on a read.
  const stored=file?await new Response(file.stream).json():{};
  const plan={version:'start',cars:startingCars(),competition:null,rooms:roster(),items:[],gearRequests:[],
    attendees:[],travel:{},tasks:[],ideas:[],expenses:[],groceries:[],...stored};
  plan.items=plan.items.filter(r=>!r.personal);
  return {plan};
}
// Personal entries are stored separately. No shared read, conflict or write
// response includes them. Names are display labels, never access credentials.
async function packing(req,res,key){
  if(!/^[a-f0-9]{64}$/.test(key))return res.status(403).json({});
  const path='silverstar-2027/private/'+createHash('sha256').update(key).digest('hex')+'.json';
  const load=async()=>{
    const file=await get(path,{...options,useCache:false});
    return file?new Response(file.stream).json():{version:'start',items:[]};
  };
  if(req.method==='GET')return res.status(200).json(await load());
  const b=req.body;
  if(!/^application\/json\b/i.test(req.headers['content-type']||'')||!record(b)||!person(b.owner)||
     !text(b.version)||!rows(b.items,200)||!b.items.every(x=>allowed(x,['id','title','note'])&&
       title(x.title)&&text(x.note,1200)))return res.status(422).json({});
  const etag=b.version==='start'?null:(await head(path,options)).etag;
  const old=await load();
  if(old.owner&&old.owner!==b.owner)return res.status(403).json({});
  if(old.version!==b.version)return res.status(409).json(old);
  const next={version:randomUUID(),owner:b.owner,items:b.items};
  try{
    await put(path,JSON.stringify(next),{...options,contentType:'application/json',addRandomSuffix:false,
      ...(etag?{ifMatch:etag,allowOverwrite:true}:{allowOverwrite:false})});
  }catch(err){
    if(err instanceof BlobPreconditionFailedError||!etag){
      const fresh=await load();
      if(fresh.version!==old.version)return res.status(409).json(fresh);
    }
    throw err;
  }
  return res.status(200).json(next);
}
module.exports=async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const reject=(status,message)=>res.status(status).json({message});
  if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='feature/silverstar-trip-hub-2027'||!options.storeId)
    return reject(404,'Not available.');
  if(!['GET','POST'].includes(req.method))return reject(405,'Unsupported method.');
  try{
    if(req.query?.packing==='1'){
      if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return reject(403,'Use the trip page.');
      return await packing(req,res,req.headers['x-trip-pack']||'');
    }
    const fileHost=isHost(req);
    const sendPlan=(status,plan,access)=>{
      const remembered=access?access.remembered:!!rememberedDevice(req,plan);
      const result=visiblePlan(plan,fileHost||remembered);
      if(remembered)result.organizerSession=true;
      if(access?.code)result.pairingCode=access.code;
      if(access?.cookie!==undefined){
        res.setHeader('Set-Cookie',deviceCookie+'='+access.cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(access.cookie?deviceLifetime/1000:0));
      }
      return res.status(status).json(result);
    };
    if(req.method==='GET')return sendPlan(200,(await read()).plan);
    if(!/^application\/json\b/i.test(req.headers['content-type']||'')||
      (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return reject(403,'Use the trip page.');
    const body=req.body;
    if(!record(body)||!areas.includes(body.area)||!person(body.actor)||Buffer.byteLength(JSON.stringify(body))>350000)
      return reject(400,'Invalid update.');
    if(!text(body.version))return reject(400,'Missing trip version.');
    // Read the storage API's version before reading the body. The delivery
    // response's HTTP ETag can differ from the one expected by conditional PUT.
    const etag=body.version==='start'?null:(await head(name,options)).etag;
    const {plan}=await read();
    const device=rememberedDevice(req,plan);
    const admin=fileHost||!!device;
    if(['competition','rooms','duplex','lodging'].includes(body.area)&&!admin)return reject(403,'Organizer access required.');
    if(body.version!==plan.version)return sendPlan(409,plan);
    if(plan.version!=='start'&&!etag)throw Error('Missing write precondition');
    let update=body.data,access;
    if(body.area==='organizerAccess'){
      access=changeAccess(req,plan,admin,device);
      if(access.status)return reject(access.status,'Check your organizer sign-in.');
      update=access.value;
    }else if(body.area==='transferContacts'){
      const result=updateTransferContact(req,plan,admin);
      if(result.status)return reject(result.status,'Check the transfer contact or editing device.');
      update=result.entries;
    }else{
      let valid=false;
      try{valid=validSection(body,plan,admin);}catch{}
      if(!valid)return reject(422,'Check the trip roster, seats and entries.');
    }
    const next={...plan,version:randomUUID(),[body.area]:update};
    try{
      await put(name,JSON.stringify(next),{...options,contentType:'application/json',addRandomSuffix:false,
        ...(etag?{ifMatch:etag,allowOverwrite:true}:{allowOverwrite:false})});
    }catch(err){
      if(err instanceof BlobPreconditionFailedError||!etag){
        const fresh=await read();
        if(fresh.plan.version!==plan.version)return sendPlan(409,fresh.plan);
      }
      throw err;
    }
    return sendPlan(200,next,access);
  }catch(error){
    console.error('Plan storage failed',error.constructor?.name||error.name);
    return reject(503,'Could not reach trip storage.');
  }
};
