/**
 * ConsentCheckbox — "I am 13 or older and I accept the privacy policy".
 * --------------------------------------------------------------------------
 * Used by the sign-up form (its own dark colours) and by ConsentGate (the
 * account's theme): the text takes the surrounding colour. The words between
 * square brackets in the translation are the link to the policy, which opens in
 * a new tab so the form keeps what was typed.
 *
 * Props: { checked, onChange(boolean), color, linkColor, invalid, style }
 */

import { useId } from 'react';
import { useTranslation } from '../i18n';
import { MIN_AGE } from '../legal/policy';
import { legalLink } from '../legal/links';

export default function ConsentCheckbox({ checked, onChange, color, linkColor, invalid = false, style }) {
  const { t, lang } = useTranslation();
  const id = useId();
  const [before, link, after] = t('legal.consentLabel', { age: MIN_AGE }).split(/[[\]]/);

  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, textAlign: 'left', ...style }}>
      <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)}
        required aria-invalid={invalid || undefined}
        style={{ width: 20, height: 20, margin: '1px 0 0', flexShrink: 0, accentColor: linkColor || 'var(--accent)', cursor: 'pointer' }} />
      <label htmlFor={id} style={{ fontSize: '.84rem', lineHeight: 1.5, color, cursor: 'pointer' }}>
        {before}
        <a {...legalLink('privacy', lang)} style={{ color: linkColor || 'var(--accent)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 2 }}>{link}</a>
        {after}
      </label>
    </div>
  );
}
