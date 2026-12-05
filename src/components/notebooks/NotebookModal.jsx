/**
 * NotebookModal — the dialog frame of the notebooks (library and editor).
 * --------------------------------------------------------------------------
 * A dimmed backdrop and one surface: a title with its icon, a close button,
 * the content (scrolls when long) and an optional row of actions at the
 * bottom. Escape and a press on the backdrop close it. Above the editor
 * (which is itself above the app), so it works from both.
 *
 * Props: { title, icon: Icon, onClose, actions?, width = 520, children }
 */

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../i18n';

export default function NotebookModal({ title, icon: Icon, onClose, actions, width = 520, children }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div role="presentation" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 2700, background: 'rgba(10,12,16,.55)', backdropFilter: 'blur(3px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={title}
        style={{ width: '100%', maxWidth: width, maxHeight: 'calc(100vh - 32px)', display: 'flex', flexDirection: 'column',
          borderRadius: 20, background: 'var(--bg-modal)', border: '1px solid var(--border-strong)',
          boxShadow: '0 24px 60px -20px rgba(0,0,0,.6)', fontFamily: 'var(--font-family)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 16px 8px 20px' }}>
          {Icon && <Icon size={19} strokeWidth={2.2} color="var(--accent)" aria-hidden="true" />}
          <h2 style={{ flex: 1, margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{title}</h2>
          <button onClick={onClose} aria-label={t('common.close')}
            style={{ width: 32, height: 32, borderRadius: 10, border: 'none', cursor: 'pointer', background: 'transparent',
              color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={17} strokeWidth={2.2} />
          </button>
        </div>
        <div style={{ padding: '8px 20px 16px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {children}
        </div>
        {actions && (
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', padding: '12px 20px 18px',
            borderTop: '1px solid var(--border)' }}>
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
