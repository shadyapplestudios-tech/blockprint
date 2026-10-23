# Blockprint · Bug notes

A log of the bugs Starsha found while playtesting, what caused each one, and how it was fixed. Newest at the top.

---

## 1.7.1 · October 23, 2026 (notebook pages 59 and 60)

### 🐞 Stairs block the side door (Hillside Garage Loft)

**What happened:** After sending the house to a world, the side door opened onto a set of stairs. You couldn't get inside.

**Why:** It wasn't the export. The build plan itself had the second stair (Layer 2, row 10, column 12) right inside the door, at head height. The door is 2 blocks tall, so that stair filled the top half of the doorway.

**The fix:** Used the stair design from page 59. The stairs now go:

| Layer | Row | Column | Stair |
|---|---|---|---|
| 1 | 11 | 11 | first step, facing the right wall |
| 2 | 11 | 12 | next to the door |
| 3 | 10 | 12 | right above the door, so you walk in under it |
| 4 | 9 | 12 | last stair |

The hole in the loft floor (Layer 5) moved to rows 9, 10 and 11 of column 12, and row 8 is floor again, so you step off the top stair onto it.

**Fixed in:** `app/examples/examples.js`, `app/examples/hillside-garage-loft.html` (the map and the step text), and the saved copy in Documents\Blockprint\Builds. The old copy is saved as `Hillside-Garage-Loft-before-stair-fix.json.bak` in Documents\Blockprint.

**Checked:** Every door in the three examples and every saved build now has 2 open blocks on both sides.

### 🐞 Mirror copies land in the wrong spot

**What happened:** With 🪞 Mirror on, the copy on the other side came out shifted from the original ("Not even," "Offset from the original").

**Why:** The mirror always flipped across the exact middle of the grid. A square in column `c` was copied to column `16 - 1 - c`. That only works when the build sits in the exact middle of the grid. If the house is shifted even one square, every copy is shifted too.

**The fix (`app/app.js`):**
* The mirror line can sit anywhere now. It's counted in half squares, so it can run between two squares (even-width builds) or straight down the middle of one (odd-width builds). A square in column `c` copies to column `line - c`.
* **Right-click the 🪞 button** to put the line down the middle of your build (Blockprint finds the box around everything on all layers).
* **Shift+click a square** to put the line through that square.
* The line is saved with each build (`mirrorAt` in the build file). Changing the grid size puts it back in the middle.
* The pink line is drawn where the mirror really is, and the row/column tag shows how far you are from it.
* Copies that would land off the edge of the grid are skipped.
