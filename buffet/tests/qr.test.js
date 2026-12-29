import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {qr,qrLines} from '../src/qr.js'
// These grids were read back by a real scanner library (jsQR) when the test was written.
const seen=text=>createHash('sha256').update(qr(text).map(r=>r.map(Number).join('')).join('\n')).digest('hex').slice(0,16)
const links=['A','https://akarshsharma2012.github.io/Buffet/#ABCD2345/192.168.1.20','https://akarshsharma2012.github.io/Buffet/#ABCD2345/192.168.1.20/100.101.102.103']
assert.deepEqual(links.map(seen),['f195dbbdf146dae0','fff67af6e8aea2a5','c7239e7ed41ed524'])
assert.deepEqual(links.map(l=>qr(l).length),[21,33,37])
assert.equal(qr('x'.repeat(107)),null)
const lines=qrLines(links[1]);assert.equal(lines.length,19);assert.ok(lines.every(l=>l.length===37&&/^[ ▀▄█]+$/.test(l)))
