/**
 * Outline editor for the open dialog: one row per node, typed in place, shaped with the keyboard
 * (Enter, Tab, Alt+arrows, Ctrl+1..4). Jump rows edit their target id with a list of every id.
 */
(DAE => {
  const { App, Dialogs, Dom, Menu, Icons } = DAE;

  const KIND_ICON = { line: 'comment', choice: 'reply', jump: 'arrow-turn-up', end: 'circle-stop' };
  const KIND_KEYS = { 1: 'line', 2: 'choice', 3: 'jump', 4: 'end' };
  const INDENT_PX = 18;
  const KEYS = [
    'Enter: next node',
    'Ctrl+Enter: child',
    'Tab / Shift+Tab: indent',
    'Alt+Up / Down: move',
    'Ctrl+1 to 4: line, choice, jump, end',
    'Ctrl+Del: delete',
    'Up / Down: rows',
  ];

  class Tree {
    static $tree = document.getElementById('tree');
    static focusId = null;

    static init() {
      App.on(reason => Tree.update(reason));
      const $list = document.createElement('datalist');
      $list.id = 'node-ids';
      document.body.append($list);
    }

    static update(reason) {
      if(App.source === 'tree' && reason === 'change') {
        Tree.marks();
        return;
      }
      if(App.source === 'tree' && reason === 'select') {
        Tree.highlight();
        return;
      }
      Tree.render();
    }

    //#region [ Rendering ]
    static render() {
      Tree.head();
      const $tree = Tree.$tree;
      $tree.textContent = '';
      const dialog = App.dialog;
      if(!dialog) {
        $tree.append(Dom.el('div', 'empty', 'No dialog open.'));
        return;
      }
      if(!dialog.nodes.length) {
        $tree.append(Dom.el('div', 'empty', 'Empty dialog. Use "Node" above to start it.'));
      }
      Tree.rows(dialog.nodes, 0);
      Tree.ids();
      Tree.highlight();
      Tree.refocus();
    }

    static head() {
      const $head = document.getElementById('tree-head');
      $head.textContent = '';
      $head.append(Dom.el('h2', '', App.dialog?.title ?? ''));
      $head.append(Dom.el('span', 'sp'));
      $head.append(
        Dom.button('plus', 'Node', 'Add a line at the end of the dialog', () => Tree.addAtEnd()),
        Dom.button('compress', '', 'Fold all', () => Tree.foldAll(true)),
        Dom.button('expand', '', 'Unfold all', () => Tree.foldAll(false)),
        Dom.help(KEYS.join('\n')),
      );
    }

    static rows(list, depth) {
      for(const node of list) {
        Tree.$tree.append(Tree.row(node, depth));
        if(App.folded.has(node.id)) continue;
        Tree.rows(node.children, depth + 1);
      }
    }

    static row(node, depth) {
      const $row = Dom.el('div', `node k-${node.kind}`);
      $row.dataset.id = node.id;
      $row.style.paddingLeft = `${depth * INDENT_PX + 4}px`;
      $row.classList.toggle('folded', App.folded.has(node.id));
      $row.append(Tree.#fold(node), Tree.#kind(node));
      if(node.kind === 'line') $row.append(Tree.#who(node));
      $row.append(Tree.#field(node));
      if(node.kind === 'jump') $row.append(Tree.#go(node));
      Tree.#tags(node).forEach($t => $row.append($t));
      $row.append(Dom.el('span', 'dot'));
      $row.append(Dom.el('span', 'nid', node.id));
      $row.onmousedown = e => {
        if(e.target.closest('input, button')) return;
        App.select(node.id, 'tree');
      };
      Tree.#mark($row, node.id);
      return $row;
    }

    static #fold(node) {
      if(!node.children.length) return Dom.el('span', 'fold');
      const $b = Dom.button('chevron-down', '', 'Fold', () => {
        if(App.folded.has(node.id)) App.folded.delete(node.id);
        else App.folded.add(node.id);
        Tree.render();
      });
      $b.className = 'fold';
      $b.tabIndex = -1;
      return $b;
    }

    static #kind(node) {
      const $k = Dom.el('span', 'kind');
      $k.innerHTML = Icons.html(KIND_ICON[node.kind]);
      $k.title = `${node.kind} (click to change)`;
      $k.onclick = e => {
        const rows = Dialogs.KINDS.map((kind, i) => {
          const set = () => Tree.setKind(node.id, kind);
          return [KIND_ICON[kind], kind, set, { on: kind === node.kind, key: `Ctrl+${i + 1}` }];
        });
        Menu.show(e.clientX, e.clientY, rows);
      };
      return $k;
    }

    static #who(node) {
      const speaker = App.speaker(node.speaker);
      const name = speaker ? speaker.name : node.speaker || 'narration';
      const $who = Dom.el('span', 'who', name);
      $who.classList.toggle('none', !node.speaker);
      if(speaker) $who.style.setProperty('--dot', speaker.color);
      $who.onclick = e => Tree.speakerMenu(node, e.clientX, e.clientY);
      return $who;
    }

    /** Text input (line, choice, end) or target input (jump). */
    static #field(node) {
      const $in = document.createElement('input');
      $in.className = 'text';
      const jump = node.kind === 'jump';
      $in.value = jump ? node.to : node.text;
      if(jump) {
        $in.setAttribute('list', 'node-ids');
        $in.placeholder = 'target id';
        $in.classList.add('mono');
      }
      else {
        $in.placeholder = Tree.#placeholder(node.kind);
      }
      $in.oninput = () => Tree.typed(node.id, jump ? 'to' : 'text', $in.value);
      $in.onfocus = () => {
        if(App.selected !== node.id) App.select(node.id, 'tree');
      };
      $in.onkeydown = e => Tree.key(e, node.id);
      return $in;
    }

    static #placeholder(kind) {
      if(kind === 'choice') return 'what the player says';
      if(kind === 'end') return 'end note (optional)';
      return 'line';
    }

    static #go(node) {
      const $go = Dom.button('arrow-right', '', 'Go to the target', () => {
        if(Dialogs.find(App.doc, node.to)) App.select(node.to);
      });
      $go.className = 'fold';
      $go.tabIndex = -1;
      return $go;
    }

    static #tags(node) {
      const tags = [];
      const tag = (cls, icon, text, tip) => {
        const $t = Dom.el('span', `tag ${cls}`);
        $t.innerHTML = Icons.html(icon);
        $t.title = `${tip}: ${text}`;
        tags.push($t);
      };
      if(node.cond) tag('cond', 'code-branch', node.cond, 'Shown only when this holds');
      if(node.events) tag('events', 'bolt', node.events, 'Events fired here');
      if(node.once) tag('once', 'eye-slash', 'once', 'Hidden after it was picked');
      return tags;
    }

    /** Issue dot and tooltip of a row. */
    static #mark($row, id) {
      const issues = App.issuesOf(id);
      const $dot = $row.querySelector('.dot');
      $dot.className = 'dot';
      $dot.title = issues.map(i => i.text).join('\n');
      if(!issues.length) return;
      const worst = issues.some(i => i.level === 'error') ? 'error' : 'warn';
      $dot.classList.add(worst);
    }

    static marks() {
      for(const $row of Tree.$tree.querySelectorAll('.node')) Tree.#mark($row, $row.dataset.id);
      Tree.ids();
    }

    static highlight() {
      for(const $row of Tree.$tree.querySelectorAll('.node')) {
        const on = $row.dataset.id === App.selected;
        $row.classList.toggle('on', on);
        if(on && App.source !== 'tree') $row.scrollIntoView({ block: 'nearest' });
      }
    }

    /** Fills the jump target suggestions. */
    static ids() {
      const $list = document.getElementById('node-ids');
      $list.textContent = '';
      for(const node of Dialogs.allNodes(App.doc)) {
        if(node.kind === 'jump') continue;
        const label = node.text ? node.text.slice(0, 40) : node.kind;
        $list.append(new Option(label, node.id));
      }
    }

    static refocus() {
      if(!Tree.focusId) return;
      const $in = Tree.$tree.querySelector(`.node[data-id="${Tree.focusId}"] .text`);
      Tree.focusId = null;
      if(!$in) return;
      $in.focus();
      const end = $in.value.length;
      $in.setSelectionRange(end, end);
    }
    //#endregion

    //#region [ Edits ]
    static typed(id, field, value) {
      App.edit(() => {
        Dialogs.find(App.doc, id).node[field] = value;
      }, `${field}:${id}`, 'tree');
    }

    static setKind(id, kind) {
      Tree.focusId = id;
      App.edit(() => {
        const node = Dialogs.find(App.doc, id).node;
        node.kind = kind;
        if(kind !== 'line') node.speaker = '';
      });
    }

    static speakerMenu(node, x, y) {
      const rows = App.doc.speakers.map(s => {
        const pick = () => Tree.setSpeaker(node.id, s.id);
        return ['user', s.name, pick, { on: s.id === node.speaker }];
      });
      rows.push('-', ['comment', 'Narration (no speaker)', () => Tree.setSpeaker(node.id, '')]);
      Menu.show(x, y, rows);
    }

    static setSpeaker(id, speaker) {
      App.edit(() => {
        Dialogs.find(App.doc, id).node.speaker = speaker;
      });
    }

    /** The speaker of the closest line at or above a node (new lines keep talking to the same person). */
    static lastSpeaker(id) {
      let at = Dialogs.find(App.doc, id);
      while(at) {
        const lines = [at.node, ...at.list.slice(0, at.index).reverse()];
        const line = lines.find(n => n.kind === 'line' && n.speaker);
        if(line) return line.speaker;
        at = at.parent ? Dialogs.find(App.doc, at.parent.id) : null;
      }
      return App.doc.speakers[0]?.id ?? '';
    }

    static addSibling(id) {
      const at = Dialogs.find(App.doc, id);
      const kind = at.node.kind === 'choice' ? 'choice' : 'line';
      const speaker = kind === 'line' ? Tree.lastSpeaker(id) : '';
      Tree.insert(doc => {
        const node = Dialogs.node(doc, { kind, speaker });
        return Dialogs.insertAfter(doc, App.dialogId, id, node);
      });
    }

    static addChild(id) {
      const at = Dialogs.find(App.doc, id);
      const first = at.node.children[0];
      let kind = at.node.kind === 'line' ? 'choice' : 'line';
      if(first) kind = first.kind === 'choice' ? 'choice' : 'line';
      const speaker = kind === 'line' ? Tree.lastSpeaker(id) : '';
      App.folded.delete(id);
      Tree.insert(doc => Dialogs.addChild(doc, id, Dialogs.node(doc, { kind, speaker })));
    }

    static addAtEnd() {
      const dialog = App.dialog;
      if(!dialog) return;
      const last = dialog.nodes[dialog.nodes.length - 1];
      if(last) {
        Tree.addSibling(last.id);
        return;
      }
      const speaker = App.doc.speakers[0]?.id ?? '';
      Tree.insert(doc => Dialogs.insertAfter(doc, dialog.id, null, Dialogs.node(doc, { speaker })));
    }

    /** Runs an insert edit, then selects and focuses the new node. */
    static insert(make) {
      let node = null;
      App.edit(doc => {
        node = make(doc);
      });
      Tree.focusId = node.id;
      App.select(node.id);
    }

    static shape(id, fn) {
      Tree.focusId = id;
      let moved = false;
      App.edit(doc => {
        moved = fn(doc);
      });
      if(!moved) Tree.refocus();
    }

    static remove(id, focusPrevious = true) {
      const visible = Tree.visibleIds();
      const i = visible.indexOf(id);
      const before = visible[i - 1] ?? visible[i + 1];
      const near = focusPrevious ? before : visible[i + 1];
      App.edit(doc => {
        Dialogs.remove(doc, id);
      });
      if(!near) return;
      Tree.focusId = near;
      App.select(near);
    }

    static duplicate(id) {
      Tree.insert(doc => {
        const at = Dialogs.find(doc, id);
        const copy = Dialogs.copy(doc, at.node);
        at.list.splice(at.index + 1, 0, copy);
        return copy;
      });
    }

    static foldAll(fold) {
      App.folded.clear();
      if(fold) {
        for(const node of Dialogs.allNodes(App.doc)) {
          if(node.children.length) App.folded.add(node.id);
        }
      }
      Tree.render();
    }

    static visibleIds() {
      return [...Tree.$tree.querySelectorAll('.node')].map($r => $r.dataset.id);
    }
    //#endregion

    //#region [ Keys ]
    static key(e, id) {
      const action = Tree.#action(e, id);
      if(action) {
        e.preventDefault();
        e.stopPropagation();
        action();
        return;
      }
      if(e.key === 'Escape') e.target.blur();
    }

    /** The edit a key press asks for, or null. */
    static #action(e, id) {
      const ctrl = e.ctrlKey || e.metaKey;
      const shape = fn => () => Tree.shape(id, fn);
      if(e.key === 'Enter' && ctrl) return () => Tree.addChild(id);
      if(e.key === 'Enter') return () => Tree.addSibling(id);
      if(e.key === 'Tab' && e.shiftKey) return shape(doc => Dialogs.outdent(doc, id));
      if(e.key === 'Tab') return shape(doc => Dialogs.indent(doc, id));
      if(e.altKey && e.key === 'ArrowUp') return shape(doc => Dialogs.move(doc, id, -1));
      if(e.altKey && e.key === 'ArrowDown') return shape(doc => Dialogs.move(doc, id, 1));
      if(e.key === 'ArrowUp') return () => Tree.#focusStep(id, -1);
      if(e.key === 'ArrowDown') return () => Tree.#focusStep(id, 1);
      if(ctrl && KIND_KEYS[e.key]) return () => Tree.setKind(id, KIND_KEYS[e.key]);
      if(ctrl && e.key === 'Delete') return () => Tree.remove(id);
      if(ctrl && e.key.toLowerCase() === 'd') return () => Tree.duplicate(id);
      const node = Dialogs.find(App.doc, id)?.node;
      const empty = e.target.value === '' && node && !node.children.length;
      if(e.key === 'Backspace' && empty) return () => Tree.remove(id);
      return null;
    }

    static #focusStep(id, step) {
      const visible = Tree.visibleIds();
      const next = visible[visible.indexOf(id) + step];
      if(!next) return;
      Tree.focusId = next;
      Tree.refocus();
    }
    //#endregion
  }

  DAE.Tree = Tree;
})(globalThis.DAE ??= {});
