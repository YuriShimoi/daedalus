// SFX maker: generators, the current sound's wave + params (with locks), sounds list, layer mixer,
// variant sets and export settings.
class Sfx {
  static tab = 'mix';
  static setSel = 0;
  static #cache = { key: '', data: null };

  static newId() {
    const p = App.p;
    return DAE.Project.nextId([...p.sfx, ...p.mixes, ...p.sets]);
  }

  static get current() {
    return App.p.sfx.find(s => s.id === App.sfxSel) ?? null;
  }

  static get currentMix() {
    return App.p.mixes.find(m => m.id === App.sfxSel) ?? null;
  }

  /** Rendered data of the selected item (cached by its content). */
  static data(id = App.sfxSel) {
    const item = App.p.sfx.find(s => s.id === id) ?? App.p.mixes.find(m => m.id === id);
    if(!item) return new Float32Array(0);
    const key = JSON.stringify([item, App.p.mixes.some(m => m.id === id) ? App.p.sfx : null]);
    if(Sfx.#cache.key !== key) {
      const rendered = DAE.Sfxr.renderItem(App.p, id, 44100);
      Sfx.#cache = { key, data: DAE.Sfxr.normalize01(rendered) };
    }
    return Sfx.#cache.data;
  }

  static play(semis = 0) {
    Audio.playBuffer(Sfx.data(), 44100, semis);
  }

