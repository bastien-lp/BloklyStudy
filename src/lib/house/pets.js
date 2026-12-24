/**
 * pets — the Réserve's animated animals: their sprite sheets and what they do.
 * --------------------------------------------------------------------------
 * Data only. A pet is a shop item (houseCatalog.js, aisle 'pets', field
 * `pet`) placed like any other object, in a room or outdoors; the scene
 * draws it with components/home/PetSprite.jsx, which plays these frames.
 * The red panda who harvests the bamboo (HarvestPanda) has its own sheet.
 *
 * What a pet does is described here and played there: its ways of walking
 * (PET_GAITS: stroll, trot, dash), its little sequences of poses
 * (PET_BEHAVIOURS: look around, sit and wave, eat, play, hop, stretch, nap…)
 * and how much of its time it spends walking (PET_WALK_SHARE). Each weight
 * is a [day, night] pair, mixed by how dark the scene is (nightNow): by
 * night a pet mostly naps, longer, and hardly walks.
 *
 * Every atlas was built by scripts/build-sprite-atlas.mjs from two 4x4
 * sheets (assets-src/pets-01-<pet>-walk.png then -play.png): 32 frames, row
 * by row, every pose in a cell of one size with its feet on the cell's
 * bottom centre (`baseline` pixels from the cell's top), so a pet never
 * jumps from frame to frame. `stand` is how tall the standing pose is, in
 * the atlas's pixels: the scene scales the atlas so that pose is the item's
 * drawn height (furniture.js drawnHeight), like its still picture.
 */

import { asset } from '../assets';
import { cycleMinute, forcedCycleMinute, skyAt } from './dayLight';

/**
 * How dark it is in the scene right now (0 day … 1 night), from the same
 * one-hour cycle as the sky (useDayPhase): a pet sleeps more at night.
 */
export function nightNow() {
  const forced = typeof window !== 'undefined' ? forcedCycleMinute(window.location.search) : null;
  return skyAt(forced ?? cycleMinute(Date.now())).night;
}

/** Numbers printed by scripts/build-sprite-atlas.mjs. */
export const PET_ATLASES = {
  panda: { src: asset('reserve/pets/panda-sprites.png'), cols: 4, rows: 8, cell: [140, 118], baseline: 115, stand: 108 },
  shiba: { src: asset('reserve/pets/shiba-sprites.png'), cols: 4, rows: 8, cell: [143, 118], baseline: 115, stand: 109 },
  cat:   { src: asset('reserve/pets/cat-sprites.png'),   cols: 4, rows: 8, cell: [140, 118], baseline: 115, stand: 108 },
};

/** The harvesting red panda: one 4x4 sheet (assets-src/harvest-01-panda.png). */
export const HARVESTER_ATLAS = {
  src: asset('reserve/pets/harvester-sprites.png'), cols: 4, rows: 4, cell: [137, 107], baseline: 104, stand: 101,
};

/**
 * Frames of a pet atlas. The walk sheet (0–15) is four rows: facing the
 * viewer, walking left, seen from the back, walking right (each: stand,
 * step, run, jump). The play sheet (16–31) is one pose per cell; 17 and 18
 * are a trot on four legs, facing right.
 */
export const PET_FRAMES = {
  front: 0, frontJump: 3, back: 8,
  standLeft: 4, standRight: 12,
  curious: 16, happy: 19, pounce: 20, sit: 21, wave: 22, sleep: 23, climb: 24, roll: 25,
  cheer: 26, eat: 27, upsideDown: 28, surprised: 29, stretch: 30, lie: 31,
};

/** Poses drawn facing right: mirrored when the pet last went left. */
export const FACING_RIGHT = new Set([17, 18, 20, 24, 30, 31]);

/**
 * The ways a pet moves: its frames going left and going right (`mirror`: the
 * right-hand frames, mirrored, for the left), its top speed in heights of the
 * pet per second, its steps per second, how high it bobs at each step (`bob`,
 * atlas pixels: a stroll barely, a dash the most), and how often it is picked
 * (by day, by night: a pet trots and dashes by day, ambles at night).
 */
export const PET_GAITS = {
  stroll: { left: [4, 5, 6, 5], right: [12, 13, 14, 13], speed: 0.85, steps: 6, bob: 1.6, weight: [5, 3] },
  trot: { right: [17, 18], mirror: true, speed: 1.5, steps: 7, bob: 3.2, weight: [3, 0.5] },
  dash: { left: [6, 7], right: [14, 15], speed: 2.3, steps: 9, bob: 4.6, weight: [1, 0] },
};

