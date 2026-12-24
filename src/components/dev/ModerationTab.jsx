/**
 * ModerationTab — "Modération": what people sent to the administrator.
 * --------------------------------------------------------------------------
 *   - Signalements (`reports`, lib/reports): read the copy kept in the report,
 *     close it as handled or rejected (status + closedAt), delete the reported
 *     message or deck where it is stored, write to the reported account, and
 *     erase closed reports past REPORT_RETENTION_MONTHS (legal/policy), as the
 *     privacy policy promises.
 *   - Messages (`contactMessages`, the About page form): mark handled, answer
 *     by email or in the app, delete. The About page keeps its own list too.
 *   - Avis (`reviews`): the ratings at a glance; an abusive review can only be
 *     deleted, never edited (its consent is the author's, not ours).
 * Every list is read once on opening and refreshed by hand. Deleting asks
 * for a second click on the same button, then acts.
 */

import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  collection, deleteDoc, deleteField, doc, getDocs, serverTimestamp, updateDoc, writeBatch,
} from '../../firebase/firestore';
import {
  AlertTriangle, Bug, Check, CheckCircle2, Inbox, Lightbulb, Mail, MessageSquare, RefreshCw, Send, Star, Trash2, X, XCircle,
} from 'lucide-react';
import { auth, db } from '../../firebase/config';
import { reportedRef } from '../../lib/reports';
import { REPORT_RETENTION_MONTHS } from '../../legal/policy';
import { reportSaveError, notify } from '../../lib/notify';
import { sendPrivateMessage } from '../../lib/privateMessages';
import { DAY_MS, DEV, agoLabel, dateLabel, fmt, inputStyle, millisOf, useLoader } from '../../lib/devConsole';
import { Avatar, Bars, Chip, Empty, Panel, Segmented, Spinner, ToolButton } from '../devUI';

const REASONS = { harassment: 'Harcèlement', inappropriate: 'Inapproprié', spam: 'Spam', other: 'Autre' };
const TARGETS = { profile: 'Profil', group: 'Message de groupe', dm: 'Message privé', deck: 'Deck public' };
const STATUS = {
  pending: { l: 'En attente', tone: DEV },
  handled: { l: 'Traité', tone: '#27AE60' },
  rejected: { l: 'Rejeté', tone: 'var(--text-muted)' },
};
const CONTACT_TYPES = {
  suggestion: { l: 'Suggestion', icon: Lightbulb, tone: '#C9A227' },
  bug: { l: 'Bug', icon: Bug, tone: '#E74C3C' },
  avis: { l: 'Avis', icon: Star, tone: '#9B59B6' },
};

const byNewest = (a, b) => millisOf(b.createdAt) - millisOf(a.createdAt);
const readAll = async name => (await getDocs(collection(db, name))).docs.map(d => ({ id: d.id, ...d.data() })).sort(byNewest);
const fetchReports = () => readAll('reports');
const fetchContacts = () => readAll('contactMessages');
const fetchReviews = () => readAll('reviews');

/** The administrator's name in a private message, as the Users tab writes it. */
const myPseudo = me => me.displayName || me.email?.split('@')[0] || 'Admin';

/** A button that asks for a second click before it acts. */
function ConfirmButton({ icon = Trash2, children, confirmLabel = 'Confirmer ?', onConfirm, disabled }) {
  const [armed, setArmed] = useState(false);
  return (
    <ToolButton icon={armed ? AlertTriangle : icon} tone="var(--danger)" solid={armed} disabled={disabled}
      onClick={() => {
        if (!armed) { setArmed(true); setTimeout(() => setArmed(false), 3500); return; }
        setArmed(false);
        onConfirm();
      }}>
      {armed ? confirmLabel : children}
    </ToolButton>
  );
}

/** A one-line composer that sends a private message to `toUid`. */
function QuickDm({ toUid, onSent, placeholder = 'Écrire à ce compte…' }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  async function send() {
    const me = auth.currentUser;
    if (!me || !text.trim() || busy) return;
    setBusy(true);
    try {
      await sendPrivateMessage({ fromUid: me.uid, fromPseudo: myPseudo(me), toUid, text });
      setText('');
      notify('system.dmSent', 'success');
      onSent?.();
    } catch (e) { reportSaveError(e, 'DevPanel — moderation message'); }
    setBusy(false);
  }
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <input value={text} onChange={e => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        onKeyDown={e => { if (e.key === 'Enter') send(); }}
        style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
      <ToolButton icon={Send} solid onClick={send} disabled={!text.trim() || busy} title="Envoyer" />
    </div>
  );
}

