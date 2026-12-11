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
 * `detail` its tufts, flowers or pebbles.
 */
export const GROUNDS = {
  lawn:   { top: '#8DB36A', front: '#6E9550', deep: '#587E40', detail: '#A6C783' },
  gravel: { top: '#D3C8B5', front: '#B5A891', deep: '#9E907A', detail: '#A3957D' },
  meadow: { top: '#9DB870', front: '#7D9A55', deep: '#668443', detail: '#E8C86A' },
};
export const FENCES = ['picket', 'woven', 'hedge', 'iron', 'none'];
export const PATHS = ['stones', 'gravel', 'boards', 'none'];
export const HORIZONS = ['forest', 'hills', 'city', 'sea', 'valley'];

/**
 * Horizons painted as a picture rather than drawn in code (SkyLayer). The
 * picture holds the landscape only, on a transparent sky, so the scene's own
 * sky, sun, moon and stars stay behind it; at night it sinks into the night
 * blue like the rest of the outdoors.
 *
 * Placement, in world units (lib/house/houseLayout.js): the picture is
 * `worldW` wide whatever the house (one scale for every student), anchored on
 * the scene's right edge — the garden side, where the garden view looks — so
 * a smaller house only crops its left part. Its row `horizonRow` (pixels of
 * the file: where the land meets the far trees) sits `horizonLift` above the
 * top of the garden's grass; what lies lower is hidden by the grass band and
 * the front lawn, drawn in front of it.
 *
 *   src         file in public/ (transparent PNG)
 *   w, h        the file's size in pixels
 *   worldW      drawn width, world units (2120 = the widest possible scene)
 *   horizonRow  row of the file that is the horizon
 *   horizonLift world units between that row and the top of the grass
 */
export const HORIZON_IMAGES = {
  valley: { src: asset('reserve/horizons/valley.png'), w: 1493, h: 640, worldW: 2120, horizonRow: 350, horizonLift: 150 },
};

/** Garden objects and how many of each a garden can hold. */
export const GARDEN_ITEMS = ['lantern', 'bench', 'pond'];
export const GARDEN_ITEM_LIMITS = { lantern: 6, bench: 2, pond: 1 };
/** Drawn size (world units) of each object and its anchor: its base, or its centre for the pond. */
export const GARDEN_ITEM_SIZE = {
  lantern: { w: 40, h: 108, anchor: 'base' },
  bench: { w: 128, h: 60, anchor: 'base' },
  pond: { w: 196, h: 54, anchor: 'centre' },
};

/**
 * Where a garden object is drawn, x / y in % of the object band: its stored
 * spot, moved just enough for the object to stay whole inside the garden
 * (never over the house wall, the scene's edge or the front lawn). Stored
 * spots are not rewritten; the next drag saves the drawn one.
 * @param {{kind: string, x: number, y: number}} item
 * @param {{w: number, h: number}} band  the band, world units
 */
export function gardenItemSpot(item, band) {
  const size = GARDEN_ITEM_SIZE[item.kind] || { w: 0, h: 0, anchor: 'base' };
  const half = Math.min(50, (size.w / 2 / band.w) * 100);
  const low = size.anchor === 'centre' ? 100 - Math.min(50, (size.h / 2 / band.h) * 100) : 100;
  return {
    x: Math.min(100 - half, Math.max(half, item.x)),
    y: Math.min(low, Math.max(0, item.y)),
  };
}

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
  horizon:    { ids: HORIZONS, fallback: 'forest' },
};

/** A value of a group, or its fallback when the stored one is unknown. */
export function cleanOption(group, value) {
  const g = OPTION_GROUPS[group];
  return g.ids.includes(value) ? value : g.fallback;
}
