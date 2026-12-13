/**
 * HeroArt — the landing page's hero illustration.
 * --------------------------------------------------------------------------
 * The app's identity in one picture: a red panda reading, sitting on the three
 * stacked blocks of the Blokly logo (same colours as public/icons/icon.svg),
 * at the foot of a bamboo stalk. Flat shapes, no outlines, one palette — so
 * it stays crisp at any size and reads as part of the logo family.
 *
 * Decorative motion (the drifting leaves) lives in landing.css and stops when
 * the visitor asks for reduced motion.
 *
 * GroveArt (named export) is the clearing behind the Reserve section's panda:
 * bamboo to one side, so the picture never reads as bars.
 */

/** A bamboo leaf pointing right, from its base at (0,0). */
const LEAF = 'M0 0 C 16 -12 44 -14 64 -5 C 44 3 16 6 0 0 Z';

function Leaf({ x, y, rotate, scale = 1, fill }) {
  return <path d={LEAF} fill={fill} transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`} />;
}

/** One bamboo stalk with its nodes, from `top` down to `bottom`. */
function Stalk({ x, top, bottom = 440, width, fill, node, step = 86 }) {
  const nodes = [];
  for (let y = top + step * 0.8; y < bottom - 10; y += step) nodes.push(y);
  return (
    <g>
      <rect x={x} y={top} width={width} height={bottom - top} rx={width / 2} fill={fill} />
      {nodes.map(y => <rect key={y} x={x - 1} y={y} width={width + 2} height={5} rx={2.5} fill={node} />)}
    </g>
  );
}

export default function HeroArt({ title }) {
  return (
    <svg className="lp-hero-art" viewBox="0 0 520 480" role="img" aria-label={title}>
      {/* Clearing and sun */}
      <path d="M270 52c96 0 190 54 206 150 16 98-40 196-134 226-96 30-214 10-268-70C20 278 40 172 96 112c44-46 104-60 174-60z"
        fill="#E4EBD9" />
      <circle cx="404" cy="112" r="34" fill="#F2D9A6" />

      {/* Bamboo, behind the blocks */}
      <Stalk x={404} top={42} width={20} fill="#6E8F5E" node="#55734A" />
      <Stalk x={442} top={96} width={15} fill="#88A673" node="#6E8F5E" />
      <Leaf x={414} y={112} rotate={-28} fill="#4F7A45" />
      <Leaf x={414} y={118} rotate={8} scale={0.8} fill="#6E9B5A" />
      <Leaf x={412} y={200} rotate={200} scale={0.9} fill="#4F7A45" />
      <Leaf x={450} y={180} rotate={-40} scale={0.7} fill="#6E9B5A" />
      <Leaf x={450} y={268} rotate={-12} scale={0.75} fill="#4F7A45" />

      {/* Ground shadow */}
      <ellipse cx="258" cy="442" rx="176" ry="13" fill="#1F3B30" opacity=".12" />

      {/* The logo's blocks */}
      <rect x="108" y="370" width="292" height="66" rx="18" fill="#B84A30" />
      <rect x="108" y="420" width="292" height="16" rx="8" fill="#9C3D25" />
      <rect x="140" y="300" width="236" height="66" rx="18" fill="#E0A84B" />
      <rect x="140" y="350" width="236" height="16" rx="8" fill="#C98F35" />
      <rect x="126" y="230" width="196" height="66" rx="18" fill="#FFF8EA" />
      <rect x="126" y="280" width="196" height="16" rx="8" fill="#EADFC6" />
      <circle cx="350" cy="262" r="15" fill="#8FC79A" />

      {/* Tail, curling over the side of the stack */}
      <path d="M262 214 C 314 214 334 252 320 296" fill="none" stroke="#C4553A" strokeWidth="30" strokeLinecap="round" />
      <path d="M262 214 C 314 214 334 252 320 296" fill="none" stroke="#7A3320" strokeWidth="30" strokeDasharray="11 15" />

      {/* Body, feet */}
      <ellipse cx="224" cy="194" rx="46" ry="40" fill="#B9502F" />
      <ellipse cx="224" cy="206" rx="26" ry="26" fill="#5E2C1E" />
      <ellipse cx="198" cy="232" rx="16" ry="9" fill="#3B1E15" />
      <ellipse cx="250" cy="232" rx="16" ry="9" fill="#3B1E15" />

      {/* The open book, held in both paws */}
      <path d="M182 196 L224 204 L266 196 L266 227 L224 235 L182 227 Z" fill="#24473A" />
      <path d="M187 198 L224 205 L224 229 L187 222 Z" fill="#FFF8EA" />
      <path d="M261 198 L224 205 L224 229 L261 222 Z" fill="#F1E6CC" />
      <path d="M194 206 L216 210 M194 213 L216 217 M232 210 L254 206 M232 217 L250 214" stroke="#CDBF9F" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="188" cy="214" rx="11" ry="14" fill="#3B1E15" />
      <ellipse cx="260" cy="214" rx="11" ry="14" fill="#3B1E15" />

      {/* Ears, then head */}
      <path d="M168 108 C162 74 180 58 204 68 C208 82 204 98 194 108 Z" fill="#FFF4E4" />
      <path d="M176 104 C173 82 184 70 199 75 C201 86 198 96 191 103 Z" fill="#6B2F20" />
      <path d="M280 108 C286 74 268 58 244 68 C240 82 244 98 254 108 Z" fill="#FFF4E4" />
      <path d="M272 104 C275 82 264 70 249 75 C247 86 250 96 257 103 Z" fill="#6B2F20" />
      <ellipse cx="224" cy="128" rx="62" ry="52" fill="#C4553A" />

      {/* Face */}
      <ellipse cx="182" cy="140" rx="17" ry="14" fill="#FFF4E4" />
      <ellipse cx="266" cy="140" rx="17" ry="14" fill="#FFF4E4" />
      <ellipse cx="224" cy="150" rx="28" ry="21" fill="#FFF4E4" />
      <ellipse cx="204" cy="104" rx="9" ry="6" fill="#FFF4E4" />
      <ellipse cx="244" cy="104" rx="9" ry="6" fill="#FFF4E4" />
      <path d="M200 134 Q202 143 208 149 M248 134 Q246 143 240 149" fill="none" stroke="#9C3D25" strokeWidth="4" strokeLinecap="round" />
      <circle cx="202" cy="126" r="7.5" fill="#22150E" />
      <circle cx="246" cy="126" r="7.5" fill="#22150E" />
      <circle cx="204.5" cy="123.5" r="2.4" fill="#FFFFFF" />
      <circle cx="248.5" cy="123.5" r="2.4" fill="#FFFFFF" />
      <path d="M217 142 Q224 138 231 142 Q228 150 224 151 Q220 150 217 142 Z" fill="#22150E" />
      <path d="M224 151 Q224 158 217 160 M224 151 Q224 158 231 160" fill="none" stroke="#22150E" strokeWidth="2.4" strokeLinecap="round" />
      <ellipse cx="186" cy="154" rx="7" ry="4" fill="#E58A6A" opacity=".55" />
      <ellipse cx="262" cy="154" rx="7" ry="4" fill="#E58A6A" opacity=".55" />

      {/* Drifting leaves */}
      <g className="lp-drift lp-drift--a"><Leaf x={70} y={132} rotate={-24} scale={0.55} fill="#6E9B5A" /></g>
      <g className="lp-drift lp-drift--b"><Leaf x={118} y={70} rotate={18} scale={0.42} fill="#88A673" /></g>
      <g className="lp-drift lp-drift--c"><Leaf x={470} y={360} rotate={160} scale={0.5} fill="#6E9B5A" /></g>
    </svg>
  );
}

export function GroveArt() {
  return (
    <svg className="lp-reserve-grove" viewBox="0 0 320 300" aria-hidden="true">
      <circle cx="160" cy="156" r="132" fill="#F7F1E5" />
      <circle cx="236" cy="70" r="22" fill="#F2D9A6" />
      <Stalk x={232} top={36} bottom={262} width={14} fill="#6E8F5E" node="#55734A" step={62} />
      <Stalk x={258} top={78} bottom={262} width={10} fill="#88A673" node="#6E8F5E" step={58} />
      <Leaf x={239} y={78} rotate={-32} scale={0.7} fill="#4F7A45" />
      <Leaf x={239} y={84} rotate={12} scale={0.55} fill="#6E9B5A" />
      <Leaf x={262} y={140} rotate={-18} scale={0.6} fill="#4F7A45" />
      <Leaf x={236} y={170} rotate={196} scale={0.62} fill="#6E9B5A" />
      <Leaf x={60} y={92} rotate={-150} scale={0.5} fill="#88A673" />
      <path d="M44 252 q6 -18 10 0 q5 -22 10 0 q4 -14 8 0 Z M250 256 q5 -16 9 0 q5 -20 10 0 Z" fill="#6E9B5A" />
      <ellipse cx="150" cy="262" rx="112" ry="11" fill="#1F3B30" opacity=".1" />
    </svg>
  );
}
