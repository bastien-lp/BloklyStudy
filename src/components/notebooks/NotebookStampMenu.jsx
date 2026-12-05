/**
 * NotebookStampMenu — the stamps, to put on the page in view.
 * --------------------------------------------------------------------------
 * The user's own stamps first (saved from a lasso selection: frequent
 * symbols, units, diagrams — notebookStore), then the built-in ones
 * (lib/notebookTemplates: units, electrical symbols, marks, boxes, labels,
 * maths, chemistry and biology). Tabs at the top show one group at a time
 * (or all of them). Each stamp shows a small preview; a tap puts it on the
 * page in view, selected. The user's own can be deleted.
 *
 * Props: { uid, onInsert(stamp), onClose }
 */

import { useEffect, useMemo, useState } from 'react';
import { Trash2, Stamp } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { listStamps, deleteStamp } from '../../lib/notebookStore';
import { builtInStamps } from '../../lib/notebookTemplates';
import { textBoxStyle } from '../../lib/notebookItems';
import { PAPER_COLOR } from '../../lib/notebookPaper';
import { StrokePath, ImageItem } from './NotebookInk';
import { smallHeading } from './notebookUi';

const BOX_W = 64, BOX_H = 44, PAD = 6;
const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/** A stamp in miniature. */
function StampPreview({ stamp, urls }) {
  const k = Math.min((BOX_W - 2 * PAD) / (stamp.w || 1), (BOX_H - 2 * PAD) / (stamp.h || 1), 0.6);
  const w = stamp.w * k, h = stamp.h * k;
  return (
    <span aria-hidden="true" style={{ position: 'relative', width: BOX_W, height: BOX_H, borderRadius: 8, background: PAPER_COLOR,
      display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)', flexShrink: 0 }}>
      <span style={{ position: 'relative', width: w, height: h }}>
        <svg viewBox={`0 0 ${stamp.w} ${stamp.h}`} preserveAspectRatio="none" style={{ ...fill, overflow: 'visible' }}>
          {stamp.items.filter(it => it.type === 'image').map(it => <ImageItem key={it.id} item={it} url={urls[it.assetId]} />)}
          {stamp.strokes.map(s => <StrokePath key={s.id} stroke={s} />)}
        </svg>
        {stamp.items.filter(it => it.type === 'text').map(it => <p key={it.id} style={{ ...textBoxStyle(it, k), whiteSpace: 'nowrap' }}>{it.text}</p>)}
      </span>
    </span>
  );
}

export default function NotebookStampMenu({ uid, onInsert, onClose }) {
  const { t } = useTranslation();
  const [mine, setMine] = useState(null);
  const [shown, setShown] = useState('all'); // 'all' | 'mine' | a group's id
  const groups = useMemo(() => builtInStamps(t), [t]);

  useEffect(() => {
    let live = true;
    listStamps(uid).then(list => { if (live) setMine(list); }).catch(() => { if (live) setMine([]); });
    return () => { live = false; };
  }, [uid]);

  // Object URLs for the pictures inside the user's stamps.
  const urls = useMemo(() => {
    const out = {};
    for (const st of mine || []) for (const [id, blob] of st.images || []) out[id] = URL.createObjectURL(blob);
    return out;
  }, [mine]);
  useEffect(() => () => Object.values(urls).forEach(u => URL.revokeObjectURL(u)), [urls]);

  async function remove(st) {
    if (!window.confirm(t('notebooks.stampDeleteConfirm', { name: st.name }))) return;
    await deleteStamp(uid, st.id).catch(() => {});
    setMine(list => list.filter(x => x.id !== st.id));
  }

  const tile = { position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: 4, width: 76,
    borderRadius: 10, border: 'none', cursor: 'pointer', background: 'transparent', color: 'var(--text-secondary)',
    fontSize: '.62rem', fontWeight: 600, fontFamily: 'inherit', textAlign: 'center', lineHeight: 1.2 };
  const grid = { display: 'flex', flexWrap: 'wrap', gap: 2 };
  const pick = st => { onInsert(st); onClose(); };

  const tabs = [{ id: 'all', label: t('notebooks.stampsAll') }, { id: 'mine', label: t('notebooks.stampsMine') },
    ...groups.map(g => ({ id: g.id, label: g.label }))];
  const showMine = shown === 'all' || shown === 'mine';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 'min(400px, calc(100vw - 40px))', maxHeight: 'min(72vh, 560px)' }}>
      <div role="tablist" aria-label={t('notebooks.stamps')} style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {tabs.map(tab => (
          <button key={tab.id} role="tab" aria-selected={shown === tab.id} onClick={() => setShown(tab.id)}
            style={{ height: 28, padding: '0 10px', borderRadius: 99, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: '.7rem', fontWeight: 700, whiteSpace: 'nowrap',
              background: shown === tab.id ? 'var(--accent-subtle)' : 'var(--bg-card-hover)',
              color: shown === tab.id ? 'var(--accent)' : 'var(--text-secondary)' }}>
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', minHeight: 0 }}>
      {showMine && <span style={smallHeading}>{t('notebooks.stampsMine')}</span>}
      {showMine && mine?.length === 0 && (
        <p style={{ margin: 0, display: 'flex', gap: 8, fontSize: '.74rem', lineHeight: 1.5, color: 'var(--text-muted)' }}>
          <Stamp size={15} strokeWidth={2} style={{ flexShrink: 0, marginTop: 2 }} /> {t('notebooks.stampsMineEmpty')}
        </p>
      )}
      {showMine && mine?.length > 0 && (
        <div style={grid}>
          {mine.map(st => (
            <div key={st.id} style={{ position: 'relative' }}>
              <button onClick={() => pick(st)} title={st.name} style={tile}>
                <StampPreview stamp={st} urls={urls} />
                <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{st.name}</span>
              </button>
              <button onClick={() => remove(st)} aria-label={t('notebooks.stampDelete', { name: st.name })} title={t('notebooks.stampDelete', { name: st.name })}
                style={{ position: 'absolute', top: 0, right: 2, width: 22, height: 22, borderRadius: '50%', border: 'none', cursor: 'pointer',
                  background: 'var(--bg-modal)', color: 'var(--danger)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 1px 4px rgba(0,0,0,.25)' }}>
                <Trash2 size={12} strokeWidth={2.2} />
              </button>
            </div>
          ))}
        </div>
      )}
      {groups.filter(g => shown === 'all' || shown === g.id).map(g => (
        <div key={g.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={smallHeading}>{g.label}</span>
          <div style={grid}>
            {g.stamps.map(st => (
              <button key={st.id} onClick={() => pick(st)} title={st.name} style={tile}>
                <StampPreview stamp={st} urls={{}} />
                <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{st.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      </div>
    </div>
  );
}
