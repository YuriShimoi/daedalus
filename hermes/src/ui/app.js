/**
 * Page state: the dialog file, undo history, the open dialog, the selected node and the last check.
 * Every change goes through App.edit, which records undo, marks the file dirty and checks the file again.
 * `App.source` names the panel that made the change, so a panel can skip rebuilding under the user's typing.
 */
(DAE => {
  const { Dialogs, DialogCheck, History, Store } = DAE;

  const MERGE_MS = 900;   // typing in one field within this time is one undo step

  class App {
    static doc = Dialogs.empty();
    static file = { name: 'untitled.hermes.toon', handle: null };
    static dirty = false;
    static history = new History(200);
    static dialogId = 'main';
    static selected = null;
    static issues = [];
    static source = null;
    static folded = new Set();
    static store = new Store('hermes');
    static #listeners = [];
    static #lastEdit = { key: null, time: 0 };

    static on(fn) {
      App.#listeners.push(fn);
    }

    static emit(reason) {
      for(const fn of App.#listeners) fn(reason);
      App.source = null;
    }

    //#region [ Editing ]
    static snapshot() {
      const state = { doc: Dialogs.toDoc(App.doc), dialogId: App.dialogId, selected: App.selected };
      return JSON.stringify(state);
    }

    static restore(text) {
      const state = JSON.parse(text);
      App.doc = Dialogs.fromDoc(state.doc);
      App.dialogId = state.dialogId;
      App.selected = state.selected;
    }

    /**
     * Changes the doc.
     * @param {(doc) => void} fn
     * @param {string|null} key - same key in a row = one undo step (typing)
     * @param {string|null} source - the panel making the change
     */
    static edit(fn, key = null, source = null) {
      const now = Date.now();
      const sameKey = key !== null && key === App.#lastEdit.key;
      const merge = sameKey && now - App.#lastEdit.time < MERGE_MS;
      if(!merge) App.history.push(App.snapshot());
      App.#lastEdit = { key, time: now };
      fn(App.doc);
      App.dirty = true;
      App.source = source;
      App.changed();
    }

    static undo() {
      const back = App.history.undo(App.snapshot());
      if(!back) return;
      App.restore(back);
      App.dirty = true;
      App.changed();
    }

    static redo() {
      const next = App.history.redo(App.snapshot());
      if(!next) return;
      App.restore(next);
      App.dirty = true;
      App.changed();
    }

    static load(doc, file = null) {
      App.doc = doc;
      App.dialogId = doc.dialogs[0]?.id ?? null;
      App.selected = doc.dialogs[0]?.nodes[0]?.id ?? null;
      App.history.clear();
      App.folded.clear();
      App.file = file ?? { name: 'untitled.hermes.toon', handle: null };
      App.dirty = false;
      App.changed();
    }

    static changed() {
      App.check();
      App.emit('change');
      App.store.later('last', () => ({ doc: Dialogs.toDoc(App.doc), name: App.file.name }));
    }

    static check() {
      App.issues = DialogCheck.run(App.doc);
    }
    //#endregion

    //#region [ Selection ]
    static get dialog() {
      return App.doc.dialogs.find(d => d.id === App.dialogId) ?? null;
    }

    static get node() {
      if(!App.selected) return null;
      return Dialogs.find(App.doc, App.selected)?.node ?? null;
    }

    /** Selects a node, opening its dialog and unfolding its parents. */
    static select(id, source = null) {
      const at = Dialogs.find(App.doc, id);
      if(!at) return;
      App.selected = id;
      App.dialogId = at.dialog.id;
      let parent = at.parent;
      while(parent) {
        App.folded.delete(parent.id);
        parent = Dialogs.find(App.doc, parent.id).parent;
      }
      App.source = source;
      App.emit('select');
    }

    static openDialog(id) {
      App.dialogId = id;
      App.selected = App.dialog?.nodes[0]?.id ?? null;
      App.emit('select');
    }

    static issuesOf(id) {
      return App.issues.filter(i => i.id === id);
    }

    static speaker(id) {
      return App.doc.speakers.find(s => s.id === id) ?? null;
    }
    //#endregion
  }

  DAE.App = App;
})(globalThis.DAE ??= {});
