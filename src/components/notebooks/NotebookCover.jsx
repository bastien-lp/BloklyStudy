/**
 * NotebookCover — the art of a cover page ("page de garde").
 * --------------------------------------------------------------------------
 * The notebook's colour, a fine frame and a label carrying its title, as one
 * SVG in page units (pages are 1000 wide) that fills its box. Drawn on cover
 * pages (NotebookPage), their thumbnails and the library cards; the export
 * draws the same thing on a canvas (lib/notebookExport).
 *
 * Props: { color, title, w = 1000, h = 1414 }
 */

import { COVER_TITLE_FONT, coverLayout } from '../../lib/notebookPaper';

export default function NotebookCover({ color, title, w = 1000, h = 1414 }) {
  const { frame, label, titleText, fontSize } = coverLayout(w, h, title);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
      <rect width={w} height={h} fill={color} />
      <rect {...frame} rx={18} fill="none" stroke="rgba(255,255,255,.55)" strokeWidth={3} />
      <rect {...label} rx={14} fill="rgba(255,255,255,.9)" />
      <text x={w / 2} y={label.y + label.height / 2} textAnchor="middle" dominantBaseline="central" fontSize={fontSize}
        fontWeight="700" fontFamily={COVER_TITLE_FONT} fill="#1F2328">
        {titleText}
      </text>
    </svg>
  );
}
