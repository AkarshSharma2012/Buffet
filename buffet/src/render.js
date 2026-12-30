// Turns panel text into styled rows. Rows are lists of [text, sgr] parts that fit a cell width.
import {COLORS,get} from './settings.js'
export const color={
 base:'38;5;252;48;5;233', strip:'48;5;236', dim:'38;5;245', edge:'38;5;240', bright:'1;38;5;255',
 brand:'38;5;215', good:'38;5;114', warn:'38;5;221', bad:'38;5;210', code:'38;5;180', pick:'48;5;238', button:'1;38;5;233;48;5;215',
 // The graphs: tokens in, tokens out, and the rest. Checked for colour blindness on the dark background.
 into:'38;5;68', out:'38;5;172', other:'38;5;132'}
// Each theme says only what differs from the first one. Green, yellow and red mean good, careful and bad in all of them.
const first={...color}
export const THEMES={buffet:{},
 ocean:{base:'38;5;254;48;5;17',strip:'48;5;18',dim:'38;5;152',edge:'38;5;67',bright:'1;38;5;231',brand:'38;5;117',code:'38;5;159',pick:'48;5;24',button:'1;38;5;17;48;5;117',into:'38;5;75',out:'38;5;215',other:'38;5;177'},
 forest:{base:'38;5;194;48;5;233',strip:'48;5;236',dim:'38;5;108',edge:'38;5;65',bright:'1;38;5;230',brand:'38;5;149',code:'38;5;186',pick:'48;5;22',button:'1;38;5;233;48;5;149',into:'38;5;72',out:'38;5;179',other:'38;5;139'},
 mono:{dim:'38;5;248',edge:'38;5;242',brand:'38;5;255',code:'38;5;250',button:'1;38;5;233;48;5;252',into:'38;5;252',out:'38;5;246',other:'38;5;249'},
 contrast:{base:'38;5;231;48;5;16',strip:'48;5;235',dim:'38;5;254',edge:'38;5;250',bright:'1;38;5;231',brand:'38;5;226',warn:'38;5;226',code:'38;5;229',pick:'48;5;19',button:'1;38;5;16;48;5;226',into:'38;5;117',out:'38;5;215',other:'38;5;219'}}
const tints={}
// Changes the shared colours in place, so every screen follows on its next drawing.
export function paint(){
 Object.assign(color,first,THEMES[get('theme')])
 const mono=get('theme')==='mono'
 for(const [provider,key] of [['claude','claudeColor'],['openai','openaiColor']])tints[provider]=mono?color.bright.slice(2):`38;5;${COLORS[get(key)]}`
 tints.rest=mono?color.dim:'38;5;111'
}
paint()
const names={claude:'Claude',openai:'OpenAI'}
export const tint=panel=>tints[panel?.provider]??tints.rest
export const label=panel=>names[panel?.provider]??panel?.provider??''
export const clean=s=>String(s).replace(/[\x00-\x1f\x7f-\x9f]/g,' ')
const wide=/(?![\u{1f1e6}-\u{1f1ff}])\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]/u
const zero=/\p{Mn}|\p{Me}|\p{Cf}|\p{Emoji_Modifier}/u
export const cell=ch=>ch<'\u0300'?1:zero.test(ch)?0:wide.test(ch)?2:1
export const size=text=>[...text].reduce((n,ch)=>n+cell(ch),0)
// Shorten to a cell width, marking the cut with an ellipsis.
export function fit(text,width){
 const chars=[...clean(text)]
 if(size(chars.join(''))<=width)return chars.join('')
 let out='',used=0
 for(const ch of chars){if(used+cell(ch)>width-1)break;out+=ch;used+=cell(ch)}
 return width>0?out+'…':''
}
// Break styled parts at spaces, and split a word only when it is longer than the row.
export function flow(parts,width){
 let chars=parts.flatMap(([text,sgr])=>[...clean(text)].map(ch=>[ch,sgr]))
 const rows=[], join=list=>{
  const row=[]
  for(const [ch,sgr] of list){if(row.at(-1)?.[1]===sgr)row.at(-1)[0]+=ch;else row.push([ch,sgr])}
  return row
 }
 while(true){
  let used=0,end=0
  while(end<chars.length&&used+cell(chars[end][0])<=width)used+=cell(chars[end++][0])
  if(end>=chars.length)break
  end=Math.max(1,end)
  const first=chars.findIndex(([ch])=>ch!==' ')
  let cut=end
  while(cut>0&&chars[cut][0]!==' ')cut--
  const words=first>=0&&cut>first
  rows.push(join(chars.slice(0,words?cut:end)))
  chars=chars.slice(words?cut+1:end)
 }
 rows.push(join(chars))
 return rows
}
export const wrap=(text,width)=>String(text).split('\n').flatMap(line=>
 flow([[line,'']],width).map(row=>row.map(part=>part[0]).join('')))
const inline=(text,sgr='')=>text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map(t=>
 /^\*\*.+\*\*$/.test(t)?[t.slice(2,-2),color.bright]:/^`.+`$/.test(t)?[t.slice(1,-1),color.code]:[t,sgr])
const hang=(lead,parts,width)=>flow(parts,Math.max(1,width-size(lead[0]))).map((row,k)=>
 [k?[' '.repeat(size(lead[0])),lead[2]??'']:[lead[0],lead[1]],...row])
