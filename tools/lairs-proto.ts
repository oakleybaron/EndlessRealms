// Run: npx esbuild tools/lairs-proto.ts --bundle --platform=node --outfile=/tmp/lp.js --define:__SHOWCASE__=false --define:__CITIES__=true --define:__ADVENTURE__=false && node /tmp/lp.js [X Y R [SEED]]
// Where the lairs (world/lairs.ts) and the high points (world/lookouts.ts) fall, without the browser: counts by kind
// per 100 km² of land round (X, Y), and a picture out/lairs/lairs_X_Y.png (one pixel per 8 units): land by height,
// settlement anchors by size (white), main road corridors (grey), lairs by kind (den brown, camp red, warren green,
// shrine purple, barrow bone), high points as squares (hilltop yellow, watchtower cyan, ruined tower grey).
import {initWorld} from '../src/world/generator';
import {height} from '../src/world/terrain';
import {anchorGrid,anchorAt,TIERS} from '../src/world/settlements';
import {lairsNear,LAIR_KINDS} from '../src/world/lairs';
import {lookoutsNear,LOOK_KINDS} from '../src/world/lookouts';
import * as fs from 'fs';import * as zlib from 'zlib';
const a=process.argv.slice(2),X=+(a[0]??-29963),Y=+(a[1]??2290),R=+(a[2]??5000),seed=+(a[3]??4038400);initWorld(seed,'globe');
const t0=Date.now();const L=lairsNear(X-R,Y-R,X+R,Y+R);const ms=Date.now()-t0;
const S=8,N=Math.round(2*R/S),img=Buffer.alloc(N*N*3);let land=0;
for(let j=0;j<N;j++)for(let i=0;i<N;i++){const h=height(X-R+(i+.5)*S,Y-R+(j+.5)*S),k=(j*N+i)*3;if(h>0)land++;
  const c=h<0?[40,70,110]:h<2?[150,160,110]:[Math.min(255,90+h*3),Math.min(255,120+h*2),Math.min(255,70+h*3)];img[k]=c[0];img[k+1]=c[1];img[k+2]=c[2];}
const dot=(x:number,y:number,r:number,c:number[])=>{const ci=(x-X+R)/S,cj=(y-Y+R)/S;for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){if(i*i+j*j>r*r)continue;const p=Math.round(ci+i),q=Math.round(cj+j);if(p<0||q<0||p>=N||q>=N)continue;const k=(q*N+p)*3;img[k]=c[0];img[k+1]=c[1];img[k+2]=c[2];}};
const SG=anchorGrid();for(let gy=Math.floor((Y-R)/SG);gy<=Math.floor((Y+R)/SG);gy++)for(let gx=Math.floor((X-R)/SG);gx<=Math.floor((X+R)/SG);gx++){const an:any=anchorAt(gx,gy);if(an)dot(an.x,an.y,[0,1,2,3,5][TIERS[an.tier as 'farm'].rank],[255,255,255]);}
const COL:Record<string,number[]>={den:[120,70,30],camp:[220,40,30],warren:[40,160,40],shrine:[160,60,220],barrow:[240,235,210]};
for(const l of L){dot(l.x,l.y,5,[0,0,0]);dot(l.x,l.y,4,COL[l.kind]);}
const t1=Date.now(),O=lookoutsNear(X-R,Y-R,X+R,Y+R),ms2=Date.now()-t1,OC:Record<string,number[]>={hill:[250,220,60],watch:[60,220,240],ruin:[150,150,150]};
const sq=(x:number,y:number,r:number,c:number[])=>{const ci=Math.round((x-X+R)/S),cj=Math.round((y-Y+R)/S);for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){const p=ci+i,q=cj+j;if(p<0||q<0||p>=N||q>=N)continue;const k=(q*N+p)*3;img[k]=c[0];img[k+1]=c[1];img[k+2]=c[2];}};
for(const o of O){sq(o.x,o.y,5,[0,0,0]);sq(o.x,o.y,4,OC[o.kind]);}
const km=land*S*S/1e6,per=(n:number)=>(n/km*100).toFixed(1);
console.log(`${L.length} lairs in ${ms} ms over ${km.toFixed(0)} km² of land:`,LAIR_KINDS.map(k=>`${k} ${per(L.filter(l=>l.kind===k).length)}`).join(', '),'per 100 km²');
for(const k of LAIR_KINDS){const ls=L.filter(l=>l.kind===k);if(ls[0])console.log(' ',k,'e.g.',Math.round(ls[0].x),Math.round(ls[0].y),'danger',ls[0].danger,ls[0].score.toFixed(2),'—',ls[0].why.join('; '));}
console.log(`${O.length} high points in ${ms2} ms:`,LOOK_KINDS.map(k=>`${k} ${per(O.filter(o=>o.kind===k).length)}`).join(', '),'per 100 km²');
for(const k of LOOK_KINDS){const os=O.filter(o=>o.kind===k).sort((a,b)=>Math.hypot(a.x-X,a.y-Y)-Math.hypot(b.x-X,b.y-Y));for(const o of os.slice(0,3))console.log(' ',k,Math.round(o.x),Math.round(o.y),'h',o.h.toFixed(1),'over',o.over.toFixed(1),o.score.toFixed(2),'—',o.why.join('; '));}
for(const k of ['shrine','barrow','warren']){const ls=L.filter(l=>l.kind===k).sort((a,b)=>Math.hypot(a.x-X,a.y-Y)-Math.hypot(b.x-X,b.y-Y));for(const l of ls.slice(0,3))console.log(' ',k,Math.round(l.x),Math.round(l.y),'h',l.h.toFixed(1));}
console.log('danger:',[1,2,3,4,5].map(d=>`${d}: ${L.filter(l=>l.danger===d).length}`).join(', '));
// PNG
const crc=(b:Buffer)=>{let c=~0;for(const x of b){c^=x;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xedb88320:c>>>1;}return ~c>>>0;};
const chunk=(t:string,d:Buffer)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c]);};
const raw=Buffer.alloc(N*(N*3+1));for(let j=0;j<N;j++){raw[j*(N*3+1)]=0;img.copy(raw,j*(N*3+1)+1,j*N*3,(j+1)*N*3);}
const hd=Buffer.alloc(13);hd.writeUInt32BE(N,0);hd.writeUInt32BE(N,4);hd[8]=8;hd[9]=2;
fs.mkdirSync('out/lairs',{recursive:true});const f=`out/lairs/lairs_${X}_${Y}.png`;
fs.writeFileSync(f,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hd),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));console.log('wrote',f);
