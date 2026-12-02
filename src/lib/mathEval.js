/**
 * mathEval — the mathematics of the calculators and the grapher.
 * --------------------------------------------------------------------------
 * An expression is parsed once into a tree (parse), then compiled into a
 * plain function (compile) that the grapher can call thousands of times per
 * frame. No `eval`: only the language below is understood.
 *
 *   numbers      2, 3.5, .5, 1e-3, 2.5E6
 *   constants    π pi, e, i, τ tau, φ phi, ∞ inf
 *   operators    + − × ÷ * / ^ (and **), ², ³, unary minus, postfix ! and %,
 *                |x| (absolute value), √x; implicit multiplication (2x,
 *                3(x+1), 2π, x y), which binds tighter than × and ÷ (1/2x is
 *                1/(2x)), as on scientific calculators
 *   functions    with or without parentheses: sin(x), sin x, ln 2x (see FUNCTIONS)
 *   calculus     deriv(f, x, a), integral(f, x, a, b), solve(f, x, guess),
 *                solve(f, x, a, b), sum(f, n, a, b), prod(f, n, a, b): the first
 *                argument is an expression in the variable named second
 *   statements   a = 2 (a variable), f(x) = x^2 + 1 (a function)
 *   comparisons  = < > ≤ ≥ (the grapher's equations and inequalities)
 *
 * Values are real numbers, or — when the context allows it (the scientific
 * calculator) — complex numbers: sqrt(-4) is 2i there, and "undefined" (NaN)
 * in the grapher. Angles are in radians or degrees (`deg`).
 *
 * Errors are MathError with a `code` the interface translates:
 * 'syntax', 'unknown' (with the name), 'arity', 'domain', 'empty'.
 */

export class MathError extends Error {
  constructor(code, detail = '') {
    super(`${code}${detail ? `: ${detail}` : ''}`);
    this.code = code;
    this.detail = detail;
  }
}

// ── Complex numbers ─────────────────────────────────────────────────────────

export class Complex {
  constructor(re, im) { this.re = re; this.im = im; }
}
/** A complex number, or a plain number when its imaginary part is negligible. */
const C = (re, im) => (Math.abs(im) <= 1e-14 * Math.max(1, Math.abs(re)) ? re : new Complex(re, im));
const isC = v => v instanceof Complex;
const reOf = v => (isC(v) ? v.re : v);
const imOf = v => (isC(v) ? v.im : 0);

const cadd = (a, b) => C(reOf(a) + reOf(b), imOf(a) + imOf(b));
const csub = (a, b) => C(reOf(a) - reOf(b), imOf(a) - imOf(b));
const cmul = (a, b) => C(reOf(a) * reOf(b) - imOf(a) * imOf(b), reOf(a) * imOf(b) + imOf(a) * reOf(b));
function cdiv(a, b) {
  const d = reOf(b) ** 2 + imOf(b) ** 2;
  return C((reOf(a) * reOf(b) + imOf(a) * imOf(b)) / d, (imOf(a) * reOf(b) - reOf(a) * imOf(b)) / d);
}
const cabs = z => Math.hypot(reOf(z), imOf(z));
const carg = z => Math.atan2(imOf(z), reOf(z));
const cexp = z => { const m = Math.exp(reOf(z)); return C(m * Math.cos(imOf(z)), m * Math.sin(imOf(z))); };
const cln = z => C(Math.log(cabs(z)), carg(z));
function csqrt(z) {
  if (!isC(z)) return z >= 0 ? Math.sqrt(z) : C(0, Math.sqrt(-z));
  const r = cabs(z);
  return C(Math.sqrt((r + z.re) / 2), (z.im < 0 ? -1 : 1) * Math.sqrt((r - z.re) / 2));
}
const csin = z => C(Math.sin(reOf(z)) * Math.cosh(imOf(z)), Math.cos(reOf(z)) * Math.sinh(imOf(z)));
const ccos = z => C(Math.cos(reOf(z)) * Math.cosh(imOf(z)), -Math.sin(reOf(z)) * Math.sinh(imOf(z)));

/** The denominator q ≤ 99 of an exponent that is p/q, or 0. */
function denominatorOf(b) {
  for (let q = 1; q < 100; q++) if (Math.abs(b * q - Math.round(b * q)) < 1e-9) return q;
  return 0;
}

/** a^b for real numbers: an odd root of a negative number stays real ((-8)^(1/3) = -2). */
function realPow(a, b) {
  if (a < 0 && !Number.isInteger(b)) {
    const q = denominatorOf(b);
    if (q % 2 === 1) return (Math.round(b * q) % 2 === 0 ? 1 : -1) * Math.pow(-a, b);
    return NaN;
  }
  return Math.pow(a, b);
}

