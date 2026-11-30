/**
 * Plays a dialog: runs nodes like an outline (siblings in order, children right after their node),
 * stops at each menu of choices, applies events, follows jumps and remembers once-only choices.
 * Every pick saves a snapshot, so the play can step back.
 */
DAE_CORE(DAE => {
  const { Dialogs, Cond } = DAE;

  const MAX_STEPS = 5000;   // nodes run between two picks before the runner calls it a stuck loop

  class Runner {
    /**
     * @param {object} doc - Hermes doc (tree)
     * @param {{ vars?: object }} o - starting values over the file's own
     */
    constructor(doc, o = {}) {
      this.doc = doc;
      this.index = Dialogs.index(doc);
      this.vars = Runner.initialVars(doc, o.vars);
      this.picked = new Set();
      this.stack = [];
      this.log = [];
      this.options = [];
      this.ended = false;
      this.history = [];
    }

    static initialVars(doc, extra = {}) {
      const vars = {};
      for(const v of doc.vars) {
        vars[v.name] = Cond.value(v.init);
      }
      return { ...vars, ...extra };
    }

    //#region [ Starting ]
    /** Starts a dialog (by id) from its first node. */
    startDialog(dialogId) {
      const dialog = this.doc.dialogs.find(d => d.id === dialogId);
      if(!dialog) throw new Error(`no dialog "${dialogId}"`);
      this.stack = [{ list: dialog.nodes, index: 0 }];
      return this.advance();
    }

    /** Starts at any node (its ancestors' continuations are kept). */
    startAt(nodeId) {
      this.stack = this.frames(nodeId);
      return this.advance();
    }

    /** Stack frames that run `nodeId` next and then go on as if it was reached normally. */
    frames(nodeId) {
      const at = this.index.get(nodeId);
      if(!at) throw new Error(`no node "${nodeId}"`);
      const chain = [];
      let parent = at.parent;
      while(parent) {
        chain.unshift(this.index.get(parent.id));
        parent = this.index.get(parent.id).parent;
      }
      const frames = chain.map(a => ({ list: a.list, index: Runner.after(a.list, a.index) }));
      frames.push({ list: at.list, index: at.index });
      return frames;
    }

    /** Index after a node; after a choice that is after its whole menu. */
    static after(list, index) {
      if(list[index].kind !== 'choice') return index + 1;
      let end = index;
      while(end < list.length && list[end].kind === 'choice') end++;
      return end;
    }
    //#endregion

    //#region [ Running ]
    /** Runs until a menu or the end. Returns the new log entries. */
    advance() {
      const from = this.log.length;
      this.options = [];
      for(let steps = 0; steps < MAX_STEPS; steps++) {
        const done = this.#step();
        if(done) return this.log.slice(from);
      }
      this.#finish('error', 'Stuck: too many nodes without a choice (a jump loop?)');
      return this.log.slice(from);
    }

    /** One node. Returns true when the runner must stop (menu or end). */
    #step() {
      const frame = this.stack[this.stack.length - 1];
      if(!frame) {
        this.#finish('end', '');
        return true;
      }
      if(frame.index >= frame.list.length) {
        this.stack.pop();
        return false;
      }
      const node = frame.list[frame.index];
      if(node.kind === 'choice') return this.#menu(frame);
      frame.index++;
      if(!this.holds(node.cond)) return false;
      if(node.kind === 'line') {
        this.#say(node);
        if(node.children.length) this.stack.push({ list: node.children, index: 0 });
        return false;
      }
      this.#events(node);
      if(node.kind === 'end') {
        this.#finish('end', node.text);
        return true;
      }
      return this.#jump(node);
    }

    #say(node) {
      this.log.push({ type: 'line', id: node.id, speaker: node.speaker, text: node.text });
      this.#events(node);
    }

    #events(node) {
      if(!node.events) return;
      let fired = [];
      try {
        fired = Cond.fire(node.events, this.vars);
      }
      catch(err) {
        this.log.push({ type: 'warn', id: node.id, text: err.message });
        return;
      }
      for(const e of fired) {
        this.log.push({ type: 'event', id: node.id, event: e.text, emit: e.type === 'emit' });
      }
    }

    /** A condition that does not parse counts as false (the validator reports it). */
    holds(text) {
      try {
        return Cond.holds(text, this.vars);
      }
      catch {
        return false;
      }
    }

    #jump(node) {
      if(!this.index.has(node.to)) {
        this.#finish('error', `Jump to a missing node "${node.to}"`);
        return true;
      }
      this.log.push({ type: 'jump', id: node.id, to: node.to });
      this.stack = this.frames(node.to);
      return false;
    }

    /** Collects the menu that starts at frame.index; skips it when no choice is available. */
    #menu(frame) {
      const end = Runner.after(frame.list, frame.index);
      const group = frame.list.slice(frame.index, end);
      frame.index = end;
      const open = group.filter(c => this.available(c));
      if(!open.length) return false;
      this.options = open;
      return true;
    }

    available(choice) {
      if(choice.once && this.picked.has(choice.id)) return false;
      return this.holds(choice.cond);
    }

    #finish(type, text) {
      this.ended = true;
      this.options = [];
      this.stack = [];
      this.log.push({ type, text });
    }
    //#endregion

    //#region [ Picking ]
    /** Picks option `k` (0-based) and runs on. */
    pick(k) {
      const choice = this.options[k];
      if(!choice) throw new Error(`no option ${k + 1}`);
      this.history.push(this.#snapshot());
      this.picked.add(choice.id);
      this.log.push({ type: 'choice', id: choice.id, text: choice.text });
      this.#events(choice);
      if(choice.children.length) this.stack.push({ list: choice.children, index: 0 });
      return this.advance();
    }

    /** Back to the menu before the last pick. */
    back() {
      const snap = this.history.pop();
      if(!snap) return false;
      this.vars = snap.vars;
      this.picked = new Set(snap.picked);
      this.stack = snap.stack;
      this.log = this.log.slice(0, snap.log);
      this.options = snap.options;
      this.ended = false;
      return true;
    }

    #snapshot() {
      return {
        vars: { ...this.vars },
        picked: [...this.picked],
        stack: this.stack.map(f => ({ ...f })),
        log: this.log.length,
        options: [...this.options],
      };
    }
    //#endregion

    /**
     * Plays a dialog with a list of picks (1-based) and returns the log; stops when the picks run out.
     * @returns {{ log, options, ended, vars }}
     */
    static script(doc, dialogId, picks = [], o = {}) {
      const runner = new Runner(doc, o);
      runner.startDialog(dialogId);
      for(const k of picks) {
        if(runner.ended || !runner.options.length) break;
        runner.pick(k - 1);
      }
      return { log: runner.log, options: runner.options, ended: runner.ended, vars: runner.vars };
    }
  }

  DAE.Runner = Runner;
});
