/**
 * Materials and options of the home scene.
 * --------------------------------------------------------------------------
 * Every customisable look of the house and its garden, as ids (stored in the
 * account, see docs/house-system.md §2.1) mapped to the colours the renderer
 * draws them with. Names are NOT here: they live in the i18n dictionaries
 * under `homeScene.opt.<group>.<id>`. Prices are in ./housePrices.js.
 *
 * An id here is a contract with stored data: never rename one. A value read
 * from an account that is not in its list falls back to the group's default
 * (OPTION_GROUPS[group].fallback).
 *
 * The palette is restrained on purpose: warm creams and bark browns, forest
 * and sage greens, a few muted accents, so any combination a student picks
 * still reads as one illustration.
 */

import { asset } from '../assets';

/** Wall paints. `base` fills the wall, `deep` draws wallpaper motifs and corner shade. */
export const PAINTS = {
  cream:      { base: '#EFE6D6', deep: '#D9CBB2' },
  white:      { base: '#F4F1EA', deep: '#DEDAD0' },
  linen:      { base: '#E6DACA', deep: '#CDBDA6' },
  sand:       { base: '#DCC7A6', deep: '#C2A981' },
  blush:      { base: '#E8CBC0', deep: '#CFA898' },
  terracotta: { base: '#C98D6E', deep: '#AD7053' },
  ochre:      { base: '#DDB772', deep: '#BF9750' },
  sage:       { base: '#BCC9AB', deep: '#9DAD8A' },
  moss:       { base: '#8FA27E', deep: '#748763' },
  mist:       { base: '#CAD7D4', deep: '#A9BCB8' },
  sky:        { base: '#B9CDD9', deep: '#97AFBF' },
  forest:     { base: '#45604D', deep: '#334A3B' },
  ink:        { base: '#3A4560', deep: '#2B3449' },
  charcoal:   { base: '#4D4B48', deep: '#393735' },
};

/** Wallpaper motifs, drawn as SVG patterns over the paint (RoomModule). */
export const WALLPAPERS = ['none', 'stripes', 'dots', 'grid', 'herringbone', 'botanical'];

/** Floors: `base` is the surface, `seam` the joints, `edge` the front edge. */
export const FLOORINGS = {
  oak:         { base: '#D6B88C', seam: '#BC9A6C', edge: '#A9865A' },
  darkWood:    { base: '#73503A', seam: '#5A3C2A', edge: '#4A3122' },
  herringbone: { base: '#CDA472', seam: '#A98051', edge: '#946D42' },
  tiles:       { base: '#E6E0D3', seam: '#C7BEAD', edge: '#B0A693' },
  concrete:    { base: '#BAB7B0', seam: '#A5A29B', edge: '#8F8C86' },
  carpet:      { base: '#A98A7E', seam: '#987A6E', edge: '#7F6358' },
};

/** Skirting boards. */
export const SKIRTINGS = {
  white: '#F3EFE6',
  wood: '#9A7552',
  dark: '#3E3A36',
  none: null,
};

/** Facade materials: the cut outer walls, slabs edges and parapets. */
export const FACADES = {
  render: { base: '#ECE4D7', shade: '#D6CBBA', line: '#C9BCA8' },
  wood:   { base: '#C49B71', shade: '#A57C55', line: '#8E6A47' },
  stone:  { base: '#F1ECE3', shade: '#DCD4C6', line: '#CBC1B0' },
  brick:  { base: '#B4664B', shade: '#97523B', line: '#E2D1BE' },
};

/** Roof shapes and colours. */
export const ROOFS = ['mono', 'flat', 'gable'];
export const ROOF_COLORS = {
  slate:      { base: '#4B5159', edge: '#383D44' },
  charcoal:   { base: '#33363A', edge: '#24272A' },
  terracotta: { base: '#B2593E', edge: '#8E432D' },
  moss:       { base: '#5F7451', edge: '#495A3E' },
  sand:       { base: '#C5AC85', edge: '#A88F68' },
  patina:     { base: '#5F8B80', edge: '#4A6F66' },
};

