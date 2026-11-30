/**
 * Recipe: size, seed, view and an ordered list of stages. Running it gives the final field and, when
 * asked, a copy of the field after every stage (the pipeline previews).
 */
DAE_CORE(DAE => {
  const { Field, Param, Sources, Filters, Toon } = DAE;

  const BLENDS = ['replace', 'add', 'subtract', 'multiply', 'min', 'max', 'mask'];

  const SIZE_MIN = 8;
  const SIZE_MAX = 1024;

  const DEFAULT_BANDS = [
    { at: 0.3, color: '#1E3A5F', name: 'deep water' },
    { at: 0.42, color: '#2E5C8A', name: 'water' },
    { at: 0.48, color: '#D9C38C', name: 'sand' },
    { at: 0.65, color: '#5E9C4B', name: 'grass' },
    { at: 0.78, color: '#3B6B35', name: 'forest' },
    { at: 0.9, color: '#7A7166', name: 'rock' },
    { at: 1, color: '#EDEDED', name: 'snow' },
  ];

  const BINARY = { open: '#D8DEE9', wall: '#212121' };

  class Recipe {
    static BLENDS = BLENDS;
    static DEFAULT_BANDS = DEFAULT_BANDS;
    static BINARY = BINARY;

    /** Definition of a stage type (source or filter). */
    static kind(type) {
      if(Sources[type]) return { ...Sources[type], group: 'source' };
      if(Filters[type]) return { ...Filters[type], group: 'filter' };
      return null;
    }

    static types() {
      return {
        sources: Object.keys(Sources).filter(k => k !== 'helpers'),
        filters: Object.keys(Filters),
      };
    }

    //#region [ Making and cleaning ]
    static empty() {
      return {
        app: 'hephaestus',
        version: 1,
        name: 'untitled',
        seed: 'forge',
        width: 128,
        height: 128,
        view: Recipe.defaultView(),
        test: Recipe.defaultTest(),
        stages: [],
      };
    }

    static defaultView() {
      return { mode: 'gray', floor: 0.5, rooms: true, bands: DEFAULT_BANDS.map(b => ({ ...b })) };
    }

    static defaultTest() {
      return { seeds: 30, openMin: 0.3, openMax: 0.7, connected: true, minRooms: 0 };
    }

    /** A new stage of `type` with its defaults. The first source of a recipe replaces the field. */
    static stage(type, overrides = {}) {
      const kind = Recipe.kind(type);
      if(!kind) throw new Error(`unknown stage type "${type}"`);
      const base = { type, on: true };
      if(kind.group === 'source') {
        base.blend = 'replace';
        base.amount = 1;
      }
      return Recipe.cleanStage({ ...base, ...Param.defaults(kind.params), ...overrides });
    }

    /** Fills missing values with defaults and clamps the rest (input from files, CLI or sliders). */
    static cleanStage(stage) {
      const kind = Recipe.kind(stage.type);
      if(!kind) throw new Error(`unknown stage type "${stage.type}"`);
      const out = { type: stage.type, on: stage.on !== false && stage.on !== 'false' };
      if(stage.label) out.label = String(stage.label);
      if(kind.group === 'source') {
        out.blend = BLENDS.includes(stage.blend) ? stage.blend : 'replace';
        out.amount = Param.clean({ type: 'num', min: 0, max: 1, def: 1 }, stage.amount);
      }
      for(const p of kind.params) {
        out[p.key] = Param.clean(p, stage[p.key]);
      }
      return out;
    }

    static clean(doc) {
      const base = Recipe.empty();
      const size = v => Param.clean({ type: 'num', min: SIZE_MIN, max: SIZE_MAX, def: 128 }, v);
      const recipe = {
        ...base,
        name: doc.name ? String(doc.name) : base.name,
        seed: doc.seed === undefined ? base.seed : String(doc.seed),
        width: Math.round(size(doc.width)),
        height: Math.round(size(doc.height)),
        view: Recipe.#cleanView(doc.view ?? {}),
        test: { ...base.test, ...(doc.test ?? {}) },
        stages: (doc.stages ?? []).map(s => Recipe.cleanStage(s)),
      };
      return recipe;
    }

    static #cleanView(view) {
      const base = Recipe.defaultView();
      const modes = ['gray', 'bands', 'binary'];
      const bands = Array.isArray(view.bands) && view.bands.length ? view.bands : base.bands;
      return {
        mode: modes.includes(view.mode) ? view.mode : base.mode,
        floor: Param.clean({ type: 'num', min: 0, max: 1, def: 0.5 }, view.floor),
        rooms: view.rooms !== false && view.rooms !== 'false',
        bands: bands.map(b => Recipe.#cleanBand(b)).sort((a, b) => a.at - b.at),
      };
    }
    static #cleanBand(band) {
      const name = band.name ? String(band.name) : '';
      return { at: Number(band.at), color: String(band.color), name };
    }
    //#endregion

    //#region [ Files ]
    static parse(text) {
      const trimmed = text.trimStart();
      const doc = trimmed.startsWith('{') ? JSON.parse(text) : Toon.decode(text);
      return Recipe.clean(doc);
    }

    static stringify(recipe) {
      return Toon.encode(Recipe.clean(recipe));
    }
    //#endregion

    //#region [ Running ]
    /**
     * Runs the stages in order.
     * @param {object} recipe
     * @param {{ seed?, upTo?: number, previews?: boolean }} o - upTo: index of the last stage to run
     * @returns {{ field: Field, previews: Field[], times: number[], ms: number }}
     *          previews[i] is the field after stage i (null for stages that are off)
     */
    static run(recipe, o = {}) {
      const seed = o.seed ?? recipe.seed;
      const last = o.upTo ?? recipe.stages.length - 1;
      let field = new Field(recipe.width, recipe.height);
      const previews = [];
      const times = [];
      const started = Recipe.#now();
      for(let i = 0; i <= last && i < recipe.stages.length; i++) {
        const stage = recipe.stages[i];
        if(!stage.on) {
          previews.push(null);
          times.push(0);
          continue;
        }
        const t0 = Recipe.#now();
        field = Recipe.#runStage(field, stage, `${seed}:${i}:${stage.type}`);
        times.push(Recipe.#now() - t0);
        previews.push(o.previews ? field.clone() : null);
      }
      return { field, previews, times, ms: Recipe.#now() - started };
    }

    static #now() {
      return globalThis.performance ? performance.now() : Date.now();
    }

    static #runStage(field, stage, stageSeed) {
      const kind = Recipe.kind(stage.type);
      const ctx = {
        w: field.w,
        h: field.h,
        rng: new DAE.Rng(stageSeed),
        stageSeed,
        field,
        rooms: null,
        links: null,
      };
      if(kind.group === 'filter') {
        const out = field.clone();
        kind.run(out, ctx, stage);
        return out;
      }
      const layer = kind.run(ctx, stage);
      const out = field.withData(Recipe.blend(field.data, layer, stage.blend, stage.amount));
      if(ctx.rooms) {
        out.rooms = ctx.rooms;
        out.links = ctx.links;
      }
      return out;
    }

    /** Blends `layer` into `base` (both 0..1) with a mode and an amount (0..1). */
    static blend(base, layer, mode, amount) {
      const out = new Float32Array(base.length);
      for(let i = 0; i < out.length; i++) {
        out[i] = Recipe.#mix(base[i], layer[i], mode, amount);
      }
      return out;
    }

    static #mix(a, b, mode, amount) {
      const lerp = target => a + (target - a) * amount;
      let v = b;
      if(mode === 'replace') v = lerp(b);
      else if(mode === 'add') v = a + b * amount;
      else if(mode === 'subtract') v = a - b * amount;
      else if(mode === 'multiply') v = a * (1 - amount + b * amount);
      else if(mode === 'min') v = lerp(Math.min(a, b));
      else if(mode === 'max') v = lerp(Math.max(a, b));
      else if(mode === 'mask') v = b >= 0.5 ? a : lerp(0);
      return Math.min(1, Math.max(0, v));
    }
    //#endregion

    //#region [ Colors ]
    /** RGBA pixels of a field in the recipe's view. */
    static pixels(field, view) {
      const rgba = new Uint8ClampedArray(field.size * 4);
      const bands = view.bands.map(b => ({ at: b.at, rgb: Recipe.rgb(b.color) }));
      const open = Recipe.rgb(BINARY.open);
      const wall = Recipe.rgb(BINARY.wall);
      for(let i = 0; i < field.size; i++) {
        const v = field.data[i];
        let rgb = null;
        if(view.mode === 'binary') rgb = v >= view.floor ? open : wall;
        else if(view.mode === 'bands') rgb = Recipe.#band(bands, v);
        else rgb = Recipe.#gray(v);
        const o = i * 4;
        rgba[o] = rgb[0];
        rgba[o + 1] = rgb[1];
        rgba[o + 2] = rgb[2];
        rgba[o + 3] = 255;
      }
      return rgba;
    }

    static #gray(v) {
      const g = Math.round(v * 255);
      return [g, g, g];
    }

    static #band(bands, v) {
      for(const band of bands) {
        if(v <= band.at) return band.rgb;
      }
      return bands[bands.length - 1].rgb;
    }

    /** '#RRGGBB' -> [r, g, b]. */
    static rgb(hex) {
      const clean = String(hex).replace('#', '');
      const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
      const r = parseInt(full.slice(0, 2), 16);
      const g = parseInt(full.slice(2, 4), 16);
      const b = parseInt(full.slice(4, 6), 16);
      const channel = v => (Number.isNaN(v) ? 0 : v);
      return [channel(r), channel(g), channel(b)];
    }
    //#endregion
  }

  DAE.Recipe = Recipe;
});
