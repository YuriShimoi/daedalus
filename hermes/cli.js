#!/usr/bin/env node
// Hermes CLI. Same core as the page. Exit codes: 0 ok, 2 errors found (validate), 1 bad input.
const fs = require('fs');
const DAE = require('./src/core/index.js');

const { Dialogs, Runner, DialogCheck, DialogExport, Cli } = DAE;

const HELP = `hermes <command> [options]
  validate <file> [--json]                    broken jumps, unknown names, unreachable, loops
  play     <file> [--dialog id] [--picks 1,2,1] [--json]   scripted play (1-based picks)
  export   <file> --to json|md|toon [-o out]   runtime JSON, Markdown script, or TOON again
  stats    <file> [--json]                     nodes per kind, words per speaker, loops, endings
<file> is a .hermes.toon file (.json opens too).`;

function load(file) {
  if(!file) throw new Error('missing dialog file');
  return Dialogs.parse(fs.readFileSync(file, 'utf8'));
}

function write(file, text) {
  if(file) {
    fs.writeFileSync(file, text);
    return;
  }
  process.stdout.write(text);
}

//#region [ Commands ]
function validate(args) {
  const doc = load(args._[0]);
  const issues = DialogCheck.run(doc);
  if(args.json) {
    console.log(JSON.stringify(issues, null, 2));
  }
  else if(!issues.length) {
    console.log('ok: no issues');
  }
  else {
    for(const i of issues) console.log(`${i.level.padEnd(5)} ${(i.id ?? '-').padEnd(10)} ${i.text}`);
  }
  const errors = issues.filter(i => i.level === 'error').length;
  return errors ? 2 : 0;
}

function play(args) {
  const doc = load(args._[0]);
  const dialogId = args.dialog ?? doc.dialogs[0]?.id;
  if(!dialogId) throw new Error('the file has no dialogs');
  const picks = parsePicks(args.picks);
  const result = Runner.script(doc, dialogId, picks);
  if(args.json) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }
  const names = new Map(doc.speakers.map(s => [s.id, s.name]));
  for(const entry of result.log) {
    const line = transcriptLine(entry, names);
    if(line) console.log(line);
  }
  if(result.options.length) {
    console.log('\nwaiting for a pick:');
    result.options.forEach((o, i) => console.log(`  ${i + 1}. ${o.text}`));
  }
  console.log(`\nvars: ${JSON.stringify(result.vars)}`);
  return 0;
}

function parsePicks(text) {
  if(text === undefined || text === true) return [];
  return String(text).split(',').map(p => Cli.number(p.trim(), '--picks'));
}

function transcriptLine(entry, names) {
  if(entry.type === 'line') {
    const who = entry.speaker ? `${names.get(entry.speaker) ?? entry.speaker}: ` : '';
    return `${who}${entry.text}`;
  }
  if(entry.type === 'choice') return `  > ${entry.text}`;
  if(entry.type === 'event') return `    [${entry.event}]`;
  if(entry.type === 'jump') return `    -> ${entry.to}`;
  if(entry.type === 'end') return `-- end${entry.text ? `: ${entry.text}` : ''} --`;
  if(entry.type === 'error' || entry.type === 'warn') return `!! ${entry.text}`;
  return '';
}

function exportFile(args) {
  const doc = load(args._[0]);
  const to = args.to ?? 'json';
  const makers = {
    json: () => DialogExport.json(doc),
    md: () => DialogExport.markdown(doc),
    toon: () => Dialogs.stringify(doc),
  };
  if(!makers[to]) throw new Error(`--to must be json, md or toon, got "${to}"`);
  write(args.o, makers[to]());
  return 0;
}

function stats(args) {
  const doc = load(args._[0]);
  const s = DialogExport.stats(doc);
  if(args.json) {
    console.log(JSON.stringify(s, null, 2));
    return 0;
  }
  console.log(`${s.dialogs} dialogs, ${s.nodes} nodes`);
  const kinds = Object.entries(s.kinds).map(([k, n]) => `${n} ${k}`).join(', ');
  console.log(`kinds: ${kinds}`);
  console.log(`loops: ${s.loops}, endings: ${s.endings}`);
  console.log('words:');
  for(const [who, n] of Object.entries(s.words)) console.log(`  ${who.padEnd(16)} ${n}`);
  return 0;
}
//#endregion

const COMMANDS = { validate, play, export: exportFile, stats };
process.exitCode = Cli.run('hermes', HELP, COMMANDS, process.argv.slice(2));