/** Garden ground, fences, paths and horizon backdrops. */
/**
 * Each ground's tones: `top` the garden band, `front` and `deep` the front
 * lawn below the ground line (from its edge down to the bottom of the scene),
 * `detail` its tufts or pebbles. Every ground is painted (GROUND_IMAGES):
 * the tones are for the swatches drawn around a ground (fences, paths…).
 * Gravel and meadow, the two grounds drawn in code, were retired on
 * 2026-12-12 and paid back (REFUNDED_LOOKS in housePrices.js): a garden that
 * still names one shows the lawn (cleanOption).
 */
export const GROUNDS = {
  lawn:   { top: '#8DB36A', front: '#6E9550', deep: '#587E40', detail: '#A6C783' },
  sand:   { top: '#E6CD98', front: '#DCC08A', deep: '#D4B383', detail: '#B9A06E' },
  forest: { top: '#7F8F45', front: '#5B6631', deep: '#36301D', detail: '#A0B060' },
  street: { top: '#B0AB9D', front: '#6A6D70', deep: '#4D5154', detail: '#8A8D90' },
  snow:   { top: '#E6EEF4', front: '#D2DFE9', deep: '#BACBDA', detail: '#A9BCCB' },
  leaves: { top: '#B06E3A', front: '#7C4A28', deep: '#543620', detail: '#D89A48' },
};

/**
 * The grounds, each one painted picture (HomeGarden). The picture (cut out of its
 * white paper by scripts/key-ground.mjs, which prints `solidRow` and
 * `bottom`) is repeated under the whole scene, every other copy mirrored so
 * the copies meet without a seam. Its row `solidRow` (where the ground
 * stops being separate blades of grass) sits on the top of the garden band
 * and its last row on the bottom of the scene, so the band and the front
 * strip are one ground whose blades stand against the horizon. `bottom`:
 * the colour of its last rows, for the stage under the scene.
 */
const ground = (id, h, solidRow, bottom) => ({ src: asset(`reserve/grounds/${id}.png`), w: 1408, h, solidRow, bottom });
export const GROUND_IMAGES = {
  lawn:   ground('lawn', 580, 54, '#455A37'),
  sand:   ground('sand', 590, 63, '#D4B383'),
  forest: ground('forest', 590, 59, '#36301D'),
  street: ground('street', 580, 53, '#4D5154'),
  snow:   ground('snow', 579, 52, '#BACBDA'),
  leaves: ground('leaves', 579, 49, '#543620'),
};

export const FENCES = [
  'picket', 'woven', 'hedge', 'iron', 'rail', 'rope', 'chain', 'panel', 'lattice',
  'bamboo', 'arched', 'slats', 'modern', 'gabion', 'leaf', 'stone', 'none',
];

/**
 * Each fence is one painted panel (public/reserve/fences/<id>.png, cut by
 * scripts/extract-sprites.mjs from assets-src/garden-01-fences.png) repeated
 * along the garden's back edge (HomeGarden), stretched a little so a whole
 * number of panels fills it.
 *   w, h    the file's size, pixels
 *   step    pixels from one panel to the next: the right post of a panel and
 *           the left post of the next are drawn as one post
 *   height  drawn height, world units
 */
const fence = (id, w, h, step, height) => ({ src: asset(`reserve/fences/${id}.png`), w, h, step, height });
export const FENCE_IMAGES = {
  picket:  fence('picket', 216, 171, 189, 62),
  woven:   fence('woven', 216, 159, 196, 64),
  hedge:   fence('hedge', 216, 142, 195, 64),
  iron:    fence('iron', 221, 172, 196, 66),
  rail:    fence('rail', 221, 155, 173, 56),
  rope:    fence('rope', 218, 134, 187, 52),
  chain:   fence('chain', 212, 164, 193, 66),
  panel:   fence('panel', 222, 167, 190, 70),
  lattice: fence('lattice', 222, 165, 186, 70),
  bamboo:  fence('bamboo', 218, 162, 200, 70),
  arched:  fence('arched', 218, 167, 190, 70),
  slats:   fence('slats', 224, 163, 188, 70),
  modern:  fence('modern', 227, 164, 192, 70),
  gabion:  fence('gabion', 216, 138, 200, 60),
  leaf:    fence('leaf', 227, 155, 192, 66),
  stone:   fence('stone', 228, 152, 171, 66),
};
export const PATHS = ['stones', 'gravel', 'boards', 'none'];
/**
 * The horizons. The ids are stored (`house.garden.horizon`, and `horizon:<id>`
 * in `house.unlocks` once bought): never rename one. Since 2026-12-12 each is
 * a painting, which replaced the landscapes drawn in code under the same id:
 * forest → a bamboo forest, hills → farmland, city → a town, sea → a beach
 * with a lighthouse, valley → a countryside with a village; snow is new.
 * The valley is the default (free, first in the toolbar) since 2026-12-12;
 * the bamboo forest, the default before, stays free.
 */
