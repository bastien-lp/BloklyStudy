/**
 * GiftsTab — "Cadeaux": presents for many houses at once, and the calendar
 * of what the app offers by itself.
 * --------------------------------------------------------------------------
 *   - A present for everyone, or for the accounts active lately: the same
 *     wrapped box the Users tab leaves at one house (lib/houseGifts), written
 *     to every chosen account in batches, after typing a confirmation word.
 *     The audience is the public `leaderboard`, which lists every account
 *     that finished a focus session: an account that never did is not in it.
 *   - Read only: the season gifts (lib/seasonGifts) and the shop's seasonal
 *     collections (lib/seasons), with where each one stands today. Their
 *     dates are changed in those files, not here.
 */

import { useMemo, useState } from 'react';
import { collection, getDocs } from '../../firebase/firestore';
import { CalendarDays, Gift, PartyPopper, ShoppingBag, Sparkles } from 'lucide-react';
import { db } from '../../firebase/config';
import { reportSaveError, notify } from '../../lib/notify';
import { GIFT_MAX, sendHouseGiftToMany } from '../../lib/houseGifts';
import { SEASON_GIFTS } from '../../lib/seasonGifts';
import { SEASONS } from '../../lib/seasons';
import { DAY_MS, DEV, dayOf, fmt, inputStyle, useLoader } from '../../lib/devConsole';
import { Chip, DangerZone, Field, Panel, Segmented, Spinner, ToolButton } from '../devUI';

const SEASON_NAMES = { christmas: 'Noël', newYear: 'Nouvel An' };
const AUDIENCES = [
  { v: 'all', l: 'Tous' },
  { v: 'month', l: 'Actifs 30 j', days: 30 },
  { v: 'week', l: 'Actifs 7 j', days: 7 },
];

/** Every ranked account, with the day of its last focus session. */
async function fetchAudience() {
  const snap = await getDocs(collection(db, 'leaderboard'));
  return snap.docs.map(d => ({ id: d.id, last: dayOf(d.data().updatedAt) }));
}

