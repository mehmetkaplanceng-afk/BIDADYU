import React, { useState } from 'react';
import { Alert, Button, Empty, Segmented, Tag } from 'antd';
import { timeAgo } from './time';

const STATUS: Record<string, { label: string; color: string }> = {
  Pending: { label: 'Bekliyor', color: 'warning' },
  InProgress: { label: 'İlgileniliyor', color: 'processing' },
  Completed: { label: 'Tamamlandı', color: 'success' },
};

interface Props {
  tickets: any[];
  loadFailed: boolean;
  onSetStatus: (item: any, status: string) => Promise<void>;
}

export const MobileTickets: React.FC<Props> = ({ tickets, loadFailed, onSetStatus }) => {
  const [filter, setFilter] = useState<'open' | 'done'>('open');
  const [busyId, setBusyId] = useState<string | null>(null);

  const open = tickets.filter((t) => t.status !== 'Completed');
  const done = tickets.filter((t) => t.status === 'Completed');
  const visible = filter === 'open' ? open : done;

  const changeStatus = async (ticket: any, status: string) => {
    setBusyId(ticket.id);
    await onSetStatus(ticket, status);
    setBusyId(null);
  };

  return (
    <>
      <Segmented
        block
        value={filter}
        onChange={setFilter}
        options={[
          { label: `Açık (${open.length})`, value: 'open' },
          { label: `Tamamlanan (${done.length})`, value: 'done' },
        ]}
      />

      {loadFailed && (
        <Alert type="error" showIcon title="Sunucuya ulaşılamıyor. Liste güncel olmayabilir." />
      )}

      {visible.length === 0 && !loadFailed && (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={filter === 'open' ? 'Açık talep yok' : 'Tamamlanan talep yok'}
        />
      )}

      {visible.map((ticket) => {
        const status = STATUS[ticket.status] ?? { label: ticket.status, color: 'default' };
        const inProgress = ticket.status === 'InProgress';
        return (
          <article key={ticket.id} className="m-card">
            <div className="m-card-top">
              <h2>{ticket.title}</h2>
              <Tag color={status.color}>{status.label}</Tag>
            </div>
            <p className="m-message">{ticket.message}</p>
            <div className="m-meta">{timeAgo(ticket.createdAt)}</div>
            {ticket.status !== 'Completed' && (
              <Button
                block
                type="primary"
                loading={busyId === ticket.id}
                onClick={() => changeStatus(ticket, inProgress ? 'Completed' : 'InProgress')}
              >
                {inProgress ? 'Tamamlandı' : 'İlgileniyorum'}
              </Button>
            )}
          </article>
        );
      })}
    </>
  );
};
