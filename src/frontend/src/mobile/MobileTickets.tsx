import React, { useState } from 'react';
import { Button, Input } from 'antd';
import { AppstoreAddOutlined, PlusOutlined, SearchOutlined, ToolOutlined } from '@ant-design/icons';
import { Empty, LoadError, Loading } from '../components/Page';
import { PriorityTag, TicketStatus } from '../components/Status';
import { NewTicket } from '../components/tickets/NewTicket';
import { TicketPanel } from '../components/tickets/TicketPanel';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { usePermissions } from '../hooks/usePermissions';
import { useRecentChanges } from '../hooks/useRecentChanges';
import { matches, timeAgo } from '../lib/format';
import { TICKET_STATUSES, ticketHost, ticketKind } from '../lib/tickets';
import type { Ticket } from '../services/types';

const PAGE_SIZE = 30;

export const MobileTickets: React.FC = () => {
  const { tickets, computers } = useData();
  const { all, counts, loading, failed, updatedAt, reload, remaining, loadMore, setStatus } = tickets;
  const { canOperate } = usePermissions();
  const { params } = useRoute();
  const status = params.get('durum') ?? 'acik';
  const search = params.get('ara') ?? '';
  const mine = params.get('sorumlu') === 'ben';
  const [busyId, setBusyId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const changes = useRecentChanges<Ticket>(all, (t) => t.id, (t) => t.status);
  const hosts = computers.data ?? [];

  const visible = (all ?? []).filter(
    (t) =>
      (status === 'tumu' || (status === 'acik' ? t.status !== 'Completed' : t.status === status)) &&
      (!mine || t.assignedToMe) &&
      (matches(t.message, search) || matches(t.reporterName, search) || matches(ticketHost(t, hosts) ?? '', search)),
  );

  const advance = async (ticket: Ticket) => {
    setBusyId(ticket.id);
    await setStatus(ticket, ticket.status === 'Pending' ? 'InProgress' : 'Completed');
    setBusyId(null);
  };

  const chips: [string, string][] = [
    ['acik', `Açık (${counts.Pending + counts.InProgress})`],
    ...TICKET_STATUSES.map((s) => [s.value, `${s.label} (${counts[s.value]})`] as [string, string]),
    ['tumu', 'Tümü'],
  ];

  return (
    <>
      <div className="m-filters">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Açıklama veya bilgisayar ara"
          aria-label="Talep ara"
          value={search}
          onChange={(e) => setRouteParams({ ara: e.target.value || null })}
        />
        <div className="chips" role="group" aria-label="Duruma göre süz">
          {canOperate && (
            <button type="button" aria-pressed={mine} onClick={() => setRouteParams({ sorumlu: mine ? null : 'ben' })}>Bana atananlar</button>
          )}
          {chips.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => {
                setRouteParams({ durum: value === 'acik' ? null : value });
                setLimit(PAGE_SIZE);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {canOperate && <Button icon={<PlusOutlined />} onClick={() => setRouteParams({ yeni: '1' }, true)}>Talep kaydet</Button>}
        {failed && <LoadError updatedAt={updatedAt} onRetry={reload} />}
      </div>

      {loading && <Loading />}
      {all && visible.length === 0 && (
        <Empty art={search || mine ? 'search' : 'tickets'}>
          {search || mine ? 'Aramayla eşleşen talep yok.' : status === 'acik' ? 'Açık talep yok.' : 'Bu durumda talep yok.'}
        </Empty>
      )}

      {visible.slice(0, limit).map((t) => (
        <article key={t.id} className="m-item" data-change={changes.get(t.id)}>
          <button type="button" className="m-item-open" onClick={() => setRouteParams({ ac: t.id }, true)}>
            <span className={`kind-icon ${t.type === 'Info' ? 'kind-software' : 'kind-issue'}`}>
              {t.type === 'Info' ? <AppstoreAddOutlined /> : <ToolOutlined />}
            </span>
            <span>
              <strong className="two-lines">{t.message}</strong>
              <small>{ticketKind(t)}{ticketHost(t, hosts) && `, ${ticketHost(t, hosts)}`}</small>
              {t.reporterName && t.entityId && <small>{[t.reporterName, t.reporterContact].filter(Boolean).join(', ')}</small>}
              <small>{[timeAgo(t.createdAt), t.assignedTo].filter(Boolean).join(', ')} <PriorityTag ticket={t} /></small>
            </span>
          </button>
          <div className="m-item-foot">
            <TicketStatus status={t.status} />
            {canOperate && t.status !== 'Completed' && (
              <Button type={t.status === 'Pending' ? 'primary' : 'default'} loading={busyId === t.id} onClick={() => advance(t)}>
                {t.status === 'Pending' ? 'İlgileniyorum' : 'Tamamlandı'}
              </Button>
            )}
          </div>
        </article>
      ))}
      {visible.length > limit && <Button block onClick={() => setLimit(limit + PAGE_SIZE)}>Daha fazla göster ({visible.length - limit})</Button>}
      {visible.length <= limit && remaining > 0 && (all?.length ?? 0) < 1000 && <Button block onClick={loadMore}>Daha eski talepleri yükle</Button>}

      <NewTicket />
      <TicketPanel ticket={all?.find((t) => t.id === params.get('ac'))} onClose={() => setRouteParams({ ac: null })} />
    </>
  );
};
