#!/usr/bin/env node
// Hestia CLI: make and edit boards, import Obsidian canvases and vaults, export to Obsidian / SVG.
// Same core as the page, so boards made here open there unchanged.
const fs = require('fs');
const path = require('path');
const DAE = require('./src/core/index.js');
const { Board, Obsidian, Draw, Toon } = DAE;
const Ops = require('./src/cli/ops.js');

const HELP = [
  'hestia <command> [options]',
  '  new      -o board.toon                       empty board',
  '  info     board.toon [--json]                 items by kind, groups, links, widgets, assets',
  '  list     board.toon                          one line per item: id, kind, box, text',
  '  edit     board.toon "<op>" ["<op>" ...] [-o out]   apply ops in order. Ops (see USAGE.md):',
  '             note add "# Title\\nbody" [x= y= w= h= color=]'
    + ' · text add "Act 1" [x= y= size= color=]',
  '             shape add <rect|ellipse|diamond|triangle|hexagon|parallelogram|star|cylinder|bubble>'
    + ' [x= y= w= h= text= color= fill= width=]',
  '             arrow|line add from=<id|x,y> to=<id|x,y> [mid=x,y curve=true color= width=]',
  '             link <a> <b> [label= color=] · unlink <a> <b>'
    + ' · group <id,id,..> [label= color=] · ungroup <id>',
  '             set <id> field=value ...'
    + ' (x y w h md text label name color border fill width size shape curve mid locked)',
  '             move <id,id> dx dy · remove <id,id> · view fit | view x= y= zoom=',
  '           (new items without x= y= go to the right of the board;'
    + ' colors: white gray pink purple cyan green yellow orange red dark none or #hex)',
  '  add      board.toon <file> [<file> ...] [--at x,y]'
    + '   images, Athena / Apollo .toon, audio (widgets), .md (note), .canvas (merged)',
  '  import   <file.canvas | vault folder> [--vault folder] -o board.toon    Obsidian -> Hestia',
  '  export   board.toon --to canvas|svg|json -o out'
    + '    canvas: images and widget files go to <out>-files/',
  '  render   board.toon -o board.svg [--ids 1,2]'
    + '   SVG picture (Athena maps drawn at their start, audio widgets as a box)',
  '  convert  board.toon --to json|toon [-o out]',
].join('\n');

//#region [ Arguments, files ]
const { parse } = DAE.Cli;

function load(file) {
  if(!file) throw new Error('missing board file');
  return Board.parse(fs.readFileSync(file, 'utf8'));
}

function save(file, b) {
  if(!file) throw new Error('missing -o out.toon');
  fs.writeFileSync(file, Board.stringify(b));
}

const unb64 = s => new Uint8Array(Buffer.from(s, 'base64'));

/** Vault reader: vault-relative path, else any file with that name (Obsidian resolves by name). */
function vaultReader(root) {
  const index = new Map();
  const walk = dir => {
    for(const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if(e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(dir, e.name);
      if(e.isDirectory()) walk(p);
      else if(!index.has(e.name.toLowerCase())) index.set(e.name.toLowerCase(), p);
    }
  };
  walk(root);
  return rel => {
    const direct = path.join(root, rel);
    const isDirect = fs.existsSync(direct) && fs.statSync(direct).isFile();
    const baseName = path.basename(String(rel)).toLowerCase();
    const mdName = (path.basename(String(rel)) + '.md').toLowerCase();
    const byName = index.get(baseName) ?? index.get(mdName);
    const p = isDirect ? direct : byName;
    return p ? new Uint8Array(fs.readFileSync(p)) : null;
  };
}

/** The vault a canvas lives in: the nearest folder above it with .obsidian, else its own folder. */
function vaultOf(file) {
  let dir = path.dirname(path.resolve(file));
  for(let d = dir; ; d = path.dirname(d)) {
    if(fs.existsSync(path.join(d, '.obsidian'))) return d;
    if(path.dirname(d) === d) return dir;
  }
}

function athenaSvg(b, it, w, h) {
  try {
    require('../athena/src/core/index.js');
    const a = Board.asset(b, it.asset);
    const model = DAE.Model.parse(Buffer.from(a.data, 'base64').toString('utf8'));
    const svg = DAE.Svg.render(model, { standalone: true });
    const viewBox = /viewBox="[^"]+"/.exec(svg)[0];
    const inner = svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');
    return `<svg x="0" y="30" width="${w}" height="${h - 30}" ${viewBox}>${inner}</svg>`;
  } catch { return ''; }
}
/** Hephaestus: the recipe's map as an embedded PNG under the title bar. */
function hephaestusSvg(b, it, w, h) {
  try {
    require('../hephaestus/src/core/index.js');
    const zlib = require('zlib');
    const text = Buffer.from(Board.asset(b, it.asset).data, 'base64').toString('utf8');
    const recipe = DAE.Recipe.parse(text);
    const { field } = DAE.Recipe.run(recipe);
    const pixels = DAE.Recipe.pixels(field, recipe.view);
    const pngBytes = DAE.Export.png(field.w, field.h, pixels, zlib.deflateSync);
    const png = Buffer.from(pngBytes).toString('base64');
    const areaH = h - 30;
    const scale = Math.min(w / field.w, areaH / field.h);
    const iw = field.w * scale;
    const ih = field.h * scale;
    const x = (w - iw) / 2;
    const y = 30 + (areaH - ih) / 2;
    return `<image x="${x}" y="${y}" width="${iw}" height="${ih}" href="data:image/png;base64,${png}" style="image-rendering:pixelated"/>`;
  }
  catch {
    return '';
  }
}