function cpow(a, b) {
  if (!isC(a) && !isC(b)) {
    const r = realPow(a, b);
    if (!Number.isNaN(r)) return r;
  }
  if (!isC(b) && Number.isInteger(b) && Math.abs(b) <= 64) {
    // Exact for small whole powers (i^2 = -1, not -1 + 1e-16i).
    let out = 1, base = b < 0 ? cdiv(1, a) : a;
    for (let n = Math.abs(b); n > 0; n >>= 1) {
      if (n & 1) out = cmul(out, base);
      base = cmul(base, base);
    }
    return out;
  }
  if (reOf(a) === 0 && imOf(a) === 0) return 0;
  return cexp(cmul(b, cln(a)));
}

// ── Special functions ───────────────────────────────────────────────────────

const G = 7;
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function gamma(x) {
  if (Number.isInteger(x)) {
    if (x <= 0) return NaN;
    if (x <= 171) { let f = 1; for (let k = 2; k < x; k++) f *= k; return f; }
    return Infinity;
  }
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  x -= 1;
  let a = LANCZOS[0];
  const t = x + G + 0.5;
  for (let k = 1; k < G + 2; k++) a += LANCZOS[k] / (x + k);
  return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * a;
}
const factorial = n => gamma(n + 1);
function gcd2(a, b) { a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b)); while (b) [a, b] = [b, a % b]; return a; }
function nCr(n, r) {
  if (r < 0 || r > n) return 0;
  if (!Number.isInteger(n) || !Number.isInteger(r)) return factorial(n) / (factorial(r) * factorial(n - r));
  r = Math.min(r, n - r);
  let out = 1;
  for (let k = 1; k <= r; k++) out = (out * (n - r + k)) / k;
  return Math.round(out);
}
const nPr = (n, r) => (r < 0 || r > n ? 0 : Math.round(factorial(n) / factorial(n - r)));
const median = xs => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
/** sin, cos, tan of exact multiples of quarter turns are exact (sin π = 0, not 1.2e-16). */
const snap = v => (Math.abs(v) < 1e-15 ? 0 : v);

// ── Functions ───────────────────────────────────────────────────────────────
// Each entry: min / max number of arguments, `real(args, ctx)` and, when it
// has one, `complex(args, ctx)` (used as soon as an argument is complex, or
// when the real result is undefined and complex numbers are allowed).

const angleIn = (x, ctx) => (ctx.deg ? (x * Math.PI) / 180 : x);
const angleOut = (x, ctx) => (ctx.deg ? (x * 180) / Math.PI : x);
const trig = (f, cf) => ({ min: 1, max: 1, real: ([x], ctx) => snap(f(angleIn(x, ctx))), complex: cf && (([z], ctx) => cf(ctx.deg ? cmul(z, Math.PI / 180) : z)) });
const inverse = f => ({ min: 1, max: 1, real: ([x], ctx) => angleOut(f(x), ctx) });
const real1 = f => ({ min: 1, max: 1, real: ([x]) => f(x) });
const list = f => ({ min: 1, max: Infinity, real: args => f(args) });

