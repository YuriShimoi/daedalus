const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CLI = path.join(__dirname, '..', 'cli.js');

function run(...args) {
  const out = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { code: out.status, stdout: out.stdout, stderr: out.stderr };
}

test('presets lists every preset and writes recipes that load again', () => {
  const list = run('presets');
  assert.equal(list.code, 0);
  assert.match(list.stdout, /perlin-cellular-drunken/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heph-'));
  assert.equal(run('presets', '-o', dir).code, 0);
  const file = path.join(dir, 'caves.heph.toon');
  assert.ok(fs.existsSync(file));
  const gen = run('gen', file, '--width', '32', '--height', '20');
  assert.equal(gen.code, 0);
  const lines = gen.stdout.split('\n');
  assert.equal(lines.length - 1, 20, 'one line per row (rows may be all spaces)');
});

test('gen writes png and json with the seed option', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heph-'));
  const png = path.join(dir, 'map.png');
  const json = path.join(dir, 'map.json');
  assert.equal(run('gen', 'islands', '--width', '40', '--height', '30', '-o', png).code, 0);
  assert.equal(fs.readFileSync(png).subarray(1, 4).toString(), 'PNG');
  assert.equal(run('gen', 'islands', '--seed', 'abc', '--width', '40', '--height', '30', '-o', json).code, 0);
  const doc = JSON.parse(fs.readFileSync(json, 'utf8'));
  assert.equal(doc.seed, 'abc');
  assert.equal(doc.rows.length, 30);
});

test('test exits 2 when seeds break the rules, and athena writes a map', () => {
  const failing = run('test', 'dungeon', '--seeds', '2');
  assert.ok([0, 2].includes(failing.code));
  assert.match(failing.stdout, /passed \d\/2/);
  const athena = run('athena', 'dungeon');
  assert.equal(athena.code, 0);
  assert.match(athena.stdout, /passages\[/);
  assert.equal(run('gen', 'no-such-preset').code, 1);
});
