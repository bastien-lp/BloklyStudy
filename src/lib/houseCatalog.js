/**
 * The house: its rooms and everything that can be put in them.
 * --------------------------------------------------------------------------
 * Data only — no React — so the Réserve (where a student furnishes their own
 * house), its shop and the visit screen (where they look at someone else's)
 * read the same catalogue.
 *
 * Item ids are stored in the accounts (`purchasedCounts`, `placedItems`), so an
 * id here is a contract: rename one and existing houses lose the furniture.
 * Names are NOT here: they live in the i18n dictionaries under
 * `shopItems.<id>`, the aisle labels under `shopCats.<cat>` and the names of
 * the variant groups under `shopGroups.<group>`.
 *
 * Item fields:
 *   id     stored id (never renamed, never reused — see RETIRED_PRICES)
 *   image  sprite in public/reserve/deco/ (cut by scripts/extract-sprites.mjs)
 *   cat    aisle id, one of SHOP_CATEGORIES
 *   price  base price in coins (see dynamicPrice for the price actually paid)
 *   type   where it goes: 'sol' (floor), 'mur' (wall), 'surface' (on
 *          furniture), 'plafond' (hangs from the ceiling)
 *   h      its real height in centimetres, all of the picture (a pendant's
 *          cord included): the house draws every object at one scale from it
 *          (lib/house/furniture.js), so a mug, a counter and a fridge keep
 *          their proportions
 *   rooms  room KINDS it suits best (lib/house/materials.js KINDS), for the
 *          shop's room filter only; omitted = fits anywhere. Any item can
 *          still go in any room.
 *   glow   true for a light source: it glows at night in the home scene
 *   group  the same object in another colour: the shop shows one shelf spot
 *          per group, and its colours as a choice in the item's sheet. Each
 *          colour stays its own item (own id, own copies).
 *   swatch the colour shown for that choice
 *   batch  the delivery it came with; NEW_BATCH gets a "new" badge
 *
 * ROOMS are the four fixed rooms of the old house. The modular house
 * (lib/house/houseModel.js) migrates them into modules with the same ids and
 * the `kind` given here; the pictures and unlock costs stay for history and
 * for the landing page's showcase. See docs/house-system.md §3.1.
 */

import { asset } from './assets';

export const ROOMS = [
  { id: 'piece',        kind: 'living',   image: asset('reserve/rooms/piece.jpg'),        unlockXp: 0,    unlockCoins: 0   },
  { id: 'bureau',       kind: 'study',    image: asset('reserve/rooms/bureau.jpg'),       unlockXp: 500,  unlockCoins: 150 },
  { id: 'cuisine',      kind: 'kitchen',  image: asset('reserve/rooms/cuisine.jpg'),      unlockXp: 1500, unlockCoins: 300 },
  { id: 'salleDeBains', kind: 'bathroom', image: asset('reserve/rooms/salleDeBains.jpg'), unlockXp: 3000, unlockCoins: 500 },
];

/** The room kinds the shop's "suits" hints use, in the order its filter lists them. */
export const HINT_KINDS = ['living', 'bedroom', 'study', 'kitchen', 'bathroom'];

/** The shop's aisles, in the order they are shown. Labels: `shopCats.<id>`. */
export const SHOP_CATEGORIES = ['furniture', 'appliances', 'lighting', 'kitchenware', 'paintings', 'decor', 'plants', 'hobbies'];

/** Where an item goes, in the order the shop's filter shows them. */
export const PLACEMENTS = ['sol', 'mur', 'surface', 'plafond'];

/** The delivery currently shown as new in the shop. Bump it with the next batch. */
export const NEW_BATCH = 'deco-02';

const D = asset('reserve/deco/');

// Room kinds, short, for the `rooms` hints below.
const LIVING = 'living', BEDROOM = 'bedroom', STUDY = 'study', KITCHEN = 'kitchen', BATH = 'bathroom';

