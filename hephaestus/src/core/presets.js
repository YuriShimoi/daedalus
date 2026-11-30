/** Ready recipes: simpleworld's seven combos plus a few more generator ideas. */
DAE_CORE(DAE => {
  const { Recipe } = DAE;
  const S = Recipe.stage;

  /** A recipe from a name, view settings and stages. */
  function make(name, view, stages, test = {}) {
    const recipe = Recipe.empty();
    recipe.name = name;
    recipe.view = { ...recipe.view, ...view };
    recipe.test = { ...recipe.test, ...test };
    recipe.stages = stages;
    return recipe;
  }

  const gray = { mode: 'gray' };
  const bands = { mode: 'bands' };
  const binary = { mode: 'binary' };
  const loose = { connected: false, openMin: 0, openMax: 1 };

  const LIST = [
    {
      id: 'perlin', group: 'simpleworld',
      make: () => make('Perlin', gray, [S('noise', { kind: 'perlin', scale: 5 })], loose),
    },
    {
      id: 'cellular', group: 'simpleworld',
      make: () => make('Cellular', gray, [S('cellular')], loose),
    },
    {
      id: 'drunken', group: 'simpleworld',
      make: () => make('Drunken', binary, [S('walk')]),
    },
    {
      id: 'perlin-drunken', group: 'simpleworld',
      make: () => make('Perlin + Drunken', bands, [
        S('noise', { kind: 'perlin', scale: 5 }),
        S('walk', { blend: 'mask' }),
      ], loose),
    },
    {
      id: 'cellular-drunken', group: 'simpleworld',
      make: () => make('Cellular + Drunken', gray, [
        S('cellular'),
        S('walk', { blend: 'mask' }),
      ], loose),
    },
    {
      id: 'perlin-cellular', group: 'simpleworld',
      make: () => make('Perlin + Cellular', bands, [
        S('noise', { kind: 'perlin', scale: 5 }),
        S('cellular', { blend: 'add', amount: 0.6 }),
        S('normalize'),
      ], loose),
    },
    {
      id: 'perlin-cellular-drunken', group: 'simpleworld',
      make: () => make('Perlin + Cellular + Drunken', bands, [
        S('noise', { kind: 'perlin', scale: 5 }),
        S('cellular', { blend: 'add', amount: 0.6 }),
        S('normalize'),
        S('walk', { blend: 'mask' }),
      ], loose),
    },
    {
      id: 'islands', group: 'terrain',
      make: () => make('Islands', bands, [
        S('noise', { kind: 'fbm', scale: 3, octaves: 5 }),
        S('island', { inner: 0.3, curve: 1.2 }),
        S('normalize'),
      ], loose),
    },
    {
      id: 'continents', group: 'terrain',
      make: () => make('Warped continents', bands, [
        S('noise', { kind: 'warp', scale: 2.5, warp: 2, octaves: 5 }),
        S('island', { shape: 'square', inner: 0.55, curve: 2 }),
        S('normalize'),
      ], loose),
    },
    {
      id: 'mountains', group: 'terrain',
      make: () => make('Ridged mountains', bands, [
        S('noise', { kind: 'ridged', scale: 3, octaves: 6 }),
        S('noise', { kind: 'fbm', scale: 2, blend: 'multiply', amount: 0.5 }),
        S('normalize'),
      ], loose),
    },
    {
      id: 'crystals', group: 'terrain',
      make: () => make('Worley crystals', gray, [
        S('noise', { kind: 'worley', feature: 'edges', scale: 8 }),
        S('levels', { steps: 5 }),
      ], loose),
    },
    {
      id: 'caves', group: 'dungeon',
      make: () => make('Caves', binary, [
        S('cave'),
        S('cleanup', { minRegion: 30, minHole: 20 }),
        S('connect'),
      ], { openMin: 0.35, openMax: 0.8 }),
    },
    {
      id: 'dungeon', group: 'dungeon',
      make: () => make('Dungeon', binary, [
        S('rooms', { roomMin: 5, roomMax: 16 }),
      ], { openMin: 0.05, openMax: 0.6, minRooms: 6 }),
    },
    {
      id: 'ruins', group: 'dungeon',
      make: () => make('Overgrown ruins', binary, [
        S('rooms', { layout: 'scatter', rooms: 18, loops: 0.3 }),
        S('walk', { fill: 0.25, start: 'random', blend: 'max', smooth: 3 }),
        S('connect'),
      ], { openMin: 0.2, openMax: 0.6, minRooms: 6 }),
    },
  ];

  class Presets {
    static list() {
      return LIST.map(p => ({ id: p.id, group: p.group, name: p.make().name }));
    }

    static get(id) {
      const found = LIST.find(p => p.id === id);
      if(!found) throw new Error(`unknown preset "${id}"`);
      return Recipe.clean(found.make());
    }
  }

  DAE.Presets = Presets;
});
