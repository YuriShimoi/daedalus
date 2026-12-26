# Hermes · usage

Hermes is the Daedalus messenger, a dialog tree editor. You type a dialog as an outline, see it as a graph with its jumps and loops, and play it through to watch variables change and events fire. Open `hermes/index.html` from disk (`file://`) or from any static host. It needs no server and no build step.

## How a dialog runs
A dialog runs like an outline read from top to bottom: siblings run in order, and a node's children run right after it.
- **Line:** a speaker says the text. A line without a speaker is narration.
- **Choice:** consecutive choices form a menu. The player picks one, its children run, then the dialog goes on after the menu.
- **Jump:** goes to any node, in any dialog. Jumping back to an earlier node makes a loop, which is how hub conversations are built.
- **End:** stops the dialog. Its text is an optional note.
- **Condition** (`cond`): the node runs, or the choice is offered, only when every part holds. Parts are joined by `+`: `met`, `!met`, `gold>=5`, `gold<3`, `name=bob`, `name!=bob`.
- **Events:** fired when the node is shown or the choice is picked: `set:met`, `set:gold=5`, `set:name=bob`, `add:gold=-2`, `emit:open_gate`. An `emit` is a free name for your game to handle.
- **Once:** a choice that hides after it was picked, so a hub can offer each topic one time.

## Page
- **Top bar:** New, Open, Save (`.hermes.toon`; `.json` opens too; Ctrl+S, Ctrl+Shift+S), undo and redo (Ctrl+Z / Ctrl+Y), **Tree | Split | Graph**, the issues chip (click it to list issues), Export.
- **Rail (left):**
  - **Dialogs:** click one to open it, double-click to rename it, right-click to delete it.
  - **Speakers:** color, id (used in the tree; renaming it updates every line) and display name.
  - **Variables:** name and starting value (a number, true / false, or text).
- **Tree:**
  - One row per node: kind icon (click it to change the kind), speaker chip (click it to pick a speaker), the text typed in place, condition / event / once tags, an issue dot, and the id.
  - Jump rows edit the target id, with suggestions. The arrow button goes to the target.

  | Key | Action |
  |---|---|
  | `Enter` | Next node |
  | `Ctrl+Enter` | Child (a line's first child is a choice) |
  | `Tab` / `Shift+Tab` | Indent / outdent (outdenting takes the nodes below along as children) |
  | `Alt+↑` / `Alt+↓` | Move |
  | `↑` / `↓` | Previous / next row |
  | `Ctrl+1` … `Ctrl+4` | Line, choice, jump, end |
  | `Ctrl+D` | Duplicate |
  | `Ctrl+Del`, or `Backspace` on an empty row | Delete |

  New lines keep the speaker of the line above. The chevron folds a node's children; fold and unfold all are at the top.
- **Graph:**
  - Every dialog is drawn as a top-down tree. Solid lines are the next steps, dotted lines are branches that join again, dashed purple lines are jumps, and dashed pink lines are jumps that loop back.
  - A small dot under a node means the dialog can end there.
  - Click a node to select it in the tree. The wheel zooms, dragging pans, *Fit* shows everything (a big file opens close to the selected node), and *Selected* centers the selection.
- **Side panel:**
  - **Node:** every field of the selected node. Renaming its id updates the jumps that point to it. Buttons for next, child, duplicate, *Play from here* and delete.
  - **Play:** pick a dialog and press Start. Lines show as a chat and choices as buttons (the number keys pick them). *Back* undoes the last pick. Variables that changed are highlighted, events show in the log, and clicking a message selects its node.
  - **Issues:** jumps to missing nodes, bad conditions or events, unknown speakers, variables that are read but never declared or set, unreachable nodes, children of a jump or end that never run, and loops that can never reach an end.

## Export
- **Runtime JSON:** dialogs with their first node ids, plus every node by id with its kind, fields and child ids, for a game to run.
- **Markdown script:** a readable script with speakers, choices as nested items, jumps, conditions and events.
- **TOON copy:** the file itself.

## In Hestia
Drop a dialog file on a Hestia board to play it right there as a chat widget (see `hestia/USAGE.md`). Right-click it to open the file here.

## CLI
`hermes` (shim in the tools folder) or `node hermes/cli.js`:

| Command | What it does |
|---|---|
| `validate <file> [--json]` | Lists issues. Exits with 2 when there are errors. |
| `play <file> [--dialog id] [--picks 1,2,1] [--json]` | Scripted play-through. Prints the transcript and the menu it stops at. |
| `export <file> --to json\|md\|toon [-o out]` | Exports the file. |
| `stats <file> [--json]` | Nodes per kind, words per speaker, loops and endings. |

## File
TOON with `title`, `speakers` (id, name, color), `vars` (name, init), `dialogs` (id, title) and one flat `nodes` table in outline order: `id, dialog, parent, kind, speaker, text, cond, events, once, to`. Sample: `hermes/samples/gate.hermes.toon` (a gate guard with a hub loop, once-only topics, a bribe, and a merchant dialog that jumps into the guard's).
