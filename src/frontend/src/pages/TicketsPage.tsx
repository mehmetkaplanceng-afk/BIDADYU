import React, { useState } from 'react';
import { Button, Popconfirm, Segmented, Table } from 'antd';
import { usePermissions } from '../hooks/usePermissions';
import type { TicketActions } from '../hooks/useTickets';
import { Page } from '../components/Page';
import { TicketStatus } from '../components/Status';
import { formatDateTime, plainText, timeAgo } from '../lib/format';
import type { Ticket } from '../services/types';

export const TicketsPage: React.FC<{ tickets: TicketActions }> = ({ tickets }) => {
  const [filter, setFilter] = useState<'open' | 'done'>('open');
  const { canOperate } = usePermissions();
  const { open, done, loading, failed, setStatus, remove } = tickets;

  return (
    <Page
      title="Destek talepleri"
      description="Kullanıcıların bilgisayarlarındaki agent üzerinden gönderdiği arıza ve program istekleri"
      failed={failed}
    >
      <div className="toolbar">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: `Açık (${open.length})` },
            { value: 'done', label: `Tamamlanan (${done.length})` },
          ]}
        />
      </div>
      <Table<Ticket>
        size="middle"
        rowKey="id"
        loading={loading}
        dataSource={filter === 'open' ? open : done}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: filter === 'open' ? 'Açık talep yok.' : 'Tamamlanan talep yok.' }}
        columns={[
          {
            title: 'Talep',
            render: (_, t) => (
              <>
                <span className="cell-main">{plainText(t.title)}</span>
                <span className="cell-sub">{t.message}</span>
              </>
            ),
          },
          {
            title: 'Geldiği zaman',
            width: 140,
            render: (_, t) => <span title={formatDateTime(t.createdAt)}>{timeAgo(t.createdAt)}</span>,
          },
          { title: 'Durum', width: 140, render: (_, t) => <TicketStatus status={t.status} /> },
          {
            width: 200,
            align: 'right',
            render: (_, t) =>
              !canOperate ? null : t.status === 'Completed' ? (
                <Popconfirm title="Talep silinsin mi?" okText="Sil" cancelText="Vazgeç" onConfirm={() => remove(t)}>
                  <Button>Sil</Button>
                </Popconfirm>
              ) : (
                <Button
                  type={t.status === 'Pending' ? 'primary' : 'default'}
                  onClick={() => setStatus(t, t.status === 'Pending' ? 'InProgress' : 'Completed')}
                >
                  {t.status === 'Pending' ? 'İlgileniyorum' : 'Tamamlandı'}
                </Button>
              ),
          },
        ]}
      />
    </Page>
  );
};
