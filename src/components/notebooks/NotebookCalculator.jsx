/**
 * NotebookCalculator — calculators floating over the notebook.
 * --------------------------------------------------------------------------
 * A window that moves by its header, with three tabs:
 *   - Simple: the four operations, ±, %, as on a pocket calculator;
 *   - Scientific: an expression line with a live result, a keypad with
 *     second functions (trigonometry and hyperbolic functions, logarithms,
 *     powers and roots, complex numbers, combinatorics, derivatives,
 *     integrals, sums, equation solving), degrees or radians, engineering
 *     notation, fractions, variables (a = 2), functions (f(x) = …), Ans, a
 *     history to reuse results, and the list of functions;
 *   - Graphing: NotebookGrapher.
 * A result (or a graph) can be put on the page in view. The mathematics is
 * lib/mathEval; the tab, the window's place and the angle mode are
 * remembered in this browser.
 *
 * Props: { onClose, onInsertText(text), onInsertImage(blob) }
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Calculator, SquareFunction, ChartSpline, Delete, CornerDownLeft, CircleQuestionMark, Trash2, TextCursorInput } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { createCalculator, formatValue, formatReal, toFraction, isComplex, MathError } from '../../lib/mathEval';
import NotebookGrapher from './NotebookGrapher';
import { iconBtn, smallHeading } from './notebookUi';

const STORE = 'blokly-calculator';
const TABS = [
  { id: 'simple', Icon: Calculator, key: 'notebooks.calcSimple' },
  { id: 'scientific', Icon: SquareFunction, key: 'notebooks.calcScientific' },
  { id: 'graph', Icon: ChartSpline, key: 'notebooks.calcGraph' },
];
const WIDTH = { simple: 300, scientific: 430, graph: 900 };
const HISTORY_MAX = 60;
const ERROR_KEYS = { syntax: 'notebooks.calcErrSyntax', unknown: 'notebooks.calcErrUnknown', arity: 'notebooks.calcErrArity', domain: 'notebooks.calcErrDomain', empty: 'notebooks.calcErrSyntax' };

function loadPrefs() {
  try { return { tab: 'scientific', deg: false, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { return { tab: 'scientific', deg: false }; }
}

/** A machine-readable copy of a value, to type it back in an expression. */
function plainValue(v) {
  if (!isComplex(v)) return Number.isFinite(v) ? String(v) : '';
  return `(${v.re}${v.im < 0 ? '-' : '+'}${Math.abs(v.im)}i)`;
}

const keyStyle = (kind, active = false) => ({
  height: kind === 'big' ? 52 : 40, borderRadius: 12, border: 'none', cursor: 'pointer', padding: '0 4px',
  fontSize: kind === 'fn' ? '.8rem' : '1rem', fontWeight: kind === 'fn' ? 600 : 700, fontVariantNumeric: 'tabular-nums',
  background: kind === 'accent' ? 'var(--accent)' : kind === 'op' ? 'var(--accent-subtle)' : active ? 'var(--accent-subtle)'
    : kind === 'fn' ? 'var(--bg-card-hover)' : 'var(--bg-input)',
  color: kind === 'accent' ? 'var(--bg-base)' : kind === 'op' || active ? 'var(--accent)' : 'var(--text-primary)',
  boxShadow: 'inset 0 -1px 0 rgba(0,0,0,.18)',
});

// ── Simple ──────────────────────────────────────────────────────────────────

const OP_SIGNS = { '+': '+', '-': '−', '*': '×', '/': '÷' };

