// DOM helpers shared by the newer tool pages: elements, icon buttons, help marks, toast (#toast).
(DAE => {
  class Dom {
    /** Element with a class name and optional text. */
    static el(tag, cls = '', text = '') {
      const $e = document.createElement(tag);
      if(cls) $e.className = cls;
      if(text !== '') $e.textContent = text;
      return $e;
    }

    /** Button with an icon and an optional label. */
    static button(icon, label = '', title = '', onClick = null) {
      const $b = document.createElement('button');
      const text = label ? `<span>${Dom.esc(label)}</span>` : '';
      $b.innerHTML = `${DAE.Icons.html(icon)}${text}`;
      if(title) $b.title = title;
      if(onClick) $b.onclick = onClick;
      return $b;
    }

    /** Muted question mark that shows `text` on hover. */
    static help(text) {
      const $h = Dom.el('span', 'help');
      $h.innerHTML = DAE.Icons.html('circle-question');
      $h.title = text;
      return $h;
    }

    static esc(text) {
      return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    static toast(text, bad = false) {
      const $t = document.getElementById('toast');
      $t.textContent = text;
      $t.classList.toggle('bad', bad);
      $t.classList.add('on');
      clearTimeout(Dom.toastTimer);
      Dom.toastTimer = setTimeout(() => $t.classList.remove('on'), 2200);
    }
  }

  DAE.Dom = Dom;
})(globalThis.DAE ??= {});
