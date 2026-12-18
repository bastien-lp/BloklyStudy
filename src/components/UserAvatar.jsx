/**
 * UserAvatar — a student's face, the same on every screen.
 * --------------------------------------------------------------------------
 * The photo comes from lib/avatars (the account's own answer, `hint` until it
 * is known); without one, the student's initial on their colour (avatarHue),
 * the same gradient everywhere. A photo that fails to load falls back to the
 * initial at once.
 *
 * Props: { uid, pseudo, size = 32, hint?, ring? (a CSS colour for an outline),
 *          online? (a green dot), title?, className?, style? }
 */

import { useState } from 'react';
import { avatarHue, markBroken, useAvatar } from '../lib/avatars';

export default function UserAvatar({ uid, pseudo, size = 32, hint = null, ring = null, online = false, title, className, style }) {
  const photo = useAvatar(uid, hint);
  const [failed, setFailed] = useState(null);
  const shown = photo && photo !== failed ? photo : null;
  const hue = avatarHue(uid || pseudo);
  const box = {
    position: 'relative', flexShrink: 0, display: 'inline-block', width: size, height: size, borderRadius: '50%',
    boxShadow: ring ? `0 0 0 2px ${ring}` : undefined, ...style,
  };
  const face = { width: '100%', height: '100%', borderRadius: '50%', display: 'block' };
  return (
    <span className={className} style={box} title={title}>
      {shown ? (
        <img src={shown} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async"
          style={{ ...face, objectFit: 'cover' }}
          onError={() => { setFailed(shown); markBroken(shown, uid); }} />
      ) : (
        <span aria-hidden="true" style={{ ...face, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: Math.max(9, Math.round(size * 0.42)), fontWeight: 800, color: '#fff', lineHeight: 1,
          background: `linear-gradient(150deg, hsl(${hue},62%,58%), hsl(${hue},58%,42%))` }}>
          {(pseudo || '?').trim().slice(0, 1).toUpperCase() || '?'}
        </span>
      )}
      {online && (
        <span aria-hidden="true" style={{ position: 'absolute', right: 0, bottom: 0, width: Math.max(7, size * .28), height: Math.max(7, size * .28),
          borderRadius: '50%', background: 'var(--success)', boxShadow: '0 0 0 2px var(--bg-base)' }} />
      )}
    </span>
  );
}

/**
 * Only what goes inside a circle the caller already draws (its own CSS): the
 * photo as an <img>, or the initial as text. Same source as UserAvatar.
 */
export function AvatarFill({ uid, pseudo, hint = null }) {
  const photo = useAvatar(uid, hint);
  const [failed, setFailed] = useState(null);
  if (photo && photo !== failed) {
    return (
      <img src={photo} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async"
        onError={() => { setFailed(photo); markBroken(photo, uid); }} />
    );
  }
  return <span aria-hidden="true">{(pseudo || '?').trim().slice(0, 1).toUpperCase() || '?'}</span>;
}
