// Two-finger zoom and pan for the canvas-like views. While two fingers are down, the view's own
// pointer handlers get no events, so nothing is drawn or dragged by accident.
(DAE => {
  class Touch {
    /**
     * start(): the second finger landed, drop whatever the first one began.
     * move(factor, x, y, dx, dy): zoom by `factor` around the client point x, y and pan by dx, dy.
     */
    static pinch($el, { start, move }) {
      const fingers = new Map();
      let isPinching = false;

      const measure = () => {
        const [a, b] = [...fingers.values()];
        return {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          span: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        };
      };

      const down = e => {
        if(e.pointerType !== 'touch' || !$el.contains(e.target)) return;
        fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if(fingers.size === 2) {
          isPinching = true;
          start();
        }
        if(isPinching) e.stopImmediatePropagation();
      };

      const drag = e => {
        const finger = fingers.get(e.pointerId);
        if(!finger) return;
        const before = fingers.size === 2 ? measure() : null;
        finger.x = e.clientX;
        finger.y = e.clientY;
        if(!isPinching) return;
        e.stopImmediatePropagation();
        if(!before) return;
        const after = measure();
        move(after.span / before.span, after.x, after.y, after.x - before.x, after.y - before.y);
      };

      const up = e => {
        if(!fingers.delete(e.pointerId)) return;
        if(isPinching) e.stopImmediatePropagation();
        if(!fingers.size) isPinching = false;
      };

      addEventListener('pointerdown', down, true);
      addEventListener('pointermove', drag, true);
      addEventListener('pointerup', up, true);
      addEventListener('pointercancel', up, true);
    }
  }

  DAE.Touch = Touch;
})(globalThis.DAE ??= {});
