/**
 * BadgeIcon — the drawing of a badge: one line icon inside a tinted medallion.
 * --------------------------------------------------------------------------
 * Presentation only. The badge list itself (ids, XP, the legacy `ico` emoji)
 * stays in src/data/badges.js and is never changed here: game balance and the
 * ids matched against `earnedBadges` are untouched.
 *
 * Each badge id maps to a lucide icon, and each family of badges (planning,
 * focus, streaks…) shares one colour, so a wall of badges reads by family at a
 * glance instead of as a heap of unrelated emojis. A badge this table does not
 * know yet (or a generic one with no id) is drawn as a plain award medal, so
 * adding a badge never shows a blank — remember to give it its own icon here.
 *
 * Props:
 *   id      badge id (from BADGES)
 *   size    medallion diameter in px (default 40)
 *   locked  true → a muted padlock instead of the badge
 */

import {
  Hand, Target, CalendarDays, Folders, CalendarRange, CalendarCheck, ClipboardList, Printer, Swords,
  Trophy, Blocks, Building2, Backpack, Timer, Ghost, AlarmClock, Clock10, BookOpenText, Hourglass,
  CalendarClock, Medal, Footprints, Shield, Award, Flame, FlameKindling, MoonStar, Bird, Moon, Sun,
  Sprout, Leaf, TreeDeciduous, Palette, Magnet, Zap, Gem, Snowflake, MountainSnow, Library, Sparkles,
  GraduationCap, BookOpenCheck, Star, BookCheck, Landmark, Layers, GalleryVerticalEnd, Archive,
  Languages, Puzzle, KeyRound, Repeat, Brain, BrainCircuit, BrainCog, NotebookPen, Notebook,
  ScrollText, Feather, SquareCheck, ListChecks, Pin, PenLine, Gamepad2, Waves, Bot, Squirrel, Dog,
  PawPrint, TreePine, Cpu, Eye, Users, MessagesSquare, ChartColumn, ChartLine, Mail, HeartHandshake,
  Heart, Megaphone, HandHeart, Crown, Sparkle, Rocket, Lock,
} from 'lucide-react';

/** One colour per family, taken from the app's forest palette. */
const FAMILY_COLOR = {
  planning: '#C0622B', // russet
  focus: '#2E8B57',    // forest green
  streak: '#D9822B',   // ember
  progress: '#B8892E', // amber
  cards: '#3F7FA6',    // lake blue
  memory: '#7A5BA6',   // plum
  journal: '#8C6440',  // bark
  social: '#C2577A',   // wild rose
  level: '#4E8F86',    // moss teal
  xp: '#B07E28',       // gold
};