const FUNCTIONS = {
  sin: trig(Math.sin, csin),
  cos: trig(Math.cos, ccos),
  tan: trig(Math.tan, z => cdiv(csin(z), ccos(z))),
  cot: trig(x => 1 / Math.tan(x)),
  sec: trig(x => 1 / Math.cos(x)),
  csc: trig(x => 1 / Math.sin(x)),
  asin: inverse(Math.asin),
  acos: inverse(Math.acos),
  atan: inverse(Math.atan),
  acot: inverse(x => Math.atan(1 / x)),
  asec: inverse(x => Math.acos(1 / x)),
  acsc: inverse(x => Math.asin(1 / x)),
  atan2: { min: 2, max: 2, real: ([y, x], ctx) => angleOut(Math.atan2(y, x), ctx) },
  sinh: real1(Math.sinh),
  cosh: real1(Math.cosh),
  tanh: real1(Math.tanh),
  coth: real1(x => 1 / Math.tanh(x)),
  asinh: real1(Math.asinh),
  acosh: real1(Math.acosh),
  atanh: real1(Math.atanh),
  exp: { min: 1, max: 1, real: ([x]) => Math.exp(x), complex: ([z]) => cexp(z) },
  ln: { min: 1, max: 1, real: ([x]) => Math.log(x), complex: ([z]) => cln(z) },
  log: {
    min: 1, max: 2,
    real: ([x, b]) => (b === undefined ? Math.log10(x) : Math.log(x) / Math.log(b)),
    complex: ([z, b]) => cdiv(cln(z), b === undefined ? Math.LN10 : cln(b)),
  },
  log10: { min: 1, max: 1, real: ([x]) => Math.log10(x), complex: ([z]) => cdiv(cln(z), Math.LN10) },
  log2: { min: 1, max: 1, real: ([x]) => Math.log2(x), complex: ([z]) => cdiv(cln(z), Math.LN2) },
  sqrt: { min: 1, max: 1, real: ([x]) => Math.sqrt(x), complex: ([z]) => csqrt(z) },
  cbrt: real1(Math.cbrt),
  root: { min: 2, max: 2, real: ([x, n]) => realPow(x, 1 / n), complex: ([z, n]) => cpow(z, cdiv(1, n)) },
  abs: { min: 1, max: 1, real: ([x]) => Math.abs(x), complex: ([z]) => cabs(z) },
  sign: real1(Math.sign),
  floor: real1(Math.floor),
  ceil: real1(Math.ceil),
  round: { min: 1, max: 2, real: ([x, n = 0]) => Math.round(x * 10 ** n) / 10 ** n },
  trunc: real1(Math.trunc),
  frac: real1(x => x - Math.trunc(x)),
  min: list(xs => Math.min(...xs)),
  max: list(xs => Math.max(...xs)),
  mean: list(xs => xs.reduce((a, b) => a + b, 0) / xs.length),
  median: list(median),
  gcd: list(xs => xs.reduce(gcd2)),
  lcm: list(xs => xs.reduce((a, b) => Math.abs(Math.round(a) * Math.round(b)) / gcd2(a, b))),
  mod: { min: 2, max: 2, real: ([a, b]) => ((a % b) + b) % b },
  nCr: { min: 2, max: 2, real: ([n, r]) => nCr(n, r) },
  nPr: { min: 2, max: 2, real: ([n, r]) => nPr(n, r) },
  fact: real1(factorial),
  gamma: real1(gamma),
  hypot: list(xs => Math.hypot(...xs)),
  deg: real1(x => (x * 180) / Math.PI),
  rad: real1(x => (x * Math.PI) / 180),
  re: { min: 1, max: 1, real: ([x]) => x, complex: ([z]) => reOf(z) },
  im: { min: 1, max: 1, real: () => 0, complex: ([z]) => imOf(z) },
  arg: { min: 1, max: 1, real: ([x], ctx) => angleOut(x < 0 ? Math.PI : 0, ctx), complex: ([z], ctx) => angleOut(carg(z), ctx) },
  conj: { min: 1, max: 1, real: ([x]) => x, complex: ([z]) => C(reOf(z), -imOf(z)) },
};
const ALIASES = { arcsin: 'asin', arccos: 'acos', arctan: 'atan', sh: 'sinh', ch: 'cosh', th: 'tanh', tg: 'tan', lg: 'log10' };
for (const [alias, name] of Object.entries(ALIASES)) FUNCTIONS[alias] = FUNCTIONS[name];

/** Functions whose first argument is an expression in a variable (evaluated many times). */
const CALCULUS = {
  deriv: [3, 3], diff: [3, 3], integral: [4, 4], int: [4, 4], solve: [3, 4], sum: [4, 4], prod: [4, 4],
};

export const FUNCTION_NAMES = new Set([...Object.keys(FUNCTIONS), ...Object.keys(CALCULUS)]);

export const CONSTANTS = {
  pi: Math.PI, 'π': Math.PI, e: Math.E, tau: 2 * Math.PI, 'τ': 2 * Math.PI,
  phi: (1 + Math.sqrt(5)) / 2, 'φ': (1 + Math.sqrt(5)) / 2, inf: Infinity, '∞': Infinity, i: new Complex(0, 1),
};

// ── Tokens ──────────────────────────────────────────────────────────────────

const GREEK = 'αβγδεζηθικλμνξοπρστυφχψωΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
const isLetter = ch => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || GREEK.includes(ch);
const isDigit = ch => ch >= '0' && ch <= '9';
const SUPERSCRIPT = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9 };
const SYMBOLS = { '×': '*', '·': '*', '∙': '*', '÷': '/', '−': '-', '–': '-', '≤': '<=', '≥': '>=', '**': '^' };

/**
 * Splits a run of letters into the names it is made of: "sinx" → sin x,
 * "2pix" → pi x, "xy" → x y. Known names (functions, constants, variables)
 * are taken longest first; anything else, letter by letter.
 */
