// Instrument and drum kit defaults + presets. Times in seconds, levels 0..1.
DAE_CORE(DAE => {
  // structuredClone is missing in AudioWorklet scope
  const clone = o => JSON.parse(JSON.stringify(o));
  const ENGINES = [
    'chip', 'pluck', 'fm', 'organ', 'sample', 'mallet', 'bow', 'wind', 'brass', 'choir', 'synth', 'air',
  ];
  const KIT_STYLES = ['808', 'hand', 'brush', 'orchestra', 'taiko', 'metal', 'dust', 'glitch', 'body'];
  const CHIP_WAVES = ['pulse12', 'pulse25', 'pulse50', 'tri', 'saw', 'sine', 'noise'];
  const DRUM_ROWS = ['kick', 'snare', 'hat-closed', 'hat-open', 'tom-lo', 'tom-hi', 'clap', 'crash'];

  const BASE = { vol: 0.7, a: 0.005, d: 0.2, s: 0.7, r: 0.15 };
  const DEFAULTS = {
    chip:   { wave: 'pulse25', lpf: 1, vibDepth: 0, vibSpeed: 5, glide: 0 },
    pluck:  { pos: 0.3, damp: 0.4, body: 0.5, drive: 0, a: 0.001, d: 1.5, s: 0.6, r: 0.25 },
    fm:     { ratio: 1, index: 2.5, bell: 0.4, trem: 0, a: 0.002, d: 1.2, s: 0.4, r: 0.3 },
    organ:  { drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0], perc: 0.3, a: 0.004, d: 0.1, s: 1, r: 0.06 },
    sample: { pack: 'fluid-piano', lpf: 1, a: 0.001, d: 2, s: 0.8, r: 0.35 },
    mallet: { material: 'marimba', hard: 0.5, ring: 0.5, trem: 0, a: 0.001, d: 4, s: 1, r: 0.5 },
    bow:    { players: 4, bright: 0.5, vib: 0.2, grit: 0.15, trem: 0, a: 0.18, d: 0.5, s: 0.85, r: 0.35 },
    wind:   { pipe: 'flute', breath: 0.3, vib: 0.2, scoop: 0.3, a: 0.05, d: 0.2, s: 0.85, r: 0.12 },
    brass:  { players: 2, bright: 0.6, vib: 0.1, mute: 0, a: 0.05, d: 0.3, s: 0.8, r: 0.12 },
    choir:  { vowel: 'ah', players: 4, vib: 0.2, breath: 0.12, a: 0.25, d: 0.5, s: 0.9, r: 0.5 },
    synth:  {
      wave: 'saw', unison: 3, detune: 0.2, cut: 0.6, res: 0.15, env: 0.2, sweep: 0.3, lfo: 0.3, move: 0,
      sub: 0, drive: 0, glide: 0, a: 0.005, d: 0.4, s: 0.6, r: 0.2,
    },
    air:    { scene: 'wind', density: 0.5, tone: 0.5, a: 1, d: 0.1, s: 1, r: 1 },
  };

  // knobs of the engines above, for the page and the command line: key, label, lowest, highest, step
  const KNOBS = {
    mallet: [['hard', 'hardness'], ['ring', 'ring'], ['trem', 'tremolo']],
    bow: [
      ['players', 'players', 1, 6, 1], ['bright', 'brightness'], ['vib', 'vibrato'], ['grit', 'bow noise'],
      ['trem', 'tremolo'],
    ],
    wind: [['breath', 'breath'], ['vib', 'vibrato'], ['scoop', 'scoop', 0, 2, 0.05]],
    brass: [['players', 'players', 1, 4, 1], ['bright', 'brightness'], ['vib', 'vibrato'], ['mute', 'mute']],
    choir: [['players', 'singers', 1, 5, 1], ['vib', 'vibrato'], ['breath', 'breath']],
    synth: [
      ['unison', 'unison', 1, 7, 1], ['detune', 'detune'], ['cut', 'cutoff'], ['res', 'resonance'],
      ['env', 'sweep', -1, 1, 0.01], ['sweep', 'sweep time', 0.01, 2, 0.01], ['lfo', 'lfo Hz', 0.05, 12, 0.05],
      ['move', 'lfo depth'], ['sub', 'sub'], ['drive', 'drive'], ['glide', 'glide', 0, 0.5, 0.005],
    ],
    air: [['density', 'density'], ['tone', 'tone']],
  };
  // named choices of an engine: field -> options
  const CHOICES = {
    chip: { wave: CHIP_WAVES },
    synth: { wave: ['saw', 'square', 'tri'] },
    mallet: {
      material: [
        'marimba', 'xylophone', 'vibes', 'glocken', 'kalimba', 'musicbox', 'glass', 'bell', 'tubular', 'gamelan',
        'steelpan', 'wood', 'stone', 'metal', 'skin',
      ],
    },
    wind: { pipe: ['flute', 'ocarina', 'panpipe', 'clarinet', 'oboe', 'whistle', 'accordion'] },
    choir: { vowel: ['ah', 'oh', 'oo', 'eh', 'ee', 'mm'] },
    air: {
      scene: [
        'wind', 'rain', 'waves', 'stream', 'fire', 'night', 'birds', 'cave', 'underwater', 'hum', 'engine',
        'machine', 'radio', 'crowd', 'city', 'space', 'vinyl',
      ],
    },
  };

  const PRESETS = {
    chip: {
      lead:  { wave: 'pulse25', a: 0.005, d: 0.15, s: 0.6, r: 0.1, vibDepth: 0.15, vibSpeed: 5.5 },
      bass:  { wave: 'tri', a: 0.002, d: 0.1, s: 0.9, r: 0.05 },
      arp:   { wave: 'pulse12', a: 0.001, d: 0.08, s: 0.3, r: 0.05 },
      pad:   {
        wave: 'saw', a: 0.4, d: 0.5, s: 0.7, r: 0.8, lpf: 0.45, vibDepth: 0.08, vibSpeed: 4,
      },
      bell:  { wave: 'sine', a: 0.001, d: 0.9, s: 0, r: 0.6 },
      noise: { wave: 'noise', a: 0.001, d: 0.15, s: 0, r: 0.05 },
    },
    pluck: {
      acoustic: { pos: 0.25, damp: 0.35, body: 0.6, drive: 0 },
      electric: { pos: 0.12, damp: 0.25, body: 0.2, drive: 0.55 },
      bass:     { pos: 0.4, damp: 0.6, body: 0.7, drive: 0.1 },
      harp:     { pos: 0.5, damp: 0.2, body: 0.4, drive: 0 },
      nylon:    { pos: 0.35, damp: 0.55, body: 0.8, drive: 0 },
    },
    fm: {
      'e-piano': { ratio: 1, index: 2.5, bell: 0.4, trem: 0.15 },
      bell:      { ratio: 3.5, index: 4, bell: 0.7, trem: 0, d: 2.5, s: 0 },
      clav:      { ratio: 2, index: 3, bell: 0.9, trem: 0, d: 0.3, s: 0.2 },
      tine:      { ratio: 7, index: 1.5, bell: 0.8, trem: 0.1 },
    },
    organ: {
      jazz:   { drawbars: [8, 8, 8, 0, 0, 0, 0, 0, 0], perc: 0.4 },
      full:   { drawbars: [8, 8, 8, 8, 8, 8, 8, 8, 8], perc: 0 },
      flute:  { drawbars: [0, 0, 8, 4, 0, 0, 0, 0, 0], perc: 0 },
      church: { drawbars: [8, 6, 8, 6, 4, 2, 0, 4, 2], perc: 0, a: 0.05, r: 0.4 },
    },
    sample: {
      piano:    { pack: 'fluid-piano' },
      guitar:   { pack: 'fluid-guitar' },
      'e-piano': { pack: 'fluid-epiano' },
    },
    mallet: {
      marimba:   { material: 'marimba', hard: 0.45 },
      xylophone: { material: 'xylophone', hard: 0.8 },
      vibes:     { material: 'vibes', hard: 0.35, trem: 0.35 },
      glocken:   { material: 'glocken', hard: 0.7 },
      kalimba:   { material: 'kalimba', hard: 0.5 },
      'music-box': { material: 'musicbox', hard: 0.7, ring: 0.45 },
      glass:     { material: 'glass', hard: 0.3, ring: 0.6 },
      bell:      { material: 'bell', hard: 0.5, ring: 0.6 },
      tubular:   { material: 'tubular', hard: 0.5, ring: 0.6 },
      gamelan:   { material: 'gamelan', hard: 0.6 },
      'steel-pan': { material: 'steelpan', hard: 0.5 },
      wood:      { material: 'wood', hard: 0.7 },
      timpani:   { material: 'skin', hard: 0.4, ring: 0.65 },
    },
    bow: {
      strings: { players: 5, bright: 0.45, vib: 0.18, grit: 0.08, a: 0.3, r: 0.6 },
      violin:  { players: 1, bright: 0.65, vib: 0.35, grit: 0.2, a: 0.09, r: 0.18 },
      cello:   { players: 1, bright: 0.4, vib: 0.28, grit: 0.22, a: 0.12, r: 0.25 },
      tremolo: { players: 5, bright: 0.5, vib: 0.05, grit: 0.25, trem: 0.75, a: 0.15, r: 0.4 },
      short:   { players: 4, bright: 0.6, vib: 0, grit: 0.3, a: 0.012, d: 0.16, s: 0.1, r: 0.12 },
      drone:   { players: 3, bright: 0.25, vib: 0.1, grit: 0.45, a: 1.2, r: 1.5 },
    },
    wind: {
      flute:     { pipe: 'flute', breath: 0.3 },
      ocarina:   { pipe: 'ocarina', breath: 0.2, vib: 0.12 },
      panpipe:   { pipe: 'panpipe', breath: 0.55, vib: 0.08, a: 0.03 },
      clarinet:  { pipe: 'clarinet', breath: 0.15, vib: 0.05 },
      oboe:      { pipe: 'oboe', breath: 0.12, vib: 0.22 },
      whistle:   { pipe: 'whistle', breath: 0.25, vib: 0.3, scoop: 0.6 },
      bamboo:    { pipe: 'flute', breath: 0.75, vib: 0.4, scoop: 0.9, a: 0.09, r: 0.25 },
      accordion: { pipe: 'accordion', breath: 0.05, vib: 0, scoop: 0, a: 0.03 },
    },
    brass: {
      section: { players: 4, bright: 0.65 },
      trumpet: { players: 1, bright: 0.85, vib: 0.18, a: 0.03 },
      horn:    { players: 2, bright: 0.3, a: 0.1, r: 0.25 },
      low:     { players: 3, bright: 0.45, a: 0.06, r: 0.2 },
      muted:   { players: 1, bright: 0.8, mute: 0.75, a: 0.02 },
    },
    choir: {
      ah:      { vowel: 'ah' },
      oh:      { vowel: 'oh' },
      oo:      { vowel: 'oo', breath: 0.18, a: 0.4, r: 0.8 },
      hum:     { vowel: 'mm', breath: 0.05, a: 0.4, r: 0.6 },
      solo:    { vowel: 'ah', players: 1, vib: 0.35, a: 0.12 },
      whisper: { vowel: 'oh', breath: 0.95, vib: 0, a: 0.6, r: 1.2 },
    },
    synth: {
      lead:     { wave: 'saw', unison: 2, detune: 0.12, cut: 0.66, res: 0.2, env: 0.15, glide: 0.06 },
      supersaw: { wave: 'saw', unison: 7, detune: 0.3, cut: 0.78, res: 0.05, env: 0.1, d: 0.6, r: 0.25 },
      stab:     { wave: 'saw', unison: 5, detune: 0.22, cut: 0.42, res: 0.25, env: 0.4, sweep: 0.12, d: 0.22, s: 0, r: 0.15 },
      acid:     { wave: 'saw', unison: 1, cut: 0.3, res: 0.8, env: 0.42, sweep: 0.14, drive: 0.3, glide: 0.04, d: 0.3, s: 0.3 },
      bass:     { wave: 'square', unison: 1, cut: 0.34, res: 0.2, env: 0.22, sweep: 0.12, sub: 0.7, d: 0.3, s: 0.6, r: 0.08 },
      growl:    { wave: 'saw', unison: 3, detune: 0.35, cut: 0.38, res: 0.3, env: 0.05, move: 0.35, lfo: 2, sub: 0.5, drive: 0.5 },
      warm:     { wave: 'saw', unison: 5, detune: 0.14, cut: 0.42, res: 0.05, env: 0, move: 0.12, lfo: 0.15, a: 0.8, s: 0.9, r: 1.4 },
      glassy:   { wave: 'tri', unison: 4, detune: 0.1, cut: 0.72, res: 0.3, env: 0, move: 0.25, lfo: 0.2, a: 0.6, s: 0.85, r: 1.6 },
      dark:     { wave: 'square', unison: 4, detune: 0.16, cut: 0.26, res: 0.15, env: 0, move: 0.15, lfo: 0.08, sub: 0.3, a: 1.2, s: 0.9, r: 2 },
      drone:    { wave: 'saw', unison: 6, detune: 0.4, cut: 0.22, res: 0.35, env: 0, move: 0.3, lfo: 0.06, sub: 0.6, drive: 0.2, a: 2, s: 1, r: 2.5 },
    },
    air: {
      wind: { scene: 'wind' }, rain: { scene: 'rain' }, waves: { scene: 'waves' }, stream: { scene: 'stream' },
      fire: { scene: 'fire' }, night: { scene: 'night' }, birds: { scene: 'birds' }, cave: { scene: 'cave' },
      underwater: { scene: 'underwater' }, hum: { scene: 'hum' }, engine: { scene: 'engine' },
      machine: { scene: 'machine' }, radio: { scene: 'radio' }, crowd: { scene: 'crowd' }, city: { scene: 'city' },
      space: { scene: 'space' }, vinyl: { scene: 'vinyl' },
    },
  };

  const KIT_DEFAULT = {
    kick: [0.9, 0.5, 0.5],
    snare: [0.7, 0.5, 0.5],
    'hat-closed': [0.45, 0.5, 0.4],
    'hat-open': [0.4, 0.5, 0.5],
    'tom-lo': [0.7, 0.4, 0.5],
    'tom-hi': [0.65, 0.6, 0.5],
    clap: [0.6, 0.5, 0.5],
    crash: [0.4, 0.5, 0.6],
  };

  class Instruments {
    static ENGINES = ENGINES;
    static CHIP_WAVES = CHIP_WAVES;
    static DRUM_ROWS = DRUM_ROWS;
    static KIT_STYLES = KIT_STYLES;
    static PRESETS = PRESETS;
    static KNOBS = KNOBS;
    static CHOICES = CHOICES;

    static make(engine = 'chip', preset) {
      const inst = { engine, ...BASE, ...clone(DEFAULTS[engine] ?? DEFAULTS.chip) };
      if(preset) Object.assign(inst, clone(PRESETS[engine]?.[preset] ?? {}), { preset });
      return inst;
    }

    /** Keeps known fields and fills the rest (for loaded files and engine switches). */
    static normalize(inst) {
      const engine = ENGINES.includes(inst?.engine) ? inst.engine : 'chip';
      const out = Instruments.make(engine);
      for(const k of Object.keys(out)) {
        if(inst?.[k] === undefined) continue;
        out[k] = k === 'drawbars' ? [...inst[k]].map(Number) : inst[k];
      }
      if(inst?.preset) out.preset = inst.preset;
      return out;
    }

    static makeKit(mode = 'synth') {
      return { mode, style: '808', pack: 'vcsl-kit', rows: DRUM_ROWS.map(name => {
        const [vol, tune, decay] = KIT_DEFAULT[name];
        return { name, vol, tune, decay };
      }) };
    }

    static normalizeKit(kit) {
      const out = Instruments.makeKit(kit?.mode === 'sample' ? 'sample' : 'synth');
      if(kit?.pack) out.pack = kit.pack;
      if(KIT_STYLES.includes(String(kit?.style))) out.style = String(kit.style);
      for(const row of out.rows) {
        const r = kit?.rows?.find(x => x.name === row.name);
        if(r) for(const k of ['vol', 'tune', 'decay']) if(r[k] !== undefined) row[k] = Number(r[k]);
      }
      return out;
    }
  }

  DAE.Instruments = Instruments;
});
