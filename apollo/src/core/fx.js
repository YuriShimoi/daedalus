// Space and tape for the whole song: room (reverb), echo, tone, tape wow, drive and bit crush.
// With every knob at rest the sound passes through untouched.
DAE_CORE(DAE => {
  const TAU = Math.PI * 2;
  const DEFAULTS = {
    room: 0,        // how much of the room is heard
    size: 0.5,      // closet .. cathedral
    damp: 0.5,      // soft walls: the tail loses its highs
    echo: 0,        // level of the first repeat
    echoSteps: 3,   // time between repeats, in steps
    echoBack: 0.4,  // how much of a repeat is repeated again
    tone: 1,        // low-pass of everything, 1 = open
    low: 0,         // cuts the lows: small speaker, phone
    wow: 0,         // worn tape: slow pitch waver
    drive: 0,       // warm overload
    crush: 0,       // fewer bits and samples
  };
  const LINES = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116];   // samples at 44.1 kHz, no common factors
  const WOW_MS = 9;

  /** Eight delay lines that feed each other: a smooth tail without a metal ring. */
  class Room {
    constructor(sr) {
      this.sr = sr;
      this.low = new Float64Array(8);
      this.set(0.5, 0.5);
    }

    set(size, damp) {
      const scale = (0.45 + size * 1.55) * this.sr / 44100;
      if(this.scale !== scale) {
        this.scale = scale;
        this.lines = LINES.map(length => new Float32Array(Math.round(length * scale)));
        this.at = new Int32Array(8);
      }
      const seconds = 0.35 * 14 ** size;
      this.back = this.lines.map(line => 10 ** (-3 * line.length / this.sr / seconds));
      this.soft = 1 - damp * 0.82;
    }

    /** One sample in, two out (left and right are other taps of the same room). */
    run(x) {
      let sum = 0;
      const out = this.out ??= new Float64Array(8);
      for(let n = 0; n < 8; n++) {
        const raw = this.lines[n][this.at[n]];
        this.low[n] += (raw - this.low[n]) * this.soft;
        out[n] = this.low[n] * this.back[n];
        sum += out[n];
      }
      const mix = sum * 0.25;
      for(let n = 0; n < 8; n++) {
        const line = this.lines[n];
        line[this.at[n]] = x + out[n] - mix;
        this.at[n] = this.at[n] + 1 === line.length ? 0 : this.at[n] + 1;
      }
      this.left = out[0] + out[2] - out[4] + out[6];
      this.right = out[1] - out[3] + out[5] + out[7];
    }
  }

  class Fx {
    static DEFAULTS = DEFAULTS;

    static normalize(raw) {
      const out = { ...DEFAULTS };
      for(const k of Object.keys(out)) {
        const v = Number(raw?.[k]);
        if(raw?.[k] === undefined || raw[k] === '' || Number.isNaN(v)) continue;
        out[k] = Math.max(0, Math.min(k === 'echoSteps' ? 32 : 1, v));
      }
      return out;
    }

    constructor(sr) {
      this.sr = sr;
      this.room = new Room(sr);
      this.echoL = new Float32Array(sr * 3);
      this.echoR = new Float32Array(sr * 3);
      this.tapeL = new Float32Array(Math.ceil(sr * WOW_MS * 3 / 1000));
      this.tapeR = new Float32Array(this.tapeL.length);
      this.at = 0;
      this.te = 0;
      this.t = 0;
      this.state = new Float64Array(10);
      this.held = [0, 0];
      this.level = 0;
      this.set(DEFAULTS, sr / 8);
    }

    /** stepLen: samples of a step. loopLen: samples of the loop, so the tape waver closes with it. */
    set(fx, stepLen, loopLen = 0) {
      this.fx = fx;
      this.isOn = Object.keys(DEFAULTS).some(k => {
        return !['size', 'damp', 'echoSteps', 'echoBack'].includes(k) && fx[k] !== DEFAULTS[k];
      });
      this.room.set(fx.size, fx.damp);
      this.gap = Math.max(1, Math.min(this.echoL.length - 1, Math.round(fx.echoSteps * stepLen)));
      const fit = hz => (loopLen ? Math.max(1, Math.round(hz * loopLen / this.sr)) / loopLen : hz / this.sr);
      this.slow = fit(0.55);
      this.fast = fit(6.3);
      this.cut = 1 - Math.exp(-TAU * Math.min(60 * 2 ** (fx.tone * 8.4), this.sr * 0.45) / this.sr);
      this.bass = 1 - Math.exp(-TAU * (20 * 2 ** (fx.low * 5.6)) / this.sr);
      this.bits = 2 ** (15 - fx.crush * 11);
      this.hold = 1 + Math.round(fx.crush * 7);
    }

    /** True when the tail has died away. */
    get isQuiet() { return !this.isOn || this.level < 0.00015; }

    #tape(line, x, delay) {
      const size = line.length;
      line[this.at] = x;
      const place = (this.at - delay + size) % size;
      const from = Math.floor(place);
      const part = place - from;
      return line[from] * (1 - part) + line[(from + 1) % size] * part;
    }

    /** L and R hold the dry song, SL and SR what the tracks send to the room and the echo. */
    process(L, R, SL, SR, from, to) {
      const { fx, state } = this;
      const size = this.echoL.length;
      for(let i = from; i < to; i++) {
        let l = L[i];
        let r = R[i];
        if(fx.echo > 0) {
          const place = (this.te - this.gap + size) % size;
          const el = this.echoL[place];
          const er = this.echoR[place];
          state[0] += (el - state[0]) * 0.45;
          state[1] += (er - state[1]) * 0.45;
          this.echoL[this.te] = SL[i] + state[1] * fx.echoBack;   // sides swap at every repeat
          this.echoR[this.te] = SR[i] + state[0] * fx.echoBack;
          this.te = this.te + 1 === size ? 0 : this.te + 1;
          l += state[0] * fx.echo;
          r += state[1] * fx.echo;
          SL[i] += state[0] * fx.echo * 0.5;
          SR[i] += state[1] * fx.echo * 0.5;
        }
        if(fx.room > 0) {
          this.room.run((SL[i] + SR[i]) * 0.35);
          l += this.room.left * fx.room * 0.8;
          r += this.room.right * fx.room * 0.8;
        }
        if(fx.wow > 0) {
          const waver = Math.sin(TAU * this.t * this.slow) + Math.sin(TAU * this.t * this.fast) * 0.12;
          const delay = (WOW_MS + waver * WOW_MS * 0.7 * fx.wow) * this.sr / 1000;
          l = this.#tape(this.tapeL, l, delay);
          r = this.#tape(this.tapeR, r, delay);
          this.at = this.at + 1 === this.tapeL.length ? 0 : this.at + 1;
        }
        if(fx.drive > 0) {
          const push = 1 + fx.drive * 4;
          const calm = 1 / Math.tanh(push) * (1 - fx.drive * 0.35);
          l = Math.tanh(l * push) * calm;
          r = Math.tanh(r * push) * calm;
        }
        if(fx.crush > 0) {
          if(this.t % this.hold === 0) {
            this.held[0] = Math.round(l * this.bits) / this.bits;
            this.held[1] = Math.round(r * this.bits) / this.bits;
          }
          l = this.held[0];
          r = this.held[1];
        }
        if(fx.tone < 1) {
          state[2] += (l - state[2]) * this.cut;
          state[3] += (r - state[3]) * this.cut;
          state[4] += (state[2] - state[4]) * this.cut;
          state[5] += (state[3] - state[5]) * this.cut;
          l = state[4];
          r = state[5];
        }
        if(fx.low > 0) {
          state[6] += (l - state[6]) * this.bass;
          state[7] += (r - state[7]) * this.bass;
          l -= state[6];
          r -= state[7];
        }
        this.t++;
        const loud = Math.max(Math.abs(l), Math.abs(r));
        this.level = Math.max(loud, this.level * 0.9999);
        L[i] = l;
        R[i] = r;
      }
    }
  }

  DAE.Fx = Fx;
});