function SimpleCalc({ onInsertText }) {
  const { t } = useTranslation();
  const [calc] = useState(createCalculator); // its memory (variables, functions, Ans) lives on
  const [tokens, setTokens] = useState([]);   // numbers and operators typed so far, e.g. ['12', '+']
  const [entry, setEntry] = useState('0');    // the number being typed (null: an operator was just typed)
  const [done, setDone] = useState(null);     // after "=": { expr, value }

  const evaluate = list => {
    const src = list.map(x => (OP_SIGNS[x] ? x : `(${x})`)).join(' ');
    try {
      const v = calc.peek(src, { complex: false });
      return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
    } catch { return NaN; }
  };
  const show = list => list.map(x => OP_SIGNS[x] || x.replace('-', '−')).join(' ');

  function press(key) {
    if (/^\d$/.test(key)) {
      if (done) { setDone(null); setTokens([]); setEntry(key); return; }
      setEntry(e => (e === null || e === '0' ? key : e === '-0' ? `-${key}` : e.replace('-', '').length >= 15 ? e : e + key));
    } else if (key === '.') {
      if (done) { setDone(null); setTokens([]); setEntry('0.'); return; }
      setEntry(e => (e === null ? '0.' : e.includes('.') ? e : `${e}.`));
    } else if (OP_SIGNS[key]) {
      if (done) { setTokens([String(done.value), key]); setEntry(null); setDone(null); return; }
      if (entry === null) setTokens(tk => (tk.length ? [...tk.slice(0, -1), key] : tk));
      else { setTokens(tk => [...tk, entry.replace(/\.$/, ''), key]); setEntry(null); }
    } else if (key === '=') {
      if (done) return;
      const list = entry === null ? tokens.slice(0, -1) : [...tokens, entry.replace(/\.$/, '')];
      if (!list.length) return;
      const value = evaluate(list);
      setDone({ expr: show(list), value });
      setTokens([]);
      setEntry(Number.isFinite(value) ? String(value) : '0');
    } else if (key === 'AC') {
      setTokens([]); setEntry('0'); setDone(null);
    } else if (key === 'back') {
      if (done) { setDone(null); return; }
      if (entry !== null) setEntry(e => (e.length > 1 && e !== '-0' ? e.slice(0, -1).replace(/^-$/, '0') : tokens.length ? null : '0'));
      else if (tokens.length) { setEntry(tokens[tokens.length - 2]); setTokens(tk => tk.slice(0, -2)); }
    } else if (key === 'neg') {
      if (done) { setDone(null); setTokens([]); }
      setEntry(e => (e === null ? e : e.startsWith('-') ? e.slice(1) : `-${e}`));
    } else if (key === '%') {
      // As on a pocket calculator: 200 + 10 % is 200 + 20; 10 % alone is 0.1.
      if (entry === null) return;
      const n = Number(entry);
      const op = tokens[tokens.length - 1];
      const base = (op === '+' || op === '-') ? evaluate(tokens.slice(0, -1)) : 1;
      setEntry(String(Number((((op === '+' || op === '-') ? base : 1) * n / 100).toPrecision(12))));
    }
  }

  // The keyboard, while the calculator has the focus.
  const onKeyDown = e => {
    const map = { Enter: '=', '=': '=', Backspace: 'back', Escape: 'AC', Delete: 'AC', ',': '.', x: '*', X: '*', '×': '*', '÷': '/' };
    const key = map[e.key] || e.key;
    if (/^\d$/.test(key) || ['.', '+', '-', '*', '/', '%', '=', 'back', 'AC'].includes(key)) {
      e.preventDefault();
      e.stopPropagation();
      press(key);
    }
  };

  const valueText = v => (Number.isFinite(v) ? formatReal(v, { digits: 12 }) : t('notebooks.calcUndefined'));
  const big = done ? valueText(done.value) : entry === null ? show(tokens.slice(-2, -1)) : entry.replace('-', '−');
  const line = done ? `${done.expr} =` : show(tokens);
  const keys = [
    ['AC', 'AC', 'fn'], ['±', 'neg', 'fn'], ['%', '%', 'fn'], ['÷', '/', 'op'],
    ['7', '7'], ['8', '8'], ['9', '9'], ['×', '*', 'op'],
    ['4', '4'], ['5', '5'], ['6', '6'], ['−', '-', 'op'],
    ['1', '1'], ['2', '2'], ['3', '3'], ['+', '+', 'op'],
    ['0', '0'], ['.', '.'], ['⌫', 'back', 'fn'], ['=', '=', 'accent'],
  ];
  return (
    <div tabIndex={0} onKeyDown={onKeyDown} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, outline: 'none' }}>
      <div style={{ padding: '10px 12px', borderRadius: 14, background: 'var(--bg-input)', textAlign: 'right', minHeight: 72,
        display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', gap: 4 }}>
        <span style={{ fontSize: '.78rem', color: 'var(--text-muted)', minHeight: 16, overflowWrap: 'anywhere' }}>{line}</span>
        <span aria-live="polite" style={{ fontSize: big.length > 12 ? '1.3rem' : '1.9rem', fontWeight: 700, color: 'var(--text-primary)',
          fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>{big}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 7 }}>
        {keys.map(([label, key, kind]) => (
          <button key={key} onClick={() => press(key)} aria-label={key === 'back' ? t('notebooks.calcBack') : key === 'neg' ? t('notebooks.calcNegate') : label}
            style={keyStyle(kind || 'num')}>
            {key === 'back' ? <Delete size={18} style={{ verticalAlign: 'middle' }} /> : label}
          </button>
        ))}
      </div>
      {done && Number.isFinite(done.value) && (
        <button onClick={() => onInsertText(`${done.expr} ${valueText(done.value)}`)} style={{ ...iconBtn(false), width: '100%', gap: 8, fontSize: '.78rem', fontWeight: 600 }}>
          <TextCursorInput size={16} /> {t('notebooks.calcInsert')}
        </button>
      )}
    </div>
  );
}