function splitName(name, known) {
  if (known.has(name) || name.includes('_')) return [name];
  const out = [];
  for (let i = 0; i < name.length;) {
    let len = 0;
    for (let j = name.length; j > i + 1; j--) if (known.has(name.slice(i, j))) { len = j - i; break; }
    if (!len) len = 1;
    out.push(name.slice(i, i + len));
    i += len;
  }
  return out;
}

function tokenize(src, known) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (isDigit(ch) || (ch === '.' && isDigit(src[i + 1] || ''))) {
      const m = /^(\d*\.?\d*)(?:[eE]([+-]?\d+))?/.exec(src.slice(i));
      tokens.push({ type: 'num', value: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (ch in SUPERSCRIPT) {
      let digits = '';
      while (src[i] in SUPERSCRIPT) digits += SUPERSCRIPT[src[i++]];
      tokens.push({ type: 'op', value: '^' }, { type: 'num', value: Number(digits) });
      continue;
    }
    if (isLetter(ch)) {
      let j = i;
      while (j < src.length && isLetter(src[j])) j++;
      let name = src.slice(i, j);
      // A subscript (x_1, a_n) or a function name ending in digits (log10, atan2).
      if (src[j] === '_' && /[\w]/.test(src[j + 1] || '')) {
        j++;
        while (j < src.length && /[\w]/.test(src[j])) j++;
        name = src.slice(i, j);
      } else if (isDigit(src[j] || '')) {
        let k = j;
        while (isDigit(src[k] || '')) k++;
        if (FUNCTION_NAMES.has(src.slice(i, k))) { name = src.slice(i, k); j = k; }
      }
      for (const part of splitName(name, known)) tokens.push({ type: 'ident', value: part });
      i = j;
      continue;
    }
    if (ch === '√') { tokens.push({ type: 'ident', value: 'sqrt' }); i++; continue; }
    if (ch === '∞') { tokens.push({ type: 'ident', value: '∞' }); i++; continue; }
    const two = src.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '**') { tokens.push({ type: 'op', value: SYMBOLS[two] || two }); i += 2; continue; }
    if (ch in SYMBOLS) { tokens.push({ type: 'op', value: SYMBOLS[ch] }); i++; continue; }
    if ('+-*/^!%=<>'.includes(ch)) { tokens.push({ type: 'op', value: ch }); i++; continue; }
    if (ch === '(' || ch === '[') { tokens.push({ type: 'lparen' }); i++; continue; }
    if (ch === ')' || ch === ']') { tokens.push({ type: 'rparen' }); i++; continue; }
    if (ch === ',' || ch === ';') { tokens.push({ type: 'comma' }); i++; continue; }
    if (ch === '|') { tokens.push({ type: 'bar' }); i++; continue; }
    throw new MathError('syntax', ch);
  }
  tokens.push({ type: 'eof' });
  return tokens;
}

// ── Parser (precedence climbing) ────────────────────────────────────────────

const BP = { compare: 5, add: 10, mul: 20, implicit: 21, unary: 25, pow: 30, postfix: 40 };
const COMPARE = new Set(['=', '<', '>', '<=', '>=']);

class Parser {
  constructor(tokens, functions, allowCompare) {
    this.tokens = tokens;
    this.pos = 0;
    this.functions = functions;
    this.allowCompare = allowCompare;
    this.absDepth = 0;
  }
  peek() { return this.tokens[this.pos]; }
  next() { return this.tokens[this.pos++]; }
  expect(type) {
    const t = this.next();
    if (t.type !== type) throw new MathError('syntax');
    return t;
  }

  /** Whether `t` can start an operand (then it multiplies what is before it). */
  startsOperand(t) {
    return t.type === 'num' || t.type === 'ident' || t.type === 'lparen' || (t.type === 'bar' && this.absDepth === 0);
  }

  bindingPower(t) {
    if (t.type === 'op') {
      if (COMPARE.has(t.value)) return this.allowCompare ? BP.compare : 0;
      if (t.value === '+' || t.value === '-') return BP.add;
      if (t.value === '*' || t.value === '/') return BP.mul;
      if (t.value === '^') return BP.pow;
      if (t.value === '!' || t.value === '%') return BP.postfix;
    }
    return this.startsOperand(t) ? BP.implicit : 0;
  }

