/**
 * GradeCalculator — the average calculator (moved from the former Exams page)
 * --------------------------------------------------------------------------
 * Each subject can hold a weight (`ects` or `coeff`) and a list of
 * `epreuves` (tests): { name, note, sim, pct, max }.
 *   - note : real grade   | sim : simulated grade   (toggled by `simMode`)
 *   - pct  : weight of the test within the subject (%)   | max : grade scale
 * The subject grade is a weighted average; the global average weighs subjects
 * by ECTS (or coeff). Reaching the target triggers confetti.
 *
 * Reading order: what the calculator is for, the average it gives against the
 * target, each subject with the grade still needed on its unscored tests, a
 * copy-the-recap button, and the radar once three subjects have a grade.
 * It sits in a drawer at the side of the Progression page (components/
 * GradeDrawer); the exam dates live under the planning.
 * No frames: the subjects are lines parted by hairlines, not stacked boxes.
 *
 * Reads/writes `users/{uid}/data/main` → `subjects` (only `epreuves` is written).
 *
 * Props: { user }
 */

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, updateDoc } from '../firebase/firestore';
import { db } from '../firebase/config';
import { useTranslation } from '../i18n';
import { reportSaveError, reportError } from '../lib/notify';
import { Radar, ClipboardCopy, Calculator } from 'lucide-react';
import { localDayStart } from '../lib/dayKeys';
import styles from './GradeCalculator.module.css';

// ── Pure helpers ─────────────────────────────────────────────────────────────
/** Whole days from today to an exam date (negative once past). */
function daysUntil(dateStr) {
  if (!dateStr) return null;
  return Math.round((localDayStart(dateStr) - localDayStart(Date.now())) / 86400000);
}

/** Weighted subject grade (out of 20) from its tests, or null if none scored. */
function calcNote(epreuves = [], simMode = false) {
  const valid = epreuves.filter(e => {
    const v = simMode && e.sim != null && e.sim !== '' ? e.sim : e.note;
    return v != null && v !== '' && !isNaN(parseFloat(v));
  });
  if (!valid.length) return null;
  const totalPct = valid.reduce((a, e) => a + (parseFloat(e.pct) || 100), 0);
  if (totalPct <= 0) return null;
  return valid.reduce((a, e) => {
    const v = simMode && e.sim != null && e.sim !== '' ? e.sim : e.note;
    return a + (parseFloat(v) / (parseFloat(e.max) || 20) * 20) * (parseFloat(e.pct) || 100);
  }, 0) / totalPct;
}

/** A test's grade in the mode shown (simulated or real), or null when not scored. */
function testValue(e, simMode) {
  const v = simMode && e.sim != null && e.sim !== '' ? e.sim : e.note;
  return v != null && v !== '' && !isNaN(parseFloat(v)) ? parseFloat(v) : null;
}

/**
 * The average grade (out of 20) the subject's unscored tests need for the
 * subject to reach `target`; null when every test is scored (or none exists).
 */
function neededGrade(epreuves = [], simMode, target) {
  let scored = 0, scoredW = 0, openW = 0;
  for (const e of epreuves) {
    const w = parseFloat(e.pct) || 100;
    const v = testValue(e, simMode);
    if (v === null) openW += w;
    else { scored += (v / (parseFloat(e.max) || 20)) * 20 * w; scoredW += w; }
  }
  return openW ? (target * (scoredW + openW) - scored) / openW : null;
}

// ── Confetti ─────────────────────────────────────────────────────────────────
function Confetti({ active }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    if (!active || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const particles = Array.from({ length: 120 }, () => ({
      x: Math.random() * canvas.width, y: -20,
      r: Math.random() * 6 + 3,
      color: ['#4A90D9', '#9B59B6', '#27AE60', '#F1C40F', '#E74C3C', '#57FF2B'][Math.floor(Math.random() * 6)],
      speed: Math.random() * 3 + 2, angle: Math.random() * Math.PI * 2, spin: (Math.random() - .5) * .15,
    }));
    let raf;
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(p => {
        p.y += p.speed; p.x += Math.sin(p.angle) * 2; p.angle += p.spin;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
        ctx.fillStyle = p.color; ctx.globalAlpha = Math.max(0, 1 - p.y / canvas.height);
        ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r);
        ctx.restore();
      });
      if (particles.some(p => p.y < canvas.height)) raf = requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  return active ? <canvas ref={canvasRef} style={{ position: 'fixed', inset: 0, zIndex: 9999, pointerEvents: 'none' }} /> : null;
}

