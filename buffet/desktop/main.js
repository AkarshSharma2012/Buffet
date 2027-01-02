// The window of the PC app. Each window has one project and starts Buffet's own engine (../src) for it.
// The page itself can touch nothing: everything it may do is in `calls` below, and only inside the open project.
import {app,BrowserWindow,Menu,Notification,clipboard,dialog,ipcMain,net,protocol,session,shell} from 'electron'
import {fork} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {newProject} from './project.js'
import {newTerminals,tools} from './terminals.js'
const here=import.meta.dirname, win=process.platform==='win32', ID='io.github.akarshsharma2012.buffet'
const engine=[path.join(here,'engine','main.js'),path.join(here,'..','src','main.js')].find(f=>fs.existsSync(f))
const saved=path.join(process.env.BUFFET_HOME||path.join(os.homedir(),'.buffet'),'desktop.json')
const load=()=>{try{const s=JSON.parse(fs.readFileSync(saved,'utf8'));return {...s,recent:Array.isArray(s.recent)?s.recent.filter(r=>typeof r==='string'):[]}}catch{return {recent:[]}}}
const store=change=>{try{fs.mkdirSync(path.dirname(saved),{recursive:true,mode:0o700});fs.writeFileSync(saved+'.new',JSON.stringify({...load(),...change}));fs.renameSync(saved+'.new',saved)}catch{}}
const recent=()=>load().recent.filter(r=>fs.existsSync(r)).map(r=>({path:r,name:path.basename(r)||r}))
const open=new Map()
const web=url=>/^https?:\/\//i.test(url)&&shell.openExternal(url)

protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,codeCache:true}}])
if(!app.requestSingleInstanceLock())app.quit()
else{
 if(win)app.setAppUserModelId(ID)
 app.on('second-instance',(_,args)=>{const dir=folderIn(args);if(dir)return show(dir);const w=BrowserWindow.getAllWindows()[0];if(w){w.isMinimized()&&w.restore();w.focus()}else show()})
 app.on('window-all-closed',()=>app.quit())
 app.whenReady().then(()=>{
  const root=path.join(here,'dist')
  protocol.handle('app',async req=>{
   const file=path.join(root,path.normalize(decodeURIComponent(new URL(req.url).pathname)))
   if(!file.startsWith(root+path.sep))return new Response('',{status:403})
   return net.fetch(pathToFileURL(file).href)
  })
  // Pages in the preview get no camera, no location and nothing else that asks.
  for(const s of [session.defaultSession,session.fromPartition('persist:preview')]){s.setSpellCheckerEnabled(false);s.setPermissionRequestHandler((_,what,done)=>done(what==='clipboard-sanitized-write'));s.setPermissionCheckHandler((_,what)=>what==='clipboard-sanitized-write')}
  Menu.setApplicationMenu(process.platform==='darwin'?Menu.buildFromTemplate([{role:'appMenu'},{role:'editMenu'},{role:'windowMenu'}]):null)
  nameShortcut()
  show(folderIn(process.argv)??recent()[0]?.path)
 })
}
// Windows only shows messages of a program whose Start menu entry carries its ID.
function nameShortcut(){
 const link=path.join(app.getPath('appData'),'Microsoft','Windows','Start Menu','Programs','Buffet.lnk')
 if(win&&app.isPackaged&&fs.existsSync(link))try{if(shell.readShortcutLink(link).appUserModelId!==ID)shell.writeShortcutLink(link,'update',{target:process.execPath,appUserModelId:ID})}catch{}
}
function folderIn(args){
 const dir=args.slice(1).findLast(a=>!a.startsWith('-')&&path.isAbsolute(a))
 try{return dir&&fs.statSync(dir).isDirectory()?dir:undefined}catch{}
}
function show(dir){
 const same=dir&&[...open.values()].find(o=>o.root===dir)
 if(same)return same.win.focus()
 const w=new BrowserWindow({width:1440,height:900,minWidth:720,minHeight:480,show:false,backgroundColor:'#000000',title:'Buffet',icon:path.join(here,'icon.png'),
  titleBarStyle:'hidden',titleBarOverlay:{color:'#00000000',symbolColor:'#a3a3a3',height:44},trafficLightPosition:{x:14,y:14},
  webPreferences:{preload:path.join(here,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:true,spellcheck:false}})
 const own={win:w,root:null,unsaved:0,state:null}, id=w.webContents.id
 open.set(id,own)
 own.tell=(type,data)=>{if(!w.isDestroyed())w.webContents.send('tell',type,data)}
 own.terminals=newTerminals(own.tell)
 if(dir)start(own,dir)
 w.once('ready-to-show',()=>{const s=load();if(s.max)w.maximize();w.show()})
 w.webContents.setWindowOpenHandler(({url})=>{web(url);return {action:'deny'}})
 w.webContents.on('will-navigate',e=>e.preventDefault())
 w.webContents.on('will-attach-webview',(e,prefs,params)=>{
  delete prefs.preload;Object.assign(prefs,{nodeIntegration:false,contextIsolation:true,sandbox:true})
  if(!/^(https?:\/\/|about:blank$)/i.test(params.src)||params.partition!=='persist:preview')e.preventDefault()
 })
 w.webContents.on('did-attach-webview',(_,guest)=>{
  guest.setWindowOpenHandler(({url})=>{if(/^https?:/i.test(url))guest.loadURL(url).catch(()=>{});return {action:'deny'}})
  guest.on('will-navigate',(e,url)=>{if(!/^https?:/i.test(url))e.preventDefault()})
 })
 w.on('close',e=>{
  store({max:w.isMaximized()})
  const working=own.state?.agents.filter(a=>a.busy&&!a.closed).length??0
  if(!own.unsaved&&!working)return
  const what=[own.unsaved&&`${own.unsaved} unsaved file${own.unsaved===1?'':'s'}`,working&&`${working} agent${working===1?'':'s'} still working`].filter(Boolean).join(' and ')
  if(dialog.showMessageBoxSync(w,{type:'question',message:`Close with ${what}?`,buttons:['Close','Stay'],defaultId:1,cancelId:1,noLink:true})!==0)e.preventDefault()
 })
 w.on('closed',()=>{open.delete(id);stop(own);own.terminals.end()})
 w.loadURL('app://buffet/index.html')
}
function stop(own){
 own.project?.close();own.project=null
 const child=own.child;own.child=null
 for(const wait of own.waits?.values()??[])wait.fail(Error('Buffet was closed'))
 own.waits?.clear()
 // It stops its agents and saves first.
 if(child?.connected)child.send({op:'quit'},()=>{})
}
function start(own,dir){
 stop(own)
 Object.assign(own,{root:dir,state:null,waits:new Map(),trouble:null})
 store({recent:[dir,...load().recent.filter(r=>r!==dir)].slice(0,12)})
 app.addRecentDocument(dir)
 own.project=newProject(dir,own.tell)
 let said=''
 const child=own.child=fork(engine,[],{cwd:dir,silent:true,windowsHide:true,env:{...process.env,ELECTRON_RUN_AS_NODE:'1',BUFFET_DESKTOP:'1'}})
 child.stderr.on('data',d=>{said=(said+d).slice(-3000)});child.stdout.on('data',()=>{})
 child.on('message',m=>{
  if(own.child!==child)return
  if(m.type==='answer'){const w=own.waits.get(m.n);own.waits.delete(m.n);m.error?w?.fail(Error(m.error)):w?.done(m.value)}
  else if(m.type==='notify')alert(own,m.text)
  else{
   if(m.type==='state'){finished(own,m.state);own.state=m.state;own.win.setTitle(`${m.state.name} - Buffet`)}
   own.tell(m.type,m.state??m.chat)
  }
 })
 const over=()=>{
  if(own.child!==child)return
  own.child=null
  for(const w of own.waits.values())w.fail(Error('Buffet stopped'))
  own.waits.clear()
  own.trouble=said.trim().split('\n').filter(l=>!/^\s+at |^Node\.js v/.test(l)).slice(-4).join('\n')||'Buffet stopped'
  own.tell('trouble',own.trouble)
 }
 child.on('exit',over);child.on('error',error=>{said+=error.message;over()})
}
function alert(own,text){
 own.tell('toast',text)
 if(own.win.isFocused()||own.win.isDestroyed()||!Notification.isSupported())return
 const n=new Notification({title:path.basename(own.root),body:text})
 n.on('click',()=>{own.win.isMinimized()&&own.win.restore();own.win.focus()});n.show()
 own.win.flashFrame(true);own.win.once('focus',()=>own.win.flashFrame(false))
}
// Say when someone the user talks to is done, but only while they look at something else.
function finished(own,next){
 if(!next.notify||own.win.isFocused())return
 for(const a of next.agents)if(!a.parent&&!a.busy&&own.state?.agents.find(o=>o.id===a.id)?.busy)alert(own,a.failed?`${a.id} ran into a problem`:`${a.id} is done`)
}
const ask=(own,op,rest)=>new Promise((done,fail)=>{
 if(!own.child?.connected)return fail(Error('Buffet is not running'))
 const n=own.count=(own.count??0)+1
 own.waits.set(n,{done,fail});own.child.send({n,op,...rest},error=>{if(error&&own.waits.delete(n))fail(error)})
})
const sure=(own,message,detail,button)=>dialog.showMessageBox(own.win,{type:'warning',message,detail,buttons:[button,'Cancel'],defaultId:1,cancelId:1,noLink:true}).then(r=>r.response===0)
const calls={
 begin:own=>({root:own.root,recent:recent(),trouble:own.trouble??'',state:own.state,tools:tools(),platform:process.platform,version:app.getVersion(),home:os.homedir()}),
 async open(own,dir,fresh){
  if(!dir){const r=await dialog.showOpenDialog(own.win,{properties:['openDirectory','createDirectory'],title:'Open a project'});if(r.canceled)return false;dir=r.filePaths[0]}
  if(!recent().some(r=>r.path===dir)&&!fs.statSync(dir).isDirectory())throw Error('That is not a folder')
  if(fresh&&own.root){show(dir);return false}
  const other=[...open.values()].find(o=>o!==own&&o.root===dir);if(other){other.win.focus();return false}
  if(own.state?.agents.some(a=>a.busy&&!a.closed)&&!await sure(own,'Agents are still working here','Opening another project in this window stops them.','Stop them'))return false
  own.terminals.end();start(own,dir);return true
 },
 forget:(own,dir)=>{store({recent:load().recent.filter(r=>r!==dir)});return recent()},
 again:own=>{if(own.root)start(own,own.root)},
 unsaved:(own,n)=>{own.unsaved=Number(n)||0},
 engine:(own,op,rest)=>ask(own,String(op),rest),
 project:(own,name,...args)=>{
  if(!own.project||!Object.hasOwn(own.project.calls,name))throw Error('unknown request')
  return own.project.calls[name](...args)
 },
 async trash(own,file){
  const full=own.project.inside(file)
  if(full===own.root)throw Error('That is the project itself')
  if(!await sure(own,`Delete ${path.basename(full)}?`,'It goes to the recycle bin.','Delete'))return false
  await shell.trashItem(full);return true
 },
 async discard(own,files){
  if(!await sure(own,files.length===1?`Undo the changes in ${files[0].path}?`:`Undo the changes in ${files.length} files?`,'New files go to the recycle bin. Other changes since the last commit are lost.','Undo changes'))return false
  await own.project.discard(files,f=>shell.trashItem(f));return true
 },
 reveal:(own,file)=>shell.showItemInFolder(own.project.inside(file)),
 vscode:(own,file,line)=>shell.openExternal(`vscode://file/${own.project.inside(file??'').replace(/\\/g,'/').split('/').map((s,k)=>k?encodeURIComponent(s):s).join('/')}${line?`:${line}`:''}`),
 link:(own,url)=>{web(String(url))},
 copy:(own,text)=>clipboard.writeText(String(text)),
 // A picture from the clipboard becomes a file, so an agent can open it.
 picture(own){
  const image=clipboard.readImage();if(image.isEmpty())return null
  const dir=path.join(path.dirname(saved),'pictures'), file=path.join(dir,`picture-${Date.now()}.png`)
  fs.mkdirSync(dir,{recursive:true,mode:0o700});fs.writeFileSync(file,image.toPNG());return file
 },
 terminal:(own,what,...args)=>{
  if(!['open','write','size','close'].includes(what))throw Error('unknown request')
  return own.terminals[what](...args,what==='open'?own.root:undefined)
 }
}
ipcMain.handle('call',async(event,name,...args)=>{
 const own=open.get(event.sender.id)
 if(!own||!event.senderFrame?.url.startsWith('app://buffet/')||!Object.hasOwn(calls,name))return {error:'refused'}
 try{return {value:await calls[name](own,...args)}}catch(error){return {error:String(error?.message??error)}}
})
