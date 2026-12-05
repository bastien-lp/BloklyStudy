/**
 * NotebookInk — the SVG pieces a page is drawn with, shared by the pages
 * (NotebookPage) and their thumbnails (NotebookPagesPanel).
 * --------------------------------------------------------------------------
 *   StrokePath  one finished stroke (memoised: strokes are immutable, so
 *               identity says whether it changed)
 *   ImageItem   one image, turned around its centre when it has been rotated
 *
 * The pencil's grain is an SVG mask (PENCIL_GRAIN.id) that every pencil stroke of
 * the document points to. It is defined once, in a hidden SVG added to the
 * page when this module loads: a stroke pointing to a mask that does not
 * exist would not show at all, wherever it is drawn (pages, thumbnails,
 * stamps).
 */

import { memo } from 'react';
import { cachedGeometry, dashOf, PENCIL_GRAIN } from '../../lib/ink';
import { itemCenter } from '../../lib/notebookItems';

const SHAPE_FILL_OPACITY = 0.3;
const GRAIN_MASK = PENCIL_GRAIN.id;

/** Adds the pencil's grain (a pattern of specks, as a luminance mask) to the document, once. */
function defineGrain() {
  if (typeof document === 'undefined' || document.getElementById(GRAIN_MASK)) return;
  const { tile, base, specks } = PENCIL_GRAIN;
  const grey = v => `rgb(${Math.round(255 * v)},${Math.round(255 * v)},${Math.round(255 * v)})`;
  const dots = specks.map(([x, y, s, a]) =>
    `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${s.toFixed(2)}" height="${(s * 0.8).toFixed(2)}" fill="${grey(base * (1 - a))}"/>`).join('');
  const far = 100000; // the mask covers any page, stamp or thumbnail
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  box.innerHTML = `<svg width="0" height="0"><defs>
    <pattern id="${GRAIN_MASK}-tile" patternUnits="userSpaceOnUse" width="${tile}" height="${tile}">
      <rect width="${tile}" height="${tile}" fill="${grey(base)}"/>${dots}
    </pattern>
    <mask id="${GRAIN_MASK}" maskUnits="userSpaceOnUse" x="${-far}" y="${-far}" width="${2 * far}" height="${2 * far}">
      <rect x="${-far}" y="${-far}" width="${2 * far}" height="${2 * far}" fill="url(#${GRAIN_MASK}-tile)"/>
    </mask>
  </defs></svg>`;
  document.body.appendChild(box);
}
defineGrain();

export const StrokePath = memo(function StrokePath({ stroke }) {
  const g = cachedGeometry(stroke);
  if (g.line) {
    return (
      <path d={g.d} fill={stroke.fill || 'none'} fillOpacity={stroke.fill ? SHAPE_FILL_OPACITY : undefined}
        stroke={stroke.color} strokeWidth={stroke.size} strokeOpacity={g.opacity} strokeDasharray={dashOf(stroke)}
        strokeLinecap="round" strokeLinejoin="round" />
    );
  }
  return (
    <path d={g.d} fill={stroke.color} fillOpacity={g.opacity} mask={g.grain ? `url(#${GRAIN_MASK})` : undefined}
      {...(g.edge ? { stroke: stroke.color, strokeWidth: g.edge, strokeOpacity: g.opacity, strokeLinejoin: 'round' } : null)} />
  );
});

export function ImageItem({ item, url }) {
  const [cx, cy] = itemCenter(item);
  const turn = item.rot ? `rotate(${item.rot} ${cx} ${cy})` : undefined;
  return url
    ? <image href={url} x={item.x} y={item.y} width={item.w} height={item.h} preserveAspectRatio="none" transform={turn} />
    : <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="rgba(0,0,0,.06)" transform={turn} />;
}
