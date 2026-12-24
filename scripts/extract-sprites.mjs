/**
 * extract-sprites — cuts a sprite sheet into one PNG per object
 * --------------------------------------------------------------------------
 * For the Réserve's furniture (public/reserve/deco/) and garden
 * (public/reserve/garden/, public/reserve/fences/). A sheet is a grid of
 * hand-drawn objects on a TRANSPARENT background; this script:
 *   1. finds every blob of the alpha channel (8-connected, alpha >= --alpha),
 *      so the soft glow of a candle or a lamp stays attached to its object;
 *   2. gives each blob to the grid cell holding its centre (alpha-weighted),
 *      so the parts of one object (a pair of boots, a wheel) become one item,
 *      and drops specks smaller than --min-area pixels and faint blobs whose
 *      mean alpha is under --min-mean (a drop shadow drawn apart under a
 *      cabinet, a haze of speckles: nothing the object is made of);
 *   3. crops each cell's blobs tight, plus a small transparent margin, keeping
 *      only those blobs (a neighbour's glow never leaks into the crop);
 *   4. with --glaze, puts pale glass in the panes of a window (see glaze);
 *      no longer used: windows keep transparent panes, the room opens its
 *      wall behind them (src/lib/house/windowPanes.js);
 *   5. with --no-halo, clears the faint warm haze drawn around a light
 *      (see dehalo) and crops again, for objects that glow in the scene
 *      already (the night glow is drawn by LightingLayer);
 *   6. writes `<outDir>/<name>.png` — never upscaled, never resampled.
 *
 * Usage (no dependency: Node's own zlib reads and writes the PNGs):
 *   node scripts/extract-sprites.mjs <sheet.png> <outDir> --grid 5x3 \
 *     --names a,b,c,...   (row by row, left to right; "-" skips a cell)
 *     [--margin 6] [--alpha 1] [--min-area 40] [--min-mean 0] [--glaze] [--no-halo] [--dry]
 * --dry prints what would be written (boxes, sizes, each part's area and
 * mean alpha) and writes nothing.
 *
 * Batch 01 (assets-src/deco-batch-01.png; the globe cell is skipped, it
 * duplicates the existing `globe` item):
 *   node scripts/extract-sprites.mjs assets-src/deco-batch-01.png public/reserve/deco --grid 5x3 \
 *     --names ordinateur,sacADos,guitare,arrosoir,miroirSurPied,appareilPhoto,livresBougie,velo,machineACoudre,-,bottes,parapluie,theiere,panierOsier,lampeBureau
 *
 * Batch 02 (six 4x4 sheets, assets-src/deco-batch-02-<sheet>.png), each cut with
 *   node scripts/extract-sprites.mjs assets-src/deco-batch-02-<sheet>.png public/reserve/deco \
 *     --grid 4x4 --alpha 24 --min-area 30 --margin 4 --names <the sheet's list>
 * (--alpha 24 leaves out the faint drop shadows drawn under the cabinets).
 * Skipped cells ("-"): seen from above or in three-quarter view, which a
 * front-facing room cannot show (robot vacuum, charging tray, kitchen carts,
 * standing cutlery, cutting board, drying rack, shoe bench, ring pendant,
 * the four rugs), or too close to an item kept (a second brass chandelier,
 * a second cluster of glass pendants, a second black base cabinet, the
 * same white shelving twice). The four photo frames of the wall sheet
 * (cadreFamille, cadrePlage, cadreDouble, cadreOvale) were retired later:
 * they showed photographs of people (RETIRED_PRICES).
 *   lights      lustreGlobes,suspensionDome,lustreSpoutnik,lanternePapier,suspensionCage,suspensionLineaire,lustreCristal,suspensionCloche,-,plafonnierGlobes,suspensionSauge,grappeVerre,-,suspensionOrigami,-,plafonnierBranches
 *   kitchen     caissonTiroirs,meubleEvierMarine,meubleCuisson,caissonSauge,meubleHautVitre,meubleHautCannele,meubleHautCreme,etagereMetal,armoireSauge,colonneFour,buffetNoyer,refrigerateur,ilotSauge,-,buffetTerracotta,etagereBlanche
 *   appliances  enceinte,-,thermostat,videoprojecteur,machineCafe,friteuseAir,bouilloire,extracteurJus,ventilateur,purificateur,diffuseur,lampeAnneau,ecran,-,stationMeteo,deshumidificateur
 *   laundry     laveLingeCreme,laveLingeSauge,colonneLavageTerracotta,colonneLavageMarine,evierTimbre,meubleEvierSauge,armoirePersiennes,vaisselierTerracotta,meubleLinge,ilotMarine,-,-,-,-,-,etagerePaniers
 *   kitchenware corbeilleFruits,-,verres,theiereTerracotta,tasse,potUstensiles,huileVinaigre,moulins,passoire,pileAssiettes,-,mortier,bocalPates,cafetiere,panierPain,saladiers
 *   wall        horlogeBois,horlogeRomaine,horlogeArche,horlogeSauge,cadreFamille,cadrePlage,cadreDouble,cadreOvale,-,-,-,-,rideauxEmbrasses,rideauxRoses,storeBateau,rideauxSauge
 *
 * Batch 03 (seventeen 4x4 sheets, assets-src/deco-batch-03-<sheet>.png), cut
 * like batch 02. The windows sheet was first cut with --glaze, then cut again
 * without it: the panes are transparent on purpose and the scene behind the
 * house shows through them. Skipped cells ("-"): seen from above or
 * in three-quarter view (bay window, bathroom scale, towel rack, laundry
 * cabinet, trolley, sushi board, the four remote controls, the four
 * doormats, power strip, ironing board), or too close to an item already in
 * the shop (tall metal shelving, a second monstera, a second string of
 * pearls, smart speaker, guitar, watering can, desk lamp, laundry baskets,
 * a third radio, an upright vacuum, and the clock, ring sculpture and
 * bookends drawn twice).
 *   beds        litChene,litBarreaux,litTerracotta,litBaldaquin,litVelours,litRotin,litBouclette,litMetal,canapeMoutarde,canapeBleu,canapeGris,canapeBouclette,canapeCognac,canapeRouille,canapeVert,canapeRose
 *   bath        vasqueCannelee,vasqueVerte,vasqueDouble,vasqueConsole,baignoireIlot,baignoireTerracotta,baignoirePattes,baignoireNoire,armoireRotin,etagereArche,-,echelleServiettes,miroirArche,-,bancBois,-
 *   windows     fenetreNoire,fenetreCintree,oeilDeBoeuf,fenetreFixe,-,porteFenetre,fenetreBandeau,fenetreAtelier,fenetreGuillotine,fenetreOctogone,demiLune,fenetreCoulissante,fenetreSauge,fenetreEtroite,fenetreAsymetrique,fenetreGothique
 *   vintage     telephoneCadran,radioVintage,vasePalme,horlogePoser,bouilloireSifflet,balanceCuisine,cafetierePiston,-,tourneDisqueValise,ventilateurVintage,-,portemanteauCourbe,machineACoudreSauge,barometre,globeTerrestre,-
 *   decor       vaseOndule,tableauAbstrait,corbeilleMurale,sculptureNoeud,miroirGalet,chandelierTrois,coupeCannelee,tentureMurale,-,horlogeTerrazzo,lanterneBougie,serreLivresArche,porteEncens,clocheFleurs,mobileLaiton,brocOcre
 *   paintings   tableauFeuillage,tableauGeometrique,tableauDunes,tableauVisage,tableauNatureMorte,tableauArcades,tableauFeuilles,tableauEucalyptus,tableauMer,tableauArcs,tableauLunes,tableauHirondelles,tableauFauteuil,tableauMontagnes,toileAbstraite,tableauBouquet
 *   plants      monsteraPied,sansevieria,fougereNid,ficusLyrata,pileaPied,calathea,zamioculcas,collierPerles,strelitzia,caoutchouc,palmierPanier,monsteraTuteur,spathiphyllum,aloeVera,begoniaMaculata,arbreJade
 *   hanging     perlesSuspendues,pothosMacrame,coeursSuspendus,queueDane,plantAraignee,lierreSuspendu,misereSuspendue,-,philodendronSuspendu,fougereSuspendue,cactusSuspendu,hoyaSuspendu,pothosSatin,peperomiaSuspendu,rhipsalisSuspendu,nepenthesSuspendu
 *   toiletries  gobeletBrosses,distributeurSavon,porteSavon,derouleurPapier,-,brosseWC,boiteCannelee,anneauServiette,-,secheCheveux,miroirGrossissant,serviettesRoulees,flaconsDouche,-,plateauBain,poubellePedale
 *   food        burger,ramen,fraisier,pizza,salade,-,pancakes,pouletRoti,pates,tartineAvocat,tacos,veloute,viennoiseries,brochettes,saumon,bolFruits
 *   lamps       lampadaireArc,lampadaireTrepied,lampadaireLed,lampadaireSpots,lampadaireGlobes,lampeBureauSauge,lampadairePlisse,lampadaireRotin,lampeTerracotta,lampeGlobeLaiton,lampeChevet,lampeChampignon,lampeArticulee,lampeVerre,lampeArche,lampeCage
 *   living      televiseur,radioCompacte,platine,barreSon,bacVinyles,diffuseurTerracotta,-,-,pileCoussins,plaidSangle,-,porteRevues,dessousVerre,-,bougieAllumettes,porteTelecommandes
 *   cosy        -,-,-,-,bougiePilier,bougiePot,bougeoir,bougieTroisMeches,coussinMoutarde,coussinNoeud,coussinSauge,coussinFrange,plaidTricot,plaidTerracotta,plaidRoule,plaidMoutarde
 *   entry       porteClesEtagere,porteClesCourrier,porteClesAnneau,porteClesPoche,-,-,-,-,porteParapluieNoir,porteParapluieCreme,porteParapluieLaiton,parapluieNoir,pateresBois,pateresLaiton,pateresTrio,organiseurEntree
 *   bedroom     reveilSauge,reveilDigital,reveilTerracotta,reveilNoir,porteBijouxT,coffretBijoux,porteBijouxArche,boiteBijouxRose,cintreBois,cintreVelours,cintreFil,housseVetement,malleBois,malleOsier,boitesEmpilees,boiteRangement
 *
 * Batch 04 (six 4x4 sheets, assets-src/deco-batch-04-<sheet>.png), cut with
 *   --grid 4x4 --alpha 24 --min-area 30 --margin 4
 * Skipped: a shelf with hooks too close to porteClesEtagere, and a guitar
 * (the shop has one).
 *   wall      macrame,corbeilleNaturelle,miroirBaroque,suspensionCeramique,sculptureMurale,etagereMurale,couronneSechee,jardiniereMurale,paniersMuraux,miroirHexagonal,brancheOlivier,-,archeBois,tentureColoree,soleilLaiton,mobileMural
 *   switches  interrupteurCreme,interrupteurNoir,interrupteurLaiton,interrupteurPorcelaine,priseCreme,priseNoire,priseInterrupteur,priseUsb,variateur,interrupteurTactile,interrupteurLeviers,thermostatProgrammable,priseReseau,priseTv,sonnette,sortieCable
 *   music     -,violon,harpe,ukulele,saxophone,trompette,flute,cor,caisseClaire,tambourin,xylophone,djembe,piano,accordeon,mandoline,banjo
 *   sport     halteres,kettlebell,ballonVolley,stepFitness,raquetteTennis,raquettesPingPong,ballonBasket,ballonFoot,cordeASauter,gantsBoxe,skateboard,patinRoulettes,sacSport,casqueVelo,chaussuresSki,gourdeSport
 *   dog       panierChien,gamellesChien,distributeurChien,boiteFriandisesChien,osJouet,cordeJouet,ballesJouets,peluche,collier,harnaisChien,laisse,gourdeChien,trousseToilettage,sacTransportChien,impermeableChien,distributeurSacs
 *   cat       arbreAChat,nicheOsier,griffoir,hamacChat,gamellesChat,fontaineChat,distributeurChat,boiteFriandisesChat,canneAPlumes,jouetsChat,coussinHerbe,circuitBalles,litiere,kitToilettage,sacTransportChat,harnaisChat
 *   study       livresSerreLivres,pileLivres,porteRevuesBois,planning,potCrayons,organiseurBureau,-,carnet,supportCasque,manette,jeuxSociete,-,chevalet,potPinceaux,instantane,coffretBois
 *   household   balai,serpilliere,seauZinc,pelleBalayette,-,etendoir,etendoirChaussettes,boitePinces,escabeauBois,caisseOutils,marchepied,aspirateurBalai,-,boiteBambou,pateresMenage,-
 *
 * Season 01 (four 4x4 sheets, assets-src/season-01-<sheet>.png: the Christmas
 * and New Year collections), cut twice each: the still objects with
 *   --grid 4x4 --alpha 24 --min-area 30 --margin 4   (--min-area 8 for the new
 *   year's, whose stars and confetti are tiny)
 * and the lit ones ("+" below), whose soft halo is kept, with
 *   --grid 4x4 --alpha 4 --min-area 60 --margin 2    (--alpha 6 for the new year's)
 * Skipped: near copies of another object (the plain hat, glasses, rosette,
 * horn and bottle beside the 2027 ones, a second pastel string of lights), and
 * a gift seen from an angle. machineFumee then loses its painted smoke
 * (scripts/clear-machine-smoke.mjs).
 *   christmas-a  bouleNoelRouge,bouleNoelVerte,bouleNoelBleue,guirlandeSapin,guirlandeEventails,+guirlandeLumineuse,+guirlandeMulticolore,cadeauRouge,cadeauVert,cadeauBleu,cadeauOrange,bouleANeige,clochesHoux,lanterneNoel,chemineeBrique,chemineePierre
 *   christmas-b  trioBoules,guirlandeCloches,+guirlandeDouble,cadeauTartan,pereNoel,+sapinNoel,bonhommeNeige,traineau,skis,couronneHoux,cannesSucre,etoileLumineuse,chaussetteNoel,casseNoisette,bottesFourrees,maisonPainEpices
 *   newyear-a    fontaineFeu,-,flutesFete,-,-,ballonsFete,lanceConfettis,bouleDiscoRose,+ciergeRose,reveilMinuit,fanions,lampionsPapier,-,-,+guirlandePastel,-
 *   newyear-b    horlogeMinuit,chapeau2027,ballons2027,lunettes2027,enceinteBleue,machineFumee,enceinteScene,trompette2027,bouteille2027,bouleDisco,+neon2027,-,calendrier2027,rosette2027,+ciergeCorail,cadeauEtoiles
 *
 * Batch 05 (seven 4x4 sheets, assets-src/deco-batch-05-<sheet>.png), cut with
 *   --grid 4x4 --alpha 24 --min-area 30 --margin 4
 * then the two lamps drawn with a halo again with --no-halo (the other cells
 * "-"). The flowers sheet is cut twice: the bushes and beds into
 * public/reserve/garden (garden objects), the pots into public/reserve/deco.
 * Skipped: near copies of an item already sold (the globe chandelier, two
 * flat TVs, the seagrass basket and the laundry basket, the arched standing
 * mirror, a plain wall shelf, a shelf with pegs, a second shower cabin, soap
 * dispenser and tumbler, rolled towels, the freestanding bath, the double
 * vanity, toilet brush and roll, a sash window), seen from above (bath mat,
 * scale) or in three-quarter view (corner bath, corner shower, open window).
 *   tables   tableScandinave,chaiseScandinave,tableIndustrielle,chaiseIndustrielle,tableRotin,fauteuilPaon,tableBlanche,chaiseCoque,tableFerme,chaiseWindsor,tableArtDeco,fauteuilCoquillage,tableFormica,chaiseRetro,tableBasseJaponaise,chaiseSol
 *   living   fauteuilCorail,fauteuilScandinave,fauteuilCapitonne,fauteuilMenthe,-,suspensionDomeNoire,suspensionRotin,plafonnierRetro,-,-,televiseurVintage,televiseurIncurve,horlogeCoucou,horlogeRouge,pendule,horlogeSoleil
 *   bedroom  litCheneCorail,litFerForge,litTapisseBleu,litsSuperposes,armoireLilas,commodeColoree,coiffeuse,bibliothequeMarine,chevetMenthe,chevetRotin,+lampeJarre,+lampadaireProjecteur,-,-,fauteuilCanard,portemanteauGarni
 *   flowers  flowerBush,hydrangea,boxwood,goldenBush,flowerBed,tulipBed,petuniaBed,wildflowerBed (garden),geranium,jonquilles,lavande,pensees,begoniaRouge,marguerites,potFleursChamps,myosotis
 *   wall     rideauxCorail,rideauxCanard,rideauxFleuris,rideauxDrapes,tableauEclats,tableauCollines,tableauPinceaux,toileTropicale,-,nicheMurale,etagereHexagone,etagereEchelle,etagereCordes,-,etagereFestonnee,triptyque
 *   shower   -,rideauDouche,colonneDouche,-,-,-,-,-,panierDouche,boiteMouchoirs,fenetreBlanche,fenetreCintreeBlanche,-,hublot,fenetreCoulissanteAlu,-
 *   bath     wcBlanc,wcSuspendu,wcVert,-,baignoirePattesCorail,-,vasqueBleue,-,lavaboColonne,miroirLumineux,miroirRond,armoireToilette,cabineDouche,secheServiettes,-,-
 *
 * Garden 01 (three 4x4 sheets, assets-src/garden-01-<sheet>.png), cut like
 * batch 02 into public/reserve/garden (objects, trees) and
 * public/reserve/fences (fences). The three lights drawn with a halo are cut
 * again with --no-halo (the other cells "-"), over the first cut:
 *   objects  bench,benchStone,arch,swing,fountain,birdbath,wallFountain,pond,lantern,candleLantern,wallLantern,solarLight,firePit,-,sundial,birdhouse
 *   halo     -,-,-,-,-,-,-,-,lantern,-,wallLantern,solarLight,-,-,-,-   (with --no-halo)
 *   trees    oak,birch,-,pine,willow,maple,olive,cypress,palm,ginkgo,cherry,baobab,chestnut,cedar,eucalyptus,poplar
 *   fences   picket,panel,slats,iron,rail,bamboo,woven,modern,chain,lattice,stone,leaf,hedge,rope,gabion,arched
 * Skipped cells: the wind chime (it hangs from a hook nothing in the garden
 * holds) and the bamboo clump (it would be mistaken for the garden's own
 * bamboo, which earns the coins). The painted lawn is not a sprite sheet:
 * see scripts/key-ground.mjs.
 *
 * Why Node and not Python / Pillow: Node is already the project's toolchain,
 * so anyone who can build the app can run this, with nothing to install.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync, deflateSync } from 'node:zlib';

// ── PNG reading / writing (8-bit, non-interlaced) ──────────────────────────

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 }; // grey, RGB, grey + alpha, RGBA

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Reads a PNG into { width, height, rgba: Uint8Array } (always 4 channels out). */
export function readPng(file) {
  const buf = readFileSync(file);
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error(`${file}: not a PNG`);
  let pos = 8, width = 0, height = 0, depth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      depth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const channels = CHANNELS[colorType];
  if (depth !== 8 || !channels || interlace !== 0) {
    throw new Error(`${file}: only 8-bit, non-interlaced grey / RGB / RGBA PNGs are read`);
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = y * stride, prev = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[out + x - channels] : 0;
      const b = y > 0 ? px[prev + x] : 0;
      const c = y > 0 && x >= channels ? px[prev + x - channels] : 0;
      const pred = filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0;
      px[out + x] = (line[x] + pred) & 0xff;
    }
  }
  if (channels === 4) return { width, height, rgba: px };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels;
    const grey = channels <= 2;
    rgba[i * 4] = px[s];
    rgba[i * 4 + 1] = grey ? px[s] : px[s + 1];
    rgba[i * 4 + 2] = grey ? px[s] : px[s + 2];
    rgba[i * 4 + 3] = channels === 2 ? px[s + 1] : channels === 4 ? px[s + 3] : 255;
  }
  return { width, height, rgba };
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** Writes an RGBA image as a PNG; each row gets the filter that compresses best. */
export function writePng(file, { width, height, rgba }) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  const trial = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    let best = 0, bestScore = Infinity, bestLine = null;
    for (let f = 0; f <= 4; f++) {
      let score = 0;
      for (let x = 0; x < stride; x++) {
        const v = rgba[y * stride + x];
        const a = x >= 4 ? rgba[y * stride + x - 4] : 0;
        const b = y > 0 ? rgba[(y - 1) * stride + x] : 0;
        const c = y > 0 && x >= 4 ? rgba[(y - 1) * stride + x - 4] : 0;
        const pred = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? paeth(a, b, c) : 0;
        trial[x] = (v - pred) & 0xff;
        score += trial[x] < 128 ? trial[x] : 256 - trial[x];
      }
      if (score < bestScore) { bestScore = score; best = f; bestLine = Buffer.from(trial); }
    }
    raw[y * (stride + 1)] = best;
    bestLine.copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  writeFileSync(file, Buffer.concat([
    SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]));
}