  static #name(gen) {
    const used = new Set(App.p.sfx.map(s => s.name));
    for(let i = 1; ; i++) {
      const n = `${gen}_${String(i).padStart(2, '0')}`;
      if(!used.has(n)) return n;
    }
  }

  /** New sound from a generator; locked params come from the current sound. */
  static generate(gen) {
    const cur = Sfx.current;
    const seed = Math.floor(Math.random() * 1e6);
    const locks = cur?.locks ?? [];
    App.change(p => {
      const s = {
        id: Sfx.newId(),
        name: Sfx.#name(gen),
        gen,
        seed,
        params: DAE.Sfxr.generate(gen, seed, locks, cur?.params),
        locks: [...locks],
      };
      p.sfx.push(s);
      App.sfxSel = s.id;
    }, 'none');
    Sfx.play();
  }

  static mutate() {
    const s = Sfx.current;
    if(!s) return;
    App.change(() => {
      s.params = DAE.Sfxr.mutate(s.params, Math.floor(Math.random() * 1e6), s.locks);
    }, 'none');
    Sfx.play();
  }

  static render() {
    const p = App.p;
    if(!p.sfx.length) {   // a first sound to play with
      const seed = 4127;
      p.sfx.push({
        id: Sfx.newId(),
        name: 'laser_01',
        gen: 'laser',
        seed,
        params: DAE.Sfxr.generate('laser', seed),
        locks: [],
      });
      App.sfxSel = p.sfx[0].id;
    }
    const known = App.p.sfx.some(s => s.id === App.sfxSel)
      || App.p.mixes.some(m => m.id === App.sfxSel);
    if(!known) App.sfxSel = p.sfx[0].id;
    Sfx.#left();
    Sfx.#main();
    Sfx.#right();
  }

  //#region [ Left: generators + sounds ]
  static #left() {
    const p = App.p;
    const $l = document.getElementById('sfx-left');
    const items = [
      ...p.sfx.map(s => ({ id: s.id, name: s.name, kind: s.gen })),
      ...p.mixes.map(m => ({ id: m.id, name: m.name, kind: 'mix' })),
    ];
    const gens = DAE.Sfxr.GENERATORS.map(g => `<button data-gen="${g}">${g}</button>`).join('');
    const extraGens = DAE.Sfxr.EXTRA_GENERATORS.map(g => {
      return `<button class="adv" data-gen="${g}">${g}</button>`;
    }).join('');
    const bank = items.map(x => {
      const on = x.id === App.sfxSel ? 'on' : '';
      const title = `${UI.esc(x.kind)} · double-click to rename`;
      return `<div data-item="${x.id}" class="${on}"><span title="${title}">${UI.esc(x.name)}</span>
        <button data-play="${x.id}" title="Play">${UI.icon('play')}</button><button class="adv"
          data-dup="${x.id}" title="Duplicate">${UI.icon('clone')}</button>
        <button data-del="${x.id}" title="Delete">${UI.icon('trash')}</button></div>`;
    }).join('');
    $l.innerHTML = `<div class="section">Generate</div>
      <div class="gens">${gens}
        ${extraGens}</div>
      <div class="section">Sounds</div>
      <div class="bank">${bank}</div>`;
    $l.querySelectorAll('[data-gen]').forEach($b => {
      $b.onclick = () => Sfx.generate($b.dataset.gen);
    });
    $l.querySelectorAll('[data-item]').forEach($d => {
      $d.onclick = () => {
        App.sfxSel = Number($d.dataset.item);
        App.render();
        Sfx.play();
      };
      $d.querySelector('span').ondblclick = e => {
        e.stopPropagation();
        Sfx.rename(Number($d.dataset.item));
      };
    });
    $l.querySelectorAll('[data-play]').forEach($b => {
      $b.onclick = e => {
        e.stopPropagation();
        Audio.playBuffer(Sfx.data(Number($b.dataset.play)), 44100);
      };
    });
    $l.querySelectorAll('[data-dup]').forEach($b => $b.onclick = e => {
      e.stopPropagation();
      const src = [...App.p.sfx, ...App.p.mixes].find(x => x.id === Number($b.dataset.dup));
      App.change(q => {
        const c = { ...JSON.parse(JSON.stringify(src)), id: Sfx.newId(), name: src.name + '_copy' };
        (src.layers ? q.mixes : q.sfx).push(c);
        App.sfxSel = c.id;
      }, 'none');
    });
    $l.querySelectorAll('[data-del]').forEach($b => $b.onclick = e => {
      e.stopPropagation();
      const id = Number($b.dataset.del);
      App.change(q => {
        q.sfx = q.sfx.filter(x => x.id !== id);
        q.mixes = q.mixes.filter(x => x.id !== id);
        for(const m of q.mixes) {
          for(const l of m.layers) {
            if(l.sfx === id) l.sfx = 0;
          }
        }
        for(const st of q.sets) st.items = st.items.filter(x => x !== id);
      }, 'none');
    });
  }

  static rename(id) {
    const item = [...App.p.sfx, ...App.p.mixes, ...App.p.sets].find(x => x.id === id);
    const name = item && prompt('Name', item.name);
    if(name) {
      App.change(() => {
        item.name = name.replace(/[\/:*?"<>|]+/g, '_').slice(0, 40);
      }, 'none');
    }
  }
  //#endregion

  //#region [ Main: current sound ]
  static #head(s, mix, info) {
    const ex = App.p.export;
    const name = UI.esc((s ?? mix)?.name ?? '');
    const seedStyle = 'color:var(--muted);font-family:var(--mono)';
    const seedInfo = s
      ? `<small class="adv" style="${seedStyle}">${UI.esc(s.gen)} · seed ${s.seed}</small>`
      : '';
    const lockIcon = UI.icon(s?.locks.length ? 'lock-open' : 'lock');
    const lockText = s?.locks.length ? 'Unlock all' : 'Lock all';
    const randomButton = `<button id="sx-random">${UI.icon('dice')} Random</button>`;
    const mutateButton = `<button id="sx-mutate">${UI.icon('wand-magic-sparkles')} Mutate</button>`;
    const soundButtons = s
      ? `${randomButton}${mutateButton}
          <button class="adv" id="sx-lockall" title="Lock / unlock every param">${lockIcon} ${lockText}</button>
          <button class="adv" id="sx-var"
            title="Make mutated variants of this sound into a set">${UI.icon('clone')} Variants</button>`
      : '';
    const peak = Number.isFinite(info.peakDb) ? info.peakDb.toFixed(1) : '-∞';
    const normText = ex.normalize ? ' norm' : '';
    const size = (info.bytes / 1024).toFixed(1);
    return `<div class="acts">
        <button class="play" id="sx-play" title="Play (Space)">${UI.icon('play')}</button>
        <input class="name" id="sx-name" value="${name}" title="Name (also the WAV file name)">
        ${seedInfo}
        <span class="sp"></span>
        ${soundButtons}
      </div>
      <canvas class="wave" id="sx-wave" width="1000" height="120" title="Click to play"></canvas>
      <div class="info adv"><span>length <b>${info.seconds.toFixed(2)} s</b></span><span>samples
        <b>${info.samples}</b></span><span>size <b>${size} KB</b></span>
        <span>peak <b>${peak} dB</b></span><span class="${info.clipped ? 'bad' : ''}">clipped
        <b>${info.clipped}</b></span>
        <span>export <b>${ex.rate / 1000}k ${ex.bits}-bit${normText}</b></span></div>`;
  }

  static #paramRow(s, k, label, signed) {
    const on = s.locks.includes(k);
    const v = s.params[k];
    const advanced = DAE.Sfxr.SIMPLE.includes(k) ? '' : ' adv';
    const lockTitle = on ? 'Locked: random and mutate keep it' : 'Lock';
    const lockIcon = UI.icon(on ? 'lock' : 'lock-open');
    const lockButton = `<button class="lk adv${on ? ' on' : ''}" data-lock="${k}" title="${lockTitle}">${lockIcon}</button>`;
    const min = signed ? -1 : 0;
    return `<label class="pf${on ? ' locked' : ''}${advanced}">${lockButton}${label}
            <input type="range" data-p="${k}" min="${min}" max="1" step="0.001"
              value="${v}"><b>${v.toFixed(2)}</b></label>`;
  }

  static #paramGroups(s) {
    const groups = {};
    for(const prm of DAE.Sfxr.PARAMS) {
      (groups[prm[2]] ??= []).push(prm);
    }
    return Object.entries(groups).map(([g, list]) => {
      const simple = list.some(x => DAE.Sfxr.SIMPLE.includes(x[0]));
      const rows = list.map(([k, label, , signed]) => Sfx.#paramRow(s, k, label, signed)).join('');
      return `<div class="${simple ? '' : 'adv'}"><div class="section">${g}</div>${rows}</div>`;
    }).join('');
  }

  static #waveButtons(s) {
    const current = s.params.wave;
    return DAE.Sfxr.WAVES.map((w, i) => {
      const active = w === current
        || (w === 'triangle' && current === 'tri')
        || (w === '1-bit' && current === 'metal');
      return `<button data-w="${w}" class="${active ? 'on' : ''}${i > 4 ? ' adv' : ''}">${w}</button>`;
    }).join('');
  }

  static #main() {
    const $m = document.getElementById('sfx-main');
    const s = Sfx.current;
    const mix = Sfx.currentMix;
    const data = Sfx.data();
    const ex = App.p.export;
    const info = DAE.Sfxr.info(DAE.Sfxr.renderItem(App.p, App.sfxSel, ex.rate), ex.rate, ex.bits);
    const head = Sfx.#head(s, mix, info);
    if(!s) {
      $m.innerHTML = head + `<p class="hint">A mix: edit its layers in the Mixer panel (Full).</p>`;
    }
    else {
      const waves = Sfx.#waveButtons(s);
      const pg = Sfx.#paramGroups(s);
      $m.innerHTML = head + `<div class="wtypes">${waves}</div><div class="pgroups">${pg}</div>`;
    }
    Sfx.#drawWave(data);
    const $ = id => document.getElementById(id);
    $('sx-play').onclick = () => Sfx.play();
    $('sx-wave').onclick = () => Sfx.play();
    $('sx-name').onchange = e => {
      const it = s ?? mix;
      App.change(() => {
        it.name = e.target.value.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 40) || it.name;
      }, 'none');
    };
    if(!s) return;
    $('sx-random').onclick = () => Sfx.generate('random');
    $('sx-mutate').onclick = () => Sfx.mutate();
    $('sx-lockall').onclick = () => App.change(() => {
      s.locks = s.locks.length ? [] : DAE.Sfxr.PARAMS.map(x => x[0]);
    }, 'none');
    $('sx-var').onclick = () => Sfx.variants(s);
    $m.querySelectorAll('[data-w]').forEach($b => $b.onclick = () => {
      App.change(() => {
        s.params.wave = $b.dataset.w;
      }, 'none');
      Sfx.play();
    });
    $m.querySelectorAll('[data-lock]').forEach($b => $b.onclick = e => {
      e.preventDefault();
      const k = $b.dataset.lock;
      App.change(() => {
        s.locks = s.locks.includes(k) ? s.locks.filter(x => x !== k) : [...s.locks, k];
      }, 'none');
    });
    $m.querySelectorAll('[data-p]').forEach($i => {
      let started = false;
      $i.oninput = () => {
        if(!started) {
          App.begin();
          started = true;
        }
        s.params[$i.dataset.p] = Number($i.value);
        $i.nextElementSibling.textContent = Number($i.value).toFixed(2);
        App.live('none');
      };
      $i.onchange = () => {
        started = false;
        App.render();
        Sfx.play();
      };
    });
  }

  static #drawWave(x) {
    const $c = document.getElementById('sx-wave');
    if(!$c) return;
    const g = $c.getContext('2d');
    const W = $c.width;
    const H = $c.height;
    g.clearRect(0, 0, W, H);
    g.strokeStyle = '#44475A';
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(W, H / 2);
    g.stroke();
    if(!x.length) return;
    g.fillStyle = '#C0C6D0';
    const per = x.length / W;
    for(let px = 0; px < W; px++) {
      let lo = 1;
      let hi = -1;
      const a = Math.floor(px * per);
      const b = Math.max(a + 1, Math.floor((px + 1) * per));
      for(let i = a; i < b && i < x.length; i++) {
        if(x[i] < lo) lo = x[i];
        if(x[i] > hi) hi = x[i];
      }
      if(hi < lo) continue;
      g.fillRect(px, H / 2 - hi * H * 0.45, 1, Math.max(1, (hi - lo) * H * 0.45));
    }
  }
  //#endregion

  //#region [ Right: mixer, sets, export ]
  static variants(s, n = 6) {
    const base = s.name.replace(/_\d+$/, '');
    App.change(p => {
      const ids = [];
      for(let i = 1; i <= n; i++) {
        const v = {
          id: Sfx.newId(),
          name: `${base}_v${i}`,
          gen: s.gen,
          seed: s.seed,
          params: DAE.Sfxr.mutate(s.params, s.seed * 31 + i, s.locks, 0.08),
          locks: [...s.locks],
        };
        p.sfx.push(v);
        ids.push(v.id);
      }
      const st = { id: Sfx.newId(), name: `${base}_set`, items: [s.id, ...ids] };
      p.sets.push(st);
      Sfx.setSel = st.id;
      Sfx.tab = 'sets';
    }, 'none');
  }

  static #mixerBody(p, opt) {
    const mix = Sfx.currentMix;
    if(!mix) {
      return `<p class="note-p">A mix layers up to 5 sounds, each with its own delay and volume,
        into one sound.</p>
        <button id="mx-new" class="mt">${UI.icon('layer-group')} New mix from this sound</button>`;
    }
    const emptyLayer = { sfx: 0, delay: 0, vol: 100 };
    const layers = Array.from({ length: 5 }, (_, i) => mix.layers[i] ?? emptyLayer);
    const lengthOf = s => DAE.Sfxr.render(s.params, s.seed, 11025).length / 11.025;
    const len = layers.reduce((m, l) => {
      const s = p.sfx.find(x => x.id === l.sfx);
      return s ? Math.max(m, l.delay + lengthOf(s)) : m;
    }, 1);
    const rows = layers.map((l, i) => {
      const s = p.sfx.find(x => x.id === l.sfx);
      const w = s ? lengthOf(s) : 0;
      const bar = s
        ? `<i style="left:${l.delay / len * 100}%;width:${w / len * 100}%;background:${layerColor(i)}"></i>`
        : '';
      return `<div class="tr${s ? '' : ' off'}"><b style="font-family:var(--mono);color:var(--muted)">${i + 1}</b>
            <select data-ls="${i}">${opt(l.sfx)}</select><input type="number" data-lv="${i}"
              value="${l.vol}" min="0" max="200" title="Volume %">
            <span class="dl"><input type="number" data-ld="${i}" value="${l.delay}" min="0" step="10"
              title="Delay (ms)">ms<span class="lane">${bar}</span></span></div>`;
    }).join('');
    const count = mix.layers.filter(l => l.sfx).length;
    return `<div class="section">${UI.esc(mix.name)} · ${count} layers</div><div
      class="mix">${rows}</div><button
      id="mx-play" class="mt">${UI.icon('play')} Play mix</button>`;
  }

  static #setsBody(p) {
    const st = p.sets.find(x => x.id === Sfx.setSel) ?? p.sets[0];
    if(st) Sfx.setSel = st.id;
    const list = p.sets.map(x => {
      const on = x.id === Sfx.setSel ? 'on' : '';
      const count = x.items.length;
      const name = UI.esc(x.name);
      return `<div data-set="${x.id}" class="${on}"><span>${name}</span><small>x${count}</small>
          <button data-setplay="${x.id}" title="Play a random item">${UI.icon('dice')}</button><button
            data-setdel="${x.id}" title="Delete set">${UI.icon('trash')}</button></div>`;
    }).join('');
    const empty = '<div class="empty">No sets yet. "Variants" makes one from the current sound.</div>';
    let setItems = '';
    if(st) {
      const items = st.items.map(id => {
        const it = [...p.sfx, ...p.mixes].find(x => x.id === id);
        if(!it) return '';
        return `<div data-si="${id}"><span>${UI.esc(it.name)}</span><button data-siplay="${id}">${UI.icon('play')}</button><button data-sirm="${id}" title="Remove from set">${UI.icon('xmark')}</button></div>`;
      }).join('');
      setItems = `<div class="section mt">${UI.esc(st.name)}</div><div
        class="bank">${items}</div><button
        id="set-add" class="mt">${UI.icon('plus')} Add current sound</button>`;
    }
    const note = 'A set groups variants (e.g. 6 footsteps) the game picks from at random. Export writes one WAV per item.';
    return `<div class="bank">${p.sets.length ? list : empty}</div>
        ${setItems}
        <p class="note-p">${note}</p>`;
  }

  static #exportOptions(ex) {
    const opus = ex.format === 'opus';
    const seg = (attr, values, label, current) => values.map(v => {
      return `<button data-${attr}="${v}" class="${current === v ? 'on' : ''}">${label(v)}</button>`;
    }).join('');
    const formats = Object.entries(Files.FORMATS).map(([f, x]) => {
      return `<button data-format="${f}" class="${ex.format === f ? 'on' : ''}" title="${x.title}">${x.label}</button>`;
    }).join('');
    const rateLabel = r => `${Math.round(r / 1000)}k`;
    const rates = seg('rate', [44100, 22050, 11025, 8000], rateLabel, ex.rate);
    const bits = seg('bits', [16, 8], b => b, ex.bits);
    return `<div class="opts">
        <span>format</span><div class="seg">${formats}</div>
        <span class="${opus ? 'off' : ''}">rate</span><div class="seg${opus ? ' off' : ''}">${rates}</div>
        <span class="${opus ? 'off' : ''}">bits</span><div class="seg${opus ? ' off' : ''}">${bits}</div>
        <span>normalize</span><div class="seg"><button data-norm="1"
          class="${ex.normalize ? 'on' : ''}">on</button><button
          data-norm="0" class="${ex.normalize ? '' : 'on'}">off</button></div>
      </div>`;
  }

  static #right() {
    const p = App.p;
    const $r = document.getElementById('sfx-right');
    const ex = p.export;
    const sounds = p.sfx;
    const opt = sel => {
      const options = sounds.map(s => {
        return `<option value="${s.id}" ${s.id === sel ? 'selected' : ''}>${UI.esc(s.name)}</option>`;
      }).join('');
      return `<option value="0">(empty)</option>` + options;
    };
    const body = Sfx.tab === 'mix' ? Sfx.#mixerBody(p, opt) : Sfx.#setsBody(p);
    const setMode = Sfx.tab === 'sets' && Sfx.setSel;
    const formatLabel = Files.FORMATS[ex.format].label;
    $r.innerHTML = `<div class="tabs" style="display:inline-flex;margin-bottom:10px"><button
        data-tab="mix" class="${Sfx.tab === 'mix' ? 'on' : ''}">Mixer</button>
        <button data-tab="sets" class="${Sfx.tab === 'sets' ? 'on' : ''}">Sets</button></div>${body}
      <div class="section mt">Export</div>
      ${Sfx.#exportOptions(ex)}
      <div class="chips" style="margin-top:10px">
        <button class="primary" id="ex-one">${UI.icon('file-export')} ${formatLabel}</button>
        <button id="ex-many" title="${setMode ? 'Every item of the set' : 'Every sound and mix'}">${setMode ? 'Whole set' : 'All sounds'}</button>
        <button id="ex-copy" title="Copy params as text">${UI.icon('copy')}</button><button
          id="ex-paste" title="Paste params from text">${UI.icon('paste')}</button>
      </div>`;
    Sfx.#bindRight($r);
  }

  static #bindRight($r) {
    const p = App.p;
    const mix = Sfx.currentMix;
    const ex = p.export;
    $r.querySelectorAll('[data-tab]').forEach($b => $b.onclick = () => {
      Sfx.tab = $b.dataset.tab;
      Sfx.#right();
    });
    $r.querySelector('#mx-new')?.addEventListener('click', () => App.change(q => {
      const m = {
        id: Sfx.newId(),
        name: (Sfx.current?.name ?? 'mix') + '_mix',
        layers: [{ sfx: Sfx.current?.id ?? 0, delay: 0, vol: 100 }],
      };
      q.mixes.push(m);
      App.sfxSel = m.id;
    }, 'none'));
    $r.querySelector('#mx-play')?.addEventListener('click', () => Sfx.play());
    const layer = i => {
      while(mix.layers.length <= i) mix.layers.push({ sfx: 0, delay: 0, vol: 100 });
      return mix.layers[i];
    };
    $r.querySelectorAll('[data-ls]').forEach($s => $s.onchange = () => App.change(() => {
      layer(Number($s.dataset.ls)).sfx = Number($s.value);
    }, 'none'));
    $r.querySelectorAll('[data-lv]').forEach($s => $s.onchange = () => App.change(() => {
      const value = Number($s.value);
      layer(Number($s.dataset.lv)).vol = Math.max(0, value ? value : 0);
    }, 'none'));
    $r.querySelectorAll('[data-ld]').forEach($s => $s.onchange = () => App.change(() => {
      const value = Number($s.value);
      layer(Number($s.dataset.ld)).delay = Math.max(0, value ? value : 0);
    }, 'none'));
    $r.querySelectorAll('[data-set]').forEach($d => {
      $d.onclick = () => {
        Sfx.setSel = Number($d.dataset.set);
        Sfx.#right();
      };
      $d.querySelector('span').ondblclick = () => Sfx.rename(Number($d.dataset.set));
    });
    $r.querySelectorAll('[data-setplay]').forEach($b => $b.onclick = e => {
      e.stopPropagation();
      const st = p.sets.find(x => x.id === Number($b.dataset.setplay));
      if(st?.items.length) {
        const pick = st.items[Math.floor(Math.random() * st.items.length)];
        Audio.playBuffer(Sfx.data(pick), 44100);
      }
    });
    $r.querySelectorAll('[data-setdel]').forEach($b => $b.onclick = e => {
      e.stopPropagation();
      App.change(q => {
        q.sets = q.sets.filter(x => x.id !== Number($b.dataset.setdel));
      }, 'none');
    });
    $r.querySelectorAll('[data-siplay]').forEach($b => $b.onclick = () => {
      Audio.playBuffer(Sfx.data(Number($b.dataset.siplay)), 44100);
    });
    $r.querySelectorAll('[data-sirm]').forEach($b => $b.onclick = () => App.change(q => {
      const st = q.sets.find(x => x.id === Sfx.setSel);
      st.items = st.items.filter(x => x !== Number($b.dataset.sirm));
    }, 'none'));
    $r.querySelector('#set-add')?.addEventListener('click', () => App.change(q => {
      const st = q.sets.find(x => x.id === Sfx.setSel);
      if(!st.items.includes(App.sfxSel)) st.items.push(App.sfxSel);
    }, 'none'));
    $r.querySelectorAll('[data-format]').forEach($b => $b.onclick = () => App.change(() => {
      ex.format = $b.dataset.format;
    }, 'none'));
    $r.querySelectorAll('[data-rate]').forEach($b => $b.onclick = () => App.change(() => {
      ex.rate = Number($b.dataset.rate);
    }, 'none'));
    $r.querySelectorAll('[data-bits]').forEach($b => $b.onclick = () => App.change(() => {
      ex.bits = Number($b.dataset.bits);
    }, 'none'));
    $r.querySelectorAll('[data-norm]').forEach($b => $b.onclick = () => App.change(() => {
      ex.normalize = $b.dataset.norm === '1';
    }, 'none'));
    $r.querySelector('#ex-one').onclick = () => Files.exportSfx(App.sfxSel);
    $r.querySelector('#ex-many').onclick = () => {
      const st = Sfx.tab === 'sets' ? p.sets.find(x => x.id === Sfx.setSel) : null;
      Files.exportMany(st ? st.items : [...p.sfx, ...p.mixes].map(x => x.id));
    };
    $r.querySelector('#ex-copy').onclick = async () => {
      const s = Sfx.current;
      if(!s) return;
      const payload = { name: s.name, gen: s.gen, seed: s.seed, params: s.params };
      const text = 'apollo-sfx:' + btoa(JSON.stringify(payload));
      try {
        await navigator.clipboard.writeText(text);
        App.toast('Params copied.');
      }
      catch {
        prompt('Copy this code', text);
      }
    };
    $r.querySelector('#ex-paste').onclick = async () => {
      let text = '';
      try {
        text = await navigator.clipboard.readText();
      }
      catch {}
      if(!text.startsWith('apollo-sfx:')) text = prompt('Paste an apollo-sfx code') ?? '';
      if(!text.startsWith('apollo-sfx:')) return;
      try {
        const raw = JSON.parse(atob(text.slice(11)));
        App.change(q => {
          const s = DAE.Sfxr.normalize({ ...raw, id: Sfx.newId() });
          q.sfx.push(s);
          App.sfxSel = s.id;
        }, 'none');
        Sfx.play();
      }
      catch {
        App.toast('Not a valid code.');
      }
    };
  }
  //#endregion
}

const layerColor = i => DAE.Project.COLORS[i % 8];
