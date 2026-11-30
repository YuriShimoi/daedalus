const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const CLI = path.join(__dirname, '..', 'cli.js');
const SAMPLE = path.join(__dirname, '..', 'samples', 'gate.hermes.toon');

function run(...args) {
  const out = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { code: out.status, stdout: out.stdout, stderr: out.stderr };
}

test('validate passes the sample and fails a broken file', () => {
  const ok = run('validate', SAMPLE);
  assert.equal(ok.code, 0);
  assert.match(ok.stdout, /no issues/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-'));
  const broken = path.join(dir, 'broken.hermes.toon');
  const text = fs.readFileSync(SAMPLE, 'utf8').replace('j1,gate,c1b,jump,,,,,,hub', 'j1,gate,c1b,jump,,,,,,gone');
  fs.writeFileSync(broken, text);
  const bad = run('validate', broken);
  assert.equal(bad.code, 2);
  assert.match(bad.stdout, /missing node "gone"/);
});

test('play prints the transcript and the waiting menu', () => {
  const out = run('play', SAMPLE, '--picks', '2');
  assert.equal(out.code, 0);
  assert.match(out.stdout, /Gate guard: Halt! Who goes there\?/);
  assert.match(out.stdout, /> Where can I get a pass\?/);
  assert.match(out.stdout, /waiting for a pick:\n {2}1\. Let me through\./);
  const market = run('play', SAMPLE, '--dialog', 'market', '--json');
  assert.equal(JSON.parse(market.stdout).options.length, 3);
});

test('export and stats', () => {
  const md = run('export', SAMPLE, '--to', 'md');
  assert.match(md.stdout, /# The gate/);
  const json = JSON.parse(run('export', SAMPLE, '--to', 'json').stdout);
  assert.equal(json.dialogs.length, 2);
  const stats = run('stats', SAMPLE);
  assert.match(stats.stdout, /30 nodes/);
  assert.equal(run('export', SAMPLE, '--to', 'xml').code, 1);
});
