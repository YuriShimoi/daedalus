/**
 * Hermes dialog file. In memory each dialog is a tree of nodes; on disk the nodes are one flat TOON
 * table in outline order, each row naming its dialog and its parent.
 *
 * Nodes run like an outline read top to bottom: siblings in order, a node's children right after it.
 * Kinds: line (a speaker says text), choice (consecutive choices make a menu; children = that branch),
 * jump (go to node `to`, any dialog), end (stop).
 */
DAE_CORE(DAE => {
  const { Toon } = DAE;

  const KINDS = ['line', 'choice', 'jump', 'end'];
  const COLORS = ['#50FA7B', '#8BE9FD', '#FF79C6', '#FFB86C', '#BD93F9', '#F1FA8C', '#FF5555'];
  const ID = /^[A-Za-z_][\w-]*$/;

  class Dialogs {
    static KINDS = KINDS;
    static COLORS = COLORS;

    //#region [ Making ]
    static empty() {
      const doc = {
        app: 'hermes',
        version: 1,
        title: 'untitled',
        speakers: [{ id: 'npc', name: 'NPC', color: COLORS[0] }],
        vars: [],
        dialogs: [],
      };
      const dialog = Dialogs.addDialog(doc, 'main', 'Main');
      dialog.nodes.push(Dialogs.node(doc, { kind: 'line', speaker: 'npc', text: 'Hello there.' }));
      return doc;
    }

    /** A node with a free id (or the given one). */
    static node(doc, fields = {}) {
      const kind = KINDS.includes(fields.kind) ? fields.kind : 'line';
      const node = {
        id: fields.id ?? Dialogs.freeId(doc),
        kind,
        speaker: fields.speaker ?? '',
        text: fields.text ?? '',
        cond: fields.cond ?? '',
        events: fields.events ?? '',
        once: !!fields.once,
        to: fields.to ?? '',
        children: fields.children ?? [],
      };
      return node;
    }

    static addDialog(doc, id, title) {
      const dialog = { id: Dialogs.freeDialogId(doc, id), title: title ?? id, nodes: [] };
      doc.dialogs.push(dialog);
      return dialog;
    }

    /** First unused `n<k>` id. */
    static freeId(doc) {
      const used = new Set(Dialogs.allNodes(doc).map(n => n.id));
      let k = used.size + 1;
      while(used.has(`n${k}`)) k++;
      return `n${k}`;
    }

    static freeDialogId(doc, wanted = 'dialog') {
      const used = new Set(doc.dialogs.map(d => d.id));
      if(!used.has(wanted)) return wanted;
      let k = 2;
      while(used.has(`${wanted}${k}`)) k++;
      return `${wanted}${k}`;
    }

    static validId(id) {
      return ID.test(String(id));
    }
    //#endregion

    //#region [ Walking ]
    /** Every node of every dialog, in outline order. */
    static allNodes(doc) {
      const out = [];
      for(const dialog of doc.dialogs) {
        Dialogs.walk(dialog.nodes, node => out.push(node));
      }
      return out;
    }

    /** Calls fn(node, depth, parent, list, index) for a list and every descendant, in outline order. */
    static walk(list, fn, depth = 0, parent = null) {
      list.forEach((node, index) => {
        fn(node, depth, parent, list, index);
        Dialogs.walk(node.children, fn, depth + 1, node);
      });
    }

    /**
     * Where every node lives.
     * @returns {Map<string, {node, parent, list, index, depth, dialog}>}
     */
    static index(doc) {
      const map = new Map();
      for(const dialog of doc.dialogs) {
        Dialogs.walk(dialog.nodes, (node, depth, parent, list, index) => {
          map.set(node.id, { node, parent, list, index, depth, dialog });
        });
      }
      return map;
    }

    static find(doc, id) {
      return Dialogs.index(doc).get(id) ?? null;
    }
    //#endregion

    //#region [ Tree edits ]
    /** Inserts `node` as the next sibling of `afterId` (or first in the dialog when null). */
    static insertAfter(doc, dialogId, afterId, node) {
      if(afterId === null) {
        const dialog = doc.dialogs.find(d => d.id === dialogId);
        dialog.nodes.unshift(node);
        return node;
      }
      const at = Dialogs.find(doc, afterId);
      at.list.splice(at.index + 1, 0, node);
      return node;
    }

    static addChild(doc, parentId, node) {
      const at = Dialogs.find(doc, parentId);
      at.node.children.push(node);
      return node;
    }

    /** Removes a node and its children. */
    static remove(doc, id) {
      const at = Dialogs.find(doc, id);
      if(!at) return null;
      at.list.splice(at.index, 1);
      return at.node;
    }

    /** Becomes the last child of its previous sibling. */
    static indent(doc, id) {
      const at = Dialogs.find(doc, id);
      if(!at || at.index === 0) return false;
      const target = at.list[at.index - 1];
      at.list.splice(at.index, 1);
      target.children.push(at.node);
      return true;
    }

    /** Becomes the next sibling of its parent; the siblings after it become its children. */
    static outdent(doc, id) {
      const at = Dialogs.find(doc, id);
      if(!at || !at.parent) return false;
      const parentAt = Dialogs.find(doc, at.parent.id);
      const after = at.list.splice(at.index + 1);
      at.list.splice(at.index, 1);
      at.node.children.push(...after);
      parentAt.list.splice(parentAt.index + 1, 0, at.node);
      return true;
    }

    /** Swaps with the previous (-1) or next (+1) sibling. */
    static move(doc, id, step) {
      const at = Dialogs.find(doc, id);
      if(!at) return false;
      const to = at.index + step;
      if(to < 0 || to >= at.list.length) return false;
      const other = at.list[to];
      at.list[to] = at.node;
      at.list[at.index] = other;
      return true;
    }

    /** Renames a node and every jump that points at it. */
    static rename(doc, id, next) {
      if(!Dialogs.validId(next)) throw new Error(`"${next}" is not a valid id (letters, digits, _ and -)`);
      const index = Dialogs.index(doc);
      if(index.has(next)) throw new Error(`id "${next}" is taken`);
      const at = index.get(id);
      at.node.id = next;
      for(const node of Dialogs.allNodes(doc)) {
        if(node.kind === 'jump' && node.to === id) node.to = next;
      }
    }

    /** Deep copy of a subtree with fresh ids. */
    static copy(doc, node) {
      const out = Dialogs.node(doc, { ...node, id: undefined, children: [] });
      const used = new Set(Dialogs.allNodes(doc).map(n => n.id));
      used.add(out.id);
      const fresh = source => {
        const copyNode = { ...source, children: [] };
        let k = used.size + 1;
        while(used.has(`n${k}`)) k++;
        copyNode.id = `n${k}`;
        used.add(copyNode.id);
        copyNode.children = source.children.map(fresh);
        return copyNode;
      };
      out.children = node.children.map(fresh);
      return out;
    }
    //#endregion

    //#region [ Files ]
    static parse(text) {
      const trimmed = text.trimStart();
      const raw = trimmed.startsWith('{') ? JSON.parse(text) : Toon.decode(text);
      return Dialogs.fromDoc(raw);
    }

    static stringify(doc) {
      return Toon.encode(Dialogs.toDoc(doc));
    }

    /** Tree -> file doc (flat node rows). Empty fields are left out. */
    static toDoc(doc) {
      const nodes = [];
      for(const dialog of doc.dialogs) {
        Dialogs.walk(dialog.nodes, (node, depth, parent) => {
          nodes.push(Dialogs.#row(node, dialog.id, parent));
        });
      }
      return {
        app: 'hermes',
        version: 1,
        title: doc.title,
        speakers: doc.speakers.map(s => ({ id: s.id, name: s.name, color: s.color })),
        vars: doc.vars.map(v => ({ name: v.name, init: v.init })),
        dialogs: doc.dialogs.map(d => ({ id: d.id, title: d.title })),
        nodes,
      };
    }

    static #row(node, dialogId, parent) {
      return {
        id: node.id,
        dialog: dialogId,
        parent: parent ? parent.id : undefined,
        kind: node.kind,
        speaker: node.speaker || undefined,
        text: node.text || undefined,
        cond: node.cond || undefined,
        events: node.events || undefined,
        once: node.once ? true : undefined,
        to: node.to || undefined,
      };
    }

    /** File doc (flat rows, or already a tree) -> tree. */
    static fromDoc(raw) {
      const doc = {
        app: 'hermes',
        version: 1,
        title: raw.title ? String(raw.title) : 'untitled',
        speakers: (raw.speakers ?? []).map((s, i) => Dialogs.#speaker(s, i)),
        vars: (raw.vars ?? []).map(v => ({ name: String(v.name), init: v.init ?? 0 })),
        dialogs: (raw.dialogs ?? []).map(d => Dialogs.#dialog(d)),
      };
      const byId = new Map();
      const rows = raw.nodes ?? [];
      for(const row of rows) {
        const node = Dialogs.#fromRow(row);
        byId.set(node.id, { node, row });
      }
      for(const { node, row } of byId.values()) {
        Dialogs.#attach(doc, byId, node, row);
      }
      return doc;
    }

    static #dialog(d) {
      const id = String(d.id);
      const title = d.title ? String(d.title) : id;
      return { id, title, nodes: [] };
    }

    static #speaker(s, i) {
      const color = s.color ? String(s.color) : COLORS[i % COLORS.length];
      return { id: String(s.id), name: s.name ? String(s.name) : String(s.id), color };
    }

    static #fromRow(row) {
      const kind = KINDS.includes(row.kind) ? row.kind : 'line';
      return {
        id: String(row.id),
        kind,
        speaker: row.speaker ? String(row.speaker) : '',
        text: row.text === undefined || row.text === null ? '' : String(row.text),
        cond: row.cond ? String(row.cond) : '',
        events: row.events ? String(row.events) : '',
        once: row.once === true || row.once === 'true',
        to: row.to ? String(row.to) : '',
        children: [],
      };
    }

    static #attach(doc, byId, node, row) {
      if(row.parent && byId.has(String(row.parent))) {
        byId.get(String(row.parent)).node.children.push(node);
        return;
      }
      let dialog = doc.dialogs.find(d => d.id === String(row.dialog));
      if(!dialog) dialog = Dialogs.addDialog(doc, String(row.dialog ?? 'main'));
      dialog.nodes.push(node);
    }
    //#endregion
  }

  DAE.Dialogs = Dialogs;
});
