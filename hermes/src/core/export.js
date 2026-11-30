/** Exports: runtime JSON (nodes by id with child ids), a readable Markdown script, and stats. */
DAE_CORE(DAE => {
  const { Dialogs, Flow } = DAE;

  class DialogExport {
    /**
     * Runtime JSON for a game: { title, speakers, vars, dialogs: [{ id, title, first }],
     * nodes: { id: { kind, dialog, speaker, text, cond, events, once, to, children: [ids] } } }
     */
    static json(doc) {
      const nodes = {};
      for(const dialog of doc.dialogs) {
        Dialogs.walk(dialog.nodes, node => {
          nodes[node.id] = DialogExport.#runtimeNode(node, dialog.id);
        });
      }
      const out = {
        title: doc.title,
        speakers: doc.speakers,
        vars: doc.vars,
        dialogs: doc.dialogs.map(d => {
          const first = d.nodes.map(n => n.id);
          return { id: d.id, title: d.title, first };
        }),
        nodes,
      };
      return JSON.stringify(out, null, 2);
    }

    static #runtimeNode(node, dialogId) {
      const out = { kind: node.kind, dialog: dialogId };
      const fields = ['speaker', 'text', 'cond', 'events', 'to'];
      for(const key of fields) {
        if(node[key]) out[key] = node[key];
      }
      if(node.once) out.once = true;
      if(node.children.length) out.children = node.children.map(c => c.id);
      return out;
    }

    /** Screenplay-like Markdown: lines, choices as nested items, jumps, conditions and events. */
    static markdown(doc) {
      const names = new Map(doc.speakers.map(s => [s.id, s.name]));
      const out = [`# ${doc.title}`, ''];
      for(const dialog of doc.dialogs) {
        out.push(`## ${dialog.title}`, '');
        Dialogs.walk(dialog.nodes, (node, depth) => {
          out.push(DialogExport.#mdLine(node, depth, names));
        });
        out.push('');
      }
      return out.join('\n');
    }

    static #mdLine(node, depth, names) {
      const pad = '  '.repeat(depth);
      const cond = node.cond ? ` *(if ${node.cond})*` : '';
      const events = node.events ? ` \`${node.events}\`` : '';
      const anchor = ` <sub>${node.id}</sub>`;
      if(node.kind === 'choice') {
        const once = node.once ? ' *(once)*' : '';
        return `${pad}- **>** ${node.text}${once}${cond}${events}${anchor}`;
      }
      if(node.kind === 'jump') return `${pad}- → *${node.to}*${cond}${events}${anchor}`;
      if(node.kind === 'end') return `${pad}- **END**${cond}${events}${anchor}`;
      const who = node.speaker ? `**${names.get(node.speaker) ?? node.speaker}:** ` : '';
      return `${pad}- ${who}${node.text}${cond}${events}${anchor}`;
    }

    /** Counts: nodes per kind, words per speaker, menus, loops and endings. */
    static stats(doc) {
      const all = Dialogs.allNodes(doc);
      const kinds = { line: 0, choice: 0, jump: 0, end: 0 };
      const words = {};
      for(const node of all) {
        kinds[node.kind]++;
        if(node.kind !== 'line' && node.kind !== 'choice') continue;
        const who = node.kind === 'choice' ? '(player)' : node.speaker || '(narration)';
        const count = node.text.trim() ? node.text.trim().split(/\s+/).length : 0;
        words[who] = (words[who] ?? 0) + count;
      }
      const flow = Flow.build(doc);
      const jumps = all.filter(n => n.kind === 'jump' && flow.index.has(n.to));
      const loops = jumps.filter(n => Flow.loops(flow, n.id, n.to)).length;
      let endings = 0;
      for(const list of flow.next.values()) {
        if(list.includes(Flow.EXIT)) endings++;
      }
      return { dialogs: doc.dialogs.length, nodes: all.length, kinds, words, loops, endings };
    }
  }

  DAE.DialogExport = DialogExport;
});
