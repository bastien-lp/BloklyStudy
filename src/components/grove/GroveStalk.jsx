/**
 * GroveStalk — one member's bamboo in the shared grove.
 * --------------------------------------------------------------------------
 * Grows one internode at a time with the minutes brought (`growth`, 0–1), and
 * blooms once the others have watered it enough. Drawn in the garden's own
 * colours (an illustration, like lib/gardenPalette): each member's green is a
 * little different, so two neighbours never merge. Decorative: the button
 * around it carries the name and the figures.
 *
 * Props: { growth, bloomed, hue (degrees), watered (key of the splash, or null) }
 */

import styles from './GroveScene.module.css';

const NODE_H = 26;
const CX = 40;
const MIN_NODES = 2;
const MORE_NODES = 8;

/** A pointed bamboo leaf, hanging from (x, y) to one side. */
const leafPath = (x, y, dir, len) =>
  `M${x} ${y} q${dir * len * .45} ${-len * .28} ${dir * len} ${len * .3} q${-dir * len * .55} ${len * .16} ${-dir * len} ${-len * .3}z`;

export default function GroveStalk({ growth = 0, bloomed = false, hue = 100, watered = null }) {
  const nodes = MIN_NODES + Math.round(growth * MORE_NODES);
  const height = nodes * NODE_H + 34;
  const ground = height - 4;
  const stem = `hsl(${hue} 36% 47%)`;
  const shade = `hsl(${hue} 38% 28%)`;
  const light = `hsl(${hue - 8} 46% 68%)`;
  const leaf = `hsl(${hue + 8} 38% 37%)`;

  return (
    <svg className={styles.stalk} viewBox={`0 0 80 ${height}`} style={{ '--nodes': height / NODE_H }} aria-hidden="true">
      <ellipse cx={CX} cy={ground} rx="19" ry="3.6" fill="rgba(20, 30, 12, .34)" />
      {Array.from({ length: nodes }, (_, i) => {
        const y = ground - (i + 1) * NODE_H;
        const w = 12 - i * .6;
        const dir = i % 2 ? 1 : -1;
        return (
          <g key={i} className={styles.node} style={{ '--i': i }}>
            <rect x={CX - w / 2} y={y + 1} width={w} height={NODE_H - 1.5} rx="2" fill={stem} />
            <rect x={CX - w / 2 + 1.2} y={y + 2} width={w * .24} height={NODE_H - 4} rx="1" fill={light} opacity=".75" />
            <rect x={CX + w / 2 - w * .28} y={y + 1} width={w * .28} height={NODE_H - 1.5} rx="1.5" fill={shade} opacity=".4" />
            <rect x={CX - w / 2 - 1.4} y={y - .6} width={w + 2.8} height="2.8" rx="1.4" fill={shade} />
            {i > 0 && (
              <g className={styles.leaves}>
                <path d={leafPath(CX + dir * w / 2, y + 2, dir, 25)} fill={leaf} />
                <path d={leafPath(CX + dir * w / 2, y - 1, dir, 18)} fill={light} opacity=".85" />
              </g>
            )}
            {bloomed && i > 0 && (
              <g className={styles.flower} style={{ '--i': i }} transform={`translate(${CX - dir * 8} ${y + 4})`}>
                {[0, 72, 144, 216, 288].map(a => (
                  <ellipse key={a} cx="0" cy="-3.6" rx="2.6" ry="3.6" fill="#F6B8C4" transform={`rotate(${a})`} />
                ))}
                <circle r="1.9" fill="#F7D774" />
              </g>
            )}
          </g>
        );
      })}
      <g className={styles.node} style={{ '--i': nodes }}>
        <path d={leafPath(CX, ground - nodes * NODE_H, -1, 22)} fill={leaf} />
        <path d={leafPath(CX, ground - nodes * NODE_H, 1, 22)} fill={light} />
        <path d={`M${CX} ${ground - nodes * NODE_H + 3} q-4 -14 1 -25 q6 12 -1 25z`} fill={leaf} />
      </g>
      {watered !== null && (
        <g key={watered}>
          {[-13, -5, 4, 12].map((x, i) => (
            <path key={x} className={styles.drop} style={{ '--i': i }} fill="#8FD3F0"
              d={`M${CX + x} 4 q4.4 7 0 9.5 q-4.4 -2.5 0 -9.5z`} />
          ))}
        </g>
      )}
    </svg>
  );
}
