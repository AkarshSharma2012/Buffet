// node build.js ui   builds the page into dist/
// node build.js      also makes release/BuffetSetup.exe. Works on Windows, macOS and Linux, and needs NSIS (makensis) on PATH.
import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const here=import.meta.dirname, at=(...p)=>path.join(here,...p), bin=name=>at('node_modules','.bin',name+(process.platform==='win32'?'.cmd':''))
process.chdir(here)
fs.rmSync('dist',{recursive:true,force:true})
const common={bundle:true,minify:true,format:'esm',target:'chrome140',outdir:'dist',define:{'process.env.NODE_ENV':'"production"'},loader:{'.ttf':'file'},assetNames:'[name]',logLevel:'warning'}, language='monaco-editor/language/'
await Promise.all([
 build({...common,entryPoints:{app:'ui/app.tsx'},jsx:'automatic'}),
 build({...common,entryPoints:{'editor.worker':'monaco-editor/editor/editor.worker.js','ts.worker':language+'typescript/ts.worker.js','json.worker':language+'json/json.worker.js','css.worker':language+'css/css.worker.js','html.worker':language+'html/html.worker.js'}})
])
execFileSync(bin('tailwindcss'),['-i','ui/ui.css','-o','dist/ui.css','--minify'],{stdio:['ignore','ignore','inherit'],shell:process.platform==='win32'})
for(const f of ['index.html','geist.woff2','geist-mono.woff2'])fs.copyFileSync(at('ui',f),at('dist',f))
// The licenses of what is inside the page, which has to go along with it.
const own=JSON.parse(fs.readFileSync('package.json','utf8')), licenses=Object.keys({...own.dependencies,...own.devDependencies}).filter(n=>!/^(electron|@electron|esbuild|typescript|@types|@tailwindcss)/.test(n)).flatMap(n=>{const dir=at('node_modules',n), f=fs.readdirSync(dir).find(f=>/^licen[cs]e/i.test(f));return f?[`== ${n}\n${fs.readFileSync(path.join(dir,f),'utf8').trim()}`]:[]})
fs.writeFileSync(at('dist','licenses.txt'),[...licenses,`== Geist\n${fs.readFileSync('../android/assets/geist-OFL.txt','utf8').trim()}`].join('\n\n'))
if(process.argv[2]!=='ui'){
 const {packager}=await import('@electron/packager'), stage=at('release','stage')
 fs.rmSync('release',{recursive:true,force:true});fs.mkdirSync(stage,{recursive:true})
 for(const f of ['main.js','project.js','terminals.js','preload.cjs','icon.png','dist'])fs.cpSync(at(f),path.join(stage,f),{recursive:true})
 fs.cpSync(at('..','src'),path.join(stage,'engine'),{recursive:true})
 fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify({name:'buffet',productName:own.productName,version:own.version,author:own.author,description:own.description,type:'module',main:'main.js'}))
 fs.cpSync(at('node_modules','node-pty'),path.join(stage,'node_modules','node-pty'),{recursive:true,filter:f=>!/[\\/](src|deps|third_party|scripts|build|node_modules|prebuilds[\\/](darwin|linux|win32-arm64)[^\\/]*)$|\.(pdb|map)$|\.test\.js$/.test(f)})
 const [out]=await packager({dir:stage,out:at('release'),name:'Buffet',platform:'win32',arch:'x64',electronVersion:own.devDependencies.electron,icon:at('icon.ico'),asar:false,prune:false,overwrite:true,quiet:true,appCopyright:'Akarsh Sharma, MIT license',win32metadata:{CompanyName:'Akarsh Sharma',FileDescription:'Buffet',ProductName:'Buffet'}})
 // English is all the app has.
 for(const f of fs.readdirSync(path.join(out,'locales')))if(f!=='en-US.pak')fs.rmSync(path.join(out,'locales',f))
 execFileSync('makensis',['-V2',`-DVERSION=${own.version}`,`-DFROM=${out}`,`-DOUT=${at('release','BuffetSetup.exe')}`,at('installer.nsi')],{stdio:'inherit'})
 fs.rmSync(stage,{recursive:true,force:true})
 console.log(`Built ${at('release','BuffetSetup.exe')}, ${Math.round(fs.statSync(at('release','BuffetSetup.exe')).size/1e6)} MB`)
}
