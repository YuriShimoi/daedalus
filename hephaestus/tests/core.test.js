const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const { Field, Noise, Recipe, Stats, Export, Presets } = require('./load.js');

/** A small recipe with the given stages. */
function recipeOf(stages, extra = {}) {
  const recipe = Recipe.empty();
  recipe.width = 48;
  recipe.height = 40;
  recipe.stages = stages;
  return Recipe.clean({ ...recipe, ...extra });
}

test('noise is seeded and stays in range', () => {
  const a = new Noise('x');
  const b = new Noise('x');
  const c = new Noise('y');
  let differs = false;
  for(let i = 0; i < 200; i++) {
    const x = i * 0.37;
    const y = i * 0.11;
    assert.equal(a.perlin(x, y), b.perlin(x, y));
    if(a.perlin(x, y) !== c.perlin(x, y)) differs = true;
    assert.ok(Math.abs(a.fbm(x, y)) <= 1);
    const ridge = a.ridged(x, y);
    assert.ok(ridge >= 0 && ridge <= 1);
    const d = a.worley(x, y);
    assert.ok(d.f1 <= d.f2);
  }
  assert.ok(differs, 'another seed gives other values');
});

test('every preset runs, is deterministic and keeps values in 0..1', () => {
  for(const p of Presets.list()) {
    const recipe = Presets.get(p.id);
    recipe.width = 64;
    recipe.height = 64;
    const one = Recipe.run(recipe);
    const two = Recipe.run(recipe);
    assert.deepEqual(one.field.data, two.field.data, `${p.id}: same seed, same map`);
    const range = one.field.range();
    assert.ok(range.min >= 0 && range.max <= 1, `${p.id}: values in 0..1`);
    const other = Recipe.run(recipe, { seed: 'other' });
    assert.notDeepEqual(one.field.data, other.field.data, `${p.id}: another seed, another map`);
  }
});

test('previews hold the field after each stage; off stages are skipped', () => {
  const recipe = recipeOf([
    Recipe.stage('noise'),
    Recipe.stage('invert', { on: false }),
    Recipe.stage('threshold', { level: 0.5 }),
  ]);
  const result = Recipe.run(recipe, { previews: true });
  assert.equal(result.previews.length, 3);
  assert.equal(result.previews[1], null);
  const values = new Set(result.previews[2].data);
  assert.deepEqual([...values].sort(), [0, 1]);
  const upTo = Recipe.run(recipe, { upTo: 0 });
  assert.deepEqual(upTo.field.data, result.previews[0].data);
});

test('blend modes', () => {
  const base = new Float32Array([0.2, 0.8]);
  const layer = new Float32Array([0.6, 0.3]);
  const close = (got, want) => {
    got.forEach((v, i) => {
      assert.ok(Math.abs(v - want[i]) < 1e-6, `${v} vs ${want[i]}`);
    });
  };
  close(Recipe.blend(base, layer, 'replace', 1), [0.6, 0.3]);
  close(Recipe.blend(base, layer, 'replace', 0.5), [0.4, 0.55]);
  close(Recipe.blend(base, layer, 'add', 1), [0.8, 1]);
  close(Recipe.blend(base, layer, 'subtract', 1), [0, 0.5]);
  close(Recipe.blend(base, layer, 'min', 1), [0.2, 0.3]);
  close(Recipe.blend(base, layer, 'max', 1), [0.6, 0.8]);
  close(Recipe.blend(base, layer, 'mask', 1), [0.2, 0]);
});

test('cleanup and connect leave one open region', () => {
  const recipe = recipeOf([
    Recipe.stage('cave', { walls: 0.55 }),
    Recipe.stage('cleanup', { minRegion: 4, minHole: 4 }),
    Recipe.stage('connect'),
  ]);
  const before = Recipe.run(recipe, { upTo: 1 });
  const after = Recipe.run(recipe);
  assert.ok(Stats.of(before.field, 0.5).regions > 1, 'the cave starts split');
  assert.equal(Stats.of(after.field, 0.5).regions, 1);
});

