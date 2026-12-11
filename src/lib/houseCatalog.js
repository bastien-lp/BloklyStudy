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
export const SHOP_CATEGORIES = [
  'furniture', 'bath', 'appliances', 'lighting', 'kitchenware', 'food',
  'windows', 'paintings', 'decor', 'plants', 'household', 'hobbies',
];

/** Where an item goes, in the order the shop's filter shows them. */
export const PLACEMENTS = ['sol', 'mur', 'surface', 'plafond'];

/** The delivery currently shown as new in the shop. Bump it with the next batch. */
export const NEW_BATCH = 'deco-03';

const D = asset('reserve/deco/');

// Room kinds, short, for the `rooms` hints below.
const LIVING = 'living', BEDROOM = 'bedroom', STUDY = 'study', KITCHEN = 'kitchen', BATH = 'bathroom';

/** One catalogue entry; the picture is named after the id. */
const item = (id, cat, type, h, price, more = {}) => ({ id, image: `${D}${id}.png`, cat, type, h, price, ...more });
const B2 = { batch: 'deco-02' };
const B3 = { batch: 'deco-03' };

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
  item('machineACoudre', 'hobbies',   'surface', 32,  100, { rooms: [STUDY], group: 'machineACoudre', swatch: '#E3A8A0', batch: 'deco-01' }),
  item('bottes',         'decor',     'sol',     28,  45,  { rooms: [LIVING], batch: 'deco-01' }),
  item('parapluie',      'decor',     'sol',     90,  40,  { rooms: [LIVING], group: 'parapluie', swatch: '#D9A27C', batch: 'deco-01' }),
  item('theiere',        'kitchenware', 'surface', 20, 40, { rooms: [KITCHEN], batch: 'deco-01' }),
  item('panierOsier',    'decor',     'sol',     45,  50,  { rooms: [LIVING, BATH], batch: 'deco-01' }),
  item('lampeBureau',    'lighting',  'surface', 45,  60,  { rooms: [STUDY], group: 'lampeBureau', swatch: '#E2B65A', batch: 'deco-01', glow: true }),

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
  item('diffuseur',               'appliances', 'surface', 18,  35,  { rooms: [BEDROOM, LIVING, BATH], group: 'diffuseur', swatch: '#EFE3D3', ...B2 }),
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

  // On the walls (the photo frames of this delivery are retired: RETIRED_PRICES).
  item('horlogeBois',     'decor',     'mur', 30,  45, { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#C89A5E', ...B2 }),
  item('horlogeSauge',     'decor',     'mur', 30,  45, { rooms: [LIVING, KITCHEN, STUDY], group: 'horloge', swatch: '#8FA98A', ...B2 }),
  item('horlogeRomaine',   'decor',     'mur', 45,  60, { rooms: [LIVING, STUDY], ...B2 }),
  item('horlogeArche',     'decor',     'mur', 32,  50, { rooms: [KITCHEN, LIVING], ...B2 }),
  item('rideauxEmbrasses', 'decor',     'mur', 200, 60, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E8DCC4', ...B2 }),
  item('rideauxRoses',     'decor',     'mur', 200, 60, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#E3A391', ...B2 }),
  item('rideauxSauge',     'decor',     'mur', 200, 60, { rooms: [LIVING, BEDROOM], group: 'rideaux', swatch: '#7E9C7A', ...B2 }),
  item('storeBateau',      'decor',     'mur', 110, 55, { rooms: [KITCHEN, BEDROOM, LIVING], ...B2 }),

  // ── Batch deco-03 (assets-src/deco-batch-03-*.png). A bed stands about
  // 110 cm at its headboard, a sofa 80–90 cm, a bathtub with its tap 1–1.2 m.
  item('litChene',        'furniture', 'sol', 110, 140, { rooms: [BEDROOM], ...B3 }),
  item('litBarreaux',     'furniture', 'sol', 110, 140, { rooms: [BEDROOM], ...B3 }),
  item('litTerracotta',   'furniture', 'sol', 105, 150, { rooms: [BEDROOM], ...B3 }),
  item('litBaldaquin',    'furniture', 'sol', 200, 180, { rooms: [BEDROOM], ...B3 }),
  item('litVelours',      'furniture', 'sol', 115, 160, { rooms: [BEDROOM], ...B3 }),
  item('litRotin',        'furniture', 'sol', 125, 150, { rooms: [BEDROOM], ...B3 }),
  item('litBouclette',    'furniture', 'sol', 105, 150, { rooms: [BEDROOM], ...B3 }),
  item('litMetal',        'furniture', 'sol', 115, 140, { rooms: [BEDROOM], ...B3 }),
  item('canapeMoutarde',  'furniture', 'sol', 82,  130, { rooms: [LIVING], ...B3 }),
  item('canapeBleu',      'furniture', 'sol', 90,  130, { rooms: [LIVING], ...B3 }),
  item('canapeGris',      'furniture', 'sol', 88,  120, { rooms: [LIVING], ...B3 }),
  item('canapeBouclette', 'furniture', 'sol', 75,  140, { rooms: [LIVING], ...B3 }),
  item('canapeCognac',    'furniture', 'sol', 82,  150, { rooms: [LIVING], ...B3 }),
  item('canapeRouille',   'furniture', 'sol', 78,  140, { rooms: [LIVING], ...B3 }),
  item('canapeVert',      'furniture', 'sol', 85,  130, { rooms: [LIVING], ...B3 }),
  item('canapeRose',      'furniture', 'sol', 88,  120, { rooms: [LIVING], ...B3 }),
  item('armoireRotin',       'furniture', 'sol', 170, 120, { rooms: [BATH, BEDROOM, LIVING], ...B3 }),
  item('etagereArche',       'furniture', 'sol', 180, 130, { rooms: [LIVING, BATH], ...B3 }),
  item('bancBois',           'furniture', 'sol', 48,  60,  { rooms: [BATH, LIVING, BEDROOM], ...B3 }),
  item('portemanteauCourbe', 'furniture', 'sol', 180, 70,  { rooms: [LIVING, BEDROOM], ...B3 }),
  item('malleBois',          'furniture', 'sol', 45,  80,  { rooms: [BEDROOM, LIVING], ...B3 }),
  item('malleOsier',         'furniture', 'sol', 45,  70,  { rooms: [BEDROOM, BATH], ...B3 }),

  // Bathroom.
  item('vasqueCannelee',      'bath', 'mur',     60,  90,  { rooms: [BATH], ...B3 }),
  item('vasqueVerte',         'bath', 'sol',     95,  100, { rooms: [BATH], ...B3 }),
  item('vasqueDouble',        'bath', 'sol',     105, 130, { rooms: [BATH], ...B3 }),
  item('vasqueConsole',       'bath', 'sol',     105, 100, { rooms: [BATH], ...B3 }),
  item('baignoireIlot',       'bath', 'sol',     120, 150, { rooms: [BATH], ...B3 }),
  item('baignoireTerracotta', 'bath', 'sol',     120, 160, { rooms: [BATH], ...B3 }),
  item('baignoirePattes',     'bath', 'sol',     105, 170, { rooms: [BATH], ...B3 }),
  item('baignoireNoire',      'bath', 'sol',     100, 160, { rooms: [BATH], ...B3 }),
  item('echelleServiettes',   'bath', 'sol',     160, 45,  { rooms: [BATH], ...B3 }),
  item('miroirArche',         'bath', 'mur',     80,  70,  { rooms: [BATH, BEDROOM], ...B3 }),
  item('gobeletBrosses',      'bath', 'surface', 20,  15,  { rooms: [BATH], ...B3 }),
  item('distributeurSavon',   'bath', 'surface', 20,  15,  { rooms: [BATH, KITCHEN], ...B3 }),
  item('porteSavon',          'bath', 'surface', 8,   10,  { rooms: [BATH], ...B3 }),
  item('derouleurPapier',     'bath', 'mur',     18,  15,  { rooms: [BATH], ...B3 }),
  item('brosseWC',            'bath', 'sol',     40,  15,  { rooms: [BATH], ...B3 }),
  item('boiteCannelee',       'bath', 'surface', 15,  15,  { rooms: [BATH], ...B3 }),
  item('anneauServiette',     'bath', 'surface', 35,  25,  { rooms: [BATH], ...B3 }),
  item('secheCheveux',        'bath', 'mur',     30,  35,  { rooms: [BATH, BEDROOM], ...B3 }),
  item('miroirGrossissant',   'bath', 'surface', 35,  35,  { rooms: [BATH, BEDROOM], ...B3 }),
  item('serviettesRoulees',   'bath', 'surface', 18,  20,  { rooms: [BATH], ...B3 }),
  item('flaconsDouche',       'bath', 'surface', 22,  20,  { rooms: [BATH], ...B3 }),
  item('plateauBain',         'bath', 'surface', 10,  20,  { rooms: [BATH], ...B3 }),
  item('poubellePedale',      'bath', 'sol',     35,  20,  { rooms: [BATH, KITCHEN], ...B3 }),

  // Lamps on the floor and on furniture.
  item('lampadaireArc',     'lighting', 'sol',     185, 95, { glow: true, rooms: [LIVING], ...B3 }),
  item('lampadaireTrepied', 'lighting', 'sol',     160, 80, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('lampadaireLed',     'lighting', 'sol',     150, 70, { glow: true, rooms: [LIVING, BEDROOM, STUDY], ...B3 }),
  item('lampadaireSpots',   'lighting', 'sol',     165, 85, { glow: true, rooms: [LIVING, STUDY], ...B3 }),
  item('lampadaireGlobes',  'lighting', 'sol',     160, 95, { glow: true, rooms: [LIVING], ...B3 }),
  item('lampadairePlisse',  'lighting', 'sol',     160, 80, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('lampadaireRotin',   'lighting', 'sol',     160, 90, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('lampeBureauSauge',  'lighting', 'surface', 45,  60, { glow: true, rooms: [STUDY], group: 'lampeBureau', swatch: '#8FA98A', ...B3 }),
  item('lampeTerracotta',   'lighting', 'surface', 50,  50, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),
  item('lampeGlobeLaiton',  'lighting', 'surface', 32,  55, { glow: true, rooms: [BEDROOM, LIVING, STUDY], ...B3 }),
  item('lampeChevet',       'lighting', 'surface', 50,  45, { glow: true, rooms: [BEDROOM], ...B3 }),
  item('lampeChampignon',   'lighting', 'surface', 45,  55, { glow: true, rooms: [BEDROOM, STUDY], ...B3 }),
  item('lampeArticulee',    'lighting', 'surface', 50,  55, { glow: true, rooms: [STUDY], ...B3 }),
  item('lampeVerre',        'lighting', 'surface', 30,  45, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),
  item('lampeArche',        'lighting', 'surface', 35,  60, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),
  item('lampeCage',         'lighting', 'surface', 50,  50, { glow: true, rooms: [BEDROOM, LIVING], ...B3 }),

  // Appliances.
  item('televiseur',          'appliances', 'surface', 65, 120, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('barreSon',            'appliances', 'surface', 40, 90,  { rooms: [LIVING], ...B3 }),
  item('radioVintage',        'appliances', 'surface', 32, 70,  { rooms: [LIVING, KITCHEN], ...B3 }),
  item('radioCompacte',       'appliances', 'surface', 20, 45,  { rooms: [KITCHEN, LIVING, BATH], ...B3 }),
  item('ventilateurVintage',  'appliances', 'surface', 45, 55,  { rooms: [BEDROOM, STUDY, LIVING], ...B3 }),
  item('diffuseurTerracotta', 'appliances', 'surface', 18, 35,  { rooms: [BEDROOM, LIVING, BATH], group: 'diffuseur', swatch: '#C9805E', ...B3 }),

  // Kitchenware and food, on a worktop or a table (seen a little from above, as plates are).
  item('bouilloireSifflet', 'kitchenware', 'surface', 22, 30, { rooms: [KITCHEN], ...B3 }),
  item('balanceCuisine',    'kitchenware', 'surface', 28, 35, { rooms: [KITCHEN], ...B3 }),
  item('cafetierePiston',   'kitchenware', 'surface', 22, 25, { rooms: [KITCHEN], ...B3 }),
  item('burger',        'food', 'surface', 14, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('ramen',         'food', 'surface', 16, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('fraisier',      'food', 'surface', 14, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pizza',         'food', 'surface', 10, 25, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('salade',        'food', 'surface', 13, 15, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pancakes',      'food', 'surface', 16, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pouletRoti',    'food', 'surface', 18, 30, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('pates',         'food', 'surface', 11, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('tartineAvocat', 'food', 'surface', 9,  15, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('tacos',         'food', 'surface', 9,  20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('veloute',       'food', 'surface', 12, 15, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('viennoiseries', 'food', 'surface', 10, 15, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('brochettes',    'food', 'surface', 10, 20, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('saumon',        'food', 'surface', 10, 25, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('bolFruits',     'food', 'surface', 12, 15, { rooms: [KITCHEN, LIVING], ...B3 }),

  // Windows, hung on a wall like a frame (their panes are glazed when cut).
  item('fenetreNoire',       'windows', 'mur', 120, 60,  B3),
  item('fenetreCintree',     'windows', 'mur', 150, 90,  B3),
  item('oeilDeBoeuf',        'windows', 'mur', 70,  70,  B3),
  item('fenetreFixe',        'windows', 'mur', 140, 70,  B3),
  item('porteFenetre',       'windows', 'mur', 230, 130, B3),
  item('fenetreBandeau',     'windows', 'mur', 60,  60,  B3),
  item('fenetreAtelier',     'windows', 'mur', 140, 90,  B3),
  item('fenetreGuillotine',  'windows', 'mur', 120, 80,  B3),
  item('fenetreOctogone',    'windows', 'mur', 70,  70,  B3),
  item('demiLune',           'windows', 'mur', 55,  60,  B3),
  item('fenetreCoulissante', 'windows', 'mur', 110, 80,  B3),
  item('fenetreSauge',       'windows', 'mur', 120, 80,  B3),
  item('fenetreEtroite',     'windows', 'mur', 150, 60,  B3),
  item('fenetreAsymetrique', 'windows', 'mur', 130, 80,  B3),
  item('fenetreGothique',    'windows', 'mur', 140, 90,  B3),

  // Paintings.
  item('tableauAbstrait',    'paintings', 'mur', 50, 50, B3),
  item('tableauFeuillage',   'paintings', 'mur', 55, 45, B3),
  item('tableauGeometrique', 'paintings', 'mur', 50, 55, B3),
  item('tableauDunes',       'paintings', 'mur', 40, 50, B3),
  item('tableauVisage',      'paintings', 'mur', 55, 55, B3),
  item('tableauNatureMorte', 'paintings', 'mur', 50, 55, B3),
  item('tableauArcades',     'paintings', 'mur', 60, 60, B3),
  item('tableauFeuilles',    'paintings', 'mur', 50, 50, B3),
  item('tableauEucalyptus',  'paintings', 'mur', 55, 45, B3),
  item('tableauMer',         'paintings', 'mur', 45, 60, B3),
  item('tableauArcs',        'paintings', 'mur', 55, 50, B3),
  item('tableauLunes',       'paintings', 'mur', 50, 55, B3),
  item('tableauHirondelles', 'paintings', 'mur', 55, 50, B3),
  item('tableauFauteuil',    'paintings', 'mur', 55, 50, B3),
  item('tableauMontagnes',   'paintings', 'mur', 42, 55, B3),
  item('toileAbstraite',     'paintings', 'mur', 55, 45, B3),
  item('tableauBouquet',     'paintings', 'mur', 60, 55, B3),

  // Decor: on the walls.
  item('corbeilleMurale',   'decor', 'mur', 45,  40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('miroirGalet',       'decor', 'mur', 70,  60, { rooms: [BEDROOM, BATH, LIVING], ...B3 }),
  item('tentureMurale',     'decor', 'mur', 75,  45, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('barometre',         'decor', 'mur', 55,  45, { rooms: [LIVING, STUDY], ...B3 }),
  item('porteClesEtagere',  'decor', 'mur', 20,  25, { rooms: [LIVING], ...B3 }),
  item('porteClesCourrier', 'decor', 'mur', 25,  30, { rooms: [LIVING], ...B3 }),
  item('porteClesAnneau',   'decor', 'mur', 30,  25, { rooms: [LIVING], ...B3 }),
  item('porteClesPoche',    'decor', 'mur', 25,  25, { rooms: [LIVING], ...B3 }),
  item('pateresBois',       'decor', 'mur', 12,  20, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('pateresLaiton',     'decor', 'mur', 12,  25, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('pateresTrio',       'decor', 'mur', 12,  20, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('organiseurEntree',  'decor', 'mur', 30,  40, { rooms: [LIVING], ...B3 }),
  item('cintreBois',        'decor', 'mur', 22,  10, { rooms: [BEDROOM], group: 'cintre', swatch: '#C89A5E', ...B3 }),
  item('cintreVelours',     'decor', 'mur', 22,  10, { rooms: [BEDROOM], group: 'cintre', swatch: '#E3A8A0', ...B3 }),
  item('cintreFil',         'decor', 'mur', 22,  10, { rooms: [BEDROOM], group: 'cintre', swatch: '#C9A54A', ...B3 }),
  item('housseVetement',    'decor', 'mur', 100, 35, { rooms: [BEDROOM], ...B3 }),

  // Decor: on the floor.
  item('vasePalme',            'decor', 'sol', 75, 50, { rooms: [LIVING], ...B3 }),
  item('pileCoussins',         'decor', 'sol', 40, 40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('porteRevues',          'decor', 'sol', 40, 35, { rooms: [LIVING], ...B3 }),
  item('porteParapluieNoir',   'decor', 'sol', 50, 35, { rooms: [LIVING], ...B3 }),
  item('porteParapluieCreme',  'decor', 'sol', 75, 40, { rooms: [LIVING], ...B3 }),
  item('porteParapluieLaiton', 'decor', 'sol', 60, 40, { rooms: [LIVING], ...B3 }),
  item('parapluieNoir',        'decor', 'sol', 90, 40, { rooms: [LIVING], group: 'parapluie', swatch: '#2E2E33', ...B3 }),
  item('boitesEmpilees',       'decor', 'sol', 45, 35, { rooms: [BEDROOM, STUDY], ...B3 }),

  // Decor: on furniture.
  item('vaseOndule',         'decor', 'surface', 30, 35, { rooms: [LIVING], ...B3 }),
  item('sculptureNoeud',     'decor', 'surface', 30, 45, { rooms: [LIVING, STUDY], ...B3 }),
  item('chandelierTrois',    'decor', 'surface', 30, 35, { glow: true, rooms: [LIVING], ...B3 }),
  item('coupeCannelee',      'decor', 'surface', 14, 25, { rooms: [LIVING, KITCHEN], ...B3 }),
  item('horlogePoser',       'decor', 'surface', 24, 45, { rooms: [LIVING, BEDROOM, STUDY], ...B3 }),
  item('horlogeTerrazzo',    'decor', 'surface', 25, 45, { rooms: [LIVING, BEDROOM, STUDY], ...B3 }),
  item('lanterneBougie',     'decor', 'surface', 30, 35, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('serreLivresArche',   'decor', 'surface', 22, 35, { rooms: [LIVING, STUDY], ...B3 }),
  item('porteEncens',        'decor', 'surface', 25, 15, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('clocheFleurs',       'decor', 'surface', 30, 40, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('mobileLaiton',       'decor', 'surface', 40, 50, { rooms: [LIVING, STUDY], ...B3 }),
  item('brocOcre',           'decor', 'surface', 25, 30, { rooms: [KITCHEN, LIVING], ...B3 }),
  item('telephoneCadran',    'decor', 'surface', 15, 35, { rooms: [LIVING, STUDY], ...B3 }),
  item('plaidSangle',        'decor', 'surface', 25, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('dessousVerre',       'decor', 'surface', 10, 15, { rooms: [LIVING, KITCHEN], ...B3 }),
  item('porteTelecommandes', 'decor', 'surface', 15, 15, { rooms: [LIVING], ...B3 }),
  item('bougieAllumettes',   'decor', 'surface', 12, 20, { glow: true, rooms: [LIVING, BEDROOM, BATH], ...B3 }),
  item('bougiePilier',       'decor', 'surface', 14, 15, { glow: true, rooms: [LIVING, BEDROOM, BATH], ...B3 }),
  item('bougiePot',          'decor', 'surface', 12, 15, { glow: true, rooms: [LIVING, BEDROOM, BATH], ...B3 }),
  item('bougeoir',           'decor', 'surface', 28, 20, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('bougieTroisMeches',  'decor', 'surface', 12, 25, { glow: true, rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinMoutarde',    'decor', 'surface', 42, 25, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinNoeud',       'decor', 'surface', 30, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinSauge',       'decor', 'surface', 42, 25, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('coussinFrange',      'decor', 'surface', 35, 25, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidTricot',        'decor', 'surface', 20, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidTerracotta',    'decor', 'surface', 25, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidRoule',         'decor', 'surface', 25, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('plaidMoutarde',      'decor', 'surface', 25, 30, { rooms: [LIVING, BEDROOM], ...B3 }),
  item('reveilSauge',        'decor', 'surface', 16, 20, { rooms: [BEDROOM], ...B3 }),
  item('reveilDigital',      'decor', 'surface', 10, 25, { rooms: [BEDROOM], ...B3 }),
  item('reveilTerracotta',   'decor', 'surface', 13, 20, { rooms: [BEDROOM], ...B3 }),
  item('reveilNoir',         'decor', 'surface', 13, 20, { rooms: [BEDROOM], ...B3 }),
  item('porteBijouxT',       'decor', 'surface', 30, 25, { rooms: [BEDROOM], ...B3 }),
  item('coffretBijoux',      'decor', 'surface', 15, 30, { rooms: [BEDROOM], ...B3 }),
  item('porteBijouxArche',   'decor', 'surface', 30, 30, { rooms: [BEDROOM], ...B3 }),
  item('boiteBijouxRose',    'decor', 'surface', 10, 20, { rooms: [BEDROOM], ...B3 }),
  item('boiteRangement',     'decor', 'surface', 25, 25, { rooms: [BEDROOM, STUDY], ...B3 }),
  item('coffretBois',        'decor', 'surface', 20, 30, { rooms: [STUDY, LIVING], ...B3 }),

  // Plants: in pots, and hanging from the ceiling (their cord included).
  item('monsteraPied',    'plants', 'sol',     90,  70, B3),
  item('sansevieria',     'plants', 'sol',     70,  50, B3),
  item('fougereNid',      'plants', 'sol',     65,  50, B3),
  item('ficusLyrata',     'plants', 'sol',     130, 90, B3),
  item('pileaPied',       'plants', 'sol',     55,  45, B3),
  item('strelitzia',      'plants', 'sol',     110, 85, B3),
  item('caoutchouc',      'plants', 'sol',     90,  70, B3),
  item('palmierPanier',   'plants', 'sol',     110, 80, B3),
  item('monsteraTuteur',  'plants', 'sol',     80,  65, B3),
  item('calathea',        'plants', 'surface', 50,  40, B3),
  item('zamioculcas',     'plants', 'surface', 55,  40, B3),
  item('collierPerles',   'plants', 'surface', 40,  35, B3),
  item('spathiphyllum',   'plants', 'surface', 50,  40, B3),
  item('aloeVera',        'plants', 'surface', 40,  30, B3),
  item('begoniaMaculata', 'plants', 'surface', 50,  40, B3),
  item('arbreJade',       'plants', 'surface', 40,  35, B3),
  item('perlesSuspendues',     'plants', 'plafond', 90,  50, B3),
  item('pothosMacrame',        'plants', 'plafond', 100, 55, B3),
  item('coeursSuspendus',      'plants', 'plafond', 90,  55, B3),
  item('queueDane',            'plants', 'plafond', 90,  50, B3),
  item('plantAraignee',        'plants', 'plafond', 90,  50, B3),
  item('lierreSuspendu',       'plants', 'plafond', 95,  50, B3),
  item('misereSuspendue',      'plants', 'plafond', 90,  50, B3),
  item('philodendronSuspendu', 'plants', 'plafond', 95,  55, B3),
  item('fougereSuspendue',     'plants', 'plafond', 95,  55, B3),
  item('cactusSuspendu',       'plants', 'plafond', 90,  55, B3),
  item('hoyaSuspendu',         'plants', 'plafond', 95,  60, B3),
  item('pothosSatin',          'plants', 'plafond', 95,  55, B3),
  item('peperomiaSuspendu',    'plants', 'plafond', 95,  50, B3),
  item('rhipsalisSuspendu',    'plants', 'plafond', 95,  55, B3),
  item('nepenthesSuspendu',    'plants', 'plafond', 90,  65, B3),

  // Household: cleaning, laundry, tools.
  item('balai',               'household', 'sol',     130, 20, { rooms: [KITCHEN, BATH], ...B3 }),
  item('serpilliere',         'household', 'sol',     125, 20, { rooms: [KITCHEN, BATH], ...B3 }),
  item('seauZinc',            'household', 'sol',     30,  20, { rooms: [KITCHEN, BATH], ...B3 }),
  item('pelleBalayette',      'household', 'mur',     30,  15, { rooms: [KITCHEN], ...B3 }),
  item('etendoir',            'household', 'sol',     100, 35, { rooms: [BATH], ...B3 }),
  item('etendoirChaussettes', 'household', 'mur',     45,  15, { rooms: [BATH], ...B3 }),
  item('boitePinces',         'household', 'surface', 15,  10, { rooms: [BATH], ...B3 }),
  item('escabeauBois',        'household', 'sol',     110, 50, { rooms: [KITCHEN, STUDY], ...B3 }),
  item('caisseOutils',        'household', 'sol',     30,  40, { rooms: [STUDY], ...B3 }),
  item('marchepied',          'household', 'sol',     45,  35, { rooms: [KITCHEN, BATH], ...B3 }),
  item('aspirateurBalai',     'household', 'sol',     115, 90, { rooms: [LIVING, KITCHEN], ...B3 }),
  item('boiteBambou',         'household', 'surface', 20,  20, { rooms: [BATH, KITCHEN], ...B3 }),
  item('pateresMenage',       'household', 'mur',     50,  25, { rooms: [KITCHEN, BATH], ...B3 }),

  // Hobbies and the desk.
  item('machineACoudreSauge', 'hobbies', 'surface', 32, 100, { rooms: [STUDY], group: 'machineACoudre', swatch: '#9CC3AE', ...B3 }),
  item('globeTerrestre',      'hobbies', 'surface', 45, 55,  { rooms: [STUDY, LIVING], ...B3 }),
  item('tourneDisqueValise',  'hobbies', 'surface', 20, 80,  { rooms: [LIVING, BEDROOM], ...B3 }),
  item('platine',             'hobbies', 'surface', 15, 85,  { rooms: [LIVING], ...B3 }),
  item('bacVinyles',          'hobbies', 'sol',     35, 45,  { rooms: [LIVING], ...B3 }),
  item('livresSerreLivres',   'hobbies', 'surface', 25, 35,  { rooms: [STUDY, LIVING], ...B3 }),
  item('pileLivres',          'hobbies', 'surface', 18, 25,  { rooms: [STUDY, LIVING, BEDROOM], ...B3 }),
  item('porteRevuesBois',     'hobbies', 'surface', 30, 20,  { rooms: [STUDY], ...B3 }),
  item('planning',            'hobbies', 'mur',     35, 15,  { rooms: [STUDY], ...B3 }),
  item('potCrayons',          'hobbies', 'surface', 18, 15,  { rooms: [STUDY], ...B3 }),
  item('organiseurBureau',    'hobbies', 'surface', 18, 30,  { rooms: [STUDY], ...B3 }),
  item('carnet',              'hobbies', 'surface', 21, 15,  { rooms: [STUDY], ...B3 }),
  item('supportCasque',       'hobbies', 'surface', 28, 60,  { rooms: [STUDY, BEDROOM], ...B3 }),
  item('manette',             'hobbies', 'surface', 15, 60,  { rooms: [LIVING, BEDROOM], ...B3 }),
  item('jeuxSociete',         'hobbies', 'surface', 18, 40,  { rooms: [LIVING], ...B3 }),
  item('chevalet',            'hobbies', 'surface', 40, 55,  { rooms: [STUDY, LIVING], ...B3 }),
  item('potPinceaux',         'hobbies', 'surface', 25, 25,  { rooms: [STUDY], ...B3 }),
  item('instantane',          'hobbies', 'surface', 13, 60,  { rooms: [STUDY, LIVING], ...B3 }),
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
 * `purchasedCounts` and `placedItems`. The prices are kept for a refund,
 * should one be decided (docs/house-system.md §4.3); nothing is refunded or
 * rewritten today.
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