  expression(rbp = 0) {
    let left = this.operand();
    for (;;) {
      const t = this.peek();
      const bp = this.bindingPower(t);
      if (bp <= rbp) return left;
      if (t.type !== 'op') {
        left = { type: 'bin', op: '*', left, right: this.expression(BP.implicit) };
        continue;
      }
      this.next();
      if (t.value === '!' || t.value === '%') left = { type: 'post', op: t.value, arg: left };
      else if (COMPARE.has(t.value)) left = { type: 'cmp', op: t.value, left, right: this.expression(BP.compare) };
      else left = { type: 'bin', op: t.value, left, right: this.expression(t.value === '^' ? BP.pow - 1 : bp) };
    }
  }

  arguments() {
    this.expect('lparen');
    const args = [];
    if (this.peek().type === 'rparen') { this.next(); return args; }
    for (;;) {
      args.push(this.expression(0));
      const t = this.next();
      if (t.type === 'rparen') return args;
      if (t.type !== 'comma') throw new MathError('syntax');
    }
  }

  operand() {
    const t = this.next();
    if (t.type === 'num') return { type: 'num', value: t.value };
    if (t.type === 'ident') {
      if (this.functions.has(t.value)) {
        if (this.peek().type === 'lparen') return { type: 'call', name: t.value, args: this.arguments() };
        // Without parentheses: sin x, ln 2x, √x² (up to × ÷ + −).
        return { type: 'call', name: t.value, args: [this.expression(BP.mul)] };
      }
      return { type: 'var', name: t.value };
    }
    if (t.type === 'op' && (t.value === '-' || t.value === '+')) {
      const arg = this.expression(BP.unary);
      return t.value === '-' ? { type: 'neg', arg } : arg;
    }
    if (t.type === 'lparen') {
      const items = [this.expression(0)];
      while (this.peek().type === 'comma') { this.next(); items.push(this.expression(0)); }
      this.expect('rparen');
      return items.length > 1 ? { type: 'tuple', items } : items[0];
    }
    if (t.type === 'bar') {
      this.absDepth++;
      const arg = this.expression(0);
      this.expect('bar');
      this.absDepth--;
      return { type: 'call', name: 'abs', args: [arg] };
    }
    throw new MathError(t.type === 'eof' ? 'empty' : 'syntax');
  }
}

/**
 * Parses an expression into a tree. `known`: names of variables and user
 * functions (so "ab" reads as one variable when it is one); `functions`: the
 * user functions' names; `compare`: equations and inequalities allowed.
 */
export function parse(src, { variables = [], functions = [], compare = false } = {}) {
  const fnNames = new Set([...FUNCTION_NAMES, ...functions]);
  const known = new Set([...fnNames, ...Object.keys(CONSTANTS), ...variables]);
  const tokens = tokenize(src, known);
  if (tokens.length === 1) throw new MathError('empty');
  const parser = new Parser(tokens, fnNames, compare);
  const tree = parser.expression(0);
  if (parser.peek().type !== 'eof') throw new MathError('syntax');
  return tree;
}

const NAME = '[A-Za-zα-ωΑ-Ω][A-Za-zα-ωΑ-Ω0-9_]*';
const DEFINITION = new RegExp(`^\\s*(${NAME})\\s*\\(\\s*(${NAME}(?:\\s*,\\s*${NAME})*)\\s*\\)\\s*=(?![=<>])([\\s\\S]*)$`);
const ASSIGNMENT = new RegExp(`^\\s*(${NAME})\\s*=(?![=<>])([\\s\\S]*)$`);

/**
 * A statement: { kind: 'define', name, params, src } (f(x) = …),
 * { kind: 'assign', name, src } (a = …) or { kind: 'expr', src }.
 * `reserved` names are never assigned to (the grapher's x, y, r).
 */
export function readStatement(src, reserved = []) {
  const def = DEFINITION.exec(src);
  if (def && !FUNCTION_NAMES.has(def[1]) && !reserved.includes(def[1])) {
    return { kind: 'define', name: def[1], params: def[2].split(',').map(s => s.trim()), src: def[3] };
  }
  const asg = ASSIGNMENT.exec(src);
  if (asg && !FUNCTION_NAMES.has(asg[1]) && !(asg[1] in CONSTANTS) && !reserved.includes(asg[1])) {
    return { kind: 'assign', name: asg[1], src: asg[2] };
  }
  return { kind: 'expr', src };
}

/** The variables a tree reads (to tell y = f(x) from x = g(y), a constant from a curve…). */
export function variablesOf(tree, out = new Set()) {
  if (!tree) return out;
  if (tree.type === 'var') out.add(tree.name);
  for (const k of ['left', 'right', 'arg']) if (tree[k]) variablesOf(tree[k], out);
  for (const k of ['args', 'items']) if (tree[k]) tree[k].forEach(n => variablesOf(n, out));
  return out;
}