// ── Radar chart (subjects with a grade) ──────────────────────────────────────
function RadarChart({ subjects, simMode }) {
  if (!subjects.length) return null;
  const size = 220, cx = size / 2, cy = size / 2, r = 80;
  const filtered = subjects.filter(s => calcNote(s.epreuves, simMode) !== null);
  if (filtered.length < 3) return null;
  const n = filtered.length;
  const points = filtered.map((s, i) => {
    const note = calcNote(s.epreuves, simMode) || 0;
    const pct = note / 20;
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + Math.cos(angle) * r * pct, y: cy + Math.sin(angle) * r * pct, lx: cx + Math.cos(angle) * (r + 22), ly: cy + Math.sin(angle) * (r + 22), note, name: s.name, color: s.color || '#4A90D9' };
  });
  const gridPoints = (pct) => filtered.map((_, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    return `${cx + Math.cos(angle) * r * pct},${cy + Math.sin(angle) * r * pct}`;
  }).join(' ');
  const polygon = points.map(p => `${p.x},${p.y}`).join(' ');
  const axisLines = filtered.map((_, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    return `M ${cx} ${cy} L ${cx + Math.cos(angle) * r} ${cy + Math.sin(angle) * r}`;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {[.25, .5, .75, 1].map(pct => (
          <polygon key={pct} points={gridPoints(pct)} fill="none" stroke="var(--border)" strokeWidth="1" />
        ))}
        {axisLines.map((d, i) => <path key={i} d={d} stroke="var(--border)" strokeWidth="1" />)}
        <polygon points={polygon} fill="rgba(74,144,217,.2)" stroke="#4A90D9" strokeWidth="1.5" />
        {points.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="4" fill={p.color} stroke="rgba(0,0,0,.3)" strokeWidth="1" />
        ))}
        {points.map((p, i) => (
          <text key={i} x={p.lx} y={p.ly} textAnchor="middle" dominantBaseline="middle"
            fontSize="8" fill="var(--text-secondary)" style={{ fontFamily: 'sans-serif' }}>
            {p.name.length > 8 ? p.name.slice(0, 7) + '…' : p.name}
          </text>
        ))}
        {[5, 10, 15, 20].map(v => (
          <text key={v} x={cx + 4} y={cy - r * (v / 20) + 4} fontSize="7" fill="var(--text-muted)" style={{ fontFamily: 'sans-serif' }}>{v}</text>
        ))}
      </svg>
    </div>
  );
}

