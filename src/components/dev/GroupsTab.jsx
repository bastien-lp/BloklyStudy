/**
 * GroupsTab — "Groupes": inspect the study groups, delete one.
 * --------------------------------------------------------------------------
 * Only the group documents are read; counting a group's messages is on
 * demand and aggregated server-side (no message is downloaded). Deleting a
 * group deletes its messages first, page by page (Firestore has no recursive
 * delete from the client), so no conversation is left stranded.
 */

import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  collection, deleteDoc, doc, getCountFromServer, getDocs, limit as qLimit, query, writeBatch,
} from '../../firebase/firestore';
import { ArrowLeft, Crown, Lock, MessageSquare, RefreshCw, Users as UsersIcon } from 'lucide-react';
import { db } from '../../firebase/config';
import { reportSaveError } from '../../lib/notify';
import { DEV, dateLabel, fmt, memberCount, millisOf, useLoader, useMedia } from '../../lib/devConsole';
import { Avatar, Chip, DangerZone, Empty, Panel, SearchInput, Spinner, StatCard, ToolButton } from '../devUI';
import GroupEmblem from '../GroupEmblem';

/** All group documents, biggest first. */
async function fetchGroups() {
  const snap = await getDocs(collection(db, 'groups'));
  const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  list.sort((a, b) => memberCount(b) - memberCount(a));
  return list;
}

export default function GroupsTab() {
  const { data, loading, refresh, patch } = useLoader(fetchGroups, 'DevPanel — groups');
  const narrow = useMedia('(max-width: 820px)');
  const [selected, setSelected] = useState(null);
  const [counting, setCounting] = useState(false);
  const [msgCount, setMsgCount] = useState(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = data || [];
    return q ? all.filter(g => (g.name || '').toLowerCase().includes(q) || (g.code || '').toLowerCase().includes(q)) : all;
  }, [data, search]);

  function openGroup(g) {
    setSelected(g);
    setMsgCount(null);
  }

  /** Server-side count: one aggregate query, no documents transferred. */
  async function countMessages(gid) {
    setCounting(true);
    try {
      const snap = await getCountFromServer(collection(db, 'groups', gid, 'messages'));
      setMsgCount(snap.data().count);
    } catch (e) { reportSaveError(e, 'DevPanel — count messages'); }
    setCounting(false);
  }

  /** Deletes the group AND its messages. */
  async function deleteGroup(gid) {
    setBusy(true);
    try {
      for (;;) {
        const snap = await getDocs(query(collection(db, 'groups', gid, 'messages'), qLimit(300)));
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();
        if (snap.size < 300) break;
      }
      await deleteDoc(doc(db, 'groups', gid));
      patch(list => (list || []).filter(g => g.id !== gid));
      setSelected(null);
      setMsgCount(null);
    } catch (e) { reportSaveError(e, 'DevPanel — delete group'); }
    setBusy(false);
  }

  const showList = !narrow || !selected;
  const showDetail = !narrow || !!selected;
  const members = selected?.members && typeof selected.members === 'object' ? Object.entries(selected.members) : [];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(280px, 360px) minmax(0, 1fr)', gap: 14, height: '100%', minHeight: 0 }}>
      {showList && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <SearchInput value={search} onChange={setSearch} placeholder="Nom ou code…" />
            <ToolButton icon={RefreshCw} onClick={refresh} title="Rafraîchir" />
          </div>
          <span style={{ fontSize: '.68rem', color: 'var(--text-muted)' }}>{fmt(groups.length)} groupe{groups.length > 1 ? 's' : ''}</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto', minHeight: 0, paddingRight: 2 }}>
            {loading && !data ? <Spinner /> : groups.length === 0 ? <Empty icon={MessageSquare}>Aucun groupe.</Empty> : groups.map(g => {
              const active = selected?.id === g.id;
              return (
                <motion.button key={g.id} type="button" whileHover={{ x: 2 }} onClick={() => openGroup(g)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '9px 11px', borderRadius: 12, width: '100%',
                    textAlign: 'left', font: 'inherit', cursor: 'pointer',
                    background: active ? `color-mix(in srgb, ${DEV} 10%, var(--bg-card))` : 'var(--bg-card)',
                    border: `1px solid ${active ? `color-mix(in srgb, ${DEV} 55%, transparent)` : 'var(--border)'}`,
                  }}>
                  <span style={{
                    width: 34, height: 34, borderRadius: 11, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--bg-input)', color: 'var(--accent)',
                  }}>
                    <GroupEmblem emoji={g.emoji} size={18} />
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: '.8rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.name || 'Sans nom'}
                    </span>
                    <span style={{ display: 'block', fontSize: '.64rem', color: 'var(--text-muted)', marginTop: 1 }}>
                      {memberCount(g)} membre{memberCount(g) > 1 ? 's' : ''} · créé le {dateLabel(millisOf(g.createdAt))}
                    </span>
                  </span>
                  {g.private && <Lock size={13} style={{ color: 'var(--text-muted)' }} aria-label="privé" />}
                </motion.button>
              );
            })}
          </div>
        </div>
      )}

      {showDetail && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto', minHeight: 0, paddingRight: 2 }}>
          {!selected ? (
            <Panel><Empty icon={MessageSquare}>Choisis un groupe dans la liste.</Empty></Panel>
          ) : (
            <>
              <Panel style={{ background: `linear-gradient(135deg, color-mix(in srgb, ${DEV} 10%, var(--bg-card)), var(--bg-card) 60%)` }}>
                {narrow && <div><ToolButton icon={ArrowLeft} onClick={() => setSelected(null)}>Tous les groupes</ToolButton></div>}
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span style={{
                    width: 52, height: 52, borderRadius: 16, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    background: 'var(--bg-input)', color: 'var(--accent)',
                  }}>
                    <GroupEmblem emoji={selected.emoji} size={28} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)' }}>{selected.name || 'Sans nom'}</div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 5, flexWrap: 'wrap' }}>
                      <Chip>code {selected.code || '—'}</Chip>
                      {selected.private && <Chip color="var(--danger)">privé</Chip>}
                      <Chip>créé le {dateLabel(millisOf(selected.createdAt))}</Chip>
                    </div>
                  </div>
                </div>
              </Panel>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                <StatCard label="Membres" value={fmt(memberCount(selected))} />
                <StatCard label="Messages" value={msgCount === null ? '—' : fmt(msgCount)} sub={msgCount === null ? 'non comptés' : undefined} />
              </div>
              <div>
                <ToolButton icon={MessageSquare} onClick={() => countMessages(selected.id)} disabled={counting}>
                  {counting ? 'Comptage…' : 'Compter les messages'}
                </ToolButton>
              </div>

              {members.length > 0 && (
                <Panel title="Membres" icon={UsersIcon}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 6 }}>
                    {members.map(([uid, m]) => (
                      <div key={uid} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', borderRadius: 10, background: 'var(--bg-input)', minWidth: 0 }}>
                        <Avatar uid={uid} pseudo={m?.pseudo} size={24} />
                        <span style={{ flex: 1, minWidth: 0, fontSize: '.74rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m?.pseudo || uid.slice(0, 6)}
                        </span>
                        {uid === selected.createdBy && <Crown size={13} style={{ color: '#C9A227', flexShrink: 0 }} aria-label="hôte" />}
                      </div>
                    ))}
                  </div>
                </Panel>
              )}

              <DangerZone title="Supprimer le groupe"
                description="Supprime le groupe ET tous ses messages, définitivement. Les membres perdront la conversation."
                confirmWord="SUPPRIMER" actionLabel="Supprimer" busy={busy}
                onConfirm={() => deleteGroup(selected.id)} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
