/**
 * AccountDeletion — the screen that deletes an account (lib/accountDeletion).
 * --------------------------------------------------------------------------
 * App.jsx shows it INSTEAD of the app, so nothing else writes to the account
 * while it is being erased. Three moments:
 *   1. what will go, what will stay, a word to type, then proof of who is
 *      asking: the password, or Google's window (lib/reauth);
 *   2. the steps, one by one, as they are done;
 *   3. if one fails: which one, whether anything was erased, and "resume".
 * A deletion cut short is found again at the next visit (isDeletionPending):
 * the screen then opens on "resume", and the way out is to sign out — an app
 * opened on a half-erased account would write to it again.
 *
 * Props: { user, onClose(), onSignOut() }
 */

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Check, Circle, Download, LoaderCircle, LogOut, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../i18n';
import { DELETION_STEPS, deleteAccount } from '../lib/accountDeletion';
import { isDeletionPending } from '../lib/accountDeletionRequest';
import { confirmWithGoogle, confirmWithPassword, reauthErrorKey, signInMethods } from '../lib/reauth';
import { useAccountDownload } from '../lib/useAccountDownload';
import { REPORT_RETENTION_MONTHS } from '../legal/policy';
import { Button } from './ui';
import styles from './AccountDeletion.module.css';

const ERASED_KEYS = ['deleteStudy', 'deleteRewards', 'deleteFiles', 'deleteSocial'];
/** Primary buttons write on the accent in the page's own colour, so every theme stays readable. */
const ON_DANGER = { color: 'var(--bg-base)' };

const OFFLINE_CODES = new Set(['offline', 'network', 'timeout', 'unavailable', 'auth/network-request-failed']);
const SIGN_IN_AGAIN_CODES = new Set(['auth/requires-recent-login', 'recent_login_required']);
function failureKey(code) {
  if (SIGN_IN_AGAIN_CODES.has(code)) return 'account.errAgain';
  return OFFLINE_CODES.has(code) ? 'account.errOffline' : 'account.errService';
}

const STEP_ICONS = { done: Check, running: LoaderCircle, failed: TriangleAlert, todo: Circle };

/** The steps with their state: done, running (or stopped there) and still to come. */
function Steps({ current, failed = false }) {
  const { t } = useTranslation();
  const at = DELETION_STEPS.indexOf(current);
  const stateOf = i => {
    if (i === at) return failed ? 'failed' : 'running';
    return i < at ? 'done' : 'todo';
  };
  return (
    <ol className={styles.steps}>
      {DELETION_STEPS.map((step, i) => {
        const state = stateOf(i);
        const Icon = STEP_ICONS[state];
        return (
          <li key={step} data-state={state} aria-current={i === at ? 'step' : undefined}>
            <Icon size={16} strokeWidth={2.4} aria-hidden="true" /> {t(`account.step_${step}`)}
          </li>
        );
      })}
    </ol>
  );
}

/** What goes, what stays, and a way to keep a copy. */
function Consequences({ user }) {
  const { t } = useTranslation();
  const [download, downloading] = useAccountDownload(user);
  return (
    <>
      <h2 className={styles.heading}>{t('account.deleteWhat')}</h2>
      <ul className={styles.list}>
        {ERASED_KEYS.map(key => <li key={key}>{t(`account.${key}`)}</li>)}
      </ul>
      <h2 className={styles.heading}>{t('account.deleteShared')}</h2>
      <ul className={styles.list}>
        <li>{t('account.deleteMessages')}</li>
        <li>{t('account.deleteGroups')}</li>
        <li>{t('account.deleteReports', { count: REPORT_RETENTION_MONTHS })}</li>
      </ul>
      <div className={styles.copy}>
        <span>{t('account.deleteKeepCopy')}</span>
        <Button size="sm" icon={Download} onClick={download} disabled={downloading}>
          {t(downloading ? 'account.downloading' : 'account.download')}
        </Button>
      </div>
    </>
  );
}

