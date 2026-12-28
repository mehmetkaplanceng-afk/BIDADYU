import React, { useState } from 'react';
import { Badge, Button, Segmented, Tooltip } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import { useNotes, type Note } from '../../hooks/useNotes';
import { formatDateTime, timeAgo } from '../../lib/format';
import { Empty } from '../Page';
import { Status } from '../Status';
import { SidePanel } from '../ui/SidePanel';

const KIND: Record<string, string> = { s: 'Sistem', c: 'Bilgisayar', t: 'Destek talebi', d: 'Dağıtım' };

export const NotificationCenter: React.FC = () => {
  const { notes, unread, markSeen } = useNotes();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const visible = filter === 'all' ? notes : notes.filter((n) => unread.has(n.id));

  const follow = (note: Note) => {
    markSeen([note.id]);
    setOpen(false);
  };

  return (
    <>
      <Tooltip title="Bildirimler">
        <Badge count={unread.size} size="small" offset={[-7, 7]}>
          <Button
            type="text"
            aria-label={unread.size ? `Bildirimler, ${unread.size} okunmamış` : 'Bildirimler'}
            // Sayı değişince zil bir kez sallanır
            icon={<BellOutlined key={unread.size} className={unread.size ? 'bell' : undefined} />}
            onClick={() => setOpen(true)}
          />
        </Badge>
      </Tooltip>
      <SidePanel
        open={open}
        title="Bildirimler"
        width={420}
        onClose={() => setOpen(false)}
        extra={
          unread.size > 0 && (
            <Button type="link" onClick={() => markSeen(notes.map((n) => n.id))}>Tümünü okundu say</Button>
          )
        }
      >
        <Segmented
          block
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Tümü (${notes.length})` },
            { value: 'unread', label: `Okunmamış (${unread.size})` },
          ]}
        />
        {visible.length === 0 && <Empty art="done">Yeni bildirim yok.</Empty>}
        <ul className="notes">
          {visible.map((n) => (
            <li key={n.id} data-unread={unread.has(n.id) || undefined}>
              <a href={n.href} onClick={() => follow(n)}>
                <Status tone={n.tone}>{KIND[n.id[0]]}</Status>
                {n.at && <time title={formatDateTime(new Date(n.at).toISOString())}>{timeAgo(new Date(n.at).toISOString())}</time>}
                <strong>{n.title}</strong>
                <span className="notes-text">{n.text}</span>
              </a>
            </li>
          ))}
        </ul>
      </SidePanel>
    </>
  );
};