// ── Scientific ──────────────────────────────────────────────────────────────

// [label, text typed, text after the caret, second function?]
const FN_KEYS = [
  [['sin', 'sin('], ['sin⁻¹', 'asin(']], [['cos', 'cos('], ['cos⁻¹', 'acos(']], [['tan', 'tan('], ['tan⁻¹', 'atan(']],
  [['sinh', 'sinh('], ['sinh⁻¹', 'asinh(']], [['cosh', 'cosh('], ['cosh⁻¹', 'acosh(']], [['tanh', 'tanh('], ['tanh⁻¹', 'atanh(']],
  [['ln', 'ln('], ['eˣ', 'e^(']], [['log', 'log('], ['10ˣ', '10^(']], [['x²', '²'], ['√', '√(']],
  [['xʸ', '^'], ['ʸ√x', 'root(', ', )']], [['x⁻¹', '^(-1)'], ['x!', '!']], [['|x|', 'abs('], ['arg', 'arg(']],
  [['π', 'π'], ['τ', 'τ']], [['e', 'e'], ['φ', 'φ']], [['i', 'i'], ['conj', 'conj(']],
  [['nCr', 'nCr('], ['nPr', 'nPr(']], [['mod', 'mod('], ['gcd', 'gcd(']], [[',', ', '], [';', ', ']],
  [['d/dx', 'deriv(', ', x, )'], ['d/dx', 'deriv(', ', x, )']], [['∫', 'integral(', ', x, , )'], ['∫', 'integral(', ', x, , )']],
  [['Σ', 'sum(', ', n, 1, )'], ['Π', 'prod(', ', n, 1, )']], [['solve', 'solve(', ', x, 0)'], ['solve', 'solve(', ', x, 0)']],
  [['x', 'x'], ['y', 'y']], [['=', ' = '], ['f(x)=', 'f(x) = ']],
];
const NUM_KEYS = [
  ['7', '7'], ['8', '8'], ['9', '9'], ['÷', '÷', 'op'], ['(', '('],
  ['4', '4'], ['5', '5'], ['6', '6'], ['×', '×', 'op'], [')', ')'],
  ['1', '1'], ['2', '2'], ['3', '3'], ['−', '−', 'op'], ['Ans', 'Ans', 'fn'],
  ['0', '0'], ['.', '.'], ['E', 'E', 'fn'], ['+', '+', 'op'], ['run', '', 'accent'],
];
const HELP = [
  ['notebooks.calcHelpBasics', '+ − × ÷ ^  ²  √  |x|  n!  %  2π  3(x+1)  1.5E-3'],
  ['notebooks.calcHelpTrig', 'sin cos tan cot sec csc · asin acos atan atan2(y, x) · sinh cosh tanh asinh acosh atanh'],
  ['notebooks.calcHelpLog', 'exp(x)  ln(x)  log(x)  log(x, b)  log2(x)  √x  cbrt(x)  root(x, n)'],
  ['notebooks.calcHelpComplex', 'i  re(z)  im(z)  abs(z)  arg(z)  conj(z) · √(−4) = 2i'],
  ['notebooks.calcHelpAnalysis', 'deriv(x^3, x, 2) · integral(sin(x), x, 0, π) · solve(x^2 − 2, x, 1) · sum(k^2, k, 1, 10) · prod(k, k, 1, 5)'],
  ['notebooks.calcHelpComb', 'nCr(n, r)  nPr(n, r)  gcd lcm mod  floor ceil round(x, n)  min max mean median  gamma(x)'],
  ['notebooks.calcHelpVars', 'a = 2 · f(x) = x^2 + 1 · f(3) · Ans'],
];

