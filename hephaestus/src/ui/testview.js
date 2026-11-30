/**
 * Test view: runs many seeds in a worker (the page stays responsive), one row per seed with its stats,
 * flags the seeds that break the rules, and opens a seed on click.
 */
(DAE => {
  const { App, Stats, Dom } = DAE;

  /** Worker body: runs seeds one by one and posts each row. */
  function workerMain(DAE) {
    self.onmessage = e => {
      const { recipe, from, count } = e.data;
      for(let n = from; n < from + count; n++) {
        const row = DAE.Stats.row(recipe, n);
        self.postMessage({ row });
      }
      self.postMessage({ done: true });
    };
  }

  const RULES = [
    { key: 'seeds', label: 'Seeds', min: 1, max: 500, step: 1 },
    { key: 'openMin', label: 'Open min', min: 0, max: 1, step: 0.05 },
    { key: 'openMax', label: 'Open max', min: 0, max: 1, step: 0.05 },
    { key: 'minRooms', label: 'Min rooms', min: 0, max: 200, step: 1 },
  ];

  class TestView {
    static rows = [];
    static worker = null;

    static init() {
      TestView.bar();
      App.on(reason => {
        if(reason === 'change') TestView.syncInputs();
      });
    }

    static bar() {
      const $bar = document.getElementById('test-bar');
      const $run = Dom.button('play', 'Run test', 'Run every seed (in the background)', () => TestView.run());
      $run.id = 'test-run';
      $run.classList.add('primary');
      $bar.append($run);
      for(const rule of RULES) {
        const $label = Dom.el('label', '', rule.label);
        const $in = document.createElement('input');
        Object.assign($in, { type: 'number', min: rule.min, max: rule.max, step: rule.step });
        $in.dataset.rule = rule.key;
        $in.onchange = () => TestView.setRule(rule, $in.value);
        $label.append($in);
        $bar.append($label);
      }
      const $conn = Dom.el('label');
      const $box = document.createElement('input');
      $box.type = 'checkbox';
      $box.dataset.rule = 'connected';
      $box.onchange = () => TestView.setRule({ key: 'connected' }, $box.checked);
      $conn.append($box, Dom.el('span', '', 'Connected'));
      $bar.append($conn);
      TestView.syncInputs();
    }

    static setRule(rule, value) {
      App.edit(recipe => {
        if(rule.key === 'connected') {
          recipe.test.connected = value;
          return;
        }
        const number = Number(value);
        const safe = Number.isFinite(number) ? number : 0;
        const n = Math.min(rule.max, Math.max(rule.min, safe));
        recipe.test[rule.key] = n;
      }, `test:${rule.key}`);
    }

    static syncInputs() {
      const test = App.recipe.test;
      for(const $in of document.querySelectorAll('#test-bar [data-rule]')) {
        const key = $in.dataset.rule;
        if($in.type === 'checkbox') $in.checked = !!test[key];
        else if(document.activeElement !== $in) $in.value = test[key];
      }
    }

    //#region [ Running ]
    static run() {
      if(TestView.worker) {
        TestView.stop();
        return;
      }
      TestView.rows = [];
      const recipe = App.recipe;
      TestView.worker = DAE_CORE.worker(workerMain);
      TestView.worker.onmessage = e => TestView.message(e.data);
      TestView.worker.onerror = e => {
        Dom.toast(`Test failed: ${e.message}`, true);
        TestView.stop();
      };
      TestView.worker.postMessage({ recipe, from: 1, count: recipe.test.seeds });
      TestView.busy(true);
      TestView.render();
    }

    static stop() {
      TestView.worker?.terminate();
      TestView.worker = null;
      TestView.busy(false);
    }

    static busy(on) {
      const $run = document.getElementById('test-run');
      const icon = on ? 'stop' : 'play';
      const label = on ? 'Stop' : 'Run test';
      $run.innerHTML = `${DAE.Icons.html(icon)}<span>${label}</span>`;
    }

    static message(data) {
      if(data.done) {
        TestView.stop();
        TestView.render();
        return;
      }
      TestView.rows.push(data.row);
      TestView.render();
    }
    //#endregion

    //#region [ Table ]
    static render() {
      TestView.summary();
      const $box = document.getElementById('test-table');
      if(!TestView.rows.length) {
        $box.innerHTML = '<div class="empty">Run the test to see one row per seed.</div>';
        return;
      }
      const pct = v => `${(v * 100).toFixed(1)}%`;
      const head = '<tr><th>Seed</th><th>Open</th><th>Regions</th><th>Largest</th><th>Rooms</th>'
        + '<th>ms</th><th>Broken rules</th></tr>';
      const body = TestView.rows.map(r => {
        const cls = r.broken.length ? 'fail' : '';
        const cells = [
          Dom.esc(r.seed),
          pct(r.open),
          r.regions,
          pct(r.largest),
          r.rooms,
          r.ms.toFixed(0),
          Dom.esc(r.broken.join(', ')),
        ];
        return `<tr class="${cls}" data-seed="${Dom.esc(r.seed)}"><td>${cells.join('</td><td>')}</td></tr>`;
      });
      $box.innerHTML = `<table>${head}${body.join('')}</table>`;
      for(const $tr of $box.querySelectorAll('tr[data-seed]')) {
        $tr.onclick = () => TestView.open($tr.dataset.seed);
      }
    }

    static summary() {
      const $sum = document.getElementById('test-sum');
      $sum.textContent = '';
      const rows = TestView.rows;
      if(!rows.length) return;
      const s = Stats.summary(rows);
      const pct = v => `${(v * 100).toFixed(0)}%`;
      const allPassed = s.passed === s.count;
      const chips = [
        { text: `${s.passed}/${s.count} passed`, cls: allPassed ? 'good' : 'bad' },
        { text: `open ${pct(s.open.min)} · ${pct(s.open.mean)} · ${pct(s.open.max)}`, cls: '' },
        { text: `regions ${s.regions.min}–${s.regions.max}`, cls: '' },
        { text: `rooms ${s.rooms.min}–${s.rooms.max}`, cls: '' },
        { text: `${s.ms.mean.toFixed(0)} ms / seed`, cls: '' },
      ];
      if(TestView.worker) chips.push({ text: `running ${rows.length}/${App.recipe.test.seeds}`, cls: 'info' });
      for(const chip of chips) {
        $sum.append(Dom.el('span', `chip ${chip.cls}`, chip.text));
      }
    }

    /** Uses the seed and goes to the map. */
    static open(seed) {
      App.edit(recipe => {
        recipe.seed = seed;
      });
      DAE.Main.showView('map');
    }
    //#endregion
  }

  DAE.TestView = TestView;
})(globalThis.DAE ??= {});
