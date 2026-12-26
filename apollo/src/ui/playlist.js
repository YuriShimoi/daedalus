// Playlist: track strips (mute, solo, volume) and a track x bar grid of pattern clips, with the bar ruler
// (click: start point, drag: loop range) and the playhead.
class Playlist {
  static #paint = null;   // { track, value } while painting clips

  static patNumber(pid) {
    const pat = App.p.patterns.find(x => x.id === pid);
    return pat ? App.p.patterns.filter(x => x.track === pat.track).indexOf(pat) + 1 : '';
  }

  static render() {
    const p = App.p;
    const bars = p.song.bars;
    const cols = `repeat(${bars}, minmax(24px, 1fr))`;
    const byId = new Map(p.patterns.map(x => [x.id, x]));
    const strips = p.tracks.map((t, i) => {
      const selected = t.id === App.sel.track ? ' sel' : '';
      const kind = t.kind === 'drum' ? 'drums' : t.inst.engine;
      const label = `${UI.esc(t.name)}<small>${kind}</small>`;
      const volume = UI.knob({
        get: () => t.vol,
        set: v => {
          t.vol = v;
        },
        kind: 'mix',
      }, 'knob adv', 'Volume');
      const upOff = i ? '' : 'disabled';
      const delOff = App.p.tracks.length > 1 ? '' : 'disabled';
      return `<div class="strip${selected}" data-t="${t.id}">
        <span class="sw" style="background:${t.color}"></span>
        <span class="nm" title="Double-click to rename">${label}</span>
        <button class="ms m${t.mute ? ' on' : ''}" data-mute="${t.id}" title="Mute">M</button>
        <button class="ms s adv${t.solo ? ' on' : ''}" data-solo="${t.id}" title="Solo">S</button>
        ${volume}
        <button class="ms adv" data-up="${t.id}" title="Move up" ${upOff}>${UI.icon('arrow-up')}</button>
        <button class="ms" data-del="${t.id}" title="Delete track" ${delOff}>${UI.icon('xmark')}</button>
      </div>`;
    }).join('');
    const lanes = p.tracks.map(t => {
      const cells = [];
      let cover = 0;
      let coverPat = null;
      t.clips.forEach((pid, b) => {
        const pat = pid && byId.get(pid);
        if(pat) {
          cover = pat.bars;
          coverPat = pat;
        }
        const bar4 = b % 4 === 0 ? ' bar4' : '';
        const at = `data-c="${t.id}:${b}"`;
        if(pat) {
          const fill = `background:${t.color}${t.mute ? '66' : ''}`;
          cells.push(`<span class="cell${bar4}" ${at} style="${fill}">${Playlist.patNumber(pid)}</span>`);
        }
        else if(cover > 0 && coverPat) {
          cells.push(`<span class="cell cont${bar4}" ${at} style="background:${t.color}44"></span>`);
        }
        else cells.push(`<span class="cell empty${bar4}" ${at}></span>`);
        cover--;
      });
      return `<div class="lanes" style="grid-template-columns:${cols}">${cells.join('')}</div>`;
    }).join('');
    const l = p.song.loop;
    const ruler = Array.from({ length: bars }, (_, i) => {
      const style = i === App.cursor ? ' style="color:var(--apollo);font-weight:700"' : '';
      return `<span data-bar="${i}"${style}>${i + 1}</span>`;
    }).join('');
    const full = p.tracks.length >= DAE.Project.MAX_TRACKS ? 'disabled' : '';
    const loopLeft = l.from / bars * 100;
    const loopWidth = (l.to - l.from) / bars * 100;
    const $pl = document.getElementById('playlist');
    $pl.innerHTML = `<div><div class="ruler"></div>${strips}
        <div class="addtrack"><button data-add="melodic"
          ${full}>${UI.icon('plus')} Track</button><button
          data-add="drum" ${full}>${UI.icon('drum')} Drums</button></div></div>
      <div class="lanewrap" style="overflow-x:auto"><div style="min-width:${bars * 27}px;position:relative">
        <div class="ruler" id="ruler" style="grid-template-columns:${cols}">${ruler}
          <i class="loop${l.on ? ' on' : ''}" style="left:${loopLeft}%;width:${loopWidth}%"></i></div>
        ${lanes}<i class="playhead" id="playhead"></i></div></div>`;
    UI.wire($pl);
    Playlist.#bind($pl);
  }

  static #bind($pl) {
    $pl.querySelectorAll('.strip').forEach($s => {
      $s.onclick = () => Playlist.select(Number($s.dataset.t));
      $s.querySelector('.nm').ondblclick = async () => {
        const t = App.p.tracks.find(x => x.id === Number($s.dataset.t));
        const name = await DAE.Ask.name('Track name', t.name, 'Rename');
        if(name) {
          App.change(() => {
            t.name = name.slice(0, 24);
          }, 'none');
        }
      };
    });
    const tr = id => App.p.tracks.find(x => x.id === Number(id));
    $pl.querySelectorAll('[data-mute]').forEach($b => {
      $b.onclick = e => {
        e.stopPropagation();
        App.change(() => {
          const t = tr($b.dataset.mute);
          t.mute = !t.mute;
        }, 'mix');
      };
    });
    $pl.querySelectorAll('[data-solo]').forEach($b => {
      $b.onclick = e => {
        e.stopPropagation();
        App.change(() => {
          const t = tr($b.dataset.solo);
          t.solo = !t.solo;
        }, 'mix');
      };
    });
    $pl.querySelectorAll('[data-up]').forEach($b => $b.onclick = e => {
      e.stopPropagation();
      App.change(p => {
        const i = p.tracks.indexOf(tr($b.dataset.up));
        [p.tracks[i - 1], p.tracks[i]] = [p.tracks[i], p.tracks[i - 1]];
      });
    });
    $pl.querySelectorAll('[data-del]').forEach($b => $b.onclick = async e => {
      e.stopPropagation();
      const t = tr($b.dataset.del);
      if(App.p.tracks.length <= 1) return;
      if(!await DAE.Ask.confirm(`Delete track "${t.name}"?`, 'Its patterns go with it.')) return;
      App.change(p => {
        p.tracks = p.tracks.filter(x => x !== t);
        p.patterns = p.patterns.filter(x => x.track !== t.id);
      });
    });
    $pl.querySelectorAll('[data-add]').forEach($b => $b.onclick = () => App.change(p => {
      const t = DAE.Project.track(p, $b.dataset.add);
      p.tracks.push(t);
      const pat = DAE.Project.pattern(p, t.id);
      p.patterns.push(pat);
      App.sel = { track: t.id, pattern: pat.id };
    }));

