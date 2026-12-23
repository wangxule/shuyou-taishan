import { readFileSync, writeFileSync } from 'node:fs'
const edits = {
  'tests/unit/b4Navigation.test.mjs': [['7dc11b8179f2715b','deb17775e7544583'],['ecd8561a92d0c0d01d6fde08a61dbfd5f84bf4e10fda0b9c6c2cba227bb1aff8','fc28790c7c7573de90b5b729831849bebe4f266263a181c0d785154e8fff376a'],['const CANON_BYTES = 459116','const CANON_BYTES = 459131'],['9be894831f67db8d9549c9a119e3a01fb0b860bf3ab85c967f88666e49e7aea9','73937873f5496c0b989821b6b29e3342aa46f9eb9ec72e7710be234a7a0034ef'],['14fc8245e0574982','93736f7d09048314'],['5d19f2594416d8bb','7e5c8349596b5e4f'],['0295957a97fe4da5','4f2e7d600b47ed89'],['6ffb26b1076d7fd5','7bb371396498071a'],['398474','398489']],
  'tests/unit/navGraph.test.mjs': [['14fc8245e0574982','93736f7d09048314'],['9be894831f67db8d9549c9a119e3a01fb0b860bf3ab85c967f88666e49e7aea9','73937873f5496c0b989821b6b29e3342aa46f9eb9ec72e7710be234a7a0034ef'],['398474','398489'],['7dc11b8179f2715b','deb17775e7544583']],
  'tests/unit/pwa.test.mjs': [['7dc11b8179f2715b','deb17775e7544583']],
  'tests/unit/worldDatabase.test.mjs': [['7dc11b8179f2715b','deb17775e7544583']],
  'tests/b6-camera-collision.mjs': [['7dc11b8179f2715b','deb17775e7544583']],
  'tests/probe-nav-allroutes.mjs': [['7dc11b8179f2715b','deb17775e7544583']],
}
for (const [file, reps] of Object.entries(edits)) {
  let s = readFileSync(file, 'utf8')
  for (const [a, b] of reps) { const n = s.split(a).length - 1; if (n === 0) throw new Error(file + ': missing ' + a.slice(0,24)); s = s.split(a).join(b); console.log(file, n, 'x', a.slice(0, 20)) }
  writeFileSync(file, s)
}