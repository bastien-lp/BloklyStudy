/**
 * ConfigTab — "Configuration": the app-wide switches (config/app).
 * --------------------------------------------------------------------------
 *   - the announcement banner, previewed as it will show;
 *   - the maintenance switch (closes the app to everyone but administrators);
 *   - which features are open (lib/features), grouped tabs / tools;
 *   - a push notification to everyone with a registered device, sent through
 *     the worker (lib/notifications): tested on my own devices first, sent
 *     after typing a confirmation word, since it cannot be taken back.
 * The three switches are edited in a draft and written together from a bar
 * that appears as soon as something changed, with a way to drop the changes.
 */

import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { doc, getDoc, setDoc } from '../../firebase/firestore';
import { BellRing, Megaphone, RotateCcw, Save, Send, ToggleRight, Wrench, X } from 'lucide-react';
import { auth, db } from '../../firebase/config';
import { reportSaveError } from '../../lib/notify';
import { broadcastReach, sendBroadcast, sendTestNotification } from '../../lib/notifications';
import { FEATURES, FEATURE_IDS, readFeatures, isEnabled } from '../../lib/features';
import { DEV, fmt, inputStyle, useLoader } from '../../lib/devConsole';
import { Chip, DangerZone, Panel, Spinner, Toggle, ToolButton } from '../devUI';

/** What each flag is called in the console (administrators only). */
const FEATURE_LABELS = {
  planning: 'Planning', todo: 'To-do (corde du planning)', progress: 'Cours → Statistiques et Progression', confidence: 'Confiance',
  syntheses: 'Cours → documents d’une matière', flashcards: 'Cours → flashcards', repetition: 'Cours → Rév. J', exams: 'Examens (frise + calculateur)',
  stats: 'Stats (aperçu dans Cours → Statistiques)', reserve: 'Home (jardin et maison)', groups: 'Social (groupes)', journal: 'Cours → Journal',
  whoarewe: 'À propos',
  autoPlan: 'Plan de révision automatique',
  calendarImport: 'Import de calendrier',
  documents: 'Documents partagés',
  library: 'Bibliothèque de synthèses',
  pdfFlashcards: 'Flashcards depuis un PDF',
  quiz: 'Quiz de groupe en direct',
  mcq: 'QCM (solo et quiz de groupe)',
  groupSessions: 'Sessions de focus partagées',
  groupGrove: 'Bambouseraie de groupe',
  dailyQuests: 'Quêtes du jour',
  notifications: 'Notifications push',
  publicDecks: 'Decks de flashcards publics',
};

/** The app-wide config document, with safe defaults when it does not exist. */
async function fetchConfig() {
  const snap = await getDoc(doc(db, 'config', 'app'));
  const d = snap.exists() ? snap.data() : {};
  return {
    systemMessage: typeof d.systemMessage === 'string' ? d.systemMessage : '',
    maintenance: d.maintenance === true,
    features: readFeatures(d),
  };
}

/** Whether the draft differs from what is stored. */
function differs(a, b) {
  if (!a || !b) return false;
  if (a.systemMessage !== b.systemMessage || a.maintenance !== b.maintenance) return true;
  return FEATURE_IDS.some(id => isEnabled(a.features, id) !== isEnabled(b.features, id));
}

