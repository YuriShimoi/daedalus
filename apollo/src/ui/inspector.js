// Inspector: the selected track's instrument (engine, presets, envelope, tone, sample packs) or drum kit.
class Inspector {
  static SOURCES = {
    chip: 'Chip oscillator, own synth core',
    pluck: 'Karplus-Strong string, own synth core',
    fm: '2-operator FM, own synth core',
    organ: 'Drawbar organ (additive), own synth core',
    sample: 'Sample pack',
  };
  static NAMES = { chip: 'chip', pluck: 'pluck', fm: 'fm keys', organ: 'organ', sample: 'sample' };

  static render() {
    const t = App.track;
    const $i = document.getElementById('inspector');
    if(!t) {
      $i.innerHTML = '';
      return;
    }
    $i.innerHTML = t.kind === 'drum' ? Inspector.#kit(t) : Inspector.#inst(t);
    UI.wire($i);
    Inspector.#bind($i, t);
  }

  static #pct = x => Math.round(x * 100);
  static #sec = x => (x < 1 ? Math.round(x * 1000) + 'ms' : x.toFixed(2) + 's');

  static #panText(x) {
    if(x === 0) return 'C';
    const side = x < 0 ? 'L' : 'R';
    return side + Math.round(Math.abs(x) * 100);
  }

  /** Pan slider of a track (shared by melodic and drum tracks). */
  static #panField(t) {
    return UI.field('pan', {
      get: () => t.pan,
      set: v => {
        t.pan = v;
      },
      min: -1,
      max: 1,
      kind: 'mix',
      fmt: Inspector.#panText,
    }, 'adv');
  }

  static #inst(t) {
    const i = t.inst;
    const f = UI.field;
    const sec = Inspector.#sec;
    const set = k => v => {
      i[k] = v;
    };
    const live = () => Inspector.#adsr(t);
    const path = Inspector.#adsrPath(i);
    const attack = {
      get: () => i.a,
      set: set('a'),
      min: 0.001,
      max: 2,
      step: 0.001,
      fmt: sec,
      live,
    };
    const decay = { get: () => i.d, set: set('d'), min: 0.01, max: 4, step: 0.01, fmt: sec, live };
    const release = {
      get: () => i.r,
      set: set('r'),
      min: 0.005,
      max: 3,
      step: 0.005,
      fmt: sec,
      live,
    };
    const env = `<div class="adv"><div class="section mt">Envelope</div>
        <svg class="adsr" viewBox="0 0 220 60" preserveAspectRatio="none"><path d="${path}"
          fill="none" stroke="${t.color}" stroke-width="2.5" stroke-linejoin="round"/></svg>
        ${f('attack', attack)}
        ${f('decay', decay)}
        ${f('sustain', { get: () => i.s, set: set('s'), live })}
        ${f('release', release)}</div>`;
    let tone = '';
    switch(i.engine) {
      case 'chip': {
        const waveButtons = DAE.Instruments.CHIP_WAVES.map(w => {
          return `<button data-wave="${w}" class="${w === i.wave ? 'on' : ''}">${w}</button>`;
        }).join('');
        const vibDepth = {
          get: () => i.vibDepth,
          set: set('vibDepth'),
          max: 1,
          fmt: x => x.toFixed(2) + 'st',
        };
        const vibSpeed = {
          get: () => i.vibSpeed,
          set: set('vibSpeed'),
          min: 0.5,
          max: 12,
          step: 0.1,
          fmt: x => x.toFixed(1) + 'Hz',
        };
        const glide = { get: () => i.glide, set: set('glide'), max: 0.5, step: 0.005, fmt: sec };
        tone = `<div class="waves">${waveButtons}</div>
          <div class="adv">${f('low-pass', { get: () => i.lpf, set: set('lpf') })}
          ${f('vib depth', vibDepth)}
          ${f('vib speed', vibSpeed)}
          ${f('glide', glide)}</div>`;
        break;
      }
      case 'pluck': {
        const pos = { get: () => i.pos, set: set('pos'), min: 0.02, max: 0.5 };
        const damp = { get: () => i.damp, set: set('damp') };
        const body = { get: () => i.body, set: set('body') };
        const drive = { get: () => i.drive, set: set('drive') };
        tone = `<div class="adv">${f('pluck pos', pos)}${f('damping', damp)}
          ${f('body', body)}${f('drive', drive)}</div>`;
        break;
      }
      case 'fm': {
        const toFixed1 = x => x.toFixed(1);
        const ratio = {
          get: () => i.ratio,
          set: set('ratio'),
          min: 0.5,
          max: 8,
          step: 0.5,
          fmt: toFixed1,
        };
        const index = { get: () => i.index, set: set('index'), max: 8, step: 0.1, fmt: toFixed1 };
        const bell = { get: () => i.bell, set: set('bell') };
        const trem = { get: () => i.trem, set: set('trem') };
        tone = `<div class="adv">${f('ratio', ratio)}
          ${f('index', index)}
          ${f('bell', bell)}${f('tremolo', trem)}</div>`;
        break;
      }
      case 'organ': {
        const footages = ['16′', '5⅓′', '8′', '4′', '2⅔′', '2′', '1⅗′', '1⅓′', '1′'];
        const drawbars = footages.map((nm, k) => {
          const setBar = v => {
            i.drawbars[k] = v;
          };
          return f(nm, { get: () => i.drawbars[k], set: setBar, max: 8, step: 1, fmt: x => x });
        }).join('');
        tone = `<div class="adv">${drawbars}
          ${f('percussion', { get: () => i.perc, set: set('perc') })}</div>`;
        break;
      }
      case 'sample': {
        const packs = DAE.Samples.list('melodic');
        const packButtons = packs.map(p => {
          const title = UI.esc(p.title.replace(/ \(.*\)$/, ''));
          return `<button data-pack="${p.name}" class="${p.name === i.pack ? 'on' : ''}">${title}</button>`;
        }).join('');
        const credit = UI.esc(DAE.Samples.packs[i.pack]?.credit ?? 'pack missing');
        const license = UI.esc(DAE.Samples.packs[i.pack]?.license ?? '');
        tone = `<div class="chips">${packButtons}</div>
          <div class="src" style="margin-top:6px">${credit} · ${license}</div>
          <div class="adv">${f('low-pass', { get: () => i.lpf, set: set('lpf') })}</div>`;
        break;
      }
    }
    const presets = Object.keys(DAE.Instruments.PRESETS[i.engine] ?? {});
    const engineButtons = DAE.Instruments.ENGINES.map(e => {
      return `<button data-engine="${e}" class="${e === i.engine ? 'on' : ''}">${Inspector.NAMES[e]}</button>`;
    }).join('');
    const presetButtons = presets.map(p => {
      return `<button data-preset="${p}" class="${p === i.preset ? 'on' : ''}">${p}</button>`;
    }).join('');
    const loadButton = `<button data-io="load">${UI.icon('folder-open')} Load .toon</button>`;
    const saveButton = `<button data-io="save">${UI.icon('floppy-disk')} Save .toon</button>`;
    return `<div class="section">Instrument · ${UI.esc(t.name)}</div>
      <div class="waves" style="grid-template-columns:repeat(3,1fr)">${engineButtons}</div>
      <div class="src">${Inspector.SOURCES[i.engine]}</div>
      <div class="section">Presets</div>
      <div class="chips">${presetButtons}</div>
      <div class="chips adv" style="margin-top:6px">${loadButton}${saveButton}</div>
      <div class="section mt">Tone</div>
      ${f('volume', { get: () => i.vol, set: set('vol') })}
      ${Inspector.#panField(t)}
      ${f('track vol', { get: () => t.vol, set: v => { t.vol = v; }, kind: 'mix' }, 'adv')}
      ${tone}${env}`;
  }

  static #kit(t) {
    const k = t.kit;
    const f = UI.field;
    const hasPack = !!DAE.Samples.packs[k.pack];
    const synthOn = k.mode === 'synth' ? 'on' : '';
    const sampleOn = k.mode === 'sample' ? 'on' : '';
    const sampleOff = hasPack ? '' : 'disabled';
    const credit = UI.esc(DAE.Samples.packs[k.pack]?.credit ?? '');
    const source = k.mode === 'sample' ? credit + ' · CC0' : 'Synth drum voices, own core';
    const tuneText = x => {
      const s = Math.round((x - 0.5) * 24);
      return (s > 0 ? '+' : '') + s + 'st';
    };
    const rows = k.rows.map(r => `<div class="rowname">${r.name}</div>
        ${f('volume', { get: () => r.vol, set: v => { r.vol = v; } })}
        ${f('tune', { get: () => r.tune, set: v => { r.tune = v; }, fmt: tuneText }, 'adv')}
        ${f('decay', { get: () => r.decay, set: v => { r.decay = v; } }, 'adv')}`).join('');
    return `<div class="section">Drum kit · ${UI.esc(t.name)}</div>
      <div class="waves" style="grid-template-columns:1fr 1fr">
        <button data-kit="synth" class="${synthOn}">synth 808</button>
        <button data-kit="sample" class="${sampleOn}" ${sampleOff}>sampled kit</button></div>
      <div class="src">${source}</div>
      ${f('track vol', { get: () => t.vol, set: v => { t.vol = v; }, kind: 'mix' })}
      ${Inspector.#panField(t)}
      ${rows}`;
  }

  static #adsrPath(i) {
    const tot = i.a + i.d + 0.6 + i.r;
    const W = 212;
    const sx = x => 4 + x / tot * W;
    const sy = v => 56 - v * 50;
    return `M4 56L${sx(i.a)} 6L${sx(i.a + i.d)} ${sy(i.s)}H${sx(i.a + i.d + 0.6)}L${sx(tot)} 56`;
  }

  static #adsr(t) {
    document.querySelector('#inspector .adsr path')?.setAttribute('d', Inspector.#adsrPath(t.inst));
  }

  static #bind($i, t) {
    $i.querySelectorAll('[data-engine]').forEach($b => $b.onclick = () => App.change(() => {
      const vol = t.inst.vol;
      const engine = $b.dataset.engine;
      t.inst = DAE.Instruments.make(engine, Object.keys(DAE.Instruments.PRESETS[engine])[0]);
      t.inst.vol = vol;
    }));
    $i.querySelectorAll('[data-preset]').forEach($b => $b.onclick = () => App.change(() => {
      const vol = t.inst.vol;
      const pack = t.inst.pack;
      t.inst = DAE.Instruments.make(t.inst.engine, $b.dataset.preset);
      t.inst.vol = vol;
      if(t.inst.engine === 'sample' && !$b.dataset.preset) t.inst.pack = pack;
    }));
    $i.querySelectorAll('[data-wave]').forEach($b => {
      $b.onclick = () => App.change(() => {
        t.inst.wave = $b.dataset.wave;
      });
    });
    $i.querySelectorAll('[data-pack]').forEach($b => {
      $b.onclick = () => App.change(() => {
        t.inst.pack = $b.dataset.pack;
        delete t.inst.preset;
      });
    });
    $i.querySelectorAll('[data-kit]').forEach($b => {
      $b.onclick = () => App.change(() => {
        t.kit.mode = $b.dataset.kit;
      });
    });
    $i.querySelector('[data-io="save"]')?.addEventListener('click', () => {
      Files.savePreset(t.inst, `${t.inst.engine}-${t.inst.preset ?? t.name}`);
    });
    $i.querySelector('[data-io="load"]')?.addEventListener('click', async () => {
      const obj = await Files.loadPreset();
      if(obj) App.change(() => { t.inst = DAE.Instruments.normalize(obj); });
    });
  }
}