export default function AccountDeletion({ user, onClose, onSignOut }) {
  const { t } = useTranslation();
  const id = useId();
  const [pending, setPending] = useState(() => isDeletionPending(user.uid));
  const [phase, setPhase] = useState('confirm'); // 'confirm' | 'running' | 'failed'
  const [step, setStep] = useState(DELETION_STEPS[0]);
  const [word, setWord] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(''); // i18n key
  const [busy, setBusy] = useState(false);
  const errorRef = useRef(null);

  const methods = signInMethods(user);
  const expected = t('account.confirmWord');
  // The word is typed once: someone resuming has already decided.
  const wordOk = pending || word.trim().toLocaleUpperCase() === expected;

  // Nothing erased: back to the form, at the message that says why.
  useEffect(() => {
    if (phase === 'failed' && !pending) errorRef.current?.scrollIntoView({ block: 'center' });
    else window.scrollTo(0, 0);
  }, [phase, pending]);

  // Closing the tab mid-way leaves a half-erased account: the browser asks first.
  useEffect(() => {
    if (phase !== 'running') return undefined;
    const hold = e => e.preventDefault();
    window.addEventListener('beforeunload', hold);
    return () => window.removeEventListener('beforeunload', hold);
  }, [phase]);

  async function erase() {
    setPhase('running');
    try {
      await deleteAccount(user, setStep);
    } catch (e) {
      console.error(`[account deletion] ${e.step}`, e);
      setPending(isDeletionPending(user.uid));
      setPassword('');
      setStep(e.step || DELETION_STEPS[0]);
      setError(failureKey(e.code));
      setPhase('failed');
      return;
    }
    // A fresh page: nothing of the account is left in memory.
    window.location.replace(import.meta.env.BASE_URL);
  }

  /** `prove` signs in again; the deletion only starts when it succeeds. */
  async function confirm(prove) {
    if (busy || !wordOk) return;
    setBusy(true);
    setError('');
    try {
      await prove();
      await erase();
    } catch (e) {
      setError(reauthErrorKey(e));
    }
    setBusy(false);
  }

  function submit(e) {
    e.preventDefault();
    if (methods.password && password) confirm(() => confirmWithPassword(user, password));
  }

  if (phase === 'running') return (
    <main className={styles.screen}>
      <div className={styles.column}>
        <h1 className={styles.title}>{t('account.progressTitle')}</h1>
        <p className={styles.lead}>{t('account.progressHint')}</p>
        <div role="status"><Steps current={step} /></div>
      </div>
    </main>
  );

  const stoppedNow = pending && phase === 'failed';
  return (
    <main className={styles.screen}>
      <div className={styles.column}>
        {!pending && (
          <button type="button" className={styles.back} onClick={onClose}>
            <ArrowLeft size={17} aria-hidden="true" /> {t('common.back')}
          </button>
        )}
        <h1 className={styles.title}>{t(pending ? 'account.failedTitle' : 'account.deleteTitle')}</h1>
        <p className={styles.lead}>
          {stoppedNow
            ? t('account.failedText', { step: t(`account.step_${step}`) })
            : t(pending ? 'account.pendingText' : 'account.deleteIntro')}
        </p>
        {stoppedNow && <Steps current={step} failed />}
        {!pending && <Consequences user={user} />}

        <form className={styles.form} onSubmit={submit}>
          {!pending && (
            <div className={styles.field}>
              <label htmlFor={`${id}-word`}>{t('account.confirmLabel', { word: expected })}</label>
              <input id={`${id}-word`} value={word} onChange={e => setWord(e.target.value)}
                autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            </div>
          )}
          {methods.password ? (
            <div className={styles.field}>
              <label htmlFor={`${id}-password`}>{t('account.passwordLabel')}</label>
              {/* Tells password managers which entry to offer. */}
              <input type="email" autoComplete="username" value={user.email || ''} readOnly hidden />
              <input id={`${id}-password`} type="password" value={password} onChange={e => setPassword(e.target.value)}
                autoComplete="current-password" aria-invalid={error === 'account.errPassword' || undefined} />
            </div>
          ) : (
            <p className={styles.hint}>{t('account.googleHint')}</p>
          )}
          <p className={styles.hint}>{t('account.deleteOtherDevices')}</p>

          {error && (
            <p ref={errorRef} className={styles.error} role="alert">
              {phase === 'failed' && !pending && `${t('account.nothingErased')} `}{t(error)}
            </p>
          )}

          <div className={styles.actions}>
            {methods.password && (
              <Button type="submit" variant="primary" danger size="lg" style={ON_DANGER}
                disabled={!wordOk || !password || busy}>
                {t(pending ? 'account.resume' : 'account.deleteNow')}
              </Button>
            )}
            {methods.google && (
              <Button type="button" danger disabled={!wordOk || busy}
                {...(methods.password ? {} : { variant: 'primary', size: 'lg', style: ON_DANGER })}
                onClick={() => confirm(() => confirmWithGoogle(user))}>
                {t('account.deleteNowGoogle')}
              </Button>
            )}
            {pending
              ? <Button type="button" variant="ghost" icon={LogOut} onClick={onSignOut}>{t('app.logout')}</Button>
              : <Button type="button" variant="ghost" onClick={onClose}>{t('common.cancel')}</Button>}
          </div>
        </form>
      </div>
    </main>
  );
}
