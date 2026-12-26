/** Play tab: runs a dialog as a chat, with choice buttons, back, restart, variables and fired events. */
(DAE => {
  const { App, Runner, Dom } = DAE;

  class Play {
    static runner = null;
    static dialogId = null;
    static startVars = {};

    static start(dialogId) {
      Play.dialogId = dialogId;
      Play.runner = new Runner(App.doc);
      Play.startVars = { ...Play.runner.vars };
      Play.runner.startDialog(dialogId);
      Play.show();
    }

    static fromNode(id) {
      const at = DAE.Dialogs.find(App.doc, id);
      Play.dialogId = at.dialog.id;
      Play.runner = new Runner(App.doc);
      Play.startVars = { ...Play.runner.vars };
      Play.runner.startAt(id);
      Play.show();
    }

    static show() {
      DAE.Inspector.show('play');
      DAE.Mobile.open('#side');
    }

    static pick(k) {
      Play.runner.pick(k);
      Play.show();
    }

    static back() {
      if(!Play.runner?.back()) return;
      Play.show();
    }

    //#region [ Rendering ]
    static render($pane) {
      $pane.textContent = '';
      $pane.append(Play.#bar());
      const runner = Play.runner;
      if(!runner) {
        $pane.append(Dom.el('div', 'note', 'Pick a dialog and press Start. The file is read as it is now.'));
        return;
      }
      const $chat = Dom.el('div', 'chat');
      for(const entry of runner.log) {
        const $msg = Play.#message(entry);
        if($msg) $chat.append($msg);
      }
      $pane.append($chat);
      if(runner.options.length) $pane.append(Play.#options(runner));
      $pane.append(Dom.el('div', 'section', 'Variables'));
      $pane.append(Play.#vars(runner));
      $chat.lastElementChild?.scrollIntoView({ block: 'nearest' });
    }

    static #bar() {
      const $bar = Dom.el('div', 'play-bar');
      const $sel = document.createElement('select');
      for(const d of App.doc.dialogs) {
        const current = Play.dialogId ?? App.dialogId;
        $sel.append(new Option(d.title, d.id, false, d.id === current));
      }
      $bar.append(
        $sel,
        Dom.button('play', 'Start', 'Start the dialog (reads the file again)', () => Play.start($sel.value)),
        Dom.button('backward-step', '', 'Back one pick', () => Play.back()),
      );
      return $bar;
    }

    static #message(entry) {
      if(entry.type === 'line') return Play.#line(entry);
      if(entry.type === 'choice') {
        const $msg = Dom.el('div', 'msg player', entry.text);
        $msg.onclick = () => App.select(entry.id);
        return $msg;
      }
      if(entry.type === 'event') {
        const $sys = Dom.el('div', `msg sys${entry.emit ? ' emit' : ''}`, entry.event);
        return $sys;
      }
      if(entry.type === 'jump') return Dom.el('div', 'msg sys', `→ ${entry.to}`);
      if(entry.type === 'end') return Dom.el('div', 'msg sys end', `— end${entry.text ? `: ${entry.text}` : ''} —`);
      return Dom.el('div', 'msg sys error', entry.text);
    }

    static #line(entry) {
      const $msg = Dom.el('div', 'msg');
      const speaker = App.speaker(entry.speaker);
      if(entry.speaker) {
        const $name = Dom.el('div', 'name', speaker?.name ?? entry.speaker);
        $name.style.color = speaker?.color ?? 'var(--muted)';
        $msg.append($name);
      }
      $msg.append(Dom.el('div', '', entry.text));
      $msg.onclick = () => App.select(entry.id);
      return $msg;
    }

    static #options(runner) {
      const $opts = Dom.el('div', 'options');
      runner.options.forEach((choice, k) => {
        const $b = document.createElement('button');
        const text = choice.text || '(empty choice)';
        $b.append(Dom.el('span', 'k', String(k + 1)), Dom.el('span', '', text));
        $b.onclick = () => Play.pick(k);
        $opts.append($b);
      });
      return $opts;
    }

    static #vars(runner) {
      const $vars = Dom.el('div', 'vars');
      const names = Object.keys(runner.vars);
      if(!names.length) {
        $vars.append(Dom.el('span', 'k', 'none'));
        return $vars;
      }
      for(const name of names) {
        const value = runner.vars[name];
        const $v = Dom.el('span', 'v', String(value));
        $v.classList.toggle('changed', value !== Play.startVars[name]);
        $vars.append(Dom.el('span', 'k', name), $v);
      }
      return $vars;
    }
    //#endregion

    /** Number keys pick options while the Play tab is open. */
    static key(e) {
      if(DAE.Inspector.tab !== 'play' || !Play.runner) return false;
      const k = Number(e.key) - 1;
      if(!Number.isInteger(k) || k < 0 || k >= Play.runner.options.length) return false;
      Play.pick(k);
      return true;
    }
  }

  DAE.Play = Play;
})(globalThis.DAE ??= {});
