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
 *   eur    what the real thing costs new, in euros (a mid-range estimate);
 *          the price in coins comes from it (coinsFor), so a sofa costs
 *          what a sofa should next to a mug — revised 2026-12-11, prices
 *          used to be set by hand and were too close to one another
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
 *   season the limited-time collection it belongs to: sold only while that
 *          collection is open (lib/seasons.js), at the top of the shop; the
 *          copies bought stay the student's for good. NEVER remove such an
 *          item once it was on sale, or those copies would vanish.
 *   outdoor  a garden object or tree (aisle 'garden'): placed outdoors only,
 *          drawn at its garden size (lib/house/materials.js GARDEN_ITEM_SPECS,
 *          same id), and its copies are kept in the garden's shed
 *          (`house.garden.stock`), as they were before the shop sold them
 *   pet    an animal (aisle 'pets'): which animated sprite it is
 *          (lib/house/pets.js); `image` is its still picture
 *
 * Every other item can be placed indoors AND outdoors (the garden, a
 * terrace, a flat roof): see lib/house/outdoor.js.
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
export const SHOP_CATEGORIES = [
  'furniture', 'bath', 'appliances', 'fixtures', 'lighting', 'kitchenware', 'food',
  'windows', 'paintings', 'decor', 'plants', 'garden', 'household', 'hobbies',
  'music', 'sport', 'pets',
];

/** Where an item goes, in the order the shop's filter shows them. */
export const PLACEMENTS = ['sol', 'mur', 'surface', 'plafond'];

/** The delivery currently shown as new in the shop. Bump it with the next batch. */
export const NEW_BATCH = 'deco-05';

const D = asset('reserve/deco/');

// Room kinds, short, for the `rooms` hints below.
const LIVING = 'living', BEDROOM = 'bedroom', STUDY = 'study', KITCHEN = 'kitchen', BATH = 'bathroom';

/**
 * Coins for a real price in euros. Compressed (a 1 000 € sofa is not 120
 * mugs: it costs about 18 of them) and rounded to 5; a full bamboo pays 480
 * coins, so a sofa is most of one, a mug a few minutes of focus.
 *   8 € → 20 · 40 € → 55 · 100 € → 95 · 300 € → 185 · 1 000 € → 380
 */
export const coinsFor = eur => Math.max(10, Math.round((6 * eur ** 0.6) / 5) * 5);

/** One catalogue entry; the picture is named after the id, the price comes from the euros. */
const item = (id, cat, type, h, eur, more = {}) => (
  { id, image: `${D}${id}.png`, cat, type, h, eur, price: coinsFor(eur), ...more }
);
const B2 = { batch: 'deco-02' };
const B3 = { batch: 'deco-03' };
const B4 = { batch: 'deco-04' };
const B5 = { batch: 'deco-05' };
const XMAS = { season: 'christmas', batch: 'season-01' };
const NEW_YEAR = { season: 'newYear', batch: 'season-01' };

/**
 * A garden object or tree, sold here since 2026-12-11 (it used to be bought
 * from the garden's toolbar). Same ids as the garden's (materials.js), its
 * own picture, outdoors only; `h` is its garden height in cm, for the shelf.
 */
const outdoor = (id, h, eur, more = {}) => item(id, 'garden', 'sol', h, eur, {
  image: asset(`reserve/garden/${id}.png`), outdoor: true, rooms: [], batch: 'garden-01', ...more,
});

/** An animal: its still picture, its own price (they are the shop's rarest things). */
const pet = (id, h, price, sprite) => item(id, 'pets', 'sol', h, 0, {
  image: asset(`reserve/pets/${id}.png`), price, pet: sprite, ...B4,
});