// ── Finding the objects ─────────────────────────────────────────────────────

/** 8-connected blobs of alpha >= `minAlpha`: a label per pixel (0 = none) and each blob's stats. */
function blobs({ width, height, rgba }, minAlpha) {
  const labels = new Int32Array(width * height);
  const stack = new Int32Array(width * height);
  const found = [];
  for (let start = 0; start < width * height; start++) {
    if (labels[start] || rgba[start * 4 + 3] < minAlpha) continue;
    const id = found.length + 1;
    const blob = { id, area: 0, weight: 0, sx: 0, sy: 0, x0: width, y0: height, x1: -1, y1: -1 };
    let top = 0;
    stack[top++] = start;
    labels[start] = id;
    while (top) {
      const i = stack[--top];
      const x = i % width, y = (i - x) / width, a = rgba[i * 4 + 3];
      blob.area++;
      blob.weight += a; blob.sx += x * a; blob.sy += y * a;
      if (x < blob.x0) blob.x0 = x;
      if (x > blob.x1) blob.x1 = x;
      if (y < blob.y0) blob.y0 = y;
      if (y > blob.y1) blob.y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (!labels[j] && rgba[j * 4 + 3] >= minAlpha) { labels[j] = id; stack[top++] = j; }
        }
      }
    }
    found.push(blob);
  }
  return { labels, found };
}

