/** Seeds view: 3 x 3 maps of neighbor seeds (base#1, base#2...), click one to use it. */
(DAE => {
  const { App, Recipe, Stats, Dom } = DAE;

  const PER_PAGE = 9;

  class Seeds {
    static page = 0;
    static visible = false;
    static #job = 0;

    static init() {
      const $bar = document.getElementById('seeds-bar');
      $bar.append(
        Dom.button('backward-step', '', 'Previous seeds', () => Seeds.turn(-1)),
        Dom.button('forward-step', '', 'Next seeds', () => Seeds.turn(1)),
        Dom.el('span', 'note', 'Click a map to use its seed. Red seeds break the test rules.'),
      );
      App.on(reason => {
        if(reason === 'run' && Seeds.visible) Seeds.render();
      });
    }

    /** The seed without a trailing #n, so the neighbors stay the same while browsing. */
    static base() {
      return String(App.recipe.seed).replace(/#\d+$/, '');
    }

    static turn(step) {
      Seeds.page = Math.max(0, Seeds.page + step);
      Seeds.render();
    }

    static show(on) {
      Seeds.visible = on;
      if(on) Seeds.render();
    }

    /** Builds the tiles, then fills them one per frame (big recipes stay responsive). */
    static render() {
      Seeds.#job += 1;
      const job = Seeds.#job;
      const $grid = document.getElementById('seeds');
      $grid.textContent = '';
      const base = Seeds.base();
      const tiles = [];
      for(let k = 1; k <= PER_PAGE; k++) {
        const seed = `${base}#${Seeds.page * PER_PAGE + k}`;
        const $tile = Seeds.tile(seed);
        $grid.append($tile);
        tiles.push({ seed, $tile });
      }
      const next = index => {
        if(job !== Seeds.#job || index >= tiles.length) return;
        Seeds.fill(tiles[index]);
        requestAnimationFrame(() => next(index + 1));
      };
      next(0);
    }

    static tile(seed) {
      const $tile = Dom.el('div', 'tile');
      $tile.classList.toggle('cur', seed === App.recipe.seed);
      $tile.append(Dom.el('canvas'));
      const $cap = Dom.el('div', 'cap');
      $cap.append(Dom.el('b', '', seed), Dom.el('span', 'open', '…'));
      $tile.append($cap);
      $tile.onclick = () => {
        App.edit(recipe => {
          recipe.seed = seed;
        });
        Dom.toast(`Seed ${seed}`);
      };
      return $tile;
    }

    static fill({ seed, $tile }) {
      const recipe = App.recipe;
      const { field } = Recipe.run(recipe, { seed });
      Dom.fieldCanvas(field, recipe.view, $tile.querySelector('canvas'));
      const stats = Stats.of(field, recipe.view.floor);
      const broken = Stats.broken(stats, recipe.test);
      const $open = $tile.querySelector('.open');
      $open.textContent = `${(stats.open * 100).toFixed(0)}% · ${stats.regions} reg`;
      $open.classList.toggle('bad', broken.length > 0);
      $open.title = broken.join(', ');
    }
  }

  DAE.Seeds = Seeds;
})(globalThis.DAE ??= {});
