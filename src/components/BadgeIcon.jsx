/**
 * BadgeIcon — the drawing of a badge: one line icon inside a tinted medallion.
 * --------------------------------------------------------------------------
 * Presentation only: the badges themselves are in src/data/badges.js, what
 * unlocks them in src/lib/badgeRules.js.
 *
 * Two things are read at a glance: the colour of the medallion is its FAMILY
 * (focus, planning, reviews…), its rim is its TIER (bronze, silver, gold, and
 * a double golden rim for the legendary ones). A badge this table does not
 * know is drawn as a plain award medal, never a blank: remember to give a new
 * badge its own icon here.
 *
 * Props:
 *   id        badge id (from BADGES)
 *   size      medallion diameter in px (default 40)
 *   locked    true → the same drawing, greyed: one can see what is to be won
 *   progress  0..1, locked only: how far it is, drawn around the medallion
 */

import {
  AlarmClock, AlarmClockCheck, Album, Anchor, Archive, Armchair, Award, Axe, Backpack, Bird, Blocks, BookCheck, BookHeart,
  BookOpenCheck, Brain, BrainCircuit, BrainCog, Building2, CalendarCheck, CalendarCheck2, CalendarDays, CalendarHeart,
  CalendarRange, Castle, CircleCheckBig, CircleGauge, ClipboardCheck, Clock8, Compass, Crown, Dumbbell, Flame,
  FlameKindling, Flower2, Gem, GraduationCap, Hand, HandHeart, HeartHandshake, Hourglass, KeyRound, Landmark, Languages,
  Layers, Leaf, Library, ListChecks, Medal, Megaphone, Moon, Mountain, MountainSnow, PawPrint, Puzzle, Repeat, Rocket,
  Scale, Shapes, Shield, ShieldCheck, Snowflake, Sofa, Sparkles, Sprout, Squirrel, Star, Sun, Sunrise, Swords, Target, Timer,
  TimerReset, TreeDeciduous, Trees, Trophy, UserPlus, Users, UsersRound, Waves, Zap, GalleryVerticalEnd, Bot, Dog,
} from 'lucide-react';
import { badgeById } from '../data/badges';
import { FAMILY_COLOR, TIER_COLOR } from './badgeColors';

/** id → icon, in the order of src/data/badges.js. */
const BADGE_ART = {
  pomodoro: Timer, focus_10h: Sprout, '120min': Hourglass, weekend: CalendarHeart, night_owl: Moon, early_bird: Sunrise,
  focus_25h: Leaf, focus_50h: TreeDeciduous, five_sessions: AlarmClock, pomodoro_4day: TimerReset, sans_faille: Shield,
  matinal: Sun, all_rounder: Shapes, focus_240day: Dumbbell, week_10h: CalendarRange, subject_10h: Compass,
  marathonien: Medal, focus_360day: Mountain, week_20h: CircleGauge, pomodoro_50m: FlameKindling, subject_30h: Anchor,
  balanced_5: Scale, centurion: Award, focus_250: Trees, focus_500: Trophy,

  streak3: Flame, streak7: Zap, streak14: Flame, streak21: CalendarDays, regular_20: CalendarCheck, diamant: Gem,
  steady_hour: Clock8, streak60: Snowflake, streak100: MountainSnow,

  first_bloc: Target, blocks_done_25: Blocks, day_kept: ClipboardCheck, on_time: AlarmClockCheck, todo_planned: ListChecks,
  blocks_kept_60: Building2, on_time_20: ShieldCheck, challenge_week: Swords, perfect_fortnight: CalendarCheck2,

  chapter_first: BookCheck, chapters_done_10: Library, synth100: CircleCheckBig, gold_chapter: Star, pret: GraduationCap,
  conf_stars_10: Sparkles, chapters_done_50: Landmark, synth_totale: BookOpenCheck,

  exam_early: Rocket, exam_ready: GraduationCap, exam_sprint: Swords, exam_all_ready: Trophy,

  ten_cards: Layers, cards_100: GalleryVerticalEnd, polyglotte: Languages, mastered_50: Puzzle, deck_perfect: BookHeart,
  qcm_30: ListChecks, cards_250: Album, cards_500: Archive, mastered_200: KeyRound, deck_perfect_5: Sparkles,
  qcm_150: Target, mastered_500: Crown,

  first_sr: Repeat, memoriste: Brain, sr_50: BrainCircuit, sr_master_5: BookCheck, sr_clear: CircleCheckBig,
  sr_100: BrainCog, sr_master_25: Landmark, sr_300: Crown,

  quests_3: Backpack, pet_first: PawPrint, harvester: Axe, house_rooms_4: Sofa, house_garden_15: Flower2,
  house_tower: Castle, house_collector_100: Armchair, pet_all: Dog,

  together_5h: Users, grove_goal: Trees, podium_day: Medal, referral_1: UserPlus, together_20h: UsersRound,
  podium_week: Trophy, ambassadeur: Megaphone, podium_week_win: Crown,

  level5: Bird, level10: Waves, level18: Bot, level25: Squirrel, level40: Dog, level70: PawPrint,

  welcome: Hand, soutien: HandHeart, grand_mecene: HeartHandshake,
};

/** The rim: one ring in the colour of the tier, a second one when legendary. */
function rim(tier, size) {
  const w = Math.max(1.5, size / 22);
  const metal = TIER_COLOR[tier] || 'var(--border-strong)';
  return tier === 'legend'
    ? `inset 0 0 0 ${w}px ${metal}, inset 0 0 0 ${w * 2}px var(--bg-modal), inset 0 0 0 ${w * 2.7}px ${metal}`
    : `inset 0 0 0 ${w}px ${metal}`;
}

export default function BadgeIcon({ id, size = 40, locked = false, progress = 0 }) {
  const badge = badgeById(id);
  const color = FAMILY_COLOR[badge?.family] || 'var(--accent)';
  const Icon = BADGE_ART[id] || Award;
  const medal = (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      color: locked ? 'var(--text-muted)' : color,
      background: locked ? 'var(--bg-card-hover)' : `color-mix(in srgb, ${color} 17%, transparent)`,
      boxShadow: locked ? 'none' : rim(badge?.tier, size),
    }}>
      <Icon size={Math.round(size * 0.48)} strokeWidth={size >= 56 ? 1.8 : 2.1} style={{ opacity: locked ? .6 : 1 }} />
    </span>
  );
  if (!locked || !(progress > 0)) return medal;

  // The progress, drawn over the rim the badge will have.
  const stroke = Math.max(2, size / 18);
  const r = (size - stroke) / 2;
  return (
    <span aria-hidden="true" style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
      {medal}
      <svg width={size} height={size} style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          pathLength="100" strokeDasharray={`${Math.min(99, progress * 100)} 100`} />
      </svg>
    </span>
  );
}
