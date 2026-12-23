// Only cars and competition records are shared. Never persist a guest's local trip or organizer file.
const {get,put,BlobPreconditionFailedError}=require('@vercel/blob');
const {randomUUID,createHash,timingSafeEqual}=require('node:crypto');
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
  const {teams,games,scores}=data;
  if(![teams,games,scores].every(rows=>Array.isArray(rows)&&rows.every(x=>validId(x.id))&&unique(rows.map(x=>x.id))))return false;
  if(teams.length>4||games.length>80||scores.length>600||!unique(teams.map(t=>clean(t.name))))return false;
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
async function read(){
  const file=await get(name,{...options,useCache:false});
  if(!file)return {plan:{version:'start',cars:startingCars(),competition:null}};
  return {plan:await new Response(file.stream).json(),etag:file.blob.etag};
}
module.exports=async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const reject=(status,message)=>res.status(status).json({message});
  if(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='feature/silverstar-trip-hub-2027'||!options.storeId)
    return reject(404,'Not available.');
  if(!['GET','POST'].includes(req.method))return reject(405,'Unsupported method.');
  try{
    if(req.method==='GET')return res.status(200).json((await read()).plan);
    if(!/^application\/json\b/i.test(req.headers['content-type']||'')||
      (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))return reject(403,'Use the trip page.');
    const body=req.body;
    if(!body||!['cars','competition'].includes(body.area)||!text(body.actor,60)||!clean(body.actor)||
      JSON.stringify(body).length>95000)return reject(400,'Invalid update.');
    const admin=isHost(req);
    if(body.area==='competition'&&!admin)return reject(403,'Organizer access required.');
    const people=new Set(JSON.parse(process.env.SILVERSTAR_FEEDBACK_ROOMS).flatMap(r=>r.people));
    const {plan,etag}=await read();
    if(body.version!==plan.version)return res.status(409).json(plan);
    let valid=false;
    try{valid=body.area==='cars'?validCars(body.data,plan.cars,body.actor,admin,people):validCompetition(body.data,people);}catch{}
    if(!valid)return reject(422,'Check the trip roster, seats and entries.');
    const next={...plan,version:randomUUID(),[body.area]:body.data};
    try{
      await put(name,JSON.stringify(next),{...options,contentType:'application/json',addRandomSuffix:false,
        ...(etag?{ifMatch:etag}:{allowOverwrite:false})});
    }catch(err){
      if(err instanceof BlobPreconditionFailedError||!etag){
        const fresh=await read();
        if(fresh.plan.version!==plan.version)return res.status(409).json(fresh.plan);
      }
      throw err;
    }
    return res.status(200).json(next);
  }catch(error){
    console.error('Plan storage failed',error.name);
    return reject(503,'Could not reach trip storage.');
  }
};
