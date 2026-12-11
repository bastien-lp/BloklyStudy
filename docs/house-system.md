# The home scene: house, garden and bamboo

Reference for the Réserve's **home scene**: one illustrated scene holding the
student's modular house and its garden with a single bamboo. Read this before
changing anything under `src/lib/house/`, `src/components/home/`,
`src/lib/bambooGarden.js` or `src/pages/PageReserve.jsx`.

Keep this file up to date when you change the data model, the migration, the
prices or the interaction model.

---

## 1. Files

| File | Role |
|---|---|
| `src/lib/house/houseModel.js` | Data model: constants, `readHouse` (migration), `writeHouse` (sanitiser), pure edit operations (add a module, enlarge it, remove it, add a floor or a terrace, restyle, place furniture). No React, no Firestore. |
| `src/lib/house/houseLayout.js` | Geometry: turns a house into world rectangles (modules, slabs, walls, doors, roofs, the garden plot, the Build mode's "+" slots, the world bounds). Pure. |
| `src/lib/house/housePrices.js` | **Every price of the house and garden in one object** (`HOUSE_PRICES`). Tune the economy here. |
| `src/lib/house/materials.js` | Palettes and the list of options: paints, wallpapers, floors, skirtings, facades, roofs, garden ground (`GROUND_IMAGES` for the painted lawn), fences (`FENCE_IMAGES`), paths, horizons (`HORIZON_IMAGES` for the painted ones), garden objects and trees (`GARDEN_LIST`: picture size, height in the scene, limit, glow, hung on the fence; `gardenItemSpot` keeps one inside the garden). |
| `src/lib/house/furniture.js` | Furniture geometry: one real-world scale (`PX_PER_M`, `drawnHeight`), each object kept inside its room by its visible outline (`furnitureRect`), stacking, new objects; the cache of what each picture looks like. |
| `src/lib/houseCatalog.js` | The furniture catalogue (`SHOP_CATALOG`): aisle, placement, real height, price, colour variants, delivery batch; the ids retired from sale (`RETIRED_PRICES`). |
| `scripts/extract-sprites.mjs` | Cuts a generated sprite sheet into one trimmed PNG per object (`public/reserve/deco/`, `garden/`, `fences/`). Its header lists the commands and the cells left out of each batch. |
| `scripts/key-ground.mjs` | Keys the white paper out of a painted ground (`public/reserve/grounds/lawn.png`): the grass blades keep their soft edges. |
| `src/lib/house/windowPanes.js` | Finds the panes of each window picture (the transparent holes enclosed by its frame) and serves them as masks, so a window opens the wall it hangs on. |
| `src/lib/house/dayLight.js` | The one-hour day / night cycle → sky colours, sun / moon position, night factor. Pure. |
| `src/lib/bambooGarden.js` | The single bamboo: rules, migration of the old groves (refund), cutting, the auto-harvester. Pure. |
| `src/lib/houseVisit.js` | Who may visit, and `loadHouse` (reads the owner's document through `readHouse`, never writes). |
| `src/components/home/HomeView.jsx` | View state of the Réserve's home tab: which place is focused, which edit mode, which sheet. Composes the scene and the toolbars. |
| `src/components/home/HouseScene.jsx` | The stage: gestures, camera bounds (`boundCam`), and the layers (sky, horizon, house, furniture, lighting, garden). Also used read-only by the visit screen. |
| `src/components/home/useCamera.js` | Camera motion values, `fitRect`, and the flight (a token-guarded requestAnimationFrame loop). |
| `src/components/home/useDayPhase.js` | Reads the cycle every 5 s; `?homeCycle` / `?homeTime` force it for testing. |
| `src/components/home/SkyLayer.jsx` | Sky gradient, sun / moon, stars, horizon backdrop (drawn in SVG, or a painted picture). |
| `src/components/home/HouseStructure.jsx` | Shell of the house: slabs, walls, doorways, the garden door, roofs, facade. |
| `src/components/home/RoomModule.jsx` | One room's interior (back wall, wallpaper, floor strip, skirting, depth cues; the wall is cut where a window's panes are). Also used by the shop's preview. |
| `src/components/home/FurnitureLayer.jsx` | The furniture of one room (catalogue images), static or editable, always inside the room. |
| `src/components/home/LightingLayer.jsx` | Terrace railings, the night shade and the warm glows (placed lamps, the garden objects that give light). |
| `src/components/home/HomeGarden.jsx` | The garden plot's fixed decor: ground (the painted lawn, or gravel / meadow drawn in code), two painted trees beside the house, the fence panels, the path, the front lawn. |
| `src/components/home/GardenObjects.jsx` | What stands in the garden: the placed objects and trees (pictures), draggable in the Decor tab, and the bamboo. |
| `src/components/home/BambooStalk.jsx` | The bamboo: segment growth, leaves, sway, ripe glow, cut animation. |
| `src/components/home/CoinFlight.jsx` | `CoinFlight` (coins flying from the bamboo to the coin counter) and `CoinCounter` (the counter that ticks up). |
| `src/components/home/labels.js` | Room names (numbered when two rooms share a kind) and floor names. |
| `src/components/home/BuildToolbar.jsx`, `ArrangeToolbar.jsx`, `DecorToolbar.jsx`, `GardenToolbar.jsx` | The compact toolbar of each edit mode. |
| `src/components/home/OptionRow.jsx` | Shared row of option swatches (owned / locked with price / selected), two-step purchase. |
| `src/components/home/Swatches.jsx` | Small code-drawn previews of each option. |
| `src/components/GardenTab.jsx` | The bamboo panel: the garden toolbar's Bamboo tab (progress, cut, auto-harvester). |
| `src/pages/PageReserve.jsx` | The page: header (title, Home / Shop tabs, coins), the migration transaction, cutting with its coin flight, the auto-harvester replay. |
| `src/components/HouseVisit.jsx` | Someone else's house, with the same renderer, read-only. |
| `src/components/shop/*` | The Bamboutique (furniture shop). Its preview draws the room with `RoomModule`. |

`src/components/GardenScene.jsx` (the older plant drawings, the coin icon) is
still used by the group grove, the theme editor and the shop; the home scene
reuses its `GardenPlant` for the non-bamboo species.

---

## 2. Data model

Everything lives in `users/{uid}/data/reserve`. All changes are **additive**:
new fields were added, nothing was renamed, the old fields are left in place as
history.

### 2.1 `house` (new)

```js
house: {
  v: 1,
  modules: [Module],          // every room, all floors
  exterior: { facade: 'render', roof: 'mono', roofColor: 'slate' },
  garden: {
    ground: 'lawn', fence: 'picket', path: 'stones', horizon: 'forest',
    items: [GardenItem],      // placed garden objects
    stock: { pond: 0, lantern: 0, bench: 0, oak: 0, ... },   // bought, not placed: one key per id of GARDEN_ITEMS
  },
  unlocks: ['wallpaper:stripes', 'roof:gable', ...],   // options bought once
  migratedFrom: 'rooms',      // only on houses built from the old rooms
}

Module: {
  id: 'piece' | 'bureau' | 'cuisine' | 'salleDeBains' | 'm_<base36>',
  floor: 0 | 1 | 2,           // 0 = ground floor
  order: number,              // left to right inside its floor
  width: 'S' | 'M' | 'L' | 'XL',
  kind: 'living' | 'bedroom' | 'study' | 'kitchen' | 'bathroom' | 'dining'
      | 'workshop' | 'library' | 'music' | 'studio' | 'playroom' | 'hall' | 'terrace',
  terrace: boolean,           // open-air module, upper floors only
  style: {
    paint: 'cream',           // id in PAINTS
    wallpaper: 'none',        // id in WALLPAPERS
    flooring: 'oak',          // id in FLOORINGS
    skirting: 'white',        // id in SKIRTINGS
  },
  placedItems: [PlacedItem],  // same shape as before
}

PlacedItem: { uid, itemId, x, y, rot, scale, z, locked }   // x / y in % of the room
GardenItem: { uid, kind, x, y }   // kind: an id of GARDEN_ITEMS (objects and trees); x / y in % of the garden plot
```

`writeHouse` always writes the whole, sanitised object: unknown ids fall back
to the defaults, numbers are clamped, at most `MAX_FLOORS` floors. Every write
replaces `house` as a whole (`setDoc(..., { merge: true })` replaces arrays and
merges maps, and every map key is always present, so nothing stale survives).

Windows, ceiling lights and stairs were taken out before the house system
shipped (2026-12-10): no account ever stored a `window`, `windowSize` or
`light` style, and `writeHouse` only writes the four groups above.

The kind is a label the student chooses; it changes nothing but the name shown
and the shop's "suits this room" hint. Ids of the four old rooms are kept so
nothing that referenced them breaks.

**Removing a room** (`removeBlock` says why it cannot, `removeModule` does it)
takes the module out of `modules`; its furniture goes back to the student's
inventory by itself (the inventory is `purchasedCounts` minus what is placed),
and nothing is refunded. A room cannot be removed when it is the last room of
the ground floor, when it would leave an upper floor with only a terrace, or
when the floor above would become wider than what is left below. A terrace can
always be removed; removing the only room of the top floor removes the floor.
A removed room never comes back from the old `rooms` fields: the migration
only runs on documents without `house`.

### 2.2 `bamboo` (version 3)

```js
bamboo: {
  v: 3,
  pool: minutes banked (0..capacity),
  slots: 1,                   // kept for old clients, always 1
  by: { [subjectId]: minutes },
  autoCut: { n, coins } | null,   // cuts made by the auto-harvester, not shown yet
}
gardenNote: { v: 3, refund, seen }  // the one-off note about the new garden
```

### 2.3 Untouched

`coins`, `purchasedCounts` (furniture ids and the `autoHarvester` key),
`quests`, `energy`, `studyTime`, `harvested`, `lastStudyDay`. The old house
fields `rooms` and `unlockedRooms` are read once by the migration and **never
written again**; they stay as history.

---

## 3. Migrations (on the fly, once, never destructive)

Both run in **one Firestore transaction** when the Réserve opens
(`migrateReserve` in `PageReserve.jsx`): the transaction re-reads the document
and only writes what is still missing, so two tabs opening at once cannot
migrate twice or refund twice.

### 3.1 House: `rooms` → `house.modules`

`readHouse(reserve)`:

1. A document with `house.v >= 1` is read as is (sanitised).
2. Otherwise a house is built from the old fields:
   - every old room (`ROOMS` in `houseCatalog.js`) that was **unlocked or holds
     furniture** becomes a module with the same id, the matching kind
     (`piece` → living, `bureau` → study, `cuisine` → kitchen, `salleDeBains` →
     bathroom), width `M`, and its `placedItems` copied as they are;
   - `x` / `y` in % of the room are kept as they are, so every object lands on
     the same spot; it is drawn on the new, larger scale and kept inside the
     room (§4.3) without its stored position being rewritten;
   - the living room and the kitchen go on the ground floor first; the ground
     floor holds two rooms, the others go upstairs;
   - a house with a single room gets the starter study (`bureau`, size `S`),
     so nobody has less than a new student (who starts with the living room
     and the study).
3. `migratedFrom: 'rooms'` records where it came from.

Nothing is deleted: `rooms` and `unlockedRooms` stay in the document.

### 3.2 Bamboo: three plots → one bamboo

`readGarden(reserve)`:

- `v: 3` is read as is.
- `v: 2` (the three-plot grove): `slots` becomes 1, the pool is kept **capped
  at 240 min**, and the plots bought are refunded once (2nd plot 200, 3rd plot
  500). The refund and the note are written in the same transaction as the
  conversion (`settleGardenMigration`), so it is paid exactly once.
- no `bamboo` (the very old per-subject pots): the standing minutes are planted
  as before (`legacyPool`), uncapped, as that migration always promised.

`focusBank.js` reads the garden the same way inside its own transaction, so a
session banked before the Réserve was opened migrates (and refunds) the same
way.

---

## 4. Rendering

### 4.1 One world, one camera

The scene is laid out in **world units** (`houseLayout.js`): a module is
`S 240 / M 320 / L 400 / XL 480` wide and 200 high — a height set by the
furniture, so that a chair or a wardrobe at 100 % looks its real size against
the wall. The stage holds two layers:

- the **world layer**, one element transformed by the camera
  (`translate(x, y) scale(k)`, motion values, no React render per frame). It
  holds the SVG layers and the furniture, all positioned in world units, so
  they stay aligned at any zoom; SVG is re-rasterised by the browser, so the
  drawing stays crisp;
- inside the world layer, a **world overlay** of pins (the bamboo's ready cue,
  the Build mode's "+" slots) that keep a constant screen size with
  `scale(var(--inv-k))`; the "+" slots shrink with the scene when it is small
  on screen (32–52 px), so on a phone they never cover the house;
- the **overlay layer**, in screen pixels: the selection handles of a piece of
  furniture (`RoomSelection`), kept out of the transform so its touch targets
  stay ≥ 44 px at any zoom.

**The view never leaves the scene** (`boundCam` in `HouseScene.jsx`): every
pan, pinch, wheel, zoom button and framing is bounded so that, zoomed in, the
world's edges never come inside the visible area (the stage minus the
toolbars), and zoomed out the world stays whole inside it.

### 4.2 Layers, back to front

1. Sky (`SkyLayer`): gradient, sun or moon, stars, the horizon backdrop
   behind both the house and the garden. Forest, hills, city and sea are
   drawn in SVG; valley is a painted picture with a transparent sky
   (`public/reserve/horizons/valley.png`, described in `HORIZON_IMAGES`: its
   pixel size, the world width it covers, the picture row that meets the
   garden's grass and how far its meadow rises above it). The picture is
   anchored on the world's right edge, with a mirrored copy on each side so a
   zoomed-out view never shows where it ends; the sky gradient shows through
   its transparent top. At night it is darkened by a `NIGHT_INK` veil masked
   by the picture's own alpha (no CSS filter), as the SVG horizons are.
   Adding a painted horizon: put the PNG in `public/reserve/horizons/`, add a
   `HORIZON_IMAGES` entry, its id in `HORIZONS`, a price and the
   `homeScene.opt.horizon.<id>` label.
2. Garden decor (`HomeGarden`): ground, two painted trees beside the house
   (a cypress and a poplar from `public/reserve/garden/`), the fence, the path.
   - **The lawn** is a painted picture (`public/reserve/grounds/lawn.png`,
     described in `GROUND_IMAGES`: its size, the row where the grass becomes
     solid, the colour it ends on). Its blades stand against the horizon at
     the ground line and it runs down over the whole front strip
     (`SOIL_DEPTH`, 110 world units), so there is no block of earth under
     the house. It is laid as mirrored tiles across the world; a plain
     rect in its `bottom` colour continues it below, and the stage's
     background ends on the same colour, so a tall phone screen continues
     the lawn. The picture was keyed from white paper with
     `scripts/key-ground.mjs`.
   - Gravel and meadow are still drawn in code: a band, then a gradient
     from the ground's `front` colour to its `deep` one (`GROUNDS`), with a
     lip, tufts (pebbles on gravel) and a few flowers. The path is SVG too.
   - **Fences** are painted panels (`public/reserve/fences/`, described in
     `FENCE_IMAGES`: picture size, `step`, the distance between two posts
     in the picture, and the height in the scene). A whole number of panels
     is stretched a little so they fill the garden's width and join on
     their posts.
   - Every picture is darkened at night by a `NIGHT_INK` veil masked by the
     picture's own alpha, like the painted horizon.
3. Rooms (`RoomModule`, one per module): back wall with paint and wallpaper
   (SVG `pattern`), a soft vertical gradient and ambient occlusion in the
   corners, the floor strip with slight depth, the skirting, a thin
   floor-edge highlight. No ceiling light. **Windows open the wall:** a
   window picture's panes are transparent, and `windowPanes.js` finds them
   (the transparent areas its frame encloses, found by a flood fill from the
   picture's border, grown by 2 px under the frame) and builds a mask from
   them on a canvas, once per picture. The back wall is drawn through an SVG
   luminance mask with a hole wherever a window hangs (placed by
   `furnitureRect`, turned and scaled with it), so the sky, the horizon and
   the garden behind the house show through the glass, by day and by night.
   A window being dragged keeps the wall whole until it is dropped. The
   shop's preview cuts the wall for the window it shows as well.
4. Structure (`HouseStructure`): slabs, inner walls with their doorways, the
   outer walls in the facade material, the garden door, the roofs. No stairs.
5. Garden objects, trees and the bamboo (`GardenObjects`, HTML pictures
   from `public/reserve/garden/`, each with its night veil, a span masked by
   the same picture). Every object stands on its base at its `height` in
   world units; objects marked `mount: 'fence'` (wall fountain, wall
   lantern) hang on the fence, halfway up its panels, in front of it.
6. Furniture (`FurnitureLayer`, HTML images). No drop shadow.
7. Front (`LightingLayer`, no pointer events): terrace railings, the night
   shade, then warm radial glows from the lamps placed in the rooms
   (catalogue items with `glow: true`) and the garden objects that give
   light (a `glow` in `GARDEN_LIST`: the height on the picture where the
   flame or bulb is, from the top).

Static layers are `memo` components keyed on the data they draw; the camera
never re-renders them. There are no CSS filters on large areas: depth comes
from gradients drawn once.

### 4.3 Furniture

Unchanged shape (`x`, `y` in % of the room, `rot`, `scale`, `z`, `locked`).
The renderer is style-agnostic: any image of `SHOP_CATALOG` works. Everything
about where an object is drawn is `furnitureRect` (`lib/house/furniture.js`),
used by the room, the selection handles, the night glows and the shop's
preview alike:

- **One real-world scale.** Every catalogue item has `h`, its real height
  in cm. A room is 2.5 m high, so `PX_PER_M` = the wall's visible height /
  2.5 ≈ 70 world units per metre. The visible part of the picture is drawn
  `drawnHeight(h)` tall × the student's `scale`: true to scale from 50 cm
  up, and a little larger below (×2 at 10 cm) so a mug stays readable. This
  holds whatever the room's width and wherever the object stands: nothing
  grows towards the front.
- **Inside the room.** The picture's visible outline (its non-transparent
  pixels, measured once on a 96 px copy when it loads), turned by `rot`, is
  kept whole inside the room: an object can stand right against a wall or the
  front of the floor, never slip behind one. An object too big for the room
  is shrunk to fit. The stored `x` / `y` are never rewritten for this; a drag
  saves the spot the object is drawn at.
- **No drop shadow** (it made objects look like they floated).

Sizes use container units (`cqw`), so the same component draws the room in
the world and in the shop's preview. Garden objects follow the same rules:
one size, kept inside the garden plot (`gardenItemSpot`).

**The catalogue** (`houseCatalog.js`, 331 items in three deliveries). Each
item has an aisle (`cat`: furniture, bath, appliances, lighting, kitchenware,
food, windows, paintings, decor, plants, household, hobbies), a placement (`type`: `sol` floor, `mur` wall, `surface` on a piece
of furniture, `plafond` hung from the ceiling, which starts at the top of the
room and glows from its shade), `h`, a price, the rooms it suits and its
delivery `batch` (`NEW_BATCH` gets the "new" badge). Items with the same
`group` are colours of one object: the shop shows one tile with colour dots,
and its sheet lets the student switch colour (each colour is still its own
item, owned and priced on its own). The pictures are cut from generated
sprite sheets with `scripts/extract-sprites.mjs`; objects drawn at an angle
(not front-on) and near-duplicates were left out, and a new drawing of an
object already sold in another colour joins it as a colour (desk lamp, oil
diffuser, sewing machine, umbrella). Windows are wall items like a frame;
their panes are left transparent on purpose (cut without `--glaze`) and the
room opens its wall behind them (§4.2). Food is drawn a little from above, as
plates and bowls are everywhere in the shop. Paintings show no photograph of
a person.

**Retired furniture.** The first set of pictures (48 ids) and the four photo
frames of the second delivery (`cadreFamille`, `cadrePlage`, `cadreDouble`,
`cadreOvale`), listed with their base price in `RETIRED_PRICES`, were
withdrawn. They are no longer sold and no
longer drawn: `itemById` does not know them, so the room and the night glows
skip them, and room counts use `countDrawn`. Nothing in the student's data is
rewritten: `purchasedCounts` and `placedItems` keep them as history. A
one-time refund at those prices is possible but writes to accounts, so it
waits for the owner's approval. Never reuse a retired id.

### 4.4 Time of day

The scene runs a **one-hour cycle: 30 minutes of day, 30 of night**, on the
clock's minutes (the same sky for everyone, so a visited house looks the same
to its visitor): day from :00 to :30, night from :30 to :00. Dawn and dusk sit
on those two edges, about 2.5 minutes each. `dayLight.js` interpolates between
the key times of the cycle and returns the sky colours, the sun or moon
position and a `night` factor 0..1; `useDayPhase` reads it every 5 seconds,
so transitions are continuous. At night every room is dimmed — less when a
lamp lights it, never so much that it cannot be decorated — and the light
comes from the lamps placed in the rooms and the garden's lights.

For testing, `?homeCycle=45` (a minute of the cycle) or `?homeTime=22:30` (a
time of day mapped onto the cycle: 6:00 is dawn, 18:00 dusk) forces the sky.

### 4.5 Motion

The camera flies on a critically damped curve (850 ms, its own
requestAnimationFrame loop; every new flight or gesture takes a new token, so
two flights can never leave a frozen camera); springs for the toolbars; the
bamboo sways with a CSS transform. `prefers-reduced-motion` (through `MotionConfig reducedMotion="user"`
and `useReducedMotion`): the camera jumps, the sway stops, the cut is a
cross-fade.

---

## 5. Interaction model

| Where | Gestures | Toolbar |
|---|---|---|
| **House** (whole scene) | one finger / mouse drag: pan · pinch / wheel: zoom · tap a room: zoom on it (Decorate) · tap the garden: zoom on it | Build button, recentre |
| **House, Build** | same, plus "+" slots at the end of each floor and above the top floor; tap a room to select it | Rooms (add — also one button per floor —, enlarge, kind, remove in two steps, or why it cannot be removed), Floors (add a floor, add a terrace), Roof (style, colour), Facade |
| **Room, Decorate** | drag a piece of furniture to move it · tap it for its handles (turn, resize) and bubble (front, back, lock, remove) · swipe right or down on empty space: back · tap a neighbouring room: go there | Add an object, open the shop |
| **Room, Arrange** | same navigation | Room kind, paint, wallpaper, floor, skirting |
| **Garden** | drag a garden object to move it (Decor tab) · swipe: back | Bamboo (progress, cut, auto-harvester) · Decor (objects, trees, ground, fence, path, horizon; objects and trees are a row of tiles, the one selected shows how many are placed, places one from the shed or buys one) |

Every gesture stays within the scene (§4.1). Furniture and garden objects
follow the finger only within their room or the garden.

**Small screens.** Under 520 px the page header puts the title and the coins
on one line and the Home / Shop tabs on the next; under 420 px the modes not
in use show only their icon (each button keeps a 44 px target) and the zoom
buttons give way to the pinch. The dock scrolls when it is taller than 46 % of
the stage, without ever squashing a row; the hint and the garden note wrap
instead of being cut. The bamboo's ready pill is shown in the whole-house view
only (in the garden, the Bamboo tab says the same).

The visit screen uses `HouseScene` with `readOnly`: pan, zoom, tap a room to
zoom on it, back. No handle, no toolbar, nothing written.

Paid options use a two-step button: the first tap shows "Buy · price", the
second buys and applies. An option bought once is available everywhere.

---

## 6. Economy

### 6.1 Bamboo (approved rebalance)

- One bamboo, `MINUTES_PER_BAMBOO = 240`, `MAX_SLOTS = 1`, 8 segments (one per
  30 min).
- `COINS_PER_MINUTE = 2`: a full bamboo pays 480. Cutting is possible at any
  time and pays the minutes banked. No bonus ladder any more.
- Auto-harvester (`purchasedCounts.autoHarvester`): cuts automatically when the
  bamboo is full during a session and pays the minutes; each cut is recorded
  in `bamboo.autoCut` and animated the next time the garden is shown.
- Test accounts (`gardenRules`): an 8-minute bamboo, the harvester at 50 000.
- The group grove (`src/lib/groupGrove.js`) is a separate system and is not
  affected.

### 6.2 Prices (`src/lib/house/housePrices.js`)

One object, `HOUSE_PRICES`, scaled on the existing economy (furniture 10–160
in `houseCatalog.js`, each extra copy 25 % dearer; a full bamboo 480). A price of 0 means free and needs no purchase.

| What | Price |
|---|---|
| New room (size S) | 240 |
| Enlarge to M / L / XL | 120 / 160 / 200 |
| New floor (with its first S room) | 480 |
| Terrace (S, upper floor) | 160 |
| Roof: mono-pitch / flat with parapet / gable | 0 / 120 / 140 |
| Facade: render / light wood / white stone / brick | 0 / 120 / 140 / 120 |
| Wallpapers | 40–80 |
| Floors | 0 (light oak) – 80 |
| Garden ground: lawn / gravel / meadow | 0 / 60 / 80 |
| Fences: picket / rail, rope / chain / woven / panel, lattice, bamboo / hedge, arched / slats / iron / modern, gabion / leaf / stone | 0 / 40 / 50 / 60 / 70 / 80 / 90 / 100 / 110 / 120 / 130 |
| Paths: stones / gravel / boardwalk | 0 / 40 / 70 |
| Horizons: forest / hills / city / sea / valley | 0 / 100 / 120 / 140 / 100 |
| Garden lights: solar light / candle lantern / lamp post / wall lantern | 20 / 30 / 40 / 45 each |
| Garden objects: birdhouse / birdbath / bench / sundial / stone bench / fire pit / wall fountain / arch / pond (lotus bowl) / swing / fountain | 60 / 70 / 80 / 80 / 90 / 100 / 110 / 120 / 140 / 160 / 180 each |
| Trees: cypress, poplar / birch / pine, maple, olive, ginkgo, eucalyptus / oak, palm, chestnut, cedar / willow, cherry / baobab | 160 / 180 / 200 / 220 / 240 / 260 each |

Paint colours, roof colours and skirting are free.

### 6.3 Limits (`houseModel.js`)

`MAX_FLOORS = 3` (ground + 2). A floor holds at most `FLOOR_MAX_UNITS` width
units; an upper floor can never be wider than the floor below it. Terraces
are only on upper floors and always at the right end of their floor. Garden
objects (`limit` in `GARDEN_LIST`, placed and in the shed together): eight
solar lights; six lamp posts and six candle lanterns; four wall lanterns; two
of each bench (wooden and stone), birdbath, wall fountain and birdhouse; two
of each tree; one of every other object.

---

## 7. Extension points (not built)

- **Visitors attracted by garden decor + a collection book.** Add
  `house.garden.visitors: { [visitorId]: firstSeenAt }`; a pure
  `visitorsFor(garden, dayKey)` in a new `lib/house/visitors.js` can pick who
  shows up from the decor (pond → frog, lanterns → moths…). Draw them in
  `HomeGarden.jsx` as an extra layer above the ground; the book is a sheet.
- **Rare, non-buyable items earned by achievements.** Add catalogue entries
  with `price: null` and `source: 'badge:<id>'`; grant them by incrementing
  `purchasedCounts[id]` where the badge is awarded. The shop hides
  `price: null` items; `FurnitureLayer` draws them like any other.
- **Furniture sets.** `set: '<setId>'` on catalogue items, and a
  `SETS` table in `houseCatalog.js`; a room holding a full set can show a
  badge in its title bar.
- **Seasonal items.** `season: { from: 'MM-DD', to: 'MM-DD' }` on catalogue
  entries and garden options; the shop filters by date, owned copies stay.
  `dayLight.js` is the place for seasonal sky tints.
- **Likes on visited houses.** A sub-collection
  `users/{uid}/houseLikes/{visitorUid}` (one doc per visitor, so rules can
  enforce one like each); `HouseVisit.jsx` shows the count and the button.
  Needs a Firestore rules change, published by the owner.

---

## 8. Known limits

- The furniture pictures are generated; their real heights in the catalogue
  are estimates, tuned by eye against the room. An object's hit area is its
  whole picture box, transparent margins included.
- Retired furniture disappears from rooms without a refund until the owner
  approves one (§4.3).
- Terraces are open-air but still hold furniture; nothing stops a bathtub on a
  terrace.
- The day / night cycle is a fixed one-hour loop on the clock's minutes (no
  seasons, no local time): where the time zone is offset by 30 or 45 minutes,
  day starts at that offset instead of on the hour.
- A room without a lamp is only dimmed at night (half of every hour), so it
  stays readable; lamps add warmth rather than being required.
- The valley picture is 1493 px wide for 2120 world px, so it softens when
  zoomed in; a copy about twice as wide (same framing) would stay sharp.
- The garden pictures are cut from 4×4 sheets, about 230 px a cell: a tree
  drawn 240–270 world units tall softens when zoomed in on the garden.
- A window's panes are found from its picture; a window drawn with
  half-transparent glass instead of a hole would not open the wall.
- Concurrent edits from two devices: the last write wins (as before).
- Old cached clients that have not reloaded still read `rooms` and the
  version-2 grove; they cannot see the new house until they reload.