/** What was reported, from the copy kept in the report. */
function ReportedContent({ r }) {
  const c = r.content || {};
  let body;
  if (r.targetType === 'profile') {
    const lines = [['Pseudo', c.pseudo], ['Bio', c.bio], ['École', c.school], ['Études', c.studies]].filter(([, v]) => v);
    body = lines.length ? lines.map(([k, v]) => <div key={k}><b>{k} :</b> {v}</div>) : <i>Profil vide</i>;
  } else if (r.targetType === 'deck') {
    body = (
      <>
        <div><b>{c.title || 'Sans titre'}</b>{c.cardCount ? ` · ${c.cardCount} cartes` : ''}</div>
        {c.description && <div>{c.description}</div>}
        {Array.isArray(c.cards) && c.cards.slice(0, 3).map((card, i) => <div key={i} style={{ opacity: .85 }}>• {card.q} → {card.a}</div>)}
      </>
    );
  } else {
    body = c.text ? c.text : <i>{c.type ? `Message de type « ${c.type} »` : 'Message sans texte'}</i>;
  }
  return (
    <div style={{
      fontSize: '.76rem', lineHeight: 1.5, color: 'var(--text-primary)', padding: '10px 12px', borderRadius: 12,
      background: 'var(--bg-input)', borderLeft: `3px solid ${STATUS[r.status]?.tone || DEV}`, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
    }}>{body}</div>
  );
}

