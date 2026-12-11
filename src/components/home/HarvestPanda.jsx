/**
 * HarvestPanda — the red panda who cuts the bamboo.
 * --------------------------------------------------------------------------
 * Every cut, by hand or by the auto-harvest, is played by the red panda
 * (HARVESTER_ATLAS, lib/house/pets.js): it comes in from the right edge of
 * the scene with its axe on its shoulder, stops beside the bamboo, raises
 * the axe and strikes — the bamboo falls then (`onStrike`: the page starts
 * the fall and the coins' flight) — catches its breath, swings its basket
 * on its back and walks back out the way it came (`onDone`).
 *
 * Drawn in the world layer of the garden's objects (GardenObjects, as its
 * child), standing a little in front of the bamboo, at about a metre tall
 * so it reads next to a five-metre stalk. Outdoors, so it darkens at night
 * like the rest. The page does not mount it with reduced motion: the cut
 * then happens at once, as before.
 *
 * Props: { layout, run: { id } (a new id plays it again), night (0–1),
 *          onStrike(id), onDone(id) }
 */

import { memo, useEffect, useRef, useState } from 'react';
import { HARVESTER_ATLAS, HARVEST_FRAMES } from '../../lib/house/pets';
import { NIGHT_MIX } from '../../lib/house/dayLight';
import { SpriteFrame } from './PetSprite';

/** Drawn height of the standing panda, world units (the house's scale: about 70 a metre). */
const HEIGHT = 74;
/** Where it stands to strike: this far right of the bamboo's foot, and this far in front of it. */
const STAND_DX = 58;
const STAND_DY = 8;
/** Walking speeds, world units per second (slower on the way out: the basket is full). */
const SPEED_IN = 150;
const SPEED_OUT = 120;
/** Steps per second while walking. */
const STEPS = 5;

/**
 * The harvest as a list of steps: a frame (or a walk cycle), where the panda
 * is (world units from its striking spot), and how long it lasts.
 */
function timeline(walkIn, walkOut) {
  const msIn = (walkIn / SPEED_IN) * 1000;
  const msOut = (walkOut / SPEED_OUT) * 1000;
  return [
    { cycle: HARVEST_FRAMES.walkIn, x: 0, ms: msIn },
    { frame: HARVEST_FRAMES.windup[0], ms: 280 },
    { frame: HARVEST_FRAMES.windup[1], ms: 320 },
    { frame: HARVEST_FRAMES.strike[0], ms: 150 },
    { frame: HARVEST_FRAMES.strike[1], ms: 460, strike: true },
    { frame: HARVEST_FRAMES.after[0], ms: 320 },
    { frame: HARVEST_FRAMES.after[1], ms: 520 },
    ...HARVEST_FRAMES.gather.map(frame => ({ frame, ms: 380 })),
    { cycle: HARVEST_FRAMES.walkOut, x: walkOut, ms: msOut },
  ];
}

function HarvestPanda({ layout, run, night = 0, onStrike, onDone }) {
  const bamboo = layout.garden.bamboo;
  const standX = bamboo.x + STAND_DX;
  // from just past the scene's right edge, and back there
  const walk = Math.max(80, layout.world.w + 30 - standX);
  const unit = HEIGHT / HARVESTER_ATLAS.stand;      // world units per atlas pixel
  const [pose, setPose] = useState(null);           // { frame, x (world units), ease (ms) }
  const handlers = useRef({ onStrike, onDone });
  useEffect(() => { handlers.current = { onStrike, onDone }; }, [onStrike, onDone]);

  // keyed on the harvest's id: the page updates the harvest at the strike,
  // which must not start the walk again
  const runId = run?.id ?? null;
  useEffect(() => {
    if (runId == null) return undefined;
    const id = runId;
    const steps = timeline(walk, walk);
    const timers = [];
    let cycleTimer = null;
    let at = 0;
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));

    // first frame: off stage, at the entrance
    later(() => setPose({ frame: HARVEST_FRAMES.walkIn[0], x: walk, ease: 0 }), 0);
    steps.forEach((step, n) => {
      const start = at + (n === 0 ? 40 : 0);
      later(() => {
        clearInterval(cycleTimer);
        if (step.cycle) {
          let i = 0;
          setPose({ frame: step.cycle[0], x: step.x, ease: step.ms });
          cycleTimer = setInterval(() => {
            i += 1;
            setPose(p => (p ? { ...p, frame: step.cycle[i % step.cycle.length] } : p));
          }, 1000 / STEPS);
        } else {
          setPose(p => ({ frame: step.frame, x: p?.x ?? 0, ease: 0 }));
        }
        if (step.strike) handlers.current.onStrike?.(id);
      }, start);
      at = start + step.ms;
    });
    later(() => {
      clearInterval(cycleTimer);
      setPose(null);
      handlers.current.onDone?.(id);
    }, at);

    return () => {
      timers.forEach(clearTimeout);
      clearInterval(cycleTimer);
    };
  }, [runId, walk]);

  if (!run || !pose) return null;
  return (
    <div aria-hidden="true" style={{
      position: 'absolute', left: standX, top: bamboo.y + STAND_DY, width: 0, height: 0,
      zIndex: Math.round(bamboo.y + STAND_DY) + 12, pointerEvents: 'none',
    }}>
      <SpriteFrame atlas={HARVESTER_ATLAS} frame={pose.frame} k={`${unit}px`}
        dx={pose.x / unit} ease={pose.ease} veil={night * NIGHT_MIX} />
    </div>
  );
}

export default memo(HarvestPanda);
