/** Graph view (SVG): every dialog as a top-down tree, jumps dashed, loops tinted, synced selection. */
(DAE => {
  const { App, Dialogs, DialogLayout, View, Dom } = DAE;

  const SVG = 'http://www.w3.org/2000/svg';
  const LINE_CHARS = 30;
  const KIND_LABEL = { choice: 'Player', jump: 'Jump', end: 'End' };

  class Graph {
    static $svg = document.getElementById('graph');
    static view = View.make(-40, -40, 1);
    static layout = null;
    static drag = null;
    static auto = true;
    static READABLE = 0.8;   // zoom under which the texts are too small to read

    static init() {
      const $svg = Graph.$svg;
      $svg.addEventListener('wheel', e => Graph.wheel(e), { passive: false });
      $svg.addEventListener('pointerdown', e => Graph.down(e));
      $svg.addEventListener('pointermove', e => Graph.move(e));
      $svg.addEventListener('pointerup', e => Graph.up(e));
      DAE.Touch.pinch($svg, {
        start: () => {
          Graph.drag = null;
        },
        move: (factor, x, y, dx, dy) => {
          View.pan(Graph.view, dx, dy);
          View.zoomAt(Graph.view, Graph.rect(), factor, x, y, 0.1, 3);
          Graph.auto = false;
          Graph.place();
        },
      });
      new ResizeObserver(() => {
        if(Graph.auto) Graph.show();
      }).observe($svg);
      const $tools = document.getElementById('graph-tools');
      $tools.append(
        Dom.button('expand', 'Fit', 'Fit the graph', () => Graph.fit()),
        Dom.button('crosshairs', 'Selected', 'Center the selected node', () => Graph.focus()),
      );
      Graph.legend();
      App.on(reason => Graph.update(reason));
    }

    static legend() {
      const $legend = document.getElementById('legend');
      const items = [
        { cls: '', label: 'next' },
        { cls: 'merge', label: 'joins' },
        { cls: 'jump', label: 'jump' },
        { cls: 'loop', label: 'loop' },
      ];
      for(const item of items) {
        const $s = Dom.el('span');
        $s.append(Dom.el('i', item.cls), Dom.el('span', '', item.label));
        $legend.append($s);
      }
    }

    static update(reason) {
      if(reason === 'select') {
        Graph.highlight();
        if(App.source !== 'graph') Graph.focus(true);
        return;
      }
      Graph.layout = DialogLayout.graph(App.doc);
      Graph.render();
      if(Graph.auto) Graph.show();
    }

    //#region [ Drawing ]
    static el(tag, attrs = {}) {
      const $e = document.createElementNS(SVG, tag);
      for(const [k, v] of Object.entries(attrs)) $e.setAttribute(k, v);
      return $e;
    }

    static render() {
      const $svg = Graph.$svg;
      $svg.textContent = '';
      const $world = Graph.el('g', { id: 'world' });
      const byId = new Map(Graph.layout.nodes.map(n => [n.id, n]));
      for(const edge of Graph.layout.edges) {
        const $e = Graph.edge(edge, byId);
        if($e) $world.append($e);
      }
      for(const box of Graph.layout.nodes) $world.append(Graph.box(box));
      $svg.append($world);
      Graph.place();
      Graph.highlight();
    }

    static edge(edge, byId) {
      const a = byId.get(edge.from);
      if(!a) return null;
      if(edge.type === 'exit') {
        return Graph.el('circle', { class: 'exit', cx: a.x + a.w / 2, cy: a.y + a.h + 9, r: 3.5 });
      }
      const b = byId.get(edge.to);
      if(!b) return null;
      const x1 = a.x + a.w / 2;
      const y1 = a.y + a.h;
      const x2 = b.x + b.w / 2;
      const y2 = b.y;
      let d = '';
      if(edge.type === 'tree') {
        const mid = (y1 + y2) / 2;
        d = `M${x1} ${y1} V${mid} H${x2} V${y2}`;
      }
      else {
        d = Graph.#curve(a, b, x1, y1, x2, y2);
      }
      return Graph.el('path', { class: `edge ${edge.type}`, d });
    }

    /** Jumps and joins: a curve that leaves the box side when it goes up (loops). */
    static #curve(a, b, x1, y1, x2, y2) {
      if(y2 > y1) {
        const bend = (y2 - y1) / 2;
        return `M${x1} ${y1} C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`;
      }
      const sx = a.x + a.w;
      const sy = a.y + a.h / 2;
      const tx = b.x + b.w;
      const ty = b.y + b.h / 2;
      const out = Math.max(sx, tx) + 60;
      return `M${sx} ${sy} C${out} ${sy} ${out} ${ty} ${tx} ${ty}`;
    }

    static box(box) {
      if(box.head) return Graph.#head(box);
      const node = Dialogs.find(App.doc, box.id)?.node;
      const $g = Graph.el('g', { class: `box k-${node.kind}`, transform: `translate(${box.x} ${box.y})` });
      $g.dataset.id = box.id;
      $g.append(Graph.el('rect', { class: 'body', width: box.w, height: box.h, rx: 6 }));
      const speaker = App.speaker(node.speaker);
      const who = Graph.el('text', { class: 'who', x: 10, y: 18 });
      who.textContent = Graph.#label(node, speaker);
      who.setAttribute('fill', speaker?.color ?? 'var(--muted)');
      const id = Graph.el('text', { class: 'id', x: box.w - 8, y: 17, 'text-anchor': 'end' });
      id.textContent = node.id;
      $g.append(who, id);
      Graph.#lines(node).forEach((text, i) => {
        const $t = Graph.el('text', { class: 'txt', x: 10, y: 35 + i * 15 });
        $t.textContent = text;
        $g.append($t);
      });
      const issues = App.issuesOf(node.id);
      if(issues.length) $g.classList.add(issues.some(i => i.level === 'error') ? 'error' : 'warn');
      return $g;
    }

    static #label(node, speaker) {
      if(node.kind !== 'line') return KIND_LABEL[node.kind];
      if(speaker) return speaker.name;
      return node.speaker || 'Narration';
    }

    static #head(box) {
      const $g = Graph.el('g', { class: 'head', transform: `translate(${box.x} ${box.y + box.h / 2 - 16})` });
      $g.append(Graph.el('rect', { width: box.w, height: 32, rx: 16 }));
      const $t = Graph.el('text', { x: box.w / 2, y: 21, 'text-anchor': 'middle' });
      $t.textContent = box.head;
      $g.append($t);
      return $g;
    }

    /** Up to two lines of the node text (cond shown when there is room). */
    static #lines(node) {
      let text = node.text;
      if(node.kind === 'jump') text = `→ ${node.to || '?'}`;
      if(node.kind === 'end' && !text) text = 'end of the dialog';
      if(node.cond) text = `[${node.cond}] ${text}`;
      const words = text.split(/\s+/);
      const lines = [''];
      for(const word of words) {
        const current = lines[lines.length - 1];
        const next = current ? `${current} ${word}` : word;
        if(next.length <= LINE_CHARS) {
          lines[lines.length - 1] = next;
          continue;
        }
        if(lines.length === 2) {
          lines[1] = `${current.slice(0, LINE_CHARS - 1)}…`;
          break;
        }
        lines.push(word);
      }
      return lines;
    }

    static highlight() {
      for(const $b of Graph.$svg.querySelectorAll('.box')) {
        $b.classList.toggle('on', $b.dataset.id === App.selected);
      }
    }
    //#endregion

    //#region [ View ]
    static place() {
      const v = Graph.view;
      const $world = Graph.$svg.querySelector('#world');
      $world?.setAttribute('transform', `scale(${v.zoom}) translate(${-v.x} ${-v.y})`);
    }

    static rect() {
      return Graph.$svg.getBoundingClientRect();
    }

    /** First view of a file: everything when it is readable, else the selected node up close. */
    static show() {
      Graph.fit();
      if(Graph.view.zoom >= Graph.READABLE) return;
      const box = Graph.layout?.nodes.find(n => n.id === App.selected) ?? Graph.layout?.nodes[0];
      if(!box) return;
      Graph.view.zoom = 1;
      View.center(Graph.view, Graph.rect(), box.x + box.w / 2, box.y + box.h / 2);
      Graph.place();
    }

    static fit() {
      if(!Graph.layout) return;
      const box = { ...Graph.layout.box };
      box.w += 80;
      View.fit(Graph.view, Graph.rect(), box, { pad: 40, min: 0.1, max: 1.2 });
      Graph.auto = true;
      Graph.place();
    }

    /** Centers the selected node (only when it is off screen, with `soft`). */
    static focus(soft = false) {
      const box = Graph.layout?.nodes.find(n => n.id === App.selected);
      if(!box) return;
      const r = Graph.rect();
      const seen = View.box(Graph.view, r);
      const insideX = box.x >= seen.x && box.x + box.w <= seen.x + seen.w;
      const insideY = box.y >= seen.y && box.y + box.h <= seen.y + seen.h;
      const inside = insideX && insideY;
      if(soft && inside) return;
      View.center(Graph.view, r, box.x + box.w / 2, box.y + box.h / 2);
      Graph.auto = false;
      Graph.place();
    }

    static wheel(e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      View.zoomAt(Graph.view, Graph.rect(), factor, e.clientX, e.clientY, 0.1, 3);
      Graph.auto = false;
      Graph.place();
    }

    static down(e) {
      const id = e.target.closest('.box')?.dataset.id;
      Graph.drag = { x: e.clientX, y: e.clientY, moved: false, id };
      Graph.$svg.setPointerCapture(e.pointerId);
    }

    static move(e) {
      if(!Graph.drag) return;
      const dx = e.clientX - Graph.drag.x;
      const dy = e.clientY - Graph.drag.y;
      if(!Graph.drag.moved && Math.hypot(dx, dy) < 4) return;
      Graph.drag.moved = true;
      Graph.$svg.classList.add('panning');
      View.pan(Graph.view, dx, dy);
      Graph.drag.x = e.clientX;
      Graph.drag.y = e.clientY;
      Graph.auto = false;
      Graph.place();
    }

    static up() {
      const drag = Graph.drag;
      Graph.drag = null;
      Graph.$svg.classList.remove('panning');
      if(drag && !drag.moved && drag.id) App.select(drag.id, 'graph');
    }
    //#endregion
  }

  DAE.Graph = Graph;
})(globalThis.DAE ??= {});
