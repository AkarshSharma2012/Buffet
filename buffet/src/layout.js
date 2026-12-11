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
 function visit(node,x,y,w,h,parents){
 if(!node||w<1||h<1)return
 if(typeof node==='string'){result.push({id:node,x,y,w,h,parents});return}
 const vertical=node.axis==='x', size=vertical?w:h
 const cut=Math.min(size-1,Math.max(1,Math.floor(size*node.ratio)))
 const path=[{node,start:vertical?x:y,size},...parents]
 visit(node.a,x,y,vertical?cut:w,vertical?h:cut,path)
 visit(node.b,vertical?x+cut:x,vertical?y:y+cut,vertical?w-cut:w,vertical?h:h-cut,path)
 }
 visit(state.zoom?state.focus:tree,0,0,w,h,[])
 return result
}
export function arrange(state,box,action){
 if(!box)return
 const {parents}=box
 const axis=['up','down','stack'].includes(action)?'y':'x'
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
