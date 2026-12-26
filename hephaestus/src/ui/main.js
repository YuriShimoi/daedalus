/** Entry: top bar (files, presets, seed, size, history, export), view tabs, keys, drop and start-up. */
(DAE => {
  const { App, Recipe, Presets, Export, Dom, FileIO, Handoff, Menu, Icons } = DAE;

  const FILE_TYPES = [{ description: 'Hephaestus recipe', accept: { 'text/plain': ['.toon', '.json'] } }];

  class Main {
    static start() {
      Icons.mount();
      DAE.UI.ranges();
      Main.fileBar();
      Main.presets();
      Main.seedBar();
      Main.sizeBar();
      Main.historyBar();
      Main.exportButton();
      Main.views();
      DAE.Pipeline.init();
      DAE.Inspector.init();
      DAE.MapView.init();
      DAE.Seeds.init();
      DAE.TestView.init();
      DAE.Fold.watch(document.getElementById('inspector'), 'hephaestus');
      Main.phone();
      App.on(reason => Main.refresh(reason));
      Main.keys();
      Main.drop();
      Main.boot();
    }

    //#region [ Top bar ]
    static fileBar() {
      const $bar = document.getElementById('file-bar');
      $bar.append(
        Dom.button('file-circle-plus', '', 'New recipe', () => Main.newRecipe()),
        Dom.button('folder-open', '', 'Open (Ctrl+O)', () => Main.open()),
        Dom.button('floppy-disk', '', 'Save (Ctrl+S, Ctrl+Shift+S: save as)', () => Main.save(false)),
      );
    }

    static presets() {
      const $sel = document.getElementById('presets');
      $sel.append(new Option('Presets…', ''));
      const groups = {};
      for(const p of Presets.list()) {
        if(!groups[p.group]) {
          groups[p.group] = document.createElement('optgroup');
          groups[p.group].label = p.group;
          $sel.append(groups[p.group]);
        }
        groups[p.group].append(new Option(p.name, p.id));
      }
      $sel.onchange = async () => {
        if(!$sel.value) return;
        if(!await Main.confirmDiscard()) {
          $sel.value = '';
          return;
        }
        App.load(Presets.get($sel.value));
        Dom.toast(`Preset: ${App.recipe.name}`);
        $sel.value = '';
      };
    }

    static seedBar() {
      const $bar = document.getElementById('seed-bar');
      const $seed = document.createElement('input');
      $seed.id = 'seed';
      $seed.title = 'Seed (any text)';
      $seed.onchange = () => Main.setSeed($seed.value.trim() || 'forge');
      $bar.append(
        $seed,
        Dom.button('dice', '', 'Random seed', () => Main.setSeed(Main.randomSeed())),
        Dom.button('chevron-left', '', 'Previous seed', () => Main.stepSeed(-1)),
        Dom.button('chevron-right', '', 'Next seed', () => Main.stepSeed(1)),
      );
    }

    static randomSeed() {
      const words = ['ember', 'anvil', 'slag', 'bronze', 'tongs', 'bellows', 'ingot', 'quench', 'forge', 'hammer'];
      const rng = new DAE.Rng(Date.now());
      return `${rng.pick(words)}-${rng.int(100, 999)}`;
    }

    /** seed#n -> seed#(n+1); a seed without a counter gets #1. */
    static stepSeed(step) {
      const seed = String(App.recipe.seed);
      const match = seed.match(/^(.*)#(\d+)$/);
      if(!match) {
        Main.setSeed(`${seed}#1`);
        return;
      }
      const n = Math.max(0, Number(match[2]) + step);
      Main.setSeed(`${match[1]}#${n}`);
    }

    static setSeed(seed) {
      App.edit(recipe => {
        recipe.seed = seed;
      });
    }

    static sizeBar() {
      const $bar = document.getElementById('size-bar');
      const make = key => {
        const $in = document.createElement('input');
        Object.assign($in, { type: 'number', min: 8, max: 1024, step: 8, className: 'size' });
        $in.id = `size-${key}`;
        $in.title = key === 'width' ? 'Width (cells)' : 'Height (cells)';
        $in.onchange = () => {
          const n = Math.round(Math.min(1024, Math.max(8, Number($in.value) || 128)));
          App.edit(recipe => {
            recipe[key] = n;
          });
        };
        return $in;
      };
      $bar.append(make('width'), Dom.el('span', 'times', '×'), make('height'));
    }

    static historyBar() {
      const $bar = document.getElementById('history-bar');
      $bar.append(
        Dom.button('rotate-left', '', 'Undo (Ctrl+Z)', () => App.undo()),
        Dom.button('rotate-right', '', 'Redo (Ctrl+Y)', () => App.redo()),
      );
    }

    /** Phone layout: panels in the bottom bar, the less used controls behind the ellipsis. */
    static phone() {
      const [$new] = document.querySelectorAll('#file-bar button');
      const [, $redo] = document.querySelectorAll('#history-bar button');
      const [, $previous, $next] = document.querySelectorAll('#seed-bar button');
      $new.id = 'new-btn';
      $redo.id = 'redo-btn';
      $previous.id = 'seed-previous';
      $next.id = 'seed-next';
      DAE.Mobile.more('#new-btn, #redo-btn, #seed, #seed-previous, #seed-next, #size-bar, #export-btn, .file');
      DAE.Mobile.bar([
        { icon: 'layer-group', label: 'Pipeline', target: '#pipe' },
        { icon: 'sliders', label: 'Settings', target: '#side' },
      ]);
    }

    static exportButton() {
      const $btn = document.getElementById('export-btn');
      $btn.innerHTML = `${Icons.html('file-export')}<span>Export</span>`;
      $btn.onclick = () => {
        const box = $btn.getBoundingClientRect();
        Menu.show(box.left, box.bottom + 4, Main.exportRows());
      };
    }

    static exportRows() {
      const hasRooms = (App.result?.field.rooms.length ?? 0) > 0;
      return [
        'Image',
        ['image', 'PNG, 1 px per cell', () => Main.png(1)],
        ['image', 'PNG, 4 px per cell', () => Main.png(4)],
        '-',
        'Grid',
        ['code', 'TOON (values + rooms)', () => Main.grid('toon')],
        ['code', 'JSON', () => Main.grid('json')],
        ['table-cells', 'CSV', () => Main.grid('csv')],
        '-',
        'Athena',
        ['route', 'Open rooms in Athena', () => Main.athena(true), { disabled: !hasRooms }],
        ['download', 'Save rooms as Athena map', () => Main.athena(false), { disabled: !hasRooms }],
      ];
    }
    //#endregion

    //#region [ Views ]
    static views() {
      const $nav = document.getElementById('views');
      const tabs = [
        { id: 'map', icon: 'image', label: 'Map' },
        { id: 'seeds', icon: 'table-cells', label: 'Seeds' },
        { id: 'test', icon: 'flask', label: 'Test' },
      ];
      for(const tab of tabs) {
        const $b = Dom.button(tab.icon, tab.label, '', () => Main.showView(tab.id));
        $b.dataset.view = tab.id;
        $nav.append($b);
      }
      Main.showView('map');
    }

    static showView(id) {
      for(const $b of document.querySelectorAll('#views button')) {
        $b.classList.toggle('on', $b.dataset.view === id);
      }
      for(const $v of document.querySelectorAll('.view')) {
        $v.classList.toggle('on', $v.id === `view-${id}`);
      }
      DAE.Seeds.show(id === 'seeds');
      if(id === 'map') DAE.MapView.draw();
    }
    //#endregion

    /** Top bar values and chips after a change or a run. */
    static refresh(reason) {
      const recipe = App.recipe;
      const $seed = document.getElementById('seed');
      if(document.activeElement !== $seed) $seed.value = recipe.seed;
      document.getElementById('size-width').value = recipe.width;
      document.getElementById('size-height').value = recipe.height;
      document.getElementById('file-name').textContent = App.file.name;
      document.getElementById('file-state').textContent = App.dirty ? '●' : '';
      document.title = `${App.file.name} · Hephaestus`;
      if(reason === 'run') Main.chips();
    }

    static chips() {
      const $chips = document.getElementById('chips');
      $chips.textContent = '';
      const s = App.stats;
      const pct = v => `${(v * 100).toFixed(1)}%`;
      const broken = DAE.Stats.broken(s, App.recipe.test);
      const list = [
        { text: `${App.result.ms.toFixed(0)} ms`, cls: '' },
        { text: `open ${pct(s.open)}`, cls: '' },
        { text: `${s.regions} regions`, cls: s.regions === 1 ? 'good' : '' },
        { text: `largest ${pct(s.largest)}`, cls: '' },
      ];
      if(s.rooms) list.push({ text: `${s.rooms} rooms`, cls: '' });
      if(broken.length) list.push({ text: broken.join(', '), cls: 'bad' });
      for(const chip of list) {
        $chips.append(Dom.el('span', `chip ${chip.cls}`, chip.text));
      }
    }

    //#region [ Files ]
    static confirmDiscard() {
      if(!App.dirty) return true;
      return DAE.Ask.discard({
        name: App.file.name,
        isDirty: () => App.dirty,
        save: () => Main.save(false),
      });
    }

    static async newRecipe() {
      if(!await Main.confirmDiscard()) return;
      const recipe = Recipe.empty();
      recipe.stages = [Recipe.stage('noise')];
      App.load(recipe);
    }

    static async open() {
      if(!await Main.confirmDiscard()) return;
      const file = await FileIO.open({ types: FILE_TYPES, accept: '.toon,.json' });
      if(file) Main.openText(file.name, file.text, file.handle);
    }

    static openText(name, text, handle = null) {
      try {
        const recipe = Recipe.parse(text);
        App.load(recipe, { name, handle });
        Dom.toast(`Opened ${name}`);
      }
      catch(err) {
        Dom.toast(`Could not open ${name}: ${err.message}`, true);
      }
    }

    static async save(as) {
      const text = Recipe.stringify(App.recipe);
      const options = {
        name: App.file.name,
        types: FILE_TYPES,
        handle: App.file.handle,
        as,
        ask: true,
      };
      const handle = await FileIO.save(text, options);
      if(handle === undefined) return;
      if(handle) App.file = { name: handle.name, handle };
      App.dirty = false;
      App.emit('change');
      Dom.toast(`Saved ${App.file.name}`);
    }

    static baseName() {
      return App.file.name.replace(/\.heph\.toon$|\.toon$|\.json$/i, '');
    }

    static png(scale) {
      const field = App.result.field;
      const $src = Dom.fieldCanvas(field, App.recipe.view);
      const $out = document.createElement('canvas');
      $out.width = field.w * scale;
      $out.height = field.h * scale;
      const ctx = $out.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage($src, 0, 0, $out.width, $out.height);
      $out.toBlob(blob => FileIO.download(`${Main.baseName()}-${App.recipe.seed}.png`, blob));
    }

    static grid(format) {
      const field = App.result.field;
      const seed = App.recipe.seed;
      const makers = {
        toon: () => Export.toon(field, App.recipe, seed),
        json: () => Export.json(field, App.recipe, seed),
        csv: () => Export.csv(field),
      };
      const name = `${Main.baseName()}-map.${format}`;
      FileIO.download(name, new Blob([makers[format]()], { type: 'text/plain' }));
    }

    static athena(open) {
      const text = Export.athena(App.result.field);
      const name = `${Main.baseName()}-rooms.toon`;
      if(open) {
        Handoff.open('../athena/index.html', name, text);
        return;
      }
      FileIO.download(name, new Blob([text], { type: 'text/plain' }));
    }
    //#endregion

    //#region [ Keys and drop ]
    static keys() {
      addEventListener('keydown', e => {
        const typing = e.target.matches?.('input, select, textarea');
        const ctrl = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        if(ctrl && key === 's') {
          e.preventDefault();
          Main.save(e.shiftKey);
          return;
        }
        if(ctrl && key === 'o') {
          e.preventDefault();
          Main.open();
          return;
        }
        if(typing) return;
        if(ctrl && key === 'z') {
          e.preventDefault();
          App.undo();
        }
        if(ctrl && key === 'y') {
          e.preventDefault();
          App.redo();
        }
        if(e.key === 'Delete' && App.stage) DAE.Pipeline.remove(App.selected);
      });
      addEventListener('beforeunload', e => {
        if(App.dirty) e.preventDefault();
      });
    }

    static drop() {
      let depth = 0;
      addEventListener('dragenter', e => {
        e.preventDefault();
        depth++;
        document.body.classList.add('dragging');
      });
      addEventListener('dragleave', () => {
        depth--;
        if(depth <= 0) document.body.classList.remove('dragging');
      });
      addEventListener('dragover', e => e.preventDefault());
      addEventListener('drop', async e => {
        e.preventDefault();
        depth = 0;
        document.body.classList.remove('dragging');
        const file = e.dataTransfer.files[0];
        if(!file) return;
        if(!await Main.confirmDiscard()) return;
        Main.openText(file.name, await file.text());
      });
    }
    //#endregion

    /** Handoff file, else the last recipe, else the Perlin + Cellular + Drunken preset. */
    static async boot() {
      const handed = Handoff.take();
      if(handed) {
        Main.openText(handed.name, handed.text);
        return;
      }
      const last = await App.store.get('last');
      if(last?.recipe) {
        App.load(last.recipe, { name: last.name ?? 'untitled.heph.toon', handle: null });
        return;
      }
      App.load(Presets.get('perlin-cellular-drunken'));
    }
  }

  DAE.Main = Main;
  Main.start();
})(globalThis.DAE ??= {});
