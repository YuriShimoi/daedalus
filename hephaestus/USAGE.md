# Hephaestus · usage

Hephaestus is the Daedalus forge: a lab for map generators. A map is a **recipe**, an ordered list of stages. Each stage either draws a new layer (a source) and blends it into the map, or changes the map (a filter). Every value is between 0 and 1, where 1 means open or high. Open `hephaestus/index.html` from disk (`file://`) or from any static host. It needs no server and no build step.

## Page
- **Top bar:**
  - New, Open, Save (`.heph.toon`; `.json` opens too). Ctrl+S saves in place, Ctrl+Shift+S saves as.
  - **Presets:** simpleworld's seven (Perlin, Cellular, Drunken and their combos), plus Islands, Warped continents, Ridged mountains, Worley crystals, Caves, Dungeon and Overgrown ruins.
  - **Seed:** any text. The dice picks a random seed. The arrows step through `seed#1`, `seed#2` and so on.
  - Size in cells (8 to 1024 on each side), undo and redo (Ctrl+Z / Ctrl+Y), Export.
- **Pipeline (left):**
  - Each card shows the map right after that stage, the stage time, and its main settings.
  - The eye turns a stage off. The arrows move it, and you can duplicate or delete it (Del deletes the selected stage).
  - Right-click a card to insert a stage after it. **Add** puts a new stage at the end.
- **Map (center):**
  - Wheel zooms, dragging pans, and a double-click fits the map.
  - **Up to selected** shows the map after the selected stage, so you can check one step at a time.
  - Chips show the time, the open share, the region count, the largest region and the rooms. Any broken test rule shows in red.
  - Hovering a cell shows its position, value and region.
- **Seeds (center):** a 3 × 3 grid of `seed#1` to `seed#9`. The arrows page through the next nine. Click a map to use its seed. Seeds that break the test rules are marked red.
- **Test (center):**
  - Runs many seeds in the background and lists open %, regions, largest region, rooms and time for each one, with the min, mean and max.
  - **Rules:** seed count, open min and max, connected (a single open region), and min rooms.
  - Click a row to open that seed on the map.
- **Inspector (right):**
  - The selected stage's settings. For a source, also its **Blend** and **Amount**.
  - **View:** Gray, Bands (terrain palette by height) or Binary (open vs wall).
  - **Open from** sets the level that counts as open. The binary view, the stats and the test all use it.
  - Show rooms and links draws the outlines of the rooms stage.
  - The palette bands can be edited: color, the "up to" value, and a name.

## Stages
**Sources:**

| Stage | What it does | Main settings |
|---|---|---|
| Noise | Perlin, fBm, ridged, turbulence, domain warp, Worley (F1, F2, edges), white noise, gradient (radial, linear) | scale, octaves, lacunarity, gain, warp, offset, stretch |
| Cellular | Simpleworld's dissemination: seeded variants spread when enough neighbors share them | initial drop, iterations, variants, basis, dissemination, random check, smooth |
| Cave automaton | Classic cave cellular automaton: random walls, then birth and survive rules | walls, birth, survive, steps, closed border |
| Drunken walk | Random walkers carve paths | walkers or fill, length, border, brush, center pull, start, new path, additive, smooth |
| Rooms | BSP or scatter rooms joined by a minimum spanning tree of corridors, plus extra loops | layout, room min / max, splits or rooms, gap, loops, corridor width |

**Blend** decides how a source joins the map so far:
- Replace overwrites the map.
- Add and Subtract change the values.
- Multiply scales the map by the layer.
- Min keeps the lower value, Max the higher one.
- Mask keeps the map only where the layer is open.

**Amount** sets how strong the blend is.

**Filters:** Threshold (open or wall), Levels (flat bands), Smooth (majority vote), Blur, Island falloff, Invert, Normalize, Cleanup (closes small regions, fills small holes, and can keep only the largest region), Connect (digs tunnels until a single open region is left).

## Export
- PNG at 1 or 4 px per cell, in the current view colors.
- The grid as TOON (values plus rooms and links), JSON or CSV.
- **Athena:** with a Rooms stage, *Open rooms in Athena* sends the room graph to Athena in a new tab. The first room is the entry and the room farthest from it is the exit. *Save rooms as Athena map* downloads the same file.

## In Hestia
Drop a recipe on a Hestia board to get a live map widget: seeds, stage picker and colors in its bar (see `hestia/USAGE.md`). Right-click it to open the recipe here.

## CLI
`hephaestus` (shim in the tools folder) or `node hephaestus/cli.js`. In each command, `<recipe>` is a recipe file or a preset id.

| Command | What it does |
|---|---|
| `gen <recipe> [--seed s --width n --height n --upTo n] -o out.png\|.toon\|.json\|.csv\|.txt` | One map. Without `-o` it prints text art. |
| `test <recipe> [--seeds 30 --from 1] [--json]` | The seed test, using the rules from the recipe. Exits with 2 when a seed fails. |
| `presets [-o dir]` | Lists the presets, or writes them as recipes. |
| `stages` | Every stage type, with its parameters and ranges. |
| `athena <recipe> [--seed s] -o map.toon` | Writes the rooms as an Athena map. |

## Recipe file
TOON with `name`, `seed`, `width`, `height`, `view` (mode, floor, rooms, bands), `test` (the rules) and `stages`. Each stage has `type`, `on`, its settings, and, for a source, `blend` and `amount`. Missing settings take their defaults, and values out of range are clamped. Samples are in `hephaestus/samples/`.
