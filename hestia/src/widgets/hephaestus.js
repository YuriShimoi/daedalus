// Hephaestus widget: the recipe's map, drawn crisp and fitted to the window, with a bar to step
// through seeds (◀ seed ▶), stop after any stage, switch the colors and read the map stats.
const HEPHAESTUS_CORE = ['field', 'noise', 'params', 'sources', 'filters', 'recipe', 'stats']
  .map(f => `../hephaestus/src/core/${f}.js`);

const HEPHAESTUS_MODES = ['gray', 'bands', 'binary'];

class HephaestusWidget extends Widget {
  recipe = null;
  seed = '';
  upTo = -1;        // last stage to run; -1 = every stage
  mode = null;      // view override; null = the recipe's own
  result = null;

  async mount() {
    await Widgets.load(HEPHAESTUS_CORE);
    const text = this.text();
    if(!text) throw new Error('no recipe in this widget');
    this.recipe = DAE.Recipe.parse(text);
    if(!this.recipe.stages.length) throw new Error('the recipe has no stages');
    this.seed = this.recipe.seed;
    this.#build();
    this.run();
  }

  //#region [ Building ]
  #build() {
    const icon = name => DAE.Icons.html(name);
    this.$body.innerHTML = `
      <div class="hw-map"><canvas></canvas></div>
      <div class="hw-bar">
        <button data-a="prev" title="Previous seed">${icon('backward-step')}</button>
        <span class="lab"></span>
        <button data-a="next" title="Next seed">${icon('forward-step')}</button>
        <select class="hw-stage" title="Show the map after this stage"></select>
        <button data-a="mode" title="Colors: gray, bands, binary">${icon('circle-half-stroke')}</button>
      </div>`;
    this.$map = this.own(this.$body.querySelector('.hw-map'));
    this.$canvas = this.$map.querySelector('canvas');
    this.own(this.$body.querySelector('.hw-bar'));
    this.$body.querySelector('[data-a=prev]').onclick = () => this.step(-1);
    this.$body.querySelector('[data-a=next]').onclick = () => this.step(1);
    this.$body.querySelector('[data-a=mode]').onclick = () => this.cycleMode();
    this.#stageSelect();
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(this.$map);
  }

  #stageSelect() {
    const $sel = this.$body.querySelector('.hw-stage');
    $sel.append(new Option('All stages', '-1'));
    this.recipe.stages.forEach((stage, i) => {
      const kind = DAE.Recipe.kind(stage.type);
      const off = stage.on ? '' : ' (off)';
      $sel.append(new Option(`After ${i + 1} · ${kind.label}${off}`, String(i)));
    });
    $sel.onchange = () => {
      this.upTo = Number($sel.value);
      this.run();
    };
  }
  //#endregion

  //#region [ Running ]
  get view() {
    const view = { ...this.recipe.view };
    if(this.mode) view.mode = this.mode;
    return view;
  }

  run() {
    const upTo = this.upTo >= 0 ? this.upTo : undefined;
    this.result = DAE.Recipe.run(this.recipe, { seed: this.seed, upTo });
    this.stats = DAE.Stats.of(this.result.field, this.recipe.view.floor);
    this.paint();
    this.label();
  }

  /** seed#n -> seed#(n+1); a seed without a counter gets #1. */
  step(by) {
    const match = String(this.seed).match(/^(.*)#(\d+)$/);
    if(!match) {
      this.seed = `${this.seed}#1`;
    }
    else {
      const n = Math.max(0, Number(match[2]) + by);
      this.seed = `${match[1]}#${n}`;
    }
    this.run();
  }

  cycleMode() {
    const current = this.view.mode;
    const next = (HEPHAESTUS_MODES.indexOf(current) + 1) % HEPHAESTUS_MODES.length;
    this.mode = HEPHAESTUS_MODES[next];
    this.paint();
  }

  label() {
    const s = this.stats;
    const open = (s.open * 100).toFixed(0);
    const rooms = s.rooms ? ` · ${s.rooms} rooms` : '';
    const $lab = this.$body.querySelector('.lab');
    $lab.innerHTML = `<small>${DAE.Markdown.esc(this.seed)}</small>${open}% open · ${s.regions} reg${rooms}`;
    $lab.title = `${this.result.ms.toFixed(0)} ms`;
  }
  //#endregion

  //#region [ Drawing ]
  /** The field at 1 px per cell, in an offscreen canvas. */
  paint() {
    const field = this.result.field;
    this.image ??= document.createElement('canvas');
    this.image.width = field.w;
    this.image.height = field.h;
    const pixels = DAE.Recipe.pixels(field, this.view);
    this.image.getContext('2d').putImageData(new ImageData(pixels, field.w, field.h), 0, 0);
    this.draw();
  }

  /** Fits the map in the window (crisp cells, rooms outlined). */
  draw() {
    if(!this.image) return;
    // layout size (the board zoom is a transform, so client sizes stay in board units)
    const width = Math.max(1, this.$map.clientWidth);
    const height = Math.max(1, this.$map.clientHeight);
    // at least 2x, so a zoomed-in board keeps the cells sharp
    const dpr = Math.max(2, devicePixelRatio || 1);
    this.$canvas.width = width * dpr;
    this.$canvas.height = height * dpr;
    const ctx = this.$canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const field = this.result.field;
    const scale = Math.min(width / field.w, height / field.h);
    const x = (width - field.w * scale) / 2;
    const y = (height - field.h * scale) / 2;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.image, x, y, field.w * scale, field.h * scale);
    if(this.recipe.view.rooms) this.#rooms(ctx, field, x, y, scale);
  }

  #rooms(ctx, field, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.lineWidth = 1.2 / scale;
    ctx.strokeStyle = 'rgba(255, 85, 85, 0.9)';
    for(const room of field.rooms) ctx.strokeRect(room.x, room.y, room.w, room.h);
    ctx.restore();
  }
  //#endregion

  unmount() {
    this.observer?.disconnect();
  }

  menu() {
    return [
      ['Next seed', 'forward-step', () => this.step(1)],
      ['Colors: gray / bands / binary', 'circle-half-stroke', () => this.cycleMode()],
    ];
  }

  /** Picture for export: the map as a PNG fitted in w x h, with the label bar. */
  exportSvg(w, h) {
    if(!this.image) return '';
    const field = this.result.field;
    const areaH = h - 64;
    const scale = Math.min(w / field.w, areaH / field.h);
    const iw = field.w * scale;
    const ih = field.h * scale;
    const x = (w - iw) / 2;
    const y = 30 + (areaH - ih) / 2;
    const png = this.image.toDataURL('image/png');
    const lab = this.$body.querySelector('.lab')?.textContent ?? '';
    const image = `<image x="${x}" y="${y}" width="${iw}" height="${ih}" href="${png}" style="image-rendering:pixelated"/>`;
    const bar = `<rect x="0" y="${h - 34}" width="${w}" height="34" fill="#1A1A1A"/>`;
    const text = `<text x="10" y="${h - 12}" font-size="12" font-family="Consolas, monospace" fill="#FFFFFF">${DAE.Markdown.esc(lab)}</text>`;
    return image + bar + text;
  }
}

Widgets.register('hephaestus', HephaestusWidget);
