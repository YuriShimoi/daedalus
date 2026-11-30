/** Side panel tabs: Node (every field of the selected node), Play, and Issues. */
(DAE => {
  const { App, Dialogs, Dom } = DAE;

  const TABS = [
    { id: 'node', icon: 'pen', label: 'Node' },
    { id: 'play', icon: 'play', label: 'Play' },
    { id: 'issues', icon: 'triangle-exclamation', label: 'Issues' },
  ];

  const COND_HELP = 'Shown only when every part holds. Parts joined by +: met · !met · gold>=5 · name=bob';
  const EVENT_HELP = 'Fired when the node is shown or picked. Parts joined by +: '
    + 'set:met · set:gold=5 · add:gold=-2 · emit:open_gate';

  class Inspector {
    static tab = 'node';
    static $pane = document.getElementById('side-pane');

    static init() {
      const $tabs = document.getElementById('tabs');
      for(const tab of TABS) {
        const $b = Dom.button(tab.icon, tab.label, '', () => Inspector.show(tab.id));
        $b.dataset.tab = tab.id;
        $tabs.append($b);
      }
      App.on(() => {
        if(App.source === 'inspector') return;
        Inspector.render();
      });
      Inspector.show('node');
    }

    static show(id) {
      Inspector.tab = id;
      for(const $b of document.querySelectorAll('#tabs button')) {
        $b.classList.toggle('on', $b.dataset.tab === id);
      }
      Inspector.render();
    }

    static render() {
      if(Inspector.tab === 'play') {
        DAE.Play.render(Inspector.$pane);
        return;
      }
      Inspector.$pane.textContent = '';
      if(Inspector.tab === 'issues') Inspector.issues();
      else Inspector.node();
    }

    //#region [ Node ]
    static node() {
      const $pane = Inspector.$pane;
      const node = App.node;
      if(!node) {
        $pane.append(Dom.el('div', 'note', 'Select a node in the tree or the graph.'));
        return;
      }
      $pane.append(Dom.el('div', 'section', 'Node'));
      $pane.append(Inspector.#kindRow(node));
      $pane.append(Inspector.#idRow(node));
      if(node.kind === 'line') $pane.append(Inspector.#speakerRow(node));
      if(node.kind === 'jump') $pane.append(Inspector.#targetRow(node));
      else $pane.append(Inspector.#textRow(node));
      $pane.append(Dom.el('div', 'section', 'Logic'));
      $pane.append(Inspector.#inputRow(node, 'cond', 'Condition', COND_HELP));
      $pane.append(Inspector.#inputRow(node, 'events', 'Events', EVENT_HELP));
      if(node.kind === 'choice') $pane.append(Inspector.#onceRow(node));
      $pane.append(Inspector.#buttons(node));
      const issues = App.issuesOf(node.id);
      if(issues.length) {
        $pane.append(Dom.el('div', 'section', 'Issues'));
        issues.forEach(i => $pane.append(Inspector.#issue(i)));
      }
    }

    static #row(label, $control, help = '') {
      const $row = Dom.el('div', 'row');
      $row.append(Dom.el('label', '', label), $control, help ? Dom.help(help) : Dom.el('span'));
      return $row;
    }

    static set(id, field, value, key = null) {
      App.edit(() => {
        Dialogs.find(App.doc, id).node[field] = value;
      }, key, key ? 'inspector' : null);
    }

    static #kindRow(node) {
      const $seg = Dom.el('div', 'seg');
      for(const kind of Dialogs.KINDS) {
        const $b = Dom.el('button', kind === node.kind ? 'on' : '', kind);
        $b.onclick = () => DAE.Tree.setKind(node.id, kind);
        $seg.append($b);
      }
      return Inspector.#row('Kind', $seg);
    }

    static #idRow(node) {
      const $in = document.createElement('input');
      $in.className = 'mono';
      $in.value = node.id;
      $in.onchange = () => {
        const next = $in.value.trim();
        if(next === node.id) return;
        try {
          App.edit(doc => Dialogs.rename(doc, node.id, next));
          App.select(next);
        }
        catch(err) {
          Dom.toast(err.message, true);
          $in.value = node.id;
        }
      };
      return Inspector.#row('Id', $in, 'Jumps use it; renaming updates every jump to this node');
    }

    static #speakerRow(node) {
      const $sel = document.createElement('select');
      $sel.append(new Option('(narration)', ''));
      for(const s of App.doc.speakers) {
        $sel.append(new Option(s.name, s.id, false, s.id === node.speaker));
      }
      const unknown = node.speaker && !App.speaker(node.speaker);
      if(unknown) $sel.append(new Option(`${node.speaker} (unknown)`, node.speaker, false, true));
      $sel.onchange = () => Inspector.set(node.id, 'speaker', $sel.value);
      return Inspector.#row('Speaker', $sel);
    }

    static #textRow(node) {
      const $text = document.createElement('textarea');
      $text.value = node.text;
      $text.placeholder = node.kind === 'choice' ? 'what the player says' : 'text';
      $text.oninput = () => Inspector.set(node.id, 'text', $text.value, `text:${node.id}`);
      const $row = Inspector.#row(node.kind === 'end' ? 'Note' : 'Text', $text);
      $row.classList.add('top');
      return $row;
    }

    static #targetRow(node) {
      const $sel = document.createElement('select');
      $sel.append(new Option('(pick a node)', ''));
      for(const dialog of App.doc.dialogs) {
        const $group = document.createElement('optgroup');
        $group.label = dialog.title;
        Dialogs.walk(dialog.nodes, n => {
          if(n.kind === 'jump') return;
          const label = `${n.id} · ${n.text.slice(0, 32) || n.kind}`;
          $group.append(new Option(label, n.id, false, n.id === node.to));
        });
        $sel.append($group);
      }
      $sel.onchange = () => Inspector.set(node.id, 'to', $sel.value);
      return Inspector.#row('Goes to', $sel, 'Any node of any dialog. Going back to an earlier node makes a loop');
    }

    static #inputRow(node, field, label, help) {
      const $in = document.createElement('input');
      $in.className = 'mono';
      $in.value = node[field];
      $in.oninput = () => Inspector.set(node.id, field, $in.value.trim(), `${field}:${node.id}`);
      return Inspector.#row(label, $in, help);
    }

    static #onceRow(node) {
      const $label = Dom.el('label', 'check');
      const $box = document.createElement('input');
      $box.type = 'checkbox';
      $box.checked = node.once;
      $box.onchange = () => Inspector.set(node.id, 'once', $box.checked);
      $label.append($box, Dom.el('span', '', 'Once (hidden after it was picked)'));
      return Inspector.#row('', $label);
    }

    static #buttons(node) {
      const $btns = Dom.el('div', 'btns');
      const tree = DAE.Tree;
      $btns.append(
        Dom.button('plus', 'Next', 'New node after this one (Enter)', () => tree.addSibling(node.id)),
        Dom.button('sitemap', 'Child', 'New child (Ctrl+Enter)', () => tree.addChild(node.id)),
        Dom.button('clone', 'Duplicate', 'Copy with its children (Ctrl+D)', () => tree.duplicate(node.id)),
        Dom.button('play', 'Play from here', '', () => DAE.Play.fromNode(node.id)),
      );
      const $del = Dom.button('trash', 'Delete', 'Delete with its children (Ctrl+Del)', () => tree.remove(node.id));
      $del.classList.add('danger');
      $btns.append($del);
      return $btns;
    }
    //#endregion

    //#region [ Issues ]
    static issues() {
      const $pane = Inspector.$pane;
      if(!App.issues.length) {
        $pane.append(Dom.el('div', 'note', 'No issues: every jump lands, every node is reachable.'));
        return;
      }
      $pane.append(Dom.el('div', 'section', `${App.issues.length} issues`));
      App.issues.forEach(i => $pane.append(Inspector.#issue(i)));
    }

    static #issue(issue) {
      const $row = Dom.el('div', 'issue');
      $row.append(Dom.el('span', `lv ${issue.level}`), Dom.el('span', '', issue.text));
      if(issue.id) {
        $row.append(Dom.el('span', 'id', issue.id));
        $row.onclick = () => {
          App.select(issue.id);
          Inspector.show('node');
        };
      }
      return $row;
    }
    //#endregion
  }

  DAE.Inspector = Inspector;
})(globalThis.DAE ??= {});