// ── Glass for windows ───────────────────────────────────────────────────────

/** Pale sky at the top of a pane, paler at the bottom, and the sheen's lift. */
const GLASS_TOP = [188, 214, 228], GLASS_BOTTOM = [226, 237, 240], SHEEN = 22, GLASS_ALPHA = 0.94;

/**
 * Puts glass in a window's panes, in place: a pane is a transparent area of
 * the crop that the outside cannot reach (a hole in the frame). It gets a soft
 * sky gradient with diagonal sheens, laid UNDER the frame's anti-aliased
 * edges, so the room's wallpaper no longer shows through the window. The
 * frame's outer edge is left as it is.
 */
function glaze(rgba, w, h) {
  const OPEN = 128; // under this alpha, a pixel lets the outside through
  const outside = new Uint8Array(w * h);
  const stack = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1);
  while (stack.length) { // 4-connected, so a pane does not leak out by a corner
    const i = stack.pop();
    if (outside[i] || rgba[i * 4 + 3] >= OPEN) continue;
    outside[i] = 1;
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (i >= w) stack.push(i - w);
    if (i < w * (h - 1)) stack.push(i + w);
  }
  const pane = i => !outside[i] && rgba[i * 4 + 3] < OPEN;
  let filled = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x, a = rgba[i * 4 + 3] / 255;
      if (a === 1 || outside[i]) continue;
      const touches = pane(i) || (x > 0 && pane(i - 1)) || (x < w - 1 && pane(i + 1))
        || (y > 0 && pane(i - w)) || (y < h - 1 && pane(i + w));
      if (!touches) continue;
      const t = y / Math.max(1, h - 1);
      const lift = (x + y * 0.7) % 90 < 14 ? SHEEN : 0;
      for (let c = 0; c < 3; c++) {
        const glass = Math.min(255, GLASS_TOP[c] + (GLASS_BOTTOM[c] - GLASS_TOP[c]) * t + lift);
        rgba[i * 4 + c] = Math.round(rgba[i * 4 + c] * a + glass * (1 - a));
      }
      rgba[i * 4 + 3] = Math.round(255 * (a + (1 - a) * GLASS_ALPHA));
      filled++;
    }
  }
  return filled;
}