function ReportsView() {
  const { data, loading, refresh, patch } = useLoader(fetchReports, 'DevPanel — reports');
  const [status, setStatus] = useState('pending');
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());
  const all = useMemo(() => data || [], [data]);
  const counts = useMemo(() => ({
    pending: all.filter(r => r.status === 'pending').length,
    handled: all.filter(r => r.status === 'handled').length,
    rejected: all.filter(r => r.status === 'rejected').length,
  }), [all]);
  const list = status === 'all' ? all : all.filter(r => r.status === status);
  const cutoff = now - REPORT_RETENTION_MONTHS * 30.44 * DAY_MS;
  const expired = all.filter(r => r.status !== 'pending' && millisOf(r.closedAt || r.createdAt) && millisOf(r.closedAt || r.createdAt) < cutoff);

  async function close(r, next) {
    setBusy(true);
    try {
      // Reopening takes the closing date away; closing stamps it (retention counts from it).
      const reopen = next === 'pending';
      await updateDoc(doc(db, 'reports', r.id), { status: next, closedAt: reopen ? deleteField() : serverTimestamp() });
      patch(l => (l || []).map(x => (x.id === r.id ? { ...x, status: next, closedAt: reopen ? undefined : Date.now() } : x)));
    } catch (e) { reportSaveError(e, 'DevPanel — close report'); }
    setBusy(false);
  }

  /** Deletes the reported message or deck where it is stored, then closes the report as handled. */
  async function removeContent(r) {
    setBusy(true);
    try {
      await deleteDoc(reportedRef(r));
      await updateDoc(doc(db, 'reports', r.id), { status: 'handled', closedAt: serverTimestamp() });
      patch(l => (l || []).map(x => (x.id === r.id ? { ...x, status: 'handled', closedAt: Date.now(), removed: true } : x)));
      notify('system.saved', 'success');
    } catch (e) { reportSaveError(e, 'DevPanel — delete reported content'); }
    setBusy(false);
  }

  async function removeReport(r) {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'reports', r.id));
      patch(l => (l || []).filter(x => x.id !== r.id));
      setOpen(null);
    } catch (e) { reportSaveError(e, 'DevPanel — delete report'); }
    setBusy(false);
  }

  /** Erases the closed reports past the retention period, as the privacy policy says. */
  async function purge() {
    setBusy(true);
    try {
      for (let i = 0; i < expired.length; i += 450) {
        const batch = writeBatch(db);
        expired.slice(i, i + 450).forEach(r => batch.delete(doc(db, 'reports', r.id)));
        await batch.commit();
      }
      const gone = new Set(expired.map(r => r.id));
      patch(l => (l || []).filter(x => !gone.has(x.id)));
    } catch (e) { reportSaveError(e, 'DevPanel — purge reports'); }
    setBusy(false);
  }

  if (loading && !data) return <Spinner />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Segmented label="report-status" value={status} onChange={setStatus} options={[
          { v: 'pending', l: 'En attente', count: counts.pending },
          { v: 'handled', l: 'Traités', count: counts.handled },
          { v: 'rejected', l: 'Rejetés', count: counts.rejected },
          { v: 'all', l: 'Tous', count: all.length },
        ]} />
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {expired.length > 0 && (
            <ConfirmButton onConfirm={purge} disabled={busy} confirmLabel={`Effacer ${expired.length} ?`}>
              {`${expired.length} à effacer (+${REPORT_RETENTION_MONTHS} mois)`}
            </ConfirmButton>
          )}
          <ToolButton icon={RefreshCw} onClick={refresh} title="Rafraîchir" />
        </span>
      </div>

      {list.length === 0 ? (
        <Empty icon={CheckCircle2}>{status === 'pending' ? 'Aucun signalement en attente.' : 'Rien ici.'}</Empty>
      ) : list.map(r => {
        const expanded = open === r.id;
        const st = STATUS[r.status] || STATUS.pending;
        const canRemove = ['group', 'dm', 'deck'].includes(r.targetType) && !r.removed;
        return (
          <motion.div key={r.id} layout style={{
            borderRadius: 16, background: 'var(--bg-card)', overflow: 'hidden',
            border: `1px solid ${expanded ? `color-mix(in srgb, ${st.tone} 45%, transparent)` : 'var(--border)'}`,
          }}>
            <button type="button" onClick={() => setOpen(expanded ? null : r.id)} aria-expanded={expanded}
              style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '11px 13px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
              <Avatar uid={r.targetUid} pseudo={r.targetPseudo} size={32} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.targetPseudo || '—'} <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>· {TARGETS[r.targetType] || r.targetType}</span>
                </span>
                <span style={{ display: 'block', fontSize: '.66rem', color: 'var(--text-muted)', marginTop: 1 }}>
                  Signalé par {r.reporterPseudo || '—'} · {agoLabel(millisOf(r.createdAt), now)}
                </span>
              </span>
              <Chip color="var(--danger)">{REASONS[r.reason] || r.reason}</Chip>
              <Chip color={st.tone}>{st.l}</Chip>
            </button>

            <AnimatePresence initial={false}>
              {expanded && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                  style={{ overflow: 'hidden' }}>
                  <div style={{ padding: '0 13px 13px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <ReportedContent r={r} />
                    {r.comment && (
                      <div style={{ fontSize: '.72rem', lineHeight: 1.5, color: 'var(--text-secondary)' }}>
                        <b>Commentaire :</b> {r.comment}
                      </div>
                    )}
                    <div style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>
                      Envoyé le {dateLabel(millisOf(r.createdAt))}{r.closedAt ? ` · fermé le ${dateLabel(millisOf(r.closedAt))}` : ''}{r.removed ? ' · contenu supprimé' : ''}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {r.status !== 'handled' && <ToolButton icon={Check} tone="#27AE60" onClick={() => close(r, 'handled')} disabled={busy}>Traité</ToolButton>}
                      {r.status !== 'rejected' && <ToolButton icon={XCircle} onClick={() => close(r, 'rejected')} disabled={busy}>Rejeter</ToolButton>}
                      {r.status !== 'pending' && <ToolButton icon={RefreshCw} onClick={() => close(r, 'pending')} disabled={busy}>Rouvrir</ToolButton>}
                      {canRemove && (
                        <ConfirmButton onConfirm={() => removeContent(r)} disabled={busy} confirmLabel="Supprimer pour de bon ?">
                          {r.targetType === 'deck' ? 'Supprimer le deck' : 'Supprimer le message'}
                        </ConfirmButton>
                      )}
                      <ConfirmButton icon={X} onConfirm={() => removeReport(r)} disabled={busy}>Effacer le signalement</ConfirmButton>
                    </div>
                    {r.targetUid && r.targetUid !== auth.currentUser?.uid && (
                      <QuickDm toUid={r.targetUid} placeholder={`Écrire à ${r.targetPseudo || 'ce compte'}…`} />
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        );
      })}
    </div>
  );
}

function ContactsView() {
  const { data, loading, refresh, patch } = useLoader(fetchContacts, 'DevPanel — contact messages');
  const [filter, setFilter] = useState('open');
  const [type, setType] = useState('all');
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [now] = useState(() => Date.now());
  const all = useMemo(() => data || [], [data]);
  const list = all
    .filter(m => filter === 'all' || (filter === 'open' ? !m.handled : m.handled))
    .filter(m => type === 'all' || m.type === type);

  async function toggle(m) {
    setBusy(true);
    try {
      await updateDoc(doc(db, 'contactMessages', m.id), { handled: !m.handled });
      patch(l => (l || []).map(x => (x.id === m.id ? { ...x, handled: !m.handled } : x)));
    } catch (e) { reportSaveError(e, 'DevPanel — contact handled'); }
    setBusy(false);
  }

  async function remove(m) {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'contactMessages', m.id));
      patch(l => (l || []).filter(x => x.id !== m.id));
    } catch (e) { reportSaveError(e, 'DevPanel — delete contact'); }
    setBusy(false);
  }

  if (loading && !data) return <Spinner />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Segmented label="contact-state" value={filter} onChange={setFilter} options={[
          { v: 'open', l: 'À traiter', count: all.filter(m => !m.handled).length },
          { v: 'done', l: 'Traités', count: all.filter(m => m.handled).length },
          { v: 'all', l: 'Tous', count: all.length },
        ]} />
        <Segmented label="contact-type" value={type} onChange={setType} options={[
          { v: 'all', l: 'Tout' },
          ...Object.entries(CONTACT_TYPES).map(([v, t]) => ({ v, l: t.l, count: all.filter(m => m.type === v && (filter === 'all' || (filter === 'open' ? !m.handled : m.handled))).length })),
        ]} />
        <span style={{ marginLeft: 'auto' }}><ToolButton icon={RefreshCw} onClick={refresh} title="Rafraîchir" /></span>
      </div>

      {list.length === 0 ? <Empty icon={Inbox}>{filter === 'open' ? 'Aucun message à traiter.' : 'Rien ici.'}</Empty> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
          {list.map(m => {
            const kind = CONTACT_TYPES[m.type] || { l: m.type || 'Message', icon: MessageSquare, tone: 'var(--text-secondary)' };
            const Icon = kind.icon;
            return (
              <div key={m.id} style={{
                borderRadius: 16, padding: 13, display: 'flex', flexDirection: 'column', gap: 9,
                background: 'var(--bg-card)', border: '1px solid var(--border)', opacity: m.handled ? .72 : 1,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 28, height: 28, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `color-mix(in srgb, ${kind.tone} 15%, transparent)`, flexShrink: 0 }}>
                    <Icon size={14} style={{ color: kind.tone }} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: '.78rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name || 'Anonyme'}</span>
                    <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)' }}>{kind.l} · {agoLabel(millisOf(m.createdAt), now)}</span>
                  </span>
                  {m.handled && <Chip color="#27AE60">traité</Chip>}
                </div>
                <div style={{ fontSize: '.76rem', lineHeight: 1.55, color: 'var(--text-primary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.message}</div>
                {m.email && <div style={{ fontSize: '.66rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>{m.email}</div>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                  <ToolButton icon={m.handled ? RefreshCw : Check} tone={m.handled ? undefined : '#27AE60'} onClick={() => toggle(m)} disabled={busy}>
                    {m.handled ? 'Rouvrir' : 'Traité'}
                  </ToolButton>
                  {m.email && (
                    <ToolButton icon={Mail} onClick={() => { window.location.href = `mailto:${m.email}?subject=${encodeURIComponent('Blokly Study')}`; }}>
                      Répondre
                    </ToolButton>
                  )}
                  {m.uid && m.uid !== auth.currentUser?.uid && (
                    <ToolButton icon={Send} onClick={() => setReplyTo(replyTo === m.id ? null : m.id)}>Dans l'app</ToolButton>
                  )}
                  <ConfirmButton onConfirm={() => remove(m)} disabled={busy}>Supprimer</ConfirmButton>
                </div>
                {replyTo === m.id && m.uid && <QuickDm toUid={m.uid} onSent={() => setReplyTo(null)} placeholder={`Répondre à ${m.name || 'ce compte'}…`} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ReviewsView() {
  const { data, loading, refresh, patch } = useLoader(fetchReviews, 'DevPanel — reviews');
  const [busy, setBusy] = useState(false);
  const [stars, setStars] = useState(0);
  const [now] = useState(() => Date.now());
  const all = useMemo(() => data || [], [data]);
  const rated = all.filter(r => Number(r.rating) > 0);
  const average = rated.length ? rated.reduce((s, r) => s + Number(r.rating), 0) / rated.length : 0;
  const spread = [5, 4, 3, 2, 1].map(n => ({ label: `${n}★`, hint: `${n} étoile${n > 1 ? 's' : ''}`, value: all.filter(r => Math.round(Number(r.rating)) === n).length }));
  const list = stars ? all.filter(r => Math.round(Number(r.rating)) === stars) : all;

  async function remove(r) {
    setBusy(true);
    try {
      await deleteDoc(doc(db, 'reviews', r.id));
      patch(l => (l || []).filter(x => x.id !== r.id));
    } catch (e) { reportSaveError(e, 'DevPanel — delete review'); }
    setBusy(false);
  }

  if (loading && !data) return <Spinner />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
        <Panel title="Note moyenne" icon={Star} tone="#C9A227" actions={<ToolButton icon={RefreshCw} onClick={refresh} title="Rafraîchir" />}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span style={{ fontSize: '2.4rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1 }}>{average ? average.toFixed(1).replace('.', ',') : '—'}</span>
            <span style={{ fontSize: '.76rem', color: 'var(--text-muted)' }}>sur 5 · {fmt(all.length)} avis</span>
          </div>
          <div style={{ display: 'flex', gap: 3 }} aria-hidden>
            {[1, 2, 3, 4, 5].map(n => <Star key={n} size={18} style={{ color: '#C9A227', fill: n <= Math.round(average) ? '#C9A227' : 'none' }} />)}
          </div>
          <div style={{ fontSize: '.66rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Les avis avec consentement s'affichent sur la page d'accueil. Un avis abusif se supprime ; il ne se modifie pas.
          </div>
        </Panel>
        <Panel title="Répartition" icon={Star} tone="#C9A227">
          <Bars data={spread} height={96} color="#C9A227" summary={`Avis par note : ${spread.map(s => `${s.hint} ${s.value}`).join(', ')}`} />
        </Panel>
      </div>

      <Segmented label="review-stars" value={stars} onChange={setStars} options={[
        { v: 0, l: 'Toutes', count: all.length },
        ...[5, 4, 3, 2, 1].map(n => ({ v: n, l: `${n}★`, count: spread.find(s => s.label === `${n}★`).value })),
      ]} />

      {list.length === 0 ? <Empty icon={Star}>Aucun avis.</Empty> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
          {list.map(r => (
            <div key={r.id} style={{ borderRadius: 16, padding: 13, display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: '.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{r.name || 'Anonyme'}</span>
                  <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)' }}>
                    {[r.school, agoLabel(millisOf(r.createdAt), now)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span style={{ display: 'flex', gap: 1 }} aria-label={`${r.rating} sur 5`}>
                  {[1, 2, 3, 4, 5].map(n => <Star key={n} size={12} style={{ color: '#C9A227', fill: n <= Number(r.rating) ? '#C9A227' : 'none' }} />)}
                </span>
              </div>
              {r.comment && <div style={{ fontSize: '.76rem', lineHeight: 1.55, color: 'var(--text-primary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{r.comment}</div>}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 'auto' }}>
                {r.consent ? <Chip color="#27AE60">visible sur l'accueil</Chip> : <Chip>privé</Chip>}
                <span style={{ marginLeft: 'auto' }}><ConfirmButton onConfirm={() => remove(r)} disabled={busy}>Supprimer</ConfirmButton></span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ModerationTab({ counts }) {
  const [view, setView] = useState('reports');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Segmented label="moderation" value={view} onChange={setView} options={[
        { v: 'reports', l: 'Signalements', count: counts?.reports || undefined },
        { v: 'contacts', l: 'Messages', count: counts?.contacts || undefined },
        { v: 'reviews', l: 'Avis' },
      ]} />
      {view === 'reports' && <ReportsView />}
      {view === 'contacts' && <ContactsView />}
      {view === 'reviews' && <ReviewsView />}
    </div>
  );
}
