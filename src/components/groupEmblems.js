/**
 * The group emblems: stored glyph → line icon.
 * --------------------------------------------------------------------------
 * A group stores its emblem as an emoji glyph in `groups/{id}.emoji` (a data
 * contract). This table maps each glyph the group creator offers to a lucide
 * icon; components/GroupEmblem draws it, components/social/CreateGroupModal
 * offers EMBLEM_GLYPHS.
 */

import {
  Users, BookOpen, Target, Microscope, Laptop, Palette, Trophy, Zap, Star, Brain,
  FlaskConical, DraftingCompass, Globe, Music, Lightbulb, Leaf, Calculator, Scale, Stethoscope, Rocket, Coffee,
} from 'lucide-react';

/**
 * Stored glyph → icon. The keys are the glyphs the group creator offers (the
 * first ten since the start, the others added on 2026-12-15). Keys are written
 * without the emoji variation selector, which is stripped before the lookup.
 */
export const EMBLEM_ICONS = {
  '👥': Users,
  '📚': BookOpen,
  '🎯': Target,
  '🔬': Microscope,
  '💻': Laptop,
  '🎨': Palette,
  '🏆': Trophy,
  '⚡': Zap,
  '🌟': Star,
  '🧠': Brain,
  '\u{1F9EA}': FlaskConical,    // test tube
  '\u{1F4D0}': DraftingCompass, // triangular ruler
  '\u{1F30D}': Globe,
  '\u{1F3B5}': Music,
  '\u{1F4A1}': Lightbulb,
  '\u{1F33F}': Leaf,
  '\u{1F9EE}': Calculator,      // abacus
  '\u2696': Scale,              // scales
  '\u{1FA7A}': Stethoscope,
  '\u{1F680}': Rocket,
  '\u2615': Coffee,
};

/** Every glyph the group creator offers, in order. */
export const EMBLEM_GLYPHS = Object.keys(EMBLEM_ICONS);
