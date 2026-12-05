// build.mjs — bundles src/ into one self-contained page: dist/index.html
//   node build.mjs          minified build
//   node build.mjs --dev    readable build (no minification) for debugging
//   node build.mjs --gl-test  dist/gl-test.html: same game with the frame-time overlay on
//   node build.mjs --showcase dist/showcase.html: the showcase (app/showcase.ts): fixed world, named views, no saving
//   --out=path writes the page there instead
import * as esbuild from 'esbuild';
import fs from 'fs';
const dev=process.argv.includes('--dev'),glTest=process.argv.includes('--gl-test'),showcase=process.argv.includes('--showcase');
// the city update (walled cities, and villages gathering round towns) and the adventurer (game/hero.ts, game/combat.ts)
// are in the showcase only, until they're approved
// for the game (world/settlements.ts)
const common={bundle:true,format:'iife',target:'es2022',minify:!dev,write:false,legalComments:'none',logLevel:'warning',loader:{'.talk':'text'},define:{__CITIES__:String(showcase),__ADVENTURE__:String(showcase),__SHOWCASE__:String(showcase)}};
// 1. the generation worker, inlined into the page as a string
const worker=await esbuild.build({...common,entryPoints:['src/world/worker.ts']});
const workerSrc=worker.outputFiles[0].text;
// 2. the app
const app=await esbuild.build({...common,entryPoints:['src/main.ts'],define:{...common.define,__WORKER_SRC__:JSON.stringify(workerSrc),__DEFAULT_RENDERER__:JSON.stringify('gl'),__DEBUG_HUD__:String(glTest),__SHOWCASE__:String(showcase)}});
let js=app.outputFiles[0].text;
if(/<\/script/i.test(js))js=js.replace(/<\/script/gi,'<\\/script');
// 3. into the HTML shell
const shell=fs.readFileSync('web/index.html','utf8');
if(!shell.includes('/*__BUNDLE__*/'))throw new Error('web/index.html is missing the /*__BUNDLE__*/ marker');
fs.mkdirSync('dist',{recursive:true});
const outArg=process.argv.find(a=>a.startsWith('--out=')); // --out=path: write elsewhere (e.g. while the suite reads dist/)
const out=outArg?outArg.slice(6):glTest?'dist/gl-test.html':showcase?'dist/showcase.html':'dist/index.html';
let page=shell.replace('/*__BUNDLE__*/',()=>js);if(showcase)page=page.replace(/<title>[^<]*<\/title>/,'<title>Endless Realm — showcase</title>');
fs.writeFileSync(out,page);
console.log(`${out}  ${(fs.statSync(out).size/1024).toFixed(1)} KB  (worker ${(workerSrc.length/1024).toFixed(1)} KB)${dev?'  [dev]':''}`);
