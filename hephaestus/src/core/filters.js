/**
 * Filter stages: change the field in place. Threshold, levels, majority smooth, blur, island falloff,
 * invert, normalize, region cleanup and region connection (tunnels).
 */
DAE_CORE(DAE => {
  const { Param } = DAE;
  const opts = Param.options;
  const { stretch, smoothOpen, majority } = DAE.Sources.helpers;

  const level = Param.num({
    key: 'level', label: 'Open from', min: 0.01, max: 1, step: 0.01, def: 0.5,
    help: 'Cells at or above this value count as open',
  });

  //#region [ Value filters ]
  function runThreshold(field, ctx, p) {
    const d = field.data;
    for(let i = 0; i < d.length; i++) {
      d[i] = d[i] >= p.level ? 1 : 0;
    }
  }

  function runLevels(field, ctx, p) {
    const d = field.data;
    const top = p.steps - 1;
    for(let i = 0; i < d.length; i++) {
      const band = Math.min(top, Math.floor(d[i] * p.steps));
      d[i] = band / top;
    }
  }

  function runSmooth(field, ctx, p) {
    if(p.mode === 'values') {
      field.data = majority(field.data, field.w, field.h, p.passes);
      return;
    }
    const open = new Float32Array(field.size);
    for(let i = 0; i < open.length; i++) {
      open[i] = field.data[i] >= p.level ? 1 : 0;
    }
    field.data = smoothOpen(open, field.w, field.h, p.passes, p.mode === 'grow');
  }

  /** Box blur, horizontal then vertical, `passes` times. */
  function runBlur(field, ctx, p) {
    for(let pass = 0; pass < p.passes; pass++) {
      field.data = blurLine(field.data, field.w, field.h, p.radius, true);
      field.data = blurLine(field.data, field.w, field.h, p.radius, false);
    }
  }

  function blurLine(src, w, h, r, horizontal) {
    const out = new Float32Array(src.length);
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        let sum = 0;
        let count = 0;
        for(let k = -r; k <= r; k++) {
          const sx = horizontal ? x + k : x;
          const sy = horizontal ? y : y + k;
          if(sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
          sum += src[sy * w + sx];
          count++;
        }
        out[y * w + x] = sum / count;
      }
    }
    return out;
  }

  /** Lowers values toward the edges: 0 in the middle area, full falloff at the border. */
  function runIsland(field, ctx, p) {
    const { w, h, data } = field;
    for(let y = 0; y < h; y++) {
      for(let x = 0; x < w; x++) {
        const u = (x / Math.max(1, w - 1)) * 2 - 1;
        const v = (y / Math.max(1, h - 1)) * 2 - 1;
        const dist = p.shape === 'square' ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u, v);
        const t = Math.min(1, Math.max(0, (dist - p.inner) / Math.max(0.001, 1 - p.inner)));
        const fall = Math.pow(t, p.curve);
        const i = y * w + x;
        data[i] = data[i] * (1 - p.strength * fall);
      }
    }
  }

  function runInvert(field) {
    const d = field.data;
    for(let i = 0; i < d.length; i++) {
      d[i] = 1 - d[i];
    }
  }

  function runNormalize(field) {
    stretch(field.data);
  }
  //#endregion

  //#region [ Regions ]
  function runCleanup(field, ctx, p) {
    const isOpen = v => v >= p.level;
    const isClosed = v => v < p.level;
    if(p.keepLargest) keepLargest(field, isOpen);
    if(p.minRegion > 0) fillRegions(field, isOpen, p.minRegion, 0);
    if(p.minHole > 0) fillRegions(field, isClosed, p.minHole, 1);
  }

  function keepLargest(field, isOpen) {
    const { regions } = field.regions(isOpen);
    if(regions.length < 2) return;
    const largest = regions.reduce((a, b) => (b.size > a.size ? b : a));
    for(const region of regions) {
      if(region === largest) continue;
      for(const cell of region.cells) field.data[cell] = 0;
    }
  }

  /** Regions of `test` smaller than `min` cells take `value`. */
  function fillRegions(field, test, min, value) {
    const { regions } = field.regions(test);
    for(const region of regions) {
      if(region.size >= min) continue;
      for(const cell of region.cells) field.data[cell] = value;
    }
  }

  /**
   * Joins every open region to the largest one: a breadth-first search from the joined set through any
   * cell finds the nearest other region, and the path back is carved. Repeats until one region is left.
   */
  function runConnect(field, ctx, p) {
    const isOpen = v => v >= p.level;
    for(let round = 0; round < 400; round++) {
      const { label, regions } = field.regions(isOpen);
      if(regions.length < 2) return;
      const main = regions.reduce((a, b) => (b.size > a.size ? b : a));
      const path = nearestPath(field, label, main);
      if(!path) return;
      carvePath(field, path, p.width);
    }
  }

  function nearestPath(field, label, main) {
    const { w, h } = field;
    const parent = new Int32Array(field.size).fill(-2);
    const queue = [...main.cells];
    for(const cell of main.cells) parent[cell] = -1;
    for(let q = 0; q < queue.length; q++) {
      const cell = queue[q];
      const x = cell % w;
      const y = Math.floor(cell / w);
      for(const d of DAE.Field.DIRS4) {
        const nx = x + d.x;
        const ny = y + d.y;
        if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const next = ny * w + nx;
        if(parent[next] !== -2) continue;
        parent[next] = cell;
        const reached = label[next] !== -1 && label[next] !== main.id;
        if(reached) return tracePath(parent, next);
        queue.push(next);
      }
    }
    return null;
  }

  function tracePath(parent, end) {
    const cells = [];
    let cell = parent[end];
    while(cell >= 0 && parent[cell] !== -1) {
      cells.push(cell);
      cell = parent[cell];
    }
    return cells;
  }

  function carvePath(field, cells, width) {
    const { w } = field;
    const reach = width - 1;
    for(const cell of cells) {
      const x = cell % w;
      const y = Math.floor(cell / w);
      for(let dy = 0; dy <= reach; dy++) {
        for(let dx = 0; dx <= reach; dx++) {
          field.set(x + dx, y + dy, 1);
        }
      }
    }
  }
  //#endregion

  DAE.Filters = {
    threshold: {
      label: 'Threshold', icon: 'circle-half-stroke', run: runThreshold,
      params: [
        Param.num({
          key: 'level', label: 'Level',
          min: 0, max: 1, step: 0.01, def: 0.5,
          help: 'Above: open (1), below: wall (0)',
        }),
      ],
    },
    levels: {
      label: 'Levels', icon: 'layer-group', run: runLevels,
      params: [
        Param.num({
          key: 'steps', label: 'Steps',
          min: 2, max: 16, def: 4,
          help: 'Number of flat bands',
        }),
      ],
    },
    smooth: {
      label: 'Smooth', icon: 'wand-magic-sparkles', run: runSmooth,
      params: [
        Param.pick({
          key: 'mode', label: 'Mode', def: 'both',
          options: opts(['both:Open and close', 'grow:Only open', 'values:Majority of values']),
          help: 'Majority vote in each 3 x 3 block',
        }),
        { ...level, when: p => p.mode !== 'values' },
        Param.num({ key: 'passes', label: 'Passes', min: 1, max: 12, def: 2 }),
      ],
    },
    blur: {
      label: 'Blur', icon: 'cloud', run: runBlur,
      params: [
        Param.num({ key: 'radius', label: 'Radius', min: 1, max: 8, def: 1 }),
        Param.num({ key: 'passes', label: 'Passes', min: 1, max: 4, def: 1 }),
      ],
    },
    island: {
      label: 'Island falloff', icon: 'circle-notch', run: runIsland,
      params: [
        Param.pick({
          key: 'shape', label: 'Shape',
          def: 'radial',
          options: opts(['radial:Radial', 'square:Square']),
        }),
        Param.num({
          key: 'inner', label: 'Inner',
          min: 0, max: 0.95, step: 0.05, def: 0.35,
          help: 'Untouched middle area',
        }),
        Param.num({ key: 'strength', label: 'Strength', min: 0, max: 1, step: 0.05, def: 1 }),
        Param.num({
          key: 'curve', label: 'Curve',
          min: 0.25, max: 4, step: 0.25, def: 1.5,
          help: 'Falloff shape: low = steep start',
        }),
      ],
    },
    invert: { label: 'Invert', icon: 'right-left', run: runInvert, params: [] },
    normalize: { label: 'Normalize', icon: 'arrows-left-right', run: runNormalize, params: [] },
    cleanup: {
      label: 'Cleanup', icon: 'eraser', run: runCleanup,
      params: [
        level,
        Param.num({
          key: 'minRegion', label: 'Min region',
          min: 0, max: 2000, step: 5, def: 20,
          help: 'Open regions smaller than this are closed',
        }),
        Param.num({
          key: 'minHole', label: 'Min hole',
          min: 0, max: 2000, step: 5, def: 20,
          help: 'Closed pockets smaller than this are opened',
        }),
        Param.flag({ key: 'keepLargest', label: 'Keep largest only', def: false }),
      ],
    },
    connect: {
      label: 'Connect', icon: 'route', run: runConnect,
      params: [
        level,
        Param.num({ key: 'width', label: 'Tunnel width', min: 1, max: 4, def: 1 }),
      ],
    },
  };
});