/** "YYYY-MM-DD" → local midnight, `plus` days later (as lib/seasons reads it). */
const localDay = (date, plus = 0) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d + plus);
};
const shortDate = date => localDay(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** Where a dated window stands at `now`: before, during or after. */
function standing({ from, until }, now) {
  if (now < localDay(from)) return { l: `dans ${Math.ceil((localDay(from) - now) / DAY_MS)} j`, tone: '#3B82C4' };
  if (now < localDay(until, 1)) return { l: 'en cours', tone: '#27AE60' };
  return { l: 'terminé', tone: 'var(--text-muted)' };
}

/** One dated line of the calendar. */
function CalendarRow({ icon: Icon, title, sub, from, until, now }) {
  const st = standing({ from, until }, now);
  const span = localDay(until, 1) - localDay(from);
  const progress = Math.min(1, Math.max(0, (now - localDay(from)) / span));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '11px 12px', borderRadius: 14, background: 'var(--bg-input)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <Icon size={16} style={{ color: st.tone, flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: '.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>{title}</span>
          <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)' }}>
            {shortDate(from)} → {shortDate(until)}{sub ? ` · ${sub}` : ''}
          </span>
        </span>
        <Chip color={st.tone}>{st.l}</Chip>
      </div>
      <div aria-hidden style={{ height: 4, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
        <div style={{ width: `${progress * 100}%`, height: '100%', borderRadius: 2, background: st.tone }} />
      </div>
    </div>
  );
}

export default function GiftsTab() {
  const { data, loading } = useLoader(fetchAudience, 'DevPanel — gift audience');
  const [now] = useState(() => new Date());
  const [audience, setAudience] = useState('all');
  const [coins, setCoins] = useState('500');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [result, setResult] = useState(null);

  const uids = useMemo(() => {
    const days = AUDIENCES.find(a => a.v === audience)?.days;
    const all = data || [];
    if (!days) return all.map(u => u.id);
    return all.filter(u => u.last && now - Date.parse(u.last) < days * DAY_MS).map(u => u.id);
  }, [data, audience, now]);

  const amount = Math.min(GIFT_MAX, Math.max(0, parseInt(coins, 10) || 0));

  async function sendAll() {
    if (busy || amount < 1 || uids.length === 0) return;
    setBusy(true);
    setDone(0);
    setResult(null);
    try {
      const n = await sendHouseGiftToMany(uids, { coins: amount, note }, setDone);
      setResult({ ok: true, text: `Cadeau de ${fmt(amount)} pièces déposé dans ${fmt(n)} maison${n > 1 ? 's' : ''}.` });
      setNote('');
      notify('system.giftSent', 'success');
    } catch (e) {
      reportSaveError(e, 'DevPanel — gift to everyone');
      setResult({ ok: false, text: "L'envoi s'est arrêté en cours de route : les maisons déjà écrites ont leur cadeau, pas les autres." });
    }
    setBusy(false);
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14, alignItems: 'start' }}>
      <Panel title="Cadeau pour tout le monde" icon={Gift}
        hint="Une boîte apparaît devant chaque maison ; l'ouvrir verse les pièces. La liste vient du classement : un compte qui n'a jamais terminé de session n'y est pas.">
        {loading && !data ? <Spinner /> : (
          <>
            <Field label="Qui le reçoit">
              <Segmented label="gift-audience" value={audience} onChange={setAudience}
                options={AUDIENCES.map(a => ({ v: a.v, l: a.l }))} />
            </Field>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span style={{ fontSize: '2rem', fontWeight: 900, color: 'var(--text-primary)', lineHeight: 1 }}>{fmt(uids.length)}</span>
              <span style={{ fontSize: '.74rem', color: 'var(--text-muted)' }}>maison{uids.length > 1 ? 's' : ''} recevront le cadeau</span>
            </div>
            <Field label="Pièces par maison" hint={`Au plus ${fmt(GIFT_MAX)}. Total distribué : ${fmt(amount * uids.length)} pièces.`}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input type="number" min="1" max={GIFT_MAX} value={coins} onChange={e => setCoins(e.target.value)}
                  aria-label="Pièces par maison" style={{ ...inputStyle, width: 110 }} />
                {[250, 500, 1000, 2500].map(n => (
                  <ToolButton key={n} onClick={() => setCoins(String(n))} tone={amount === n ? DEV : undefined}>{fmt(n)}</ToolButton>
                ))}
              </div>
            </Field>
            <Field label="Petit mot (facultatif)" hint="Affiché sur la boîte, tel quel, dans la langue où tu l'écris.">
              <input value={note} maxLength={140} onChange={e => setNote(e.target.value)} placeholder="ex : Merci d'être là !"
                style={{ ...inputStyle, width: '100%' }} />
            </Field>
            {busy && (
              <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ fontSize: '.7rem', color: 'var(--text-secondary)' }}>{fmt(done)} / {fmt(uids.length)} maisons…</div>
                <div style={{ height: 6, borderRadius: 3, background: 'var(--bg-input)', overflow: 'hidden' }}>
                  <div style={{ width: `${uids.length ? (done / uids.length) * 100 : 0}%`, height: '100%', background: DEV, transition: 'width .3s' }} />
                </div>
              </div>
            )}
            <DangerZone title="Déposer le cadeau partout" icon={Gift}
              description="Une boîte par maison, impossible à reprendre une fois déposée. Ne lance pas deux fois le même envoi."
              confirmWord="OFFRIR" actionLabel={`Offrir à ${fmt(uids.length)}`}
              onConfirm={sendAll} busy={busy} disabled={busy || amount < 1 || uids.length === 0} />
            {result && (
              <div role="status" style={{ fontSize: '.72rem', lineHeight: 1.5, color: result.ok ? '#27AE60' : 'var(--danger)' }}>{result.text}</div>
            )}
          </>
        )}
      </Panel>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Panel title="Cadeaux de saison" icon={PartyPopper}
          hint="Offerts automatiquement à tous (invités compris) pendant leurs dates, selon l'horloge de chaque appareil. Dates à changer dans lib/seasonGifts.js.">
          {SEASON_GIFTS.map(g => (
            <CalendarRow key={g.id} icon={Sparkles} now={now} from={g.from} until={g.until}
              title={`${g.texts === 'christmas' ? 'Cadeau de Noël' : g.id}`} sub={`${fmt(g.coins)} pièces`} />
          ))}
        </Panel>
        <Panel title="Collections de la boutique" icon={ShoppingBag}
          hint="Les objets d'une collection ne se vendent que pendant ses dates ; ceux déjà achetés restent. Dates à changer dans lib/seasons.js.">
          {SEASONS.map(s => (
            <CalendarRow key={s.id} icon={CalendarDays} now={now} from={s.from} until={s.until} title={SEASON_NAMES[s.id] || s.id} />
          ))}
        </Panel>
      </div>
    </div>
  );
}
