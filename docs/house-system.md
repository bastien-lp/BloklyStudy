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
| `src/lib/house/houseModel.js` | Data model: constants, `readHouse` (migration, and the reset of 2026-12-12: `resetHouse`), `writeHouse` (sanitiser), pure edit operations (add a module, enlarge it, remove it, add a floor or a terrace, restyle, place furniture). No React, no Firestore. |
| `src/lib/house/houseLayout.js` | Geometry: turns a house into world rectangles (modules, slabs, walls, doors, roofs, the garden plot, the Build mode's "+" slots, the world bounds). Pure. |
| `src/lib/house/housePrices.js` | **Every price of the house and garden in one object** (`HOUSE_PRICES`). Tune the economy here. Also the options retired from the toolbars (`REFUNDED_LOOKS`) and their one-time refund (`refundedLookCoins`, §3.4). |
| `src/lib/house/materials.js` | Palettes and the list of options: paints, wallpapers, floors, skirtings, facades, roofs, garden ground (`GROUND_IMAGES`, all painted: lawn, sand, forest floor, pavement, snow, autumn leaves), fences (`FENCE_IMAGES`), paths, horizons (`HORIZON_IMAGES`: a day and a night painting each), garden objects and trees (`GARDEN_LIST`: picture size, height in the scene, glow, hung on the fence; they are sold in the shop, §4.3). |
| `src/lib/house/gardenPlace.js` | Where an object placed outdoors stands in the world (`gardenItemPlace`) and where a drag sets it down (`gardenSpotAt`): anywhere on the ground, in front of the house over its footprint, on the fence for the hung ones, on a terrace or on a flat roof (`roofSurfaces`); the front / back order (`gardenStackZ`, `gardenLayer`, `gardenRestack`: the arrows, and crossing behind the house); `gardenRoam`, how far a pet standing outdoors may wander. Pure. |
| `src/lib/house/outdoor.js` | `outdoorSpec(kind)`: how anything placed outdoors is drawn — a garden object at its garden size, any other shop item at the house's scale (from its picture), hung on the fence when it is a wall item. |
| `src/lib/house/pets.js` | The animation atlases (the three pets, the harvesting panda): cell size, baseline, frames of each pose, walking speed. Pure data. |
| `src/lib/house/furniture.js` | Furniture geometry: one real-world scale (`PX_PER_M`, `drawnHeight`), each object kept inside its room by its visible outline (`furnitureRect`), stacking (`furnitureZ`: windows always at the back of their room, pets always in front, the arrows order each band), new objects; the cache of what each picture looks like. |
| `src/lib/houseCatalog.js` | The shop's catalogue (`SHOP_CATALOG`): aisle, placement, real height, price (from a real-world estimate in euros, `coinsFor`), colour variants, delivery batch; the garden objects (`outdoor: true`) and the pets (`pet`); the ids retired from sale (`RETIRED_PRICES`) and their one-time refund (`retiredRefundCoins`). |
| `scripts/extract-sprites.mjs` | Cuts a generated sprite sheet into one trimmed PNG per object (`public/reserve/deco/`, `garden/`, `fences/`, the pets' still pictures). Its header lists the commands and the cells left out of each batch. |
| `scripts/build-sprite-atlas.mjs` | Turns 4×4 animation sheets into one uniform atlas (every cell the same size, the feet on one baseline): the pets' walk and play sheets, the harvesting panda (`public/reserve/pets/*-sprites.png`). Its header lists the commands. |
| `scripts/key-ground.mjs` | Keys the white paper out of a painted ground (`public/reserve/grounds/*.png`): the blades, grains or leaves of its top edge keep their soft edges. Its header lists the command used for each ground. |
| `scripts/clear-machine-smoke.mjs` | Erases the smoke painted on the fog machine's picture: the fog is alive (`ObjectFx`). |
| `src/lib/house/objectFx.js` | The objects that do something once placed: item id → fog or twinkling lights, and where on the picture. Pure data. |
| `src/lib/seasons.js`, `src/lib/useSeason.js` | The shop's limited-time collections: their dates, which one is open, whether an item is on sale; the hook follows the clock past midnight (§4.3). |
| `src/lib/house/windowPanes.js` | Finds the panes of each window picture (the transparent holes enclosed by its frame) and serves them as masks, so a window opens the wall it hangs on. |
| `src/lib/house/dayLight.js` | The one-hour day / night cycle → sky colours, sun / moon position, night factor. Pure. |
| `src/lib/bambooGarden.js` | The single bamboo: rules, migration of the old groves (refund), cutting, the auto-harvester. Pure. |
| `src/lib/houseVisit.js` | Who may visit, and `loadHouse` (reads the owner's document through `readHouse`, never writes). |
| `src/components/home/HomeView.jsx` | View state of the Réserve's home tab: which place is focused, which edit mode, which sheet, full screen. Composes the scene and the toolbars. |
| `src/components/home/HouseScene.jsx` | The stage: gestures, camera bounds (`boundCam`), and the layers (sky, horizon, house, furniture, lighting, garden). Also used read-only by the visit screen. |
| `src/components/home/useCamera.js` | Camera motion values, `fitRect`, and the flight (a token-guarded requestAnimationFrame loop). |
| `src/components/home/useDayPhase.js` | Reads the cycle every 5 s, in steps (§4.4); `?homeCycle` / `?homeTime` force it for testing. |
| `src/components/home/SkyLayer.jsx` | Sky gradient, sun / moon, stars (its own SVG, the scene's first layer). |
| `src/components/home/Backdrop.jsx` | The painted horizon: the day painting, the night one fading over it as the night falls (HTML images, §4.2). |
| `src/components/home/HouseStructure.jsx` | Shell of the house: slabs, walls, doorways, the garden door, roofs, facade. |
| `src/components/home/RoomModule.jsx` | One room's interior (back wall, wallpaper, floor strip, skirting, depth cues; the wall is cut where a window's panes are). Also used by the shop's preview. |
| `src/components/home/FurnitureLayer.jsx` | The furniture of one room (catalogue images), static or editable, always inside the room. |
| `src/components/home/ObjectFx.jsx` | Draws `objectFx.js` in CSS (transform and opacity only): the fog that keeps pouring out of the machine, the little stars of the disco balls, the firework and the sparklers. |
| `src/components/home/LightingLayer.jsx` | Terrace railings, the night shade and the warm glows (placed lamps, the garden objects that give light on a terrace); `GardenGlows`, the glows of the lights standing on the ground. |
| `src/components/home/HomeGarden.jsx` | The garden plot's fixed decor: the painted ground, two painted trees beside the house, the fence panels, the path, the front lawn. |
| `src/components/home/GardenObjects.jsx` | What stands outdoors: the placed objects (garden objects and any shop item, `outdoor.js`), draggable anywhere in the Decor tab (`gardenPlace.js`), the pets (walking about when not edited), the bamboo and the harvesting panda. Drawn twice: the objects on terraces and flat roofs, then those on the ground. |
| `src/components/home/BambooStalk.jsx` | The bamboo: segment growth, leaves, sway, ripe glow, cut animation. No soil mound under it (removed 2026-12-11). The sway and the glow are CSS on HTML boxes (§4.1, smoothness). |
| `src/components/home/PetSprite.jsx` | A pet bought in the shop, alive: walks to and fro within its room, its terrace or roof, or a stretch of garden, and plays a pose now and then (sit, sleep, stretch…); still under reduced motion. `SpriteFrame` draws one frame of an atlas. |
| `src/components/home/HarvestPanda.jsx` | The red panda that cuts the bamboo: walks in from the scene's right edge, swings its axe (the bamboo falls on the strike), fills its basket and walks back out. Plays for a cut by hand and for the auto-harvest. |
| `src/components/home/CoinFlight.jsx` | `CoinFlight` (coins flying from the bamboo to the coin counter) and `CoinCounter` (the counter that ticks up). |
| `src/components/home/labels.js` | Where a room stands, for the places that still need a text ("Room 2 · Ground floor", "Terrace · First floor"): rooms carry no name since 2026-12-11. Floor names. |
| `src/components/home/BuildToolbar.jsx`, `ArrangeToolbar.jsx`, `DecorToolbar.jsx`, `GardenToolbar.jsx` | The compact toolbar of each edit mode. |
| `src/components/home/OptionRow.jsx` | Shared row of option swatches (owned / locked with price / selected), two-step purchase. |
| `src/components/home/Swatches.jsx` | Small code-drawn previews of each option. |
| `src/components/GardenTab.jsx` | The bamboo panel: the garden toolbar's Bamboo tab (progress, cut, the auto-harvest: on, or a link to the shop that sells it). |
| `src/components/home/HouseWelcome.jsx` | The new house's welcome message, once per account (§5). |
| `src/pages/PageReserve.jsx` | The page: header (title, Home / Shop tabs, coins), the migration transaction (with the one-time refund of retired furniture and the reset), the developer's gift and the welcome message (`relaunch`), cutting (the panda's walk, then the coin flight), the auto-harvest replay. |
| `src/components/HouseVisit.jsx` | Someone else's house, with the same renderer, read-only. |
| `src/components/SeasonAlert.jsx` | The window that announces a collection when the app opens: once per collection, and once more on its last day (§4.3). |
| `src/components/shop/*` | The Bamboutique. At the top, under the keeper, the limited-time collection while one is open (`SeasonShelf`), the auto-harvest offer (`HarvesterOffer`, a quiet card), then the aisles. Its preview draws the room with `RoomModule` (a garden object shows on a plain sky and lawn). A purchase goes to the student's things — a garden object to the shed — and is placed from a room ("Add an object") or from the garden (Decor → Your things); the shop does not ask where. |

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
    ground: 'lawn', fence: 'picket', path: 'none', horizon: 'valley',   // since 2026-12-12 (stones and forest before)
    items: [GardenItem],      // placed garden objects
    stock: { pond: 0, lantern: 0, bench: 0, oak: 0, ... },   // the shed: garden objects bought, not placed (one key per id of GARDEN_ITEMS)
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
GardenItem: { uid, kind, x, y, on?, rot?, scale?, z?, behind? }   // kind: an id of GARDEN_ITEMS, or (since 2026-12-11) any catalogue id
  // rot (0–359) and scale (0.4–2.5): optional, additive (2026-12-11, the handles outdoors);
  // absent = 0 / 1, written only when not the default
  // z (-999..999, since 2026-12-12): its place in the front / back order the arrows set;
  // absent = by depth (a pet in front of the other objects)
  // behind: true (since 2026-12-12, on the ground only): drawn behind the house, seen
  // through its windows; absent = in front of the house
  // on absent: on the ground, x / y in % of the garden plot (may run past 0..100: anywhere in the scene)
  // on: the id of a terrace module: x / y in % of that terrace
  // on: 'roof:<floor>' (since 2026-12-11): on that floor's flat roof, x in % of its width, y unused (100)
```

`on` was added with the owner's approval of an additive change (2026-12-11):
an item without it is where it always was, on the ground. The same day, at
the owner's request, any shop item may stand outdoors and a flat roof holds
objects like a terrace, before any room is built there. A garden object
(`GARDEN_ITEMS`) comes from the shed and goes back to it; any other shop item
is counted as placed (`placedCounts` counts the garden too), so putting it
away returns it to the student's things. Removing a terrace does the same for
what stands on it. A roof that is no longer flat (another roof style, a floor
built over it) leaves its objects drawn on the ground until they are moved.
At most `GARDEN_MAX_ITEMS` (80) objects stand outdoors.

`writeHouse` always writes the whole, sanitised object: unknown ids fall back
to the defaults, numbers are clamped, at most `MAX_FLOORS` floors. Every write
replaces `house` as a whole (`setDoc(..., { merge: true })` replaces arrays and
merges maps, and every map key is always present, so nothing stale survives).

Windows, ceiling lights and stairs were taken out before the house system
shipped (2026-12-10): no account ever stored a `window`, `windowSize` or
`light` style, and `writeHouse` only writes the four groups above.

The kind is no longer chosen nor shown: room naming was removed at the
owner's request (2026-12-11), and `labels.js` describes a room by where it
stands. It stays in the data, written as before. Ids of the four old rooms
are kept so nothing that referenced them breaks.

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

### 2.3 `retiredRefund` (new, 2026-12-11)

```js
retiredRefund: { v: 1, coins, seen }   // the one-time refund of retired furniture (§3.3)
```

Written once, with the coins, in the migration transaction; `seen` turns
true when the student closes its note. Its presence means "already paid".

### 2.4 `relaunch` (new, 2026-12-12)

```js
relaunch: { v: 1, reset?: true, gift?: true, seen?: true }   // the new house's one-time things
```

Each key is written by itself, with a merge, so none erases another:
`reset` by the migration transaction that resets the house (§3.5),
`gift` by the transaction that pays the developer's gift (`RELAUNCH_GIFT`,
1000, in `housePrices.js`), `seen` when the welcome message is closed. A
key's presence means "done". Approved with the reset by the owner.

### 2.5 Untouched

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
     so nobody has less than a new student (who started with the living room
     and the study). Since the reset (§3.5) such a house is reset before it
     is written.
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

### 3.3 Retired furniture: one-time refund (2026-12-11, owner's approval)

`pendingRefund` (`PageReserve.jsx`): a document without `retiredRefund`
whose `purchasedCounts` hold retired ids (`RETIRED_PRICES`) is paid what
those copies cost — the base price, then 25 % more for each extra copy, as
the shop charged (`retiredRefundCoins`, at most 100 copies an id). The coins
and `retiredRefund` are written in the same transaction, so it is paid once;
a document with nothing to refund gets nothing written. `purchasedCounts`
and `placedItems` are not touched. A note in the scene ("Retired objects
refunded", +coins) shows once, after the garden note.

### 3.4 Retired or free looks: one-time refund (2026-12-12, owner's request)

Gravel and meadow, the two grounds drawn in code, were removed from the
toolbar. Their keys (`ground:gravel` 60, `ground:meadow` 80) are listed in
`REFUNDED_LOOKS` (`housePrices.js`). In the migration transaction, the
stored `house.unlocks` (read as stored, `storedUnlocks`) are checked: what
the retired keys cost is added to `coins` and the house is written without
them, in the same write — **no new field**: the key's absence means "paid".
`writeHouse` (`cleanUnlocks`) drops these keys from every house it writes,
so a save racing the refund can never bring one back to be paid twice. A
garden that still names gravel or meadow shows the lawn (`cleanOption`) and
is written with it. The device that made the refund shows a note ("Retired
grounds refunded", +coins) for that visit only (page state `lookRefund`, not
stored). Never reuse these ids.

The same day the valley horizon became the free default (`horizon:valley`,
100, added to `REFUNDED_LOOKS`, renamed from `RETIRED_LOOKS`): who bought it
is paid back by the same transaction, and keeps it, free. The note now reads
"Garden options refunded". A garden already saved keeps its horizon (most
say forest): only a new house, or a missing value, starts on the valley.

### 3.5 Every house reset (2026-12-12, owner's request)

The owner asked for every house to start again from the smallest one, with
a lawn, the valley, no path, and everything placed back among the student's
things. `readHouse` applies `resetHouse` to any document whose
`relaunch.reset` is not true, so the scene, the shop and the visit screen
(`houseVisit.js`) never show the old house, even before the write; the
migration transaction then writes the reset house with `relaunch.reset`.
The reset house: one S living room (`piece`, the new starter house too),
the default facade and roof, ground `lawn`, fence `picket`, path
`none`, horizon `valley`, nothing placed. The furniture of the rooms
needs nothing to return: what is owned (`purchasedCounts`) and placed
nowhere is the student's things. Garden objects placed outdoors go back to
the shed (`garden.stock`). **Kept:** `unlocks` (every option bought,
free to choose again), `purchasedCounts`, the coins, the bamboo and the
auto-harvest. **Not refunded:** rooms, floors, terraces and enlargements;
the developer's gift (1000 coins, claimed at the top of the shop) is offered
to every account instead, once. A welcome message (`HouseWelcome`) says so
the first time the Home tab opens.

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
toolbars), and zoomed out the world stays whole inside it, with at most
`SIDE_PAD` (560 world units) of the drawn margin beside it: the sky and the
ground run 600 units past the world, so the stage's plain background never
shows; wider than that, the world is centred.

**Sharpness.** The world layer gets `will-change: transform` only while the
camera moves (`is-moving`, removed 220 ms after the last move, in
`useCamera`). Kept on for good, the browser keeps the layer rasterised at
the zoom it had when it was promoted, and a room zoomed into afterwards
looks blurred.

**Smoothness (2026-12-12).** Nothing that moves for good may repaint the
scene under it every frame: at rest the world is painted as one surface, so
a repaint redraws everything behind the moving thing (pictures, masks). The
movements that never end are therefore a `transform` or an `opacity` on an
HTML box, which the compositor plays on its own: the bamboo's sway and its
ripe glow (`home.css` `.hs-sway`, `.hs-ripe`), the other species' sway and
fireflies (`GardenScene.jsx`, `gardenScene.css`; they were animations of
SVG groups and circles), the horizon's dusk (§4.2). They keep running while
the camera moves. Pictures are decoded off the main thread
(`decoding="async"`: furniture, garden objects, horizon, shop).

### 4.2 Layers, back to front

1. Sky (`SkyLayer`, its own SVG): gradient, sun or moon, stars. Then the
   horizon (`Backdrop`, HTML images), behind both the house and the garden.
   Since 2026-12-12 every horizon is a **pair of paintings** of one landscape
   on a transparent sky, one by day and one by night
   (`public/reserve/horizons/<id>-day` / `-night`, WebP, the valley in PNG),
   which replaced the landscapes drawn in SVG under the same ids: forest → a
   bamboo forest with a torii and a pagoda (free), hills →
   farmland with a windmill, city → a town, sea → a beach with a lighthouse,
   valley → a countryside with a village (free, the default since
   2026-12-12), snow (new) → snowy mountains and a
   frozen lake. `HORIZON_IMAGES` describes each: the files, the world width
   they cover (2120, the widest scene), the row of the painting that sits on
   the top of the garden's grass (`groundRow`: the painting's own foreground
   is hidden by the ground) and, for the bamboo forest whose canopy touches
   the painting's top, how many rows fade into the sky (`fadeTop`, a CSS
   mask). The painting is anchored on the world's right edge, with mirrored
   copies beside it so a zoomed-out view never shows where it ends; only the
   strip the camera can reach is kept. The night painting's opacity is the
   darkness (`sky.night`): it is only in the page at dusk, at night and at
   dawn, the day one only by day and at dusk and dawn, so a visit downloads
   one painting. Each step of the darkness (every 5 s at dusk) fades in over
   5 s (CSS transition), so the dusk is continuous; no mask, no filter.
   `scripts/prepare-horizons.ps1` (Windows' own codecs) puts the files in
   place: WebP copied as is; a PNG night painting a few pixels wider than its
   day one is cropped to line up (the valley's, by 1 px), colours on 6 bits;
   a 104 px thumbnail of each day painting for the toolbar's swatch
   (`<id>-thumb.png`), so the toolbar never downloads the paintings. Adding
   one: a pair in the script's table, a `horizon(id, ext, groundRow)` line,
   its id in `HORIZONS`, a price and the `homeScene.opt.horizon.<id>` label.
2. Garden decor (`HomeGarden`): ground, two painted trees beside the house
   (a cypress and a poplar from `public/reserve/garden/`), the fence, the path.
   The plot was enlarged on 2026-12-11: 880 world units wide (`GARDEN_W`),
   an object band 150 deep (`GARDEN_DEPTH`), and a garden view
   (`boxes.garden`) 520 tall, so tall things fit above the fence. The Bamboo
   tab frames `boxes.bamboo`, the right end of the garden where the bamboo
   stands and where the panda comes in.
   - **Painted grounds** — lawn, sand, forest floor, pavement, snow, autumn
     leaves — work alike. The lawn is a painted picture (`public/reserve/grounds/lawn.png`,
     described in `GROUND_IMAGES`: its size, the row where the grass becomes
     solid, the colour it ends on). Its blades stand against the horizon at
     the ground line and it runs down over the whole front strip
     (`SOIL_DEPTH`, 140 world units), so there is no block of earth under
     the house. It is laid as mirrored tiles across the world; a plain
     rect in its `bottom` colour continues it below, and the stage's
     background ends on the same colour, so a tall phone screen continues
     the lawn. The pictures were keyed from white paper with
     `scripts/key-ground.mjs` (the command for each in its header; the
     generated sheets are in `assets-src/garden-02-*.png`). Adding one: key
     it, add a `ground(id, height, solidRow, bottom)` line to
     `GROUND_IMAGES` and a `GROUNDS` entry (its tones; the option list is
     the keys of `GROUNDS`), a price and the `homeScene.opt.ground.<id>`
     label.
   - Gravel and meadow, drawn in code, were retired on 2026-12-12 and paid
     back (§3.4). The path is still SVG.
   - **Fences** are painted panels (`public/reserve/fences/`, described in
     `FENCE_IMAGES`: picture size, `step`, the distance between two posts
     in the picture, and the height in the scene). A whole number of panels
     is stretched a little so they fill the garden's width and join on
     their posts.
   - Every picture is darkened at night by a `NIGHT_INK` veil masked by the
     picture's own alpha (no CSS filter). A mask is costly to draw, so the
     ground's covers only its strip of separate blades; the solid ground
     under it gets a plain veil (both with crisp edges, so no seam shows).
   - **Behind the house** (since 2026-12-12): the ground objects sent behind
     it (`behind`, the arrows, §5), drawn like layer 8 but before the house,
     with their night glows: they show through its windows and above its
     roof, and are not pushed in front of it when they overlap it.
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
5. Furniture (`FurnitureLayer`, HTML images). No drop shadow. Each room is
   its own stacking context; the rooms where a pet stands are drawn last, so
   a pet walking through a doorway stays in front of the next room. Within
   a room, three fixed bands (`furnitureZ`): windows at the back, then the
   furniture, then the pets; the front / back arrows order an object within
   its band.
6. Objects standing on a terrace or a flat roof (`GardenObjects`), drawn at
   most `TERRACE_MAX_H` (168) tall, between the terrace floor and its front,
   or on the roof's board between its parapets.
7. Front (`LightingLayer`, no pointer events): terrace railings (in front of
   what stands on the terrace), the night shade, then warm radial glows from
   the lamps placed in the rooms (catalogue items with `glow: true`) and the
   lights on terraces.
8. Objects on the ground, trees, the bamboo and the harvesting panda
   (`GardenObjects`, HTML pictures — `public/reserve/garden/` or the shop's
   pictures —, each with its night veil, a span masked by the same picture),
   stacked by depth (a pet in front of the other objects), unless the
   arrows set an order (`z`, `gardenStackZ`). A garden object stands on its base at its `height` in
   world units; any other shop item at the house's scale (`outdoor.js`), a
   wall item hung on the fence. A pet walks about (`PetSprite`) except in
   the Decor tab, where it is a still picture to drag. They go anywhere in the
   scene; over the house's footprint an object is set down in front of the
   house (its base below the ground line). Objects marked `mount: 'fence'`
   (wall fountain, wall lantern) hang on the fence, halfway up its panels,
   in front of it, when dropped over it; elsewhere they stand on the ground.
9. `GardenGlows`: the glows of the lights on the ground (a `glow` in
   `GARDEN_LIST`: the height on the picture where the flame or bulb is,
   from the top), only at night.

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
the world and in the shop's preview. A shop item placed outdoors keeps the
same scale (`outdoor.js`); garden objects have their garden size.

**Pets** (aisle `pets`, `pet: 'panda' | 'shiba' | 'cat'`): a red panda, a
shiba and a tabby cat. Bought like furniture and placed in a room, on a
terrace or roof, or in the garden; once placed they walk to and fro and play
a pose now and then (`PetSprite`, frames from `pets.js`). Their still
picture is what the shop and the Decor mode show.

**The catalogue** (`houseCatalog.js`, 607 items: five deliveries, the garden
objects, plants and trees, the pets and the limited-time collections). Each item has an aisle (`cat`: furniture, bath,
appliances, fixtures (switches and sockets), lighting, kitchenware, food,
windows, paintings, decor, plants, garden, household, hobbies, music, sport,
pets), a placement (`type`: `sol` floor, `mur` wall, `surface` on a piece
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

**Prices** (2026-12-11, owner's request: closer to real life, and higher, so
the house fills more slowly). Each item carries `eur`, a rough real-world
price, and its price in coins is `coinsFor(eur) = max(10, 6 · eur^0.6)`
rounded to 5: the gaps follow real life, compressed (a mug 20, a bedside
lamp 55, a painting about 125, a fridge 355, a leather sofa 485, a piano
870). Pets have their own price (cat 900, shiba 1000, red panda 1500). Each
extra copy still costs 25 % more.

**Retired furniture.** The first set of pictures (48 ids) and the four photo
frames of the second delivery (`cadreFamille`, `cadrePlage`, `cadreDouble`,
`cadreOvale`), listed with their base price in `RETIRED_PRICES`, were
withdrawn. They are no longer sold and no
longer drawn: `itemById` does not know them, so the room and the night glows
skip them, and room counts use `countDrawn`. Nothing in the student's data is
rewritten: `purchasedCounts` and `placedItems` keep them as history. They
were refunded once, at the prices paid, with the owner's approval (§3.3).
Never reuse a retired id.

**Limited-time collections** (2026-12-21, `lib/seasons.js`). An item with a
`season` (57 so far: 32 for Christmas, 25 for the New Year) is sold only while
its collection is open, the student's own days, both included: Christmas from
21 to 27 December 2026, the New Year from 28 December 2026 to 4 January 2027.
While open, the collection has its own window at the top of the shop; its items
are also found by the search, the aisles and the sort. Outside the dates they
leave the shop, and `buy` refuses one still on screen when midnight passes.
Never remove these items from `SHOP_CATALOG`: the copies students own are
drawn from it all year round. To bring a collection back, change its dates.

**Living objects** (2026-12-21, `objectFx.js`). The fog machine fills its room
with a mist that stays inside its walls (over the furniture, `FOG_Z`; free
outdoors); the disco balls, the firework and the sparklers twinkle. Still under
reduced motion.

### 4.4 Time of day

The scene runs a **one-hour cycle: 30 minutes of day, 30 of night**, on the
clock's minutes (the same sky for everyone, so a visited house looks the same
to its visitor): day from :00 to :30, night from :30 to :00. Dawn and dusk sit
on those two edges, about 2.5 minutes each. `dayLight.js` interpolates between
the key times of the cycle and returns the sky colours, the sun or moon
position and a `night` factor 0..1; `useDayPhase` reads it every 5 seconds
but only hands a new minute on in steps — half a minute while the sky holds
still, every reading within 3.5 minutes of dawn or dusk — so the scene and
its pictures re-render a few times a minute at most, and the transitions
stay smooth. At night every room is dimmed — less when a
lamp lights it, never so much that it cannot be decorated — and the light
comes from the lamps placed in the rooms and the garden's lights.

For testing, `?homeCycle=45` (a minute of the cycle) or `?homeTime=22:30` (a
time of day mapped onto the cycle: 6:00 is dawn, 18:00 dusk) forces the sky.

### 4.5 Motion

The camera flies on a critically damped curve (850 ms, its own
requestAnimationFrame loop; every new flight or gesture takes a new token, so
two flights can never leave a frozen camera); springs for the toolbars; the
bamboo sways with a CSS transform (held, with the ripe glow, while the
camera moves: both repaint their SVG). `prefers-reduced-motion` (through `MotionConfig reducedMotion="user"`
and `useReducedMotion`): the camera jumps, the sway stops, the cut is a
cross-fade.

**The harvest** (2026-12-11). A cut — by hand or by the auto-harvest — is
played by the red panda (`HarvestPanda`, the `harvester-sprites.png`
atlas): it walks in from the scene's right edge, raises its axe, strikes
(the bamboo falls then, and only then do the coins fly to the counter), fills
its basket and walks back out the way it came. The coins are saved at once;
the counter holds them back until the strike. If the panda cannot play (the
page hidden, the garden left), a 15 s guard (`HARVEST_MAX_MS`) releases
them. Under reduced motion there is no panda: the cut is the cross-fade.
Pets walk at a calm pace (CSS background frames and timers, no React render
per frame) and stand still under reduced motion.

---

## 5. Interaction model

| Where | Gestures | Toolbar |
|---|---|---|
| **House** (whole scene) | one finger / mouse drag: pan · pinch / wheel: zoom · tap a room: zoom on it (Decorate) · tap the garden: zoom on it | Build button, recentre |
| **House, Build** | same, plus "+" slots at the end of each floor and above the top floor; tap a room to select it | Rooms (add — also one button per floor —, enlarge, remove in two steps, or why it cannot be removed), Floors (add a floor, add a terrace), Roof (style, colour), Facade |
| **Room, Decorate** | drag a piece of furniture to move it · tap it for its handles (turn, resize) and bubble (front, back, lock, remove) · swipe right or down on empty space: back · tap a neighbouring room: go there | Add an object, open the shop |
| **Room, Arrange** | same navigation | Paint, wallpaper, floor, skirting |
| **Garden, Decorate** | like a room: drag an object anywhere — the garden, in front of the house, onto a terrace or a flat roof —, tap it for its handles (turn, resize; a pet is never turned) and bubble (front, back, take out of the garden), pan and zoom like the whole house | Add an object (the shed's garden objects and trees, then every shop item bought and not placed), open the shop |
| **Garden, Arrange** | swipe: back | Ground, fence, path, horizon |
| **Bamboo** (a tap on the bamboo itself, or its pill) | swipe: back | The bamboo panel: progress, cut, auto-harvest (on, or "In the shop · price") |

**Pets.** A pet (red panda, shiba, cat) is always alive, Decorate included:
it wanders along its whole floor, through the other rooms (outdoors: around
its spot, along its terrace or roof), and only within its own room while
that room is decorated. A tap catches it where it is (that spot is saved);
it stands still while selected or carried. What it does is a weighted mix of
walks (stroll, trot, dash) and short sequences of poses (`pets.js`,
PET_BEHAVIOURS), never the same one twice in a row; each weight is a
[day, night] pair, so by night it mostly naps, and longer. In the shop, the
animals have their own corner under the auto-harvest, alive on a strip of
meadow; unfiltered, they are not on a shelf.

**Terraces.** The objects standing on a terrace are drawn in their own
stacking context (`isolation`), so the glass railing stays in front of
them; at night only the terrace's floor is shaded, and its objects get the
outdoors' night veil.

Every gesture stays within the scene (§4.1). Furniture follows the finger
only within its room; garden objects go anywhere in the scene.

**Full screen.** A button at the end of the top bar shows the house over
the whole screen, without the app's sides and dock (the view is mounted on
`document.body`, z-index 600, under the dialogs), with the coins in its top
bar. It also asks the browser for its full screen (best effort: an iPhone
has none, and the view covers the viewport by itself). The button again,
Escape at the whole-house level, or leaving the browser's full screen ends
it.

**The new house (2026-12-12).** The first time the Home tab opens after
the reset (§3.5), a message in the middle of the screen (`HouseWelcome`,
mounted on `document.body`) says that every house starts again from one
room, what the house can do, that a gift waits in the shop, and that
problems and ideas go to About → Contact us; its contact button opens the
About page on its form (`lib/aboutIntent.js`, category "bug"). Closed
once, it never comes back on that account (`relaunch.seen`). At the top of
the shop, the developer's gift of 1000 coins waits on a card with one
button until it is claimed (`relaunch.gift`).

**Buying furniture.** The shop no longer asks for a room: a purchase goes
to the student's things, with a line saying how many are waiting there, and
is placed from a room (Decorate → Add an object) or outdoors (Garden → Decor
→ Your things). A garden object goes to the shed and can only stand
outdoors. The auto-harvest is bought at the top of the shop, in two taps. The shop's sort, room and
placement filters sit behind one "Refine" button with a count of those in
use; the aisles are one scrolling line.

**Small screens.** Under 520 px the page header puts the title and the coins
on one line and the Home / Shop tabs on the next; under 420 px the modes not
in use show only their icon (each button keeps a 44 px target) and the zoom
buttons give way to the pinch. The dock scrolls when it is taller than 46 % of
the stage, without ever squashing a row; the hint and the garden note wrap
instead of being cut. The bamboo's ready pill is shown in the whole-house view
only (its panel says the same).

**Front / back outdoors** (2026-12-12). The arrows of a garden object's
bubble send it to the front or the back of its layer (`gardenRestack`).
An object on the ground already at the back of the garden goes behind the
house, where only its windows and what rises above the roof show it; the
front arrow from the front of that layer brings it back. On a terrace or a
roof the arrows only reorder. The bamboo's pill (time grown / 240 min)
sits under its foot. In the shop, a round button above the dock
goes back to the top once the storefront has scrolled away.

The visit screen uses `HouseScene` with `readOnly`: pan, zoom, tap a room to
zoom on it, back. No handle, no toolbar, nothing written.

Paid options use a two-step button: the first tap shows "Buy · price", the
second buys and applies. An option bought once is available everywhere.

---

## 6. Economy

### 6.1 Bamboo (approved rebalance)

- One bamboo, `MINUTES_PER_BAMBOO = 240`, `MAX_SLOTS = 1`, 8 segments (one per
  30 min).
- `COINS_PER_MINUTE = 1` (2 until 2026-12-15): a full bamboo pays 240. Cutting is possible at any
  time and pays the minutes banked. No bonus ladder any more.
- Auto-harvest ("Récolte automatique", `purchasedCounts.autoHarvester`, 500
  coins since 2026-12-12, 300 before; sold at the top of the shop): cuts automatically when the bamboo is
  full during a session and pays the minutes; each cut is recorded in
  `bamboo.autoCut` and played by the panda the next time the garden is shown.
- Every account has the same rules (`gardenRules` returns `STANDARD_RULES`):
  the 8-minute test bamboo was removed at the owner's request (2026-12-11).
- The group grove (`src/lib/groupGrove.js`) is a separate system; its jar also
  pays one coin a minute.

### 6.2 Prices (`src/lib/house/housePrices.js`)

One object, `HOUSE_PRICES`, for the house and the garden's options (shop
items are priced in `houseCatalog.js`, §4.3; a full bamboo pays 240). A
price of 0 means free and needs no purchase. These were left as they were
when the shop's prices went up (2026-12-11).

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
| Garden ground: lawn, sand / pavement / forest floor, autumn leaves / snow | 0 / 80 / 90 / 100 / 120 |
| Fences: picket / rail, rope / chain / woven / panel, lattice, bamboo / hedge, arched / slats / iron / modern, gabion / leaf / stone | 0 / 40 / 50 / 60 / 70 / 80 / 90 / 100 / 110 / 120 / 130 |
| Paths: none (the default since 2026-12-12) / stones / gravel / boardwalk | 0 / 0 / 40 / 70 |
| Horizons: valley / forest (bamboo) / hills (farmland) / city / sea / snow | 0 / 0 / 100 / 120 / 140 / 140 |

Paint colours, roof colours and skirting are free. Garden objects and trees
are shop items since 2026-12-11 (aisle `garden`), priced like the rest: a
solar light 30, a birdhouse 55, a bench 185, an oak 280, a baobab 485.

### 6.3 Limits (`houseModel.js`)

`MAX_FLOORS = 3` (ground + 2). A floor holds at most `FLOOR_MAX_UNITS` width
units; an upper floor can never be wider than the floor below it. Terraces
are only on upper floors and always at the right end of their floor.
Outdoors: at most `GARDEN_MAX_ITEMS` (80) objects. The per-kind limits of
the garden objects were dropped when they moved to the shop (2026-12-11):
each extra copy costs 25 % more, like furniture.

### 6.4 Resale: "Panda buys back" (`src/lib/resale.js`, 2026-12-24)

The shop's "Sell" mode (`components/shop/ResaleCounter.jsx`) buys back
stored copies. No new field: a sale moves only `coins` and the copies
(`purchasedCounts.<id>`, or `house.garden.stock.<id>` for shed kinds), in
one Firestore transaction.

- Price: 50 % of the catalogue's base price, rounded down; 75 % for the
  day's wish. Never the price that grows with copies, and always strictly
  below the lowest possible buy price (`dynamicPrice(item, 0)`; the shop has
  no promotions).
- Today's wish: one aisle a day, picked from the date in Europe/Brussels
  (no server, no read), the same for everyone, never the same two days in a
  row, only among aisles that hold sellable items.
- Only owned copies that are not placed. Not sellable: the animals
  (`pet`), anything priced 0 or flagged `resale: false`, retired furniture
  (already refunded), the auto-harvest service.
- Undo for 6 s (`UNDO_MS`): gives the copy back and takes back exactly the
  coins received; refused if they were spent; closed by any other purchase
  or sale.
- Resale coins give no XP and count nowhere else: nothing reads the coin
  balance for XP, quests, rankings or badges.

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
- Retired furniture disappears from rooms; it was refunded once (§3.3).
- Terraces are open-air but still hold furniture; nothing stops a bathtub on a
  terrace. Objects on a terrace or a flat roof are drawn smaller (at most 168
  world units); on a terrace they stand behind its railing.
- At night the shade of a terrace covers its whole box, so the sky above a
  terrace looks a little darker than around it.
- The pets are drawn from 4×4 sheets at half size; a pet in the garden
  wanders at most 190 world units each way from its spot.
- A painted ground ends on a plain colour below the scene: a very tall
  stage shows where its texture stops.
- Full screen on an iPhone covers the page but not Safari's own bars (no
  Fullscreen API for web pages there).
- The day / night cycle is a fixed one-hour loop on the clock's minutes (no
  seasons, no local time): where the time zone is offset by 30 or 45 minutes,
  day starts at that offset instead of on the hour.
- A room without a lamp is only dimmed at night (half of every hour), so it
  stays readable; lamps add warmth rather than being required.
- The horizon paintings are 1493 px wide for 2120 world px, so they soften
  when zoomed in; copies about twice as wide (same framing) would stay sharp.
  At dusk and dawn the day and night paintings are blended: where the two
  differ in outline (a few pixels), the blend shows both for a moment.
- The garden pictures are cut from 4×4 sheets, about 230 px a cell: a tree
  drawn 240–270 world units tall softens when zoomed in on the garden.
- A window's panes are found from its picture; a window drawn with
  half-transparent glass instead of a hole would not open the wall.
- Concurrent edits from two devices: the last write wins (as before).
- Old cached clients that have not reloaded still read `rooms` and the
  version-2 grove; they cannot see the new house until they reload.
