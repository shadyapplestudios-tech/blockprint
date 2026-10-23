# Blockprint 🧱

A bright, layer-by-layer block build planner with a picture library and a live 3D view.
Made by Shady Apple Studio. Version 1.7.

New here? Open **Blockprint Starter Guide.pdf** in this folder for a friendly walk-through.

---

## How to run it

1. Open this folder in File Explorer.
2. Click the address bar at the top, type `cmd`, and press **Enter**. A black Command Prompt window opens, already pointed at this folder.
3. The first time only, type `npm install` and press **Enter**. (It downloads Electron into a `node_modules` folder.)
4. Every time you want to open the app, type `npm start` and press **Enter**.

## How to make a real installer (optional)

Type `npm run dist`. The installer shows up in the new `dist` folder as **Blockprint Setup 1.7.0.exe**.
(Windows may show "Windows protected your PC" because the app isn't signed. Click **More info**, then **Run anyway**.)

---

## Where things are saved

| What | Where |
|---|---|
| Your builds | `Documents\Blockprint\Builds` (one `.json` file per build) |
| Textures and mod palettes | `%APPDATA%\Blockprint` (Blockprint's private settings folder) |

Deleted builds go to the **Recycle Bin**. Textures come from *your own* game files and stay on your computer. They're never put inside builds you export or share.

---

## Block shapes

Blocks come in real shapes: stairs, slabs, fences, fence gates, walls, panes and bars, doors, trapdoors, carpets, ladders, chests, torches, lanterns, campfires, fire, plants, liquids, logs, and Create shafts and cogwheels.

When you pick a block that can turn, a yellow **Placement** box appears under Tools.

* **R** turns it (stairs, doors, logs...). **Shift+R** turns it the other way.
* **T** flips it (bottom slab → top slab → double slab, or upside-down stairs).
* Fences, walls and panes link up with their neighbors by themselves.
* **Stair corners happen by themselves**, just like in Minecraft: when stairs meet at a corner they bend into an inner or outer corner. In the grid the arrow leans toward the corner and a shaded patch shows the high part.
* **Pick a corner yourself:** with stairs selected, the Placement box has a **Corner** choice: Auto, Straight, Outer L/R or Inner L/R (or press **C** to step through them). Use it for end caps and any corner the automatic rule doesn't make.
* **Open and close** doors, trapdoors and fence gates: choose Closed/Open in Placement before you paint (or press **O**), or **Ctrl+click** one that's already placed. Doors swing both halves together.
* Doors are two blocks tall in Minecraft, so put a door on two layers, one above the other.

The **Copy / Paste / New / Clear** buttons for the layer you're on sit next to the layer tabs.

**Little pictures in the grid:** an arrow is stairs (it points uphill), a bar on one edge is a door or ladder, a line through the middle is a slab, a glowing dot is a torch, an X is a plant.

## Finding blocks

* **Click any block in the 📦 Materials list** to build with it again, no searching needed.
* **🧺 Block drawer:** like sorting your pieces into a tray before you build. **Right-click** a block in the list (or in Materials) to put it in the drawer, or use **＋ This block** / **＋ All used**. Click a drawer tile to use it, right-click to take it out. Each build has its own drawer.

* The drop-down picks a tab (⭐ Basics, 🪨 Stone & Brick, 🪵 Wood, 🌿 Nature, 🌈 Colors, 🔥 Lights & Fire, 🏠 Home & Utility, 💎 Metals & Ores, ⚙ Create).
* The search box (**Ctrl+F**) searches every block in every tab.
* **💧 Pick** (or **Alt+click** / **middle-click** a square) grabs that block *and* the way it's turned.

## Minecraft files

**Import** (📥 in the library) reads:

* `.nbt` from a Structure Block
* `.schem` from WorldEdit
* `.litematic` from Litematica
* `.json` Blockprint builds and old MC Build Planner saves

Builds up to 64×64×64 come in. Bigger ones are trimmed to the first 64 in each direction. Blocks Blockprint doesn't know yet go in a 📌 *Imported extras* tab with made-up colors until you add their mod.

**Export → 🌍 Send to a world** is the easy way: pick your world from the list (worlds from the Minecraft Launcher, CurseForge, Modrinth, Prism and GDLauncher show up by themselves, newest first) and Blockprint puts the file in the right folder for you. Can't see your world? Click **Find my world folder…** once and Blockprint remembers it.

**Export → Minecraft structure (.nbt)** saves the file anywhere you like, if you'd rather move it yourself:

1. Put the file in `(your world)\generated\minecraft\structures\`. (It's **generated**, not generations! Minecraft is picky.)
   * Normal launcher: `%APPDATA%\.minecraft\saves\(your world)`
   * CurseForge: `C:\Users\(you)\curseforge\minecraft\Instances\(your pack)\saves\(your world)`
2. In the game, place a Structure Block, set it to **LOAD**, and type `minecraft:(file name)`.
3. Builds bigger than 48 blocks: use `/place template minecraft:(file name)` instead.

Only layers you can see (👁) get exported. Made for Minecraft **1.20.1** (newer versions load it too).

## 🎨 Blocks & Textures

1. **Minecraft textures:** Blockprint finds Minecraft on your PC (normal launcher, CurseForge or Modrinth) and borrows the real block pictures.
2. **Texture pack (optional):** load any texture pack `.zip` and its pictures replace Minecraft's.
3. **Mod blocks:** add mod `.jar` files. Each mod gets its own tab with its real pictures, and even its own custom models (like furniture). Load Minecraft textures *first*.

The **Real textures: ON/OFF** button switches back to plain colors any time.

## 📐 House plans

Click **📐 Plan** (or press **P**) in the planner. A panel opens next to your grid.

* **＋ Attach** adds plans to the build: **PDFs**, **web pages (.html)** or **pictures** (PNG, JPG, WEBP, GIF, SVG). You can attach as many as you like and switch between them with the drop-down.
* PDFs: **🔍− / 🔍+** zoom (or **Ctrl + mouse wheel**), **↔ Fit** fits the width, **◀ ▶** flips pages. Drag with the mouse to slide around a big plan.
* HTML plans work like web pages, buttons and all.
* **⛶** makes the plan fill your screen (Esc to come back). **↗ Open** opens it in its normal program. **🗑** takes it off the build.
* Blockprint keeps its own copy of each plan in `Documents\Blockprint\Plans`, so moving or deleting the original won't break anything.
* Builds with plans show a **📐** badge on their library card.

Tip: if an HTML plan uses pictures saved in separate files next to it, they won't come along. Plans that are all in one file work best.

## The 3D view

Click **🧊 3D View** (or press **3**). Left-drag spins, scroll zooms, right-drag slides. The yellow frame shows the layer you're painting.

* **🏗 Build-up mode:** only shows layers up to the one you're on. Click from Layer 1 upward and watch it go up floor by floor.
* **🔄 Spin:** turns slowly, like a showroom.
* **☀️ Day / 🌙 Night:** at night, torches, lanterns, campfires, lava and glowstone light up your build. Great for finding dark corners where mobs could spawn!
* **📸 Snapshot:** saves a picture of the 3D view.
* **⛶ Full screen:** the 3D view fills your whole monitor. **Esc** brings it back.
* **🚶 Walk** (or press **G**): explore your build in first person, like a game.
  * **W A S D** (or the arrow keys) to move, and the **mouse** to look around
  * **Space** to jump, **Shift** to run, **F** to fly (in fly mode, Space goes up and Shift goes down)
  * Walls stop you, you can climb stairs and slabs, and **doors let you walk through** so you can tour every room
  * You start right outside the front door (the first door on the bottom floor)
  * **Right-click** a door, trapdoor or gate to open or close it
  * **Esc** stops walking

Fire, lava, water, torches and campfires are animated. 🔥

---

## Keyboard shortcuts

| Keys | Does |
|---|---|
| Ctrl + Z / Ctrl + Y | Undo / Redo |
| Ctrl + S | Save right now (it auto-saves anyway) |
| Ctrl + F | Search blocks |
| Ctrl + / Ctrl − / Ctrl 0 | Make the whole app bigger / smaller / normal (great on a big TV) |
| B / F / E / I | Paint / Fill / Erase / Pick |
| R / Shift+R | Turn the block |
| T | Flip top / bottom |
| C | Stair corner (Auto → Straight → Outer L → Outer R → Inner L → Inner R) |
| O | Place doors/trapdoors open or closed |
| Ctrl+click | Open or close a door, trapdoor or gate in the grid |
| PageUp / PageDown (or ] / [) | Go up / down a layer |
| 3 | Show or hide the 3D view |
| P | Show or hide the plan panel |
| G | Walk mode (W A S D, mouse, Space, Shift, F, Esc) |
| Right-click + drag | Erase |
| Alt+click or middle-click | Pick a block from the grid |
| Double-click a layer name | Rename it |

---

## What each file does

| File | What it's for |
|---|---|
| `package.json` | The app's ID card: name, version, and the `npm start` / `npm run dist` commands. |
| `main.js` | The back office. Opens the window and handles files: saving, importing, exporting, textures. |
| `preload.js` | The front desk. Passes safe messages between the screen and the back office. |
| `lib/nbt.js` | Reads and writes NBT, Minecraft's data format. |
| `lib/structures.js` | Understands `.nbt`, `.schem` and `.litematic` builds. |
| `lib/zip.js` | Opens `.jar` and `.zip` files (they're the same thing inside!). |
| `lib/assets.js` | Finds block pictures and shapes inside Minecraft, texture packs and mods. |
| `app/index.html` | The layout of both screens. |
| `app/styles.css` | All the colors, fonts and shapes. Colors are at the very top. |
| `app/blocks.js` | Every block, its shape, and its Minecraft ID. Add new blocks here! |
| `app/textures.js` | Turns loaded textures into pictures the app can show. |
| `app/storage.js` | Saving and loading in one place. |
| `app/app.js` | Everything you click on. |
| `app/plans.js` | The plan viewer for PDFs, web pages and pictures. |
| `app/viewer3d.js` | The 3D view: shapes, textures, animation, night lights. |
| `app/vendor/` | three.js (the free 3D library) and pdf.js (the free PDF reader). |
| `app/fonts/` | Fredoka and Nunito (free fonts). |

Blockprint is a fan-made tool. It is not an official Minecraft product and is not approved by or associated with Mojang or Microsoft.

---

## Roadmap

* ✅ Phase 1: desktop app, picture library, bright look, undo/redo, auto-save
* ✅ 3D view
* ✅ Block shapes and turning, 450+ blocks, block search
* ✅ Minecraft import (.nbt, .schem, .litematic) and .nbt export, grids up to 64×64 with 64 layers
* ✅ Animated fire, lava, water and torches, plus night mode
* ✅ Real Minecraft textures, texture packs, mod block palettes
* ✅ Full screen 3D and first-person walk mode
* ✅ House plan viewer (PDF, HTML, pictures) beside the grid
* ✅ Stair corners and Send to a world
* ✅ Hand-picked stair corners, opening doors, clickable materials, block drawer
* ⬜ Drawing tools: lines, rectangles, circles, mirror mode
* ⬜ Gathering checklist, starter templates, printable plan sheets, sounds
* ⬜ itch.io release (planned for around January 2027 after testing)


---

## What's new in 1.6 (from Starsha's bug notes)

* **Fix it after you place it.** Changes in the Placement box (compass, flip, open/close, corner, lantern) also fix the blocks you just painted. Alt+click any older block to fix that one.
* **Iron bars, doors, trapdoors and ladders** show their see-through spots in 3D instead of black.
* **Doors** placed on one layer now show their top half in 3D, and exports add the missing top half.
* **Lanterns** hang on a chain under beams and fences, or stand on posts (Auto, Standing, Hanging, or press H).
* **Create and other mods:** real machine shapes (Blockprint used to mistake most of them for plain cubes), every direction including up and down, and the moving parts in their resting spot. The ⚙ Create tab has a "Get the real Create blocks" button that finds Create in your modpacks.
* **Blockprint's own pictures:** Cozy Pixels and Toy Blocks, built in, in 🎨 Blocks & Textures.
* **Comfort:** 8 color themes, text up to 200%, grid zoom (＋ − buttons, Ctrl + wheel, + and − keys, Space + drag), counting lines every 4 squares, a middle line, a row/column tag, and Show buttons to hide the side panels. All in 🌈 Look.

## What's new in 1.7 (from Starsha's bug notes, pages 53 to 58)

* **Rails** lie flat and link up like in the game: straight lines, curves, and slopes when the next rail is one layer up. Powered, detector and activator rails stay straight, like in Minecraft. You can also pick a shape by hand.
* **Dirt path and farmland** are one pixel shorter than a full block, like in the game.
* **🌱 Ground layer.** Click 🌱 Ground in the layer bar to add a layer under Layer 1. It takes the place of the grass, so paths and floors sit IN the ground and fences go on top.
* **🪞 Mirror** (in the grid's corner, or press M): left and right, front and back, or all four corners. Stairs and doors turn to match the other side.
* **🎁 Example plans:** three little houses (Hillside Garage Loft, Fieldstone Cabin, Storybook Cottage), each with a house sheet. "Build it myself" gives you empty layers with the sheet open next to the grid.
* **📥 Import house sheets:** a sheet made by Blockprint has the whole build inside, so you can import the .html file.
* **3D snapshots** leave out the yellow layer frame.
* Blockprint now saves the curved rail picture from Minecraft. It reads your game file again by itself the first time you open 1.7.
* New files: **KNOWN-BUGS.md**, and **docs\ITCH-PAGE.md** (a draft of the itch.io page).

## What's new in 1.7.1 (from Starsha's bug notes, pages 59 and 60)

* **🪞 Mirror lines up with your build.** The mirror used to flip across the middle of the grid only, so a build that wasn't centered got copied to the wrong spot. Now you can move the mirror line: **right-click the 🪞 button** to put it down the middle of your build, or **Shift+click a square** to put it there. Each build remembers its own line. The pink line shows where it really is, and the row/column tag tells you how far you are from it.
* **Hillside Garage Loft stairs.** The second stair sat right inside the side door, so you couldn't walk in. The stairs now start with a step in column 11, then climb the right wall and pass OVER the door (the design from page 59). Fixed in the example, its house sheet, and the saved copy in your library.
* New file: **docs\BUG-NOTES.md**, a log of each bug, what caused it, and how it was fixed.
