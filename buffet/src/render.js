// Turns panel text into styled rows. Rows are lists of [text, sgr] parts that fit a cell width.
export const color={
 base:'38;5;252;48;5;233', strip:'48;5;236', dim:'38;5;245', edge:'38;5;240', bright:'1;38;5;255',
 brand:'38;5;215', good:'38;5;114', warn:'38;5;221', bad:'38;5;210', code:'38;5;180', pick:'48;5;238', button:'1;38;5;233;48;5;215'}
const tints={claude:'38;5;209',openai:'38;5;79'}
const names={claude:'Claude',openai:'OpenAI'}
export const tint=panel=>tints[panel?.provider]??'38;5;111'
export const label=panel=>names[panel?.provider]??panel?.provider??''
export const clean=s=>String(s).replace(/[\x00-\x1f\x7f-\x9f]/g,' ')
const wide=/\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]/u
const zero=/\p{Mn}|\p{Me}|\p{Cf}/u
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
  else rows.push(...reply(line,width,accent))
 }
 flush()
 return rows
}