export const HORIZONS = ['valley', 'forest', 'hills', 'city', 'sea', 'snow'];

/**
 * Each horizon is a pair of paintings of one landscape on a transparent sky
 * (public/reserve/horizons/<id>-day / <id>-night, prepared by
 * scripts/prepare-horizons.ps1), so the scene's own sky, sun, moon and stars
 * stay behind it. Backdrop shows the day painting and fades the night one
 * over it as the night falls (and back at dawn).
 *
 * Placement, in world units (lib/house/houseLayout.js): the painting is
 * `worldW` wide whatever the house (one scale for every student), anchored on
 * the scene's right edge — the garden side, where the garden view looks — so
 * a smaller house only crops its left part. Its row `groundRow` sits on the
 * top of the garden's grass: what lies lower (the painting's own foreground)
 * is hidden by the grass band and the front lawn, drawn in front of it.
 *
 *   day, night  the two files in public/
 *   thumb       a 104 px square of the day painting, for the swatch
 *   w, h        the files' size in pixels
 *   worldW      drawn width, world units (2120 = the widest possible scene)
 *   groundRow   row of the files that sits on the top of the grass
 *   fadeTop     rows at the top that fade into the sky (a landscape cut by
 *               the top of its painting, so its edge never shows)
 */
const horizon = (id, ext, groundRow, fadeTop = 0) => ({
  day: asset(`reserve/horizons/${id}-day.${ext}`),
  night: asset(`reserve/horizons/${id}-night.${ext}`),
  thumb: asset(`reserve/horizons/${id}-thumb.png`),
  w: 1493, h: 640, worldW: 2120, groundRow, fadeTop,
});
export const HORIZON_IMAGES = {
  forest: horizon('forest', 'webp', 435, 140),
  hills:  horizon('hills', 'webp', 390),
  city:   horizon('city', 'webp', 410),
  sea:    horizon('sea', 'webp', 440),
  valley: horizon('valley', 'png', 400),
  snow:   horizon('snow', 'webp', 380),
};

/**
 * Garden objects and trees (GardenObjects): one painted picture each,
 * public/reserve/garden/<id>.png, cut by scripts/extract-sprites.mjs from
 * assets-src/garden-01-objects.png and garden-01-trees.png. The first three
 * ids (lantern, bench, pond) were drawn in code until their pictures came:
 * the stored ids stay. An id once listed here is never removed or renamed —
 * the sanitiser drops the placed objects of a kind it does not know.
 *   w, h    the file's size, pixels
 *   height  drawn height, world units: about 70 a metre for the objects (the
 *           furniture's scale); trees are young ones, so they fit the garden
 *   tree    a tree
 * Since 2026-12-11 they are sold in the shop (houseCatalog.js, aisle
 * 'garden', same ids) with no limit per kind; the copies not placed wait in
 * the garden's shed. Other shop items can stand outdoors too (outdoor.js).
 *   mount   'fence': hangs on the fence, half-way up, while it is within the
 *           fence and behind the ground line (gardenPlace.js); anywhere else,
 *           or with no fence, it stands on the ground like the others
 *   glow    a light: where its light is, as a share of its height from the
 *           top (LightingLayer lights it at night)
 */
