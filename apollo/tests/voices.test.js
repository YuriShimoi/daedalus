// The struck, bowed, blown, sung, filter and air voices, the drum kits, and the room and tape effects.
const test = require('node:test');
const assert = require('node:assert');
const DAE = require('./load.js');
const { Synth, Instruments, Project, Engine, Theory, Fx } = DAE;

const SR = 22050;
const NEW_ENGINES = ['mallet', 'bow', 'wind', 'brass', 'choir', 'synth', 'air'];

function play(options, seconds = 1.2) {
  const voice = Synth.voice({ sr: SR, kind: 'melodic', vel: 0.8, seed: 7, packs: {}, ...options });
  const out = new Float32Array(Math.round(SR * seconds));
  for(let n = 0; n < out.length && !voice.done; n++) out[n] = voice.next();
  return out;
}

function peakOf(data) {
  return data.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
}

/** Strength of one frequency in a sound (Goertzel). */
function strength(data, hz) {
  const w = 2 * Math.PI * hz / SR;
  const c = 2 * Math.cos(w);
  let one = 0;
  let two = 0;
  for(const x of data) {
    const now = x + c * one - two;
    two = one;
    one = now;
  }
  return Math.sqrt(one * one + two * two - c * one * two) / data.length;
}

for(const engine of NEW_ENGINES) {
  test(`every ${engine} preset is heard, stays in range and ends`, () => {
    for(const preset of Object.keys(Instruments.PRESETS[engine])) {
      const inst = Instruments.make(engine, preset);
      const data = play({ inst, hz: 261.63, gate: SR * 0.5 });
      const peak = peakOf(data);
      assert.ok(data.every(Number.isFinite), `${preset}: not a number`);
      assert.ok(peak > 0.02, `${preset}: too quiet (${peak})`);
      assert.ok(peak < 1.6, `${preset}: too loud (${peak})`);
      const voice = Synth.voice({ sr: SR, kind: 'melodic', vel: 0.8, seed: 7, inst, hz: 261.63, gate: 200 });
      let count = 0;
      while(!voice.done && count < SR * 12) {
        voice.next();
        count++;
      }
      assert.ok(voice.done, `${preset}: never ends`);
    }
  });
}

test('tuned voices sound at the note that was asked for', () => {
  const hz = Theory.hz(69);
  for(const [engine, preset] of [['mallet', 'marimba'], ['wind', 'flute'], ['bow', 'violin'], ['brass', 'trumpet'], ['synth', 'bass']]) {
    const inst = { ...Instruments.make(engine, preset), vib: 0, scoop: 0 };
    const data = play({ inst, hz, gate: SR }).slice(Math.round(SR * 0.25));
    const right = strength(data, hz);
    const wrong = Math.max(strength(data, hz * 1.06), strength(data, hz * 0.944));
    assert.ok(right > wrong * 4, `${engine} ${preset}: ${right} against ${wrong}`);
  }
});

test('every kit has a sound for every row', () => {
  for(const style of Instruments.KIT_STYLES) {
    const kit = { ...Instruments.makeKit(), style };
    kit.rows.forEach((row, pitch) => {
      const data = play({ kind: 'drum', kit, pitch }, 3);
      const peak = peakOf(data);
      assert.ok(data.every(Number.isFinite), `${style} ${row.name}: not a number`);
      assert.ok(peak > 0.03 && peak < 1.6, `${style} ${row.name}: peak ${peak}`);
    });
  }
});

test('effects at rest leave the song untouched, the room adds a tail', () => {
  const song = Project.create();
  song.patterns[0].notes.push({ step: 0, len: 2, pitch: 60, vel: 0.8, cents: 0 });
  song.tracks[0].clips[0] = song.patterns[0].id;
  const plain = Engine.render(song, {}, { sr: SR, to: 1 });
  const bare = JSON.parse(JSON.stringify(song));
  delete bare.song.fx;
  for(const t of bare.tracks) delete t.send;
  const old = Engine.render(bare, {}, { sr: SR, to: 1 });
  assert.deepStrictEqual(plain.L, old.L);
  song.song.fx = Fx.normalize({ room: 0.6, size: 0.7 });
  const wet = Engine.render(song, {}, { sr: SR, to: 1 });
  assert.ok(wet.L.length > plain.L.length + SR, 'no tail');
  assert.ok(wet.L.every(Number.isFinite));
  assert.ok(peakOf(wet.L) < 2);
});

test('a loop with room, echo and tape has its exact length and no jump at the seam', () => {
  const song = Project.create();
  song.tracks.length = 1;
  song.tracks[0].inst = Instruments.make('synth', 'warm');
  song.patterns = [{ id: 1, track: 1, bars: 2, notes: [{ step: 0, len: 32, pitch: 57, vel: 0.7, cents: 0 }] }];
  song.tracks[0].clips = song.tracks[0].clips.map((c, bar) => (bar === 0 ? 1 : 0));
  song.song.fx = Fx.normalize({ room: 0.5, echo: 0.3, wow: 0.5 });
  const { L } = Engine.render(song, {}, { sr: SR, to: 2, loop: true });
  assert.strictEqual(L.length, Math.round(2 * 16 * SR * 60 / 120 / 4));
  const jump = Math.abs(L[0] - L[L.length - 1]);
  let largest = 0;
  for(let n = 1; n < L.length; n++) largest = Math.max(largest, Math.abs(L[n] - L[n - 1]));
  assert.ok(jump <= largest * 1.5, `seam ${jump}, largest step ${largest}`);
});

test('swing moves only the off-beat steps, and settings survive a save', () => {
  const song = Project.create();
  song.song.swing = 0.5;
  song.song.fx.room = 0.4;
  song.tracks[2].kit.style = 'brush';
  song.tracks[0].send = 0.9;
  const back = Project.parse(Project.stringify(song));
  assert.strictEqual(back.song.swing, 0.5);
  assert.strictEqual(back.song.fx.room, 0.4);
  assert.strictEqual(back.tracks[2].kit.style, 'brush');
  assert.strictEqual(back.tracks[0].send, 0.9);
  const pattern = back.patterns.find(p => p.track === back.tracks[2].id);
  pattern.notes = [0, 1, 2, 3].map(step => ({ step, len: 1, pitch: 2, vel: 0.8, cents: 0 }));
  const step = SR * 60 / 120 / 4;
  const times = Engine.compile(back, SR).slice(0, 4).map(e => e.t / step);
  assert.ok(Math.abs(times[0]) < 0.01 && Math.abs(times[2] - 2) < 0.01);
  assert.ok(times[1] > 1.2 && times[3] > 3.2);
});
