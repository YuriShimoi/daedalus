// Phone layout (shared/mobile.css): a bar at the bottom opens one panel at a time under the work area,
// and an ellipsis button in the header shows the controls that do not fit.
(DAE => {
  const PHONE = '(max-width: 760px)';

  class Mobile {
    static #$bar = null;
    static #items = [];

    /** True while the window is as narrow as a phone. */
    static get on() {
      return matchMedia(PHONE).matches;
    }

    /**
     * Fills the bar. Each item is { icon, label } plus either `target` (selector of the panel
     * it opens and closes) or `run` (a function). `cls` adds classes to the button,
     * `start: true` leaves that panel open at first.
     */
    static bar(items) {
      Mobile.#$bar ??= Mobile.#makeBar();
      Mobile.close();
      Mobile.#items = items;
      Mobile.#$bar.innerHTML = '';
      for(const item of items) {
        Mobile.#$bar.append(Mobile.#button(item));
        if(item.target) document.querySelector(item.target)?.classList.add('m-sheet');
      }
      const first = items.find(item => item.start);
      if(first) Mobile.open(first.target);
    }

    static #makeBar() {
      const $bar = document.createElement('nav');
      $bar.className = 'm-bar';
      document.body.append($bar);
      return $bar;
    }

    static #button(item) {
      const $b = document.createElement('button');
      $b.className = item.cls ?? '';
      $b.innerHTML = `${DAE.Icons.html(item.icon)}${item.label}`;
      if(item.target) $b.dataset.sheet = item.target;
      $b.onclick = item.run ?? (() => Mobile.toggle(item.target));
      return $b;
    }

    /** Moves header controls behind the ellipsis button (on phones only). */
    static more(selector) {
      document.querySelectorAll(selector).forEach($e => $e.classList.add('m-more'));
      const $b = document.createElement('button');
      $b.className = 'm-more-btn';
      $b.title = 'More';
      $b.innerHTML = DAE.Icons.html('ellipsis');
      $b.onclick = () => {
        const isOn = document.body.classList.toggle('m-more-on');
        $b.classList.toggle('on', isOn);
      };
      document.getElementById('top').append($b);
    }

    static toggle(target) {
      const isOpen = document.querySelector(target)?.classList.contains('m-open');
      if(isOpen) Mobile.close();
      else Mobile.open(target);
    }

    /** Opens a panel and closes the other one. Changes nothing on wide windows. */
    static open(target) {
      Mobile.close();
      document.querySelector(target)?.classList.add('m-open');
      Mobile.#mark(target);
    }

    static close() {
      for(const item of Mobile.#items) {
        if(item.target) document.querySelector(item.target)?.classList.remove('m-open');
      }
      Mobile.#mark(null);
    }

    static #mark(target) {
      const $buttons = Mobile.#$bar?.querySelectorAll('[data-sheet]') ?? [];
      $buttons.forEach($b => $b.classList.toggle('on', $b.dataset.sheet === target));
    }
  }

  DAE.Mobile = Mobile;
})(globalThis.DAE ??= {});