const gardenThing = (id, w, h, height, more = {}) => (
  { id, src: asset(`reserve/garden/${id}.png`), w, h, height, ...more }
);
const GARDEN_LIST = [
  gardenThing('lantern', 70, 230, 124, { glow: 0.12 }),
  gardenThing('bench', 214, 138, 62),
  gardenThing('pond', 194, 122, 52),
  gardenThing('benchStone', 216, 119, 56),
  gardenThing('arch', 183, 215, 164),
  gardenThing('swing', 213, 189, 150),
  gardenThing('fountain', 200, 191, 88),
  gardenThing('birdbath', 155, 186, 60),
  gardenThing('wallFountain', 156, 215, 58, { mount: 'fence' }),
  gardenThing('candleLantern', 99, 221, 46, { glow: 0.62 }),
  gardenThing('wallLantern', 130, 196, 38, { glow: 0.62, mount: 'fence' }),
  gardenThing('solarLight', 91, 208, 40, { glow: 0.14 }),
  gardenThing('firePit', 220, 165, 46, { glow: 0.35 }),
  gardenThing('sundial', 126, 211, 62),
  gardenThing('birdhouse', 126, 215, 112),
  gardenThing('oak', 233, 224, 240, { tree: true }),
  gardenThing('birch', 158, 228, 260, { tree: true }),
  gardenThing('pine', 187, 226, 270, { tree: true }),
  gardenThing('willow', 212, 223, 240, { tree: true }),
  gardenThing('maple', 229, 210, 210, { tree: true }),
  gardenThing('olive', 224, 219, 210, { tree: true }),
  gardenThing('cypress', 66, 228, 260, { tree: true }),
  gardenThing('palm', 182, 229, 270, { tree: true }),
  gardenThing('ginkgo', 170, 231, 240, { tree: true }),
  gardenThing('cherry', 240, 219, 230, { tree: true }),
  gardenThing('baobab', 211, 227, 250, { tree: true }),
  gardenThing('chestnut', 214, 227, 250, { tree: true }),
  gardenThing('cedar', 237, 223, 250, { tree: true }),
  gardenThing('eucalyptus', 193, 230, 270, { tree: true }),
  gardenThing('poplar', 82, 231, 270, { tree: true }),
  // deco-05 (2026-12-24): bushes and flower beds
  gardenThing('flowerBush', 185, 155, 63),
  gardenThing('hydrangea', 190, 160, 70),
  gardenThing('boxwood', 168, 154, 56),
  gardenThing('goldenBush', 185, 156, 70),
  gardenThing('flowerBed', 216, 112, 40),
  gardenThing('tulipBed', 226, 120, 42),
  gardenThing('petuniaBed', 209, 105, 34),
  gardenThing('wildflowerBed', 213, 125, 42),
];

/** Every garden object and tree by id (see GARDEN_LIST above). */
export const GARDEN_ITEM_SPECS = Object.fromEntries(GARDEN_LIST.map(s => [s.id, s]));
/** The stored kinds, in the toolbar's order. */
export const GARDEN_ITEMS = GARDEN_LIST.map(s => s.id);
/** Drawn size (world units) of each one; every one stands on its base. */
export const GARDEN_ITEM_SIZE = Object.fromEntries(GARDEN_LIST.map(s => [
  s.id, { w: Math.round((s.height * s.w) / s.h), h: s.height, anchor: 'base' },
]));

/** World units between the fence's foot and the top of the object band (houseLayout: band.y - bandTop - 8); gardenPlace.js hangs objects from it. */
export const FENCE_GAP = 4;

/** Room kinds a student can label a room with (names: homeScene.kind.<id>). */
export const KINDS = [
  'living', 'bedroom', 'study', 'kitchen', 'bathroom', 'dining',
  'library', 'workshop', 'music', 'studio', 'playroom', 'hall',
];

/**
 * Every customisable group: the ids it accepts and the default an unknown
 * value falls back to. Used by the sanitiser (houseModel) and the option rows.
 */
export const OPTION_GROUPS = {
  paint:      { ids: Object.keys(PAINTS), fallback: 'cream' },
  wallpaper:  { ids: WALLPAPERS, fallback: 'none' },
  flooring:   { ids: Object.keys(FLOORINGS), fallback: 'oak' },
  skirting:   { ids: Object.keys(SKIRTINGS), fallback: 'white' },
  facade:     { ids: Object.keys(FACADES), fallback: 'render' },
  roof:       { ids: ROOFS, fallback: 'mono' },
  roofColor:  { ids: Object.keys(ROOF_COLORS), fallback: 'slate' },
  ground:     { ids: Object.keys(GROUNDS), fallback: 'lawn' },
  fence:      { ids: FENCES, fallback: 'picket' },
  path:       { ids: PATHS, fallback: 'stones' },
  horizon:    { ids: HORIZONS, fallback: 'valley' },
};

/** A value of a group, or its fallback when the stored one is unknown. */
export function cleanOption(group, value) {
  const g = OPTION_GROUPS[group];
  return g.ids.includes(value) ? value : g.fallback;
}
