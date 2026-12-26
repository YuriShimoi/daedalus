// Node entry: loads the core in page order (same as the <script> tags) and returns DAE.
// Sample packs in vendor/sounds are loaded and decoded too, so the CLI sounds like the page.
const fs = require('fs');
const path = require('path');
require('../../../shared/core.js');
require('../../../shared/rng.js');
require('../../../shared/toon.js');
const CORE = ['theory', 'keymap', 'instruments', 'samples', 'synth', 'voices', 'fx', 'wav', 'sfxr', 'project', 'sequencer'];
for(const f of CORE) require(`./${f}.js`);

const packs = path.join(__dirname, '..', '..', 'vendor', 'sounds');
if(fs.existsSync(packs)) {
  const files = fs.readdirSync(packs).filter(f => f.endsWith('.js')).sort();
  for(const f of files) require(path.join(packs, f));
}
globalThis.DAE.Samples.collect();
module.exports = globalThis.DAE;