// ── Grade row (subject + its tests) ──────────────────────────────────────────
function GradeRow({ subject, onUpdate, onSave, index, simMode, target }) {
  const { t, formatNumber } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  // New-test form state (replaces the old getElementById hacks).
  const [newName, setNewName] = useState('');
  const [newPct, setNewPct]   = useState(100);
  const [newMax, setNewMax]   = useState(20);

  const note = calcNote(subject.epreuves, simMode);
  const noteColor = note === null ? 'rgba(255,255,255,.25)' : note >= 14 ? '#27AE60' : note >= 10 ? '#F1C40F' : '#E74C3C';
  const noteBg = note === null ? 'transparent' : note >= 14 ? 'rgba(39,174,96,.15)' : note >= 10 ? 'rgba(241,196,15,.12)' : 'rgba(231,76,60,.15)';
  const color = subject.color || '#4A90D9';
  const weightLabel = subject.ects ? `${subject.ects} ECTS` : subject.coeff ? `×${subject.coeff}` : '';
  const need = neededGrade(subject.epreuves, simMode, target);

  function resetAddForm() { setNewName(''); setNewPct(100); setNewMax(20); setShowAdd(false); }

  function addEpreuve() {
    if (!newName.trim()) return;
    const updated = [...(subject.epreuves || []), { name: newName.trim(), note: '', sim: '', pct: parseFloat(newPct) || 100, max: parseFloat(newMax) || 20 }];
    onUpdate(subject.id, updated);
    onSave(subject.id, updated);
    resetAddForm();
  }

  function removeEpreuve(i) {
    const updated = (subject.epreuves || []).filter((_, j) => j !== i);
    onUpdate(subject.id, updated);
    onSave(subject.id, updated);
  }

  function updateEpreuve(i, field, value) {
    const updated = [...(subject.epreuves || [])];
    updated[i] = { ...updated[i], [field]: value };
    onUpdate(subject.id, updated);
  }

  function saveEpreuve(i, field, value) {
    const updated = [...(subject.epreuves || [])];
    updated[i] = { ...updated[i], [field]: value };
    onSave(subject.id, updated);
  }

  return (
    <motion.div initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: index * .04 }}
      style={{ borderBottom: '1px solid var(--border)', overflow: 'hidden' }}>
      <div onClick={() => setExpanded(e => !e)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', cursor: 'pointer' }}
        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-card-hover)'}
        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
        <div style={{ width: 3, height: 26, borderRadius: 3, background: color, flexShrink: 0 }} />
        <span style={{ flex: 1, fontSize: '.87rem', fontWeight: 600, color: 'var(--text-primary)' }}>{subject.name}</span>
        {weightLabel && <span style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>{weightLabel}</span>}
        {need !== null && (
          <span title={t('exams.neededHint', { target })}
            style={{ fontSize: '.64rem', fontWeight: 700, padding: '3px 9px', borderRadius: 10, background: 'var(--bg-card-hover)', whiteSpace: 'nowrap',
              color: need <= 0 ? '#3E9B5F' : need > 20 ? '#D9534F' : 'var(--text-secondary)' }}>
            {need <= 0 ? t('exams.neededSecured') : need > 20 ? t('exams.neededOut')
              : t('exams.needed', { grade: formatNumber(need, { maximumFractionDigits: 1 }) })}
          </span>
        )}
        {note !== null
          ? <div style={{ padding: '3px 10px', borderRadius: 20, background: noteBg, border: `1px solid ${noteColor}44` }}>
              <span style={{ fontSize: '.9rem', fontWeight: 800, color: noteColor }}>{note.toFixed(1)}</span>
              <span style={{ fontSize: '.58rem', color: 'var(--text-muted)', marginLeft: 2 }}>/20</span>
            </div>
          : <span style={{ fontSize: '.82rem', color: 'var(--text-muted)' }}>—</span>}
        <motion.span animate={{ rotate: expanded ? 180 : 0 }} style={{ fontSize: '.62rem', color: 'var(--text-muted)' }}>▼</motion.span>
      </div>

      <AnimatePresence>
        {expanded && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .22 }}
            style={{ overflow: 'hidden' }}>
            <div style={{ borderTop: '1px solid var(--border)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8 }}>

              {/* Tests */}
              {(subject.epreuves || []).length === 0
                ? <p style={{ fontSize: '.75rem', color: 'var(--text-muted)', textAlign: 'center', padding: '6px 0' }}>{t('exams.noTests')}</p>
                : (subject.epreuves || []).map((e, i) => {
                  const val = simMode && e.sim != null && e.sim !== '' ? e.sim : e.note;
                  const valNum = parseFloat(val);
                  const maxNum = parseFloat(e.max) || 20;
                  const vColor = !val || isNaN(valNum) ? 'rgba(255,255,255,.3)' : valNum / maxNum >= .7 ? '#27AE60' : valNum / maxNum >= .5 ? '#F1C40F' : '#E74C3C';
                  return (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                      <input value={e.name || ''} onChange={ev => updateEpreuve(i, 'name', ev.target.value)}
                        onBlur={ev => saveEpreuve(i, 'name', ev.target.value)}
                        style={{ flex: 1, background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '.75rem', outline: 'none', minWidth: 60 }} />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input type="number" min="0" max="100" placeholder="100"
                          defaultValue={e.pct || 100}
                          onBlur={ev => saveEpreuve(i, 'pct', parseFloat(ev.target.value) || 100)}
                          style={{ width: 36, padding: '2px 4px', borderRadius: 4, border: '1px solid var(--border)', background: 'var(--bg-input)', color: 'var(--text-secondary)', fontSize: '.65rem', textAlign: 'center' }} />
                        <span style={{ fontSize: '.6rem', color: 'var(--text-muted)' }}>%</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input type="number" min="0" max={e.max || 20} step="0.5"
                          placeholder="—"
                          defaultValue={simMode ? (e.sim != null && e.sim !== '' ? e.sim : '') : (e.note != null && e.note !== '' ? e.note : '')}
                          onBlur={ev => saveEpreuve(i, simMode ? 'sim' : 'note', ev.target.value)}
                          style={{ width: 46, padding: '3px 5px', borderRadius: 6, border: `1px solid ${vColor}55`, background: 'rgba(255,255,255,.07)', color: vColor, fontSize: '.8rem', textAlign: 'center', fontWeight: 700 }} />
                        <span style={{ fontSize: '.6rem', color: 'var(--text-muted)' }}>/{e.max || 20}</span>
                      </div>
                      <button onClick={() => removeEpreuve(i)}
                        style={{ width: 20, height: 20, borderRadius: '50%', border: 'none', background: 'rgba(231,76,60,.2)', color: '#E74C3C', fontSize: '.7rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>×</button>
                    </div>
                  );
                })}

              {/* Add test form */}
              <AnimatePresence>
                {showAdd && (
                  <motion.div initial={{ opacity: 0, y: -6, scale: .98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -6, scale: .98 }} transition={{ duration: .18 }}
                    style={{ background: 'var(--bg-input)', border: '1px solid var(--border-strong)', borderRadius: 10, padding: '12px', display: 'flex', flexDirection: 'column', gap: 10 }}>

                    <div>
                      <label style={{ fontSize: '.62rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{t('exams.testName')}</label>
                      <input value={newName} onChange={e => setNewName(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && addEpreuve()}
                        placeholder={t('exams.testNamePlaceholder')} autoFocus
                        style={{ width: '100%', padding: '7px 10px', borderRadius: 7, border: '1px solid var(--border-strong)', background: 'var(--bg-modal)', color: 'var(--text-primary)', fontSize: '.8rem', boxSizing: 'border-box', outline: 'none' }} />
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div>
                        <label style={{ fontSize: '.62rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{t('exams.weight')}</label>
                        <input type="number" min="1" max="100" value={newPct} onChange={e => setNewPct(e.target.value)}
                          style={{ width: '100%', padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg-modal)', color: 'var(--text-primary)', fontSize: '.8rem', boxSizing: 'border-box', textAlign: 'center' }} />
                      </div>
                      <div>
                        <label style={{ fontSize: '.62rem', color: 'var(--text-muted)', display: 'block', marginBottom: 3 }}>{t('exams.gradeOutOf')}</label>
                        <input type="number" min="1" max="100" value={newMax} onChange={e => setNewMax(e.target.value)}
                          style={{ width: '100%', padding: '6px 8px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--bg-modal)', color: 'var(--text-primary)', fontSize: '.8rem', boxSizing: 'border-box', textAlign: 'center' }} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={resetAddForm}
                        style={{ flex: 1, padding: '7px', borderRadius: 7, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text-muted)', fontSize: '.75rem', cursor: 'pointer' }}>
                        {t('common.cancel')}
                      </button>
                      <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .97 }} onClick={addEpreuve}
                        style={{ flex: 2, padding: '7px', borderRadius: 7, border: 'none', background: 'var(--accent)', color: 'var(--bg-base)', fontSize: '.78rem', fontWeight: 700, cursor: 'pointer' }}>
                        + {t('exams.addTestBtn')}
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {!showAdd && (
                <motion.button whileHover={{ scale: 1.02 }} whileTap={{ scale: .97 }} onClick={() => setShowAdd(true)}
                  style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 5, padding: '6px 12px', borderRadius: 8,
                    border: '1px dashed var(--accent)', background: 'var(--accent-subtle)', color: 'var(--accent)', fontSize: '.75rem', fontWeight: 600, cursor: 'pointer' }}>
                  + {t('exams.addTest')}
                </motion.button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Calculator ───────────────────────────────────────────────────────────────
export default function GradeCalculator({ user }) {
  const { t } = useTranslation();
  const [subjects, setSubjects] = useState([]);
  const [target, setTarget]     = useState(12);
  const [simMode]               = useState(true);
  const [filter, setFilter]     = useState('all');      // 'all' | 'upcoming' | 'past'
  const [sortBy, setSortBy]     = useState('date');     // 'date' | 'note'
  const [confetti, setConfetti] = useState(false);
  const prevAvg = useRef(null);

  useEffect(() => {
    if (!user) return undefined;
    return onSnapshot(doc(db, 'users', user.uid, 'data', 'main'), snap => {
      if (snap.exists()) setSubjects(snap.data().subjects || []);
    });
  }, [user]);

  async function saveEpreuves(subjectId, newEpreuves) {
    if (!user) return;
    const updated = subjects.map(s => s.id === subjectId ? { ...s, epreuves: newEpreuves } : s);
    try { await updateDoc(doc(db, 'users', user.uid, 'data', 'main'), { subjects: updated }); }
    catch (e) { reportSaveError(e, 'Grades — save'); }
  }

  function handleUpdate(subjectId, newEpreuves) {
    setSubjects(prev => prev.map(s => s.id === subjectId ? { ...s, epreuves: newEpreuves } : s));
  }

  // Global average (weighted by ECTS/coeff) + ECTS earned.
  let totalW = 0, totalScore = 0, totalEcts = 0, earnedEcts = 0;
  subjects.forEach(s => {
    const note = calcNote(s.epreuves, simMode); const w = s.ects || s.coeff || 1;
    if (note !== null) { totalScore += note * w; totalW += w; }
    if (s.ects) { totalEcts += s.ects; if (note !== null && note >= 10) earnedEcts += s.ects; }
  });
  const avg = totalW > 0 ? totalScore / totalW : null;
  const tone = avg === null ? 'none' : avg >= target ? 'good' : avg >= 10 ? 'mid' : 'low';

  // Confetti when the target is first reached.
  useEffect(() => {
    if (avg !== null && target && avg >= target && (prevAvg.current === null || prevAvg.current < target)) {
      setConfetti(true);
      const id = setTimeout(() => setConfetti(false), 3500);
      prevAvg.current = avg;
      return () => clearTimeout(id);
    }
    prevAvg.current = avg;
    return undefined;
  }, [avg, target]);

  // Filter + sort.
  let displayed = [...subjects];
  if (filter === 'upcoming') displayed = displayed.filter(s => { const d = daysUntil(s.date); return d === null || d >= 0; });
  if (filter === 'past')     displayed = displayed.filter(s => { const d = daysUntil(s.date); return d !== null && d < 0; });
  if (sortBy === 'date') displayed.sort((a, b) => { if (!a.date) return 1; if (!b.date) return -1; return localDayStart(a.date) - localDayStart(b.date); });
  if (sortBy === 'note') displayed.sort((a, b) => {
    const na = calcNote(a.epreuves, simMode), nb = calcNote(b.epreuves, simMode);
    if (na === null && nb === null) return 0; if (na === null) return 1; if (nb === null) return -1; return nb - na;
  });

  async function copyRecap() {
    let text = `${t('exams.recapTitle2', { mode: simMode ? t('exams.recapSim') : t('exams.recapReal') })}\n${t('exams.recapTarget', { target })}\n${t('exams.recapAvg', { avg: avg !== null ? avg.toFixed(2) : '—' })}\n`;
    if (totalEcts > 0) text += `${t('exams.recapEcts', { earned: earnedEcts, total: totalEcts })}\n`;
    text += '\n';
    subjects.forEach(s => {
      const n = calcNote(s.epreuves, simMode);
      const w = s.ects ? `${s.ects} ECTS` : s.coeff ? `×${s.coeff}` : '';
      text += `• ${s.name}${w ? ' (' + w + ')' : ''} : ${n !== null ? n.toFixed(1) : '—'}/20\n`;
    });
    try { await navigator.clipboard.writeText(text); } catch (e) { reportError(e, 'Grades — copy', t('exams.copyFailed')); }
  }

  const verdict = avg === null ? '—'
    : avg >= target ? t('exams.targetReached')
    : avg >= target - 2 ? t('exams.almost', { pts: (target - avg).toFixed(2) })
    : t('exams.ptsMissing', { pts: (target - avg).toFixed(2) });

  return (
    <section className={styles.root}>
      <Confetti active={confetti} />

      <header className={styles.head}>
        <h2 className={styles.title}><Calculator size={17} strokeWidth={2.2} aria-hidden="true" /> {t('exams.calcTitle')}</h2>
        <p className={styles.lead}>{t('exams.calcLead')}</p>
        <p className={styles.text}>{t('exams.calcText', { target })}</p>
        <ol className={styles.steps}>
          {[t('exams.calcStep1'), t('exams.calcStep2'), t('exams.calcStep3')].map((step, i) => (
            <li key={i}><span aria-hidden="true">{i + 1}</span>{step}</li>
          ))}
        </ol>
      </header>

      {/* The average, against the target: three figures on one line, no frame */}
      <div className={styles.summary} data-tone={tone}>
        <div className={styles.figure}>
          <strong className={styles.avg}>{avg !== null ? avg.toFixed(2) : '—'}</strong>
          <span>{t('exams.average')} {simMode ? t('exams.simulated') : t('exams.real')} /20</span>
        </div>
        {totalEcts > 0 && (
          <div className={styles.figure}>
            <strong>{earnedEcts}<small>/{totalEcts}</small></strong>
            <span>{t('exams.ectsEarned')}</span>
          </div>
        )}
        <div className={styles.figure}>
          <strong className={styles.verdict}>{verdict}</strong>
          <label className={styles.target}>
            {t('exams.target')}
            <input type="number" min="0" max="20" step="0.5" value={target}
              onChange={e => setTarget(parseFloat(e.target.value) || 12)} />
            /20
          </label>
        </div>
      </div>

      <div className={styles.controls}>
        <div className={styles.group} role="group" aria-label={t('exams.filterAll')}>
          {[{ v: 'all', l: t('exams.filterAll') }, { v: 'upcoming', l: t('exams.filterUpcoming') }, { v: 'past', l: t('exams.filterPast') }].map(opt => (
            <button key={opt.v} type="button" aria-pressed={filter === opt.v} onClick={() => setFilter(opt.v)}>{opt.l}</button>
          ))}
        </div>
        <div className={styles.group} role="group" aria-label={t('exams.sortBy')}>
          <span className={styles.groupLabel}>{t('exams.sortBy')}</span>
          {[{ v: 'date', l: t('exams.sortDate') }, { v: 'note', l: t('exams.sortGrade') }].map(opt => (
            <button key={opt.v} type="button" aria-pressed={sortBy === opt.v} onClick={() => setSortBy(opt.v)}>{opt.l}</button>
          ))}
        </div>
        <span className={styles.hint}>{t('exams.clickHint')}</span>
      </div>

      <div className={styles.rows}>
        {displayed.length === 0
          ? <p className={styles.empty}>{t('exams.noSubjects')}</p>
          : displayed.map((s, i) => (
              <GradeRow key={s.id} subject={s} onUpdate={handleUpdate} onSave={saveEpreuves} index={i} simMode={simMode} target={target} />
            ))}
      </div>

      <button type="button" className={styles.copy} onClick={copyRecap}>
        <ClipboardCopy size={14} strokeWidth={2.2} aria-hidden="true" /> {t('exams.copyRecap')}
      </button>

      {subjects.filter(s => calcNote(s.epreuves, simMode) !== null).length >= 3 && (
        <div className={styles.radar}>
          <h3 className={styles.title}><Radar size={16} strokeWidth={2.2} aria-hidden="true" /> {t('exams.radarTitle')}</h3>
          <RadarChart subjects={subjects} simMode={simMode} />
        </div>
      )}
    </section>
  );
}
