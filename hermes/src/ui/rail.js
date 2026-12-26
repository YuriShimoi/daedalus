/** Left rail: the dialogs (open, add, rename, delete), the speakers and the variables. */
(DAE => {
  const { App, Dialogs, Dom, Menu } = DAE;

  class Rail {
    static $rail = document.getElementById('rail');

    static init() {
      App.on(reason => {
        if(App.source === 'rail') return;
        if(reason === 'change' || reason === 'select') Rail.render();
      });
    }

    static render() {
      const $rail = Rail.$rail;
      $rail.textContent = '';
      $rail.append(Rail.#head('Dialogs', 'Add a dialog', () => Rail.addDialog()));
      for(const dialog of App.doc.dialogs) $rail.append(Rail.#dialogRow(dialog));
      $rail.append(Rail.#head('Speakers', 'Add a speaker', () => Rail.addSpeaker()));
      App.doc.speakers.forEach((s, i) => $rail.append(Rail.#speakerRow(s, i)));
      $rail.append(Rail.#head('Variables', 'Add a variable', () => Rail.addVar()));
      App.doc.vars.forEach((v, i) => $rail.append(Rail.#varRow(v, i)));
      if(!App.doc.vars.length) {
        $rail.append(Dom.el('div', 'note', 'Flags and counters for conditions (met, gold>=5) and events (set:met).'));
      }
    }

    static #head(title, tip, onAdd) {
      const $head = Dom.el('div', 'section', title);
      const $add = Dom.button('plus', '', tip, onAdd);
      $add.classList.add('add');
      $head.append($add);
      return $head;
    }

    //#region [ Dialogs ]
    static #dialogRow(dialog) {
      const $row = Dom.el('div', 'dlg');
      $row.classList.toggle('on', dialog.id === App.dialogId);
      $row.innerHTML = DAE.Icons.html('comments');
      $row.append(Dom.el('span', '', dialog.title));
      let count = 0;
      Dialogs.walk(dialog.nodes, () => {
        count += 1;
      });
      $row.append(Dom.el('span', 'count', String(count)));
      $row.onclick = () => App.openDialog(dialog.id);
      $row.ondblclick = () => Rail.renameDialog(dialog, $row);
      $row.oncontextmenu = e => {
        e.preventDefault();
        Menu.show(e.clientX, e.clientY, [
          ['pen', 'Rename', () => Rail.renameDialog(dialog, $row)],
          ['trash', 'Delete', () => Rail.deleteDialog(dialog), { danger: true }],
        ]);
      };
      return $row;
    }

    static addDialog() {
      let id = null;
      App.edit(doc => {
        const dialog = Dialogs.addDialog(doc, 'dialog', 'New dialog');
        dialog.nodes.push(Dialogs.node(doc, { kind: 'line', text: '' }));
        id = dialog.id;
      });
      App.openDialog(id);
    }

    static renameDialog(dialog, $row) {
      const $in = document.createElement('input');
      $in.value = dialog.title;
      $row.textContent = '';
      $row.append($in);
      $in.focus();
      $in.select();
      const done = () => {
        const title = $in.value.trim();
        if(!title || title === dialog.title) {
          Rail.render();
          return;
        }
        App.edit(() => {
          dialog.title = title;
        });
      };
      $in.onblur = done;
      $in.onkeydown = e => {
        if(e.key === 'Enter') $in.blur();
        if(e.key === 'Escape') Rail.render();
      };
    }

    static async deleteDialog(dialog) {
      if(App.doc.dialogs.length < 2) {
        Dom.toast('A file keeps at least one dialog', true);
        return;
      }
      const question = `Delete the dialog "${dialog.title}"?`;
      if(!await DAE.Ask.confirm(question, 'Its nodes go with it.')) return;
      App.edit(doc => {
        doc.dialogs = doc.dialogs.filter(d => d !== dialog);
      });
      App.openDialog(App.doc.dialogs[0].id);
    }
    //#endregion

    //#region [ Speakers and variables ]
    static #speakerRow(speaker, i) {
      const $row = Dom.el('div', 'mini-row');
      const $color = document.createElement('input');
      $color.type = 'color';
      $color.value = speaker.color;
      $color.oninput = () => Rail.#setSpeaker(i, 'color', $color.value);
      const $id = Rail.#input(speaker.id, 'id', value => Rail.#renameSpeaker(i, value));
      $id.classList.add('id');
      $id.title = 'Id used in the tree';
      const $name = Rail.#input(speaker.name, 'name', value => Rail.#setSpeaker(i, 'name', value));
      const $del = Dom.button('xmark', '', 'Remove speaker', () => {
        App.edit(doc => {
          doc.speakers.splice(i, 1);
        });
      });
      $row.append($color, $id, $name, $del);
      return $row;
    }

    static #input(value, placeholder, onChange) {
      const $in = document.createElement('input');
      $in.value = value;
      $in.placeholder = placeholder;
      $in.onchange = () => onChange($in.value.trim());
      return $in;
    }

    static #setSpeaker(i, key, value) {
      App.edit(doc => {
        doc.speakers[i][key] = value;
      }, `speaker:${i}:${key}`, key === 'color' ? 'rail' : null);
    }

    /** New id for a speaker: every line that used the old one follows. */
    static #renameSpeaker(i, value) {
      const old = App.doc.speakers[i].id;
      if(!Dialogs.validId(value) || App.speaker(value)) {
        Dom.toast(`"${value}" is not a free id (letters, digits, _ and -)`, true);
        Rail.render();
        return;
      }
      App.edit(doc => {
        doc.speakers[i].id = value;
        for(const node of Dialogs.allNodes(doc)) {
          if(node.speaker === old) node.speaker = value;
        }
      });
    }

    static addSpeaker() {
      App.edit(doc => {
        const n = doc.speakers.length;
        let k = n + 1;
        while(doc.speakers.some(s => s.id === `s${k}`)) k++;
        const color = Dialogs.COLORS[n % Dialogs.COLORS.length];
        doc.speakers.push({ id: `s${k}`, name: `Speaker ${k}`, color });
      });
    }

    static #varRow(v, i) {
      const $row = Dom.el('div', 'mini-row var');
      const $name = Rail.#input(v.name, 'name', value => {
        App.edit(doc => {
          doc.vars[i].name = value;
        });
      });
      $name.classList.add('id');
      const $init = Rail.#input(String(v.init), 'start', value => {
        App.edit(doc => {
          doc.vars[i].init = DAE.Cond.value(value);
        });
      });
      $init.title = 'Starting value: number, true / false or text';
      const $del = Dom.button('xmark', '', 'Remove variable', () => {
        App.edit(doc => {
          doc.vars.splice(i, 1);
        });
      });
      $row.append($name, $init, $del);
      return $row;
    }

    static addVar() {
      App.edit(doc => {
        let k = doc.vars.length + 1;
        while(doc.vars.some(v => v.name === `flag${k}`)) k++;
        doc.vars.push({ name: `flag${k}`, init: false });
      });
    }
    //#endregion
  }

  DAE.Rail = Rail;
})(globalThis.DAE ??= {});
