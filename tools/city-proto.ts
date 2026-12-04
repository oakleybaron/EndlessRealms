// Run: npx esbuild tools/city-proto.ts --bundle --platform=node --outfile=/tmp/cp.js --define:__SHOWCASE__=false --define:__CITIES__=true --define:__ADVENTURE__=false && node /tmp/cp.js [list | X Y [SEED]]
// Walled cities without the browser: `list` prints the cities of a round world (capitals marked); X Y plans the city
// nearest that point and writes out/city/city_X_Y.png (one pixel a unit, 2× scale): terrain and water, roads, the
// city's streets (cobbled ones lighter), its buildings by kind, and its wall line, with timings. RAW=1 (SITE=x,y)
// plans the city itself at its anchor (or that site) without falling back to a town.
import {initWorld} from '../src/world/generator';
import {height} from '../src/world/terrain';
import {waterAt,ensureRegions} from '../src/world/water';
import {anchorGrid,anchorAt,settlement,roadsNear} from '../src/world/settlements';
import {cityIn,isCapital,KINGDOM} from '../src/world/kingdoms';
import {GLOBE} from '../src/world/shape';
import {planCity} from '../src/world/city';
import {networkNear} from '../src/world/roads';
import {lineDist} from '../src/world/plan';
import * as fs from 'fs';import * as zlib from 'zlib';
const args=process.argv.slice(2),seed=+(args[2]||4038400);initWorld(seed,'globe');
const t0=Date.now(),log=(...a:any[])=>console.log(((Date.now()-t0)/1000).toFixed(1)+'s',...a);
const cities=()=>{const out:any[]=[];for(let cy=-6;cy<6;cy++)for(let cx=0;cx<GLOBE.C/KINGDOM.CITY;cx++){const c=cityIn(-GLOBE.C/2+(cx+.5)*KINGDOM.CITY,(cy+.5)*KINGDOM.CITY);if(c)out.push(c);}return out;};
if(args[0]==='list'||!args.length){const cs=cities();log(cs.length,'cities');for(const c of cs)console.log(Math.round(c.x),Math.round(c.y),c.s.toFixed(2),isCapital(c)?'capital':'');process.exit(0);}
const X=+args[0],Y=+args[1];
const c=cities().sort((a,b)=>Math.hypot(a.x-X,a.y-Y)-Math.hypot(b.x-X,b.y-Y))[0];log('city at',Math.round(c.x),Math.round(c.y),isCapital(c)?'(capital)':'');
const SG=anchorGrid(),gx=Math.floor(c.x/SG),gy=Math.floor(c.y/SG);log('anchor',anchorAt(gx,gy));
let t=Date.now();ensureRegions(c.x-800,c.y-800,c.x+800,c.y+800);log('water',Date.now()-t,'ms');t=Date.now();let st:any;
if(process.env.RAW){const an:any=anchorAt(gx,gy),roads=networkNear(an.x-410,an.y-410,an.x+410,an.y+410).filter(q=>lineDist(q.pts,an.x,an.y)<410).map(q=>q.pts);log('roads',roads.length,Date.now()-t,'ms');t=Date.now();
  const[sx,sy]=(process.env.SITE||`${an.x},${an.y}`).split(',').map(Number);const p=planCity({x:sx,y:sy,h:height(sx,sy),id:an.id,village:true,tier:'city',houses:800,cold:false,from:null,roads,linked:true},300);
  st={x:sx,y:sy,ext:300,tier:'city(raw)',n:p.buildings.length,houses:p.buildings,streets:p.streets,paved:p.paved,fronts:p.fronts,yards:p.yards,wall:p.wall,city:p.city};}
