/**
 * NotebookTabs — the open notebooks, as tabs above the editor.
 * --------------------------------------------------------------------------
 * The library button goes back to the list of notebooks (the tabs stay open);
 * a tab switches to its notebook; its cross closes it. The editor saves the
 * notebook it leaves (NotebookEditor).
 *
 * Props: { tabs: [{ id, title }], activeId, onSwitch(id), onCloseTab(id), onLibrary }
 */

import { ChevronLeft, X, NotebookPen } from 'lucide-react';
import { useTranslation } from '../../i18n';

export default function NotebookTabs({ tabs, activeId, onSwitch, onCloseTab, onLibrary }) {
  const { t } = useTranslation();
  return (
    <div role="tablist" aria-label={t('notebooks.openNotebooks')}
      style={{ display: 'flex', alignItems: 'flex-end', gap: 4, padding: '6px 10px 0', overflowX: 'auto', flexShrink: 0,
        background: 'var(--bg-base)', borderBottom: '1px solid var(--border)', scrollbarWidth: 'none' }}>
      <button onClick={onLibrary} title={t('notebooks.back')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, height: 34, padding: '0 10px 0 6px', marginBottom: 4, borderRadius: 10,
          border: 'none', cursor: 'pointer', background: 'transparent', color: 'var(--text-secondary)', fontSize: '.76rem', fontWeight: 700, flexShrink: 0 }}>
        <ChevronLeft size={18} strokeWidth={2.2} /> {t('notebooks.title')}
      </button>
      {tabs.map(tab => {
        const on = tab.id === activeId;
        return (
          <div key={tab.id} role="presentation"
            style={{ display: 'flex', alignItems: 'center', gap: 2, height: 36, padding: '0 4px 0 12px', borderRadius: '12px 12px 0 0', flexShrink: 0,
              maxWidth: 220, background: on ? 'var(--bg-nav)' : 'transparent', border: '1px solid', marginBottom: -1,
              borderColor: on ? 'var(--border)' : 'transparent', borderBottomColor: on ? 'var(--bg-nav)' : 'transparent' }}>
            <button role="tab" aria-selected={on} onClick={() => !on && onSwitch(tab.id)} title={tab.title}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0, border: 'none', background: 'transparent', padding: 0,
                cursor: on ? 'default' : 'pointer', color: on ? 'var(--text-primary)' : 'var(--text-muted)', fontSize: '.78rem', fontWeight: on ? 700 : 600 }}>
              <NotebookPen size={14} strokeWidth={2} style={{ flexShrink: 0, color: on ? 'var(--accent)' : 'inherit' }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.title}</span>
            </button>
            <button onClick={() => onCloseTab(tab.id)} aria-label={t('notebooks.closeTab', { title: tab.title })} title={t('common.close')}
              style={{ width: 26, height: 26, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'transparent', flexShrink: 0,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
              <X size={14} strokeWidth={2.2} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
