import {execFileSync} from 'node:child_process'
console.log('BUFFET |', execFileSync('jcode',['--version'],{encoding:'utf8'}).trim())
