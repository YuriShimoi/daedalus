// Questions and messages inside the page, in place of the browser's own pop-ups. Styles: .ask in
// shared/base.css. Every method returns a promise; Esc is the same as Cancel.
(DAE => {
  class Ask {
    /** Asks for a short text. Gives the trimmed text, or null when cancelled or left empty. */
    static async name(title, value = '', action = 'Save') {
      const $in = document.createElement('input');
      $in.value = value;
      $in.spellcheck = false;
      const answer = await Ask.#show(title, $in, [
        { id: '', label: 'Cancel' },
        { id: 'ok', label: action, cls: 'primary' },
      ]);
      return answer === 'ok' ? $in.value.trim() || null : null;
    }

    /** A yes / no question about something that can't be missed, e.g. a delete. */
    static async confirm(title, text = '', action = 'Delete') {
      const answer = await Ask.#show(title, Ask.#text(text), [
        { id: '', label: 'Cancel' },
        { id: 'ok', label: action, cls: 'danger' },
      ]);
      return answer === 'ok';
    }

    /** A message with one button. */
    static async tell(title, text = '', action = 'OK') {
      await Ask.#show(title, Ask.#text(text), [{ id: 'ok', label: action, cls: 'primary' }]);
    }

    /**
     * Before the open file is replaced. True when it may go: nothing to lose, discarded, or saved.
     * file: { name, isDirty(), save() }
     */
    static async discard(file) {
      if(!file.isDirty()) return true;
      const text = `${file.name} has changes that are not saved.`;
      const answer = await Ask.#show('Unsaved changes', Ask.#text(text), [
        { id: '', label: 'Cancel' },
        { id: 'discard', label: 'Discard', cls: 'danger' },
        { id: 'save', label: 'Save first', cls: 'primary' },
      ]);
      if(answer === 'discard') return true;
      if(answer !== 'save') return false;
      await file.save();
      if(file.isDirty()) return false;
      // the save picker used up the click that a second picker needs: ask for another one
      if(navigator.userActivation?.isActive === false) await Ask.tell('Saved', '', 'Continue');
      return true;
    }

    static #text(text) {
      const $p = document.createElement('p');
      $p.textContent = text;
      $p.hidden = !text;
      return $p;
    }

    static #show(title, $body, buttons) {
      const $dialog = document.createElement('dialog');
      $dialog.className = 'ask';
      const $form = document.createElement('form');
      $form.method = 'dialog';
      const $title = document.createElement('h3');
      $title.textContent = title;
      const $row = document.createElement('div');
      for(const button of buttons) $row.append(Ask.#button(button));
      $form.append($title, $body, $row);
      $dialog.append($form);
      // the page's shortcuts stay quiet while the question is open
      $dialog.addEventListener('keydown', e => {
        e.stopPropagation();
        if(e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        $dialog.close(buttons.at(-1).id);
      });
      document.body.append($dialog);
      $dialog.showModal();
      if($body.tagName === 'INPUT') $body.select();
      else $row.lastElementChild.focus();
      return new Promise(done => {
        $dialog.onclose = () => {
          $dialog.remove();
          done($dialog.returnValue);
        };
      });
    }

    static #button({ id, label, cls = '' }) {
      const $b = document.createElement('button');
      $b.value = id;
      $b.textContent = label;
      $b.className = cls;
      return $b;
    }

    /** Markup of a question mark that shows `lines` on hover, and in a message when clicked. */
    static help(lines) {
      const text = lines.join('\n')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;');
      return `<span class="help" title="${text}">${DAE.Icons.html('circle-question')}</span>`;
    }
  }

  addEventListener('click', e => {
    const $help = e.target.closest?.('.help[title]');
    if(!$help) return;
    e.preventDefault();
    Ask.tell('Help', $help.title);
  });

  DAE.Ask = Ask;
})(globalThis.DAE ??= {});