// The small part of Markdown that agents use most in replies.
export function reply(text,width,accent){
 const rows=[];let fence=false
 for(const line of text.split('\n')){
  if(/^\s*```/.test(line)){
   if(!fence&&/^\s*```(delegate|team)/.test(line)){rows.push([['Writing to the team…',color.dim]]);return rows}
   fence=!fence;continue
  }
  if(fence){rows.push(...hang(['│ ',color.edge],[[line,color.code]],width).map(row=>[['│ ',color.edge],...row.slice(1)]));continue}
  const head=/^#{1,6} +(.*)/.exec(line), item=/^(\s*)([-*]|\d+[.)]) +(.*)/.exec(line)
  if(head)rows.push(...flow([[head[1].replace(/\*\*/g,''),color.bright]],width))
  else if(item)rows.push(...hang([`${item[1]}${/\d/.test(item[2])?item[2]:'•'} `,accent],inline(item[3]),width))
  else rows.push(...flow(inline(line),width))
 }
 return rows
}
// Long chats are drawn many times a second, so keep the rows of a message for as long as it is being shown.
let fresh=new Map(), older=fresh, since=0
function kept(line,width,accent){
 if(Date.now()-since>3000){older=fresh;fresh=new Map();since=Date.now()}
 const key=`${width} ${accent} ${get('theme')} ${line}`, rows=fresh.get(key)??older.get(key)??reply(line,width,accent)
 fresh.set(key,rows)
 return rows
}
export function chatRows(lines,width,accent){
 const rows=[], gap=()=>{if(rows.length&&rows.at(-1).length)rows.push([])}
 let tools=[]
 const flush=()=>{
  if(!tools.length)return
  const counts=new Map();for(const t of tools)counts.set(t,(counts.get(t)??0)+1)
  rows.push(...hang(['⚙ ',color.dim],[[[...counts].map(([t,n])=>n>1?`${t} ×${n}`:t).join(', '),color.dim]],width))
  tools=[]
 }
 for(const line of lines){
  if(line.startsWith('⚙ ')){tools.push(line.slice(2));continue}
  flush()
  if(line.startsWith('❯ ')){
   gap()
   for(const row of hang(['❯ ',`1;${accent};${color.strip}`,color.strip],[[line.slice(2),`${color.bright};${color.strip}`]],width)){
    const used=row.reduce((n,[text])=>n+size(text),0)
    rows.push([...row,[' '.repeat(Math.max(0,width-used)),color.strip]])
   }
   rows.push([])
  }
  else if(/^[→←] /.test(line))rows.push(...hang([line.slice(0,2),accent],[[line.slice(2),color.dim]],width))
  else if(line.startsWith('✗'))rows.push(...flow([[line,color.bad]],width))
  else if(line.startsWith('■'))rows.push(...flow([[line,color.warn]],width))
  else for(const row of kept(line,width,accent))rows.push(row)
 }
 flush()
 return rows
}
const at=(x,y)=>`\x1b[${y+1};${x+1}H`
// Cell buffer: each cell is [char, sgr]. Whole frame is diffed so nothing flickers.
export function frame(w,h){
 const grid=Array.from({length:h},()=>Array.from({length:w},()=>[' ','']))
 const put=(x,y,text,sgr='')=>{
  if(y<0||y>=h)return
  for(const ch of clean(text)){
   const n=cell(ch)
   // Terminals do not agree on how wide these two make the character before them, so they stay out.
   if(!n){if(!/[\ufe0f\p{Emoji_Modifier}]/u.test(ch)&&grid[y][x-1]?.[0])grid[y][x-1][0]+=ch;continue}
   if(x>=0&&x+n<=w){
    // Drawing over one half of a wide character leaves a space in place of the other half.
    const row=grid[y]
    if(x&&row[x][0]==='')row[x-1]=[' ',row[x-1][1]]
    if(row[x+n]?.[0]==='')row[x+n]=[' ',row[x+n][1]]
    row[x]=[ch,sgr];if(n===2)row[x+1]=['',sgr]
   }
   x+=n
  }
 }
 const parts=(x,y,row,most=Infinity)=>{for(const [text,sgr] of row){const t=size(text)>most?fit(text,most):text;put(x,y,t,sgr);x+=size(t);most-=size(t)}}
 const fill=(x,y,len,sgr)=>put(x,y,' '.repeat(Math.max(0,len)),sgr)
 const box=(x,y,W,H,edge)=>{
  for(let r=0;r<H;r++)fill(x,y+r,W,'')
  put(x,y,'╭'+'─'.repeat(W-2)+'╮',edge)
  for(let r=1;r<H-1;r++){put(x,y+r,'│',edge);put(x+W-1,y+r,'│',edge)}
  put(x,y+H-1,'╰'+'─'.repeat(W-2)+'╯',edge)
 }
 const render=()=>grid.map((row,y)=>{
  let out=at(0,y),cur=null
  for(const [ch,sgr] of row){if(sgr!==cur){out+=`\x1b[0;${color.base}${sgr?';'+sgr:''}m`;cur=sgr}out+=ch}
  return out+'\x1b[0m'
 }).join('')
 return {put,parts,fill,box,render}
}
