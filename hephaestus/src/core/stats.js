/** Map stats (open share, regions, largest region) and the batch seed test with its rules. */
DAE_CORE(DAE => {
  const { Recipe } = DAE;

  class Stats {
    /**
     * @param {Field} field
     * @param {number} floor - cells at or above it are open
     * @returns {{ open: number, regions: number, largest: number, rooms: number }}
     *          open: share of open cells; largest: share of the open cells in the biggest region
     */
    static of(field, floor) {
      const isOpen = v => v >= floor;
      const { regions } = field.regions(isOpen);
      let openCells = 0;
      let largestCells = 0;
      for(const region of regions) {
        openCells += region.size;
        if(region.size > largestCells) largestCells = region.size;
      }
      return {
        open: openCells / field.size,
        regions: regions.length,
        largest: openCells ? largestCells / openCells : 0,
        rooms: field.rooms.length,
      };
    }

    /** Which rules a seed breaks (empty when it passes). */
    static broken(stats, rules) {
      const out = [];
      if(stats.open < rules.openMin) out.push('open below min');
      if(stats.open > rules.openMax) out.push('open above max');
      if(rules.connected && stats.regions > 1) out.push('not connected');
      if(rules.minRooms > 0 && stats.rooms < rules.minRooms) out.push('too few rooms');
      return out;
    }

    /** Seed name number `n` of a test: the recipe seed with a counter. */
    static seedAt(recipe, n) {
      return `${recipe.seed}#${n}`;
    }

    /** Runs one seed of the test. */
    static row(recipe, n) {
      const seed = Stats.seedAt(recipe, n);
      const result = Recipe.run(recipe, { seed });
      const stats = Stats.of(result.field, recipe.view.floor);
      const broken = Stats.broken(stats, recipe.test);
      return { n, seed, ms: result.ms, ...stats, broken };
    }

    /** min / mean / max of each number column, and how many seeds passed. */
    static summary(rows) {
      const keys = ['open', 'regions', 'largest', 'rooms', 'ms'];
      const out = { count: rows.length, passed: rows.filter(r => !r.broken.length).length };
      for(const key of keys) {
        const values = rows.map(r => r[key]);
        const total = values.reduce((a, b) => a + b, 0);
        out[key] = {
          min: Math.min(...values),
          mean: values.length ? total / values.length : 0,
          max: Math.max(...values),
        };
      }
      return out;
    }

    /** The whole test at once (CLI and Node tests). */
    static test(recipe, { from = 1, count = recipe.test.seeds } = {}) {
      const rows = [];
      for(let n = from; n < from + count; n++) {
        rows.push(Stats.row(recipe, n));
      }
      return { rows, summary: Stats.summary(rows) };
    }
  }

  DAE.Stats = Stats;
});