/** Hermes: the first dialog played up to its first menu, as text lines. */
function hermesSvg(b, it, w, h) {
  try {
    require('../hermes/src/core/index.js');
    const text = Buffer.from(Board.asset(b, it.asset).data, 'base64').toString('utf8');
    const doc = DAE.Dialogs.parse(text);
    const result = DAE.Runner.script(doc, doc.dialogs[0].id);
    const names = new Map(doc.speakers.map(s => [s.id, s.name]));
    const lines = result.log.filter(e => e.type === 'line').map(e => {
      const who = names.get(e.speaker) ?? e.speaker;
      return who ? `${who}: ${e.text}` : e.text;
    });
    result.options.forEach((c, k) => lines.push(`${k + 1}. ${c.text}`));
    const room = Math.max(1, Math.floor((h - 44) / 18));
    return Draw.text(lines.slice(0, room), 10, 50, 12, '#FFFFFF');
  }
  catch {
    return '';
  }
}

function widgetSvg(b, it, w, h) {
  if(it.tool === 'athena') return athenaSvg(b, it, w, h);
  if(it.tool === 'hephaestus') return hephaestusSvg(b, it, w, h);
  if(it.tool === 'hermes') return hermesSvg(b, it, w, h);
  return '';
}
//#endregion

//#region [ Commands ]
const commands = {
  new(args) {
    save(args.o, Board.create());
    console.log(`${args.o}: empty board`);
    return 0;
  },

  info(args) {
    const b = load(args._[0]);
    const kinds = {};
    for(const it of b.items) kinds[it.kind] = (kinds[it.kind] ?? 0) + 1;
    const data = {
      items: b.items.length,
      kinds,
      links: b.edges.length,
      groups: b.items
        .filter(i => i.kind === 'group')
        .map(g => ({ id: g.id, label: g.label, members: g.items ?? [] })),
      widgets: b.items
        .filter(i => i.kind === 'widget')
        .map(w => ({ id: w.id, tool: w.tool, file: w.name })),
      assets: b.assets.map(a => ({
        id: a.id,
        name: a.name,
        mime: a.mime,
        kb: Math.round(a.data.length * 3 / 4 / 1024),
      })),
      box: Board.bounds(b.items),
    };
    if(args.json) console.log(JSON.stringify(data, null, 2));
    else {
      const kindList = Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ') || 'none';
      console.log(`${data.items} items (${kindList}) · ${data.links} links · ${b.assets.length} assets`);
      for(const g of data.groups) console.log(`  group ${g.id} "${g.label}": ${g.members.join(', ')}`);
      for(const w of data.widgets) console.log(`  widget ${w.id}: ${w.tool} · ${w.file}`);
      for(const a of data.assets) console.log(`  asset ${a.id}: ${a.name} (${a.mime}, ${a.kb} KB)`);
    }
    return 0;
  },

  list(args) {
    const b = load(args._[0]);
    for(const it of Board.ordered(b)) {
      const label = it.md ?? it.text ?? it.label ?? it.name ?? it.shape ?? '';
      const txt = label.replace(/\s+/g, ' ').slice(0, 50);
      let extra = '';
      if(Board.isLine(it)) extra = ` ${it.from ?? '·'}→${it.to ?? '·'}`;
      else if(it.kind === 'group') extra = ` [${(it.items ?? []).join(',')}]`;
      const id = String(it.id).padStart(4);
      const kind = it.kind.padEnd(7);
      const box = [it.x, it.y, it.w, it.h].map(Math.round).join(',').padEnd(22);
      console.log(`${id} ${kind} ${box}${extra} ${txt}`);
    }
    for(const e of b.edges) console.log(`  link ${e.id}: ${e.from} → ${e.to}${e.label ? ` "${e.label}"` : ''}`);
    return 0;
  },

  edit(args) {
    const file = args._[0];
    const b = load(file);
    const ops = args._.slice(1);
    if(!ops.length) throw new Error('no ops given');
    for(const msg of Ops.apply(b, ops)) console.log(`  ${msg}`);
    save(args.o ?? file, b);
    console.log(`${args.o ?? file}: ${ops.length} op(s) applied`);
    return 0;
  },

  add(args) {
    const file = args._[0];
    const b = load(file);
    const list = args._.slice(1);
    if(!list.length) throw new Error('no files given');
    let x = 0;
    let y = 0;
    if(args.at) {
      [x, y] = String(args.at).split(',').map(Number);
    }
    else {
      const a = Board.bounds(b.items);
      if(a) [x, y] = [a.x + a.w + 60, a.y];
    }
    for(const f of list) {
      const name = path.basename(f);
      const bytes = new Uint8Array(fs.readFileSync(f));
      const mime = Obsidian.mime(name);
      let made = [];
      if(/\.canvas$/i.test(name)) {
        const canvasText = Buffer.from(bytes).toString('utf8');
        const src = Obsidian.fromCanvas(canvasText, { read: vaultReader(vaultOf(f)) });
        const box = Board.bounds(src.items);
        if(box) made = Board.merge(b, src, x - box.x, y - box.y);
      }
      else if(/\.md$/i.test(name)) {
        const mdText = Buffer.from(bytes).toString('utf8');
        const read = vaultReader(path.dirname(path.resolve(f)));
        const it = Board.item(b, 'note', {
          x,
          y,
          w: 300,
          h: 220,
          md: Obsidian.md(mdText, b, read),
        });
        if(!/^\s*# /.test(it.md)) it.md = `# ${name.replace(/\.md$/i, '')}\n\n${it.md}`;
        b.items.push(it);
        made = [it.id];
      }
      else if(mime.startsWith('image/')) {
        const a = Board.addAsset(b, { name, mime, data: Obsidian.b64(bytes) });
        const it = Board.item(b, 'image', { x, y, w: 320, h: 240, asset: a.id, name });
        b.items.push(it);
        made = [it.id];
      }
      else {
        const isText = /\.(toon|json)$/i.test(name);
        const text = isText ? Buffer.from(bytes).toString('utf8') : null;
        const kind = Board.widgetKind(name, mime, text);
        if(!Board.WIDGET_TOOLS.includes(kind)) {
          throw new Error(
            `${name}: not an image, .md, .canvas, Athena map, Apollo project or audio, `
            + 'Hephaestus recipe or Hermes dialog'
          );
        }
        const assetMime = isText ? 'text/toon' : mime;
        const a = Board.addAsset(b, { name, mime: assetMime, data: Obsidian.b64(bytes) });
        const apolloSize = kind === 'apollo' ? { h: 140, fit: true } : {};
        const hermesSize = kind === 'hermes' ? { w: 340, h: 420 } : {};
        const it = Board.item(b, 'widget', {
          x,
          y,
          tool: kind,
          asset: a.id,
          name,
          audio: null,
          ...apolloSize,
          ...hermesSize,
        });
        b.items.push(it);
        made = [it.id];
      }
      Board.bind(b);
      const box = Board.bounds(made.map(id => Board.find(b, id)));
      console.log(`  ${name} -> ${made.join(', ')}`);
      if(box) x = box.x + box.w + 60;
    }
    save(args.o ?? file, b);
    return 0;
  },

  import(args) {
    const src = args._[0];
    if(!src) throw new Error('import <file.canvas | vault folder> -o board.toon');
    let b;
    if(fs.statSync(src).isDirectory()) {
      const notes = [];
      const root = path.resolve(src);
      const walk = dir => {
        for(const e of fs.readdirSync(dir, { withFileTypes: true })) {
          if(e.name.startsWith('.')) continue;
          const p = path.join(dir, e.name);
          if(e.isDirectory()) walk(p);
          else if(/\.md$/i.test(e.name)) {
            const rel = path.relative(root, p).split(path.sep).join('/');
            notes.push({ path: rel, text: fs.readFileSync(p, 'utf8') });
          }
        }
      };
      walk(root);
      if(!notes.length) throw new Error(`no .md notes in ${src}`);
      b = Obsidian.fromVault(notes, { read: vaultReader(root), name: path.basename(root) });
      const folders = b.items.filter(i => i.kind === 'group').length;
      console.log(`${args.o}: vault, ${notes.length} notes, ${b.edges.length} links, ${folders} folders`);
    }
    else {
      const vaultDir = args.vault ? path.resolve(args.vault) : vaultOf(src);
      b = Obsidian.fromCanvas(fs.readFileSync(src, 'utf8'), { read: vaultReader(vaultDir) });
      const kinds = {};
      for(const it of b.items) kinds[it.kind] = (kinds[it.kind] ?? 0) + 1;
      const kindList = Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ');
      console.log(`${args.o}: canvas, ${kindList}, ${b.edges.length} links`);
    }
    save(args.o, b);
    return 0;
  },

  export(args) {
    const b = load(args._[0]);
    const out = args.o;
    if(!out) throw new Error('missing -o out');
    if(args.to === 'canvas') {
      const dir = path.basename(out).replace(/\.canvas$/i, '') + '-files';
      const r = Obsidian.toCanvas(b, { dir, unb64 });
      fs.writeFileSync(out, JSON.stringify(r.canvas, null, '\t'));
      for(const f of r.files) {
        const p = path.join(path.dirname(path.resolve(out)), f.path);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, f.bytes);
      }
      const skipped = r.skipped ? ` (${r.skipped} free strokes / lines left out)` : '';
      const counts = `${r.canvas.nodes.length} nodes, ${r.canvas.edges.length} edges`;
      console.log(`${out}: ${counts}, ${r.files.length} files in ${dir}/${skipped}`);
    }
    else if(args.to === 'svg') return commands.render({ ...args, _: [args._[0]] });
    else if(args.to === 'json') {
      fs.writeFileSync(out, JSON.stringify(b, null, 2));
      console.log(`${out}: json`);
    }
    else throw new Error('--to canvas|svg|json');
    return 0;
  },

  render(args) {
    const b = load(args._[0]);
    if(!args.o) throw new Error('missing -o board.svg');
    const found = id => Board.find(b, Number(id));
    const items = args.ids ? String(args.ids).split(',').map(found).filter(Boolean) : b.items;
    const svg = Draw.board(b, items, { widget: (it, w, h) => widgetSvg(b, it, w, h) });
    fs.writeFileSync(args.o, svg);
    console.log(`${args.o}: ${items.length} items, ${/width="(\d+)" height="(\d+)"/.exec(svg).slice(1).join('x')}`);
    return 0;
  },

  convert(args) {
    const b = load(args._[0]);
    if(!['json', 'toon'].includes(args.to)) throw new Error('--to json|toon');
    const text = args.to === 'json' ? JSON.stringify(b, null, 2) : Board.stringify(b);
    if(args.o) {
      fs.writeFileSync(args.o, text);
      console.log(`${args.o}: ${args.to}`);
    }
    else console.log(text);
    return 0;
  },
};
//#endregion

function main(argv) {
  return DAE.Cli.run('hestia', HELP, commands, argv);
}

if(require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { main, parse };
