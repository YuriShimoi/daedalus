/** Checks a Hermes doc: broken jumps, bad conditions or events, unknown names, unreachable nodes, loops. */
DAE_CORE(DAE => {
  const { Dialogs, Cond, Flow } = DAE;

  class DialogCheck {
    /** @returns {Array<{ level: 'error'|'warn', id: string|null, text: string }>} */
    static run(doc) {
      const issues = [];
      const add = (level, id, text) => issues.push({ level, id, text });
      DialogCheck.#ids(doc, add);
      const names = DialogCheck.#nodes(doc, add);
      DialogCheck.#vars(doc, names, add);
      DialogCheck.#flow(doc, add);
      for(const dialog of doc.dialogs) {
        if(!dialog.nodes.length) add('warn', null, `Dialog "${dialog.title}" is empty`);
      }
      return issues;
    }

    static #ids(doc, add) {
      const seen = new Set();
      for(const node of Dialogs.allNodes(doc)) {
        if(seen.has(node.id)) add('error', node.id, `Two nodes use the id "${node.id}"`);
        seen.add(node.id);
      }
    }

    /** Per node checks; returns the variable names read and written. */
    static #nodes(doc, add) {
      const index = Dialogs.index(doc);
      const speakers = new Set(doc.speakers.map(s => s.id));
      const read = new Map();
      const written = new Set();
      for(const node of Dialogs.allNodes(doc)) {
        const id = node.id;
        const talks = node.kind === 'line' || node.kind === 'choice';
        if(talks && !node.text.trim()) add('warn', id, `${node.kind === 'line' ? 'Line' : 'Choice'} without text`);
        if(node.speaker && !speakers.has(node.speaker)) add('warn', id, `Unknown speaker "${node.speaker}"`);
        if(node.kind === 'jump') DialogCheck.#jump(node, index, add);
        const deadEnd = node.kind === 'jump' || node.kind === 'end';
        if(deadEnd && node.children.length) add('warn', id, `The children of a ${node.kind} never run`);
        DialogCheck.#names(node, read, written, add);
      }
      return { read, written };
    }

    static #jump(node, index, add) {
      if(!node.to) {
        add('error', node.id, 'Jump without a target');
        return;
      }
      if(!index.has(node.to)) add('error', node.id, `Jump to a missing node "${node.to}"`);
    }

    static #names(node, read, written, add) {
      try {
        for(const c of Cond.parse(node.cond)) {
          if(!read.has(c.name)) read.set(c.name, node.id);
        }
      }
      catch(err) {
        add('error', node.id, err.message);
      }
      try {
        for(const e of Cond.events(node.events)) {
          if(e.type !== 'emit') written.add(e.name);
        }
      }
      catch(err) {
        add('error', node.id, err.message);
      }
    }

    static #vars(doc, names, add) {
      const declared = new Set(doc.vars.map(v => v.name));
      for(const [name, id] of names.read) {
        if(declared.has(name) || names.written.has(name)) continue;
        add('warn', id, `"${name}" is read but never declared or set`);
      }
    }

    static #flow(doc, add) {
      const flow = Flow.build(doc);
      const reach = Flow.reachable(flow);
      const exits = Flow.canExit(flow);
      for(const node of Dialogs.allNodes(doc)) {
        if(!reach.has(node.id)) {
          add('warn', node.id, 'Unreachable: nothing leads here');
          continue;
        }
        const broken = node.kind === 'jump' && !flow.index.has(node.to);
        const stuck = !exits.has(node.id) && node.kind === 'jump' && !broken;
        if(stuck) add('warn', node.id, 'Loop with no way out: the dialog can never end from here');
      }
    }
  }

  DAE.DialogCheck = DialogCheck;
});
