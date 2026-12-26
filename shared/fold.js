// Folding sections: a click on a .section header hides everything up to the next header. What is
// folded is remembered per tool and title, and put back after each render of the pane.
(DAE => {
  class Fold {
    /** Makes the sections of a pane fold. `tool` names the stored list. */
    static watch($pane, tool) {
      const key = `daedalus.folds.${tool}`;
      const folded = new Set(Fold.#read(key));
      const apply = () => $pane.querySelectorAll('.section').forEach($s => Fold.#apply($s, folded));
      $pane.addEventListener('click', e => {
        const $section = e.target.closest('.section');
        if(!$section || e.target.closest('button, input, select, .help')) return;
        const title = Fold.#title($section);
        if(!folded.delete(title)) folded.add(title);
        Fold.#write(key, [...folded]);
        apply();
      });
      new MutationObserver(apply).observe($pane, { childList: true });
      apply();
    }

    /** The title without names and counts: "Instrument · Lead" and "3 issues" keep their fold. */
    static #title($section) {
      const text = $section.firstChild?.textContent ?? '';
      return text.split(' · ')[0].replace(/\d+/g, '').trim();
    }

    static #apply($section, folded) {
      const isFolded = folded.has(Fold.#title($section));
      $section.classList.add('foldable');
      $section.classList.toggle('folded', isFolded);
      if(!$section.querySelector('.fold-ic')) {
        $section.insertAdjacentHTML('beforeend', DAE.Icons.html('chevron-down', 'fold-ic'));
      }
      let $next = $section.nextElementSibling;
      while($next && !$next.matches('.section, :has(> .section:first-child)')) {
        $next.classList.toggle('fold-off', isFolded);
        $next = $next.nextElementSibling;
      }
    }

    static #read(key) {
      try {
        return JSON.parse(localStorage.getItem(key)) ?? [];
      }
      catch {
        return [];
      }
    }

    static #write(key, list) {
      try {
        localStorage.setItem(key, JSON.stringify(list));
      }
      catch { /* storage is off: the folds last until the page closes */ }
    }
  }

  DAE.Fold = Fold;
})(globalThis.DAE ??= {});
