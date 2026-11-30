// Hermes widget: plays a dialog right on the board. Lines show as a chat, choices as buttons
// (back and restart in the bar), and the variables the dialog changed show at the bottom.
const HERMES_CORE = ['dialogs', 'cond', 'runner'].map(f => `../hermes/src/core/${f}.js`);

class HermesWidget extends Widget {
  doc = null;
  runner = null;
  dialogId = null;

  async mount() {
    await Widgets.load(HERMES_CORE);
    const text = this.text();
    if(!text) throw new Error('no dialog file in this widget');
    this.doc = DAE.Dialogs.parse(text);
    if(!this.doc.dialogs.length) throw new Error('the file has no dialogs');
    this.dialogId = this.doc.dialogs[0].id;
    this.#build();
    this.restart();
  }

  #build() {
    const icon = name => DAE.Icons.html(name);
    this.$body.innerHTML = `
      <div class="mw-bar">
        <select class="mw-dialog" title="Dialog"></select>
        <button data-a="back" title="Back one pick">${icon('backward-step')}</button>
        <button data-a="restart" title="Restart">${icon('rotate-left')}</button>
      </div>
      <div class="mw-chat"></div>
      <div class="mw-vars"></div>`;
    this.own(this.$body.querySelector('.mw-bar'));
    this.$chat = this.own(this.$body.querySelector('.mw-chat'));
    this.$vars = this.$body.querySelector('.mw-vars');
    this.$chat.addEventListener('wheel', e => {
      if(!e.ctrlKey) e.stopPropagation();   // scroll the chat; Ctrl+wheel still zooms the board
    });
    const $sel = this.$body.querySelector('.mw-dialog');
    for(const dialog of this.doc.dialogs) $sel.append(new Option(dialog.title, dialog.id));
    $sel.style.display = this.doc.dialogs.length > 1 ? '' : 'none';
    $sel.onchange = () => {
      this.dialogId = $sel.value;
      this.restart();
    };
    this.$body.querySelector('[data-a=back]').onclick = () => this.back();
    this.$body.querySelector('[data-a=restart]').onclick = () => this.restart();
  }

  //#region [ Playing ]
  restart() {
    this.runner = new DAE.Runner(this.doc);
    this.startVars = { ...this.runner.vars };
    this.runner.startDialog(this.dialogId);
    this.render();
  }

  pick(k) {
    this.runner.pick(k);
    this.render();
  }

  back() {
    if(this.runner.back()) this.render();
  }
  //#endregion

  //#region [ Drawing ]
  render() {
    const esc = DAE.Markdown.esc;
    const names = new Map(this.doc.speakers.map(s => [s.id, s]));
    const parts = [];
    for(const entry of this.runner.log) {
      const html = HermesWidget.#entry(entry, names, esc);
      if(html) parts.push(html);
    }
    this.$chat.innerHTML = parts.join('');
    const $opts = document.createElement('div');
    $opts.className = 'mw-opts';
    this.runner.options.forEach((choice, k) => {
      const $b = document.createElement('button');
      $b.innerHTML = `<span class="k">${k + 1}</span>${esc(choice.text || '(empty choice)')}`;
      $b.onclick = () => this.pick(k);
      $opts.append($b);
    });
    if(this.runner.options.length) this.$chat.append($opts);
    this.$chat.scrollTop = this.$chat.scrollHeight;
    this.$body.querySelector('[data-a=back]').disabled = !this.runner.history.length;
    this.#vars();
  }

  static #entry(entry, names, esc) {
    if(entry.type === 'line') {
      const speaker = names.get(entry.speaker);
      const color = speaker?.color ?? 'var(--muted)';
      const name = entry.speaker ? `<b style="color:${color}">${esc(speaker?.name ?? entry.speaker)}</b>` : '';
      return `<div class="mw-msg">${name}${esc(entry.text)}</div>`;
    }
    if(entry.type === 'choice') return `<div class="mw-msg me">${esc(entry.text)}</div>`;
    if(entry.type === 'event' && entry.emit) return `<div class="mw-sys emit">${esc(entry.event)}</div>`;
    if(entry.type === 'end') {
      const note = entry.text ? `: ${esc(entry.text)}` : '';
      return `<div class="mw-sys">— end${note} —</div>`;
    }
    if(entry.type === 'error') return `<div class="mw-sys bad">${esc(entry.text)}</div>`;
    return '';
  }

  /** Only the variables this play changed. */
  #vars() {
    const vars = this.runner.vars;
    const changed = Object.keys(vars).filter(k => vars[k] !== this.startVars[k]);
    const chips = changed.map(k => `<span>${DAE.Markdown.esc(k)} <b>${DAE.Markdown.esc(String(vars[k]))}</b></span>`);
    this.$vars.innerHTML = chips.join('');
    this.$vars.style.display = chips.length ? '' : 'none';
  }
  //#endregion

  menu() {
    return [['Restart dialog', 'rotate-left', () => this.restart()]];
  }

  /** Picture for export: the last lines of the play, as text. */
  exportSvg(w, h) {
    if(!this.runner) return '';
    const esc = DAE.Markdown.esc;
    const names = new Map(this.doc.speakers.map(s => [s.id, s]));
    const lines = [];
    for(const entry of this.runner.log) {
      if(entry.type === 'line') {
        const who = names.get(entry.speaker)?.name ?? entry.speaker;
        lines.push({ text: who ? `${who}: ${entry.text}` : entry.text, color: '#FFFFFF' });
      }
      if(entry.type === 'choice') lines.push({ text: `> ${entry.text}`, color: '#50FA7B' });
    }
    this.runner.options.forEach((c, k) => {
      lines.push({ text: `${k + 1}. ${c.text}`, color: '#50FA7B' });
    });
    const room = Math.max(1, Math.floor((h - 44) / 18));
    const shown = lines.slice(-room);
    const maxChars = Math.max(10, Math.floor((w - 20) / 7));
    return shown.map((line, i) => {
      const text = line.text.length > maxChars ? `${line.text.slice(0, maxChars - 1)}…` : line.text;
      const y = 50 + i * 18;
      return `<text x="10" y="${y}" font-size="12" font-family="Segoe UI, sans-serif" fill="${line.color}">${esc(text)}</text>`;
    }).join('');
  }
}

Widgets.register('hermes', HermesWidget);
