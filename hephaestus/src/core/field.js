/** Field: a w x h grid of values in 0..1 (1 = open / high), plus the rooms and links a rooms stage left. */
DAE_CORE(DAE => {
  const DIRS4 = [
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: 1 },
    { x: 0, y: -1 },
  ];

  class Field {
    /**
     * @param {number} w
     * @param {number} h
     * @param {number} fill - starting value of every cell
     */
    constructor(w, h, fill = 0) {
      this.w = w;
      this.h = h;
      this.data = new Float32Array(w * h);
      this.rooms = [];
      this.links = [];
      if(fill !== 0) this.data.fill(fill);
    }

    static DIRS4 = DIRS4;

    get size() {
      return this.w * this.h;
    }

    index(x, y) {
      return y * this.w + x;
    }

    inside(x, y) {
      const inX = x >= 0 && x < this.w;
      const inY = y >= 0 && y < this.h;
      return inX && inY;
    }

    /** Value at (x, y); `outside` for cells off the grid. */
    get(x, y, outside = 0) {
      if(!this.inside(x, y)) return outside;
      return this.data[this.index(x, y)];
    }

    set(x, y, value) {
      if(!this.inside(x, y)) return;
      this.data[this.index(x, y)] = value;
    }

    clone() {
      const copy = new Field(this.w, this.h);
      copy.data.set(this.data);
      copy.rooms = this.rooms.map(r => ({ ...r }));
      copy.links = this.links.map(l => ({ ...l }));
      return copy;
    }

    /** Same size, values from another Float32Array. */
    withData(data) {
      const copy = this.clone();
      copy.data = data;
      return copy;
    }

    /** Lowest and highest value. */
    range() {
      let min = Infinity;
      let max = -Infinity;
      for(const v of this.data) {
        if(v < min) min = v;
        if(v > max) max = v;
      }
      return { min, max };
    }

    /**
     * Connected regions (4 neighbors) of the cells that pass `test(value)`.
     * @returns {{ label: Int32Array, regions: Array<{id: number, size: number, cells: number[]}> }}
     *          label is -1 for cells that fail the test
     */
    regions(test) {
      const label = new Int32Array(this.size).fill(-1);
      const regions = [];
      for(let start = 0; start < this.size; start++) {
        if(label[start] !== -1) continue;
        if(!test(this.data[start])) continue;
        const region = this.#flood(start, regions.length, label, test);
        regions.push(region);
      }
      return { label, regions };
    }

    #flood(start, id, label, test) {
      const cells = [start];
      label[start] = id;
      for(let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const x = cell % this.w;
        const y = Math.floor(cell / this.w);
        for(const d of DIRS4) {
          const nx = x + d.x;
          const ny = y + d.y;
          if(!this.inside(nx, ny)) continue;
          const next = this.index(nx, ny);
          if(label[next] !== -1) continue;
          if(!test(this.data[next])) continue;
          label[next] = id;
          cells.push(next);
        }
      }
      return { id, size: cells.length, cells };
    }
  }

  DAE.Field = Field;
});