function ScientificCalc({ deg, setDeg, onInsertText }) {
  const { t } = useTranslation();
  const [calc] = useState(createCalculator); // its memory (variables, functions, Ans) lives on
  const inputRef = useRef(null);
  const [src, setSrc] = useState('');
  const [history, setHistory] = useState([]);   // [{ expr, value, kind, name }]
  const [error, setError] = useState('');
  const [second, setSecond] = useState(false);
  const [eng, setEng] = useState(false);
  const [frac, setFrac] = useState(false);
  const [help, setHelp] = useState(false);

  const format = v => {
    if (frac) { const f = toFraction(v); if (f) return f; }
    return formatValue(v, { digits: 10, eng }) ?? t('notebooks.calcUndefined');
  };
  const errorText = e => (e instanceof MathError ? t(ERROR_KEYS[e.code] || ERROR_KEYS.syntax, { name: e.detail }) : t('notebooks.calcErrSyntax'));

  // The result as the expression is typed.
  const preview = useMemo(() => {
    if (!src.trim()) return '';
    try {
      const v = calc.peek(src, { deg });
      return v === null || v === undefined ? '' : format(v);
    } catch { return ''; }
  }, [src, deg, eng, frac, history]); // eslint-disable-line react-hooks/exhaustive-deps -- format follows eng/frac; history changes the variables

  /** Types text at the caret (`after` goes after the caret: the rest of a template). */
  function type(text, after = '') {
    const el = inputRef.current;
    const a = el?.selectionStart ?? src.length, b = el?.selectionEnd ?? a;
    setSrc(src.slice(0, a) + text + after + src.slice(b));
    setError('');
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a + text.length, a + text.length); });
  }

  function run() {
    if (!src.trim()) return;
    try {
      const res = calc.run(src, { deg });
      setHistory(h => [{ expr: src.trim(), ...res, id: Date.now() + Math.random() }, ...h].slice(0, HISTORY_MAX));
      setSrc('');
      setError('');
    } catch (e) {
      setError(errorText(e));
    }
  }

  function back() {
    const el = inputRef.current;
    const a = el?.selectionStart ?? src.length, b = el?.selectionEnd ?? a;
    if (a !== b) { setSrc(src.slice(0, a) + src.slice(b)); return; }
    if (!a) return;
    setSrc(src.slice(0, a - 1) + src.slice(a));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(a - 1, a - 1); });
  }

  const entryText = h => (h.kind === 'define' ? t('notebooks.calcDefined', { name: `${h.name}(${h.params.join(', ')})` })
    : `${h.kind === 'assign' ? `${h.name} = ` : ''}${format(h.value)}`);
  const last = history.find(h => h.kind !== 'define');
  const toggle = on => ({ ...keyStyle('fn', on), height: 32, fontSize: '.72rem' });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, minHeight: 0 }}>
      {/* History */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ ...smallHeading, flex: 1 }}>{t('notebooks.calcHistory')}</span>
        <button onClick={() => setHelp(v => !v)} aria-pressed={help} aria-label={t('notebooks.calcHelp')} title={t('notebooks.calcHelp')}
          style={{ ...iconBtn(help), width: 30, height: 30 }}><CircleQuestionMark size={16} /></button>
        <button onClick={() => setHistory([])} disabled={!history.length} aria-label={t('notebooks.calcClearHistory')} title={t('notebooks.calcClearHistory')}
          style={{ ...iconBtn(false), width: 30, height: 30, opacity: history.length ? 1 : 0.35 }}><Trash2 size={15} /></button>
      </div>
      {help ? (
        <div style={{ height: 104, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 12, background: 'var(--bg-input)' }}>
          {HELP.map(([key, syntax]) => (
            <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: '.72rem', fontWeight: 700, color: 'var(--text-secondary)' }}>{t(key)}</span>
              <code style={{ fontSize: '.72rem', color: 'var(--text-primary)', fontFamily: '"Space Mono", ui-monospace, monospace', lineHeight: 1.5 }}>{syntax}</code>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ height: 104, overflowY: 'auto', display: 'flex', flexDirection: 'column-reverse', gap: 2, padding: 6, borderRadius: 12, background: 'var(--bg-input)' }}>
          {!history.length && <span style={{ margin: 'auto', fontSize: '.74rem', color: 'var(--text-muted)', textAlign: 'center', padding: 10 }}>{t('notebooks.calcEmptyHistory')}</span>}
          {history.map(h => (
            <div key={h.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', padding: '4px 6px', borderRadius: 8 }}>
              <button onClick={() => { setSrc(h.expr); setError(''); }} title={h.expr}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, fontSize: '.74rem', color: 'var(--text-muted)',
                  fontFamily: '"Space Mono", ui-monospace, monospace', textAlign: 'right', overflowWrap: 'anywhere' }}>{h.expr}</button>
              <button onClick={() => h.kind !== 'define' && type(plainValue(h.value))} disabled={h.kind === 'define'}
                style={{ border: 'none', background: 'transparent', cursor: h.kind === 'define' ? 'default' : 'pointer', padding: 0,
                  fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', textAlign: 'right', overflowWrap: 'anywhere' }}>{entryText(h)}</button>
            </div>
          ))}
        </div>
      )}

      {/* Expression */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <input ref={inputRef} value={src} spellCheck={false} autoCapitalize="off" autoCorrect="off" inputMode="none"
          placeholder={t('notebooks.calcPlaceholder')} aria-label={t('notebooks.calcScientific')}
          onChange={e => { setSrc(e.target.value); setError(''); }}
          onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); run(); } }}
          style={{ padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${error ? 'var(--danger)' : 'var(--border-strong)'}`,
            background: 'var(--bg-input)', color: 'var(--text-primary)', fontSize: '1rem', outline: 'none',
            fontFamily: '"Space Mono", ui-monospace, monospace' }} />
        <span aria-live="polite" style={{ minHeight: 18, textAlign: 'right', fontSize: '.8rem', fontWeight: 600,
          color: error ? 'var(--danger)' : 'var(--text-secondary)' }}>
          {error || (preview && `= ${preview}`)}
        </span>
      </div>

      {/* Modes */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 5 }} onMouseDown={e => e.preventDefault()}>
        <button onClick={() => setSecond(v => !v)} aria-pressed={second} title={t('notebooks.calcSecond')} style={toggle(second)}>2nd</button>
        <button onClick={() => setDeg(!deg)} aria-pressed={deg} title={deg ? t('notebooks.calcDeg') : t('notebooks.calcRad')} style={toggle(false)}>{deg ? 'DEG' : 'RAD'}</button>
        <button onClick={() => setEng(v => !v)} aria-pressed={eng} title={t('notebooks.calcEng')} style={toggle(eng)}>ENG</button>
        <button onClick={() => setFrac(v => !v)} aria-pressed={frac} title={t('notebooks.calcFraction')} style={toggle(frac)}>a/b</button>
        <button onClick={() => last && onInsertText(`${last.expr} = ${format(last.value)}`)} disabled={!last}
          aria-label={t('notebooks.calcInsert')} title={t('notebooks.calcInsert')} style={{ ...toggle(false), opacity: last ? 1 : 0.4 }}>
          <TextCursorInput size={15} style={{ verticalAlign: 'middle' }} />
        </button>
      </div>

      {/* Keypad (the buttons keep the caret in the expression) */}
      <div onMouseDown={e => e.preventDefault()} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 5 }}>
          {FN_KEYS.map(([first, alt], k) => {
            const [label, text, after = ''] = second ? alt : first;
            return (
              <button key={k} onClick={() => { type(text, after); setSecond(false); }} title={label}
                style={{ ...keyStyle('fn', second && alt[0] !== first[0]), height: 34, fontSize: '.76rem' }}>{label}</button>
            );
          })}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
          {NUM_KEYS.map(([label, text, kind]) => (
            <button key={label} onClick={() => (label === 'run' ? run() : type(text))}
              aria-label={label === 'run' ? t('notebooks.calcEvaluate') : label} title={label === 'run' ? t('notebooks.calcEvaluate') : label}
              style={keyStyle(kind || 'num')}>
              {label === 'run' ? <CornerDownLeft size={18} style={{ verticalAlign: 'middle' }} /> : label}
            </button>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          <button onClick={back} aria-label={t('notebooks.calcBack')} style={{ ...keyStyle('fn'), height: 34 }}><Delete size={16} style={{ verticalAlign: 'middle' }} /></button>
          <button onClick={() => { setSrc(''); setError(''); }} style={{ ...keyStyle('fn'), height: 34 }}>AC</button>
        </div>
      </div>
    </div>
  );
}

// ── The window ──────────────────────────────────────────────────────────────

export default function NotebookCalculator({ onClose, onInsertText, onInsertImage }) {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState(loadPrefs);
  const [pos, setPos] = useState(null);           // { x, y } from the top left of the area; null: top right
  const boxRef = useRef(null);
  const drag = useRef(null);
  const tab = prefs.tab;

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch { /* private mode */ }
  }, [prefs]);

  const area = () => boxRef.current?.parentElement?.getBoundingClientRect();

  function onHeaderDown(e) {
    if (e.target.closest('button')) return;
    const r = boxRef.current.getBoundingClientRect(), a = area();
    drag.current = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, a };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onHeaderMove(e) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const r = boxRef.current.getBoundingClientRect();
    setPos({
      x: Math.min(Math.max(e.clientX - d.a.left - d.dx, 0), d.a.width - r.width),
      y: Math.min(Math.max(e.clientY - d.a.top - d.dy, 0), d.a.height - 48),
    });
  }
  const onHeaderUp = () => { drag.current = null; };

  const place = pos ? { left: pos.x, top: pos.y } : { right: 44, top: 58 };
  return (
    <div ref={boxRef} role="dialog" aria-label={t('notebooks.calculator')} data-calculator=""
      style={{ position: 'absolute', ...place, zIndex: 9, width: WIDTH[tab], maxWidth: 'calc(100% - 16px)',
        height: tab === 'graph' ? 'min(640px, calc(100% - 68px))' : 'auto', maxHeight: 'calc(100% - 68px)',
        display: 'flex', flexDirection: 'column', borderRadius: 18, overflow: 'hidden',
        background: 'var(--bg-modal)', border: '1px solid var(--border-strong)', boxShadow: '0 24px 60px -20px rgba(0,0,0,.65)' }}>
      <div onPointerDown={onHeaderDown} onPointerMove={onHeaderMove} onPointerUp={onHeaderUp} onPointerCancel={onHeaderUp}
        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 8px 8px 12px', cursor: 'grab', touchAction: 'none',
          borderBottom: '1px solid var(--border)', userSelect: 'none' }}>
        <div role="tablist" style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--bg-card-hover)', flex: 1, minWidth: 0 }}>
          {TABS.map(({ id, Icon, key }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setPrefs(p => ({ ...p, tab: id }))}
              style={{ ...iconBtn(tab === id), flex: 1, width: 'auto', height: 32, gap: 6, fontSize: '.74rem', fontWeight: 700, minWidth: 0 }}>
              <Icon size={15} strokeWidth={2.2} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(key)}</span>
            </button>
          ))}
        </div>
        <button onClick={onClose} aria-label={t('common.close')} title={t('common.close')} style={{ ...iconBtn(false), width: 32, height: 32 }}>
          <X size={17} />
        </button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: tab === 'graph' ? 'hidden' : 'auto' }}>
        {tab === 'simple' && <SimpleCalc onInsertText={onInsertText} />}
        {tab === 'scientific' && <ScientificCalc deg={prefs.deg} setDeg={deg => setPrefs(p => ({ ...p, deg }))} onInsertText={onInsertText} />}
        {tab === 'graph' && <NotebookGrapher onInsertImage={onInsertImage} />}
      </div>
    </div>
  );
}
