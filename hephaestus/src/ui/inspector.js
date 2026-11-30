/** Right panel: parameters of the selected stage, then the view (colors, floor level, palette). */
(DAE => {
  const { App, Recipe, Param, Dom } = DAE;

  const BLEND_OPTIONS = Param.options([
    'replace:Replace',
    'add:Add',
    'subtract:Subtract',
    'multiply:Multiply',
    'min:Min (darken)',
    'max:Max (lighten)',
    'mask:Mask (keep where open)',
  ]);

  const BLEND = Param.pick({
    key: 'blend', label: 'Blend', def: 'replace', options: BLEND_OPTIONS,
    help: 'How this layer joins the field so far',
  });

  const AMOUNT = Param.num({
    key: 'amount', label: 'Amount',
    min: 0, max: 1, step: 0.05, def: 1,
  });

  class Inspector {
    static $pane = document.getElementById('inspector');

    static init() {
      App.on(reason => {
        if(reason === 'change') Inspector.render();
      });
    }

    /** Set while a number control edits, so the panel is not rebuilt under the dragged slider. */
    static skip = false;

    static render() {
      if(Inspector.skip) {
        Inspector.skip = false;
        return;
      }
      const $pane = Inspector.$pane;
      const focused = document.activeElement?.dataset?.key;
      $pane.textContent = '';
      Inspector.stage($pane);
      Inspector.view($pane);
      if(!focused) return;
      const $again = $pane.querySelector(`[data-key="${focused}"]`);
      $again?.focus();
    }

    //#region [ Stage ]
    static stage($pane) {
      const stage = App.stage;
      if(!stage) {
        $pane.append(Dom.el('div', 'note', 'Select a stage in the pipeline to edit it.'));
        return;
      }
      const kind = Recipe.kind(stage.type);
      const $head = Dom.el('div', 'insp-head');
      $head.innerHTML = `${DAE.Icons.html(kind.icon)}<span>${Dom.esc(kind.label)}</span>`;
      $head.append(Dom.el('span', 'kind', `${kind.group} · ${App.selected + 1}`));
      $pane.append($head);
      if(kind.group === 'source') {
        $pane.append(Dom.el('div', 'section', 'Layer'));
        $pane.append(Inspector.control(BLEND, stage));
        $pane.append(Inspector.control(AMOUNT, stage));
      }
      if(kind.params.length) $pane.append(Dom.el('div', 'section', 'Settings'));
      for(const p of kind.params) {
        if(!Param.shown(p, stage)) continue;
        $pane.append(Inspector.control(p, stage));
      }
    }

    /** One parameter row bound to `target[p.key]` (a stage). */
    static control(p, target, set = null) {
      const apply = set ?? (value => Inspector.setStage(p, value));
      if(p.type === 'num') return Inspector.#numRow(p, target[p.key], apply);
      const $row = Dom.el('div', 'row wide');
      $row.append(Dom.el('label', '', p.label));
      if(p.type === 'pick') $row.append(Inspector.#select(p, target[p.key], apply));
      if(p.type === 'text') $row.append(Inspector.#text(p, target[p.key], apply));
      if(p.type === 'flag') {
        $row.classList.remove('wide');
        $row.firstChild.textContent = '';
        $row.append(Inspector.#check(p, target[p.key], apply));
      }
      $row.append(p.help ? Dom.help(p.help) : Dom.el('span'));
      return $row;
    }

    static setStage(p, value) {
      const index = App.selected;
      App.edit(recipe => {
        const stage = recipe.stages[index];
        stage[p.key] = value;
        recipe.stages[index] = Recipe.cleanStage(stage);
      }, `${index}:${p.key}`);
    }

    static #numRow(p, value, set) {
      const apply = v => {
        Inspector.skip = true;
        set(v);
      };
      const $row = Dom.el('div', 'row');
      const $range = document.createElement('input');
      const $num = document.createElement('input');
      Object.assign($range, { type: 'range', min: p.min, max: p.max, step: p.step, value });
      Object.assign($num, { type: 'number', min: p.min, max: p.max, step: p.step, value });
      $num.className = 'num';
      $num.dataset.key = p.key;
      $range.oninput = () => {
        $num.value = $range.value;
        apply(Number($range.value));
      };
      $num.onchange = () => {
        const clean = Param.clean(p, $num.value);
        $num.value = clean;
        $range.value = clean;
        DAE.UI.fill($range);
        apply(clean);
      };
      const $help = p.help ? Dom.help(p.help) : Dom.el('span');
      $row.append(Dom.el('label', '', p.label), $range, $num, $help);
      return $row;
    }

    static #select(p, value, apply) {
      const $sel = document.createElement('select');
      for(const o of p.options) {
        $sel.append(new Option(o.label, o.value, false, o.value === value));
      }
      $sel.onchange = () => apply($sel.value);
      return $sel;
    }

    static #text(p, value, apply) {
      const $in = document.createElement('input');
      $in.value = value;
      $in.dataset.key = p.key;
      $in.onchange = () => apply($in.value);
      return $in;
    }

    static #check(p, value, apply) {
      const $label = Dom.el('label', 'check');
      const $box = document.createElement('input');
      $box.type = 'checkbox';
      $box.checked = !!value;
      $box.onchange = () => apply($box.checked);
      $label.append($box, Dom.el('span', '', p.label));
      return $label;
    }
    //#endregion

    //#region [ View ]
    static view($pane) {
      const view = App.recipe.view;
      $pane.append(Dom.el('div', 'section', 'View'));
      $pane.append(Inspector.#modeRow(view));
      const floor = Param.num({
        key: 'floor', label: 'Open from',
        min: 0, max: 1, step: 0.01, def: 0.5,
        help: 'Cells at or above this value count as open: binary view, stats and the test',
      });
      $pane.append(Inspector.control(floor, view, value => Inspector.setView('floor', value)));
      const rooms = Param.flag({ key: 'rooms', label: 'Show rooms and links', def: true });
      $pane.append(Inspector.control(rooms, view, value => Inspector.setView('rooms', value)));
      if(view.mode === 'bands') Inspector.#bands($pane, view);
    }

    static setView(key, value) {
      App.edit(recipe => {
        recipe.view[key] = value;
      }, `view:${key}`);
    }

    static #modeRow(view) {
      const $row = Dom.el('div', 'row');
      const $seg = Dom.el('div', 'seg');
      const modes = [
        { value: 'gray', label: 'Gray' },
        { value: 'bands', label: 'Bands' },
        { value: 'binary', label: 'Binary' },
      ];
      for(const mode of modes) {
        const $b = Dom.el('button', mode.value === view.mode ? 'on' : '', mode.label);
        $b.onclick = () => Inspector.setView('mode', mode.value);
        $seg.append($b);
      }
      $row.append(Dom.el('label', '', 'Colors'), $seg, Dom.el('span'), Dom.el('span'));
      return $row;
    }

    static #bands($pane, view) {
      $pane.append(Dom.el('div', 'section', 'Palette'));
      const $list = Dom.el('div', 'bands');
      view.bands.forEach((band, i) => $list.append(Inspector.#bandRow(band, i)));
      $pane.append($list);
      const $mini = Dom.el('div', 'mini');
      $mini.append(
        Dom.button('plus', 'Band', 'Add a band', () => Inspector.#addBand()),
        Dom.button('rotate-left', 'Reset', 'Back to the default terrain palette', () => {
          App.edit(recipe => {
            recipe.view.bands = Recipe.DEFAULT_BANDS.map(b => ({ ...b }));
          });
        }),
      );
      $pane.append($mini);
      $pane.append(Dom.el('div', 'note', 'A cell takes the first band whose "up to" value it does not pass.'));
    }

    static #bandRow(band, i) {
      const $row = Dom.el('div', 'band');
      const $color = document.createElement('input');
      $color.type = 'color';
      $color.value = band.color;
      $color.oninput = () => Inspector.#setBand(i, 'color', $color.value);
      const $at = document.createElement('input');
      Object.assign($at, { type: 'number', min: 0, max: 1, step: 0.01 });
      $at.value = band.at;
      $at.title = 'Up to';
      $at.className = 'at';
      $at.onchange = () => Inspector.#setBand(i, 'at', Param.clean(AMOUNT, $at.value));
      const $name = document.createElement('input');
      $name.value = band.name;
      $name.placeholder = 'name';
      $name.onchange = () => Inspector.#setBand(i, 'name', $name.value);
      const $del = Dom.button('xmark', '', 'Remove band', () => {
        App.edit(recipe => {
          if(recipe.view.bands.length > 1) recipe.view.bands.splice(i, 1);
        });
      });
      $row.append($color, $at, $name, $del);
      return $row;
    }

    static #setBand(i, key, value) {
      App.edit(recipe => {
        recipe.view.bands[i][key] = value;
        if(key === 'at') recipe.view.bands.sort((a, b) => a.at - b.at);
      }, `band:${i}:${key}`);
    }

    static #addBand() {
      App.edit(recipe => {
        const bands = recipe.view.bands;
        const last = bands[bands.length - 1];
        const before = bands.length > 1 ? bands[bands.length - 2].at : 0;
        const band = { at: (before + last.at) / 2, color: '#888888', name: '' };
        bands.splice(bands.length - 1, 0, band);
      });
    }
    //#endregion
  }

  DAE.Inspector = Inspector;
})(globalThis.DAE ??= {});
