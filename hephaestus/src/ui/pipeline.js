/** Left panel: one card per stage with the field after it, plus the add-stage menu. */
(DAE => {
  const { App, Recipe, Dom, Menu } = DAE;

  const BLEND_NAMES = {
    replace: 'replace',
    add: 'add',
    subtract: 'subtract',
    multiply: 'multiply',
    min: 'min',
    max: 'max',
    mask: 'mask',
  };

  class Pipeline {
    static $list = document.getElementById('stages');

    static init() {
      const $add = document.getElementById('add-stage');
      $add.innerHTML = `${DAE.Icons.html('plus')}<span>Add</span>`;
      $add.onclick = () => {
        const box = $add.getBoundingClientRect();
        Menu.show(box.left, box.bottom + 4, Pipeline.addRows(App.recipe.stages.length));
      };
      App.on(reason => {
        if(reason === 'change') Pipeline.render();
        if(reason === 'run') Pipeline.thumbs();
      });
    }

    /** Menu rows that insert a stage at `at`. */
    static addRows(at) {
      const { sources, filters } = Recipe.types();
      const row = type => {
        const kind = Recipe.kind(type);
        return [kind.icon, kind.label, () => Pipeline.insert(type, at)];
      };
      return ['Sources', ...sources.map(row), '-', 'Filters', ...filters.map(row)];
    }

    static insert(type, at) {
      App.edit(recipe => {
        const stage = Recipe.stage(type);
        const before = recipe.stages.slice(0, at);
        const hasSource = before.some(s => Recipe.kind(s.type).group === 'source');
        if(stage.blend && hasSource) stage.blend = 'max';
        recipe.stages.splice(at, 0, stage);
      });
      App.select(at);
    }

    static render() {
      const $list = Pipeline.$list;
      $list.textContent = '';
      const stages = App.recipe.stages;
      if(!stages.length) {
        $list.append(Dom.el('div', 'empty', 'No stages yet. Add a source (noise, cave, walk, rooms).'));
        return;
      }
      stages.forEach((stage, i) => $list.append(Pipeline.card(stage, i)));
      Pipeline.thumbs();
    }

    static card(stage, i) {
      const kind = Recipe.kind(stage.type);
      const $card = Dom.el('div', 'stage');
      $card.classList.toggle('on', i === App.selected);
      $card.classList.toggle('off', !stage.on);
      const hidden = App.upToSelected && i > App.selected;
      $card.classList.toggle('after', hidden);
      $card.dataset.index = i;
      $card.append(Dom.el('canvas'));
      const $meta = Dom.el('div', 'meta');
      const $name = Dom.el('div', 'name');
      $name.innerHTML = `<span class="n">${i + 1}</span>${DAE.Icons.html(kind.icon)}<span>${Dom.esc(kind.label)}</span>`;
      const $sub = Dom.el('div', 'sub', Pipeline.summary(stage, kind));
      $meta.append($name, $sub, Pipeline.actions(stage, i));
      $card.append($meta);
      $card.onclick = () => App.select(i);
      $card.oncontextmenu = e => Pipeline.menu(e, i);
      return $card;
    }

    /** One line about the stage: blend and its main settings. */
    static summary(stage, kind) {
      const parts = [];
      if(kind.group === 'source') {
        const amount = stage.amount < 1 ? ` ${Math.round(stage.amount * 100)}%` : '';
        parts.push(`${BLEND_NAMES[stage.blend]}${amount}`);
      }
      for(const p of kind.params.slice(0, 3)) {
        if(!DAE.Param.shown(p, stage)) continue;
        if(p.type === 'flag') continue;
        parts.push(`${p.label.toLowerCase()} ${stage[p.key]}`);
      }
      return parts.join(' · ');
    }

    static actions(stage, i) {
      const $acts = Dom.el('div', 'acts');
      const stop = fn => e => {
        e.stopPropagation();
        fn();
      };
      const eye = stage.on ? 'eye' : 'eye-slash';
      $acts.append(
        Dom.button(eye, '', stage.on ? 'Turn off' : 'Turn on', stop(() => Pipeline.toggle(i))),
        Dom.button('arrow-up', '', 'Move up', stop(() => Pipeline.move(i, -1))),
        Dom.button('arrow-down', '', 'Move down', stop(() => Pipeline.move(i, 1))),
        Dom.button('clone', '', 'Duplicate', stop(() => Pipeline.duplicate(i))),
      );
      const $del = Dom.button('trash', '', 'Delete', stop(() => Pipeline.remove(i)));
      $del.classList.add('del');
      $acts.append($del, Dom.el('span', 'ms'));
      return $acts;
    }

    static menu(e, i) {
      e.preventDefault();
      App.select(i);
      const stage = App.recipe.stages[i];
      const eye = stage.on ? 'eye-slash' : 'eye';
      const eyeLabel = stage.on ? 'Turn off' : 'Turn on';
      Menu.show(e.clientX, e.clientY, [
        [eye, eyeLabel, () => Pipeline.toggle(i)],
        ['clone', 'Duplicate', () => Pipeline.duplicate(i)],
        ['arrow-up', 'Move up', () => Pipeline.move(i, -1)],
        ['arrow-down', 'Move down', () => Pipeline.move(i, 1)],
        '-',
        'Insert after',
        ...Pipeline.addRows(i + 1).filter(r => Array.isArray(r)),
        '-',
        ['trash', 'Delete', () => Pipeline.remove(i), { danger: true, key: 'Del' }],
      ]);
    }

    //#region [ Edits ]
    static toggle(i) {
      App.edit(recipe => {
        recipe.stages[i].on = !recipe.stages[i].on;
      });
    }

    static move(i, step) {
      const to = i + step;
      if(to < 0 || to >= App.recipe.stages.length) return;
      App.edit(recipe => {
        const [stage] = recipe.stages.splice(i, 1);
        recipe.stages.splice(to, 0, stage);
      });
      App.select(to);
    }

    static duplicate(i) {
      App.edit(recipe => {
        const copy = { ...recipe.stages[i] };
        recipe.stages.splice(i + 1, 0, copy);
      });
      App.select(i + 1);
    }

    static remove(i) {
      App.edit(recipe => {
        recipe.stages.splice(i, 1);
      });
      const last = App.recipe.stages.length - 1;
      App.select(Math.min(i, last));
    }
    //#endregion

    /** Draws each card's preview and stage time from the last run. */
    static thumbs() {
      const result = App.result;
      if(!result) return;
      const view = App.recipe.view;
      for(const $card of Pipeline.$list.querySelectorAll('.stage')) {
        const i = Number($card.dataset.index);
        const preview = result.previews[i];
        const $canvas = $card.querySelector('canvas');
        const $ms = $card.querySelector('.ms');
        if(!preview) {
          $canvas.getContext('2d').clearRect(0, 0, $canvas.width, $canvas.height);
          $ms.textContent = '';
          continue;
        }
        Dom.fieldCanvas(preview, view, $canvas);
        $ms.textContent = `${result.times[i].toFixed(0)} ms`;
      }
    }
  }

  DAE.Pipeline = Pipeline;
})(globalThis.DAE ??= {});
