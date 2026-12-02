/**
 * affine — 2D affine matrices for moving, scaling and turning page content.
 * --------------------------------------------------------------------------
 * A matrix is [a, b, c, d, e, f], as in SVG and CSS:
 *   x' = a·x + c·y + e,   y' = b·x + d·y + f
 */

export const IDENTITY = [1, 0, 0, 1, 0, 0];

export const multiply = ([a1, b1, c1, d1, e1, f1], [a2, b2, c2, d2, e2, f2]) => [
  a1 * a2 + c1 * b2, b1 * a2 + d1 * b2,
  a1 * c2 + c1 * d2, b1 * c2 + d1 * d2,
  a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1,
];
export const translate = (dx, dy) => [1, 0, 0, 1, dx, dy];
export const scaleAbout = (s, [cx, cy]) => [s, 0, 0, s, cx - s * cx, cy - s * cy];
export const rotateAbout = (ang, [cx, cy]) => {
  const cos = Math.cos(ang), sin = Math.sin(ang);
  return [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
};
export const apply = ([a, b, c, d, e, f], [x, y]) => [a * x + c * y + e, b * x + d * y + f];

/** How much a matrix scales lengths (uniform part), and how far it turns (degrees). */
export const scaleOf = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
export const turnOf = m => (Math.atan2(m[1], m[0]) * 180) / Math.PI;
export const isIdentity = m => m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-4);

export const svgMatrix = m => `matrix(${m.map(v => +v.toFixed(5)).join(' ')})`;
/** The same transform for CSS on an element laid out in px, with `k` px per page unit. */
export const cssMatrix = (m, k) => `matrix(${[m[0], m[1], m[2], m[3], m[4] * k, m[5] * k].map(v => +v.toFixed(5)).join(',')})`;
