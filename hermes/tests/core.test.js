const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DAE = require('./load.js');

const { Dialogs, Cond, Runner, Flow } = DAE;
const { DialogCheck, DialogLayout, DialogExport } = DAE;

const SAMPLE = path.join(__dirname, '..', 'samples', 'gate.hermes.toon');

function sample() {
  return Dialogs.parse(fs.readFileSync(SAMPLE, 'utf8'));
}

/** A doc from flat rows: [id, parent, kind, text, extra]. */
function docOf(rows, vars = []) {
  const nodes = rows.map(([id, parent, kind, text, extra = {}]) => {
    return { id, dialog: 'main', parent, kind, text, ...extra };
  });
  const dialogs = [{ id: 'main', title: 'Main' }];
  return Dialogs.fromDoc({ title: 't', speakers: [], vars, dialogs, nodes });
}

function lines(log) {
  return log.filter(e => e.type === 'line' || e.type === 'choice').map(e => e.text);
}

test('sample is clean and round-trips through TOON and JSON', () => {
  const doc = sample();
  assert.deepEqual(DialogCheck.run(doc), []);
  const text = Dialogs.stringify(doc);
  assert.equal(text, fs.readFileSync(SAMPLE, 'utf8'));
  assert.deepEqual(Dialogs.parse(text), doc);
  const json = JSON.stringify(Dialogs.toDoc(doc));
  assert.deepEqual(Dialogs.parse(json), doc);
});

test('conditions and events', () => {
  const vars = { gold: 3, met: true, name: 'bob' };
  assert.equal(Cond.holds('met+gold>=3+name=bob', vars), true);
  assert.equal(Cond.holds('!met', vars), false);
  assert.equal(Cond.holds('gold>3', vars), false);
  assert.equal(Cond.holds('missing', vars), false);
  assert.equal(Cond.holds('', vars), true);
  Cond.fire('add:gold=-2+set:flag+set:name=ann+emit:door', vars);
  assert.deepEqual(vars, { gold: 1, met: true, name: 'ann', flag: true });
  assert.throws(() => Cond.parse('gold>>2'), /bad condition/);
  assert.throws(() => Cond.events('add:gold=x'), /needs a number/);
});

test('runner: siblings in order, children after their node, menu of consecutive choices', () => {
  const doc = docOf([
    ['a', null, 'line', 'one'],
    ['b', 'a', 'line', 'one and a half'],
    ['c', null, 'line', 'two'],
    ['x', 'c', 'choice', 'left'],
    ['x1', 'x', 'line', 'went left'],
    ['y', 'c', 'choice', 'right'],
    ['d', null, 'line', 'three'],
  ]);
  const runner = new Runner(doc);
  runner.startDialog('main');
  assert.deepEqual(lines(runner.log), ['one', 'one and a half', 'two']);
  assert.deepEqual(runner.options.map(o => o.id), ['x', 'y']);
  runner.pick(0);
  assert.deepEqual(lines(runner.log), ['one', 'one and a half', 'two', 'left', 'went left', 'three']);
  assert.equal(runner.ended, true);
  assert.equal(runner.back(), true);
  assert.deepEqual(runner.options.map(o => o.id), ['x', 'y']);
  runner.pick(1);
  assert.deepEqual(lines(runner.log).slice(-2), ['right', 'three']);
});

test('runner: hub loop with once-only choices, conditions and a cross-dialog jump', () => {
  const doc = sample();
  const first = Runner.script(doc, 'gate', [2]);
  const hubOptions = first.options.map(o => o.id);
  assert.deepEqual(hubOptions, ['c1', 'c3', 'c4'], 'c2 is once-only and was picked');
  const bribe = Runner.script(doc, 'gate', [3, 1, 1]);
  assert.ok(bribe.ended);
  assert.equal(bribe.vars.has_pass, true);
  assert.equal(bribe.vars.gold, 1);
  assert.ok(bribe.log.some(e => e.type === 'event' && e.emit && e.event === 'emit:open_gate'));
  const market = Runner.script(doc, 'market', [2]);
  assert.ok(market.log.some(e => e.type === 'jump' && e.to === 'hub'));
  assert.deepEqual(market.options.map(o => o.id), ['c1', 'c2', 'c3', 'c4']);
});

test('runner stops a jump loop that never offers a choice', () => {
  const doc = docOf([
    ['a', null, 'line', 'again'],
    ['j', null, 'jump', '', { to: 'a' }],
  ]);
  const result = Runner.script(doc, 'main');
  assert.ok(result.ended);
  assert.equal(result.log[result.log.length - 1].type, 'error');
});

