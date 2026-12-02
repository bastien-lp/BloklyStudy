/**
 * NotebookInk — the SVG pieces a page is drawn with, shared by the pages
 * (NotebookPage) and their thumbnails (NotebookPagesPanel).
 * --------------------------------------------------------------------------
 *   StrokePath  one finished stroke (memoised: strokes are immutable, so
 *               identity says whether it changed)
 *   ImageItem   one image, turned around its centre when it has been rotated
 */

import { memo } from 'react';
import { cachedGeometry, dashOf } from '../../lib/ink';
import { itemCenter } from '../../lib/notebookItems';

const SHAPE_FILL_OPACITY = 0.3;

export const StrokePath = memo(function StrokePath({ stroke }) {
  const g = cachedGeometry(stroke);
  return g.line
    ? <path d={g.d} fill={stroke.fill || 'none'} fillOpacity={stroke.fill ? SHAPE_FILL_OPACITY : undefined}
        stroke={stroke.color} strokeWidth={stroke.size} strokeOpacity={g.opacity} strokeDasharray={dashOf(stroke)}
        strokeLinecap="round" strokeLinejoin="round" />
    : <path d={g.d} fill={stroke.color} fillOpacity={g.opacity} />;
});

export function ImageItem({ item, url }) {
  const [cx, cy] = itemCenter(item);
  const turn = item.rot ? `rotate(${item.rot} ${cx} ${cy})` : undefined;
  return url
    ? <image href={url} x={item.x} y={item.y} width={item.w} height={item.h} preserveAspectRatio="none" transform={turn} />
    : <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="rgba(0,0,0,.06)" transform={turn} />;
}
