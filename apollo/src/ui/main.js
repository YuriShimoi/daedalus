// Boot: icons, header, start screen, global keys and the audio status loop.
DAE.Icons.mount();
DAE.Samples.collect();
Header.init();
// phone layout: panels in the bottom bar, the less used controls behind the ellipsis
document.querySelectorAll('#top > .group').forEach($group => {
  if($group.querySelector('input, select')) $group.classList.add('m-more');
});
DAE.Mobile.more('#level-tabs, #btn-loop, #btn-redo, #btn-new, #btn-open, .file');
DAE.Mobile.bar([
  { icon: 'sliders', label: 'Instrument', target: '#inspector', cls: 'mo' },
  { icon: 'list', label: 'Sounds', target: '#sfx-left', cls: 'so' },
  { icon: 'layer-group', label: 'Mixer', target: '#sfx-right', cls: 'so adv' },
  { icon: 'keyboard', label: 'Keyboard', target: '#kbd' },
]);
Start.init();
Keyboard.init();
Keyboard.restoreFold();

Audio.onStatus = st => {
  const was = App.status.playing;
  App.status = st;
  Header.meter(st.peak);
  if(was !== st.playing) Header.playButton();
  if(App.p?.mode === 'music') {
    Playlist.playhead(st);
    Editor.tick(st);
  }
};

DAE.Fold.watch(document.getElementById('inspector'), 'apollo');

// shared/ui.js: sliders fill up to their thumb
DAE.UI.ranges();

addEventListener('pointerdown', () => {
  Audio.resume();
}, { once: true, capture: true });
addEventListener('pointerup', () => Playlist.endPaint());
addEventListener('pointercancel', () => Playlist.endPaint());
addEventListener('blur', () => Keyboard.allOff());

addEventListener('keydown', e => {
  if(!App.p || !document.getElementById('start').classList.contains('off')) return;
  const tag = document.activeElement?.tagName;
  const isField = ['INPUT', 'SELECT', 'TEXTAREA'].includes(tag);
  const typing = isField && document.activeElement.type !== 'range';
  const ctrl = e.ctrlKey || e.metaKey;
  if(ctrl) {
    const k = e.key.toLowerCase();
    if(k === 's') {
      e.preventDefault();
      Files.save(e.shiftKey);
    }
    else if(k === 'o') {
      e.preventDefault();
      Files.open();
    }
    else if(typing) return;
    else if(k === 'z') {
      e.preventDefault();
      if(e.shiftKey) App.redo();
      else App.undo();
    }
    else if(k === 'y') {
      e.preventDefault();
      App.redo();
    }
    else if(App.mode === 'music' && k === 'c') {
      e.preventDefault();
      Editor.copy();
    }
    else if(App.mode === 'music' && k === 'v') {
      e.preventDefault();
      Editor.paste();
    }
    else if(App.mode === 'music' && k === 'a') {
      e.preventDefault();
      Editor.selectAll();
    }
    return;
  }
  if(typing || e.altKey) return;
  if(e.code === 'Space' && !Keyboard.learning) {
    e.preventDefault();
    if(!e.repeat) Header.togglePlay();
    return;
  }
  const editing = App.mode === 'music' && Editor.sel.size;
  if(editing && (e.code === 'Delete' || e.code === 'Backspace')) {
    e.preventDefault();
    Editor.deleteSel();
    return;
  }
  if(editing && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) {
    e.preventDefault();
    const direction = e.code === 'ArrowUp' ? 1 : -1;
    const amount = e.shiftKey ? 12 : 1;
    Editor.transpose(direction * amount);
    return;
  }
  if(e.repeat) {
    if(DAE.Keymap.find(App.p.keyboard, e.code) >= 0) e.preventDefault();
    return;
  }
  if(Keyboard.keydown(e)) e.preventDefault();
});
addEventListener('keyup', e => Keyboard.keyup(e));

addEventListener('beforeunload', e => {
  if(App.dirty) e.preventDefault();
});

// stored lists first (recent, autosave, templates), then a project sent from Hestia (?open=),
// else the start screen
Files.init().then(() => {
  const handed = DAE.Handoff.take();
  let opened = false;
  if(handed) {
    try {
      App.load(DAE.Project.parse(handed.text), handed.name.replace(/\.\w+$/, '') + '.toon');
      opened = true;
    }
    catch(err) {
      DAE.Ask.tell(`Can't read ${handed.name}`, err.message);
    }
  }
  if(!opened) Start.show();
});
