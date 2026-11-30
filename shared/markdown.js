// Small Markdown renderer for note cards: headings, bold / italic / strike, inline code and fences,
// lists (with [ ] / [x] checkboxes), quotes, rules, links and images (`asset:<id>` resolves through
// `opts.asset`). Text is escaped first, so a note can't inject markup.
DAE_CORE(DAE => {
  const esc = s => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const FENCE = /^```/;
  const HEADING = /^(#{1,4})\s+(.*)$/;
  const RULE = /^\s*(---+|\*\*\*+)\s*$/;
  const QUOTE = /^>\s?(.*)$/;
  const ITEM = /^\s*([-*+]|\d+\.)\s+(.*)$/;
  const TASK = /^\[([ xX])\]\s+(.*)$/;

  class Markdown {
    static esc = esc;

    static inline(s, opts = {}) {
      const codes = [];
      let out = esc(s).replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
      const image = (_, alt, src) => {
        const url = Markdown.#src(src, opts);
        return `<img alt="${alt}" src="${url}">`;
      };
      const link = (_, t, href) => {
        const isSafe = /^(https?:|mailto:|#|\.)/.test(href);
        const safe = isSafe ? href : '#';
        return `<a href="${safe}" target="_blank" rel="noopener">${t}</a>`;
      };
      out = out
        .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, image)
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, link)
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
        .replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<i>$2</i>')
        .replace(/~~([^~]+)~~/g, '<s>$1</s>');
      return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
    }

    static #src(src, opts) {
      if(src.startsWith('asset:')) return opts.asset?.(src.slice(6)) ?? '';
      const isUrl = /^(https?:|data:image\/)/.test(src);
      return isUrl ? src : '';
    }

    /** Markdown text -> HTML. */
    static render(md, opts = {}) {
      const lines = String(md ?? '').replace(/\r/g, '').split('\n');
      const out = [];
      let list = null;
      let para = [];
      let i = 0;
      const flushPara = () => {
        if(para.length) {
          const html = para.map(l => Markdown.inline(l, opts)).join('<br>');
          out.push(`<p>${html}</p>`);
        }
        para = [];
      };
      const closeList = () => {
        if(list) out.push(`</${list}>`);
        list = null;
      };
      for(; i < lines.length; i++) {
        const line = lines[i];
        if(FENCE.test(line)) {
          flushPara();
          closeList();
          const code = [];
          for(i++; i < lines.length && !FENCE.test(lines[i]); i++) code.push(lines[i]);
          out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
          continue;
        }
        let m;
        if((m = HEADING.exec(line))) {
          flushPara();
          closeList();
          const level = m[1].length;
          out.push(`<h${level}>${Markdown.inline(m[2], opts)}</h${level}>`);
        }
        else if(RULE.test(line)) {
          flushPara();
          closeList();
          out.push('<hr>');
        }
        else if((m = QUOTE.exec(line))) {
          flushPara();
          closeList();
          out.push(`<blockquote>${Markdown.inline(m[1], opts)}</blockquote>`);
        }
        else if((m = ITEM.exec(line))) {
          flushPara();
          const tag = /\d/.test(m[1]) ? 'ol' : 'ul';
          if(list !== tag) {
            closeList();
            out.push(`<${tag}>`);
            list = tag;
          }
          const box = TASK.exec(m[2]);
          if(box) {
            const checked = box[1] !== ' ' ? ' checked' : '';
            const input = `<input type="checkbox" data-line="${i}"${checked}>`;
            out.push(`<li class="task">${input} ${Markdown.inline(box[2], opts)}</li>`);
          }
          else out.push(`<li>${Markdown.inline(m[2], opts)}</li>`);
        }
        else if(!line.trim()) {
          flushPara();
          closeList();
        }
        else {
          closeList();
          para.push(line);
        }
      }
      flushPara();
      closeList();
      return out.join('');
    }

    /** Flips the checkbox on a line ("- [ ]" <-> "- [x]"). */
    static toggleTask(md, line) {
      const lines = String(md).split('\n');
      lines[line] = lines[line].replace(/\[([ xX])\]/, (_, c) => (c === ' ' ? '[x]' : '[ ]'));
      return lines.join('\n');
    }

    /** Plain text lines (for SVG export): markers stripped, headings flagged. */
    static plain(md) {
      const checkbox = (_, c) => {
        if(c === ' ') return '☐ ';
        return '☑ ';
      };
      const lines = String(md ?? '').replace(/\r/g, '').split('\n');
      return lines.filter(l => !FENCE.test(l)).map(l => {
        const h = HEADING.exec(l);
        const body = h ? h[2] : l;
        const text = body
          .replace(/^\s*[-*+]\s+\[([ xX])\]\s+/, checkbox)
          .replace(/^\s*[-*+]\s+/, '• ')
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .replace(/\*\*|~~|`/g, '')
          .replace(/(^|\W)[*_]([^*_]+)[*_]/g, '$1$2');
        return { text, head: h ? h[1].length : 0 };
      });
    }
  }

  DAE.Markdown = Markdown;
});