    // clips: left = place / pick, right = clear, drag paints along the row
    $pl.querySelectorAll('[data-c]').forEach($c => {
      // a finger only paints once it lifts on the cell, so scrolling changes nothing
      $c.onclick = e => {
        if(e.pointerType !== 'touch') return;
        paint(e);
        Playlist.endPaint();
      };
      $c.onpointerdown = e => {
        if(e.pointerType !== 'touch') paint(e);
      };
      const paint = e => {
        e.preventDefault();
        const [tid, bar] = $c.dataset.c.split(':').map(Number);
        const t = tr(tid);
        let value = 0;
        if(e.button === 0) {
          const pid = t.clips[bar];
          if(pid) {
            App.sel = { track: tid, pattern: pid };
            value = pid;
          }
          else {
            if(App.sel.track !== tid || !App.pattern) {
              const first = App.p.patterns.find(x => x.track === tid)?.id ?? 0;
              App.sel = { track: tid, pattern: first };
            }
            value = App.sel.pattern || Playlist.#newPattern(tid);
          }
        }
        App.begin();
        const span = (value && App.p.patterns.find(x => x.id === value)?.bars) || 1;
        Playlist.#paint = { tid, value, from: bar, span };
        Playlist.#set(t, bar, value);
        App.render();
      };
      $c.onpointerenter = () => {
        if(!Playlist.#paint) return;
        const [tid, bar] = $c.dataset.c.split(':').map(Number);
        if(tid !== Playlist.#paint.tid) return;
        // long patterns paint one clip per pattern length, with the bars in between left free
        const { from, span, value } = Playlist.#paint;
        const t = tr(tid);
        if(span === 1) {
          Playlist.#set(t, bar, value);
          $c.className = 'cell' + (value ? '' : ' empty');
          $c.style.background = value ? t.color : '';
          $c.textContent = value ? Playlist.patNumber(value) : '';
          return;
        }
        const [lo, hi] = [Math.min(from, bar), Math.max(from, bar)];
        for(let b = lo; b <= hi; b++) {
          Playlist.#set(t, b, (b - from) % span === 0 ? value : 0);
        }
        Playlist.render();
      };
      $c.oncontextmenu = e => e.preventDefault();
    });

    // ruler: click = start point (or seek while playing), drag = loop range
    const $r = document.getElementById('ruler');
    const barAt = e => {
      const r = $r.getBoundingClientRect();
      const bars = App.p.song.bars;
      return Math.max(0, Math.min(bars - 1, Math.floor((e.clientX - r.left) / r.width * bars)));
    };
    $r.onpointerdown = e => {
      const a = barAt(e);
      let b = a;
      $r.setPointerCapture(e.pointerId);
      $r.onpointermove = ev => {
        b = barAt(ev);
        const $l = $r.querySelector('.loop');
        $l.style.left = Math.min(a, b) / App.p.song.bars * 100 + '%';
        $l.style.width = (Math.abs(b - a) + 1) / App.p.song.bars * 100 + '%';
      };
      $r.onpointerup = () => {
        $r.onpointermove = $r.onpointerup = null;
        if(a === b) {
          App.cursor = a;
          if(App.status.playing) Audio.send({ t: 'play', from: a * DAE.Project.barSteps(App.p) });
          Playlist.render();
        }
        else {
          App.change(p => {
            p.song.loop = { on: true, from: Math.min(a, b), to: Math.max(a, b) + 1 };
          });
        }
      };
    };
  }

  static #newPattern(tid) {
    const pat = DAE.Project.pattern(App.p, tid);
    App.p.patterns.push(pat);
    App.sel = { track: tid, pattern: pat.id };
    return pat.id;
  }

  static #set(t, bar, value) {
    t.clips[bar] = value;
  }

  static select(tid) {
    if(App.sel.track === tid) return;
    const t = App.p.tracks.find(x => x.id === tid);
    const firstClip = t.clips.find(c => c);
    const fallbackId = App.p.patterns.find(x => x.track === tid)?.id;
    const fallback = fallbackId ? fallbackId : 0;
    App.sel = { track: tid, pattern: firstClip || fallback };
    App.render();
  }

  static endPaint() {
    if(!Playlist.#paint) return;
    Playlist.#paint = null;
    App.live('project');
    App.render();
  }

  static playhead(st) {
    const $h = document.getElementById('playhead');
    if(!$h) return;
    $h.classList.toggle('on', st.playing);
    if(st.playing) {
      const total = App.p.song.bars * DAE.Project.barSteps(App.p);
      $h.style.left = st.step / total * 100 + '%';
    }
  }
}