else st=settlement(gx,gy);log('settlement',Date.now()-t,'ms (with roads and water)',st&&st.tier,st&&st.n,'buildings');
if(!st)process.exit(1);
const kinds:Record<number,number>={};for(const b of st.houses)kinds[b.kind]=(kinds[b.kind]||0)+1;log('by kind',JSON.stringify(kinds),'roles',JSON.stringify(st.houses.filter((b:any)=>b.role).reduce((o:any,b:any)=>(o[b.role]=(o[b.role]||0)+1,o),{})));
for(const b of st.houses)if(b.kind===14||b.kind===15||b.kind===11||b.role==='cathedral'&&b.kind===1||b.role==='palace'||b.role==='market hall'||b.role==='guildhall')console.log('  at',b.kind===14?'gate':b.kind===15?'keep':b.kind===11?'pier':b.role,b.x.toFixed(1),b.y.toFixed(1),'rot',b.rot.toFixed(3),'h',b.h.toFixed(1));
for(const d of st.city?.districts??[])console.log('  district',d.kind,d.x.toFixed(1),d.y.toFixed(1),d.t!==undefined?'t '+d.t.toFixed(2):'');
log('type',JSON.stringify(st.city?{type:st.city.type,kinds:st.city.kinds,built:st.city.districts.map((d:any)=>d.kind)}:null));log('streets',st.streets.length,'fronts',st.fronts.length,'yards',st.yards.length/3);
// ── picture: S units square round the centre, 2 px a unit
const S=Math.ceil(st.ext*2+20),K=2,N=S*K,x0=st.x-S/2,y0=st.y-S/2,px=Buffer.alloc(N*N*3);
const set=(x:number,y:number,c:number)=>{const i=Math.floor((x-x0)*K),j=Math.floor((y-y0)*K);if(i<0||j<0||i>=N||j>=N)return;const k=(j*N+i)*3;px[k]=c>>16;px[k+1]=c>>8&255;px[k+2]=c&255;};
const mix=(a:number,b:number,t:number)=>{const r=(a>>16)*(1-t)+(b>>16)*t,g=(a>>8&255)*(1-t)+(b>>8&255)*t,bl=(a&255)*(1-t)+(b&255)*t;return(r<<16)|(g<<8)|bl;};
for(let j=0;j<S;j++)for(let i=0;i<S;i++){const x=x0+i+.5,y=y0+j+.5,h=height(x,y),w=waterAt(x,y,h);
  const c=h<0?0x3a6a8a:w&&w.wet?0x5f8f9a:mix(0x8fa060,0x6f6a4a,Math.min(1,Math.max(0,(h-2)/25)));for(let v=0;v<K;v++)for(let u=0;u<K;u++)set(x0+i+u/K,y0+j+v/K,c);}
const line=(p:number[],c:number,w:number)=>{for(let i=0;i+3<p.length;i+=2){const ax=p[i],ay=p[i+1],bx=p[i+2],by=p[i+3],L=Math.hypot(bx-ax,by-ay),n=Math.ceil(L*K*2);
  for(let s=0;s<=n;s++){const x=ax+(bx-ax)*s/n,y=ay+(by-ay)*s/n;for(let dy=-w;dy<=w;dy+=1/K)for(let dx=-w;dx<=w;dx+=1/K)if(dx*dx+dy*dy<=w*w)set(x+dx,y+dy,c);}}};
const segs=roadsNear(x0,y0,x0+S,y0+S);for(let i=0;i+3<segs.length;i+=4)line([segs[i],segs[i+1],segs[i+2],segs[i+3]],0xb39a6e,1.4);
for(const p of st.streets)line(p,0xa08a66,1.4);for(const p of st.paved||[])line(p,0xc8c0b0,1.2);
const KC:Record<number,number>={0:0xb05a3c,1:0x6a6f7a,2:0x50545e,3:0x8a4a32,4:0xe6e0d0,8:0xd0a040,9:0x40362e,11:0x7a5a3c,12:0x8e8b83,13:0x5b5e68,14:0x3a3d44,15:0x2c2e34};
for(const b of st.houses){const ca=Math.cos(b.rot),sn=Math.sin(b.rot),A=b.a,B=b.kind===4?b.a:b.b,R=Math.hypot(A,B)+1,col=b.role==='hall'?0x7a4a8a:b.role==='inn'?0xd08030:b.kind===0?b.roof:KC[b.kind]??0xff00ff;
  for(let y=b.y-R;y<=b.y+R;y+=1/K)for(let x=b.x-R;x<=b.x+R;x+=1/K){const dx=x-b.x,dy=y-b.y,u=dx*ca+dy*sn,v=-dx*sn+dy*ca;
    if(b.kind===13?Math.hypot(u,v)<=A:Math.abs(u)<=A&&Math.abs(v)<=B)set(x,y,(Math.abs(u)>A-.5||Math.abs(v)>B-.5)?mix(col,0,.35):col);}}
if(st.wall){const{x,y,a0,r}=st.wall,Nr=r.length,p:number[]=[];for(let k=0;k<=Nr;k++){const t=a0+(k%Nr)*Math.PI*2/Nr;p.push(x+Math.cos(t)*r[k%Nr],y+Math.sin(t)*r[k%Nr]);}line(p,0xff3030,.3);}
const crc=(b:Buffer)=>{let c=~0;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^(0xedb88320&-(c&1));}return~c>>>0;};
const chunk=(tp:string,d:Buffer)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(tp),d]),cc=Buffer.alloc(4);cc.writeUInt32BE(crc(td));return Buffer.concat([l,td,cc]);};
const ih=Buffer.alloc(13);ih.writeUInt32BE(N,0);ih.writeUInt32BE(N,4);ih[8]=8;ih[9]=2;
const raw=Buffer.alloc((N*3+1)*N);for(let j=0;j<N;j++){raw[j*(N*3+1)]=0;px.copy(raw,j*(N*3+1)+1,j*N*3,(j+1)*N*3);}
fs.mkdirSync('out/city',{recursive:true});const f=`out/city/city_${Math.round(c.x)}_${Math.round(c.y)}.png`;
fs.writeFileSync(f,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));log('wrote',f);
