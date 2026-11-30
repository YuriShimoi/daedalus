/** Exports: the grid as TOON / JSON / CSV / text, rooms as an Athena room graph, and a PNG writer. */
DAE_CORE(DAE => {
  const { Toon } = DAE;

  const ROUND = 1000;
  const TEXT_RAMP = ' .:-=+*#%@';
  const ATHENA_CELL = 24;

  class Export {
    static #value(v) {
      return Math.round(v * ROUND) / ROUND;
    }

    /** Rows of values (y first), rounded to 3 decimals. */
    static rows(field) {
      const rows = [];
      for(let y = 0; y < field.h; y++) {
        const row = [];
        for(let x = 0; x < field.w; x++) {
          row.push(Export.#value(field.get(x, y)));
        }
        rows.push(row);
      }
      return rows;
    }

    static doc(field, recipe, seed) {
      return {
        app: 'hephaestus-map',
        name: recipe.name,
        seed: String(seed),
        width: field.w,
        height: field.h,
        rooms: field.rooms.map(r => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h })),
        links: field.links.map(l => ({ a: l.a, b: l.b })),
        rows: Export.rows(field).map(r => r.join(' ')),
      };
    }

    static json(field, recipe, seed) {
      const doc = Export.doc(field, recipe, seed);
      doc.rows = Export.rows(field);
      return JSON.stringify(doc);
    }

    static toon(field, recipe, seed) {
      return Toon.encode(Export.doc(field, recipe, seed));
    }

    static csv(field) {
      return Export.rows(field).map(r => r.join(',')).join('\n') + '\n';
    }

    /** ASCII preview: one character per cell, darker to brighter. */
    static text(field) {
      const top = TEXT_RAMP.length - 1;
      const lines = [];
      for(let y = 0; y < field.h; y++) {
        let line = '';
        for(let x = 0; x < field.w; x++) {
          line += TEXT_RAMP[Math.round(field.get(x, y) * top)];
        }
        lines.push(line);
      }
      return lines.join('\n') + '\n';
    }

    //#region [ Athena ]
    /**
     * Rooms and links as an Athena map (TOON): the first room is the entry, the room farthest from it
     * (in links) is the exit, positions are the room centers.
     */
    static athena(field) {
      if(!field.rooms.length) throw new Error('no rooms: add a Rooms stage first');
      const exit = Export.#farthest(field);
      const rooms = field.rooms.map((r, i) => {
        const row = { id: `r${i}` };
        if(i === 0) row.flags = 'entry';
        else if(i === exit) row.flags = 'exit';
        row.x = Math.round((r.x + r.w / 2) * ATHENA_CELL);
        row.y = Math.round((r.y + r.h / 2) * ATHENA_CELL);
        return row;
      });
      const passages = field.links.map((l, i) => ({ id: `p${i}`, a: `r${l.a}`, b: `r${l.b}` }));
      return Toon.encode({ dae: 1, rooms, passages });
    }

    static #otherEnd(link, room) {
      if(link.a === room) return link.b;
      if(link.b === room) return link.a;
      return -1;
    }

    static #farthest(field) {
      const steps = new Array(field.rooms.length).fill(-1);
      steps[0] = 0;
      const queue = [0];
      for(let q = 0; q < queue.length; q++) {
        const room = queue[q];
        for(const link of field.links) {
          const other = Export.#otherEnd(link, room);
          if(other < 0 || steps[other] !== -1) continue;
          steps[other] = steps[room] + 1;
          queue.push(other);
        }
      }
      let best = field.rooms.length - 1;
      for(let i = 0; i < steps.length; i++) {
        if(steps[i] > steps[best]) best = i;
      }
      return best;
    }
    //#endregion

    //#region [ PNG ]
    /**
     * PNG bytes from RGBA pixels. `deflate(bytes) -> bytes` is zlib's (Node: zlib.deflateSync).
     * @returns {Uint8Array}
     */
    static png(width, height, rgba, deflate) {
      const raw = new Uint8Array((width * 4 + 1) * height);
      for(let y = 0; y < height; y++) {
        const rowStart = y * (width * 4 + 1);
        raw[rowStart] = 0;
        raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), rowStart + 1);
      }
      const header = new Uint8Array(13);
      const view = new DataView(header.buffer);
      view.setUint32(0, width);
      view.setUint32(4, height);
      header[8] = 8;
      header[9] = 6;
      const signature = [137, 80, 78, 71, 13, 10, 26, 10];
      const parts = [
        new Uint8Array(signature),
        Export.#chunk('IHDR', header),
        Export.#chunk('IDAT', new Uint8Array(deflate(raw))),
        Export.#chunk('IEND', new Uint8Array(0)),
      ];
      return Export.#concat(parts);
    }

    static #chunk(type, data) {
      const out = new Uint8Array(12 + data.length);
      const view = new DataView(out.buffer);
      view.setUint32(0, data.length);
      for(let i = 0; i < 4; i++) {
        out[4 + i] = type.charCodeAt(i);
      }
      out.set(data, 8);
      const crc = DAE.Zip.crc32(out.subarray(4, 8 + data.length));
      view.setUint32(8 + data.length, crc);
      return out;
    }

    static #concat(parts) {
      const total = parts.reduce((sum, p) => sum + p.length, 0);
      const out = new Uint8Array(total);
      let at = 0;
      for(const p of parts) {
        out.set(p, at);
        at += p.length;
      }
      return out;
    }
    //#endregion
  }

  DAE.Export = Export;
});