export const SHOP_CATALOG = [
  // ── Batch deco-01 (assets-src/deco-batch-01.png).
  item('ordinateur',     'hobbies',   'surface', 22,  900, { rooms: [STUDY], batch: 'deco-01' }),
  item('sacADos',        'decor',     'sol',     45,  50,  { rooms: [STUDY, LIVING], batch: 'deco-01' }),
  item('guitare',        'music',     'sol',     100, 300,  { rooms: [LIVING], batch: 'deco-01' }),
  item('arrosoir',       'plants',    'sol',     35,  20,  { batch: 'deco-01' }),
  item('miroirSurPied',  'decor',     'sol',     160, 150,  { rooms: [BEDROOM, LIVING, BATH], batch: 'deco-01' }),
  item('appareilPhoto',  'hobbies',   'surface', 10,  500,  { rooms: [STUDY, LIVING], batch: 'deco-01' }),
  item('livresBougie',   'decor',     'surface', 25,  30,  { rooms: [LIVING, STUDY], batch: 'deco-01', glow: true }),
  item('velo',           'sport',     'sol',     100, 600, { rooms: [LIVING], batch: 'deco-01' }),
  item('machineACoudre', 'hobbies',   'surface', 32,  300, { rooms: [STUDY], group: 'machineACoudre', swatch: '#E3A8A0', batch: 'deco-01' }),
  item('bottes',         'decor',     'sol',     28,  60,  { rooms: [LIVING], batch: 'deco-01' }),
  item('parapluie',      'decor',     'sol',     90,  25,  { rooms: [LIVING], group: 'parapluie', swatch: '#D9A27C', batch: 'deco-01' }),
  item('theiere',        'kitchenware', 'surface', 20, 40, { rooms: [KITCHEN], batch: 'deco-01' }),
  item('panierOsier',    'decor',     'sol',     45,  40,  { rooms: [LIVING, BATH], batch: 'deco-01' }),
  item('lampeBureau',    'lighting',  'surface', 45,  50,  { rooms: [STUDY], group: 'lampeBureau', swatch: '#E2B65A', batch: 'deco-01', glow: true }),

  // ── Batch deco-02 (assets-src/deco-batch-02-*.png): ceiling lights.
  item('lustreGlobes',       'lighting', 'plafond', 75, 250, { glow: true, ...B2 }),
  item('suspensionDome',     'lighting', 'plafond', 80, 80,  { glow: true, group: 'suspensionDome', swatch: '#F2EEE6', ...B2 }),
  item('lustreSpoutnik',     'lighting', 'plafond', 80, 300, { glow: true, ...B2 }),
  item('lanternePapier',     'lighting', 'plafond', 75, 30,  { glow: true, ...B2 }),
  item('suspensionCage',     'lighting', 'plafond', 75, 70,  { glow: true, ...B2 }),
  item('suspensionLineaire', 'lighting', 'plafond', 85, 200, { glow: true, rooms: [KITCHEN, LIVING], ...B2 }),
  item('lustreCristal',      'lighting', 'plafond', 70, 500, { glow: true, rooms: [LIVING, BEDROOM], ...B2 }),
  item('suspensionCloche',   'lighting', 'plafond', 70, 90,  { glow: true, ...B2 }),
  item('plafonnierGlobes',   'lighting', 'plafond', 45, 120,  { glow: true, ...B2 }),
  item('suspensionSauge',    'lighting', 'plafond', 60, 90,  { glow: true, rooms: [KITCHEN, LIVING], ...B2 }),
  item('grappeVerre',        'lighting', 'plafond', 80, 180,  { glow: true, ...B2 }),
  item('suspensionOrigami',  'lighting', 'plafond', 75, 60,  { glow: true, ...B2 }),
  item('plafonnierBranches', 'lighting', 'plafond', 50, 150,  { glow: true, ...B2 }),
  item('lampeAnneau',        'lighting', 'sol',     150, 120, { glow: true, rooms: [LIVING, BEDROOM], ...B2 }),

  // Kitchen and laundry furniture (a base cabinet is 90 cm with its worktop).
  item('caissonTiroirs',       'furniture', 'sol', 90,  250,  { rooms: [KITCHEN], ...B2 }),
  item('caissonSauge',         'furniture', 'sol', 90,  250,  { rooms: [KITCHEN], ...B2 }),
  item('meubleCuisson',        'furniture', 'sol', 90,  900, { rooms: [KITCHEN], ...B2 }),
  item('meubleEvierMarine',    'furniture', 'sol', 117, 500, { rooms: [KITCHEN, BATH], group: 'meubleEvier', swatch: '#2F4466', ...B2 }),
  item('meubleEvierSauge',     'furniture', 'sol', 112, 500, { rooms: [KITCHEN, BATH], group: 'meubleEvier', swatch: '#9DB79A', ...B2 }),
  item('evierTimbre',          'furniture', 'sol', 115, 600, { rooms: [KITCHEN, BATH], ...B2 }),
  item('ilotSauge',            'furniture', 'sol', 92,  800, { rooms: [KITCHEN], ...B2 }),
  item('ilotMarine',           'furniture', 'sol', 90,  700, { rooms: [KITCHEN], ...B2 }),
  item('meubleHautVitre',      'furniture', 'mur', 75,  250,  { rooms: [KITCHEN, LIVING], ...B2 }),
  item('meubleHautCreme',      'furniture', 'mur', 75,  180,  { rooms: [KITCHEN], ...B2 }),
  item('meubleHautCannele',    'furniture', 'mur', 40,  150,  { rooms: [KITCHEN], ...B2 }),
  item('etagereMetal',         'furniture', 'mur', 80,  60,  { rooms: [KITCHEN, LIVING, STUDY], ...B2 }),
  item('armoireSauge',         'furniture', 'sol', 200, 600, { rooms: [KITCHEN, BEDROOM], ...B2 }),
  item('armoirePersiennes',    'furniture', 'sol', 190, 500, { rooms: [BEDROOM, BATH], ...B2 }),
  item('buffetNoyer',          'furniture', 'sol', 200, 900, { rooms: [LIVING, KITCHEN, STUDY], ...B2 }),
  item('vaisselierTerracotta', 'furniture', 'sol', 190, 800, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('buffetTerracotta',     'furniture', 'sol', 80,  450, { rooms: [LIVING, KITCHEN], ...B2 }),
  item('etagereBlanche',       'furniture', 'sol', 180, 150,  { rooms: [KITCHEN, STUDY, LIVING], ...B2 }),
  item('etagerePaniers',       'furniture', 'sol', 180, 200,  { rooms: [BATH, BEDROOM, LIVING], ...B2 }),
  item('meubleLinge',          'furniture', 'sol', 90,  250,  { rooms: [BATH, BEDROOM], ...B2 }),

  // Appliances.
  item('refrigerateur',           'appliances', 'sol',     180, 900, { rooms: [KITCHEN], ...B2 }),
  item('colonneFour',             'appliances', 'sol',     210, 1000, { rooms: [KITCHEN], ...B2 }),
  item('laveLingeCreme',          'appliances', 'sol',     85,  600, { rooms: [BATH, KITCHEN], group: 'laveLinge', swatch: '#EFE6D2', ...B2 }),
  item('laveLingeSauge',          'appliances', 'sol',     85,  600, { rooms: [BATH, KITCHEN], group: 'laveLinge', swatch: '#8FA98A', ...B2 }),
  item('colonneLavageTerracotta', 'appliances', 'sol',     175, 1300, { rooms: [BATH, KITCHEN], group: 'colonneLavage', swatch: '#C0634A', ...B2 }),
  item('colonneLavageMarine',     'appliances', 'sol',     175, 1300, { rooms: [BATH, KITCHEN], group: 'colonneLavage', swatch: '#2F4466', ...B2 }),
  item('machineCafe',             'appliances', 'surface', 40,  400, { rooms: [KITCHEN], ...B2 }),
  item('friteuseAir',             'appliances', 'surface', 33,  120,  { rooms: [KITCHEN], ...B2 }),
  item('bouilloire',              'appliances', 'surface', 28,  50,  { rooms: [KITCHEN], ...B2 }),
  item('extracteurJus',           'appliances', 'surface', 45,  150,  { rooms: [KITCHEN], ...B2 }),
  item('ecran',                   'appliances', 'surface', 45,  250, { rooms: [STUDY], ...B2 }),
  item('enceinte',                'appliances', 'surface', 17,  150,  { rooms: [LIVING, BEDROOM, STUDY], ...B2 }),
  item('videoprojecteur',         'appliances', 'surface', 11,  500,  { rooms: [LIVING], ...B2 }),
  item('stationMeteo',            'appliances', 'surface', 18,  60,  { rooms: [LIVING, KITCHEN], ...B2 }),
  item('diffuseur',               'appliances', 'surface', 18,  35,  { rooms: [BEDROOM, LIVING, BATH], group: 'diffuseur', swatch: '#EFE3D3', ...B2 }),
  item('thermostat',              'fixtures',   'mur',     10,  150,  B2),
  item('ventilateur',             'appliances', 'sol',     60,  60,  { rooms: [BEDROOM, STUDY, LIVING], ...B2 }),
  item('purificateur',            'appliances', 'sol',     65,  250,  { rooms: [BEDROOM, LIVING], ...B2 }),
  item('deshumidificateur',       'appliances', 'sol',     60,  200,  { rooms: [BATH, BEDROOM], ...B2 }),

  // Kitchenware, on a worktop or a table.
  item('corbeilleFruits',   'kitchenware', 'surface', 22, 25, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('verres',            'kitchenware', 'surface', 20, 20, { rooms: [KITCHEN], ...B2 }),
  item('theiereTerracotta', 'kitchenware', 'surface', 22, 40, { rooms: [KITCHEN], ...B2 }),
  item('tasse',             'kitchenware', 'surface', 10, 8, { rooms: [KITCHEN, STUDY, LIVING], ...B2 }),
  item('potUstensiles',     'kitchenware', 'surface', 32, 25, { rooms: [KITCHEN], ...B2 }),
  item('huileVinaigre',     'kitchenware', 'surface', 28, 20, { rooms: [KITCHEN], ...B2 }),
  item('moulins',           'kitchenware', 'surface', 20, 30, { rooms: [KITCHEN], ...B2 }),
  item('passoire',          'kitchenware', 'surface', 13, 15, { rooms: [KITCHEN], ...B2 }),
  item('pileAssiettes',     'kitchenware', 'surface', 9,  40, { rooms: [KITCHEN], ...B2 }),
  item('mortier',           'kitchenware', 'surface', 15, 30, { rooms: [KITCHEN], ...B2 }),
  item('bocalPates',        'kitchenware', 'surface', 24, 12, { rooms: [KITCHEN], ...B2 }),
  item('cafetiere',         'kitchenware', 'surface', 22, 35, { rooms: [KITCHEN], ...B2 }),
  item('panierPain',        'kitchenware', 'surface', 16, 20, { rooms: [KITCHEN], ...B2 }),
  item('saladiers',         'kitchenware', 'surface', 16, 30, { rooms: [KITCHEN], ...B2 }),

  // On the walls (the photo frames of this delivery are retired: RETIRED_PRICES).
  item('horlogeBois',     'decor',     'mur', 30,  40, { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#C89A5E', ...B2 }),
  item('horlogeSauge',     'decor',     'mur', 30,  40, { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#8FA98A', ...B2 }),
  item('horlogeRomaine',   'decor',     'mur', 45,  80, { rooms: [LIVING, STUDY], ...B2 }),
  item('horlogeArche',     'decor',     'mur', 32,  50, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('rideauxEmbrasses', 'decor',     'mur', 200, 80, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E8DCC4', ...B2 }),
  item('rideauxRoses',     'decor',     'mur', 200, 80, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E3A391', ...B2 }),
  item('rideauxSauge',     'decor',     'mur', 200, 80, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#7E9C7A', ...B2 }),
  item('storeBateau',      'decor',     'mur', 110, 70, { rooms: [KITCHEN, BEDROOM, LIVING], ...B2 }),

  // ── Batch deco-03 (assets-src/deco-batch-03-*.png). A bed stands about
  // 110 cm at its headboard, a sofa 80–90 cm, a bathtub with its tap 1–1.2 m.
  item('litChene',        'furniture', 'sol', 110, 800, { rooms: [BEDROOM], group: 'litChene', swatch: '#9DB08A', ...B3 }),
  item('litBarreaux',     'furniture', 'sol', 110, 600, { rooms: [BEDROOM], ...B3 }),
  item('litTerracotta',   'furniture', 'sol', 105, 700, { rooms: [BEDROOM], ...B3 }),
  item('litBaldaquin',    'furniture', 'sol', 200, 1200, { rooms: [BEDROOM], ...B3 }),
  item('litVelours',      'furniture', 'sol', 115, 900, { rooms: [BEDROOM], ...B3 }),
  item('litRotin',        'furniture', 'sol', 125, 700, { rooms: [BEDROOM], ...B3 }),
  item('litBouclette',    'furniture', 'sol', 105, 800, { rooms: [BEDROOM], group: 'litTapisse', swatch: '#D9CBB0', ...B3 }),
  item('litMetal',        'furniture', 'sol', 115, 500, { rooms: [BEDROOM], ...B3 }),
  item('canapeMoutarde',  'furniture', 'sol', 82,  900, { rooms: [LIVING], ...B3 }),
  item('canapeBleu',      'furniture', 'sol', 90,  1000, { rooms: [LIVING], ...B3 }),
  item('canapeGris',      'furniture', 'sol', 88,  800, { rooms: [LIVING], ...B3 }),
  item('canapeBouclette', 'furniture', 'sol', 75,  1200, { rooms: [LIVING], ...B3 }),
  item('canapeCognac',    'furniture', 'sol', 82,  1500, { rooms: [LIVING], ...B3 }),
  item('canapeRouille',   'furniture', 'sol', 78,  1000, { rooms: [LIVING], ...B3 }),
  item('canapeVert',      'furniture', 'sol', 85,  1000, { rooms: [LIVING], ...B3 }),
  item('canapeRose',      'furniture', 'sol', 88,  900, { rooms: [LIVING], ...B3 }),
  item('armoireRotin',       'furniture', 'sol', 170, 400, { rooms: [BATH, BEDROOM, LIVING], ...B3 }),
  item('etagereArche',       'furniture', 'sol', 180, 300, { rooms: [LIVING, BATH], ...B3 }),
  item('bancBois',           'furniture', 'sol', 48,  150,  { rooms: [BATH, LIVING, BEDROOM], ...B3 }),
  item('portemanteauCourbe', 'furniture', 'sol', 180, 80,  { rooms: [LIVING, BEDROOM], ...B3 }),
  item('malleBois',          'furniture', 'sol', 45,  150,  { rooms: [BEDROOM, LIVING], ...B3 }),
  item('malleOsier',         'furniture', 'sol', 45,  90,  { rooms: [BEDROOM, BATH], ...B3 }),

  // Bathroom.
  item('vasqueCannelee',      'bath', 'mur',     60,  300,  { rooms: [BATH], ...B3 }),
  item('vasqueVerte',         'bath', 'sol',     95,  500, { rooms: [BATH], group: 'vasqueMeuble', swatch: '#355E4B', ...B3 }),
  item('vasqueDouble',        'bath', 'sol',     105, 900, { rooms: [BATH], ...B3 }),
  item('vasqueConsole',       'bath', 'sol',     105, 400, { rooms: [BATH], ...B3 }),
  item('baignoireIlot',       'bath', 'sol',     120, 1200, { rooms: [BATH], ...B3 }),
  item('baignoireTerracotta', 'bath', 'sol',     120, 1500, { rooms: [BATH], ...B3 }),
  item('baignoirePattes',     'bath', 'sol',     105, 1300, { rooms: [BATH], group: 'baignoirePattes', swatch: '#9DB39A', ...B3 }),
  item('baignoireNoire',      'bath', 'sol',     100, 1400, { rooms: [BATH], ...B3 }),
  item('echelleServiettes',   'bath', 'sol',     160, 60,  { rooms: [BATH], ...B3 }),
  item('miroirArche',         'bath', 'mur',     80,  120,  { rooms: [BATH, BEDROOM], ...B3 }),
  item('gobeletBrosses',      'bath', 'surface', 20,  10,  { rooms: [BATH], ...B3 }),
  item('distributeurSavon',   'bath', 'surface', 20,  12,  { rooms: [BATH, KITCHEN], ...B3 }),
  item('porteSavon',          'bath', 'surface', 8,   8,  { rooms: [BATH], ...B3 }),
  item('derouleurPapier',     'bath', 'mur',     18,  20,  { rooms: [BATH], ...B3 }),
  item('brosseWC',            'bath', 'sol',     40,  15,  { rooms: [BATH], ...B3 }),
  item('boiteCannelee',       'bath', 'surface', 15,  15,  { rooms: [BATH], ...B3 }),
  item('anneauServiette',     'bath', 'surface', 35,  20,  { rooms: [BATH], ...B3 }),
  item('secheCheveux',        'bath', 'mur',     30,  40,  { rooms: [BATH, BEDROOM], ...B3 }),
  item('miroirGrossissant',   'bath', 'surface', 35,  35,  { rooms: [BATH, BEDROOM], ...B3 }),
  item('serviettesRoulees',   'bath', 'surface', 18,  30,  { rooms: [BATH], ...B3 }),
  item('flaconsDouche',       'bath', 'surface', 22,  20,  { rooms: [BATH], ...B3 }),
  item('plateauBain',         'bath', 'surface', 10,  35,  { rooms: [BATH], ...B3 }),
  item('poubellePedale',      'bath', 'sol',     35,  30,  { rooms: [BATH, KITCHEN], ...B3 }),

  // Lamps on the floor and on furniture.
  item('lampadaireArc',     'lighting', 'sol',     185, 200, { glow: true, rooms: [LIVING], ...B3 }),
  item('lampadaireTrepied', 'lighting', 'sol',     160, 120, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('lampadaireLed',     'lighting', 'sol',     150, 80, { glow: true, rooms: [LIVING, BEDROOM, STUDY], ...B3 }),
  item('lampadaireSpots',   'lighting', 'sol',     165, 90, { glow: true, rooms: [LIVING, STUDY], ...B3 }),
  item('lampadaireGlobes',  'lighting', 'sol',     160, 180, { glow: true, rooms: [LIVING], ...B3 }),
  item('lampadairePlisse',  'lighting', 'sol',     160, 120, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('lampadaireRotin',   'lighting', 'sol',     160, 140, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('lampeBureauSauge',  'lighting', 'surface', 45,  50, { glow: true, rooms: [STUDY], group: 'lampeBureau', swatch: '#8FA98A', ...B3 }),
  item('lampeTerracotta',   'lighting', 'surface', 50,  70, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),
  item('lampeGlobeLaiton',  'lighting', 'surface', 32,  90, { glow: true, rooms: [BEDROOM, LIVING, STUDY], ...B3 }),
  item('lampeChevet',       'lighting', 'surface', 50,  40, { glow: true, rooms: [BEDROOM], ...B3 }),
  item('lampeChampignon',   'lighting', 'surface', 45,  60, { glow: true, rooms: [BEDROOM, STUDY], ...B3 }),
  item('lampeArticulee',    'lighting', 'surface', 50,  70, { glow: true, rooms: [STUDY], ...B3 }),
  item('lampeVerre',        'lighting', 'surface', 30,  50, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),
  item('lampeArche',        'lighting', 'surface', 35,  60, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),
  item('lampeCage',         'lighting', 'surface', 50,  55, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),

  // Appliances.
  item('televiseur',          'appliances', 'surface', 65, 700, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('barreSon',            'appliances', 'surface', 40, 300,  { rooms: [LIVING], ...B3 }),
  item('radioVintage',        'appliances', 'surface', 32, 120,  { rooms: [LIVING, KITCHEN], ...B3 }),
  item('radioCompacte',       'appliances', 'surface', 20, 50,  { rooms: [KITCHEN, LIVING, BATH], ...B3 }),
  item('ventilateurVintage',  'appliances', 'surface', 45, 90,  { rooms: [BEDROOM, STUDY, LIVING], ...B3 }),
  item('diffuseurTerracotta', 'appliances', 'surface', 18, 40,  { rooms: [BEDROOM, LIVING, BATH], group: 'diffuseur', swatch: '#C9805E', ...B3 }),

  // Kitchenware and food, on a worktop or a table (seen a little from above, as plates are).
  item('bouilloireSifflet', 'kitchenware', 'surface', 22, 40, { rooms: [KITCHEN], ...B3 }),
  item('balanceCuisine',    'kitchenware', 'surface', 28, 30, { rooms: [KITCHEN], ...B3 }),
  item('cafetierePiston',   'kitchenware', 'surface', 22, 30, { rooms: [KITCHEN], ...B3 }),
  item('burger',        'food', 'surface', 14, 12, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('ramen',         'food', 'surface', 16, 14, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('fraisier',      'food', 'surface', 14, 30, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pizza',         'food', 'surface', 10, 15, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('salade',        'food', 'surface', 13, 10, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pancakes',      'food', 'surface', 16, 10, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pouletRoti',    'food', 'surface', 18, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pates',         'food', 'surface', 11, 12, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('tartineAvocat', 'food', 'surface', 9,  9, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('tacos',         'food', 'surface', 9,  10, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('veloute',       'food', 'surface', 12, 8, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('viennoiseries', 'food', 'surface', 10, 8, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('brochettes',    'food', 'surface', 10, 14, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('saumon',        'food', 'surface', 10, 25, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('bolFruits',     'food', 'surface', 12, 8, { rooms: [KITCHEN, LIVING], ...B3 }),

  // Windows, hung on a wall like a frame (their panes are glazed when cut).
  item('fenetreNoire',       'windows', 'mur', 120, 400,  { group: 'fenetreBattants', swatch: '#2B2B2B', ...B3 }),
  item('fenetreCintree',     'windows', 'mur', 150, 700,  { group: 'fenetreCintree', swatch: '#B07A45', ...B3 }),
  item('oeilDeBoeuf',        'windows', 'mur', 70,  350,  B3),
  item('fenetreFixe',        'windows', 'mur', 140, 450,  B3),
  item('porteFenetre',       'windows', 'mur', 230, 1200, B3),
  item('fenetreBandeau',     'windows', 'mur', 60,  300,  B3),
  item('fenetreAtelier',     'windows', 'mur', 140, 800,  B3),
  item('fenetreGuillotine',  'windows', 'mur', 120, 600,  B3),
  item('fenetreOctogone',    'windows', 'mur', 70,  400,  B3),
  item('demiLune',           'windows', 'mur', 55,  350,  B3),
  item('fenetreCoulissante', 'windows', 'mur', 110, 600,  { group: 'fenetreCoulissante', swatch: '#A8743F', ...B3 }),
  item('fenetreSauge',       'windows', 'mur', 120, 550,  B3),
  item('fenetreEtroite',     'windows', 'mur', 150, 400,  B3),
  item('fenetreAsymetrique', 'windows', 'mur', 130, 650,  B3),
  item('fenetreGothique',    'windows', 'mur', 140, 800,  B3),

  // Paintings.
  item('tableauAbstrait',    'paintings', 'mur', 50, 150, B3),
  item('tableauFeuillage',   'paintings', 'mur', 55, 120, B3),
  item('tableauGeometrique', 'paintings', 'mur', 50, 140, B3),
  item('tableauDunes',       'paintings', 'mur', 40, 100, B3),
  item('tableauVisage',      'paintings', 'mur', 55, 180, B3),
  item('tableauNatureMorte', 'paintings', 'mur', 50, 200, B3),
  item('tableauArcades',     'paintings', 'mur', 60, 150, B3),
  item('tableauFeuilles',    'paintings', 'mur', 50, 110, B3),
  item('tableauEucalyptus',  'paintings', 'mur', 55, 110, B3),
  item('tableauMer',         'paintings', 'mur', 45, 160, B3),
  item('tableauArcs',        'paintings', 'mur', 55, 120, B3),
  item('tableauLunes',       'paintings', 'mur', 50, 130, B3),
  item('tableauHirondelles', 'paintings', 'mur', 55, 140, B3),
  item('tableauFauteuil',    'paintings', 'mur', 55, 130, B3),
  item('tableauMontagnes',   'paintings', 'mur', 42, 150, B3),
  item('toileAbstraite',     'paintings', 'mur', 55, 220, B3),
  item('tableauBouquet',     'paintings', 'mur', 60, 170, B3),

  // Decor: on the walls.
  item('corbeilleMurale',   'decor', 'mur', 45,  35, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('miroirGalet',       'decor', 'mur', 70,  120, { rooms: [BEDROOM, BATH, LIVING], ...B3 }),
  item('tentureMurale',     'decor', 'mur', 75,  60, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('barometre',         'decor', 'mur', 55,  90, { rooms: [LIVING, STUDY], ...B3 }),
  item('porteClesEtagere',  'decor', 'mur', 20,  25, { rooms: [LIVING], ...B3 }),
  item('porteClesCourrier', 'decor', 'mur', 25,  30, { rooms: [LIVING], ...B3 }),
  item('porteClesAnneau',   'decor', 'mur', 30,  20, { rooms: [LIVING], ...B3 }),
  item('porteClesPoche',    'decor', 'mur', 25,  25, { rooms: [LIVING], ...B3 }),
  item('pateresBois',       'decor', 'mur', 12,  15, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('pateresLaiton',     'decor', 'mur', 12,  30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('pateresTrio',       'decor', 'mur', 12,  20, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('organiseurEntree',  'decor', 'mur', 30,  45, { rooms: [LIVING], ...B3 }),
  item('cintreBois',        'decor', 'mur', 22,  5, { rooms: [BEDROOM], group: 'cintre', swatch: '#C89A5E', ...B3 }),
  item('cintreVelours',     'decor', 'mur', 22,  5, { rooms: [BEDROOM], group: 'cintre', swatch: '#E3A8A0', ...B3 }),
  item('cintreFil',         'decor', 'mur', 22,  5, { rooms: [BEDROOM], group: 'cintre', swatch: '#C9A54A', ...B3 }),
  item('housseVetement',    'decor', 'mur', 100, 25, { rooms: [BEDROOM], ...B3 }),

  // Decor: on the floor.
  item('vasePalme',            'decor', 'sol', 75, 60, { rooms: [LIVING], ...B3 }),
  item('pileCoussins',         'decor', 'sol', 40, 50, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('porteRevues',          'decor', 'sol', 40, 35, { rooms: [LIVING], ...B3 }),
  item('porteParapluieNoir',   'decor', 'sol', 50, 40, { rooms: [LIVING], ...B3 }),
  item('porteParapluieCreme',  'decor', 'sol', 75, 50, { rooms: [LIVING], ...B3 }),
  item('porteParapluieLaiton', 'decor', 'sol', 60, 70, { rooms: [LIVING], ...B3 }),
  item('parapluieNoir',        'decor', 'sol', 90, 25, { rooms: [LIVING], group: 'parapluie', swatch: '#2E2E33', ...B3 }),
  item('boitesEmpilees',       'decor', 'sol', 45, 30, { rooms: [BEDROOM, STUDY], ...B3 }),

  // Decor: on furniture.
  item('vaseOndule',         'decor', 'surface', 30, 35, { rooms: [LIVING], ...B3 }),
  item('sculptureNoeud',     'decor', 'surface', 30, 60, { rooms: [LIVING, STUDY], ...B3 }),
  item('chandelierTrois',    'decor', 'surface', 30, 40, { glow: true, rooms: [LIVING], ...B3 }),
  item('coupeCannelee',      'decor', 'surface', 14, 25, { rooms: [LIVING, KITCHEN], ...B3 }),
  item('horlogePoser',       'decor', 'surface', 24, 45, { rooms: [LIVING, BEDROOM, STUDY], ...B3 }),
  item('horlogeTerrazzo',    'decor', 'surface', 25, 50, { rooms: [LIVING, BEDROOM, STUDY], ...B3 }),
  item('lanterneBougie',     'decor', 'surface', 30, 35, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('serreLivresArche',   'decor', 'surface', 22, 30, { rooms: [LIVING, STUDY], ...B3 }),
  item('porteEncens',        'decor', 'surface', 25, 12, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('clocheFleurs',       'decor', 'surface', 30, 40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('mobileLaiton',       'decor', 'surface', 40, 70, { rooms: [LIVING, STUDY], ...B3 }),
  item('brocOcre',           'decor', 'surface', 25, 30, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('telephoneCadran',    'decor', 'surface', 15, 80, { rooms: [LIVING, STUDY], ...B3 }),
  item('plaidSangle',        'decor', 'surface', 25, 40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('dessousVerre',       'decor', 'surface', 10, 12, { rooms: [LIVING, KITCHEN], ...B3 }),
  item('porteTelecommandes', 'decor', 'surface', 15, 15, { rooms: [LIVING], ...B3 }),
  item('bougieAllumettes',   'decor', 'surface', 12, 15, { glow: true, rooms: [LIVING, BEDROOM, BATH], ...B3 }),
  item('bougiePilier',       'decor', 'surface', 14, 12, { glow: true, rooms: [LIVING, BEDROOM, BATH], ...B3 }),
  item('bougiePot',          'decor', 'surface', 12, 15, { glow: true, rooms: [LIVING, BEDROOM, BATH], ...B3 }),
  item('bougeoir',           'decor', 'surface', 28, 25, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('bougieTroisMeches',  'decor', 'surface', 12, 20, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinMoutarde',    'decor', 'surface', 42, 25, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinNoeud',       'decor', 'surface', 30, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinSauge',       'decor', 'surface', 42, 25, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinFrange',      'decor', 'surface', 35, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidTricot',        'decor', 'surface', 20, 45, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidTerracotta',    'decor', 'surface', 25, 40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidRoule',         'decor', 'surface', 25, 35, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidMoutarde',      'decor', 'surface', 25, 40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('reveilSauge',        'decor', 'surface', 16, 25, { rooms: [BEDROOM], ...B3 }),
  item('reveilDigital',      'decor', 'surface', 10, 35, { rooms: [BEDROOM], ...B3 }),
  item('reveilTerracotta',   'decor', 'surface', 13, 25, { rooms: [BEDROOM], ...B3 }),
  item('reveilNoir',         'decor', 'surface', 13, 20, { rooms: [BEDROOM], ...B3 }),
  item('porteBijouxT',       'decor', 'surface', 30, 20, { rooms: [BEDROOM], ...B3 }),
  item('coffretBijoux',      'decor', 'surface', 15, 40, { rooms: [BEDROOM], ...B3 }),
  item('porteBijouxArche',   'decor', 'surface', 30, 25, { rooms: [BEDROOM], ...B3 }),
  item('boiteBijouxRose',    'decor', 'surface', 10, 20, { rooms: [BEDROOM], ...B3 }),
  item('boiteRangement',     'decor', 'surface', 25, 20, { rooms: [BEDROOM, STUDY], ...B3 }),
  item('coffretBois',        'decor', 'surface', 20, 35, { rooms: [STUDY, LIVING], ...B3 }),

  // Plants: in pots, and hanging from the ceiling (their cord included).
  item('monsteraPied',    'plants', 'sol',     90,  60, B3),
  item('sansevieria',     'plants', 'sol',     70,  40, B3),
  item('fougereNid',      'plants', 'sol',     65,  35, B3),
  item('ficusLyrata',     'plants', 'sol',     130, 90, B3),
  item('pileaPied',       'plants', 'sol',     55,  30, B3),
  item('strelitzia',      'plants', 'sol',     110, 80, B3),
  item('caoutchouc',      'plants', 'sol',     90,  50, B3),
  item('palmierPanier',   'plants', 'sol',     110, 70, B3),
  item('monsteraTuteur',  'plants', 'sol',     80,  45, B3),
  item('calathea',        'plants', 'surface', 50,  30, B3),
  item('zamioculcas',     'plants', 'surface', 55,  30, B3),
  item('collierPerles',   'plants', 'surface', 40,  20, B3),
  item('spathiphyllum',   'plants', 'surface', 50,  25, B3),
  item('aloeVera',        'plants', 'surface', 40,  15, B3),
  item('begoniaMaculata', 'plants', 'surface', 50,  25, B3),
  item('arbreJade',       'plants', 'surface', 40,  25, B3),
  item('perlesSuspendues',     'plants', 'plafond', 90,  30, B3),
  item('pothosMacrame',        'plants', 'plafond', 100, 35, B3),
  item('coeursSuspendus',      'plants', 'plafond', 90,  30, B3),
  item('queueDane',            'plants', 'plafond', 90,  30, B3),
  item('plantAraignee',        'plants', 'plafond', 90,  25, B3),
  item('lierreSuspendu',       'plants', 'plafond', 95,  25, B3),
  item('misereSuspendue',      'plants', 'plafond', 90,  25, B3),
  item('philodendronSuspendu', 'plants', 'plafond', 95,  35, B3),
  item('fougereSuspendue',     'plants', 'plafond', 95,  35, B3),
  item('cactusSuspendu',       'plants', 'plafond', 90,  30, B3),
  item('hoyaSuspendu',         'plants', 'plafond', 95,  40, B3),
  item('pothosSatin',          'plants', 'plafond', 95,  35, B3),
  item('peperomiaSuspendu',    'plants', 'plafond', 95,  30, B3),
  item('rhipsalisSuspendu',    'plants', 'plafond', 95,  35, B3),
  item('nepenthesSuspendu',    'plants', 'plafond', 90,  45, B3),

  // Household: cleaning, laundry, tools.
  item('balai',               'household', 'sol',     130, 15, { rooms: [KITCHEN, BATH], ...B3 }),
  item('serpilliere',         'household', 'sol',     125, 20, { rooms: [KITCHEN, BATH], ...B3 }),
  item('seauZinc',            'household', 'sol',     30,  20, { rooms: [KITCHEN, BATH], ...B3 }),
  item('pelleBalayette',      'household', 'mur',     30,  10, { rooms: [KITCHEN], ...B3 }),
  item('etendoir',            'household', 'sol',     100, 35, { rooms: [BATH], ...B3 }),
  item('etendoirChaussettes', 'household', 'mur',     45,  10, { rooms: [BATH], ...B3 }),
  item('boitePinces',         'household', 'surface', 15,  8, { rooms: [BATH], ...B3 }),
  item('escabeauBois',        'household', 'sol',     110, 60, { rooms: [KITCHEN, STUDY], ...B3 }),
  item('caisseOutils',        'household', 'sol',     30,  60, { rooms: [STUDY], ...B3 }),
  item('marchepied',          'household', 'sol',     45,  30, { rooms: [KITCHEN, BATH], ...B3 }),
  item('aspirateurBalai',     'household', 'sol',     115, 300, { rooms: [LIVING, KITCHEN], ...B3 }),
  item('boiteBambou',         'household', 'surface', 20,  15, { rooms: [BATH, KITCHEN], ...B3 }),
  item('pateresMenage',       'household', 'mur',     50,  25, { rooms: [KITCHEN, BATH], ...B3 }),

  // Hobbies and the desk.
  item('machineACoudreSauge', 'hobbies', 'surface', 32, 300, { rooms: [STUDY], group: 'machineACoudre', swatch: '#9CC3AE', ...B3 }),
  item('globeTerrestre',      'hobbies', 'surface', 45, 60,  { rooms: [STUDY, LIVING], ...B3 }),
  item('tourneDisqueValise',  'hobbies', 'surface', 20, 120,  { rooms: [LIVING, BEDROOM], ...B3 }),
  item('platine',             'hobbies', 'surface', 15, 350,  { rooms: [LIVING], ...B3 }),
  item('bacVinyles',          'hobbies', 'sol',     35, 60,  { rooms: [LIVING], ...B3 }),
  item('livresSerreLivres',   'hobbies', 'surface', 25, 40,  { rooms: [STUDY, LIVING], ...B3 }),
  item('pileLivres',          'hobbies', 'surface', 18, 30,  { rooms: [STUDY, LIVING, BEDROOM], ...B3 }),
  item('porteRevuesBois',     'hobbies', 'surface', 30, 25,  { rooms: [STUDY], ...B3 }),
  item('planning',            'hobbies', 'mur',     35, 15,  { rooms: [STUDY], ...B3 }),
  item('potCrayons',          'hobbies', 'surface', 18, 10,  { rooms: [STUDY], ...B3 }),
  item('organiseurBureau',    'hobbies', 'surface', 18, 30,  { rooms: [STUDY], ...B3 }),
  item('carnet',              'hobbies', 'surface', 21, 12,  { rooms: [STUDY], ...B3 }),
  item('supportCasque',       'hobbies', 'surface', 28, 40,  { rooms: [STUDY, BEDROOM], ...B3 }),
  item('manette',             'hobbies', 'surface', 15, 60,  { rooms: [LIVING, BEDROOM], ...B3 }),
  item('jeuxSociete',         'hobbies', 'surface', 18, 50,  { rooms: [LIVING], ...B3 }),
  item('chevalet',            'hobbies', 'surface', 40, 60,  { rooms: [STUDY, LIVING], ...B3 }),
  item('potPinceaux',         'hobbies', 'surface', 25, 20,  { rooms: [STUDY], ...B3 }),
  item('instantane',          'hobbies', 'surface', 13, 100,  { rooms: [STUDY, LIVING], ...B3 }),

  // ── Batch deco-04 (assets-src/deco-batch-04-*.png). On the walls.
  item('macrame',             'decor', 'mur', 75, 40,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('corbeilleNaturelle',  'decor', 'mur', 45, 35,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('miroirBaroque',       'decor', 'mur', 90, 200, { rooms: [BEDROOM, LIVING, BATH], ...B4 }),
  item('suspensionCeramique', 'decor', 'mur', 60, 35,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('sculptureMurale',     'decor', 'mur', 70, 120, { rooms: [LIVING, STUDY], ...B4 }),
  item('etagereMurale',       'decor', 'mur', 18, 50,  { rooms: [LIVING, BEDROOM, STUDY, KITCHEN], ...B4 }),
  item('couronneSechee',      'decor', 'mur', 50, 40,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('jardiniereMurale',    'decor', 'mur', 25, 40,  { rooms: [LIVING, KITCHEN], ...B4 }),
  item('paniersMuraux',       'decor', 'mur', 60, 45,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('miroirHexagonal',     'decor', 'mur', 60, 90,  { rooms: [BATH, BEDROOM, LIVING], ...B4 }),
  item('brancheOlivier',      'decor', 'mur', 60, 35,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('archeBois',           'decor', 'mur', 70, 80,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('tentureColoree',      'decor', 'mur', 75, 60,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('soleilLaiton',        'decor', 'mur', 70, 120, { rooms: [LIVING], ...B4 }),
  item('mobileMural',         'decor', 'mur', 70, 50,  { rooms: [BEDROOM, LIVING], ...B4 }),

  // Switches and sockets (shown a little larger than life, like every small thing).
  item('interrupteurCreme',      'fixtures', 'mur', 8,  8,   B4),
  item('interrupteurNoir',       'fixtures', 'mur', 8,  15,  B4),
  item('interrupteurLaiton',     'fixtures', 'mur', 8,  40,  B4),
  item('interrupteurPorcelaine', 'fixtures', 'mur', 9,  35,  B4),
  item('priseCreme',             'fixtures', 'mur', 8,  8,   B4),
  item('priseNoire',             'fixtures', 'mur', 8,  15,  B4),
  item('priseInterrupteur',      'fixtures', 'mur', 8,  40,  B4),
  item('priseUsb',               'fixtures', 'mur', 8,  25,  B4),
  item('variateur',              'fixtures', 'mur', 9,  35,  B4),
  item('interrupteurTactile',    'fixtures', 'mur', 8,  40,  B4),
  item('interrupteurLeviers',    'fixtures', 'mur', 9,  45,  B4),
  item('thermostatProgrammable', 'fixtures', 'mur', 12, 90,  B4),
  item('priseReseau',            'fixtures', 'mur', 8,  15,  B4),
  item('priseTv',                'fixtures', 'mur', 8,  15,  B4),
  item('sonnette',               'fixtures', 'mur', 9,  30,  B4),
  item('sortieCable',            'fixtures', 'mur', 8,  12,  B4),

  // Music (the guitar of deco-01 moved to this aisle).
  item('violon',      'music', 'mur',     60,  400,  { rooms: [LIVING, STUDY], ...B4 }),
  item('harpe',       'music', 'sol',     120, 2000, { rooms: [LIVING], ...B4 }),
  item('ukulele',     'music', 'mur',     55,  80,   { rooms: [LIVING, BEDROOM], ...B4 }),
  item('saxophone',   'music', 'sol',     70,  1500, { rooms: [LIVING], ...B4 }),
  item('trompette',   'music', 'surface', 8,   600,  { rooms: [LIVING, STUDY], ...B4 }),
  item('flute',       'music', 'surface', 3,   500,  { rooms: [LIVING, STUDY], ...B4 }),
  item('cor',         'music', 'surface', 30,  2500, { rooms: [LIVING], ...B4 }),
  item('caisseClaire','music', 'sol',     35,  300,  { rooms: [LIVING], ...B4 }),
  item('tambourin',   'music', 'surface', 25,  30,   { rooms: [LIVING, BEDROOM], ...B4 }),
  item('xylophone',   'music', 'surface', 25,  60,   { rooms: [LIVING, BEDROOM], ...B4 }),
  item('djembe',      'music', 'sol',     60,  150,  { rooms: [LIVING], ...B4 }),
  item('piano',       'music', 'sol',     125, 4000, { rooms: [LIVING], ...B4 }),
  item('accordeon',   'music', 'surface', 40,  900,  { rooms: [LIVING], ...B4 }),
  item('mandoline',   'music', 'mur',     65,  250,  { rooms: [LIVING, STUDY], ...B4 }),
  item('banjo',       'music', 'mur',     90,  350,  { rooms: [LIVING, STUDY], ...B4 }),

  // Sport (the bicycle of deco-01 moved to this aisle).
  item('halteres',         'sport', 'sol',     20, 40,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('kettlebell',       'sport', 'sol',     28, 35,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('ballonVolley',     'sport', 'sol',     21, 25,  B4),
  item('stepFitness',      'sport', 'sol',     20, 40,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('raquetteTennis',   'sport', 'mur',     68, 120, { rooms: [BEDROOM, LIVING], ...B4 }),
  item('raquettesPingPong','sport', 'mur',     25, 30,  { rooms: [BEDROOM, LIVING, STUDY], ...B4 }),
  item('ballonBasket',     'sport', 'sol',     24, 30,  B4),
  item('ballonFoot',       'sport', 'sol',     22, 25,  B4),
  item('cordeASauter',     'sport', 'mur',     40, 15,  { rooms: [BEDROOM], ...B4 }),
  item('gantsBoxe',        'sport', 'mur',     30, 60,  { rooms: [BEDROOM], ...B4 }),
  item('skateboard',       'sport', 'mur',     80, 90,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('patinRoulettes',   'sport', 'sol',     25, 80,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('sacSport',         'sport', 'sol',     35, 50,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('casqueVelo',       'sport', 'surface', 22, 70,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('chaussuresSki',    'sport', 'sol',     40, 300, { rooms: [LIVING, BEDROOM], ...B4 }),
  item('gourdeSport',      'sport', 'surface', 25, 15,  { rooms: [KITCHEN, STUDY, BEDROOM], ...B4 }),

  // Pets: the animals (animated in the scene) and what a dog or a cat needs.
  // The same thing for a dog and for a cat shares one shelf spot (group).
  pet('pandaRoux', 55, 1500, 'panda'),
  pet('shiba',     40, 1000, 'shiba'),
  pet('chatTigre', 32, 900,  'cat'),
  item('panierChien',          'pets', 'sol',     25, 60,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('gamellesChien',        'pets', 'sol',     18, 35,  { rooms: [KITCHEN, LIVING], group: 'gamelles', swatch: '#8FA98A', ...B4 }),
  item('distributeurChien',    'pets', 'sol',     40, 90,  { rooms: [KITCHEN, LIVING], group: 'distributeur', swatch: '#D98A6E', ...B4 }),
  item('boiteFriandisesChien', 'pets', 'surface', 22, 20,  { rooms: [KITCHEN, LIVING], group: 'boiteFriandises', swatch: '#C9A06A', ...B4 }),
  item('osJouet',              'pets', 'sol',     7,  10,  B4),
  item('cordeJouet',           'pets', 'sol',     15, 10,  B4),
  item('ballesJouets',         'pets', 'sol',     12, 12,  B4),
  item('peluche',              'pets', 'sol',     30, 20,  { rooms: [BEDROOM, LIVING], ...B4 }),
  item('collier',              'pets', 'mur',     15, 20,  { rooms: [LIVING], ...B4 }),
  item('harnaisChien',         'pets', 'mur',     30, 40,  { rooms: [LIVING], group: 'harnais', swatch: '#6F8F7A', ...B4 }),
  item('laisse',               'pets', 'mur',     30, 25,  { rooms: [LIVING], ...B4 }),
  item('gourdeChien',          'pets', 'surface', 20, 15,  { rooms: [LIVING, KITCHEN], ...B4 }),
  item('trousseToilettage',    'pets', 'sol',     30, 35,  { rooms: [BATH, LIVING], group: 'toilettage', swatch: '#E8DCC4', ...B4 }),
  item('sacTransportChien',    'pets', 'sol',     35, 60,  { rooms: [LIVING], group: 'sacTransport', swatch: '#A86F45', ...B4 }),
  item('impermeableChien',     'pets', 'mur',     40, 30,  { rooms: [LIVING], ...B4 }),
  item('distributeurSacs',     'pets', 'surface', 10, 10,  { rooms: [LIVING], ...B4 }),
  item('arbreAChat',           'pets', 'sol',     90, 80,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('nicheOsier',           'pets', 'sol',     45, 60,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('griffoir',             'pets', 'sol',     22, 30,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('hamacChat',            'pets', 'mur',     25, 45,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('gamellesChat',         'pets', 'sol',     15, 30,  { rooms: [KITCHEN, LIVING], group: 'gamelles', swatch: '#B9C9B3', ...B4 }),
  item('fontaineChat',         'pets', 'sol',     18, 40,  { rooms: [KITCHEN, LIVING], ...B4 }),
  item('distributeurChat',     'pets', 'sol',     35, 80,  { rooms: [KITCHEN, LIVING], group: 'distributeur', swatch: '#EFE6D2', ...B4 }),
  item('boiteFriandisesChat',  'pets', 'surface', 20, 20,  { rooms: [KITCHEN, LIVING], group: 'boiteFriandises', swatch: '#E8DCC4', ...B4 }),
  item('canneAPlumes',         'pets', 'sol',     50, 10,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('jouetsChat',           'pets', 'sol',     12, 10,  B4),
  item('coussinHerbe',         'pets', 'sol',     15, 12,  B4),
  item('circuitBalles',        'pets', 'sol',     20, 20,  { rooms: [LIVING, BEDROOM], ...B4 }),
  item('litiere',              'pets', 'sol',     45, 50,  { rooms: [BATH], ...B4 }),
  item('kitToilettage',        'pets', 'surface', 20, 25,  { rooms: [BATH, LIVING], group: 'toilettage', swatch: '#C9A06A', ...B4 }),
  item('sacTransportChat',     'pets', 'sol',     35, 55,  { rooms: [LIVING], group: 'sacTransport', swatch: '#5E6063', ...B4 }),
  item('harnaisChat',          'pets', 'mur',     25, 30,  { rooms: [LIVING], group: 'harnais', swatch: '#E3D3BC', ...B4 }),

  // ── Batch deco-05 (seven 4x4 sheets, assets-src/deco-batch-05-*.png):
  // tables and chairs, armchairs, the bedroom, potted flowers, curtains and
  // shelves, the shower and the toilet. A drawing of an object already sold
  // in another colour joins it as a colour (dome pendant, round clock, oak
  // bed, upholstered bed, curtains, three windows, clawfoot bath, vanity).
  item('tableScandinave',     'furniture', 'sol',  75,  250, { rooms: [KITCHEN, LIVING, STUDY], ...B5 }),
  item('chaiseScandinave',    'furniture', 'sol',  82,  90,  { rooms: [KITCHEN, LIVING, STUDY], ...B5 }),
  item('tableIndustrielle',   'furniture', 'sol',  76,  400, { rooms: [KITCHEN, LIVING, STUDY], ...B5 }),
  item('chaiseIndustrielle',  'furniture', 'sol',  85,  120, { rooms: [KITCHEN, LIVING, STUDY], ...B5 }),
  item('tableRotin',          'furniture', 'sol',  55,  150, { rooms: [LIVING, BEDROOM], ...B5 }),
  item('fauteuilPaon',        'furniture', 'sol',  140, 300, { rooms: [LIVING, BEDROOM], ...B5 }),
  item('tableBlanche',        'furniture', 'sol',  75,  150, { rooms: [KITCHEN, STUDY], ...B5 }),
  item('chaiseCoque',         'furniture', 'sol',  82,  80,  { rooms: [KITCHEN, STUDY, LIVING], ...B5 }),
  item('tableFerme',          'furniture', 'sol',  76,  500, { rooms: [KITCHEN, LIVING], ...B5 }),
  item('chaiseWindsor',       'furniture', 'sol',  90,  80,  { rooms: [KITCHEN, LIVING], ...B5 }),
  item('tableArtDeco',        'furniture', 'sol',  76,  600, { rooms: [LIVING, STUDY], ...B5 }),
  item('fauteuilCoquillage',  'furniture', 'sol',  85,  300, { rooms: [LIVING, BEDROOM], ...B5 }),
  item('tableFormica',        'furniture', 'sol',  76,  300, { rooms: [KITCHEN], ...B5 }),
  item('chaiseRetro',         'furniture', 'sol',  88,  100, { rooms: [KITCHEN], ...B5 }),
  item('tableBasseJaponaise', 'furniture', 'sol',  35,  150, { rooms: [LIVING, STUDY], ...B5 }),
  item('chaiseSol',           'furniture', 'sol',  45,  80,  { rooms: [LIVING, STUDY], ...B5 }),
  item('fauteuilCorail',      'furniture', 'sol',  85,  400, { rooms: [LIVING, BEDROOM], group: 'fauteuilCoussin', swatch: '#E07A6A', ...B5 }),
  item('fauteuilCanard',      'furniture', 'sol',  85,  400, { rooms: [LIVING, BEDROOM], group: 'fauteuilCoussin', swatch: '#2F7F86', ...B5 }),
  item('fauteuilScandinave',  'furniture', 'sol',  82,  350, { rooms: [LIVING, STUDY], ...B5 }),
  item('fauteuilCapitonne',   'furniture', 'sol',  110, 600, { rooms: [LIVING, STUDY], ...B5 }),
  item('fauteuilMenthe',      'furniture', 'sol',  80,  300, { rooms: [LIVING, BEDROOM], ...B5 }),
  item('litCheneCorail',      'furniture', 'sol',  110, 800, { rooms: [BEDROOM], group: 'litChene', swatch: '#E9846E', ...B5 }),
  item('litFerForge',         'furniture', 'sol',  120, 500, { rooms: [BEDROOM], ...B5 }),
  item('litTapisseBleu',      'furniture', 'sol',  105, 800, { rooms: [BEDROOM], group: 'litTapisse', swatch: '#3F5F95', ...B5 }),
  item('litsSuperposes',      'furniture', 'sol',  170, 500, { rooms: [BEDROOM], ...B5 }),
  item('armoireLilas',        'furniture', 'sol',  190, 500, { rooms: [BEDROOM], ...B5 }),
  item('commodeColoree',      'furniture', 'sol',  90,  300, { rooms: [BEDROOM, LIVING], ...B5 }),
  item('coiffeuse',           'furniture', 'sol',  140, 350, { rooms: [BEDROOM], ...B5 }),
  item('bibliothequeMarine',  'furniture', 'sol',  180, 300, { rooms: [LIVING, STUDY, BEDROOM], ...B5 }),
  item('chevetMenthe',        'furniture', 'sol',  55,  100, { rooms: [BEDROOM], ...B5 }),
  item('chevetRotin',         'furniture', 'sol',  55,  120, { rooms: [BEDROOM], ...B5 }),
  item('suspensionRotin',     'lighting',  'plafond', 70, 90,  { glow: true, ...B5 }),
  item('suspensionDomeNoire', 'lighting',  'plafond', 80, 80,  { glow: true, group: 'suspensionDome', swatch: '#3A3A3A', ...B5 }),
  item('plafonnierRetro',     'lighting',  'plafond', 40, 120, { glow: true, ...B5 }),
  item('lampeJarre',          'lighting',  'surface', 50, 80,  { glow: true, rooms: [BEDROOM, LIVING], ...B5 }),
  item('lampadaireProjecteur', 'lighting', 'sol',     160, 150, { glow: true, rooms: [LIVING, STUDY], ...B5 }),
  item('televiseurVintage',   'appliances', 'sol',     70, 150, { rooms: [LIVING], ...B5 }),
  item('televiseurIncurve',   'appliances', 'surface', 60, 800, { rooms: [LIVING, BEDROOM], ...B5 }),
  item('horlogeRouge',        'decor', 'mur',     30, 30,  { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#D94A3F', ...B5 }),
  item('horlogeCoucou',       'decor', 'mur',     60, 120, { rooms: [LIVING, KITCHEN], ...B5 }),
  item('horlogeSoleil',       'decor', 'mur',     60, 90,  { rooms: [LIVING], ...B5 }),
  item('pendule',             'decor', 'surface', 30, 150, { rooms: [LIVING, STUDY], ...B5 }),
  item('portemanteauGarni',   'decor', 'mur',     60, 60,  { rooms: [LIVING, BEDROOM], ...B5 }),
  item('rideauxCorail',       'decor', 'mur',     200, 80, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E2705F', ...B5 }),
  item('rideauxCanard',       'decor', 'mur',     200, 80, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#2F98A5', ...B5 }),
  item('rideauxFleuris',      'decor', 'mur',     200, 80, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#F2CF6B', ...B5 }),
  item('rideauxDrapes',       'decor', 'mur',     200, 120, { rooms: [LIVING, BEDROOM], ...B5 }),
  item('nicheMurale',         'decor', 'mur',     50, 45,  { rooms: [LIVING, BEDROOM, BATH], ...B5 }),
  item('etagereHexagone',     'decor', 'mur',     45, 35,  { rooms: [LIVING, BEDROOM, STUDY], ...B5 }),
  item('etagereEchelle',      'decor', 'mur',     60, 50,  { rooms: [LIVING, BEDROOM, KITCHEN], ...B5 }),
  item('etagereCordes',       'decor', 'mur',     80, 40,  { rooms: [LIVING, BEDROOM, BATH], ...B5 }),
  item('etagereFestonnee',    'decor', 'mur',     15, 30,  { rooms: [LIVING, BEDROOM, KITCHEN], ...B5 }),
  item('miroirRond',          'decor', 'mur',     60, 60,  { rooms: [BATH, BEDROOM, LIVING], ...B5 }),
  item('boiteMouchoirs',      'decor', 'surface', 15, 15,  { rooms: [BEDROOM, LIVING, BATH], ...B5 }),
  item('tableauEclats',       'paintings', 'mur', 55, 150, { rooms: [LIVING, BEDROOM, STUDY], ...B5 }),
  item('tableauCollines',     'paintings', 'mur', 45, 150, { rooms: [LIVING, BEDROOM, STUDY], ...B5 }),
  item('tableauPinceaux',     'paintings', 'mur', 60, 140, { rooms: [LIVING, BEDROOM, STUDY], ...B5 }),
  item('toileTropicale',      'paintings', 'mur', 50, 60,  { rooms: [LIVING, BEDROOM], ...B5 }),
  item('triptyque',           'paintings', 'mur', 50, 120, { rooms: [LIVING, BEDROOM, STUDY], ...B5 }),
  item('geranium',            'plants', 'surface', 35, 15, B5),
  item('jonquilles',          'plants', 'surface', 40, 15, B5),
  item('lavande',             'plants', 'surface', 40, 15, B5),
  item('pensees',             'plants', 'surface', 30, 12, B5),
  item('begoniaRouge',        'plants', 'surface', 35, 15, B5),
  item('marguerites',         'plants', 'surface', 35, 15, B5),
  item('potFleursChamps',     'plants', 'surface', 40, 25, B5),
  item('myosotis',            'plants', 'surface', 35, 15, B5),
  item('wcBlanc',             'bath', 'sol',  80,  200, { rooms: [BATH], group: 'wc', swatch: '#F4F4F2', ...B5 }),
  item('wcVert',              'bath', 'sol',  80,  250, { rooms: [BATH], group: 'wc', swatch: '#86C2A8', ...B5 }),
  item('wcSuspendu',          'bath', 'mur',  100, 350, { rooms: [BATH], ...B5 }),
  item('cabineDouche',        'bath', 'sol',  200, 600, { rooms: [BATH], ...B5 }),
  item('colonneDouche',       'bath', 'mur',  130, 300, { rooms: [BATH], ...B5 }),
  item('rideauDouche',        'bath', 'mur',  180, 25,  { rooms: [BATH], ...B5 }),
  item('panierDouche',        'bath', 'mur',  45,  25,  { rooms: [BATH], ...B5 }),
  item('baignoirePattesCorail', 'bath', 'sol', 105, 1300, { rooms: [BATH], group: 'baignoirePattes', swatch: '#E06A5A', ...B5 }),
  item('vasqueBleue',         'bath', 'sol',  95,  500, { rooms: [BATH], group: 'vasqueMeuble', swatch: '#3767A8', ...B5 }),
  item('lavaboColonne',       'bath', 'sol',  90,  150, { rooms: [BATH], ...B5 }),
  item('miroirLumineux',      'bath', 'mur',  80,  150, { rooms: [BATH], glow: true, ...B5 }),
  item('armoireToilette',     'bath', 'sol',  170, 300, { rooms: [BATH], ...B5 }),
  item('secheServiettes',     'bath', 'mur',  100, 200, { rooms: [BATH], ...B5 }),
  item('fenetreBlanche',        'windows', 'mur', 120, 400, { group: 'fenetreBattants', swatch: '#F4F4F2', ...B5 }),
  item('fenetreCintreeBlanche', 'windows', 'mur', 150, 700, { group: 'fenetreCintree', swatch: '#F1ECE2', ...B5 }),
  item('fenetreCoulissanteAlu', 'windows', 'mur', 110, 600, { group: 'fenetreCoulissante', swatch: '#A9B4BE', ...B5 }),
  item('hublot',                'windows', 'mur', 60,  300, B5),

  // ── The garden's objects and trees (pictures in public/reserve/garden/).
  outdoor('lantern',       176, 150, { glow: true }),
  outdoor('bench',         88,  300),
  outdoor('pond',          74,  600),
  outdoor('benchStone',    80,  400),
  outdoor('arch',          230, 250),
  outdoor('swing',         210, 400),
  outdoor('fountain',      125, 800),
  outdoor('birdbath',      85,  120),
  outdoor('wallFountain',  80,  250),
  outdoor('candleLantern', 65,  40,  { glow: true }),
  outdoor('wallLantern',   55,  60,  { glow: true }),
  outdoor('solarLight',    55,  15,  { glow: true }),
  outdoor('firePit',       65,  250, { glow: true }),
  outdoor('sundial',       90,  120),
  outdoor('birdhouse',     160, 40),
  outdoor('oak',        340, 600,  { tree: true }),
  outdoor('birch',      370, 400,  { tree: true }),
  outdoor('pine',       380, 500,  { tree: true }),
  outdoor('willow',     340, 600,  { tree: true }),
  outdoor('maple',      300, 600,  { tree: true }),
  outdoor('olive',      300, 800,  { tree: true }),
  outdoor('cypress',    370, 300,  { tree: true }),
  outdoor('palm',       380, 900,  { tree: true }),
  outdoor('ginkgo',     340, 700,  { tree: true }),
  outdoor('cherry',     330, 600,  { tree: true }),
  outdoor('baobab',     355, 1500, { tree: true }),
  outdoor('chestnut',   355, 600,  { tree: true }),
  outdoor('cedar',      355, 800,  { tree: true }),
  outdoor('eucalyptus', 380, 500,  { tree: true }),
  outdoor('poplar',     380, 300,  { tree: true }),
  // deco-05: bushes and flower beds
  outdoor('flowerBush',    90,  40, B5),
  outdoor('hydrangea',     100, 50, B5),
  outdoor('boxwood',       80,  60, B5),
  outdoor('goldenBush',    100, 40, B5),
  outdoor('flowerBed',     40,  30, B5),
  outdoor('tulipBed',      45,  30, B5),
  outdoor('petuniaBed',    30,  25, B5),
  outdoor('wildflowerBed', 45,  20, B5),

  // ── Christmas collection (assets-src/season-01-christmas-*.png), in the
  // order its window shows them. Only on sale at its dates: lib/seasons.js.
  item('sapinNoel',            'decor',     'sol',     200, 120, { glow: true, rooms: [LIVING], ...XMAS }),
  item('pereNoel',             'decor',     'sol',     110, 90,  { rooms: [LIVING], ...XMAS }),
  item('chemineeBrique',       'furniture', 'sol',     110, 900, { glow: true, rooms: [LIVING], group: 'cheminee', swatch: '#A4523A', ...XMAS }),
  item('chemineePierre',       'furniture', 'sol',     110, 1100, { glow: true, rooms: [LIVING], group: 'cheminee', swatch: '#E4D9C6', ...XMAS }),
  item('cadeauRouge',          'decor',     'sol',     36,  15,  { rooms: [LIVING, BEDROOM], group: 'cadeauNoel', swatch: '#C4262E', ...XMAS }),
  item('cadeauVert',           'decor',     'sol',     40,  15,  { rooms: [LIVING, BEDROOM], group: 'cadeauNoel', swatch: '#2F7A45', ...XMAS }),
  item('cadeauBleu',           'decor',     'sol',     30,  15,  { rooms: [LIVING, BEDROOM], group: 'cadeauNoel', swatch: '#3E9CB0', ...XMAS }),
  item('cadeauOrange',         'decor',     'sol',     33,  15,  { rooms: [LIVING, BEDROOM], group: 'cadeauNoel', swatch: '#EE9A24', ...XMAS }),
  item('cadeauTartan',         'decor',     'sol',     36,  15,  { rooms: [LIVING, BEDROOM], group: 'cadeauNoel', swatch: '#7E9A3E', ...XMAS }),
  item('traineau',             'furniture', 'sol',     95,  350, { rooms: [LIVING], ...XMAS }),
  item('bonhommeNeige',        'decor',     'sol',     130, 40,  { rooms: [LIVING], ...XMAS }),
  item('guirlandeLumineuse',   'lighting',  'mur',     50,  15,  { glow: true, rooms: [LIVING, BEDROOM], group: 'guirlandeLumineuse', swatch: '#F2C14E', ...XMAS }),
  item('guirlandeMulticolore', 'lighting',  'mur',     55,  15,  { glow: true, rooms: [LIVING, BEDROOM], group: 'guirlandeLumineuse', swatch: '#D23B7A', ...XMAS }),
  item('couronneHoux',         'decor',     'mur',     45,  35,  { rooms: [LIVING], ...XMAS }),
  item('chaussetteNoel',       'decor',     'mur',     45,  15,  { rooms: [LIVING, BEDROOM], ...XMAS }),
  item('bouleNoelRouge',       'decor',     'plafond', 24,  8,   { rooms: [LIVING, BEDROOM], group: 'bouleNoel', swatch: '#B8232F', ...XMAS }),
  item('bouleNoelVerte',       'decor',     'plafond', 24,  8,   { rooms: [LIVING, BEDROOM], group: 'bouleNoel', swatch: '#2E6B45', ...XMAS }),
  item('bouleNoelBleue',       'decor',     'plafond', 24,  8,   { rooms: [LIVING, BEDROOM], group: 'bouleNoel', swatch: '#3F8FC0', ...XMAS }),
  item('maisonPainEpices',     'food',      'surface', 28,  25,  { rooms: [KITCHEN, LIVING], ...XMAS }),
  item('casseNoisette',        'decor',     'surface', 40,  35,  { rooms: [LIVING], ...XMAS }),
  item('bouleANeige',          'decor',     'surface', 16,  25,  { rooms: [LIVING, BEDROOM, STUDY], ...XMAS }),
  item('guirlandeSapin',       'decor',     'mur',     60,  35,  { rooms: [LIVING], group: 'guirlandeSapin', swatch: '#2F5D3A', ...XMAS }),
  item('guirlandeCloches',     'decor',     'mur',     62,  40,  { rooms: [LIVING], group: 'guirlandeSapin', swatch: '#D9A441', ...XMAS }),
  item('etoileLumineuse',      'lighting',  'plafond', 60,  30,  { glow: true, rooms: [LIVING, BEDROOM], ...XMAS }),
  item('lanterneNoel',         'decor',     'surface', 38,  30,  { glow: true, rooms: [LIVING], ...XMAS }),
  item('guirlandeDouble',      'lighting',  'mur',     85,  25,  { glow: true, rooms: [LIVING, BEDROOM], ...XMAS }),
  item('trioBoules',           'decor',     'plafond', 35,  20,  { rooms: [LIVING], ...XMAS }),
  item('clochesHoux',          'decor',     'mur',     30,  18,  { rooms: [LIVING], ...XMAS }),
  item('guirlandeEventails',   'decor',     'mur',     65,  20,  { rooms: [LIVING, BEDROOM], ...XMAS }),
  item('cannesSucre',          'food',      'surface', 22,  6,   { rooms: [KITCHEN, LIVING], ...XMAS }),
  item('skis',                 'sport',     'sol',     170, 350, { rooms: [LIVING], ...XMAS }),
  item('bottesFourrees',       'decor',     'sol',     32,  90,  { rooms: [LIVING], ...XMAS }),

  // ── New Year collection (assets-src/season-01-newyear-*.png). The smoke
  // machine, the disco balls and the fireworks are alive: lib/house/objectFx.js.
  item('bouleDisco',           'lighting',   'plafond', 70,  60,  { rooms: [LIVING], group: 'bouleDisco', swatch: '#8FB8E8', ...NEW_YEAR }),
  item('bouleDiscoRose',       'lighting',   'plafond', 70,  60,  { rooms: [LIVING], group: 'bouleDisco', swatch: '#CF9BEA', ...NEW_YEAR }),
  item('machineFumee',         'appliances', 'sol',     32,  120, { rooms: [LIVING], ...NEW_YEAR }),
  item('fontaineFeu',          'decor',      'sol',     90,  25,  { glow: true, rooms: [LIVING], ...NEW_YEAR }),
  item('ballons2027',          'decor',      'mur',     55,  20,  { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('neon2027',             'lighting',   'surface', 30,  45,  { glow: true, rooms: [LIVING, BEDROOM, STUDY], ...NEW_YEAR }),
  item('enceinteScene',        'music',      'sol',     80,  280, { rooms: [LIVING], group: 'enceinteFete', swatch: '#E0508F', ...NEW_YEAR }),
  item('enceinteBleue',        'music',      'sol',     75,  200, { rooms: [LIVING, BEDROOM], group: 'enceinteFete', swatch: '#4A7FE0', ...NEW_YEAR }),
  item('ballonsFete',          'decor',      'sol',     130, 12,  { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('ciergeRose',           'decor',      'surface', 35,  5,   { glow: true, rooms: [LIVING], group: 'ciergeMagique', swatch: '#D97BE4', ...NEW_YEAR }),
  item('ciergeCorail',         'decor',      'surface', 35,  5,   { glow: true, rooms: [LIVING], group: 'ciergeMagique', swatch: '#F07A68', ...NEW_YEAR }),
  item('lampionsPapier',       'lighting',   'plafond', 75,  20,  { glow: true, rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('guirlandePastel',      'lighting',   'mur',     50,  18,  { glow: true, rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('fanions',              'decor',      'mur',     45,  8,   { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('horlogeMinuit',        'decor',      'surface', 14,  30,  { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('reveilMinuit',         'decor',      'surface', 20,  25,  { rooms: [BEDROOM], ...NEW_YEAR }),
  item('lanceConfettis',       'decor',      'surface', 30,  8,   { rooms: [LIVING], ...NEW_YEAR }),
  item('trompette2027',        'decor',      'surface', 25,  5,   { rooms: [LIVING], ...NEW_YEAR }),
  item('chapeau2027',          'decor',      'surface', 25,  5,   { rooms: [LIVING], ...NEW_YEAR }),
  item('lunettes2027',         'decor',      'surface', 12,  6,   { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('flutesFete',           'kitchenware', 'surface', 22, 20,  { rooms: [KITCHEN, LIVING], ...NEW_YEAR }),
  item('bouteille2027',        'food',       'surface', 45,  15,  { rooms: [KITCHEN, LIVING], ...NEW_YEAR }),
  item('calendrier2027',       'hobbies',    'surface', 18,  12,  { rooms: [STUDY], ...NEW_YEAR }),
  item('rosette2027',          'decor',      'mur',     35,  8,   { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
  item('cadeauEtoiles',        'decor',      'sol',     35,  15,  { rooms: [LIVING, BEDROOM], ...NEW_YEAR }),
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

// ── Retired furniture ──────────────────────────────────────────────────────

/**
 * Furniture taken out of the shop: id → its base price. First the whole first
 * collection, then the four photo frames of the second one (photos of people:
 * cadreFamille, cadrePlage, cadreDouble, cadreOvale). These ids are no longer
 * sold or drawn (the scene skips an id it does not know), and must never be
 * reused for a new item: accounts still hold them, untouched, in
 * `purchasedCounts` and `placedItems`. The prices are kept for the refund
 * (retiredRefundCoins), paid once per account since 2026-12-11.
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
  // second collection: the photo frames
  cadreFamille: 40, cadrePlage: 40, cadreDouble: 55, cadreOvale: 45,
};

/**
 * What an account paid for its retired furniture: every copy at the price it
 * cost then (the base price, +PRICE_STEP per copy already owned, as
 * dynamicPrice charges). Paid back once (PageReserve, `retiredRefund`);
 * the copies stay in the data, untouched.
 * @param {object} purchasedCounts  { [itemId]: copies bought }
 * @returns {number} coins
 */
export function retiredRefundCoins(purchasedCounts = {}) {
  let coins = 0;
  for (const [id, price] of Object.entries(RETIRED_PRICES)) {
    const copies = Math.max(0, Math.min(100, Math.round(Number(purchasedCounts?.[id]) || 0)));
    for (let k = 0; k < copies; k += 1) coins += Math.round(price * (1 + k * PRICE_STEP));
  }
  return coins;
}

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
