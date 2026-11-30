/** Seeded noise: improved Perlin (quintic fade), fBm, ridged, turbulence, domain warp, Worley F1 / F2. */
DAE_CORE(DAE => {
  const SIZE = 256;

  // the 12 cube-edge gradients of improved Perlin, plus 4 repeats so a hash % 16 picks one evenly
  const GRADS = [
    [1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0],
    [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
    [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1],
    [1, 1, 0], [0, -1, 1], [-1, 1, 0], [0, -1, -1],
  ];

  class Noise {
    /** @param {number|string} seed */
    constructor(seed = 1) {
      const rng = new DAE.Rng(`${seed}:noise`);
      const base = rng.shuffle([...Array(SIZE).keys()]);
      this.perm = new Uint8Array(SIZE * 2);
      for(let i = 0; i < SIZE * 2; i++) {
        this.perm[i] = base[i % SIZE];
      }
      this.slice = rng.next() * SIZE;
    }

    /** n into 0..255, also for negative n. */
    static wrap(n) {
      return ((n % SIZE) + SIZE) % SIZE;
    }

    static fade(t) {
      return t * t * t * (t * (t * 6 - 15) + 10);
    }

    static lerp(a, b, t) {
      return a + (b - a) * t;
    }

    static grad(hash, x, y, z) {
      const g = GRADS[hash % 16];
      return g[0] * x + g[1] * y + g[2] * z;
    }

    //#region [ Perlin ]
    /** 3D improved Perlin, about -1..1. */
    perlin3(x, y, z) {
      const P = this.perm;
      const X = Noise.wrap(Math.floor(x));
      const Y = Noise.wrap(Math.floor(y));
      const Z = Noise.wrap(Math.floor(z));
      const fx = x - Math.floor(x);
      const fy = y - Math.floor(y);
      const fz = z - Math.floor(z);
      const u = Noise.fade(fx);
      const v = Noise.fade(fy);
      const w = Noise.fade(fz);
      const A = P[X] + Y;
      const AA = P[A] + Z;
      const AB = P[A + 1] + Z;
      const B = P[X + 1] + Y;
      const BA = P[B] + Z;
      const BB = P[B + 1] + Z;
      const G = Noise.grad;
      const L = Noise.lerp;
      const near = L(
        L(G(P[AA], fx, fy, fz), G(P[BA], fx - 1, fy, fz), u),
        L(G(P[AB], fx, fy - 1, fz), G(P[BB], fx - 1, fy - 1, fz), u),
        v,
      );
      const far = L(
        L(G(P[AA + 1], fx, fy, fz - 1), G(P[BA + 1], fx - 1, fy, fz - 1), u),
        L(G(P[AB + 1], fx, fy - 1, fz - 1), G(P[BB + 1], fx - 1, fy - 1, fz - 1), u),
        v,
      );
      return L(near, far, w);
    }

    /** 2D Perlin: a z slice picked by the seed, about -1..1. */
    perlin(x, y) {
      return this.perlin3(x, y, this.slice);
    }
    //#endregion

    //#region [ Fractal ]
    /** Sum of octaves of fn(x, y), normalized by the total amplitude. */
    static fractal(fn, x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
      let sum = 0;
      let amp = 1;
      let freq = 1;
      let norm = 0;
      for(let i = 0; i < octaves; i++) {
        sum += amp * fn(x * freq, y * freq);
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    }

    /** fBm, about -1..1. */
    fbm(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
      const base = (a, b) => this.perlin(a, b);
      return Noise.fractal(base, x, y, octaves, lacunarity, gain);
    }

    /** Ridged fBm: sharp crests, 0..1. */
    ridged(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
      const base = (a, b) => {
        const crest = 1 - Math.abs(this.perlin(a, b));
        return crest * crest;
      };
      return Noise.fractal(base, x, y, octaves, lacunarity, gain);
    }

    /** Turbulence (billowy), 0..1. */
    turbulence(x, y, octaves = 4, lacunarity = 2, gain = 0.5) {
      const base = (a, b) => Math.abs(this.perlin(a, b));
      return Noise.fractal(base, x, y, octaves, lacunarity, gain);
    }

    /** Domain warp: fbm(p + k * fbm(p)), about -1..1. */
    warp(x, y, k = 1.5, octaves = 4, lacunarity = 2, gain = 0.5) {
      const qx = this.fbm(x, y, octaves, lacunarity, gain);
      const qy = this.fbm(x + 5.2, y + 1.3, octaves, lacunarity, gain);
      return this.fbm(x + k * qx, y + k * qy, octaves, lacunarity, gain);
    }
    //#endregion

    //#region [ Worley ]
    /** Feature point of an integer cell, in 0..1 on both axes. */
    cellPoint(ix, iy) {
      const P = this.perm;
      const hash = P[Noise.wrap(P[Noise.wrap(ix)] + iy)];
      const px = P[hash] / 255;
      const py = P[Noise.wrap(hash + 71)] / 255;
      return { x: px, y: py };
    }

    /** Distances to the nearest (f1) and second nearest (f2) feature point, in cell units. */
    worley(x, y) {
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      let f1 = 9;
      let f2 = 9;
      for(let j = -1; j <= 1; j++) {
        for(let i = -1; i <= 1; i++) {
          const p = this.cellPoint(cx + i, cy + j);
          const d = Math.hypot(cx + i + p.x - x, cy + j + p.y - y);
          if(d < f1) {
            f2 = f1;
            f1 = d;
          }
          else if(d < f2) {
            f2 = d;
          }
        }
      }
      return { f1, f2 };
    }
    //#endregion
  }

  DAE.Noise = Noise;
});