/**
 * What a pet does when it is not walking: little sequences of poses, each
 * with how often it is picked by day and by night (`weight`, mixed with the
 * darkness) and for how long each pose is held (ms ranges, `night` when the
 * night holds it longer). `face`: the pose turns to where the pet last went.
 * A step `{ walk: <gait> }` sets off at once. The last behaviours are not
 * picked again straight away, so a pet rarely repeats itself.
 */
export const PET_BEHAVIOURS = [
  { id: 'look', weight: [5, 2], steps: [{ frame: PET_FRAMES.front, ms: [1800, 3800] }] },
  { id: 'lookBack', weight: [2, 0.5], steps: [
    { frame: PET_FRAMES.back, ms: [1400, 2600] }, { frame: PET_FRAMES.curious, ms: [900, 1600] }] },
  { id: 'sit', weight: [4, 3], steps: [
    { frame: PET_FRAMES.sit, ms: [3500, 7500], night: [6000, 12000] }] },
  { id: 'sitWave', weight: [2, 0.3], steps: [
    { frame: PET_FRAMES.sit, ms: [1500, 3000] }, { frame: PET_FRAMES.wave, ms: [900, 1400] },
    { frame: PET_FRAMES.sit, ms: [1200, 2400] }] },
  { id: 'nap', weight: [1, 12], steps: [
    { frame: PET_FRAMES.lie, ms: [2000, 3500], face: true },
    { frame: PET_FRAMES.sleep, ms: [7000, 12000], night: [24000, 50000] },
    { frame: PET_FRAMES.stretch, ms: [1400, 2000], face: true }] },
  { id: 'rest', weight: [1.5, 5], steps: [
    { frame: PET_FRAMES.lie, ms: [4000, 8000], night: [9000, 18000], face: true }] },
  { id: 'snack', weight: [2.5, 1], steps: [
    { frame: PET_FRAMES.sit, ms: [800, 1500] }, { frame: PET_FRAMES.eat, ms: [3000, 6500] },
    { frame: PET_FRAMES.happy, ms: [600, 900] }] },
  { id: 'play', weight: [2, 0.2], steps: [
    { frame: PET_FRAMES.pounce, ms: [500, 800], face: true }, { frame: PET_FRAMES.roll, ms: [800, 1300] },
    { frame: PET_FRAMES.upsideDown, ms: [900, 1600] }, { frame: PET_FRAMES.happy, ms: [600, 900] }] },
  { id: 'cheer', weight: [1.5, 0.1], steps: [
    { frame: PET_FRAMES.cheer, ms: [800, 1200] }, { frame: PET_FRAMES.happy, ms: [500, 800] },
    { frame: PET_FRAMES.cheer, ms: [600, 900] }] },
  { id: 'hop', weight: [1.5, 0.1], steps: [
    { frame: PET_FRAMES.frontJump, ms: [300, 400] }, { frame: PET_FRAMES.front, ms: [400, 700] },
    { frame: PET_FRAMES.frontJump, ms: [300, 400] }, { frame: PET_FRAMES.front, ms: [800, 1400] }] },
  { id: 'startle', weight: [1, 0.2], steps: [
    { frame: PET_FRAMES.surprised, ms: [600, 900] }, { walk: 'dash' }] },
  { id: 'climb', weight: [1, 0.1], steps: [
    { frame: PET_FRAMES.climb, ms: [1100, 1800], face: true }, { frame: PET_FRAMES.front, ms: [800, 1400] }] },
  { id: 'stretch', weight: [1, 1], steps: [
    { frame: PET_FRAMES.stretch, ms: [1400, 2200], face: true }, { frame: PET_FRAMES.front, ms: [900, 1600] }] },
];

/** Share of the turns that are a walk, by day and by night. */
export const PET_WALK_SHARE = [0.42, 0.12];

/**
 * The harvest, frame by frame (HARVESTER_ATLAS). Faces left while it works:
 * the bamboo stands to its left.
 *   walkIn   0–1  axe on the shoulder, walking left
 *   windup   2–3  raises the axe
 *   strike   4–5  the swing, then the blow (the bamboo falls on 5)
 *   after    6–7  the axe back, a breath
 *   gather   8–11 picks up the basket, swings it on its back
 *   walkOut  14–15 basket on the back, walking right
 */
export const HARVEST_FRAMES = {
  walkIn: [0, 1], windup: [2, 3], strike: [4, 5], after: [6, 7], gather: [8, 9, 10, 11], walkOut: [14, 15],
};