// ── A lamp's painted glow ───────────────────────────────────────────────────

/** Under this alpha, a warm pixel is part of a painted glow, not of the lamp. */
const HALO_ALPHA = 112;

/**
 * Takes away, in place, the soft warm halo painted around a lit lamp (warm
 * yellow pixels, faint): the home scene lights its lamps itself at night,
 * and a lamp glowing in broad daylight looks wrong. The lamp's own glass and
 * the anti-aliased edges of its dark frame are kept.
 */
function dehalo(rgba, w, h) {
  let cleared = 0;
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2], a = rgba[i * 4 + 3];
    if (a && a < HALO_ALPHA && r > 170 && g > 150 && b < g - 20) { rgba[i * 4 + 3] = 0; cleared++; }
  }
  return cleared;
}

/** A copy cropped to its non-transparent pixels plus `margin` (the whole picture if it is empty). */
function trim({ width, height, rgba }, margin) {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!rgba[(y * width + x) * 4 + 3]) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { width, height, rgba };
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin);
  x1 = Math.min(width - 1, x1 + margin); y1 = Math.min(height - 1, y1 + margin);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(rgba.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + w) * 4), y * w * 4);
  return { width: w, height: h, rgba: out };
}

function parseArgs(argv) {
  const opts = { margin: 6, alpha: 1, minArea: 40, minMean: 0, dry: false, glaze: false, noHalo: false, positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--grid') { const [c, r] = argv[++i].split('x').map(Number); opts.cols = c; opts.rows = r; }
    else if (a === '--names') opts.names = argv[++i].split(',').map(s => s.trim());
    else if (a === '--margin') opts.margin = Number(argv[++i]);
    else if (a === '--alpha') opts.alpha = Number(argv[++i]);
    else if (a === '--min-area') opts.minArea = Number(argv[++i]);
    else if (a === '--min-mean') opts.minMean = Number(argv[++i]);
    else if (a === '--dry') opts.dry = true;
    else if (a === '--glaze') opts.glaze = true;
    else if (a === '--no-halo') opts.noHalo = true;
    else opts.positional.push(a);
  }
  const [sheet, outDir] = opts.positional;
  if (!sheet || !outDir || !opts.cols || !opts.names) {
    throw new Error('usage: extract-sprites.mjs <sheet.png> <outDir> --grid CxR --names a,b,... [--margin 6] [--alpha 1] [--min-area 40] [--min-mean 0] [--glaze] [--no-halo] [--dry]');
  }
  if (opts.names.length !== opts.cols * opts.rows) {
    throw new Error(`${opts.names.length} names for a ${opts.cols}x${opts.rows} grid`);
  }
  return { ...opts, sheet, outDir };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const img = readPng(opts.sheet);
  const { width, height, rgba } = img;
  const { labels, found } = blobs(img, opts.alpha);
  const cellW = width / opts.cols, cellH = height / opts.rows;

  // Each blob joins the cell under its alpha-weighted centre.
  const cells = opts.names.map(() => []);
  let specks = 0;
  for (const b of found) {
    if (b.area < opts.minArea || b.weight / b.area < opts.minMean) { specks++; continue; }
    const cx = b.sx / b.weight, cy = b.sy / b.weight;
    const col = Math.min(opts.cols - 1, Math.floor(cx / cellW));
    const row = Math.min(opts.rows - 1, Math.floor(cy / cellH));
    cells[row * opts.cols + col].push(b);
  }
  console.log(`${opts.sheet}: ${width}x${height}, ${found.length} blobs (${specks} specks or faint blobs dropped)`);
  if (!opts.dry) mkdirSync(opts.outDir, { recursive: true });

  opts.names.forEach((name, n) => {
    const parts = cells[n];
    if (name === '-') return;
    if (!parts.length) { console.warn(`  ${name}: empty cell, nothing written`); return; }
    const ids = new Set(parts.map(b => b.id));
    const x0 = Math.max(0, Math.min(...parts.map(b => b.x0)) - opts.margin);
    const y0 = Math.max(0, Math.min(...parts.map(b => b.y0)) - opts.margin);
    const x1 = Math.min(width - 1, Math.max(...parts.map(b => b.x1)) + opts.margin);
    const y1 = Math.min(height - 1, Math.max(...parts.map(b => b.y1)) + opts.margin);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const out = new Uint8Array(w * h * 4); // transparent unless the pixel belongs to this object
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y0 + y) * width + (x0 + x);
        if (!ids.has(labels[i])) continue;
        out.set(rgba.subarray(i * 4, i * 4 + 4), (y * w + x) * 4);
      }
    }
    const glazed = (opts.glaze ? `, ${glaze(out, w, h)}px of glass` : '')
      + (opts.noHalo ? `, ${dehalo(out, w, h)}px of glow taken away` : '');
    // without its halo, a lamp is cropped tight again (same margin)
    const pic = opts.noHalo ? trim({ width: w, height: h, rgba: out }, opts.margin) : { width: w, height: h, rgba: out };
    const file = join(opts.outDir, `${name}.png`);
    const detail = opts.dry ? ` [${parts.map(b => `${b.area}px@${Math.round(b.weight / b.area)}`).join(' ')}]` : ` -> ${file}`;
    console.log(`  ${name}: ${parts.length} part(s), box ${x0},${y0} ${pic.width}x${pic.height}${glazed}${detail}`);
    if (!opts.dry) writePng(file, pic);
  });
}

// Run as a script, not when imported for readPng / writePng.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
