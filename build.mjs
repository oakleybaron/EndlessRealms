// build.mjs — bundles src/ into one self-contained page: dist/index.html
//   node build.mjs          minified build
//   node build.mjs --dev    readable build (no minification) for debugging
import * as esbuild from 'esbuild';
import fs from 'fs';
const dev=process.argv.includes('--dev');
const common={bundle:true,format:'iife',target:'es2022',minify:!dev,write:false,legalComments:'none',logLevel:'warning'};
// 1. the generation worker, inlined into the page as a string
const worker=await esbuild.build({...common,entryPoints:['src/world/worker.ts']});
const workerSrc=worker.outputFiles[0].text;
// 2. the app
const app=await esbuild.build({...common,entryPoints:['src/main.ts'],define:{__WORKER_SRC__:JSON.stringify(workerSrc)}});
let js=app.outputFiles[0].text;
if(/<\/script/i.test(js))js=js.replace(/<\/script/gi,'<\\/script');
// 3. into the HTML shell
const shell=fs.readFileSync('web/index.html','utf8');
if(!shell.includes('/*__BUNDLE__*/'))throw new Error('web/index.html is missing the /*__BUNDLE__*/ marker');
fs.mkdirSync('dist',{recursive:true});
fs.writeFileSync('dist/index.html',shell.replace('/*__BUNDLE__*/',()=>js));
console.log(`dist/index.html  ${(fs.statSync('dist/index.html').size/1024).toFixed(1)} KB  (worker ${(workerSrc.length/1024).toFixed(1)} KB)${dev?'  [dev]':''}`);