// ── Numerical calculus ──────────────────────────────────────────────────────

const real = v => (isC(v) ? (Math.abs(v.im) < 1e-12 ? v.re : NaN) : v);

function derivative(f, a) {
  const h = 1e-4 * Math.max(1, Math.abs(a));
  const d = s => (real(f(a + s)) - real(f(a - s))) / (2 * s);
  return (4 * d(h / 2) - d(h)) / 3; // Richardson extrapolation
}

const INTEGRAL_BUDGET = 200000; // evaluations, so an awkward integrand cannot freeze the page

function integrate(f, a, b) {
  if (a === b) return 0;
  if (a > b) return -integrate(f, b, a);
  let budget = INTEGRAL_BUDGET;
  const g = x => { budget--; return real(f(x)); };
  const simpson = (x0, x1, f0, fm, f1) => ((x1 - x0) / 6) * (f0 + 4 * fm + f1);
  const step = (x0, x1, f0, fm, f1, whole, eps, depth) => {
    const m = (x0 + x1) / 2;
    const lm = g((x0 + m) / 2), rm = g((m + x1) / 2);
    const left = simpson(x0, m, f0, lm, fm), right = simpson(m, x1, fm, rm, f1);
    if (depth <= 0 || budget <= 0 || Math.abs(left + right - whole) <= 15 * eps) return left + right + (left + right - whole) / 15;
    return step(x0, m, f0, lm, fm, left, eps / 2, depth - 1) + step(m, x1, fm, rm, f1, right, eps / 2, depth - 1);
  };
  // Split in pieces first, so narrow features are not missed.
  const pieces = 16;
  let total = 0;
  for (let k = 0; k < pieces; k++) {
    const x0 = a + ((b - a) * k) / pieces, x1 = a + ((b - a) * (k + 1)) / pieces;
    const f0 = g(x0), f1 = g(x1), fm = g((x0 + x1) / 2);
    total += step(x0, x1, f0, fm, f1, simpson(x0, x1, f0, fm, f1), 1e-11, 40);
  }
  return total;
}

/** A root of f: in [a, b] when given (sign change), else near `guess`. */
function findRoot(f, guess, b) {
  const g = x => real(f(x));
  const bisect = (lo, hi) => {
    let flo = g(lo);
    for (let k = 0; k < 200; k++) {
      const mid = (lo + hi) / 2;
      const fm = g(mid);
      if (fm === 0 || hi - lo < 1e-15 * Math.max(1, Math.abs(mid))) return mid;
      if (Math.sign(fm) === Math.sign(flo)) { lo = mid; flo = fm; } else hi = mid;
    }
    return (lo + hi) / 2;
  };
  if (b !== undefined) {
    if (Math.sign(g(guess)) === Math.sign(g(b))) throw new MathError('domain');
    return bisect(Math.min(guess, b), Math.max(guess, b));
  }
  // Newton's method, then a search for a sign change around the guess.
  let x = guess;
  for (let k = 0; k < 60; k++) {
    const fx = g(x);
    if (Math.abs(fx) < 1e-14) return x;
    const d = derivative(f, x);
    if (!Number.isFinite(d) || d === 0) break;
    const nx = x - fx / d;
    if (!Number.isFinite(nx)) break;
    if (Math.abs(nx - x) < 1e-13 * Math.max(1, Math.abs(x))) return nx;
    x = nx;
  }
  for (let span = 1; span <= 1e6; span *= 2) {
    const n = 64;
    let prev = guess - span, fprev = g(prev);
    for (let k = 1; k <= 2 * n; k++) {
      const cur = guess - span + (span * k) / n;
      const fcur = g(cur);
      if (Number.isFinite(fprev) && Number.isFinite(fcur) && Math.sign(fprev) !== Math.sign(fcur)) return bisect(prev, cur);
      prev = cur;
      fprev = fcur;
    }
  }
  throw new MathError('domain');
}

// ── Compilation ─────────────────────────────────────────────────────────────

const MAX_DEPTH = 200; // user functions calling themselves

/**
 * Turns a tree into a function of a scope (an object of variable values,
 * whose prototype holds the user's variables). `ctx`:
 *   complex     complex numbers allowed (else complex results are NaN)
 *   deg         angles in degrees
 *   functions   Map name → { params, body (compiled) } — the user's functions
 */
