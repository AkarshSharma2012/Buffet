// The Settings tab and the /set command. The table of settings is in settings.js.
import {color,fit,wrap} from './render.js'
import {trim} from './usage-view.js'
import {COLORS,SETTINGS,changed,findSetting,get,set,show,step} from './settings.js'
const allowed=s=>s.type==='switch'?'on or off':s.type==='choice'?s.options.join(', '):`${s.min.toLocaleString('en-US')} to ${s.max.toLocaleString('en-US')}${s.unit}${s.off?', or off':''}`
const about=s=>idle(s)||s.desc||(s.type==='switch'?'Show this in the Graphs tab':'For names, borders and buttons')
const idle=s=>get('theme')==='mono'&&['claudeColor','openaiColor'].includes(s.key)?'The mono theme does not use this colour':''
// Split "team speed limit 50" into the setting and the value. The longest name that fits wins.
function parse(text){
 const words=text.trim().split(/\s+/)
 for(let n=words.length;n;n--){const s=findSetting(words.slice(0,n).join(' '));if(s)return {s,rest:words.slice(n).join(' '),name:words.slice(0,n).join(' ')}}
 return {}
}
// What /set does. `wrong` says what is allowed, `key` is there when something was changed.
export function change(text){
 const {s,rest}=parse(text)
 if(!s)return {wrong:`No single setting is called "${text.trim()}". /settings shows them all`}
 if(!rest)return {text:`${s.name} is ${show(s.key)}. It can be ${allowed(s)}`}
 const wrong=set(s.key,rest)
 return wrong?{wrong}:{key:s.key,text:`${s.name} is now ${show(s.key)}${idle(s)?`. ${idle(s)}`:''}`}
}
// Suggestions after "/set ". First the settings, and after a name its values.
export function settingChoices(typed){
 const words=t=>t.toLowerCase().replace(/[^a-z\d]+/g,''), {s,rest,name}=parse(typed)
 if(!s||!rest&&!/\s$/.test(typed))return SETTINGS.filter(s=>words(s.name).includes(words(typed))||words(s.key).includes(words(typed))).map(s=>({name:`/set ${s.key}`,args:'...',desc:`${s.name}: ${show(s.key)}`}))
 const pick=(value,desc)=>({name:`/set ${s.key} ${value}`,args:'',run:true,desc})
 // A typed number stands as it is, so 5 never turns into 50.
 if(rest&&s.type==='number')return [{...pick('',allowed(s)),name:`/set ${name} ${rest}`}]
 const values=s.type==='switch'?['on','off']:s.type==='choice'?s.options:[...new Set((s.max>=1e5?[5,10,50,200].map(n=>n*s.step):[s.min,s.max]).concat(get(s.key),s.def))].filter(v=>v||!s.off).sort((a,b)=>a-b).concat(s.off?'off':[])
 return [...values.map(v=>pick(v,[typeof v==='number'?show(s.key,v):'',get(s.key)===v||show(s.key)===v||v==='off'&&!get(s.key)?'in use':''].filter(Boolean).join(', '))),pick('reset',`Back to ${show(s.key,s.def)}`)].filter(c=>words(c.name).startsWith(words(`/set ${s.key} ${rest}`)))
}
const LIST=SETTINGS.flatMap((s,k)=>s.group===SETTINGS[k-1]?.group?[s]:[{title:s.group},s])
const now=view=>SETTINGS.find(s=>s.key===view.key)??SETTINGS[0]
// The rows of the tab, where to click, and how far the list is scrolled. `view` holds the chosen setting.
export function settingsView(view,width,height,from=0,focus=true){
 const s=now(view), wide=width>=100, W=wide?56:Math.min(76,width), room=Math.max(3,Math.min(14,(W>>1)-6)), value=x=>show(x.key)
 const text=wrap(about(s),Math.max(1,width)), lines=width<80?2:1, note=[[],...Array.from({length:lines},(_,k)=>[[k===lines-1&&text.length>lines?fit(text.slice(k).join(' '),width):text[k]??'',color.bright]]),
  [[`${allowed(s)}. Usually ${show(s.key,s.def)}`,color.dim]]]
 if(width<80&&!text[1])note.push(note.splice(2,1)[0])
 if(height<9)note.splice(0,1);if(height<6)note.length=0
 const space=Math.max(1,height-note.length), at=LIST.indexOf(s)
 if(view.see){from=Math.min(Math.max(from,at-space+1),LIST[at-1]?.title&&space>1?at-1:at);view.see=false}
 from=Math.max(0,Math.min(from,LIST.length-space))
 const hits=[], rows=LIST.slice(from,from+space).map((x,r)=>{
  if(x.title)return [[x.title,color.brand]]
  const bg=x===s?`;${focus?color.pick:color.strip}`:'', on=sgr=>sgr+bg, tone=x===s?color.bright:COLORS[value(x)]&&x.type==='choice'?`38;5;${COLORS[value(x)]}`:changed(x.key)?color.bright:color.dim
  hits.push({x:0,r,w:W,key:x.key},{x:W-room-4,r,w:2,key:x.key,by:-1},{x:W-2,r,w:2,key:x.key,by:1})
  return [[changed(x.key)?'● ':'  ',on(color.warn)],[fit(x.name,W-room-7).padEnd(W-room-6),on(x===s?color.bright:color.base.split(';48')[0])],['< ',on(color.brand)],[fit(value(x),room).padStart(room),on(tone)],[' >',on(color.brand)],
   ...wide?[['   '+about(x),color.dim]]:[]]
 })
 while(note.length&&rows.length<space)rows.push([])
 return {rows:[...rows,...note].map(row=>trim(row,width)),hits,from,below:LIST.length-from-space}
}
// A key while the tab is in use and the message line is empty. True means it is used up here, text goes on the message line.
export function settingKey(view,key,save){
 const s=now(view), undo=view.undo
 view.undo=null
 // A message that starts with an r is typed on quickly. Then nothing should have been reset.
 if(undo&&key!=='r'&&Date.now()-undo.at<800&&/^[^\x00-\x1f\x7f]$/.test(key)){set(undo.key,undo.value);save();return 'r'+key}
 const by={'\x1b[A':-1,'\x1b[B':1}[key], more={'\x1b[D':-1,'\x1b[C':1}[key]
 if(by){view.key=SETTINGS[Math.max(0,Math.min(SETTINGS.length-1,SETTINGS.indexOf(s)+by))].key;view.see=true;return true}
 if(more){step(s.key,more);save();return true}
 if(key==='r'){view.undo={key:s.key,value:String(get(s.key)),at:Date.now()};set(s.key,'reset');save();return true}
 if(key==='\r'||key==='\n')return `/set ${s.key} `
}
// A click on a row chooses it. One on its arrows changes it too.
export function settingClick(view,{key,by},save){view.key=key;if(by){step(key,by);save()}}