test('check finds broken jumps, unknown names, unreachable nodes and loops with no way out', () => {
  const doc = docOf([
    ['a', null, 'line', 'start', { speaker: 'ghost', cond: 'seen' }],
    ['j', null, 'jump', '', { to: 'nowhere' }],
    ['e', null, 'end', ''],
    ['dead', null, 'line', 'never said'],
    ['bad', 'dead', 'line', 'x', { cond: 'gold>>1' }],
  ]);
  const texts = DialogCheck.run(doc).map(i => `${i.level} ${i.id} ${i.text}`);
  assert.ok(texts.some(t => t.startsWith('error j Jump to a missing node')));
  assert.ok(texts.some(t => t.includes('Unknown speaker "ghost"')));
  assert.ok(texts.some(t => t.includes('"seen" is read but never declared')));
  assert.ok(texts.some(t => t.startsWith('warn dead Unreachable')));
  assert.ok(texts.some(t => t.startsWith('error bad bad condition')));
  const loop = docOf([
    ['a', null, 'line', 'hi'],
    ['b', 'a', 'choice', 'again'],
    ['j', 'b', 'jump', '', { to: 'a' }],
  ]);
  const stuck = DialogCheck.run(loop).map(i => i.text);
  assert.ok(stuck.some(t => t.startsWith('Loop with no way out')));
});

test('flow and layout: loops are marked, every node is placed', () => {
  const doc = sample();
  const flow = Flow.build(doc);
  assert.equal(Flow.loops(flow, 'j2', 'hub'), true);
  const graph = DialogLayout.graph(doc);
  const ids = new Set(graph.nodes.map(n => n.id));
  for(const node of Dialogs.allNodes(doc)) assert.ok(ids.has(node.id), `${node.id} placed`);
  assert.ok(graph.edges.some(e => e.type === 'loop' && e.from === 'j2'));
  const spots = new Set(graph.nodes.map(n => `${n.x},${n.y}`));
  assert.equal(spots.size, graph.nodes.length, 'no two boxes on the same spot');
});

test('tree edits: indent, outdent, move, rename, copy, remove', () => {
  const doc = docOf([
    ['a', null, 'line', 'a'],
    ['b', null, 'line', 'b'],
    ['c', null, 'line', 'c'],
    ['j', null, 'jump', '', { to: 'b' }],
  ]);
  assert.equal(Dialogs.indent(doc, 'b'), true);
  assert.deepEqual(Dialogs.find(doc, 'a').node.children.map(n => n.id), ['b']);
  assert.equal(Dialogs.indent(doc, 'a'), false, 'first node cannot indent');
  Dialogs.indent(doc, 'c');
  Dialogs.outdent(doc, 'b');
  const top = doc.dialogs[0].nodes.map(n => n.id);
  assert.deepEqual(top, ['a', 'b', 'j']);
  const children = Dialogs.find(doc, 'b').node.children.map(n => n.id);
  assert.deepEqual(children, ['c'], 'later siblings follow');
  Dialogs.move(doc, 'j', -1);
  assert.deepEqual(doc.dialogs[0].nodes.map(n => n.id), ['a', 'j', 'b']);
  Dialogs.rename(doc, 'b', 'hub');
  assert.equal(Dialogs.find(doc, 'j').node.to, 'hub');
  assert.throws(() => Dialogs.rename(doc, 'a', 'hub'), /taken/);
  const copy = Dialogs.copy(doc, Dialogs.find(doc, 'hub').node);
  assert.notEqual(copy.id, 'hub');
  assert.notEqual(copy.children[0].id, 'c');
  Dialogs.remove(doc, 'hub');
  assert.equal(Dialogs.find(doc, 'c'), null);
});

test('exports: runtime json, markdown, stats', () => {
  const doc = sample();
  const runtime = JSON.parse(DialogExport.json(doc));
  assert.deepEqual(runtime.nodes.hub.children, ['c1', 'c2', 'c3', 'c4']);
  assert.equal(runtime.nodes.j2.to, 'hub');
  const md = DialogExport.markdown(doc);
  assert.match(md, /## Gate guard/);
  assert.match(md, /\*\*Gate guard:\*\* What do you want\?/);
  assert.match(md, /- → \*hub\*/);
  const stats = DialogExport.stats(doc);
  assert.equal(stats.kinds.choice, 10);
  assert.equal(stats.loops, 5);
});
