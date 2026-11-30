/**
 * Source stages: each draws a new layer (Float32Array, 0..1, 1 = open / high) that the recipe blends into
 * the field. Noise, simpleworld's cellular dissemination, cave automaton, drunken walk, rooms + corridors.
 */
DAE_CORE(DAE => {
  const { Param, Noise } = DAE;
  const opts = Param.options;

  const NEIGHBORS8 = [
    { x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 },
    { x: -1, y: 0 }, { x: 1, y: 0 },
    { x: -1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 1 },
  ];

  const STEPS4 = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  const clamp01 = v => Math.min(1, Math.max(0, v));

  /** Stretches a layer to the full 0..1 range. */
  function stretch(layer) {
    let min = Infinity;
    let max = -Infinity;
    for(const v of layer) {
      if(v < min) min = v;
      if(v > max) max = v;
    }
    const span = max - min;
    if(span <= 0) return layer;
    for(let i = 0; i < layer.length; i++) {
      layer[i] = (layer[i] - min) / span;
    }
    return layer;
  }

  /**
   * Majority smoothing for two-value layers: a cell turns open when open cells are at least half of
   * its 3 x 3 block (itself included, cells off the grid not counted). `growOnly` never closes a cell.
   */
  function smoothOpen(layer, w, h, passes, growOnly) {
    let src = layer;
    for(let pass = 0; pass < passes; pass++) {
      const out = new Float32Array(src);
      for(let y = 0; y < h; y++) {
        for(let x = 0; x < w; x++) {
          const count = blockCount(src, w, h, x, y);
          const i = y * w + x;
          const open = count.open * 2 >= count.total;
          if(open && src[i] <= 0) out[i] = 1;
          if(!open && !growOnly) out[i] = 0;
        }
      }
      src = out;
    }
    return src;
  }

  function blockCount(src, w, h, x, y) {
    let open = 0;
    let total = 0;
    for(let dy = -1; dy <= 1; dy++) {
      for(let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        total++;
        if(src[ny * w + nx] > 0) open++;
      }
    }
    return { open, total };
  }

  //#region [ Noise ]
  const FRACTAL = ['fbm', 'ridged', 'turbulence', 'warp'];
  const SAMPLED = ['perlin', ...FRACTAL, 'worley'];

  const noiseParams = [
    Param.pick({
      key: 'kind', label: 'Kind', def: 'perlin',
      options: opts(['perlin:Perlin', 'fbm:fBm', 'ridged:Ridged', 'turbulence:Turbulence', 'warp:Domain warp',
        'worley:Worley', 'white:White', 'gradient:Gradient']),
    }),
    Param.pick({
      key: 'feature', label: 'Feature', def: 'f1', options: opts(['f1:F1 (cells)', 'f2:F2', 'edges:F2 - F1 (edges)']),
      help: 'Which Worley distance becomes the value', when: p => p.kind === 'worley',
    }),
    Param.pick({
      key: 'shape', label: 'Shape', def: 'radial', options: opts(['radial:Radial', 'linear:Linear']),
      when: p => p.kind === 'gradient',
    }),
    Param.num({
      key: 'scale', label: 'Scale', min: 0.5, max: 40, step: 0.5, def: 5,
      help: 'Waves across the map (the simpleworld frequency)', when: p => SAMPLED.includes(p.kind),
    }),
    Param.num({
      key: 'octaves', label: 'Octaves', min: 1, max: 8, def: 4,
      help: 'Layers of detail', when: p => FRACTAL.includes(p.kind),
    }),
    Param.num({
      key: 'lacunarity', label: 'Lacunarity', min: 1.2, max: 4, step: 0.1, def: 2,
      help: 'Frequency step between octaves', when: p => FRACTAL.includes(p.kind),
    }),
    Param.num({
      key: 'gain', label: 'Gain', min: 0.1, max: 0.9, step: 0.05, def: 0.5,
      help: 'Amplitude step between octaves', when: p => FRACTAL.includes(p.kind),
    }),
    Param.num({
      key: 'warp', label: 'Warp', min: 0, max: 5, step: 0.1, def: 1.5,
      help: 'How far the domain is pushed', when: p => p.kind === 'warp',
    }),
    Param.num({
      key: 'angle', label: 'Angle', min: 0, max: 360, step: 5, def: 0,
      when: p => p.kind === 'gradient' && p.shape === 'linear',
    }),
    Param.num({
      key: 'offsetX', label: 'Offset X', min: -50, max: 50, step: 0.5, def: 0,
      when: p => SAMPLED.includes(p.kind),
    }),
    Param.num({
      key: 'offsetY', label: 'Offset Y', min: -50, max: 50, step: 0.5, def: 0,
      when: p => SAMPLED.includes(p.kind),
    }),
    Param.flag({
      key: 'stretch', label: 'Stretch to 0..1',
      def: true,
      help: 'Spread the values over the full range',
    }),
  ];

  function noiseValue(noise, p, nx, ny) {
    if(p.kind === 'perlin') return noise.perlin(nx, ny) * 0.5 + 0.5;
    if(p.kind === 'fbm') return noise.fbm(nx, ny, p.octaves, p.lacunarity, p.gain) * 0.5 + 0.5;
    if(p.kind === 'ridged') return noise.ridged(nx, ny, p.octaves, p.lacunarity, p.gain);
    if(p.kind === 'turbulence') return noise.turbulence(nx, ny, p.octaves, p.lacunarity, p.gain);
    if(p.kind === 'warp') {
      const warped = noise.warp(nx, ny, p.warp, p.octaves, p.lacunarity, p.gain);
      return warped * 0.5 + 0.5;
    }
    const d = noise.worley(nx, ny);
    if(p.feature === 'f2') return clamp01(d.f2 / 1.4);
    if(p.feature === 'edges') return clamp01((d.f2 - d.f1) / 0.8);
    return clamp01(d.f1);
  }

  function gradientValue(p, x, y, w, h) {
    const u = x / Math.max(1, w - 1) - 0.5;
    const v = y / Math.max(1, h - 1) - 0.5;
    if(p.shape === 'radial') {
      const corner = Math.SQRT1_2;
      return 1 - Math.hypot(u, v) / corner;
    }
    const a = p.angle * Math.PI / 180;
    const along = u * Math.cos(a) + v * Math.sin(a);
    return along / Math.SQRT2 + 0.5;
  }

  function runNoise(ctx, p) {
    const { w, h, rng } = ctx;
    const layer = new Float32Array(w * h);
    const noise = new Noise(ctx.stageSeed);
    const span = Math.max(w, h);
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const i = y * w + x;
        if(p.kind === 'white') {
          layer[i] = rng.next();
          continue;
        }
        if(p.kind === 'gradient') {
          layer[i] = gradientValue(p, x, y, w, h);
          continue;
        }
        const nx = x / span * p.scale + p.offsetX;
        const ny = y / span * p.scale + p.offsetY;
        layer[i] = noiseValue(noise, p, nx, ny);
      }
    }
    if(p.stretch) stretch(layer);
    return layer;
  }
  //#endregion

  //#region [ Cellular (simpleworld) ]
  const cellularParams = [
    Param.num({
      key: 'drop', label: 'Initial drop',
      min: 0.01, max: 0.99, step: 0.01, def: 0.04,
      help: 'Share of cells seeded with each variant',
    }),
    Param.num({
      key: 'iterations', label: 'Iterations',
      min: 1, max: 200, def: 50,
      help: 'Dissemination rounds',
    }),
    Param.text({
      key: 'variants', label: 'Variants',
      def: '1,0.7,0.3',
      help: 'Values that spread, comma separated (0 < v <= 1)',
    }),
    Param.num({
      key: 'basis', label: 'Basis',
      min: 0, max: 1, step: 0.05, def: 0,
      help: 'Value of empty cells',
    }),
    Param.num({
      key: 'dissemination', label: 'Dissemination',
      min: 1, max: 8, def: 3,
      help: 'Neighbors of a variant needed to spread it',
    }),
    Param.num({
      key: 'check', label: 'Random check',
      min: 0, max: 1, step: 0.05, def: 1,
      help: '0: every cell in order each round; above 0: that share of random cells',
    }),
    Param.num({
      key: 'smooth', label: 'Smooth',
      min: 0, max: 20, def: 3,
      help: 'Majority passes at the end',
    }),
  ];

  function parseVariants(text) {
    const values = String(text).split(',').map(Number);
    const valid = values.filter(v => v > 0 && v <= 1);
    return valid.length ? valid : [1];
  }

  /** simpleworld: a cell holds the variant when its 3 x 3 block has enough of it and little basis. */
  function disseminates(map, w, h, x, y, variant, basis, needed) {
    let occur = 0;
    let found = 0;
    for(let dy = -1; dy <= 1; dy++) {
      for(let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        const off = nx < 0 || ny < 0 || nx >= w || ny >= h;
        if(off) {
          occur++;
          continue;
        }
        const v = map[ny * w + nx];
        if(v === basis) occur++;
        else if(v === variant) found++;
      }
    }
    return occur <= 9 - needed && found >= needed;
  }

  /** Majority vote over the values present in each 3 x 3 block (ties keep the cell). */
  function majority(map, w, h, passes) {
    let src = map;
    for(let pass = 0; pass < passes; pass++) {
      const out = new Float32Array(src.length);
      for(let y = 0; y < h; y++) {
        for(let x = 0; x < w; x++) {
          out[y * w + x] = majorityAt(src, w, h, x, y);
        }
      }
      src = out;
    }
    return src;
  }

  function majorityAt(src, w, h, x, y) {
    const counts = new Map();
    for(let dy = -1; dy <= 1; dy++) {
      for(let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const v = src[ny * w + nx];
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
    }
    const own = src[y * w + x];
    let best = own;
    let bestCount = counts.get(own);
    for(const [value, count] of counts) {
      if(count > bestCount) {
        best = value;
        bestCount = count;
      }
    }
    return best;
  }

  function runCellular(ctx, p) {
    const { w, h, rng } = ctx;
    const basis = Math.fround(p.basis);
    const variants = parseVariants(p.variants).map(v => Math.fround(v));
    const map = new Float32Array(w * h).fill(basis);
    const drops = Math.round(p.drop * w * h);
    for(const variant of variants) {
      for(let d = 0; d < drops; d++) {
        const i = rng.int(0, w * h - 1);
        if(map[i] === basis) map[i] = variant;
      }
    }
    const step = (x, y, variant) => {
      const i = y * w + x;
      if(map[i] !== basis && map[i] !== variant) return;
      const keep = disseminates(map, w, h, x, y, variant, basis, p.dissemination);
      map[i] = keep ? variant : basis;
    };
    for(let it = 0; it < p.iterations; it++) {
      for(const variant of variants) {
        cellularRound(ctx, p, variant, step);
      }
    }
    return majority(map, w, h, p.smooth);
  }

  function cellularRound(ctx, p, variant, step) {
    const { w, h, rng } = ctx;
    if(p.check > 0) {
      const amount = Math.round(p.check * w * h);
      for(let a = 0; a < amount; a++) {
        step(rng.int(0, w - 1), rng.int(0, h - 1), variant);
      }
      return;
    }
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        step(x, y, variant);
      }
    }
  }
  //#endregion

  //#region [ Cave automaton ]
  const caveParams = [
    Param.num({
      key: 'walls', label: 'Walls',
      min: 0.2, max: 0.8, step: 0.01, def: 0.45,
      help: 'Starting share of wall cells',
    }),
    Param.num({
      key: 'birth', label: 'Birth',
      min: 1, max: 8, def: 5,
      help: 'An open cell becomes wall with this many wall neighbors',
    }),
    Param.num({
      key: 'survive', label: 'Survive',
      min: 1, max: 8, def: 4,
      help: 'A wall stays wall with this many wall neighbors',
    }),
    Param.num({ key: 'steps', label: 'Steps', min: 0, max: 15, def: 5 }),
    Param.flag({
      key: 'border', label: 'Closed border',
      def: true,
      help: 'Edge cells are always wall',
    }),
  ];

  function runCave(ctx, p) {
    const { w, h, rng } = ctx;
    const edge = (x, y) => x === 0 || y === 0 || x === w - 1 || y === h - 1;
    let map = new Float32Array(w * h);
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const wall = (p.border && edge(x, y)) || rng.chance(p.walls);
        map[y * w + x] = wall ? 0 : 1;
      }
    }
    for(let s = 0; s < p.steps; s++) {
      map = caveStep(map, w, h, p, edge);
    }
    return map;
  }

  function caveStep(map, w, h, p, edge) {
    const out = new Float32Array(map.length);
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const i = y * w + x;
        const walls = wallNeighbors(map, w, h, x, y);
        const isWall = map[i] === 0;
        const limit = isWall ? p.survive : p.birth;
        const wall = walls >= limit || (p.border && edge(x, y));
        out[i] = wall ? 0 : 1;
      }
    }
    return out;
  }

  function wallNeighbors(map, w, h, x, y) {
    let walls = 0;
    for(const d of NEIGHBORS8) {
      const nx = x + d.x;
      const ny = y + d.y;
      const off = nx < 0 || ny < 0 || nx >= w || ny >= h;
      if(off || map[ny * w + nx] === 0) walls++;
    }
    return walls;
  }
  //#endregion

  //#region [ Drunken walk ]
  const walkParams = [
    Param.num({
      key: 'walkers', label: 'Walkers',
      min: 1, max: 50, def: 10,
      help: 'Paths walked (used when Fill is 0)',
      when: p => p.fill === 0,
    }),
    Param.num({
      key: 'length', label: 'Length',
      min: 0.01, max: 1, step: 0.01, def: 0.15,
      help: 'Steps of each path, as a share of the cells',
    }),
    Param.num({
      key: 'fill', label: 'Fill',
      min: 0, max: 0.9, step: 0.01, def: 0.5,
      help: 'Above 0: keep walking until this share of the map is open',
    }),
    Param.num({
      key: 'border', label: 'Border',
      min: 0, max: 20, def: 1,
      help: 'Cells kept closed at the edges',
    }),
    Param.num({
      key: 'radius', label: 'Brush',
      min: 0, max: 4, def: 0,
      help: 'Carve radius around each step',
    }),
    Param.num({
      key: 'bias', label: 'Center pull',
      min: 0, max: 0.9, step: 0.05, def: 0,
      help: 'Chance a step heads back to the center',
    }),
    Param.pick({
      key: 'start', label: 'Start',
      def: 'center',
      options: opts(['center:Center', 'random:Random']),
    }),
    Param.pick({
      key: 'restart', label: 'New path',
      def: 'continue',
      options: opts(['continue:Continues', 'start:From the start', 'random:Random cell']),
      help: 'Where each new path begins',
    }),
    Param.flag({
      key: 'additive', label: 'Additive',
      def: false,
      help: 'Walked again = higher value (a heat map of the walk)',
    }),
    Param.num({
      key: 'smooth', label: 'Smooth',
      min: 0, max: 20, def: 7,
      help: 'Majority passes that only open cells',
    }),
  ];

  function walkStart(ctx, p, border) {
    const { w, h, rng } = ctx;
    if(p.start === 'random') {
      return { x: rng.int(border, w - 1 - border), y: rng.int(border, h - 1 - border) };
    }
    return { x: Math.floor(w / 2), y: Math.floor(h / 2) };
  }

  function walkStep(ctx, p, pos) {
    const { w, h, rng } = ctx;
    if(p.bias > 0 && rng.chance(p.bias)) {
      const dx = Math.sign(Math.floor(w / 2) - pos.x);
      const dy = Math.sign(Math.floor(h / 2) - pos.y);
      const horizontal = Math.abs(dx) > 0 && (dy === 0 || rng.chance(0.5));
      return horizontal ? { x: dx, y: 0 } : { x: 0, y: dy };
    }
    return rng.pick(STEPS4);
  }

  function runWalk(ctx, p) {
    const { w, h, rng } = ctx;
    const map = new Float32Array(w * h);
    const border = Math.min(p.border, Math.floor((Math.min(w, h) - 1) / 2));
    const first = walkStart(ctx, p, border);
    const pathSteps = Math.max(1, Math.round(p.length * w * h));
    const target = p.fill > 0 ? Math.round(p.fill * w * h) : 0;
    const walkers = target ? Infinity : p.walkers;
    const guard = w * h * 60;
    const state = { opened: 0, moves: 0 };
    let pos = { ...first };
    walkCarve(map, w, h, pos, p, state);
    for(let walker = 0; walker < walkers; walker++) {
      if(walker > 0 && p.restart === 'start') pos = { ...first };
      if(walker > 0 && p.restart === 'random') pos = walkStart(ctx, { start: 'random' }, border);
      for(let s = 0; s < pathSteps && state.moves < guard; state.moves++) {
        const d = walkStep(ctx, p, pos);
        const nx = pos.x + d.x;
        const ny = pos.y + d.y;
        const out = nx < border || ny < border || nx >= w - border || ny >= h - border;
        if(out) continue;
        pos = { x: nx, y: ny };
        walkCarve(map, w, h, pos, p, state);
        s++;
        if(target && state.opened >= target) break;
      }
      if(target && state.opened >= target) break;
      if(state.moves >= guard) break;
    }
    const done = walkFinish(map, w, h, p);
    closeBorder(done, w, h, border);
    return done;
  }

  /** Smoothing can open cells next to the edge: the border stays closed. */
  function closeBorder(map, w, h, border) {
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const inside = x >= border && y >= border && x < w - border && y < h - border;
        if(!inside) map[y * w + x] = 0;
      }
    }
  }

  function walkCarve(map, w, h, pos, p, state) {
    for(let dy = -p.radius; dy <= p.radius; dy++) {
      for(let dx = -p.radius; dx <= p.radius; dx++) {
        if(dx * dx + dy * dy > p.radius * p.radius) continue;
        const x = pos.x + dx;
        const y = pos.y + dy;
        if(x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = y * w + x;
        if(map[i] === 0) state.opened++;
        if(p.additive) map[i] += map[i] === 0 ? 1 : 0.1;
        else map[i] = 1;
      }
    }
  }

  function walkFinish(map, w, h, p) {
    const smoothed = smoothOpen(map, w, h, p.smooth, true);
    if(!p.additive) return smoothed;
    let max = 0;
    for(const v of smoothed) {
      if(v > max) max = v;
    }
    if(max <= 0) return smoothed;
    for(let i = 0; i < smoothed.length; i++) {
      smoothed[i] = smoothed[i] / max;
    }
    return smoothed;
  }
  //#endregion

  //#region [ Rooms + corridors (dungeon-forge) ]
  const roomsParams = [
    Param.pick({
      key: 'layout', label: 'Layout',
      def: 'bsp',
      options: opts(['bsp:BSP (split the map)', 'scatter:Scatter']),
    }),
    Param.num({ key: 'roomMin', label: 'Room min', min: 2, max: 30, def: 4 }),
    Param.num({ key: 'roomMax', label: 'Room max', min: 3, max: 60, def: 12 }),
    Param.num({
      key: 'depth', label: 'Splits',
      min: 1, max: 8, def: 4,
      help: 'BSP levels: up to 2^n rooms',
      when: p => p.layout === 'bsp',
    }),
    Param.num({
      key: 'rooms', label: 'Rooms',
      min: 1, max: 120, def: 14,
      help: 'Target room count',
      when: p => p.layout === 'scatter',
    }),
    Param.num({
      key: 'gap', label: 'Gap',
      min: 0, max: 8, def: 2,
      help: 'Cells kept between rooms',
      when: p => p.layout === 'scatter',
    }),
    Param.num({
      key: 'loops', label: 'Loops',
      min: 0, max: 1, step: 0.05, def: 0.15,
      help: 'Chance per room of an extra corridor',
    }),
    Param.num({
      key: 'corridor', label: 'Corridor',
      min: 1, max: 4, def: 1,
      help: 'Corridor width',
    }),
  ];

  /** Random start of a span of `size` inside [min, max], or null when it does not fit. */
  function fitSpan(rng, min, max, size) {
    const hi = max - size + 1;
    return min <= hi ? rng.int(min, hi) : null;
  }

  function bspRooms(ctx, p) {
    const { w, h, rng } = ctx;
    const leafMin = p.roomMin + 2;
    const leaves = [];
    const split = (x, y, lw, lh, depth) => {
      const canH = lh >= leafMin * 2;
      const canV = lw >= leafMin * 2;
      if(depth >= p.depth || (!canH && !canV)) {
        leaves.push({ x, y, w: lw, h: lh });
        return;
      }
      let horizontal = canH;
      if(canH && canV) {
        if(lh > lw * 1.25) horizontal = true;
        else if(lw > lh * 1.25) horizontal = false;
        else horizontal = rng.chance(0.5);
      }
      if(horizontal) {
        const cut = rng.int(leafMin, lh - leafMin);
        split(x, y, lw, cut, depth + 1);
        split(x, y + cut, lw, lh - cut, depth + 1);
        return;
      }
      const cut = rng.int(leafMin, lw - leafMin);
      split(x, y, cut, lh, depth + 1);
      split(x + cut, y, lw - cut, lh, depth + 1);
    };
    split(1, 1, w - 2, h - 2, 0);
    return leaves.map(leaf => leafRoom(rng, leaf, p)).filter(Boolean);
  }

  function leafRoom(rng, leaf, p) {
    const maxW = Math.min(p.roomMax, leaf.w - 2);
    const maxH = Math.min(p.roomMax, leaf.h - 2);
    if(maxW < p.roomMin || maxH < p.roomMin) return null;
    const rw = rng.int(p.roomMin, maxW);
    const rh = rng.int(p.roomMin, maxH);
    const x = fitSpan(rng, leaf.x + 1, leaf.x + leaf.w - 2, rw);
    const y = fitSpan(rng, leaf.y + 1, leaf.y + leaf.h - 2, rh);
    return { x, y, w: rw, h: rh };
  }

  function scatterRooms(ctx, p) {
    const { w, h, rng } = ctx;
    const rooms = [];
    const maxW = Math.min(p.roomMax, w - 2);
    const maxH = Math.min(p.roomMax, h - 2);
    if(maxW < p.roomMin || maxH < p.roomMin) return rooms;
    const attempts = 300 + p.rooms * 20;
    for(let attempt = 0; attempt < attempts && rooms.length < p.rooms; attempt++) {
      const rw = rng.int(p.roomMin, maxW);
      const rh = rng.int(p.roomMin, maxH);
      const room = { x: fitSpan(rng, 1, w - 2, rw), y: fitSpan(rng, 1, h - 2, rh), w: rw, h: rh };
      const clash = rooms.some(r => roomsTouch(r, room, p.gap));
      if(!clash) rooms.push(room);
    }
    return rooms;
  }

  function roomsTouch(a, b, gap) {
    const apartX = a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x;
    const apartY = a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;
    return !apartX && !apartY;
  }

  function center(room) {
    return { x: Math.floor(room.x + room.w / 2), y: Math.floor(room.y + room.h / 2) };
  }

  /** Prim's minimum spanning tree over room centers, plus extra links (loops). */
  function linkRooms(rooms, rng, loops) {
    const links = [];
    if(rooms.length < 2) return links;
    const distance = (a, b) => {
      const ca = center(rooms[a]);
      const cb = center(rooms[b]);
      return Math.abs(ca.x - cb.x) + Math.abs(ca.y - cb.y);
    };
    const linked = new Set();
    const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const inTree = [0];
    while(inTree.length < rooms.length) {
      let best = null;
      for(const a of inTree) {
        for(let b = 0; b < rooms.length; b++) {
          if(inTree.includes(b)) continue;
          const d = distance(a, b);
          if(best === null || d < best.d) best = { a, b, d };
        }
      }
      inTree.push(best.b);
      links.push({ a: best.a, b: best.b });
      linked.add(key(best.a, best.b));
    }
    for(let a = 0; a < rooms.length; a++) {
      if(!rng.chance(loops)) continue;
      const others = rooms.map((_, b) => b).filter(b => b !== a && !linked.has(key(a, b)));
      others.sort((b, c) => distance(a, b) - distance(a, c));
      if(!others.length) continue;
      links.push({ a, b: others[0], loop: true });
      linked.add(key(a, others[0]));
    }
    return links;
  }

  function carveRect(map, w, room) {
    for(let y = room.y; y < room.y + room.h; y++) {
      for(let x = room.x; x < room.x + room.w; x++) {
        map[y * w + x] = 1;
      }
    }
  }

  /** L-shaped corridor between two room centers. */
  function carveCorridor(ctx, map, a, b, width) {
    const { w, h, rng } = ctx;
    const from = center(a);
    const to = center(b);
    const corner = rng.chance(0.5) ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
    const dig = (x, y) => {
      for(let dy = 0; dy < width; dy++) {
        for(let dx = 0; dx < width; dx++) {
          const cx = Math.min(w - 2, x + dx);
          const cy = Math.min(h - 2, y + dy);
          map[cy * w + cx] = 1;
        }
      }
    };
    const line = (p, q) => {
      const sx = Math.sign(q.x - p.x);
      const sy = Math.sign(q.y - p.y);
      let x = p.x;
      let y = p.y;
      dig(x, y);
      while(x !== q.x || y !== q.y) {
        if(x !== q.x) x += sx;
        else y += sy;
        dig(x, y);
      }
    };
    line(from, corner);
    line(corner, to);
  }

  function runRooms(ctx, p) {
    const { w, h, rng } = ctx;
    const map = new Float32Array(w * h);
    const settings = { ...p, roomMax: Math.max(p.roomMin, p.roomMax) };
    const scatter = settings.layout === 'scatter';
    const placed = scatter ? scatterRooms(ctx, settings) : bspRooms(ctx, settings);
    const rooms = placed.map((r, i) => ({ id: i, ...r }));
    const links = linkRooms(rooms, rng, settings.loops);
    rooms.forEach(room => carveRect(map, w, room));
    links.forEach(link => carveCorridor(ctx, map, rooms[link.a], rooms[link.b], settings.corridor));
    ctx.rooms = rooms;
    ctx.links = links;
    return map;
  }
  //#endregion

  DAE.Sources = {
    noise: { label: 'Noise', icon: 'wave-square', params: noiseParams, run: runNoise },
    cellular: { label: 'Cellular', icon: 'table-cells', params: cellularParams, run: runCellular },
    cave: { label: 'Cave automaton', icon: 'mountain', params: caveParams, run: runCave },
    walk: { label: 'Drunken walk', icon: 'person-walking', params: walkParams, run: runWalk },
    rooms: { label: 'Rooms', icon: 'border-all', params: roomsParams, run: runRooms },
  };
  DAE.Sources.helpers = { stretch, smoothOpen, majority, center };
});
