/**
 * Conditions and events, joined by `+` like Athena's cells.
 *   cond:   met · !met · gold>=5 · gold<3 · name=bob · name!=bob   (all must hold)
 *   events: set:met · set:gold=5 · set:name=bob · add:gold=-5 · emit:open_gate
 */
DAE_CORE(DAE => {
  const COND = /^\s*(!?)([A-Za-z_][\w.-]*)\s*(?:(>=|<=|!=|=|>|<)\s*([^<>=!\s].*?))?\s*$/;
  const EVENT = /^\s*(set|add|emit):([A-Za-z_][\w.-]*)(?:=(.+?))?\s*$/;

  class Cond {
    /** Text value -> number, true / false or text. */
    static value(text) {
      const trimmed = String(text).trim();
      if(trimmed === 'true') return true;
      if(trimmed === 'false') return false;
      const n = Number(trimmed);
      if(trimmed !== '' && Number.isFinite(n)) return n;
      return trimmed;
    }

    static parts(text) {
      return String(text ?? '').split('+').map(p => p.trim()).filter(Boolean);
    }

    //#region [ Conditions ]
    /**
     * @returns {Array<{ name, op, value, text }>} op is 'is' / 'not' for plain flags
     * @throws on a part that is not a condition
     */
    static parse(text) {
      return Cond.parts(text).map(part => {
        const m = part.match(COND);
        if(!m) throw new Error(`bad condition "${part}"`);
        const [, bang, name, op, value] = m;
        if(op && bang) throw new Error(`bad condition "${part}": use != instead of !`);
        if(!op) return { name, op: bang ? 'not' : 'is', value: null, text: part };
        return { name, op, value: Cond.value(value), text: part };
      });
    }

    static test(cond, vars) {
      const v = vars[cond.name];
      if(cond.op === 'is') return Cond.truthy(v);
      if(cond.op === 'not') return !Cond.truthy(v);
      if(cond.op === '=') return v === cond.value;
      if(cond.op === '!=') return v !== cond.value;
      const a = Number(v ?? 0);
      const b = Number(cond.value);
      if(cond.op === '>') return a > b;
      if(cond.op === '>=') return a >= b;
      if(cond.op === '<') return a < b;
      return a <= b;
    }

    static truthy(v) {
      if(v === undefined || v === null) return false;
      if(v === false || v === 0 || v === '') return false;
      return true;
    }

    /** Whether every condition of `text` holds (empty text holds). */
    static holds(text, vars) {
      return Cond.parse(text).every(c => Cond.test(c, vars));
    }
    //#endregion

    //#region [ Events ]
    /** @returns {Array<{ type: 'set'|'add'|'emit', name, value, text }>} */
    static events(text) {
      return Cond.parts(text).map(part => {
        const m = part.match(EVENT);
        if(!m) throw new Error(`bad event "${part}"`);
        const [, type, name, value] = m;
        const parsed = value === undefined ? null : Cond.value(value);
        if(type === 'add' && typeof parsed !== 'number') throw new Error(`bad event "${part}": add needs a number`);
        return { type, name, value: parsed, text: part };
      });
    }

    /** Applies the events of `text` to `vars`; returns the parsed events (emits included). */
    static fire(text, vars) {
      const list = Cond.events(text);
      for(const e of list) {
        if(e.type === 'set') vars[e.name] = e.value === null ? true : e.value;
        if(e.type === 'add') vars[e.name] = Number(vars[e.name] ?? 0) + e.value;
      }
      return list;
    }

    /** Variable names read by a condition text and written by an events text. */
    static names(cond, events) {
      const read = Cond.parse(cond).map(c => c.name);
      const written = Cond.events(events).filter(e => e.type !== 'emit').map(e => e.name);
      return { read, written };
    }
    //#endregion
  }

  DAE.Cond = Cond;
});