export function compile(tree, ctx) {
  const arith = {
    '+': (a, b) => (isC(a) || isC(b) ? cadd(a, b) : a + b),
    '-': (a, b) => (isC(a) || isC(b) ? csub(a, b) : a - b),
    '*': (a, b) => (isC(a) || isC(b) ? cmul(a, b) : a * b),
    '/': (a, b) => (isC(a) || isC(b) ? cdiv(a, b) : a / b),
    '^': (a, b) => {
      if (isC(a) || isC(b)) return cpow(a, b);
      const r = realPow(a, b);
      return Number.isNaN(r) && ctx.complex && !Number.isNaN(a) && !Number.isNaN(b) ? cpow(a, b) : r;
    },
  };
  const keep = v => (isC(v) && !ctx.complex ? NaN : v);

  const build = node => {
    switch (node.type) {
      case 'num': { const v = node.value; return () => v; }
      case 'var': {
        const name = node.name;
        const constant = CONSTANTS[name];
        return scope => {
          const v = scope[name];
          if (v !== undefined) return v;
          if (constant !== undefined) return keep(constant);
          throw new MathError('unknown', name);
        };
      }
      case 'neg': {
        const arg = build(node.arg);
        return s => { const v = arg(s); return isC(v) ? C(-v.re, -v.im) : -v; };
      }
      case 'bin': {
        const l = build(node.left), r = build(node.right), op = arith[node.op];
        return s => keep(op(l(s), r(s)));
      }
      case 'post': {
        const arg = build(node.arg);
        if (node.op === '%') return s => { const v = arg(s); return isC(v) ? cdiv(v, 100) : v / 100; };
        return s => { const v = arg(s); if (isC(v)) throw new MathError('domain'); return factorial(v); };
      }
      case 'cmp': {
        const l = build(node.left), r = build(node.right);
        return s => real(l(s)) - real(r(s)); // the grapher reads the sign
      }
      case 'tuple': {
        const items = node.items.map(build);
        return s => items.map(f => f(s));
      }
      case 'call': return buildCall(node);
      default: throw new MathError('syntax');
    }
  };

  const buildCall = node => {
    const { name, args } = node;
    // Calculus: the first argument is an expression in the variable named second.
    if (CALCULUS[name]) {
      const [lo, hi] = CALCULUS[name];
      if (args.length < lo || args.length > hi || args[1].type !== 'var') throw new MathError('arity', name);
      const varName = args[1].name;
      const body = build(args[0]);
      const rest = args.slice(2).map(build);
      const fnOf = s => {
        const local = Object.create(s);
        return x => { local[varName] = x; return body(local); };
      };
      const num = (f, s) => { const v = real(f(s)); if (Number.isNaN(v)) throw new MathError('domain'); return v; };
      if (name === 'deriv' || name === 'diff') return s => derivative(fnOf(s), num(rest[0], s));
      if (name === 'integral' || name === 'int') return s => integrate(fnOf(s), num(rest[0], s), num(rest[1], s));
      if (name === 'solve') return s => findRoot(fnOf(s), num(rest[0], s), rest[1] ? num(rest[1], s) : undefined);
      return s => { // sum, prod
        const f = fnOf(s);
        const a = Math.round(num(rest[0], s)), b = Math.round(num(rest[1], s));
        if (b - a > 1e6) throw new MathError('domain');
        let acc = name === 'sum' ? 0 : 1;
        for (let k = a; k <= b; k++) acc = name === 'sum' ? arith['+'](acc, f(k)) : arith['*'](acc, f(k));
        return acc;
      };
    }
    const compiled = args.map(build);
    const user = ctx.functions?.get(name);
    if (user) {
      if (compiled.length !== user.params.length) throw new MathError('arity', name);
      let depth = 0;
      return s => {
        const local = Object.create(ctx.globals || s);
        user.params.forEach((p, k) => { local[p] = compiled[k](s); });
        if (++depth > MAX_DEPTH) { depth = 0; throw new MathError('domain'); }
        try { return user.body(local); } finally { depth--; }
      };
    }
    const fn = FUNCTIONS[name];
    if (!fn) throw new MathError('unknown', name);
    if (compiled.length < fn.min || compiled.length > fn.max) throw new MathError('arity', name);
    return s => {
      const values = compiled.map(f => f(s));
      if (values.some(isC)) {
        if (!fn.complex) {
          if (ctx.complex) throw new MathError('domain');
          return NaN;
        }
        return keep(fn.complex(values, ctx));
      }
      const v = fn.real(values, ctx);
      // Outside the real domain (sqrt(-4), ln(-1)): a complex result when allowed.
      if (Number.isNaN(v) && ctx.complex && fn.complex && !values.some(Number.isNaN)) return fn.complex(values, ctx);
      return v;
    };
  };

  return build(tree);
}

