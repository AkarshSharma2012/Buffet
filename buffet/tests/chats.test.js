import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {nameOf,openChats} from '../src/chats.js'
import {skills,skillPrompt} from '../src/skills.js'
import {suggest} from '../src/commands.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-chats-')), jcode=path.join(home,'sessions'), old='session_snake_1798323740258_9d1c'
const team=()=>new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:[]}],['A1',{id:'A1',provider:'openai',lines:[]}],['B1',{id:'B1',provider:'claude',lines:[]}],['Chat',{room:true,lines:[]}]])
try{
 // A chat that jcode kept from before: only what the user typed and the agent said comes back.
 fs.mkdirSync(jcode)
 const say=(role,text)=>({role,content:[{type:'text',text}]}), setup='[Buffet setup, not written by the user]\nYou are the Chief. The user'
 fs.writeFileSync(path.join(jcode,old+'.json'),JSON.stringify({id:old,title:setup.replace('\n',' ').slice(0,60),model:'claude-sonnet-5-6',working_dir:'C:/old',updated_at:'2026-12-26T23:21:55Z',messages:[
  say('user',`<system-reminder>\nx\n</system-reminder>`),say('user',`${setup}\n[Buffet right now]\n[End of status]\n\nfind me a product`),
  {role:'assistant',content:[{type:'text',text:'On it.\n```commands\n/go\n```'},{type:'tool_use',name:'read'}]},{role:'user',content:[{type:'tool_result',content:'z'}]},
  say('user','[Buffet right now]\n[End of status]\n\n[Since your last turn, as information only]\n[Buffet: A1 answered you.]\nhm\n[End of answer]\n\nany news?'),
  say('user','[Buffet right now]\n[End of status]\n\n[Buffet: the tasks you planned are over.]'),say('assistant','No.')]}))
 fs.writeFileSync(path.join(jcode,'session_cat_1798323740259_aa.json'),'{"id":"x","title":"[Buffet setup, not written by the user] You')
 let chats=openChats(home,'/p',jcode), panels=team(), chief=panels.get('Chief')
 assert.equal(chats.restore(panels),0)
 // Listing never waits for jcode's sessions, which can be thousands. They come in on their own, or when an answer needs them.
 assert.deepEqual(chats.forAgent(chief),[]);assert.equal(chats.any(chief),true)
 chats=openChats(home,'/p',jcode);assert.equal(chats.resume(team().get('Chief'),'snake-0258').title,'find me a product')
 chats=openChats(home,'/p',jcode);const warming=chats.warm();assert.equal(chats.any(chief),true);await warming;assert.equal(chats.forAgent(chief).length,1)
 chats=openChats(home,'/p',jcode);await chats.warm()
 assert.deepEqual(chats.forAgent(chief).map(c=>[nameOf(c.session),c.title]),[['snake-0258','find me a product']])
 assert.deepEqual(chats.forAgent(panels.get('B1')),[])
 panels.set('Queue',{lines:[],app:{chats,board:{tasks:[]}}})
 for(const [typed,desc] of [['',/find me a product$/],['snake',/find me/],['news',/any news\?$/]])assert.match(suggest('/resume '+typed,panels,'Chief')[0].desc,desc)
 assert.deepEqual(suggest('/resume zebra',panels,'Chief'),[])
 assert.match(chats.resume(chief,'nope-1'),/No older chat/)
 assert.equal(chats.resume(chief,'snake-0258').same,false)
 assert.deepEqual(chief.lines,['❯ find me a product','On it.','⚙ read','❯ any news?','No.']);assert.equal(chief.session,old);assert.equal(chief.at,'/p')
 // Restart: open chats return, unless the agent moved to another plan. Another folder has its own.
 Object.assign(panels.get('B1'),{session:'session_owl_1111111111111_b',at:'/p',briefed:'r',actual:'claude-opus-5-6',lines:['❯ hello','hi']})
 Object.assign(panels.get('A1'),{session:'session_fox_2222222222222_c',at:'/p',lines:['❯ codex','ok']})
 chats.save(panels)
 panels=team();panels.get('A1').provider='claude';chats=openChats(home,'/p',jcode)
 assert.equal(chats.restore(panels),2)
 assert.deepEqual([panels.get('B1').session,panels.get('B1').briefed,panels.get('B1').lines],['session_owl_1111111111111_b','r',['❯ hello','hi']])
 assert.equal(panels.get('B1').actual,'claude-opus-5-6') // the model name survives a restart
 assert.equal(panels.get('A1').session,undefined);assert.equal(panels.get('Chief').session,old)
 assert.equal(openChats(home,'/q',jcode).restore(team()),0)
 // After /new the old chat is still in the list, once, and the next start does not bring it back.
 const b=panels.get('B1');delete b.session;b.lines=[];chats.save(panels)
 assert.deepEqual(chats.forAgent(b).map(c=>nameOf(c.session)).sort(),['fox-2222','owl-1111'])
 // Those of the other plan come last and say so, and one that another agent has open is not offered.
 panels.set('Queue',{lines:[],app:{chats,board:{tasks:[]}}});assert.deepEqual(suggest('/resume ',panels,'B1').map(c=>[c.name,/, on Codex  /.test(c.desc)]),[['/resume owl-1111',false],['/resume fox-2222',true]])
 const holds=panels.get('A1');holds.session='session_fox_2222222222222_c';assert.deepEqual(suggest('/resume ',panels,'B1').map(c=>c.name),['/resume owl-1111']);
 assert.deepEqual([chats.any(b),chats.any(b,new Set(['session_fox_2222222222222_c'])),chats.any(b,new Set(['session_fox_2222222222222_c','session_owl_1111111111111_b']))],[true,true,false]);delete holds.session;panels.delete('Queue')
 assert.match(chats.resume(b,'fox-2222'),/ran on Codex/)
 assert.equal(chats.resume(b,'owl-1111').same,true);assert.equal(b.session,'session_owl_1111111111111_b')
 // Someone else's chat starts fresh, with its end to read.
 panels.get('A1').provider='openai';panels.get('A1').id='A2';chats.resume(panels.get('A1'),'fox-2222')
 assert.equal(panels.get('A1').session,undefined);assert.match(panels.get('A1').carry,/❯ codex\nok/);assert.deepEqual(panels.get('A1').lines,['❯ codex','ok'])
 // Damaged files are skipped.
 fs.writeFileSync(path.join(home,'chats','session_bad_1.json'),'{');for(const f of fs.readdirSync(path.join(home,'chats')).filter(f=>f.startsWith('open-')))fs.writeFileSync(path.join(home,'chats',f),'{"B1":"../../x","A1":5}')
 assert.equal(openChats(home,'/p',jcode).restore(team()),0)
 // Skills: the nearest one wins, and folders without SKILL.md do not count.
 for(const [root,text] of [['near','---\nname: ship\ndescription: Near one. More\n---'],['far','---\ndescription: Far\n---']]){fs.mkdirSync(path.join(home,root,'.claude/skills/ship'),{recursive:true});fs.writeFileSync(path.join(home,root,'.claude/skills/ship/SKILL.md'),text)}
 fs.mkdirSync(path.join(home,'far/.jcode/skills/empty'),{recursive:true})
 const found=skills([path.join(home,'near'),path.join(home,'far')])
 assert.deepEqual([...found.values()].map(s=>[s.name,s.desc]),[['ship','Near one.']])
 assert.match(skillPrompt(found.get('ship'),'it now',true),/SKILL\.md first and follow it\..*task board.*\nThe request: it now$/s)
}finally{fs.rmSync(home,{recursive:true,force:true})}
