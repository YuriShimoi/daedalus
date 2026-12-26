/** Map view: the field drawn crisp on a canvas, wheel zoom, drag pan, rooms overlay, hover readout. */
(DAE => {
  const { App, View, Dom } = DAE;

  const ROOM_LINE = 'rgba(255, 85, 85, 0.9)';
  const LINK_LINE = 'rgba(255, 85, 85, 0.55)';
  const LOOP_LINE = 'rgba(241, 250, 140, 0.6)';

  class MapView {
    static $canvas = document.getElementById('map');
    static view = View.make(0, 0, 4);
    static image = null;
    static size = null;
    static drag = null;
    static auto = true;   // refit on resize until the user zooms or pans

    static init() {
      const $c = MapView.$canvas;
      new ResizeObserver(() => {
        if(MapView.auto) MapView.fit();
        else MapView.draw();
      }).observe($c);
      $c.addEventListener('wheel', e => MapView.wheel(e), { passive: false });
      $c.addEventListener('pointerdown', e => MapView.down(e));
      $c.addEventListener('pointermove', e => MapView.move(e));
      $c.addEventListener('pointerup', () => MapView.up());
      $c.addEventListener('pointerleave', () => MapView.readout(null));
      $c.addEventListener('dblclick', () => MapView.fit());
      DAE.Touch.pinch($c, {
        start: () => MapView.up(),
        move: (factor, x, y, dx, dy) => {
          View.pan(MapView.view, dx, dy);
          View.zoomAt(MapView.view, MapView.rect(), factor, x, y, 0.25, 60);
          MapView.auto = false;
          MapView.draw();
        },
      });
      MapView.tools();
      App.on(reason => {
        if(reason === 'run') MapView.update();
      });
    }

    static tools() {
      const $tools = document.getElementById('map-tools');
      const $fit = Dom.button('expand', 'Fit', 'Fit the map (double-click)', () => MapView.fit());
      const $upTo = Dom.button('layer-group', 'Up to selected', 'Show the field after the selected stage');
      $upTo.id = 'up-to';
      $upTo.onclick = () => {
        App.upToSelected = !App.upToSelected;
        $upTo.classList.toggle('on', App.upToSelected);
        App.emit('change');
        App.schedule();
      };
      $tools.append($fit, $upTo);
    }

    /** New result: rebuild the image; fit when the map size changed. */
    static update() {
      const field = App.result.field;
      MapView.image = Dom.fieldCanvas(field, App.recipe.view, MapView.image);
      const size = `${field.w}x${field.h}`;
      if(size !== MapView.size) {
        MapView.size = size;
        MapView.fit();
        return;
      }
      MapView.draw();
    }

    static rect() {
      return MapView.$canvas.getBoundingClientRect();
    }

    static fit() {
      if(!App.result) return;
      const field = App.result.field;
      const box = { x: 0, y: 0, w: field.w, h: field.h };
      View.fit(MapView.view, MapView.rect(), box, { pad: 48, min: 0.25, max: 40 });
      MapView.auto = true;
      MapView.draw();
    }

    //#region [ Drawing ]
    static draw() {
      const $c = MapView.$canvas;
      const r = MapView.rect();
      const dpr = devicePixelRatio || 1;
      $c.width = Math.max(1, Math.round(r.width * dpr));
      $c.height = Math.max(1, Math.round(r.height * dpr));
      const ctx = $c.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, r.width, r.height);
      if(!MapView.image || !App.result) return;
      const v = MapView.view;
      ctx.save();
      ctx.scale(v.zoom, v.zoom);
      ctx.translate(-v.x, -v.y);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(MapView.image, 0, 0);
      if(App.recipe.view.rooms) MapView.rooms(ctx, App.result.field, v.zoom);
      ctx.restore();
    }

    static rooms(ctx, field, zoom) {
      const center = room => ({ x: room.x + room.w / 2, y: room.y + room.h / 2 });
      ctx.lineWidth = 1.5 / zoom;
      for(const link of field.links) {
        const a = center(field.rooms[link.a]);
        const b = center(field.rooms[link.b]);
        ctx.strokeStyle = link.loop ? LOOP_LINE : LINK_LINE;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.strokeStyle = ROOM_LINE;
      for(const room of field.rooms) {
        ctx.strokeRect(room.x, room.y, room.w, room.h);
      }
    }
    //#endregion

    //#region [ Input ]
    static wheel(e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      View.zoomAt(MapView.view, MapView.rect(), factor, e.clientX, e.clientY, 0.25, 60);
      MapView.auto = false;
      MapView.draw();
    }

    static down(e) {
      MapView.drag = { x: e.clientX, y: e.clientY };
      MapView.$canvas.setPointerCapture(e.pointerId);
      MapView.$canvas.classList.add('panning');
    }

    static move(e) {
      if(MapView.drag) {
        View.pan(MapView.view, e.clientX - MapView.drag.x, e.clientY - MapView.drag.y);
        MapView.auto = false;
        MapView.drag = { x: e.clientX, y: e.clientY };
        MapView.draw();
      }
      const world = View.toWorld(MapView.view, MapView.rect(), e.clientX, e.clientY);
      MapView.readout(world);
    }

    static up() {
      MapView.drag = null;
      MapView.$canvas.classList.remove('panning');
    }

    /** x, y, value and region of the cell under the pointer. */
    static readout(world) {
      const $out = document.getElementById('readout');
      const field = App.result?.field;
      if(!world || !field) {
        $out.textContent = 'wheel: zoom · drag: pan · double-click: fit';
        return;
      }
      const x = Math.floor(world.x);
      const y = Math.floor(world.y);
      if(!field.inside(x, y)) {
        $out.textContent = '';
        return;
      }
      const i = field.index(x, y);
      const value = field.data[i].toFixed(3);
      const region = App.labels[i];
      const where = region >= 0 ? `region ${region + 1}` : 'closed';
      $out.textContent = `x ${x}  y ${y}  value ${value}  ${where}`;
    }
    //#endregion
  }

  DAE.MapView = MapView;
})(globalThis.DAE ??= {});
