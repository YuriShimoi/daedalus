/**
 * Graph layout: each dialog becomes a top-down tree over the flow (first visit = tree edge), with
 * extra edges for paths that join again (merge), jumps, and jumps that loop back.
 */
DAE_CORE(DAE => {
  const { Flow } = DAE;

  const W = 200;      // node box size
  const H = 58;
  const GAP_X = 28;
  const GAP_Y = 46;
  const GAP_DIALOG = 90;

  class DialogLayout {
    static W = W;
    static H = H;

    /**
     * @returns {{ nodes: Array<{id, x, y, w, h, dialog, head?}>, edges: Array<{from, to, type}>,
     *             box: {x, y, w, h} }} edge type: tree | merge | jump | loop | exit
     */
    static graph(doc) {
      const flow = Flow.build(doc);
      const nodes = [];
      const edges = [];
      let left = 0;
      for(const dialog of doc.dialogs) {
        const part = DialogLayout.#dialog(flow, dialog);
        for(const n of part.nodes) {
          n.x += left;
          nodes.push(n);
        }
        edges.push(...part.edges);
        left += part.width + GAP_DIALOG;
      }
      return { nodes, edges, box: DialogLayout.#box(nodes) };
    }

    static #dialog(flow, dialog) {
      const head = `@${dialog.id}`;
      const kids = new Map();
      const extra = [];
      const placed = new Set([head]);
      const visit = (id, children) => {
        kids.set(id, children);
        for(const child of children) DialogLayout.#walk(flow, child, kids, extra, placed);
      };
      const starts = (flow.starts.get(dialog.id) ?? []).filter(id => id !== Flow.EXIT);
      const fresh = starts.filter(id => !placed.has(id));
      fresh.forEach(id => placed.add(id));
      visit(head, fresh);
      const spots = new Map();
      const leaf = { next: 0 };
      DialogLayout.#place(head, 0, kids, spots, leaf);
      const nodes = [];
      for(const [id, spot] of spots) {
        const x = spot.x * (W + GAP_X);
        const y = spot.y * (H + GAP_Y);
        const node = { id, dialog: dialog.id, x, y, w: W, h: H };
        if(id === head) node.head = dialog.title;
        nodes.push(node);
      }
      const edges = [];
      for(const [from, children] of kids) {
        for(const to of children) edges.push({ from, to, type: 'tree' });
      }
      edges.push(...extra);
      const width = Math.max(1, leaf.next) * (W + GAP_X) - GAP_X;
      return { nodes, edges, width };
    }

    /** Depth-first over the flow: the first visit of a node makes it a tree child. */
    static #walk(flow, id, kids, extra, placed) {
      const at = flow.index.get(id);
      const children = [];
      const next = flow.next.get(id) ?? [];
      if(at && at.node.kind === 'jump') {
        const target = at.node.to;
        if(flow.index.has(target)) {
          const type = Flow.loops(flow, id, target) ? 'loop' : 'jump';
          extra.push({ from: id, to: target, type });
        }
        kids.set(id, children);
        return;
      }
      for(const to of next) {
        if(to === Flow.EXIT) {
          extra.push({ from: id, to: Flow.EXIT, type: 'exit' });
          continue;
        }
        if(placed.has(to)) {
          extra.push({ from: id, to, type: 'merge' });
          continue;
        }
        placed.add(to);
        children.push(to);
      }
      kids.set(id, children);
      for(const child of children) DialogLayout.#walk(flow, child, kids, extra, placed);
    }

    /** Leaves take the next column; a parent sits over the middle of its children. */
    static #place(id, depth, kids, spots, leaf) {
      const children = kids.get(id) ?? [];
      if(!children.length) {
        spots.set(id, { x: leaf.next, y: depth });
        leaf.next += 1;
        return;
      }
      for(const child of children) DialogLayout.#place(child, depth + 1, kids, spots, leaf);
      const first = spots.get(children[0]);
      const last = spots.get(children[children.length - 1]);
      spots.set(id, { x: (first.x + last.x) / 2, y: depth });
    }

    static #box(nodes) {
      if(!nodes.length) return { x: 0, y: 0, w: 1, h: 1 };
      const xs = nodes.map(n => n.x);
      const ys = nodes.map(n => n.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const w = Math.max(...xs) + W - x;
      const h = Math.max(...ys) + H - y;
      return { x, y, w, h };
    }
  }

  DAE.DialogLayout = DialogLayout;
});