/** id → [icon, family]. Kept in the same order as src/data/badges.js. */
const BADGE_ART = {
  welcome: [Hand, 'planning'],

  first_bloc: [Target, 'planning'],
  three_subjects: [CalendarDays, 'planning'],
  six_subjects: [Folders, 'planning'],
  planif_pro: [CalendarRange, 'planning'],
  planif_master: [CalendarCheck, 'planning'],
  template_creator: [ClipboardList, 'planning'],
  exporter: [Printer, 'planning'],
  challenge_week: [Swords, 'planning'],
  all_done: [Trophy, 'planning'],
  blocks_done_25: [Blocks, 'planning'],
  blocks_done_100: [Building2, 'planning'],
  subjects_10: [Backpack, 'planning'],

  pomodoro: [Timer, 'focus'],
  no_ghost: [Ghost, 'focus'],
  five_sessions: [AlarmClock, 'focus'],
  ten_sessions: [Clock10, 'focus'],
  speed_reader: [BookOpenText, 'focus'],
  '120min': [Hourglass, 'focus'],
  focus_240day: [CalendarClock, 'focus'],
  marathonien: [Medal, 'focus'],
  ultra_marathon: [Footprints, 'focus'],
  sans_faille: [Shield, 'focus'],
  centurion: [Award, 'focus'],
  focus_250: [Flame, 'focus'],
  focus_500: [FlameKindling, 'focus'],
  night_owl: [MoonStar, 'focus'],
  early_bird: [Bird, 'focus'],
  nuit_blanche: [Moon, 'focus'],
  matinal: [Sun, 'focus'],
  focus_10h: [Sprout, 'focus'],
  focus_25h: [Leaf, 'focus'],
  focus_50h: [TreeDeciduous, 'focus'],
  all_rounder: [Palette, 'focus'],

  streak3: [Flame, 'streak'],
  iron_regular: [Magnet, 'streak'],
  streak7: [Zap, 'streak'],
  streak14: [Gem, 'streak'],
  streak21: [Leaf, 'streak'],
  en_feu: [FlameKindling, 'streak'],
  diamant: [Gem, 'streak'],
  streak60: [Snowflake, 'streak'],
  streak100: [MountainSnow, 'streak'],

  synth100: [Library, 'progress'],
  perfectionniste: [Sparkles, 'progress'],
  pret: [GraduationCap, 'progress'],
  synth_totale: [BookOpenCheck, 'progress'],
  conf4: [Star, 'progress'],
  confiant: [Star, 'progress'],
  chapters_done_10: [BookCheck, 'progress'],
  chapters_done_50: [Landmark, 'progress'],
  conf_stars_10: [Sparkles, 'progress'],

  ten_cards: [Layers, 'cards'],
  encyclopedie: [Library, 'cards'],
  cards_100: [GalleryVerticalEnd, 'cards'],
  cards_250: [Archive, 'cards'],
  maitre_cartes: [Layers, 'cards'],
  polyglotte: [Languages, 'cards'],
  mastered_50: [Puzzle, 'cards'],
  mastered_200: [KeyRound, 'cards'],

  first_sr: [Repeat, 'memory'],
  memoriste: [Brain, 'memory'],
  sr_50: [BrainCircuit, 'memory'],
  sr_100: [BrainCog, 'memory'],

  journal_first: [NotebookPen, 'journal'],
  journal_10: [Notebook, 'journal'],
  journal_30: [ScrollText, 'journal'],
  journal_50: [Feather, 'journal'],

  todo_first: [SquareCheck, 'journal'],
  todo_zero: [ListChecks, 'journal'],

  first_exam: [CalendarDays, 'progress'],
  exam_ready: [GraduationCap, 'progress'],
  exam_sprint: [Swords, 'progress'],
  exams_3: [Pin, 'progress'],
  grades_10: [PenLine, 'progress'],

  level5: [Gamepad2, 'level'],
  level10: [Waves, 'level'],
  level18: [Bot, 'level'],
  level25: [Squirrel, 'level'],
  level40: [Dog, 'level'],
  level70: [PawPrint, 'level'],
  theme_foret: [TreePine, 'level'],
  theme_cyber: [Cpu, 'level'],
  theme_abyssal: [Eye, 'level'],

  groupe_actif: [Users, 'social'],
  group_legend: [MessagesSquare, 'social'],
  sondeur: [ChartColumn, 'social'],
  pollster_pro: [ChartLine, 'social'],
  first_dm: [Mail, 'social'],
  social_butterfly: [HeartHandshake, 'social'],
  blokly_fan: [Heart, 'social'],
  ambassadeur: [Megaphone, 'social'],

  soutien: [HandHeart, 'social'],
  grand_mecene: [Crown, 'social'],

  xp_1000: [Zap, 'xp'],
  xp_5000: [Sparkle, 'xp'],
  xp_10000: [Star, 'xp'],
  xp_25000: [Rocket, 'xp'],
  xp_50000: [Trophy, 'xp'],
  xp_100000: [Crown, 'xp'],
};

/** The family colour of a badge. */
function badgeColor(id) {
  return FAMILY_COLOR[BADGE_ART[id]?.[1]] || 'var(--accent)';
}

export default function BadgeIcon({ id, size = 40, locked = false }) {
  const art = BADGE_ART[id];
  const color = locked ? 'var(--text-muted)' : badgeColor(id);
  const Icon = locked ? Lock : (art?.[0] || Award);

  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      color,
      background: locked ? 'var(--bg-card-hover)' : `color-mix(in srgb, ${color} 15%, transparent)`,
      boxShadow: locked ? 'none' : `inset 0 0 0 1.5px color-mix(in srgb, ${color} 35%, transparent)`,
    }}>
      <Icon size={Math.round(size * 0.5)} strokeWidth={size >= 56 ? 1.8 : 2.1} />
    </span>
  );
}
