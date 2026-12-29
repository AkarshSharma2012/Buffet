// Draws text as a QR code in half blocks, two dots per character. Up to 106 bytes, with the lowest error
// correction, because a screen has no scratches and a smaller code fits more windows.
const DATA=[19,34,55,80,108], CHECK=[7,10,15,20,26], MASK=0
const EXP=[], LOG=[]
for(let k=0,x=1;k<255;k++){EXP[k]=x;LOG[x]=k;x<<=1;if(x>255)x^=285}
const times=(a,b)=>a&&b?EXP[(LOG[a]+LOG[b])%255]:0
function check(data,count){
 let poly=[1]
 for(let k=0;k<count;k++){const next=[...poly,0];poly.forEach((c,n)=>{next[n+1]^=times(c,EXP[k])});poly=next}
 const rest=[...data,...Array(count).fill(0)]
 for(let k=0;k<data.length;k++){const f=rest[k];if(f)poly.forEach((c,n)=>{rest[k+n]^=times(c,f)})}
 return rest.slice(data.length)
}
// Rows of true (dark) and false, or null when the text is too long.
export function qr(text){
 const bytes=[...Buffer.from(text)], v=DATA.findIndex(most=>bytes.length<=most-2)
 if(v<0)return null
 const bits=[], put=(value,count)=>{while(count--)bits.push(value>>count&1)}
 put(4,4);put(bytes.length,8);bytes.forEach(b=>put(b,8));put(0,4)
 const data=[];for(let k=0;k<bits.length;k+=8)data.push(parseInt(bits.slice(k,k+8).join(''),2))
 for(let k=0;data.length<DATA[v];k++)data.push(k%2?17:236)
 const stream=[...data,...check(data,CHECK[v])].flatMap(b=>[7,6,5,4,3,2,1,0].map(n=>b>>n&1))
 const size=21+v*4, grid=Array.from({length:size},()=>Array(size).fill(null))
 const box=(y0,x0,reach,dark)=>{for(let y=-reach;y<=reach;y++)for(let x=-reach;x<=reach;x++)if(grid[y0+y]?.[x0+x]!==undefined)grid[y0+y][x0+x]=dark(Math.max(Math.abs(y),Math.abs(x)))}
 for(const [y,x] of [[3,3],[3,size-4],[size-4,3]])box(y,x,4,d=>d!==2&&d!==4)
 if(v)box(size-7,size-7,2,d=>d!==1)
 for(let k=8;k<size-8;k++)grid[6][k]=grid[k][6]=k%2===0
 // Which correction level and mask are in use, twice.
 let rest=(1<<3|MASK)<<10;for(let k=4;k>=0;k--)if(rest>>k+10&1)rest^=1335<<k
 const format=((1<<3|MASK)<<10|rest)^21522
 for(let k=0;k<15;k++){
  const dark=!!(format>>k&1)
  grid[k<6?k:k<8?k+1:size-15+k][8]=dark
  grid[8][k<8?size-1-k:k<9?7:14-k]=dark
 }
 grid[size-8][8]=true
 let n=0,up=true
 for(let right=size-1;right>0;right-=2,up=!up){
  if(right===6)right--
  for(let k=0;k<size;k++)for(const x of [right,right-1]){const y=up?size-1-k:k;if(grid[y][x]===null)grid[y][x]=!!stream[n++]!==((y+x)%2===0)}
 }
 return grid
}
// The same as lines of text. Dark dots are ink, so draw them in black on white.
export function qrLines(text,edge=2){
 const grid=qr(text);if(!grid)return []
 const wide=grid.length+edge*2, at=(y,x)=>grid[y-edge]?.[x-edge]?1:0, lines=[]
 for(let y=0;y<wide;y+=2)lines.push(Array.from({length:wide},(_,x)=>' ▀▄█'[at(y,x)+2*at(y+1,x)]).join(''))
 return lines
}
