// Acoustic and atmospheric voices: struck bars and bells, bowed strings, winds, brass, choir, a filter synth,
// air (weather, rooms, machines) and the drum kits beyond the 808. All computed, no samples.
DAE_CORE(DAE => {
  const TAU = Math.PI * 2;
  const { Env, Noise, Lowpass, Bandpass, Voice } = DAE.Synth.parts;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const toneHz = cut => 60 * 2 ** (cut * 8.4);   // 0..1 to 60 Hz..20 kHz, the scale of Lowpass

  //#region [ Building blocks ]
  /** Band-limited saw: the jump is rounded over one sample, so high notes do not ring with false tones. */
  class Saw {
    constructor(phase = 0) { this.ph = phase; }

    next(step) {
      this.ph += step;
      if(this.ph >= 1) this.ph -= 1;
      return 2 * this.ph - 1 - Saw.edge(this.ph, step);
    }

    static edge(ph, step) {
      if(ph < step) {
        const x = ph / step;
        return x + x - x * x - 1;
      }
      if(ph > 1 - step) {
        const x = (ph - 1) / step;
        return x * x + x + x + 1;
      }
      return 0;
    }
  }

  /** Square made of two saws half a turn apart. */
  class Square {
    constructor(phase = 0) {
      this.one = new Saw(phase);
      this.two = new Saw((phase + 0.5) % 1);
    }

    next(step) { return (this.one.next(step) - this.two.next(step)) * 0.7; }
  }

  /** State-variable filter: low, band and high at once, cutoff may move at every sample. */
  class Filter {
    constructor(sr) {
      this.sr = sr;
      this.a = 0;
      this.b = 0;
      this.set(1000, 0.7);
    }

    set(hz, q) {
      this.g = Math.tan(Math.PI * clamp(hz, 20, this.sr * 0.45) / this.sr);
      this.k = 1 / q;
      this.n = 1 / (1 + this.g * (this.g + this.k));
    }

    run(x) {
      const high = (x - (this.g + this.k) * this.a - this.b) * this.n;
      const band = this.g * high + this.a;
      const low = this.g * band + this.b;
      this.a = this.g * high + band;
      this.b = this.g * band + low;
      this.band = band;
      this.high = high;
      return low;
    }
  }

  /** Vibrato that starts late, as a player does it. Returns a factor for the frequency. */
  class Vibrato {
    constructor(depth, hz, delay, sr, seed) {
      this.depth = depth * 0.0578;   // semitones to a factor
      this.step = hz / sr;
      this.delay = delay * sr;
      this.ph = (seed % 97) / 97;
      this.t = 0;
    }

    next() {
      this.t++;
      this.ph += this.step;
      const isLate = this.t < this.delay;
      const grow = isLate ? 0 : Math.min(1, (this.t - this.delay) / (this.delay + 1));
      return 1 + Math.sin(TAU * this.ph) * this.depth * grow;
    }
  }

  /** Wandering value 0..1: smooth random steps, for gusts and murmurs. */
  class Drift {
    constructor(noise, hz, sr) {
      this.noise = noise;
      this.step = hz / sr;
      this.ph = 1;
      this.from = 0.5;
      this.to = 0.5;
    }

    next() {
      this.ph += this.step;
      if(this.ph >= 1) {
        this.ph -= Math.floor(this.ph);
        this.from = this.to;
        this.to = this.noise.next() * 0.5 + 0.5;
      }
      const x = this.ph * this.ph * (3 - 2 * this.ph);
      return this.from + (this.to - this.from) * x;
    }
  }

  /** Decaying sine partials: what a struck bar, bell, glass or drum skin does. */
  class Partials {
    /** list: [ratio, level, seconds to fall by 60 dB] */
    constructor(list, hz, sr) {
      this.parts = [];
      for(const [ratio, level, seconds] of list) {
        const f = hz * ratio;
        if(f > sr * 0.45) continue;
        const w = TAU * f / sr;
        const r = Math.exp(-6.9 / (Math.max(seconds, 0.005) * sr));
        this.parts.push({ c: 2 * r * Math.cos(w), rr: r * r, y1: 0, y2: -Math.sin(w) * level / r });
      }
    }

    next() {
      let sum = 0;
      for(const p of this.parts) {
        const y = p.c * p.y1 - p.rr * p.y2;
        p.y2 = p.y1;
        p.y1 = y;
        sum += y;
      }
      return sum;
    }
  }
  //#endregion

  //#region [ Struck ]
  // ratio, level, seconds: measured shapes of real bars and bells, rounded
  const MATERIALS = {
    marimba:  { parts: [[1, 1, 1.1], [3.93, 0.32, 0.35], [9.2, 0.1, 0.12]], click: 0.12 },
    xylophone: { parts: [[1, 1, 0.45], [3, 0.5, 0.2], [6.1, 0.3, 0.1]], click: 0.25 },
    vibes:    { parts: [[1, 1, 4.5], [4, 0.25, 1.6], [10.1, 0.08, 0.5]], click: 0.05 },
    glocken:  { parts: [[1, 1, 3], [2.76, 0.5, 1.8], [5.4, 0.3, 0.9], [8.93, 0.15, 0.4]], click: 0.15 },
    kalimba:  { parts: [[1, 1, 1.6], [2.01, 0.12, 0.6], [5.42, 0.22, 0.25], [12.1, 0.08, 0.08]], click: 0.2 },
    musicbox: { parts: [[1, 1, 2.2], [2.98, 0.35, 0.9], [6.27, 0.25, 0.4], [10.6, 0.1, 0.2]], click: 0.18 },
    glass:    { parts: [[1, 1, 3.6], [2.32, 0.4, 2.2], [4.25, 0.25, 1.3], [6.63, 0.12, 0.7]], click: 0.06 },
    bell:     { parts: [[0.5, 0.5, 7], [1, 1, 5], [1.19, 0.5, 3.6], [1.5, 0.35, 3], [2, 0.6, 2.4],
      [2.67, 0.3, 1.5], [4.1, 0.2, 0.8]], click: 0.1 },
    tubular:  { parts: [[1, 1, 5], [1.5, 0.6, 4], [2.08, 0.45, 3], [2.71, 0.3, 2], [3.4, 0.2, 1.2]], click: 0.1 },
    gamelan:  { parts: [[1, 1, 3.4], [1.008, 0.8, 3.2], [2.76, 0.35, 1.4], [5.2, 0.2, 0.6]], click: 0.12 },
    steelpan: { parts: [[1, 1, 1.3], [2, 0.6, 0.9], [3.01, 0.3, 0.6], [4.12, 0.15, 0.35]], click: 0.08 },
    wood:     { parts: [[1, 1, 0.12], [2.57, 0.5, 0.07], [4.95, 0.25, 0.04]], click: 0.3 },
    stone:    { parts: [[1, 1, 0.3], [1.72, 0.6, 0.22], [3.31, 0.4, 0.14], [5.9, 0.2, 0.06]], click: 0.4 },
    metal:    { parts: [[1, 1, 1.4], [1.47, 0.8, 1.2], [2.09, 0.7, 1], [2.56, 0.6, 0.8], [3.93, 0.5, 0.5],
      [5.77, 0.3, 0.3]], click: 0.3 },
    skin:     { parts: [[1, 1, 0.9], [1.59, 0.5, 0.5], [2.14, 0.35, 0.35], [2.65, 0.2, 0.25]], click: 0.15 },
  };

  class MalletVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, i.s, i.r, o.sr));
      this.i = i;
      const material = MATERIALS[i.material] ?? MATERIALS.marimba;
      const hard = clamp(i.hard * (0.6 + this.vel * 0.6), 0, 1.2);
      const ring = 0.25 * 16 ** i.ring;
      const high = clamp(440 / o.hz, 0.35, 1.6);   // high bars ring shorter
      const list = material.parts.map(([ratio, level, seconds], n) => {
        const dull = n ? Math.min(1.4, hard * 1.6) ** (0.5 + n * 0.35) : 1;
        return [ratio, level * dull, seconds * ring * high];
      });
      this.partials = new Partials(list, o.hz, o.sr);
      this.noise = new Noise(o.seed);
      this.click = material.click * hard;
      this.clickFall = Math.exp(-1 / (0.003 * o.sr));
      this.clickTone = new Lowpass(0.45 + hard * 0.4, o.sr);
      this.trem = 0;
    }

    sample() {
      this.click *= this.clickFall;
      this.trem += 5.2 / this.sr;
      const shake = 1 - this.i.trem * 0.5 * (1 + Math.sin(TAU * this.trem));
      const hit = this.clickTone.run(this.noise.next()) * this.click * 3;
      const body = this.partials.next() * 0.5 * shake;
      return (body + hit) * this.env.next() * this.vel * this.i.vol;
    }
  }
  //#endregion

  //#region [ Bowed, blown and sung ]
  class BowVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, i.s, i.r, o.sr));
      this.i = i;
      const noise = new Noise(o.seed);
      const count = Math.round(clamp(i.players, 1, 6));
      this.saws = [];
      for(let n = 0; n < count; n++) {
        const spread = count > 1 ? (n / (count - 1) - 0.5) * 0.011 : 0;
        const vibrato = new Vibrato(i.vib, 4.8 + noise.next() * 0.7, 0.18 + n * 0.05, o.sr, o.seed + n * 31);
        this.saws.push({ saw: new Saw(noise.next() * 0.5 + 0.5), tune: 1 + spread, vibrato });
      }
      this.gain = 0.42 / Math.sqrt(count);
      this.noise = noise;
      this.tone = new Lowpass(clamp(0.38 + i.bright * 0.42 + Math.log2(o.hz / 220) * 0.05, 0.2, 1), o.sr);
      const size = o.hz < 200 ? 0.6 : 1;   // a cello body is bigger than a violin's
      this.body = [[290, 2.5, 0.9], [700, 3, 0.6], [2300, 2, 0.35]].map(([hz, q, level]) => {
        return { band: new Bandpass(hz * size, q, o.sr), level };
      });
      this.rub = new Bandpass(clamp(o.hz * 5, 900, 6000), 0.8, o.sr);
      this.trem = 0;
    }

    sample() {
      let sum = 0;
      for(const s of this.saws) sum += s.saw.next(this.hz * s.tune * s.vibrato.next() / this.sr);
      const level = this.env.next();
      const grain = this.rub.run(this.noise.next()) * this.i.grit * 0.6;
      const raw = this.tone.run(sum * this.gain) + grain;
      let out = raw * 0.6;
      for(const b of this.body) out += b.band.run(raw) * b.level;
      this.trem += 11 / this.sr;
      const shake = 1 - this.i.trem * (0.5 + 0.5 * Math.sin(TAU * this.trem));
      return out * level * shake * this.vel * this.i.vol;
    }
  }

  const PIPES = {
    flute:     { harmonics: [1, 0.32, 0.1, 0.04], air: 1 },
    ocarina:   { harmonics: [1, 0.05, 0.03], air: 0.6 },
    panpipe:   { harmonics: [1, 0.06, 0.24, 0.02, 0.06], air: 1.8 },
    clarinet:  { harmonics: [1, 0.04, 0.55, 0.05, 0.32, 0.04, 0.16, 0.02, 0.08], air: 0.3 },
    oboe:      { harmonics: [0.5, 0.9, 1, 0.7, 0.45, 0.4, 0.25, 0.15, 0.1], air: 0.25 },
    whistle:   { harmonics: [1, 0.02], air: 0.35 },
    accordion: { harmonics: [1, 0.7, 0.55, 0.5, 0.35, 0.3, 0.2, 0.18, 0.12], air: 0.15 },
  };

  class WindVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, i.s, i.r, o.sr));
      this.i = i;
      const pipe = PIPES[i.pipe] ?? PIPES.flute;
      const total = pipe.harmonics.reduce((a, b) => a + b, 0);
      this.levels = pipe.harmonics
        .map(level => level / total)
        .filter((level, n) => o.hz * (n + 1) < o.sr * 0.45);
      this.ph = 0;
      this.beat = 0;
      this.isDouble = i.pipe === 'accordion';
      this.vibrato = new Vibrato(i.vib, 5.1, 0.25, o.sr, o.seed);
      this.noise = new Noise(o.seed);
      this.air = new Bandpass(clamp(o.hz * 2, 400, 7000), 1.1, o.sr);
      this.breath = i.breath * pipe.air;
      this.scoop = i.scoop;
      this.scoopFall = Math.exp(-1 / (0.045 * o.sr));
    }

    wave(ph) {
      let sum = 0;
      for(let n = 0; n < this.levels.length; n++) sum += Math.sin(TAU * ph * (n + 1)) * this.levels[n];
      return sum;
    }

    sample() {
      this.scoop *= this.scoopFall;
      const bend = 2 ** (-this.scoop / 12);
      this.ph += this.hz * this.vibrato.next() * bend / this.sr;
      let tone = this.wave(this.ph);
      if(this.isDouble) {
        this.beat += this.hz * 1.004 / this.sr;
        tone = (tone + this.wave(this.beat)) * 0.6;
      }
      const start = Math.exp(-this.t / (0.05 * this.sr));
      const air = this.air.run(this.noise.next()) * this.breath * (0.35 + start * 1.4);
      return (tone * 0.85 + air) * this.env.next() * this.vel * this.i.vol;
    }
  }

  class BrassVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, i.s, i.r, o.sr));
      this.i = i;
      const noise = new Noise(o.seed);
      const count = Math.round(clamp(i.players, 1, 4));
      this.saws = Array.from({ length: count }, (_, n) => {
        const spread = count > 1 ? (n / (count - 1) - 0.5) * 0.009 : 0;
        return { saw: new Saw(noise.next() * 0.5 + 0.5), tune: 1 + spread };
      });
      this.gain = 0.55 / Math.sqrt(count);
      this.filter = new Filter(o.sr);
      this.vibrato = new Vibrato(i.vib, 5, 0.35, o.sr, o.seed);
      this.scoop = 0.35;
      this.scoopFall = Math.exp(-1 / (0.03 * o.sr));
      this.wah = i.mute;
    }

    sample() {
      this.scoop *= this.scoopFall;
      const step = this.hz * this.vibrato.next() * 2 ** (-this.scoop / 12) / this.sr;
      let sum = 0;
      for(const s of this.saws) sum += s.saw.next(step * s.tune);
      const level = this.env.next();
      // louder is brighter: the sound of brass
      if(this.t % 16 === 0) {
        const open = level * (0.4 + this.vel * 0.7) * this.i.bright;
        this.filter.set(this.hz * (1.1 + open * 9) + 120, 0.8 + this.wah * 2.2);
      }
      const low = this.filter.run(sum * this.gain);
      const out = low * (1 - this.wah) + this.filter.band * this.wah * 1.4;
      return Math.tanh(out * 1.3) * level * this.vel * this.i.vol;
    }
  }

  const VOWELS = {
    ah: [[800, 9, 1], [1150, 10, 0.55], [2900, 16, 0.3], [3900, 18, 0.15]],
    oh: [[450, 8, 1], [800, 10, 0.5], [2830, 18, 0.16], [3800, 20, 0.08]],
    oo: [[325, 7, 1], [700, 11, 0.28], [2700, 18, 0.08], [3800, 20, 0.04]],
    eh: [[400, 8, 1], [1600, 14, 0.4], [2700, 18, 0.25], [3300, 20, 0.12]],
    ee: [[300, 7, 1], [2000, 16, 0.35], [2950, 20, 0.28], [3900, 22, 0.12]],
    mm: [[250, 5, 1], [900, 9, 0.1], [2200, 14, 0.04]],
  };

  class ChoirVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, i.s, i.r, o.sr));
      this.i = i;
      const noise = new Noise(o.seed);
      const count = Math.round(clamp(i.players, 1, 5));
      this.singers = Array.from({ length: count }, (_, n) => {
        const off = count > 1 ? noise.next() * 0.007 : 0;
        const vibrato = new Vibrato(i.vib, 4.6 + noise.next() * 0.9, 0.3 + n * 0.08, o.sr, o.seed + n * 17);
        return { saw: new Saw(noise.next() * 0.5 + 0.5), tune: 1 + off, vibrato };
      });
      this.gain = 0.5 / Math.sqrt(count);
      const size = o.hz < 190 ? 0.87 : 1.08;   // low voices have longer throats
      this.bands = (VOWELS[i.vowel] ?? VOWELS.ah).map(([hz, q, level]) => {
        return { band: new Bandpass(hz * size, q * 0.6, o.sr), level };
      });
      this.noise = noise;
      this.soft = new Lowpass(0.72, o.sr);
    }

    sample() {
      let sum = 0;
      for(const s of this.singers) sum += s.saw.next(this.hz * s.tune * s.vibrato.next() / this.sr);
      const air = this.noise.next() * this.i.breath * 0.5;
      const raw = this.soft.run(sum * this.gain) * (1 - this.i.breath * 0.7) + air;
      let out = raw * 0.04;
      for(const b of this.bands) out += b.band.run(raw) * b.level;
      return out * 1.5 * this.env.next() * this.vel * this.i.vol;
    }
  }
  //#endregion

  //#region [ Filter synth ]
  class SynthVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, i.s, i.r, o.sr));
      this.i = i;
      const noise = new Noise(o.seed);
      const count = Math.round(clamp(i.unison, 1, 7));
      const Wave = i.wave === 'square' ? Square : Saw;
      this.oscs = Array.from({ length: count }, (_, n) => {
        const place = count > 1 ? n / (count - 1) - 0.5 : 0;
        return { osc: new Wave(noise.next() * 0.5 + 0.5), tune: 2 ** (place * i.detune * 0.9 / 12) };
      });
      this.isSoft = i.wave === 'tri';
      this.gain = 0.5 / Math.sqrt(count);
      this.sub = 0;
      this.filter = new Filter(o.sr);
      this.sweep = Math.exp(-1 / (Math.max(0.01, i.sweep) * o.sr));
      this.open = 1;
      this.lfo = (o.seed % 89) / 89;
      this.now = o.fromHz && i.glide > 0 ? o.fromHz : o.hz;
      this.glide = i.glide > 0 ? 1 - Math.exp(-1 / (i.glide * 0.4 * o.sr)) : 1;
    }

    sample() {
      const i = this.i;
      this.now += (this.hz - this.now) * this.glide;
      let sum = 0;
      for(const s of this.oscs) sum += s.osc.next(this.now * s.tune / this.sr);
      this.sub += this.now * 0.5 / this.sr;
      sum = sum * this.gain + Math.sin(TAU * this.sub) * i.sub * 0.6;
      this.open *= this.sweep;
      this.lfo += i.lfo / this.sr;
      if(this.t % 8 === 0) {
        const wave = Math.sin(TAU * this.lfo) * i.move * 0.25;
        const cut = clamp(i.cut + this.open * i.env * (0.5 + this.vel * 0.6) + wave, 0.02, 1);
        this.filter.set(toneHz(cut), 0.6 + i.res * i.res * 11);
      }
      let out = this.filter.run(sum);
      if(this.isSoft) out *= 0.8;
      if(i.drive > 0) out = Math.tanh(out * (1 + i.drive * 6)) / (1 + i.drive * 0.8);
      return out * this.env.next() * this.vel * i.vol;
    }
  }
  //#endregion

  //#region [ Air ]
  /** Small sounds at random moments: drops, crackles, chirps. make(noise) returns { next(), done }. */
  class Scatter {
    constructor(noise, perSecond, sr, make) {
      this.noise = noise;
      this.chance = perSecond / sr;
      this.make = make;
      this.items = [];
    }

    next() {
      const isTime = this.noise.next() * 0.5 + 0.5 < this.chance;
      if(isTime && this.items.length < 12) this.items.push(this.make(this.noise));
      let sum = 0;
      for(let n = this.items.length - 1; n >= 0; n--) {
        sum += this.items[n].next();
        if(this.items[n].done) this.items.splice(n, 1);
      }
      return sum;
    }
  }

  /** A sine that glides from one pitch to another while it fades: a drop, a chirp, a creak. */
  class Chirp {
    constructor(from, to, seconds, level, sr, flutter = 0) {
      this.from = from;
      this.to = to;
      this.size = seconds * sr;
      this.level = level;
      this.sr = sr;
      this.flutter = flutter;
      this.t = 0;
      this.ph = 0;
    }

    get done() { return this.t >= this.size; }

    next() {
      const x = this.t++ / this.size;
      const wave = this.flutter ? 1 + Math.sin(TAU * x * this.flutter) * 0.12 : 1;
      this.ph += (this.from + (this.to - this.from) * x) * wave / this.sr;
      const shape = Math.min(1, x * 12) * (1 - x) ** 1.6;
      return Math.sin(TAU * this.ph) * shape * this.level;
    }
  }

  const between = (noise, low, high) => low + (noise.next() * 0.5 + 0.5) * (high - low);

  // every scene: (noise, sample rate, density 0..1, tone 0..1) => function that returns the next sample
  const SCENES = {
    wind(noise, sr, density, tone) {
      const gust = new Drift(noise, 0.25 + density * 0.5, sr);
      const whistle = new Filter(sr);
      const base = new Lowpass(0.35 + tone * 0.2, sr);
      let count = 0;
      return () => {
        const g = gust.next();
        const n = noise.next();
        if(count++ % 32 === 0) whistle.set(260 + g * (500 + tone * 900), 3 + g * 5);
        whistle.run(n);
        return base.run(n) * (0.35 + g * 0.6) + whistle.band * g * 0.32;
      };
    },
    rain(noise, sr, density, tone) {
      const sheet = new Bandpass(2600 + tone * 3400, 0.5, sr);
      const low = new Lowpass(0.4, sr);
      const drops = new Scatter(noise, 12 + density * 60, sr, rng => {
        const hz = between(rng, 1400, 4200);
        return new Chirp(hz, hz * 1.5, between(rng, 0.006, 0.03), between(rng, 0.05, 0.3), sr);
      });
      return () => {
        const n = noise.next();
        return sheet.run(n) * (0.25 + density * 0.45) + low.run(n) * 0.18 * density + drops.next() * 0.5;
      };
    },
    waves(noise, sr, density, tone) {
      const swell = new Drift(noise, 0.16 + density * 0.1, sr);
      const deep = new Lowpass(0.36, sr);
      const foam = new Bandpass(2200 + tone * 2600, 0.6, sr);
      return () => {
        const g = swell.next();
        const n = noise.next();
        return deep.run(n) * (0.4 + g * 0.9) + foam.run(n) * g * g * 0.55;
      };
    },
    stream(noise, sr, density, tone) {
      const bed = new Bandpass(900 + tone * 900, 0.7, sr);
      const bubbles = new Scatter(noise, 25 + density * 50, sr, rng => {
        const hz = between(rng, 420, 1500);
        return new Chirp(hz, hz * 1.35, between(rng, 0.02, 0.07), between(rng, 0.05, 0.24), sr);
      });
      return () => bed.run(noise.next()) * 0.4 + bubbles.next();
    },
    fire(noise, sr, density, tone) {
      const roar = new Lowpass(0.3 + tone * 0.12, sr);
      const flicker = new Drift(noise, 5, sr);
      const crack = new Bandpass(2400, 1.2, sr);
      let snap = 0;
      const fall = Math.exp(-1 / (0.0035 * sr));
      const chance = (5 + density * 16) / sr;
      return () => {
        const n = noise.next();
        snap *= fall;
        if(noise.next() * 0.5 + 0.5 < chance) snap = between(noise, 0.3, 1.6);
        return roar.run(n) * (0.5 + flicker.next() * 0.5) + crack.run(n) * snap * 1.4;
      };
    },
    night(noise, sr, density, tone) {
      const bed = new Lowpass(0.4, sr);
      const crickets = Array.from({ length: 2 + Math.round(density * 3) }, () => ({
        hz: between(noise, 3600, 4900) * (0.85 + tone * 0.3),
        rate: between(noise, 14, 22),
        song: new Drift(noise, between(noise, 0.5, 1.1), sr),
        ph: 0,
        level: between(noise, 0.03, 0.1),
      }));
      let t = 0;
      return () => {
        t++;
        let sum = bed.run(noise.next()) * 0.12;
        for(const c of crickets) {
          c.ph += c.hz / sr;
          const isSinging = c.song.next() > 0.42;
          const pulse = Math.max(0, Math.sin(TAU * t * c.rate / sr));
          if(isSinging) sum += Math.sin(TAU * c.ph) * pulse * c.level;
        }
        return sum;
      };
    },
    birds(noise, sr, density, tone) {
      const leaves = new Bandpass(3200, 0.4, sr);
      const breeze = new Drift(noise, 0.3, sr);
      const calls = new Scatter(noise, 0.7 + density * 2.6, sr, rng => {
        const hz = between(rng, 2100, 4300) * (0.8 + tone * 0.4);
        const to = hz * between(rng, 0.75, 1.35);
        return new Chirp(hz, to, between(rng, 0.08, 0.32), between(rng, 0.05, 0.2), sr, between(rng, 0, 9));
      });
      return () => leaves.run(noise.next()) * (0.05 + breeze.next() * 0.1) + calls.next();
    },
    cave(noise, sr, density, tone) {
      const bed = new Lowpass(0.24, sr);
      const drip = new Scatter(noise, 0.5 + density * 1.8, sr, rng => {
        const hz = between(rng, 600, 1700) * (0.8 + tone * 0.5);
        return new Chirp(hz, hz * 1.7, between(rng, 0.05, 0.12), between(rng, 0.15, 0.45), sr);
      });
      const moan = new Drift(noise, 0.2, sr);
      return () => bed.run(noise.next()) * (0.6 + moan.next() * 0.8) + drip.next();
    },
    underwater(noise, sr, density, tone) {
      const bed = new Lowpass(0.26 + tone * 0.1, sr);
      const sway = new Drift(noise, 0.35, sr);
      const bubbles = new Scatter(noise, 1.5 + density * 8, sr, rng => {
        const hz = between(rng, 180, 620);
        return new Chirp(hz, hz * 2.1, between(rng, 0.05, 0.16), between(rng, 0.06, 0.24), sr);
      });
      return () => bed.run(noise.next()) * (0.9 + sway.next()) + bubbles.next();
    },
    hum(noise, sr, density, tone) {
      const hiss = new Bandpass(3000 + tone * 3000, 0.5, sr);
      const waver = new Drift(noise, 0.7, sr);
      let ph = 0;
      return () => {
        ph += 50 / sr;
        const mains = Math.sin(TAU * ph) * 0.3 + Math.sin(TAU * ph * 2) * 0.22 + Math.sin(TAU * ph * 4) * 0.06;
        return mains * (0.8 + waver.next() * 0.3) + hiss.run(noise.next()) * 0.1 * (0.3 + density);
      };
    },
    engine(noise, sr, density, tone) {
      const body = new Lowpass(0.3 + tone * 0.15, sr);
      const saw = new Saw(0.1);
      const load = new Drift(noise, 0.4, sr);
      const hz = 34 + density * 40;
      let ph = 0;
      return () => {
        const pull = 1 + (load.next() - 0.5) * 0.04;
        ph += hz * 0.5 * pull / sr;
        const throb = 0.65 + 0.35 * Math.sin(TAU * ph);
        return body.run(saw.next(hz * pull / sr) * 0.9 + noise.next() * 0.5) * throb * 1.5;
      };
    },
    machine(noise, sr, density, tone) {
      const steam = new Bandpass(4200 + tone * 1500, 0.6, sr);
      const low = new Lowpass(0.3, sr);
      const rate = 1 + Math.round(density * 3);
      let t = 0;
      let ring = null;
      return () => {
        const turn = (t++ * rate / sr) % 1;
        if(turn < rate / sr) ring = new Partials(MATERIALS.metal.parts.map(p => [p[0], p[1], p[2] * 0.12]), 210, sr);
        const puff = Math.exp(-turn * 7) * 0.35;
        const n = noise.next();
        return low.run(n) * 0.5 + steam.run(n) * puff + (ring?.next() ?? 0) * 0.14;
      };
    },
    radio(noise, sr, density, tone) {
      const band = new Bandpass(1500 + tone * 1200, 1.4, sr);
      const tune = new Drift(noise, 0.8, sr);
      let ph = 0;
      let crack = 0;
      return () => {
        const x = tune.next();
        ph += (380 + x * 900) / sr;
        crack *= 0.995;
        if(noise.next() * 0.5 + 0.5 < (2 + density * 14) / sr) crack = 1;
        const whine = Math.sin(TAU * ph) * 0.05 * x;
        return band.run(noise.next()) * (0.3 + x * 0.3 + crack) + whine;
      };
    },
    crowd(noise, sr, density, tone) {
      const voices = Array.from({ length: 5 }, (_, n) => ({
        low: new Bandpass(between(noise, 320, 620) * (0.9 + tone * 0.2), 5, sr),
        high: new Bandpass(between(noise, 1100, 2100), 6, sr),
        talk: new Drift(noise, 2.2 + n * 0.5, sr),
      }));
      const bed = new Bandpass(600, 0.5, sr);
      return () => {
        const n = noise.next();
        let sum = bed.run(n) * (0.2 + density * 0.4);
        for(const v of voices) {
          const loud = Math.max(0, v.talk.next() - 0.35);
          sum += (v.low.run(n) * 1.6 + v.high.run(n) * 0.5) * loud * (0.4 + density);
        }
        return sum;
      };
    },
    city(noise, sr, density, tone) {
      const road = new Lowpass(0.34 + tone * 0.1, sr);
      const pass = new Drift(noise, 0.22 + density * 0.2, sr);
      const tyres = new Bandpass(900, 0.6, sr);
      return () => {
        const near = pass.next();
        const n = noise.next();
        return road.run(n) * (0.7 + near * 0.6) + tyres.run(n) * near * near * 0.4;
      };
    },
    space(noise, sr, density, tone) {
      const bed = new Lowpass(0.2, sr);
      const slow = new Drift(noise, 0.12, sr);
      const shine = new Filter(sr);
      let count = 0;
      return () => {
        const x = slow.next();
        const n = noise.next();
        if(count++ % 64 === 0) shine.set(500 + x * 1600 * (0.5 + tone), 14);
        shine.run(n);
        return bed.run(n) * 1.6 + shine.band * 0.1 * (0.4 + density);
      };
    },
    vinyl(noise, sr, density, tone) {
      const hiss = new Bandpass(5200, 0.4, sr);
      const pops = new Scatter(noise, 3 + density * 14, sr, rng => {
        const hz = between(rng, 900, 3600) * (0.7 + tone * 0.6);
        return new Chirp(hz, hz * 0.6, between(rng, 0.001, 0.004), between(rng, 0.1, 0.7), sr);
      });
      return () => hiss.run(noise.next()) * 0.07 + pops.next() * 0.6;
    },
  };

  class AirVoice extends Voice {
    constructor(o) {
      const i = o.inst;
      super(o, new Env(i.a, i.d, 1, i.r, o.sr));
      this.i = i;
      const noise = new Noise(o.seed * 7 + 3);
      const make = SCENES[i.scene] ?? SCENES.wind;
      this.scene = make(noise, o.sr, i.density, i.tone);
    }

    sample() {
      this.quiet = 0;   // silence between two drips is not the end
      return this.scene() * 0.6 * this.env.next() * this.vel * this.i.vol;
    }
  }
  //#endregion

  //#region [ Drum kits ]
  // A hit is a falling tone, a noise burst and ringing partials, each optional. Times in seconds.
  // tone: [Hz, start factor, fall, decay, level]; noise: [Hz, q, attack, decay, level]; ring: [material, Hz, length, level]
  const KITS = {
    hand: {
      kick: { tone: [72, 1.8, 0.02, 0.16, 0.9], noise: [400, 0.7, 0, 0.02, 0.25] },
      snare: { tone: [190, 1.3, 0.01, 0.05, 0.4], noise: [2600, 0.7, 0, 0.07, 0.7] },
      'hat-closed': { noise: [6800, 0.9, 0.012, 0.035, 0.5] },
      'hat-open': { noise: [6200, 0.8, 0.03, 0.11, 0.5] },
      'tom-lo': { ring: ['skin', 175, 0.45, 0.8], noise: [900, 0.8, 0, 0.012, 0.3] },
      'tom-hi': { ring: ['skin', 330, 0.3, 0.7], noise: [1500, 0.8, 0, 0.01, 0.3] },
      clap: { noise: [1500, 1.1, 0.002, 0.06, 0.9] },
      crash: { ring: ['glocken', 2100, 0.7, 0.25], noise: [7500, 0.6, 0.05, 0.4, 0.25] },
    },
    brush: {
      kick: { tone: [58, 1.5, 0.02, 0.2, 0.75] },
      snare: { noise: [2400, 0.5, 0.025, 0.12, 0.6], tone: [180, 1.1, 0.01, 0.04, 0.15] },
      'hat-closed': { ring: ['metal', 3100, 0.05, 0.12], noise: [8200, 0.7, 0.001, 0.05, 0.3] },
      'hat-open': { ring: ['metal', 2700, 0.4, 0.14], noise: [7600, 0.6, 0.001, 0.3, 0.3] },
      'tom-lo': { ring: ['skin', 95, 0.6, 0.6] },
      'tom-hi': { ring: ['skin', 150, 0.5, 0.55] },
      clap: { ring: ['wood', 1150, 0.5, 0.6] },
      crash: { ring: ['metal', 1900, 0.9, 0.12], noise: [6500, 0.4, 0.01, 0.9, 0.35] },
    },
    orchestra: {
      kick: { tone: [46, 1.4, 0.05, 0.55, 1], noise: [180, 0.6, 0, 0.06, 0.4] },
      snare: { tone: [210, 1.2, 0.01, 0.06, 0.35], noise: [3300, 0.5, 0.001, 0.13, 0.75] },
      'hat-closed': { ring: ['glocken', 3500, 0.08, 0.3] },
      'hat-open': { ring: ['glocken', 3500, 0.7, 0.3] },
      'tom-lo': { ring: ['skin', 73, 1.2, 1], noise: [400, 0.7, 0, 0.02, 0.25] },
      'tom-hi': { ring: ['skin', 110, 1.1, 0.95], noise: [500, 0.7, 0, 0.02, 0.25] },
      clap: { ring: ['wood', 1450, 0.45, 0.8] },
      crash: { ring: ['metal', 640, 1.3, 0.1], noise: [5200, 0.3, 0.004, 1.5, 0.7] },
    },
    taiko: {
      kick: { tone: [52, 1.7, 0.03, 0.5, 1], ring: ['skin', 78, 0.9, 0.5], noise: [300, 0.6, 0, 0.02, 0.4] },
      snare: { ring: ['skin', 390, 0.18, 0.8], noise: [2000, 0.8, 0, 0.02, 0.5] },
      'hat-closed': { ring: ['wood', 1900, 0.35, 0.5] },
      'hat-open': { ring: ['wood', 1350, 0.6, 0.6] },
      'tom-lo': { tone: [84, 1.5, 0.02, 0.32, 0.7], ring: ['skin', 120, 0.6, 0.5] },
      'tom-hi': { tone: [128, 1.4, 0.02, 0.24, 0.65], ring: ['skin', 185, 0.5, 0.5] },
      clap: { ring: ['wood', 2500, 0.8, 0.7], noise: [3500, 1, 0, 0.01, 0.3] },
      crash: { ring: ['bell', 92, 0.8, 0.5], noise: [1200, 0.4, 0.02, 0.7, 0.2] },
    },
    metal: {
      kick: { tone: [44, 3, 0.02, 0.22, 1.2], noise: [900, 0.7, 0, 0.015, 0.7], drive: 0.7 },
      snare: { ring: ['metal', 420, 0.25, 0.4], noise: [2900, 0.5, 0, 0.12, 0.9], drive: 0.4 },
      'hat-closed': { ring: ['metal', 4200, 0.04, 0.3], noise: [9000, 0.8, 0, 0.02, 0.3] },
      'hat-open': { noise: [6400, 0.5, 0.01, 0.28, 0.6] },
      'tom-lo': { ring: ['metal', 140, 0.6, 0.5], drive: 0.3 },
      'tom-hi': { ring: ['metal', 230, 0.45, 0.5], drive: 0.3 },
      clap: { ring: ['stone', 900, 0.7, 0.6], noise: [2200, 0.9, 0, 0.04, 0.5] },
      crash: { ring: ['metal', 310, 1.4, 0.3], noise: [4200, 0.3, 0.002, 0.8, 0.6] },
    },
    dust: {
      kick: { tone: [54, 1.9, 0.025, 0.2, 1], noise: [500, 0.6, 0, 0.012, 0.2], dull: 0.52 },
      snare: { tone: [170, 1.2, 0.01, 0.06, 0.45], noise: [1700, 0.5, 0.001, 0.1, 0.7], dull: 0.66 },
      'hat-closed': { noise: [5200, 0.7, 0.002, 0.03, 0.4], dull: 0.78 },
      'hat-open': { noise: [4800, 0.6, 0.004, 0.14, 0.4], dull: 0.78 },
      'tom-lo': { ring: ['skin', 88, 0.5, 0.7], dull: 0.6 },
      'tom-hi': { ring: ['skin', 135, 0.4, 0.7], dull: 0.6 },
      clap: { noise: [1300, 1.3, 0.004, 0.05, 0.8], ring: ['wood', 820, 0.4, 0.3], dull: 0.7 },
      crash: { noise: [3800, 0.4, 0.01, 0.6, 0.45], dull: 0.74 },
    },
    glitch: {
      kick: { tone: [62, 5, 0.008, 0.09, 1.1] },
      snare: { noise: [3800, 2.5, 0, 0.04, 1.6], tone: [900, 0.4, 0.01, 0.02, 0.4] },
      'hat-closed': { tone: [5200, 1.4, 0.002, 0.006, 0.4] },
      'hat-open': { noise: [7400, 5, 0, 0.03, 1.2] },
      'tom-lo': { tone: [240, 2.2, 0.012, 0.05, 0.6] },
      'tom-hi': { tone: [620, 0.5, 0.012, 0.05, 0.5] },
      clap: { noise: [1900, 3, 0.001, 0.018, 1.8] },
      crash: { noise: [2600, 0.8, 0.09, 0.03, 0.7] },
    },
    body: {
      kick: { tone: [42, 1.35, 0.03, 0.12, 1.1], dull: 0.4 },
      snare: { tone: [70, 1.2, 0.03, 0.3, 0.8], noise: [220, 0.7, 0, 0.12, 0.6], dull: 0.42 },
      'hat-closed': { ring: ['wood', 2300, 0.2, 0.5] },
      'hat-open': { ring: ['wood', 1700, 0.25, 0.55] },
      'tom-lo': { tone: [33, 1.6, 0.08, 0.8, 1] },
      'tom-hi': { ring: ['wood', 330, 1.2, 0.9], noise: [500, 0.8, 0, 0.02, 0.4] },
      clap: { ring: ['wood', 760, 0.4, 0.8], noise: [2600, 1.2, 0, 0.012, 0.8] },
      crash: { noise: [1700, 3, 0.45, 0.25, 0.9], ring: ['metal', 470, 0.5, 0.08] },
    },
  };

  class HitVoice extends Voice {
    /** o.row: { name, vol, tune, decay }, o.hit: a row of KITS */
    constructor(o) {
      super(o, null);
      this.row = o.row;
      this.tf = 2 ** ((o.row.tune - 0.5) * 2);
      this.ds = 0.25 * 16 ** o.row.decay;
      this.hit = o.hit;
      this.noise = new Noise(o.seed);
      this.ph = 0;
      const { noise, ring, dull = 1 } = o.hit;
      if(noise) this.band = new Bandpass(clamp(noise[0] * this.tf, 40, o.sr * 0.42), noise[1], o.sr);
      if(ring) {
        const [material, hz, length] = ring;
        const list = MATERIALS[material].parts.map(([ratio, level, s]) => [ratio, level, s * length * this.ds]);
        this.partials = new Partials(list, hz * this.tf, o.sr);
      }
      this.soft = new Lowpass(dull, o.sr);
      const longest = Math.max(this.hit.tone?.[3] ?? 0, (noise?.[2] ?? 0) + (noise?.[3] ?? 0), (ring?.[2] ?? 0) * 1.3);
      this.end = Math.max(0.05, longest * this.ds * 7.5) * o.sr;
    }

    release() {}   // one-shot

    sample() {
      const { tone, noise, ring, drive } = this.hit;
      const t = this.t / this.sr;
      let s = 0;
      if(tone) {
        const [hz, from, fall, decay, level] = tone;
        this.ph += hz * this.tf * (1 + (from - 1) * Math.exp(-t / fall)) / this.sr;
        s += Math.sin(TAU * this.ph) * Math.exp(-t / (decay * this.ds)) * level;
      }
      if(noise) {
        const [, q, attack, decay, level] = noise;
        const rise = attack > 0 ? Math.min(1, t / attack) : 1;
        const loud = rise * Math.exp(-Math.max(0, t - attack) / (decay * this.ds));
        s += this.band.run(this.noise.next()) * loud * level * (1.6 + q * 0.5);
      }
      if(ring) s += this.partials.next() * ring[3] * 0.6;
      if(drive) s = Math.tanh(s * (1 + drive * 5)) * 0.8;
      if(this.t > this.end) this.done = true;
      return this.soft.run(s) * this.row.vol * this.vel * 0.9;
    }
  }
  //#endregion

  Object.assign(DAE.Synth.engines, {
    mallet: MalletVoice,
    bow: BowVoice,
    wind: WindVoice,
    brass: BrassVoice,
    choir: ChoirVoice,
    synth: SynthVoice,
    air: AirVoice,
  });
  DAE.Synth.kits = KITS;
  DAE.Synth.HitVoice = HitVoice;
  DAE.Synth.materials = MATERIALS;
  DAE.Synth.choices = {
    material: Object.keys(MATERIALS),
    pipe: Object.keys(PIPES),
    vowel: Object.keys(VOWELS),
    scene: Object.keys(SCENES),
  };
});
