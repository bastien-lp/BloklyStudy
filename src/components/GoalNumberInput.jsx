/**
 * GoalNumberInput — compact inline numeric field for a chapter's target pass count.
 * Keeps a local string draft while focused so clearing or replacing digits never
 * fights the user, commits valid integers (>= 1) immediately, and cancels cleanly
 * on Escape without bubbling to modal Escape listeners.
 *
 * Props: { value, onChange(nextGoal), className?, label, title? }
 */

import { useState } from 'react';

export default function GoalNumberInput({ value, onChange, className = '', label, title }) {
  const [draft, setDraft] = useState(null);

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      className={className}
      value={draft !== null ? draft : String(value)}
      onFocus={e => {
        setDraft(String(value));
        e.target.select();
      }}
      onChange={e => {
        const raw = e.target.value.replace(/\D/g, '').slice(0, 2);
        setDraft(raw);
        const n = parseInt(raw, 10);
        if (n >= 1) onChange(n);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={e => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.stopPropagation();
          setDraft(null);
          e.currentTarget.blur();
        }
      }}
      aria-label={label}
      title={title}
    />
  );
}