export default function ConfigTab() {
  const { data, loading, patch } = useLoader(fetchConfig, 'DevPanel — read config');
  // Edits live in a draft that starts empty, so the loaded values can be shown
  // without copying them into state from an effect.
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const current = draft || data || { systemMessage: '', maintenance: false, features: {} };
  const features = current.features || {};
  const dirty = differs(draft, data);
  const closedCount = FEATURES.filter(f => !isEnabled(features, f.id)).length;

  const setFeature = (id, open) => setDraft({ ...current, features: { ...features, [id]: open } });
  const setGroup = (group, open) => setDraft({
    ...current,
    features: { ...features, ...Object.fromEntries(FEATURES.filter(f => f.group === group).map(f => [f.id, open])) },
  });

  async function save() {
    setSaving(true);
    try {
      // Every feature is written, open ones included. A merge write merges a
      // map KEY BY KEY: a key simply left out of the object would keep its old
      // value in the document, so reopening a feature would do nothing at all.
      // Only `false` closes anything (lib/features.js), so the `true`s are
      // harmless and they are what makes reopening work.
      const allFeatures = Object.fromEntries(FEATURE_IDS.map(id => [id, isEnabled(features, id)]));
      await setDoc(doc(db, 'config', 'app'),
        { systemMessage: current.systemMessage, maintenance: current.maintenance, features: allFeatures }, { merge: true });
      patch(() => ({ systemMessage: current.systemMessage, maintenance: current.maintenance, features: allFeatures }));
      setDraft(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2200);
    } catch (e) { reportSaveError(e, 'DevPanel — save config'); }
    setSaving(false);
  }

  if (loading && !data) return <Spinner />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: dirty ? 64 : 0 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Panel title="Bandeau d'annonce" icon={Megaphone}
            hint="S'affiche en haut de l'app, pour tout le monde. Chacun peut le masquer ; il réapparaît dès que tu modifies le texte. Laisse vide pour ne rien afficher.">
            <textarea value={current.systemMessage} onChange={e => setDraft({ ...current, systemMessage: e.target.value })} rows={3}
              placeholder="ex : maintenance prévue ce soir à 22 h" aria-label="Texte du bandeau"
              style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />
            {/* Preview: how the banner reads at the top of the app */}
            <div aria-hidden style={{
              display: 'flex', alignItems: 'center', gap: 9, padding: '9px 12px', borderRadius: 12,
              background: current.systemMessage.trim() ? 'color-mix(in srgb, var(--accent) 14%, var(--bg-card))' : 'var(--bg-input)',
              border: `1px dashed ${current.systemMessage.trim() ? 'color-mix(in srgb, var(--accent) 45%, transparent)' : 'var(--border)'}`,
            }}>
              <Megaphone size={14} style={{ color: current.systemMessage.trim() ? 'var(--accent)' : 'var(--text-muted)', flexShrink: 0 }} />
              <span style={{ flex: 1, fontSize: '.74rem', lineHeight: 1.45, color: current.systemMessage.trim() ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                {current.systemMessage.trim() || 'Aperçu : aucun bandeau ne sera affiché.'}
              </span>
              {current.systemMessage.trim() && <X size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />}
            </div>
          </Panel>

          <Panel title="Mode maintenance" icon={Wrench} tone={current.maintenance ? 'var(--danger)' : DEV}
            actions={<Toggle on={current.maintenance} tone="var(--danger)" label="Mode maintenance"
              onChange={v => setDraft({ ...current, maintenance: v })} />}
            style={current.maintenance ? { borderColor: 'var(--danger)' } : undefined}
            hint="Ferme l'app à tous les comptes non administrateurs. Toi, tu continues d'entrer et un bandeau rouge te rappelle qu'elle est fermée.">
            {current.maintenance && (
              <div style={{ padding: 9, borderRadius: 10, fontSize: '.7rem', lineHeight: 1.5, background: 'color-mix(in srgb, var(--danger) 10%, var(--bg-input))', color: 'var(--danger)' }}>
                Une fois enregistré, tes utilisateurs ne pourront plus ouvrir l'app. Pense à écrire un bandeau pour leur dire quand revenir.
              </div>
            )}
          </Panel>

          <BroadcastPanel />
        </div>

        <Panel title="Fonctionnalités" icon={ToggleRight}
          actions={closedCount > 0 ? <Chip color="var(--danger)">{closedCount} fermée{closedCount > 1 ? 's' : ''}</Chip> : <Chip color="#27AE60">tout est ouvert</Chip>}
          hint="Une fonctionnalité fermée disparaît pour tes utilisateurs : l'onglet quitte la barre, l'outil n'apparaît plus. Rien n'est supprimé : les données restent et reviennent à la réouverture. Toi, tu la vois en grisé.">
          {['pages', 'tools'].map(group => (
            <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '4px 0 4px' }}>
                <span style={{ fontSize: '.64rem', fontWeight: 800, color: 'var(--text-muted)', letterSpacing: '.08em' }}>
                  {group === 'pages' ? 'ONGLETS' : 'OUTILS'}
                </span>
                <span style={{ display: 'flex', gap: 4 }}>
                  <ToolButton onClick={() => setGroup(group, true)}>Tout ouvrir</ToolButton>
                  <ToolButton onClick={() => setGroup(group, false)}>Tout fermer</ToolButton>
                </span>
              </div>
              {FEATURES.filter(f => f.group === group).map(f => {
                const open = isEnabled(features, f.id);
                const changed = data && open !== isEnabled(data.features, f.id);
                return (
                  <div key={f.id} style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '7px 9px', borderRadius: 10,
                    background: changed ? `color-mix(in srgb, ${DEV} 9%, transparent)` : 'transparent',
                  }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: '.77rem', color: open ? 'var(--text-primary)' : 'var(--text-muted)', textDecoration: open ? 'none' : 'line-through' }}>
                      {FEATURE_LABELS[f.id] || f.id}
                    </span>
                    {changed && <Chip color={DEV}>modifié</Chip>}
                    <Toggle on={open} label={FEATURE_LABELS[f.id] || f.id} onChange={v => setFeature(f.id, v)} />
                  </div>
                );
              })}
            </div>
          ))}
        </Panel>
      </div>

      {/* The save bar: only while the draft differs from what is stored */}
      <AnimatePresence>
        {(dirty || saved) && (
          <motion.div initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }}
            style={{
              position: 'sticky', bottom: 0, zIndex: 2, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
              padding: '10px 14px', borderRadius: 14, background: 'var(--bg-modal)',
              border: `1px solid color-mix(in srgb, ${saved && !dirty ? '#27AE60' : DEV} 50%, transparent)`,
              boxShadow: '0 10px 30px rgba(0,0,0,.18)',
            }}>
            <span style={{ flex: 1, minWidth: 160, fontSize: '.76rem', fontWeight: 700, color: saved && !dirty ? '#27AE60' : 'var(--text-primary)' }}>
              {saved && !dirty ? 'Configuration enregistrée.' : 'Modifications non enregistrées'}
            </span>
            {dirty && <ToolButton icon={RotateCcw} onClick={() => setDraft(null)} disabled={saving}>Annuler</ToolButton>}
            {dirty && <ToolButton icon={Save} solid onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</ToolButton>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** What a refusal of the worker means, for the operator. */
function broadcastError(e) {
  switch (e?.code) {
    case 'forbidden': return "Refusé : ce compte n'est pas dans ADMIN_UIDS du worker.";
    case 'broadcast_pending': return 'Une annonce précédente part encore. Réessaie dans quelques minutes.';
    case 'push_unavailable': return "Les notifications push ne sont pas configurées sur le worker.";
    case 'not_found': return "Le worker en ligne ne connaît pas encore cet envoi : déploie-le (dossier worker, npm run deploy).";
    case 'no_device': return 'Aucun appareil enregistré sur ton compte : active les notifications dans ton profil.';
    case 'bad_request': return 'Le message est vide.';
    default: return "Échec de l'envoi (réseau, ou worker injoignable).";
  }
}

/**
 * A push notification to everyone with a registered device. The worker
 * queues one per person and sends them within a few minutes, app closed
 * included; only one announcement can be on its way at a time. "Test" sends
 * the same text to my own devices; sending to everyone needs the
 * confirmation word, as it cannot be taken back.
 */
function BroadcastPanel() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [reach, setReach] = useState(null);       // { users, devices, pending } once read
  const [reachError, setReachError] = useState('');
  const [busy, setBusy] = useState('');           // '' | 'test' | 'send'
  const [result, setResult] = useState(null);     // { ok, text }

  // Who it reaches: read on mount and after a send (state set in the promise only).
  const loadReach = useCallback(() => {
    const user = auth.currentUser;
    if (!user) return;
    broadcastReach(user)
      .then(r => { setReach(r); setReachError(''); })
      .catch(e => setReachError(broadcastError(e)));
  }, []);
  useEffect(() => { loadReach(); }, [loadReach]);

  const ready = body.trim().length > 0;

  async function test() {
    if (!ready || busy) return;
    setBusy('test');
    setResult(null);
    try {
      const r = await sendTestNotification(auth.currentUser, title.trim() || 'Blokly Study', body.trim());
      setResult({ ok: true, text: `Envoyée sur ${fmt(r.delivered)} de tes appareils.` });
    } catch (e) { setResult({ ok: false, text: broadcastError(e) }); }
    setBusy('');
  }

  async function sendAll() {
    if (!ready || busy) return;
    setBusy('send');
    setResult(null);
    try {
      const r = await sendBroadcast(auth.currentUser, title.trim(), body.trim());
      setResult({ ok: true, text: `Envoi lancé : ${fmt(r.queued)} personne(s), ${fmt(r.devices)} appareil(s). Tout part dans les prochaines minutes.` });
      setTitle('');
      setBody('');
      loadReach();
    } catch (e) { setResult({ ok: false, text: broadcastError(e) }); }
    setBusy('');
  }

  return (
    <Panel title="Notification push à tous" icon={BellRing}
      actions={reach && <Chip color={DEV}>{fmt(reach.users)} personne{reach.users > 1 ? 's' : ''} · {fmt(reach.devices)} appareil{reach.devices > 1 ? 's' : ''}</Chip>}
      hint="Arrive sur le téléphone ou l'ordinateur de ceux qui ont accepté les notifications, dans les minutes qui suivent, même app fermée. Teste d'abord sur tes appareils.">
      {reachError && <div style={{ fontSize: '.7rem', color: 'var(--danger)', lineHeight: 1.5 }}>{reachError}</div>}
      {reach?.pending > 0 && (
        <div style={{ fontSize: '.7rem', color: 'var(--text-muted)' }}>
          Une annonce part encore : {fmt(reach.pending)} restante{reach.pending > 1 ? 's' : ''}.
        </div>
      )}
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={80}
        placeholder="Titre (facultatif, sinon « Blokly Study »)" aria-label="Titre de la notification"
        style={{ ...inputStyle, width: '100%' }} />
      <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} maxLength={240}
        placeholder="ex : La maison fait peau neuve ! Viens la découvrir." aria-label="Message de la notification"
        style={{ ...inputStyle, width: '100%', resize: 'vertical' }} />

      {/* Preview: roughly how the notification lands on a phone */}
      {ready && (
        <div aria-hidden style={{ display: 'flex', gap: 10, padding: '10px 12px', borderRadius: 14, background: 'var(--bg-input)', border: '1px solid var(--border)' }}>
          <span style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, background: 'var(--accent-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <BellRing size={15} style={{ color: 'var(--accent)' }} />
          </span>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: '.74rem', fontWeight: 800, color: 'var(--text-primary)' }}>{title.trim() || 'Blokly Study'}</span>
            <span style={{ display: 'block', fontSize: '.72rem', color: 'var(--text-secondary)', lineHeight: 1.4, marginTop: 1 }}>{body.trim()}</span>
          </span>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: '.64rem', color: 'var(--text-muted)' }}>{body.length}/240</span>
        <ToolButton icon={Send} onClick={test} disabled={!ready || !!busy}>
          {busy === 'test' ? 'Envoi…' : 'Tester sur mes appareils'}
        </ToolButton>
      </div>
      <DangerZone title="Envoyer à tout le monde" icon={BellRing}
        description="Impossible à annuler une fois lancé. Une seule annonce peut partir à la fois."
        confirmWord="ENVOYER" actionLabel={reach ? `Envoyer à ${fmt(reach.users)}` : 'Envoyer'}
        onConfirm={sendAll} busy={busy === 'send'} disabled={!ready || !!busy} />
      {result && (
        <div role="status" style={{ fontSize: '.72rem', lineHeight: 1.5, color: result.ok ? '#27AE60' : 'var(--danger)' }}>
          {result.text}
        </div>
      )}
    </Panel>
  );
}