/** One catalogue entry; the picture is named after the id. */
const item = (id, cat, type, h, price, more = {}) => ({ id, image: `${D}${id}.png`, cat, type, h, price, ...more });
const B2 = { batch: 'deco-02' };

export const SHOP_CATALOG = [
  // ── Batch deco-01 (assets-src/deco-batch-01.png).
  item('ordinateur',     'hobbies',   'surface', 22,  120, { rooms: [STUDY], batch: 'deco-01' }),
  item('sacADos',        'decor',     'sol',     45,  50,  { rooms: [STUDY, LIVING], batch: 'deco-01' }),
  item('guitare',        'hobbies',   'sol',     100, 95,  { rooms: [LIVING], batch: 'deco-01' }),
  item('arrosoir',       'plants',    'sol',     35,  40,  { batch: 'deco-01' }),
  item('miroirSurPied',  'decor',     'sol',     160, 85,  { rooms: [BEDROOM, LIVING, BATH], batch: 'deco-01' }),
  item('appareilPhoto',  'hobbies',   'surface', 10,  75,  { rooms: [STUDY, LIVING], batch: 'deco-01' }),
  item('livresBougie',   'decor',     'surface', 25,  40,  { rooms: [LIVING, STUDY], batch: 'deco-01', glow: true }),
  item('velo',           'hobbies',   'sol',     100, 140, { rooms: [LIVING], batch: 'deco-01' }),
  item('machineACoudre', 'hobbies',   'surface', 32,  100, { rooms: [STUDY], batch: 'deco-01' }),
  item('bottes',         'decor',     'sol',     28,  45,  { rooms: [LIVING], batch: 'deco-01' }),
  item('parapluie',      'decor',     'sol',     90,  40,  { rooms: [LIVING], batch: 'deco-01' }),
  item('theiere',        'kitchenware', 'surface', 20, 40, { rooms: [KITCHEN], batch: 'deco-01' }),
  item('panierOsier',    'decor',     'sol',     45,  50,  { rooms: [LIVING, BATH], batch: 'deco-01' }),
  item('lampeBureau',    'lighting',  'surface', 45,  60,  { rooms: [STUDY], batch: 'deco-01', glow: true }),

  // ── Batch deco-02 (assets-src/deco-batch-02-*.png): ceiling lights.
  item('lustreGlobes',       'lighting', 'plafond', 75, 110, { glow: true, ...B2 }),
  item('suspensionDome',     'lighting', 'plafond', 80, 60,  { glow: true, ...B2 }),
  item('lustreSpoutnik',     'lighting', 'plafond', 80, 120, { glow: true, ...B2 }),
  item('lanternePapier',     'lighting', 'plafond', 75, 55,  { glow: true, ...B2 }),
  item('suspensionCage',     'lighting', 'plafond', 75, 60,  { glow: true, ...B2 }),
  item('suspensionLineaire', 'lighting', 'plafond', 85, 100, { glow: true, rooms: [KITCHEN, LIVING], ...B2 }),
  item('lustreCristal',      'lighting', 'plafond', 70, 140, { glow: true, rooms: [LIVING, BEDROOM], ...B2 }),
  item('suspensionCloche',   'lighting', 'plafond', 70, 65,  { glow: true, ...B2 }),
  item('plafonnierGlobes',   'lighting', 'plafond', 45, 80,  { glow: true, ...B2 }),
  item('suspensionSauge',    'lighting', 'plafond', 60, 70,  { glow: true, rooms: [KITCHEN, LIVING], ...B2 }),
  item('grappeVerre',        'lighting', 'plafond', 80, 90,  { glow: true, ...B2 }),
  item('suspensionOrigami',  'lighting', 'plafond', 75, 65,  { glow: true, ...B2 }),
  item('plafonnierBranches', 'lighting', 'plafond', 50, 95,  { glow: true, ...B2 }),
  item('lampeAnneau',        'lighting', 'sol',     150, 90, { glow: true, rooms: [LIVING, BEDROOM], ...B2 }),

  // Kitchen and laundry furniture (a base cabinet is 90 cm with its worktop).
  item('caissonTiroirs',       'furniture', 'sol', 90,  80,  { rooms: [KITCHEN], ...B2 }),
  item('caissonSauge',         'furniture', 'sol', 90,  80,  { rooms: [KITCHEN], ...B2 }),
  item('meubleCuisson',        'furniture', 'sol', 90,  130, { rooms: [KITCHEN], ...B2 }),
  item('meubleEvierMarine',    'furniture', 'sol', 117, 120, { rooms: [KITCHEN, BATH], group: 'meubleEvier', swatch: '#2F4466', ...B2 }),
  item('meubleEvierSauge',     'furniture', 'sol', 112, 120, { rooms: [KITCHEN, BATH], group: 'meubleEvier', swatch: '#9DB79A', ...B2 }),
  item('evierTimbre',          'furniture', 'sol', 115, 120, { rooms: [KITCHEN, BATH], ...B2 }),
  item('ilotSauge',            'furniture', 'sol', 92,  110, { rooms: [KITCHEN], ...B2 }),
  item('ilotMarine',           'furniture', 'sol', 90,  100, { rooms: [KITCHEN], ...B2 }),
  item('meubleHautVitre',      'furniture', 'mur', 75,  90,  { rooms: [KITCHEN, LIVING], ...B2 }),
  item('meubleHautCreme',      'furniture', 'mur', 75,  75,  { rooms: [KITCHEN], ...B2 }),
  item('meubleHautCannele',    'furniture', 'mur', 40,  70,  { rooms: [KITCHEN], ...B2 }),
  item('etagereMetal',         'furniture', 'mur', 80,  60,  { rooms: [KITCHEN, LIVING, STUDY], ...B2 }),
  item('armoireSauge',         'furniture', 'sol', 200, 130, { rooms: [KITCHEN, BEDROOM], ...B2 }),
  item('armoirePersiennes',    'furniture', 'sol', 190, 120, { rooms: [BEDROOM, BATH], ...B2 }),
  item('buffetNoyer',          'furniture', 'sol', 200, 120, { rooms: [LIVING, KITCHEN, STUDY], ...B2 }),
  item('vaisselierTerracotta', 'furniture', 'sol', 190, 130, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('buffetTerracotta',     'furniture', 'sol', 80,  110, { rooms: [LIVING, KITCHEN], ...B2 }),
  item('etagereBlanche',       'furniture', 'sol', 180, 70,  { rooms: [KITCHEN, STUDY, LIVING], ...B2 }),
  item('etagerePaniers',       'furniture', 'sol', 180, 90,  { rooms: [BATH, BEDROOM, LIVING], ...B2 }),
  item('meubleLinge',          'furniture', 'sol', 90,  90,  { rooms: [BATH, BEDROOM], ...B2 }),

  // Appliances.
  item('refrigerateur',           'appliances', 'sol',     180, 150, { rooms: [KITCHEN], ...B2 }),
  item('colonneFour',             'appliances', 'sol',     210, 140, { rooms: [KITCHEN], ...B2 }),
  item('laveLingeCreme',          'appliances', 'sol',     85,  120, { rooms: [BATH, KITCHEN], group: 'laveLinge', swatch: '#EFE6D2', ...B2 }),
  item('laveLingeSauge',          'appliances', 'sol',     85,  120, { rooms: [BATH, KITCHEN], group: 'laveLinge', swatch: '#8FA98A', ...B2 }),
  item('colonneLavageTerracotta', 'appliances', 'sol',     175, 160, { rooms: [BATH, KITCHEN], group: 'colonneLavage', swatch: '#C0634A', ...B2 }),
  item('colonneLavageMarine',     'appliances', 'sol',     175, 160, { rooms: [BATH, KITCHEN], group: 'colonneLavage', swatch: '#2F4466', ...B2 }),
  item('machineCafe',             'appliances', 'surface', 40,  100, { rooms: [KITCHEN], ...B2 }),
  item('friteuseAir',             'appliances', 'surface', 33,  70,  { rooms: [KITCHEN], ...B2 }),
  item('bouilloire',              'appliances', 'surface', 28,  45,  { rooms: [KITCHEN], ...B2 }),
  item('extracteurJus',           'appliances', 'surface', 45,  60,  { rooms: [KITCHEN], ...B2 }),
  item('ecran',                   'appliances', 'surface', 45,  130, { rooms: [STUDY], ...B2 }),
  item('enceinte',                'appliances', 'surface', 17,  70,  { rooms: [LIVING, BEDROOM, STUDY], ...B2 }),
  item('videoprojecteur',         'appliances', 'surface', 11,  90,  { rooms: [LIVING], ...B2 }),
  item('stationMeteo',            'appliances', 'surface', 18,  40,  { rooms: [LIVING, KITCHEN], ...B2 }),
  item('diffuseur',               'appliances', 'surface', 18,  35,  { rooms: [BEDROOM, LIVING, BATH], ...B2 }),
  item('thermostat',              'appliances', 'mur',     10,  40,  B2),
  item('ventilateur',             'appliances', 'sol',     60,  70,  { rooms: [BEDROOM, STUDY, LIVING], ...B2 }),
  item('purificateur',            'appliances', 'sol',     65,  80,  { rooms: [BEDROOM, LIVING], ...B2 }),
  item('deshumidificateur',       'appliances', 'sol',     60,  75,  { rooms: [BATH, BEDROOM], ...B2 }),

  // Kitchenware, on a worktop or a table.
  item('corbeilleFruits',   'kitchenware', 'surface', 22, 30, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('verres',            'kitchenware', 'surface', 20, 20, { rooms: [KITCHEN], ...B2 }),
  item('theiereTerracotta', 'kitchenware', 'surface', 22, 40, { rooms: [KITCHEN], ...B2 }),
  item('tasse',             'kitchenware', 'surface', 10, 10, { rooms: [KITCHEN, STUDY, LIVING], ...B2 }),
  item('potUstensiles',     'kitchenware', 'surface', 32, 25, { rooms: [KITCHEN], ...B2 }),
  item('huileVinaigre',     'kitchenware', 'surface', 28, 20, { rooms: [KITCHEN], ...B2 }),
  item('moulins',           'kitchenware', 'surface', 20, 20, { rooms: [KITCHEN], ...B2 }),
  item('passoire',          'kitchenware', 'surface', 13, 20, { rooms: [KITCHEN], ...B2 }),
  item('pileAssiettes',     'kitchenware', 'surface', 9,  25, { rooms: [KITCHEN], ...B2 }),
  item('mortier',           'kitchenware', 'surface', 15, 25, { rooms: [KITCHEN], ...B2 }),
  item('bocalPates',        'kitchenware', 'surface', 24, 15, { rooms: [KITCHEN], ...B2 }),
  item('cafetiere',         'kitchenware', 'surface', 22, 30, { rooms: [KITCHEN], ...B2 }),
  item('panierPain',        'kitchenware', 'surface', 16, 25, { rooms: [KITCHEN], ...B2 }),
  item('saladiers',         'kitchenware', 'surface', 16, 25, { rooms: [KITCHEN], ...B2 }),

  // On the walls.
  item('cadreFamille',     'paintings', 'mur', 40,  40, B2),
  item('cadrePlage',       'paintings', 'mur', 35,  40, B2),
  item('cadreDouble',      'paintings', 'mur', 38,  55, B2),
  item('cadreOvale',       'paintings', 'mur', 35,  45, B2),
  item('horlogeBois',      'decor',     'mur', 30,  45, { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#C89A5E', ...B2 }),
  item('horlogeSauge',     'decor',     'mur', 30,  45, { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#8FA98A', ...B2 }),
  item('horlogeRomaine',   'decor',     'mur', 45,  60, { rooms: [LIVING, STUDY], ...B2 }),
  item('horlogeArche',     'decor',     'mur', 32,  50, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('rideauxEmbrasses', 'decor',     'mur', 200, 60, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E8DCC4', ...B2 }),
  item('rideauxRoses',     'decor',     'mur', 200, 60, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E3A391', ...B2 }),
  item('rideauxSauge',     'decor',     'mur', 200, 60, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#7E9C7A', ...B2 }),
  item('storeBateau',      'decor',     'mur', 110, 55, { rooms: [KITCHEN, BEDROOM, LIVING], ...B2 }),
];
export const itemById = id => SHOP_CATALOG.find(i => i.id === id);

/**
 * How many of these placed objects the scene draws: an id the catalogue no
 * longer has (RETIRED_PRICES) stays in the data but is not drawn, nor counted.
 */
export const countDrawn = placedItems => (placedItems || []).filter(p => itemById(p?.itemId)).length;

/** Every colour of an item's group, in catalogue order (the item alone when it has none). */
export const variantsOf = item => (item.group ? SHOP_CATALOG.filter(i => i.group === item.group) : [item]);

/** True for an item of the delivery currently shown as new. */
export const isNewItem = item => item.batch === NEW_BATCH;

/** True when the item is suggested for that room kind (an item without hints fits anywhere). */
export const suitsRoom = (item, kind) => !item.rooms || item.rooms.includes(kind);

// Dynamic price: +25 % per copy already owned (local supply and demand), so
// the more of one item a student hoards, the dearer the next one.
export const PRICE_STEP = 0.25;
export function dynamicPrice(item, owned = 0) {
  return Math.round(item.price * (1 + owned * PRICE_STEP));
}

// ── The first furniture, retired ───────────────────────────────────────────

/**
 * The first furniture of the shop, taken out of it for a new collection:
 * id → its base price. These ids are no longer sold or drawn (the scene skips
 * an id it does not know), and must never be reused for a new item: accounts
 * still hold them, untouched, in `purchasedCounts` and `placedItems`. The
 * prices are kept for a refund, should one be decided (docs/house-system.md
 * §6.4); nothing is refunded or rewritten today.
 */
export const RETIRED_PRICES = {
  armoire: 120, bureau: 110, cadre: 40, chaise: 60, commode: 100, gardeRobe: 130, globe: 55,
  hautVent: 90, lit: 140, livres: 45, meubleTV: 95, plante: 40, siege: 70, table: 85,
  tablebasse: 75, tabouret: 50, vase: 35, baignoire: 130, escabot: 45, etagere: 80, evier: 100,
  meuble: 70, miroire: 60, portePapier: 25, porteServiette: 30, poubelle: 20, toilette: 90,
  '3sf': 150, bougieEtagere: 30, cadre1: 45, cadre2: 40, cadre3: 40, coussins: 35, couverture: 30,
  ensembleCadre: 70, epices: 25, etagere2: 75, fleurs: 40, horlogeAncienne: 80, lampe: 55,
  miroire2: 90, petitLivre: 20, plante2: 45, planteHaute: 60, porteMenteau: 50, savon: 10,
  tapisenroule: 40, verre: 10,
};

// ── Size and spot of an object in a room ───────────────────────────────────

/*
 * An object's size and how it is kept inside its room are the home scene's
 * (lib/house/furniture.js, furnitureRect): one scale for the whole room, from
 * the item's real height.
 */

/**
 * Where a new object of this kind first appears (% of the room): high on the
 * back wall, hanging from the ceiling, or on the floor near the front (kept
 * inside the room when drawn). The shop's preview, its "place it now" and the
 * room's "add an object" use the same spot, so what was seen is what is placed.
 */
export function defaultSpot(item) {
  if (item.type === 'mur') return { x: 24, y: 38 };
  if (item.type === 'plafond') return { x: 50, y: 0 };
  if (item.type === 'surface') return { x: 64, y: 80 };
  return { x: 50, y: 82 };
}
