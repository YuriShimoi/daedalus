/** Parameter schemas for stages: one definition drives the inspector, defaults, clamping and the CLI. */
DAE_CORE(DAE => {
  class Param {
    /**
     * Number parameter (slider + number field).
     * @param {object} o - { key, label, min, max, step, def, help, when }
     *        `when(params)` hides the parameter when it returns false
     */
    static num(o) {
      return { type: 'num', step: 1, ...o };
    }

    /** One of a list: options = [{ value, label }]. */
    static pick(o) {
      return { type: 'pick', ...o };
    }

    static flag(o) {
      return { type: 'flag', ...o };
    }

    static text(o) {
      return { type: 'text', ...o };
    }

    /** Options list from 'value:Label' strings. */
    static options(list) {
      return list.map(item => {
        const [value, label] = item.split(':');
        return { value, label: label ?? value };
      });
    }

    /** The defaults of a schema, as a plain object. */
    static defaults(schema) {
      const out = {};
      for(const p of schema) {
        out[p.key] = p.def;
      }
      return out;
    }

    /** A valid value for `p` from any input (text from a file, a CLI word, a slider). */
    static clean(p, value) {
      if(value === undefined || value === null || value === '') return p.def;
      if(p.type === 'num') return Param.#number(p, value);
      if(p.type === 'flag') return value === true || value === 'true' || value === 1;
      if(p.type === 'pick') {
        const known = p.options.some(o => o.value === String(value));
        return known ? String(value) : p.def;
      }
      return String(value);
    }

    static #number(p, value) {
      const n = Number(value);
      if(!Number.isFinite(n)) return p.def;
      const low = Math.max(p.min, n);
      return Math.min(p.max, low);
    }

    /** Whether `p` applies to these params (its `when`). */
    static shown(p, params) {
      if(!p.when) return true;
      return p.when(params);
    }
  }

  DAE.Param = Param;
});
