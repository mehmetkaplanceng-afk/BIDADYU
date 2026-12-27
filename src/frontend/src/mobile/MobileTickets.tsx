import React, { useState } from 'react';
import { Button, Segmented, Spin } from 'antd';
import { LoadError } from '../components/Page';
import { TicketStatus } from '../components/Status';
import { usePermissions } from '../hooks/usePermissions';
import type { TicketActions } from '../hooks/useTickets';
import { plainText, timeAgo } from '../lib/format';
import type { Ticket } from '../services/types';

export const MobileTickets: React.FC<{ tickets: TicketActions }> = ({ tickets }) => {
  const [filter, setFilter] = useState<'open' | 'done'>('open');
  const [busyId, setBusyId] = useState<string | null>(null);
  const { canOperate } = usePermissions();
  const { open, done, loading, failed, setStatus } = tickets;
  const visible = filter === 'open' ? open : done;

  const advance = async (ticket: Ticket) => {
    setBusyId(ticket.id);
    await setStatus(ticket, ticket.status === 'Pending' ? 'InProgress' : 'Completed');
    setBusyId(null);
  };

  return (
    <>
      <div className="m-filters">
        <Segmented
          block
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: `Açık (${open.length})` },
            { value: 'done', label: `Tamamlanan (${done.length})` },
          ]}
        />
        {failed && <LoadError />}
      </div>

      {loading && <Spin style={{ display: 'block', margin: '48px auto' }} />}
      {!loading && !failed && visible.length === 0 && (
        <p className="empty">{filter === 'open' ? 'Açık talep yok.' : 'Tamamlanan talep yok.'}</p>
      )}

      {visible.map((t) => (
        <article key={t.id} className="m-item">
          <h2>{plainText(t.title)}</h2>
          <p>{t.message}</p>
          <div className="m-item-top m-item-meta">
            <TicketStatus status={t.status} />
            {timeAgo(t.createdAt)}
          </div>
          {canOperate && t.status !== 'Completed' && (
            <div className="row-actions">
              <Button
                type={t.status === 'Pending' ? 'primary' : 'default'}
                loading={busyId === t.id}
                onClick={() => advance(t)}
              >
                {t.status === 'Pending' ? 'İlgileniyorum' : 'Tamamlandı'}
              </Button>
            </div>
          )}
        </article>
      ))}
    </>
  );
};
