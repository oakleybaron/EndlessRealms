// app/storage.ts — where saves live. Always in this browser (localStorage); also in the player's private
// cloud space when the page runs as a Claude artifact (the `db` capability, path data/users/<id>/save), which
// lets a realm follow the player between devices. On start the newest of the two wins.
import {makeSave,readSave} from '../game/save';
import type {SaveFile,Shape} from '../game/save';

const LOCAL_KEY='endless-realm.save';
type Doc={get():Promise<{exists:boolean,data():Record<string,unknown>|undefined}>;set(d:Record<string,unknown>):Promise<void>;
  onSnapshot(n:(s:{exists:boolean,data():Record<string,unknown>|undefined,metadata:{hasPendingWrites:boolean}})=>void,e?:(err:unknown)=>void):()=>void};
interface Claude{use(name:string):Promise<any>}
const claudeApi=():Claude|null=>{const c=(window as unknown as {claude?:Claude}).claude;return c&&typeof c.use==='function'?c:null;};

export const store={
  /** where the current realm is being saved: 'cloud' (account + this browser), 'local' (this browser), or 'none' (a visit) */
  where:'none' as 'cloud'|'local'|'none',
  lastSaved:0,
  /** set when another device saved this realm after we loaded it; we stop writing to avoid overwriting it */
  conflict:false,
};
let cloudDoc:Doc|null=null,lastWrittenAt='',writing=false;

function readLocal():SaveFile|null{try{const t=localStorage.getItem(LOCAL_KEY);return t?readSave(t).save:null;}catch{return null;}}
function writeLocal(s:SaveFile):boolean{try{localStorage.setItem(LOCAL_KEY,JSON.stringify(s));return true;}catch{return false;}}
const timeout=<T>(p:Promise<T>,ms:number,fallback:T)=>Promise.race([p,new Promise<T>(r=>setTimeout(()=>r(fallback),ms))]);

async function connectCloud():Promise<Doc|null>{
  // inside Claude the page is framed and window.claude may arrive a moment after the script starts
  if(!claudeApi()&&window.parent!==window)for(let i=0;i<15&&!claudeApi();i++)await new Promise(r=>setTimeout(r,100));
  const c=claudeApi();if(!c)return null;
  try{
    const[db,user]=await timeout(Promise.all([c.use('db'),c.use('user')]),6000,[null,null]);
    if(!db||!user)return null;const id=await timeout<string|null>(user.id(),4000,null);if(!id)return null;
    return db.doc('data/users/'+id+'/save') as Doc;
  }catch{return null;}
}

/**
 * Decides which realm to open. A #seed=N in the URL opens that round world as a visit (nothing is saved) unless the
 * saved realm is on the same seed. Otherwise the newest save (browser or cloud) is opened, with the shape it was
 * made with (flat, endless worlds are no longer made, but those saved before still open), or a new round world.
 */
export async function openSession(urlSeed:number|null):Promise<{seed:number,save:SaveFile|null,shape:Shape}>{
  const local=readLocal();
  cloudDoc=urlSeed===null||(local&&local.seed===urlSeed)?await connectCloud():null;
  let cloud:SaveFile|null=null;
  if(cloudDoc){try{const snap=await timeout(cloudDoc.get(),6000,null);if(snap&&snap.exists)cloud=readSave(JSON.stringify(snap.data())).save;}catch{cloudDoc=null;}}
  const newest=[local,cloud].filter(Boolean).sort((a,b)=>(b!.savedAt>a!.savedAt?1:-1))[0]||null;
  if(urlSeed!==null&&(!newest||newest.seed!==urlSeed)){store.where='none';return{seed:urlSeed,save:null,shape:'globe'};}
  store.where=cloudDoc?'cloud':'local';
  if(newest)lastWrittenAt=newest.savedAt;
  if(cloudDoc)watchCloud();
  return newest?{seed:newest.seed,save:newest,shape:newest.shape||'plane'}:{seed:1+Math.floor(Math.random()*9999998),save:null,shape:'globe'};
}
function watchCloud(){
  cloudDoc!.onSnapshot(s=>{
    if(!s.exists||s.metadata.hasPendingWrites)return;const at=String(s.data()!.savedAt||'');
    if(at&&lastWrittenAt&&at>lastWrittenAt&&!writing){store.conflict=true;onConflict?.();}
  },()=>{});
}
let onConflict:(()=>void)|null=null;
export function whenConflict(f:()=>void){onConflict=f;}

/** Saves now: always to this browser; to the cloud at most every 15 s (or when forced, e.g. leaving the page). */
export async function saveNow(view:SaveFile['view'],forceCloud=false){
  if(store.where==='none'||store.conflict)return;
  const s=makeSave(view);writeLocal(s);store.lastSaved=Date.now();
  if(!cloudDoc||writing)return;
  if(!forceCloud&&Date.now()-cloudSaved<15000){cloudPending=s;return;}
  await pushCloud(s);
}
let cloudSaved=0,cloudPending:SaveFile|null=null;
async function pushCloud(s:SaveFile){
  writing=true;lastWrittenAt=s.savedAt;
  try{await cloudDoc!.set(s as unknown as Record<string,unknown>);cloudSaved=Date.now();cloudPending=null;}
  catch{/* offline or not allowed: the browser copy still holds the save */}
  finally{writing=false;}
}
/** flush a throttled cloud write once its 15 s window has passed */
export function tickCloud(){if(cloudPending&&!writing&&Date.now()-cloudSaved>=15000)pushCloud(cloudPending);}

/** Replaces the saved realm (new world, imported file). The caller reloads the page afterwards. */
export async function replaceSave(s:SaveFile){
  s.savedAt=new Date().toISOString();writeLocal(s);
  if(cloudDoc)try{writing=true;await timeout(cloudDoc.set(s as unknown as Record<string,unknown>),6000,undefined);}catch{}finally{writing=false;}
  else{const d=await connectCloud();if(d)try{await timeout(d.set(s as unknown as Record<string,unknown>),6000,undefined);}catch{}}
}

/** Offers the save as a file. Uses the artifact downloads capability when present, else a plain download link. */
export async function exportSave(view:SaveFile['view']):Promise<boolean>{
  const s=makeSave(view),name=`endless-realm-${s.seed}.json`,text=JSON.stringify(s,null,1);
  const c=claudeApi();
  if(c){try{const dl=await timeout(c.use('downloads'),3000,null);if(dl){await dl.save({filename:name,data:text});return true;}}catch{return false;}}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=name;document.body.appendChild(a);a.click();a.remove();
  return true;
}