test('keep largest drops every other region', () => {
  const recipe = recipeOf([
    Recipe.stage('noise', { kind: 'perlin', scale: 8 }),
    Recipe.stage('threshold', { level: 0.6 }),
    Recipe.stage('cleanup', { keepLargest: true, minRegion: 0, minHole: 0, level: 0.5 }),
  ]);
  const { field } = Recipe.run(recipe);
  assert.equal(Stats.of(field, 0.5).regions, 1);
});

test('rooms: linked rooms, every room open, links connect them all', () => {
  const stage = Recipe.stage('rooms', { roomMin: 4, roomMax: 8 });
  const recipe = recipeOf([stage], { width: 80, height: 60 });
  const { field } = Recipe.run(recipe);
  assert.ok(field.rooms.length >= 4);
  assert.ok(field.links.length >= field.rooms.length - 1);
  for(const room of field.rooms) {
    assert.equal(field.get(room.x, room.y), 1);
    assert.equal(field.get(room.x + room.w - 1, room.y + room.h - 1), 1);
  }
  assert.equal(Stats.of(field, 0.5).regions, 1);
});

test('walk keeps its border closed and reaches its fill target', () => {
  const recipe = recipeOf([Recipe.stage('walk', { fill: 0.3, border: 2, smooth: 0 })]);
  const { field } = Recipe.run(recipe);
  for(let x = 0; x < field.w; x++) {
    assert.equal(field.get(x, 0), 0);
    assert.equal(field.get(x, 1), 0);
  }
  assert.ok(Stats.of(field, 0.5).open >= 0.3);
});

test('stages are cleaned: defaults filled, numbers clamped, unknown types rejected', () => {
  const stage = Recipe.cleanStage({ type: 'cave', walls: 5, steps: 'x' });
  assert.equal(stage.walls, 0.8);
  assert.equal(stage.steps, 5);
  assert.equal(stage.blend, 'replace');
  assert.throws(() => Recipe.cleanStage({ type: 'nope' }), /unknown stage type/);
});

test('recipe file round trip (TOON and JSON)', () => {
  const recipe = Presets.get('perlin-cellular-drunken');
  const text = Recipe.stringify(recipe);
  assert.deepEqual(Recipe.parse(text), recipe);
  assert.deepEqual(Recipe.parse(JSON.stringify(recipe)), recipe);
  assert.equal(Recipe.stringify(Recipe.parse(text)), text);
});

test('seed test rows and rules', () => {
  const recipe = Presets.get('caves');
  recipe.width = 48;
  recipe.height = 48;
  recipe.test.openMin = 0.99;
  const result = Stats.test(recipe, { count: 3 });
  assert.equal(result.rows.length, 3);
  assert.equal(result.summary.passed, 0);
  assert.ok(result.rows[0].broken.includes('open below min'));
  assert.equal(result.rows[0].seed, `${recipe.seed}#1`);
});

test('exports: csv, text, athena map, png', () => {
  const recipe = recipeOf([Recipe.stage('rooms')], { width: 60, height: 40 });
  const { field } = Recipe.run(recipe);
  const csv = Export.csv(field).trim().split('\n');
  assert.equal(csv.length, 40);
  assert.equal(csv[0].split(',').length, 60);
  assert.equal(Export.text(field).split('\n').length, 41);
  const map = Export.athena(field);
  assert.match(map, /^dae: 1/);
  assert.match(map, /r0,entry/);
  assert.match(map, /,exit,/);
  const png = Export.png(field.w, field.h, Recipe.pixels(field, recipe.view), zlib.deflateSync);
  assert.deepEqual([...png.subarray(0, 4)], [137, 80, 78, 71]);
  assert.throws(() => Export.athena(new Field(4, 4)), /no rooms/);
});
