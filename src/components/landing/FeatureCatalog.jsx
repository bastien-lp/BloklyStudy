/**
 * FeatureCatalog — every feature of the app, grouped in eight families.
 * --------------------------------------------------------------------------
 * Each feature is a native <details> disclosure: its title is always visible
 * and the explanation opens on demand, so all of the app fits on the page
 * without a wall of text. The text stays in the HTML while closed, which keeps
 * it readable by search engines and AI assistants.
 *
 * The list itself is in landingContent.js (FEATURE_FAMILIES); copy lives in
 * the i18n `landing` namespace:
 *   cat{Family}Title / cat{Family}Text   one family
 *   f{Feature}Title / f{Feature}Text      one feature
 * Adding a feature: add its id there, an icon in FEATURE_ICONS below, both
 * keys in every locale, and refresh the static copy in index.html and
 * public/llms.txt.
 *
 * The families alternate between two independent columns (on a phone, one
 * column in reading order), so opening a feature only pushes down the column
 * it belongs to. Each family is marked with one of the
 * logo's blocks (green, yellow, red), drawn by FamilyMark.
 */

import { motion } from 'motion/react';
import {
  CalendarDays, WandSparkles, CalendarSync, LayoutTemplate, ListChecks, GraduationCap, Calculator,
  Timer, AudioLines, PictureInPicture2, Pin,
  Layers, Sparkles, FileText, ListTodo, RefreshCw, Tally5, LibraryBig,
  NotebookText, Star, FolderOpen, Library,
  TrendingUp, ChartColumn, Target, NotebookPen,
  Users, Share2, Trophy, Hourglass, UserPlus, Medal,
  Zap, Flag, Sprout, House, Sofa, PawPrint, DoorOpen, Trees,
  Palette, Type, Languages, Bell, Download, ShieldCheck, Compass,
  Plus,
} from 'lucide-react';
import { FEATURE_FAMILIES, keyPart } from './landingContent';
import { LOGO_BLOCK_COLORS } from '../../lib/brandColors';
import { useTranslation } from '../../i18n';

/** One icon per feature id (landingContent.js). */
const FEATURE_ICONS = {
  planner: CalendarDays, autoPlan: WandSparkles, calendars: CalendarSync, templates: LayoutTemplate,
  todo: ListChecks, exams: GraduationCap, grades: Calculator,
  timer: Timer, sounds: AudioLines, immersive: PictureInPicture2, follow: Pin,
  cards: Layers, aiCards: Sparkles, pdfCards: FileText, mcq: ListTodo, spaced: RefreshCw,
  revCount: Tally5, community: LibraryBig,
  syntheses: NotebookText, confidence: Star, docs: FolderOpen, library: Library,
  progress: TrendingUp, stats: ChartColumn, readiness: Target, journal: NotebookPen,
  groups: Users, groupShare: Share2, liveQuiz: Trophy, groupFocus: Hourglass, friends: UserPlus, leaderboard: Medal,
  xp: Zap, quests: Flag, bamboo: Sprout, house: House, decor: Sofa, pets: PawPrint, visits: DoorOpen, species: Trees,
  themes: Palette, fonts: Type, languages: Languages, notifications: Bell, install: Download,
  privacy: ShieldCheck, guide: Compass,
};

/** One of the logo's blocks, with its highlight bar, as the family's marker. */
function FamilyMark({ color }) {
  return (
    <svg className="lp-family-mark" viewBox="0 0 44 12" aria-hidden="true">
      <rect width="44" height="12" rx="3.5" fill={color.fill} />
      <rect x="5" y="4.5" width="13" height="2.2" rx="1.1" fill={color.bar} />
    </svg>
  );
}

function Family({ id, features, index }) {
  const { t } = useTranslation();
  const titleId = `lp-family-${id}`;
  return (
    <motion.section
      className="lp-family" aria-labelledby={titleId}
      // Single-column layout (landing.css): the columns dissolve and this restores reading order.
      style={{ order: index }}
      initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.6, ease: [0.22, 0.7, 0.3, 1] }}
    >
      <header className="lp-family-head">
        {/* Families take the logo's block colours in turn, from the top block down. */}
        <FamilyMark color={LOGO_BLOCK_COLORS[index % LOGO_BLOCK_COLORS.length]} />
        <h3 id={titleId}>{t(`landing.cat${keyPart(id)}Title`)}</h3>
        <p>{t(`landing.cat${keyPart(id)}Text`)}</p>
      </header>
      <div className="lp-family-list">
        {features.map(featureId => {
          const Icon = FEATURE_ICONS[featureId];
          return (
            <details key={featureId} className="lp-feat">
              <summary>
                <Icon size={19} strokeWidth={1.9} aria-hidden="true" className="lp-feat-icon" />
                <h4>{t(`landing.f${keyPart(featureId)}Title`)}</h4>
                <Plus size={18} strokeWidth={2} aria-hidden="true" className="lp-feat-toggle" />
              </summary>
              <p>{t(`landing.f${keyPart(featureId)}Text`)}</p>
            </details>
          );
        })}
      </div>
    </motion.section>
  );
}

export default function FeatureCatalog() {
  // Families alternate between two columns, so they read in order row by row
  // (1 | 2, 3 | 4…); each column grows on its own when a feature opens.
  const families = FEATURE_FAMILIES.map((family, index) => ({ ...family, index }));
  const columns = [0, 1].map(c => families.filter(f => f.index % 2 === c));
  return (
    <div className="lp-catalog">
      {columns.map((column, c) => (
        <div key={c} className="lp-catalog-col">
          {column.map(family => <Family key={family.id} {...family} />)}
        </div>
      ))}
    </div>
  );
}
