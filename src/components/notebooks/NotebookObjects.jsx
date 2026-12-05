/**
 * NotebookObjects — how masks, pinned notes, links and contents pages look
 * on a page (lib/notebookObjects holds what they are).
 * --------------------------------------------------------------------------
 * HTML laid over the page at `k` CSS px per page unit, in fixed colours (the
 * paper is light whatever the theme). Taps are not handled here: the editor
 * finds what was tapped (notebookObjects.objectAt).
 *
 *   <PageObjects items page pages k revealed maskEdit openNoteId />
 *       the masks, links and notes among `items` (`revealed`: ids of the
 *       masks shown uncovered; `maskEdit`: the mask tool is in hand, so hidden
 *       masks let what is under them show through, to be placed precisely)
 *   <TocLines page pages k />
 *       the lines of a contents page
 */

import { ArrowUpRight, EyeOff, MessageSquare, HelpCircle, Check } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { LINK_FONT, LINK_INK, NOTE_COLORS, TOC, pageLabel, tocEntries } from '../../lib/notebookObjects';
import { TEXT_FONTS } from '../../lib/notebookItems';

const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function Mask({ it, k, revealed, maskEdit }) {
  const box = { position: 'absolute', left: it.x * k, top: it.y * k, width: it.w * k, height: it.h * k, borderRadius: 6 * k, boxSizing: 'border-box' };
  if (revealed) {
    return <div style={{ ...box, background: `${it.color}1A`, border: `${Math.max(1, 2 * k)}px dashed ${it.color}` }} />;
  }
  const icon = Math.min(it.w, it.h) >= 70 ? Math.min(34, Math.min(it.w, it.h) * 0.32) * k : 0;
  return (
    <div style={{
      ...box, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,.8)',
      background: `repeating-linear-gradient(135deg, rgba(255,255,255,.13) 0 ${6 * k}px, transparent ${6 * k}px ${15 * k}px), ${it.color}`,
      boxShadow: `0 ${2 * k}px ${6 * k}px rgba(40,30,20,.18)`,
      ...(maskEdit ? { opacity: 0.55, outline: `${Math.max(1, 2 * k)}px dashed ${it.color}`, outlineOffset: 2 * k } : null),
    }}>
      {icon > 0 && <EyeOff size={icon} strokeWidth={2} />}
    </div>
  );
}

function Link({ it, k, pages }) {
  const { t } = useTranslation();
  const label = pageLabel(pages, it.target, t);
  const ink = label ? LINK_INK : '#8A8F96';
  return (
    <div style={{
      position: 'absolute', left: it.x * k, top: it.y * k, width: it.w * k, height: it.h * k, boxSizing: 'border-box',
      display: 'flex', alignItems: 'center', gap: 6 * k, padding: `0 ${14 * k}px 0 ${12 * k}px`, borderRadius: (it.h / 2) * k,
      background: label ? '#EAF1F8' : '#EEF0F2', border: `${Math.max(1, 1.5 * k)}px solid ${label ? '#B9CDE2' : '#CDD2D8'}`,
      color: ink, fontFamily: SANS, fontSize: LINK_FONT * k, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden',
      textDecoration: label ? 'none' : 'line-through',
    }}>
      <ArrowUpRight size={LINK_FONT * 1.15 * k} strokeWidth={2.4} style={{ flexShrink: 0 }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{label || t('notebooks.linkMissing')}</span>
    </div>
  );
}

function Note({ it, k, open }) {
  const color = it.done ? NOTE_COLORS.done : NOTE_COLORS[it.kind] || NOTE_COLORS.comment;
  const Icon = it.done ? Check : it.kind === 'question' ? HelpCircle : MessageSquare;
  return (
    <div data-note-id={it.id} style={{
      position: 'absolute', left: it.x * k, top: it.y * k, width: it.w * k, height: it.h * k, borderRadius: '50% 50% 50% 12%',
      display: 'flex', alignItems: 'center', justifyContent: 'center', background: color, color: '#fff',
      boxShadow: `0 ${3 * k}px ${8 * k}px rgba(40,30,20,.3)`,
      outline: open ? `${Math.max(2, 3 * k)}px solid ${color}55` : 'none', outlineOffset: 3 * k,
    }}>
      <Icon size={it.w * 0.5 * k} strokeWidth={2.4} />
    </div>
  );
}

export function PageObjects({ items, pages, k, revealed, maskEdit = false, openNoteId = null }) {
  const masks = items.filter(it => it.type === 'mask');
  const links = items.filter(it => it.type === 'link');
  const notes = items.filter(it => it.type === 'note');
  if (!masks.length && !links.length && !notes.length) return null;
  return (
    <>
      {masks.map(it => <Mask key={it.id} it={it} k={k} revealed={revealed?.has(it.id)} maskEdit={maskEdit} />)}
      {links.map(it => <Link key={it.id} it={it} k={k} pages={pages} />)}
      {notes.map(it => <Note key={it.id} it={it} k={k} open={openNoteId === it.id} />)}
    </>
  );
}

export function TocLines({ page, pages, k }) {
  const { t } = useTranslation();
  const lines = tocEntries(pages, page);
  const left = TOC.left * k, width = (TOC.right - TOC.left) * k;
  return (
    <>
      <p style={{ position: 'absolute', left, top: (TOC.headingY - TOC.headingSize * 0.65) * k, width, margin: 0,
        fontFamily: TEXT_FONTS.serif, fontSize: TOC.headingSize * k, fontWeight: 700, color: '#3A3129',
        borderBottom: `${Math.max(1, 2 * k)}px solid #B5532C`, paddingBottom: 8 * k }}>
        {t('notebooks.tocTitle')}
      </p>
      {lines.length === 0 && (
        <p style={{ position: 'absolute', left, top: TOC.top * k, width, margin: 0, fontFamily: SANS, fontSize: 22 * k, color: '#8C7B6B', lineHeight: 1.4 }}>
          {t('notebooks.tocEmpty')}
        </p>
      )}
      {lines.map(line => (
        <div key={line.pageId} style={{ position: 'absolute', left, top: (line.y - TOC.row / 2) * k, width, height: TOC.row * k,
          display: 'flex', alignItems: 'center', gap: 10 * k, fontFamily: SANS, fontSize: TOC.size * k, color: '#2B2F36' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80%' }}>{line.title}</span>
          <span aria-hidden="true" style={{ flex: 1, alignSelf: 'flex-end', marginBottom: TOC.row * 0.34 * k,
            borderBottom: `${Math.max(1, 2 * k)}px dotted #B9AC9C` }} />
          <span style={{ fontWeight: 700, color: '#B5532C', fontVariantNumeric: 'tabular-nums' }}>{line.number}</span>
        </div>
      ))}
    </>
  );
}
