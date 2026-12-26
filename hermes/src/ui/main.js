/** Entry: top bar (files, history, view switch, issues, export), keys, drop and start-up. */
(DAE => {
  const { App, Dialogs, DialogExport, Dom, FileIO, Handoff, Menu, Icons } = DAE;

  const FILE_TYPES = [{ description: 'Hermes dialogs', accept: { 'text/plain': ['.toon', '.json'] } }];
  const VIEWS = [
    { id: 'tree', label: 'Tree' },
    { id: 'split', label: 'Split' },
    { id: 'graph', label: 'Graph' },
  ];

  class Main {
    static start() {
      Icons.mount();
      Main.fileBar();
      Main.historyBar();
      Main.viewSwitch();
      Main.exportButton();
      DAE.Rail.init();
      DAE.Tree.init();
      DAE.Graph.init();
      DAE.Inspector.init();
      DAE.Fold.watch(document.getElementById('side-pane'), 'hermes');
      DAE.Fold.watch(document.getElementById('rail'), 'hermes-rail');
      Main.phone();
      App.on(() => Main.refresh());
      document.getElementById('issues-chip').onclick = () => DAE.Inspector.show('issues');
      Main.keys();
      Main.drop();
      Main.boot();
    }

    //#region [ Top bar ]
    static fileBar() {
      const $bar = document.getElementById('file-bar');
      $bar.append(
        Dom.button('file-circle-plus', '', 'New file', () => Main.newFile()),
        Dom.button('folder-open', '', 'Open (Ctrl+O)', () => Main.open()),
        Dom.button('floppy-disk', '', 'Save (Ctrl+S, Ctrl+Shift+S: save as)', () => Main.save(false)),
      );
    }

    static historyBar() {
      const $bar = document.getElementById('history-bar');
      $bar.append(
        Dom.button('rotate-left', '', 'Undo (Ctrl+Z)', () => App.undo()),
        Dom.button('rotate-right', '', 'Redo (Ctrl+Y)', () => App.redo()),
      );
    }

    static viewSwitch() {
      const $seg = document.getElementById('view-switch');
      for(const view of VIEWS) {
        const $b = Dom.el('button', '', view.label);
        $b.dataset.view = view.id;
        $b.onclick = () => Main.setView(view.id);
        $seg.append($b);
      }
      Main.setView(DAE.Mobile.on ? 'tree' : 'split');
    }

    /** Phone layout: panels in the bottom bar, the less used buttons behind the ellipsis. */
    static phone() {
      const [$new] = document.querySelectorAll('#file-bar button');
      const [, $redo] = document.querySelectorAll('#history-bar button');
      $new.id = 'new-btn';
      $redo.id = 'redo-btn';
      DAE.Mobile.more('#new-btn, #redo-btn, #issues-chip, #export-btn, .file');
      DAE.Mobile.bar([
        { icon: 'comments', label: 'Dialogs', target: '#rail' },
        { icon: 'pen', label: 'Node', target: '#side' },
      ]);
    }

    static setView(id) {
      const $center = document.getElementById('center');
      $center.classList.toggle('tree-only', id === 'tree');
      $center.classList.toggle('graph-only', id === 'graph');
      for(const $b of document.querySelectorAll('#view-switch button')) {
        $b.classList.toggle('on', $b.dataset.view === id);
      }
    }

    static exportButton() {
      const $btn = document.getElementById('export-btn');
      $btn.innerHTML = `${Icons.html('file-export')}<span>Export</span>`;
      $btn.onclick = () => {
        const box = $btn.getBoundingClientRect();
        Menu.show(box.left, box.bottom + 4, [
          ['code', 'Runtime JSON (for a game)', () => Main.download('json')],
          ['scroll', 'Markdown script', () => Main.download('md')],
          ['floppy-disk', 'TOON copy', () => Main.download('toon')],
        ]);
      };
    }

    static refresh() {
      document.getElementById('file-name').textContent = App.file.name;
      document.getElementById('file-state').textContent = App.dirty ? '●' : '';
      document.title = `${App.file.name} · Hermes`;
      const $chip = document.getElementById('issues-chip');
      const errors = App.issues.filter(i => i.level === 'error').length;
      const warns = App.issues.length - errors;
      $chip.classList.remove('good', 'warn', 'bad');
      if(errors) $chip.classList.add('bad');
      else if(warns) $chip.classList.add('warn');
      else $chip.classList.add('good');
      const text = App.issues.length ? `${errors} errors · ${warns} warnings` : 'no issues';
      $chip.innerHTML = `${Icons.html('triangle-exclamation')}<span>${text}</span>`;
    }
    //#endregion

    //#region [ Files ]
    static confirmDiscard() {
      if(!App.dirty) return true;
      return DAE.Ask.discard({
        name: App.file.name,
        isDirty: () => App.dirty,
        save: () => Main.save(false),
      });
    }

    static async newFile() {
      if(!await Main.confirmDiscard()) return;
      App.load(Dialogs.empty());
    }

    static async open() {
      if(!await Main.confirmDiscard()) return;
      const file = await FileIO.open({ types: FILE_TYPES, accept: '.toon,.json' });
      if(file) Main.openText(file.name, file.text, file.handle);
    }

    static openText(name, text, handle = null) {
      try {
        App.load(Dialogs.parse(text), { name, handle });
        Dom.toast(`Opened ${name}`);
      }
      catch(err) {
        Dom.toast(`Could not open ${name}: ${err.message}`, true);
      }
    }

    static async save(as) {
      const text = Dialogs.stringify(App.doc);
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

    static download(format) {
      const base = App.file.name.replace(/\.hermes\.toon$|\.toon$|\.json$/i, '');
      const makers = {
        json: () => DialogExport.json(App.doc),
        md: () => DialogExport.markdown(App.doc),
        toon: () => Dialogs.stringify(App.doc),
      };
      const ext = { json: 'dialogs.json', md: 'md', toon: 'hermes.toon' };
      const blob = new Blob([makers[format]()], { type: 'text/plain' });
      FileIO.download(`${base}.${ext[format]}`, blob);
    }
    //#endregion

    //#region [ Keys and drop ]
    static keys() {
      addEventListener('keydown', e => {
        const ctrl = e.ctrlKey || e.metaKey;
        const key = e.key.toLowerCase();
        const typing = e.target.matches?.('input, select, textarea');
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
        if(DAE.Play.key(e)) return;
        if(ctrl && key === 'z') {
          e.preventDefault();
          App.undo();
        }
        if(ctrl && key === 'y') {
          e.preventDefault();
          App.redo();
        }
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
        if(!file || !await Main.confirmDiscard()) return;
        Main.openText(file.name, await file.text());
      });
    }
    //#endregion

    /** Handoff file, else the last file, else a new one. */
    static async boot() {
      const handed = Handoff.take();
      if(handed) {
        Main.openText(handed.name, handed.text);
        return;
      }
      const last = await App.store.get('last');
      if(last?.doc) {
        const file = { name: last.name ?? 'untitled.hermes.toon', handle: null };
        App.load(Dialogs.fromDoc(last.doc), file);
        return;
      }
      App.load(Dialogs.empty());
    }
  }

  DAE.Main = Main;
  Main.start();
})(globalThis.DAE ??= {});