// ── The calculator ──────────────────────────────────────────────────────────

/**
 * A calculator's memory: variables (with Ans, the last answer) and user
 * functions. run(src) evaluates a line and returns
 * { kind: 'value' | 'assign' | 'define', value?, name? }.
 */
export function createCalculator() {
  // No prototype: a name like "constructor" is not a variable.
  const globals = Object.assign(Object.create(null), { Ans: 0 });
  const functions = new Map();
  const names = () => ({ variables: Object.keys(globals), functions: [...functions.keys()] });

  function evaluate(src, opts) {
    const tree = parse(src, names());
    return compile(tree, { ...opts, functions, globals })(Object.create(globals));
  }

  return {
    globals,
    functions,
    run(src, { deg = false, complex = true } = {}) {
      const st = readStatement(src);
      if (st.kind === 'define') {
        const body = compile(parse(st.src, { variables: [...Object.keys(globals), ...st.params], functions: [...functions.keys(), st.name] }),
          { deg, complex, functions, globals });
        functions.set(st.name, { params: st.params, body, src: st.src.trim() });
        return { kind: 'define', name: st.name, params: st.params };
      }
      const value = evaluate(st.kind === 'assign' ? st.src : src, { deg, complex });
      if (Array.isArray(value)) throw new MathError('syntax');
      if (st.kind === 'assign') { globals[st.name] = value; return { kind: 'assign', name: st.name, value }; }
      globals.Ans = value;
      return { kind: 'value', value };
    },
    /** Evaluates without remembering anything (live preview while typing). */
    peek(src, { deg = false, complex = true } = {}) {
      const st = readStatement(src);
      if (st.kind === 'define') return null;
      const value = evaluate(st.kind === 'assign' ? st.src : src, { deg, complex });
      return Array.isArray(value) ? null : value;
    },
  };
}

// ── Display ─────────────────────────────────────────────────────────────────

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const superscript = n => String(n).split('').map(c => SUP[c]).join('');
const trimZeros = s => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);

/** A real number for display: plain, or × 10ⁿ (engineering: n a multiple of 3). */
export function formatReal(x, { digits = 10, eng = false } = {}) {
  if (Number.isNaN(x)) return null;
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  if (x === 0) return '0';
  const neg = x < 0;
  const ax = Math.abs(x);
  let exp = Math.floor(Math.log10(ax));
  let out;
  if (!eng && exp >= -6 && exp < digits) {
    out = String(Number(ax.toPrecision(digits))); // never in exponent form in this range
  } else {
    if (eng) exp = Math.floor(exp / 3) * 3;
    let mant = Number((ax / 10 ** exp).toPrecision(digits));
    if (!eng && mant >= 10) { mant /= 10; exp += 1; }
    if (eng && mant >= 1000) { mant /= 1000; exp += 3; }
    out = exp === 0 ? trimZeros(String(mant)) : `${trimZeros(String(mant))}×10${superscript(exp)}`;
  }
  return neg ? `−${out}` : out;
}

/** A value for display (null when undefined). Complex numbers read a + bi. */
export function formatValue(v, opts) {
  if (!isC(v)) return formatReal(v, opts);
  const re = formatReal(v.re, opts), im = formatReal(Math.abs(v.im), opts);
  if (re === null || im === null) return null;
  const imPart = `${im === '1' ? '' : im}i`;
  if (v.re === 0) return v.im < 0 ? `−${imPart}` : imPart;
  return `${re} ${v.im < 0 ? '−' : '+'} ${imPart}`;
}

/** p/q close to x (q ≤ maxDen), or null — shown next to decimals that are fractions. */
export function toFraction(x, maxDen = 10000) {
  if (isC(x) || !Number.isFinite(x) || Number.isInteger(x)) return null;
  let h0 = 0, h1 = 1, k0 = 1, k1 = 0, b = x;
  for (let n = 0; n < 40; n++) {
    const a = Math.floor(b);
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (k1 > maxDen) return null;
    if (Math.abs(x - h1 / k1) < 1e-12 * Math.max(1, Math.abs(x))) break;
    b = 1 / (b - a);
    if (!Number.isFinite(b)) break;
  }
  if (k1 <= 1 || k1 > maxDen || Math.abs(x - h1 / k1) > 1e-9 * Math.max(1, Math.abs(x))) return null;
  return `${h1 < 0 ? '−' : ''}${Math.abs(h1)}/${k1}`;
}

export const isComplex = isC;
