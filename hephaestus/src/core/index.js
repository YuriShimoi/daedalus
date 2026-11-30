// Node entry: loads the shared files and the Hephaestus core in page order and returns DAE.
require('../../../shared/core.js');
require('../../../shared/rng.js');
require('../../../shared/toon.js');
require('../../../shared/cli.js');
require('../../../shared/zip.js');

const FILES = ['field', 'noise', 'params', 'sources', 'filters', 'recipe', 'stats', 'export', 'presets'];
for(const file of FILES) {
  require(`./${file}.js`);
}

module.exports = globalThis.DAE;
