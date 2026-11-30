/**
 * Page state: the recipe, its file, undo history, the selected stage and the last run.
 * Every change goes through App.edit, which records undo, marks the file dirty and reruns the recipe.
 */
(DAE => {
  const { Recipe, Stats, History, Store } = DAE;

  const MERGE_MS = 700;   // edits of the same control within this time share one undo step

  class App {
    static recipe = Recipe.empty();
    static file = { name: 'untitled.heph.toon', handle: null };
    static dirty = false;
    static history = new History(150);
    static selected = 0;
    static upToSelected = false;
    static result = null;
    static labels = null;
    static stats = null;
    static store = new Store('hephaestus');
    static #listeners = [];
    static #lastEdit = { key: null, time: 0 };
    static #queued = false;

    /** fn(reason) runs after every rerun ('run') and every change ('change'). */
    static on(fn) {
      App.#listeners.push(fn);
    }

    static emit(reason) {
      for(const fn of App.#listeners) fn(reason);
    }

    //#region [ Editing ]
    static snapshot() {
      return JSON.stringify({ recipe: App.recipe, selected: App.selected });
    }

    static restore(text) {
      const state = JSON.parse(text);
      App.recipe = Recipe.clean(state.recipe);
      App.selected = Math.min(state.selected, App.recipe.stages.length - 1);
    }

    /**
     * Changes the recipe. `key` names the control, so a slider drag is one undo step.
     * @param {(recipe) => void} fn
     */
    static edit(fn, key = null) {
      const now = Date.now();
      const sameKey = key !== null && key === App.#lastEdit.key;
      const merge = sameKey && now - App.#lastEdit.time < MERGE_MS;
      if(!merge) App.history.push(App.snapshot());
      App.#lastEdit = { key, time: now };
      fn(App.recipe);
      App.dirty = true;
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

    /** Replaces the whole recipe (new, open, preset). */
    static load(recipe, file = null) {
      App.recipe = Recipe.clean(recipe);
      App.selected = App.recipe.stages.length ? 0 : -1;
      App.history.clear();
      App.file = file ?? { name: `${App.slug(App.recipe.name)}.heph.toon`, handle: null };
      App.dirty = false;
      App.changed();
    }

    static slug(name) {
      const clean = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return clean || 'untitled';
    }

    static changed() {
      App.emit('change');
      App.schedule();
      App.store.later('last', () => ({ recipe: App.recipe, name: App.file.name }));
    }

    static select(index) {
      App.selected = index;
      App.emit('change');
      if(App.upToSelected) App.schedule();
    }

    static get stage() {
      return App.recipe.stages[App.selected] ?? null;
    }
    //#endregion

    //#region [ Running ]
    /** Reruns on the next frame (many edits in one frame run once). */
    static schedule() {
      if(App.#queued) return;
      App.#queued = true;
      requestAnimationFrame(() => {
        App.#queued = false;
        App.run();
      });
    }

    static run() {
      const upTo = App.upToSelected && App.selected >= 0 ? App.selected : undefined;
      App.result = Recipe.run(App.recipe, { previews: true, upTo });
      const field = App.result.field;
      const floor = App.recipe.view.floor;
      App.labels = field.regions(v => v >= floor).label;
      App.stats = Stats.of(field, floor);
      App.emit('run');
    }
    //#endregion
  }

  DAE.App = App;
})(globalThis.DAE ??= {});
