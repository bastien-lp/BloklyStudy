/**
 * GroupEmblem — draws a study group's emblem as a line icon.
 * --------------------------------------------------------------------------
 * Presentation only. A group stores its emblem as an emoji glyph in the
 * `emoji` field of `groups/{id}` (picked when the group is created). That
 * field is a data contract and stays exactly as it is: this component only
 * maps each known glyph to a lucide icon at render time.
 *
 * The table itself is in ./groupEmblems.js (shared with the group creator).
 *
 * A glyph this table does not know (a group created by an older build, or an
 * emoji typed by hand) is shown as-is, so no group ever loses its emblem.
 *
 * Props:
 *   emoji   the stored glyph (falsy → the default "people" emblem)
 *   size    icon size in px (default 20)
 *   color   icon colour (default: inherits the text colour)
 */

import { EMBLEM_ICONS } from './groupEmblems';

export default function GroupEmblem({ emoji, size = 20, color = 'currentColor' }) {
  // Glyphs may arrive with or without the emoji variation selector (U+FE0F).
  const glyph = (emoji || '👥').replace(/️/g, '');
  const Icon = EMBLEM_ICONS[glyph];
  if (!Icon) return <span aria-hidden="true" style={{ fontSize: size, lineHeight: 1 }}>{emoji}</span>;
  return <Icon size={size} color={color} strokeWidth={2} aria-hidden="true" />;
}
