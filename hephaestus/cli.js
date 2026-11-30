#!/usr/bin/env node
// Hephaestus CLI. Same core as the page. Exit codes: 0 ok, 2 test found failing seeds, 1 error.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const DAE = require('./src/core/index.js');

const { Recipe, Stats, Export, Presets, Cli } = DAE;

const HELP = `hephaestus <command> [options]
  gen     <recipe> [--seed s --width n --height n --upTo n] -o out.png|.toon|.json|.csv|.txt
  test    <recipe> [--seeds 30 --from 1] [--json]   stats per seed, rules from the recipe
  presets [-o dir]                                  list presets, or write them as recipes
  stages                                            stage types and their parameters
  athena  <recipe> [--seed s] -o map.toon           rooms and links as an Athena map
<recipe> is a .heph.toon / .json file, or a preset id (see "presets").`;

//#region [ Loading ]
function loadRecipe(arg) {
  if(!arg) throw new Error('missing recipe file or preset id');
  if(!fs.existsSync(arg)) return Presets.get(arg);
  const text = fs.readFileSync(arg, 'utf8');
  return Recipe.parse(text);
}

/** Applies --seed / --width / --height on a recipe. */
function withOptions(recipe, args) {
  const out = { ...recipe };
  if(args.seed !== undefined) out.seed = String(args.seed);
  if(args.width !== undefined) out.width = Cli.number(args.width, '--width');
  if(args.height !== undefined) out.height = Cli.number(args.height, '--height');
  return Recipe.clean(out);
}

function write(file, data) {
  if(file) {
    fs.writeFileSync(file, data);
    return;
  }
  process.stdout.write(data);
}
//#endregion

//#region [ Commands ]
function gen(args) {
  const recipe = withOptions(loadRecipe(args._[0]), args);
  const upTo = args.upTo === undefined ? undefined : Cli.number(args.upTo, '--upTo');
  const { field } = Recipe.run(recipe, { upTo });
  const ext = path.extname(args.o ?? '.txt').toLowerCase();
  if(ext === '.png') {
    const rgba = Recipe.pixels(field, recipe.view);
    write(args.o, Export.png(field.w, field.h, rgba, zlib.deflateSync));
  }
  else if(ext === '.toon') write(args.o, Export.toon(field, recipe, recipe.seed));
  else if(ext === '.json') write(args.o, Export.json(field, recipe, recipe.seed));
  else if(ext === '.csv') write(args.o, Export.csv(field));
  else write(args.o, Export.text(field));
  const stats = Stats.of(field, recipe.view.floor);
  if(args.o) console.log(statsLine(recipe.seed, stats));
  return 0;
}

function statsLine(seed, s) {
  const open = (s.open * 100).toFixed(1);
  const largest = (s.largest * 100).toFixed(1);
  return `seed ${seed}: open ${open}%, ${s.regions} regions, largest ${largest}%, ${s.rooms} rooms`;
}

function test(args) {
  const recipe = loadRecipe(args._[0]);
  const count = args.seeds === undefined ? recipe.test.seeds : Cli.number(args.seeds, '--seeds');
  const from = args.from === undefined ? 1 : Cli.number(args.from, '--from');
  const result = Stats.test(recipe, { from, count });
  if(args.json) {
    console.log(JSON.stringify(result, null, 2));
  }
  else {
    printTest(result);
  }
  return result.summary.passed === result.summary.count ? 0 : 2;
}

function printTest({ rows, summary }) {
  const pct = v => (v * 100).toFixed(1).padStart(6);
  console.log('seed            open  regions  largest  rooms     ms  broken');
  for(const r of rows) {
    const cells = [
      r.seed.padEnd(14),
      pct(r.open),
      String(r.regions).padStart(8),
      pct(r.largest).padStart(8),
      String(r.rooms).padStart(6),
      r.ms.toFixed(0).padStart(6),
      r.broken.join(', '),
    ];
    console.log(cells.join(' '));
  }
  const open = summary.open;
  console.log(`\npassed ${summary.passed}/${summary.count}`);
  console.log(`open min ${pct(open.min)}%  mean ${pct(open.mean)}%  max ${pct(open.max)}%`);
  console.log(`regions mean ${summary.regions.mean.toFixed(1)}, ms mean ${summary.ms.mean.toFixed(1)}`);
}

function presets(args) {
  const list = Presets.list();
  if(!args.o) {
    for(const p of list) console.log(`${p.id.padEnd(26)} ${p.group.padEnd(12)} ${p.name}`);
    return 0;
  }
  fs.mkdirSync(args.o, { recursive: true });
  for(const p of list) {
    const file = path.join(args.o, `${p.id}.heph.toon`);
    fs.writeFileSync(file, Recipe.stringify(Presets.get(p.id)));
  }
  console.log(`${list.length} recipes written to ${args.o}`);
  return 0;
}

function stages() {
  const { sources, filters } = Recipe.types();
  for(const type of [...sources, ...filters]) {
    const kind = Recipe.kind(type);
    console.log(`${type} (${kind.group}): ${kind.label}`);
    for(const p of kind.params) {
      console.log(`  ${p.key.padEnd(14)} ${describe(p)}`);
    }
  }
  console.log(`\nsources also take blend (${Recipe.BLENDS.join(', ')}) and amount (0..1)`);
  return 0;
}

function describe(p) {
  const help = p.help ? `  ${p.help}` : '';
  if(p.type === 'num') return `${p.min}..${p.max}, default ${p.def}${help}`;
  if(p.type === 'pick') return `${p.options.map(o => o.value).join(' | ')}, default ${p.def}${help}`;
  return `${p.type}, default ${p.def}${help}`;
}

function athena(args) {
  const recipe = withOptions(loadRecipe(args._[0]), args);
  const { field } = Recipe.run(recipe);
  write(args.o, Export.athena(field));
  return 0;
}
//#endregion

const COMMANDS = { gen, test, presets, stages, athena };
process.exitCode = Cli.run('hephaestus', HELP, COMMANDS, process.argv.slice(2));
