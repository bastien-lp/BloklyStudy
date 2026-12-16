/**
 * SafetyDialogs — the "block" and "report" windows, one for the whole app.
 * --------------------------------------------------------------------------
 * Opened from anywhere through lib/safetyRequests. Blocking says what it
 * changes before doing it; reporting asks for a reason, then offers to block the
 * person, since that is what stops them right away.
 *
 * Props: { user }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Ban, CircleCheck, Flag } from 'lucide-react';
import { useTranslation } from '../i18n';
import { blockPerson, useBlocks } from '../lib/blocks';
import { notify, reportSaveError } from '../lib/notify';
import { REPORT_COMMENT_MAX, REPORT_REASONS, sendReport } from '../lib/reports';
import { onSafetyRequest } from '../lib/safetyRequests';
import { Button } from './ui';
import styles from './SafetyDialogs.module.css';

/** Accent and danger buttons write in the page's own colour, readable in every theme. */
const ON_COLOR = { color: 'var(--bg-base)' };

/** `step` changes when the content does: the focus comes back to the window. */
function Window({ titleId, step, onClose, children }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);

  // Focus moves in, stays in, and goes back to the button that opened the window.
  useEffect(() => {
    const before = document.activeElement;
    return () => before?.focus?.();
  }, []);
  useEffect(() => { ref.current?.focus(); }, [step]);

  function onKeyDown(e) {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const stops = [...ref.current.querySelectorAll('button:not(:disabled), input, textarea')];
    const [first, last] = [stops[0], stops.at(-1)];
    const leaving = e.shiftKey ? [first, ref.current].includes(document.activeElement) : document.activeElement === last;
    if (leaving) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
  }

  return (
    <motion.div className={styles.scrim} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div ref={ref} className={styles.window} role="dialog" aria-modal="true" aria-labelledby={titleId}
        tabIndex={-1} onKeyDown={onKeyDown}
        initial={reduce ? false : { y: 18 }} animate={{ y: 0 }} exit={reduce ? undefined : { y: 12 }} transition={{ duration: .18 }}>
        {children}
      </motion.div>
    </motion.div>
  );
}

/** Blocks, says so, closes. Returns [block, busy]. */
function useBlocking(user, person, onDone) {
  const { lang } = useTranslation();
  const [busy, setBusy] = useState(false);
  async function block() {
    setBusy(true);
    try {
      await blockPerson(user, person, lang);
      notify('safety.blockedToast', 'success', { params: { pseudo: person.pseudo } });
      onDone();
    } catch (e) {
      reportSaveError(e, 'Safety — block');
      setBusy(false);
    }
  }
  return [block, busy];
}

function BlockWindow({ user, person, onClose }) {
  const { t } = useTranslation();
  const titleId = useId();
  const [block, busy] = useBlocking(user, person, onClose);
  return (
    <Window titleId={titleId} onClose={onClose}>
      <h2 id={titleId} className={styles.title}>{t('safety.blockTitle', { pseudo: person.pseudo })}</h2>
      <ul className={styles.effects}>
        <li>{t('safety.blockContact')}</li>
        <li>{t('safety.blockGroups')}</li>
        <li>{t('safety.blockSilent')}</li>
      </ul>
      <p className={styles.hint}>{t('safety.blockUndo')}</p>
      <div className={styles.actions}>
        <Button variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
        <Button variant="primary" danger icon={Ban} disabled={busy} onClick={block} style={ON_COLOR}>{t('safety.block')}</Button>
      </div>
    </Window>
  );
}

/** Once reported: the person may be blocked too. */
function Reported({ user, person, titleId, onClose }) {
  const { t } = useTranslation();
  const blocks = useBlocks();
  const [block, busy] = useBlocking(user, person, onClose);
  const canBlock = !blocks.uids.has(person.uid);
  return (
    <div role="status">
      <CircleCheck size={28} strokeWidth={1.9} color="var(--success)" aria-hidden="true" />
      <h2 id={titleId} className={styles.title}>{t('safety.reportedTitle')}</h2>
      <p className={styles.text}>{t('safety.reportedText')}</p>
      {canBlock && <p className={styles.text}>{t('safety.blockToo', { pseudo: person.pseudo })}</p>}
      <div className={styles.actions}>
        <Button variant={canBlock ? 'ghost' : 'primary'} onClick={onClose} style={canBlock ? undefined : ON_COLOR}>
          {t(canBlock ? 'safety.notNow' : 'common.close')}
        </Button>
        {canBlock && (
          <Button variant="primary" danger icon={Ban} disabled={busy} onClick={block} style={ON_COLOR}>{t('safety.block')}</Button>
        )}
      </div>
    </div>
  );
}

const REFUSALS = { gone: 'safety.reportGone', 'permission-denied': 'safety.reportTwice' };

function ReportWindow({ user, target, onClose }) {
  const { t } = useTranslation();
  const titleId = useId();
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [state, setState] = useState('form'); // 'form' | 'sending' | 'sent'
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    if (!reason || state !== 'form') return;
    setState('sending');
    setError('');
    try {
      await sendReport(user, target, { reason, comment });
      setState('sent');
    } catch (err) {
      console.error('[report]', err);
      setError(REFUSALS[err.code] || 'safety.reportFailed');
      setState('form');
    }
  }

  if (state === 'sent') return (
    <Window titleId={titleId} step="sent" onClose={onClose}>
      <Reported user={user} titleId={titleId} onClose={onClose}
        person={{ uid: target.targetUid, pseudo: target.targetPseudo }} />
    </Window>
  );

  return (
    <Window titleId={titleId} onClose={onClose}>
      <form onSubmit={submit}>
        <h2 id={titleId} className={styles.title}>{t(`safety.reportTitle_${target.targetType}`, { pseudo: target.targetPseudo })}</h2>
        <fieldset className={styles.reasons}>
          <legend>{t('safety.reasonLabel')}</legend>
          {REPORT_REASONS.map(r => (
            <label key={r} className={styles.reason}>
              <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
              {t(`safety.reason_${r}`)}
            </label>
          ))}
        </fieldset>
        <label className={styles.comment}>
          {t('safety.commentLabel')}
          <textarea value={comment} rows={3} maxLength={REPORT_COMMENT_MAX} onChange={e => setComment(e.target.value)} />
        </label>
        <p className={styles.hint}>{t('safety.reportNote')}</p>
        {error && <p className={styles.error} role="alert">{t(error)}</p>}
        <div className={styles.actions}>
          <Button type="button" variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="primary" icon={Flag} disabled={!reason || state === 'sending'} style={ON_COLOR}>
            {t('safety.sendReport')}
          </Button>
        </div>
      </form>
    </Window>
  );
}

export default function SafetyDialogs({ user }) {
  const [request, setRequest] = useState(null); // { kind, person | target }
  useEffect(() => onSafetyRequest(setRequest), []);
  const close = () => setRequest(null);

  return createPortal(
    <AnimatePresence>
      {request?.kind === 'block' && <BlockWindow key="block" user={user} person={request.person} onClose={close} />}
      {request?.kind === 'report' && <ReportWindow key="report" user={user} target={request.target} onClose={close} />}
    </AnimatePresence>,
    document.body,
  );
}
