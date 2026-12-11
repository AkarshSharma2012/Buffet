import {randomBytes,createCipheriv,createDecipheriv,createHash,hkdfSync} from 'node:crypto'
import {createServer} from 'node:http'
import {pathToFileURL} from 'node:url'
export const secret=()=>randomBytes(32).toString('base64url')
export const digest=s=>createHash('sha256').update(s).digest('hex')
function key(code){
 if(!/^[\w-]{43}$/.test(code))throw Error('invalid key')
 return hkdfSync('sha256',code,'buffet-v1','invitation',32)
}
export function seal(code,obj){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(code),iv)
 const data=Buffer.concat([c.update(JSON.stringify(obj)),c.final()])
 return Buffer.concat([iv,c.getAuthTag(),data]).toString('base64url')
}
export function open(code,str){
 const data=Buffer.from(str,'base64url'),d=createDecipheriv('aes-256-gcm',key(code),data.subarray(0,12))
 d.setAuthTag(data.subarray(12,28))
 return JSON.parse(Buffer.concat([d.update(data.subarray(28)),d.final()]))
}
export function relay(now=Date.now){
 const slots=new Map()
 return ({op,id,data})=>{
 for(const [k,v] of slots)if(now()>=v.until)slots.delete(k)
 if(!/^[a-f0-9]{64}$/.test(id))throw Error()
 if(op==='put'&&!slots.has(id)&&slots.size<1000&&typeof data==='string'){
 slots.set(id,{data,until:now()+600000});return true
 }
 if(op==='take'&&slots.has(id)){
 const {data}=slots.get(id);slots.delete(id);return data
 }
 throw Error('expired or used')
 }
}
export function serve(handle){
 return createServer(async(req,res)=>{
 try{
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')throw Error()
 let s=''
 req.setEncoding('utf8')
 for await(const chunk of req){s+=chunk;if(s.length>20000)throw Error()}
 const value=await handle(JSON.parse(s))
 res.end(JSON.stringify(value))
 }catch{res.writeHead(403).end()}
 })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)serve(relay()).listen(8765,'127.0.0.1')
