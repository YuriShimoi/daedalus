// Node entry: loads the shared files and the Hermes core in page order and returns DAE.
require('../../../shared/core.js');
require('../../../shared/rng.js');
require('../../../shared/toon.js');
require('../../../shared/cli.js');

const FILES = ['dialogs', 'cond', 'runner', 'flow', 'check', 'layout', 'export'];
for(const file of FILES) {
  require(`./${file}.js`);
}

module.exports = globalThis.DAE;
