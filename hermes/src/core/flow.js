/**
 * Static flow of a Hermes doc: which nodes can run right after each node (conditions ignored, so every
 * branch counts). Gives reachability, the nodes that can never reach an end, and which jumps loop.
 */
DAE_CORE(DAE => {
  const { Dialogs } = DAE;

  const EXIT = '#end';

  class Flow {
    static EXIT = EXIT;

    /**
     * @returns {{ next: Map<string, string[]>, starts: Map<string, string[]>, index }}
     *          next: node id -> ids that can follow (EXIT = the dialog is over)
     *          starts: dialog id -> ids that can run first
     */
    static build(doc) {
      const index = Dialogs.index(doc);
      const next = new Map();
      const starts = new Map();
      for(const dialog of doc.dialogs) {
        starts.set(dialog.id, Flow.#at(index, dialog.nodes, 0, null));
      }
      for(const [id, at] of index) {
        next.set(id, Flow.#after(index, at));
      }
      return { next, starts, index };
    }

    /** Ids that can run when a frame stands at list[i]. */
    static #at(index, list, i, owner) {
      if(i >= list.length) return Flow.#return(index, owner);
      const node = list[i];
      if(node.kind === 'choice') return Flow.#menu(index, list, i, owner);
      const out = [node.id];
      if(node.cond) out.push(...Flow.#at(index, list, i + 1, owner));
      return out;
    }

    /** A menu offers each choice; when every choice may be hidden, it can also be skipped. */
    static #menu(index, list, i, owner) {
      let end = i;
      while(end < list.length && list[end].kind === 'choice') end++;
      const group = list.slice(i, end);
      const out = group.map(c => c.id);
      const skippable = group.every(c => c.cond || c.once);
      if(skippable) out.push(...Flow.#at(index, list, end, owner));
      return out;
    }

    /** End of a list: go on after the node that owns it, or the dialog ends. */
    static #return(index, owner) {
      if(!owner) return [EXIT];
      const at = index.get(owner.id);
      return Flow.#continue(index, at);
    }

    static #continue(index, at) {
      let after = at.index + 1;
      if(at.node.kind === 'choice') {
        while(after < at.list.length && at.list[after].kind === 'choice') after++;
      }
      return Flow.#at(index, at.list, after, at.parent);
    }

    static #after(index, at) {
      const node = at.node;
      if(node.kind === 'end') return [EXIT];
      if(node.kind === 'jump') {
        const target = index.get(node.to);
        if(!target) return [];
        return Flow.#at(index, target.list, target.index, target.parent);
      }
      if(node.children.length) return Flow.#at(index, node.children, 0, node);
      return Flow.#continue(index, at);
    }

    //#region [ Questions ]
    /** Every id reachable from any dialog start. */
    static reachable(flow) {
      const seen = new Set();
      const queue = [];
      for(const ids of flow.starts.values()) queue.push(...ids);
      while(queue.length) {
        const id = queue.pop();
        if(seen.has(id)) continue;
        seen.add(id);
        queue.push(...(flow.next.get(id) ?? []));
      }
      return seen;
    }

    /** Every id that has some path to EXIT. */
    static canExit(flow) {
      const back = new Map();
      for(const [id, list] of flow.next) {
        for(const to of list) {
          if(!back.has(to)) back.set(to, []);
          back.get(to).push(id);
        }
      }
      const seen = new Set([EXIT]);
      const queue = [EXIT];
      while(queue.length) {
        const id = queue.pop();
        for(const from of back.get(id) ?? []) {
          if(seen.has(from)) continue;
          seen.add(from);
          queue.push(from);
        }
      }
      return seen;
    }

    /** Whether `to` can come back to `from` (the edge from -> to closes a loop). */
    static loops(flow, from, to) {
      const seen = new Set();
      const queue = [to];
      while(queue.length) {
        const id = queue.pop();
        if(id === from) return true;
        if(seen.has(id)) continue;
        seen.add(id);
        queue.push(...(flow.next.get(id) ?? []));
      }
      return false;
    }
    //#endregion
  }

  DAE.Flow = Flow;
});
