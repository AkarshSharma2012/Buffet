// Loaded once before the tests: everything they leave in the temp folder goes in one place, which is removed at the end.
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
if(!process.env.BUFFET_TESTS){
 const dir=mkdtempSync(path.join(tmpdir(),'buffet-tests-'))
 for(const name of ['BUFFET_TESTS','TMPDIR','TEMP','TMP'])process.env[name]=dir
 // A program that a test started may still hold a file on Windows. That is no reason to fail.
 process.on('exit',()=>{try{rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:150})}catch{}})
}
