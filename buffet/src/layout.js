const clamp=n=>Math.min(.9,Math.max(.1,Number.isFinite(n)?n:.5))
function reconcile(node,ids){
 if(typeof node==='string')return ids.delete(node)?node:null
 if(!node)return null
 const a=reconcile(node.a,ids), b=reconcile(node.b,ids)
 if(!a||!b)return a||b
 return {a,b,axis:node.axis==='y'?'y':'x',ratio:clamp(node.ratio)}
}
export function tiles(ids,w,h,state){
 const missing=new Set(ids)
 let tree=reconcile(state.tree,missing)
 for(const id of missing){
 tree=tree?{a:tree,b:id,axis:state.stack||id==='Queue'||id.startsWith('R')?'y':'x',ratio:id==='Queue'?.7:clamp(state.ratio)}:id
 }
 state.tree=tree
 if(!ids.includes(state.focus)){state.focus=ids[0];state.zoom=false}
 const result=[]
 function visit(node,x,y,w,h,parents,visible){
 if(!node||w<1||h<1)return
 if(typeof node==='string'){result.push({id:node,x,y,w,h,parents});return}
 if(!visible(node.a))return visit(node.b,x,y,w,h,parents,visible)
 if(!visible(node.b))return visit(node.a,x,y,w,h,parents,visible)
 const vertical=node.axis==='x', size=vertical?w:h
 const cut=Math.min(size-1,Math.max(1,Math.floor(size*node.ratio)))
 const path=[{node,start:vertical?x:y,size},...parents]
 visit(node.a,x,y,vertical?cut:w,vertical?h:cut,path,visible)
 visit(node.b,vertical?x+cut:x,vertical?y:y+cut,vertical?w-cut:w,vertical?h:h-cut,path,visible)
 }
 const floats=state.floats??={}
 for(const id of Object.keys(floats))if(!ids.includes(id))delete floats[id]
 if(state.zoom)visit(state.focus,0,0,w,h,[])
 else {
 const docked=new Set(ids.filter(id=>!floats[id]))
 // Traverse original nodes for resize handles, collapsing floating leaves.
 function visible(n){return typeof n==='string'?docked.has(n):n&&(visible(n.a)||visible(n.b))}
 if(docked.size)visit(tree,0,0,w,h,[],visible)
 for(const id of Object.keys(floats).sort((a,b)=>Number(a===state.focus)-Number(b===state.focus))){
 const f=floats[id],fw=Math.ceil(w*clamp(f.w)),fh=Math.ceil(h*clamp(f.h))
 const offset=(v,max)=>Math.round(Math.max(0,Math.min(1,v))*max)
 result.push({id,parents:[],floating:true,x:offset(f.x,w-fw),y:offset(f.y,h-fh),w:fw,h:fh})
 }
 }
 return result
}
export function pop(state,id){
 const floats=state.floats??={}
 if(floats[id])delete floats[id]
 else floats[id]={x:.5,y:.5,w:.6,h:.6}
 state.zoom=false
}
export function arrange(state,box,action){
 if(!box)return
 const {parents}=box
 const axis=['up','down','stack'].includes(action)?'y':'x'
 if(box.floating){
 const f=state.floats[box.id]
 f[axis]=Math.max(0,Math.min(1,f[axis]+(['left','up'].includes(action)?-.1:.1)))
 return
 }
 if(action==='stack'||action==='split'){
 if(parents.length)parents[0].node.axis=axis
 return
 }
 const target=parents.find(p=>p.node.axis===axis)
 if(target)target.node.ratio=clamp(target.node.ratio+(['up','left'].includes(action)?-.05:.05))
}
export function move(state,source,target,axis){
 if(!source||!target||source===target)return
 function insert(node){
 if(node===target)return {a:target,b:source,axis,ratio:.5}
 if(typeof node==='string'||!node)return node
 const a=insert(node.a), b=insert(node.b)
 return {...node,a,b}
 }
 function remove(node){
 if(typeof node==='string')return node===source?null:node
 const a=remove(node.a), b=remove(node.b)
 return a&&b?{...node,a,b}:a||b
 }
 state.tree=insert(remove(state.tree))
}
// Arrange the panels: agents in one area, Live and the team chat in the other.
// `mode` is how agents are placed, `side` where Live goes, and `order` the result of an auto sort.
export function autoTree(panels,all,w,{mode,side,order=[],main,stack:rowsOnly}={}){
 const place=id=>{const n=order.indexOf(id);return n<0?order.length:n}
 const ids=[...all].sort((a,b)=>place(a)-place(b))
 const stack=(list,axis)=>list.reduceRight((rest,node,k)=>rest?{a:node,b:rest,axis,ratio:1/(list.length-k)}:node,null)
 const pair=(a,b,axis,ratio)=>a&&b?{a,b,axis,ratio}:a||b
 const grid=(list,across)=>{
  const lines=[]
  for(let k=0;k<list.length;k+=across)lines.push(stack(list.slice(k,k+across),'x'))
  return stack(lines,'y')
 }
 const right=side?side==='right':w>=120, room=w*(right?.64:1)
 const agents=ids.filter(id=>panels.get(id).provider&&!id.startsWith('R')), tops=agents.filter(id=>!panels.get(id).parent&&!panels.get(id).chief)
 const chief=agents.find(id=>panels.get(id).chief)
 let area
 if(mode==='grid')area=grid(agents,Math.max(1,Math.min(Math.ceil(Math.sqrt(agents.length)),Math.floor(room/28))))
 else if(mode==='rows'||rowsOnly)area=stack(agents,'y')
 else if(mode==='main'&&agents.length>1){
  const big=agents.includes(main)?main:agents[0]
  area=pair(big,stack(agents.filter(id=>id!==big),'y'),'x',.65)
 }else{
 const each=room*(chief&&w>=150?.58:1)/tops.length
 area=stack(tops.map(id=>{
  const subs=agents.filter(s=>panels.get(s).parent===id)
  // Two side by side once a column would get too short to read.
  const two=subs.length>3&&each>=56, lines=Math.ceil(subs.length/(two?2:1))
  return pair(id,grid(subs,two?2:1),'y',lines>2?.34:.5)
 }),'x')
  // The Chief gets a column of its own when there is room for one.
  area=chief?pair(chief,area,w>=150?'x':'y',w>=150?.42:.5):area
 }
 const others=ids.filter(id=>!agents.includes(id)&&id!=='Chat')
 return pair(area,pair(stack(others,'y'),ids.includes('Chat')?'Chat':null,right?'y':'x',right?.6:.55),right?'x':'y',right?.64:.62)
}
