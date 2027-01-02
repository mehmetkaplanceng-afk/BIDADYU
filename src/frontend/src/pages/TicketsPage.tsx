import React, { useMemo } from 'react';
import { Button, Input, Segmented, Select, Table } from 'antd';
import { AppstoreAddOutlined, PlusOutlined, ProjectOutlined, SearchOutlined, ToolOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { Empty, Loading, Page } from '../components/Page';
import { PriorityTag, TicketStatus } from '../components/Status';
import { TicketBoard } from '../components/tickets/TicketBoard';
import { NewTicket } from '../components/tickets/NewTicket';
import { TicketPanel } from '../components/tickets/TicketPanel';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { usePermissions } from '../hooks/usePermissions';
import { useRecentChanges } from '../hooks/useRecentChanges';
import { formatDateTime, matches, parseUtc, timeAgo } from '../lib/format';
import { setPreferences, usePreferences, type Preferences } from '../lib/preferences';
import { TICKET_CATEGORIES, TICKET_STATUSES, priorityRank, ticketHost, ticketKind } from '../lib/tickets';
import type { Ticket } from '../services/types';

export const TicketsPage: React.FC = () => {
  const { tickets, computers } = useData();
  const { canOperate } = usePermissions();
  const { ticketView: view, density } = usePreferences();
  const { params } = useRoute();
  const search = params.get('ara') ?? '';
  const kind = params.get('tur') ?? '';
  const status = params.get('durum') ?? 'acik';
  const owner = params.get('sorumlu') ?? '';
  const { all, counts, failed, loading, updatedAt, reload, remaining, loadMore, setStatus } = tickets;
  const changes = useRecentChanges<Ticket>(all, (t) => t.id, (t) => t.status);
  const hosts = computers.data;

  const matching = useMemo(
    () =>
      (all ?? []).filter(
        (t) =>
          (!owner || (owner === 'ben' ? t.assignedToMe : !t.assignedToId)) &&
          (!kind || (kind === 'program' ? t.type === 'Info' : t.type !== 'Info' && (kind === 'ariza' || t.category === kind))) &&
          (!search || matches(t.message, search) || matches(t.reporterName, search) || matches(ticketHost(t, hosts ?? []) ?? t.title, search)),
      ),
    [all, hosts, kind, search, owner],
  );
  const listed = matching.filter((t) => status === 'tumu' || (status === 'acik' ? t.status !== 'Completed' : t.status === status));
  const opened = all?.find((t) => t.id === params.get('ac'));
  const open = (id: string) => setRouteParams({ ac: id }, !params.has('ac'));
  const filtered = !!(search || kind || owner);

  return (
    <Page
      title="Destek talepleri"
      description="Agent üzerinden gelen veya personelin kaydettiği arıza ve program istekleri"
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={
        <>
        <Segmented<Preferences['ticketView']>
          aria-label="Görünüm"
          value={view}
          onChange={(ticketView) => setPreferences({ ticketView })}
          options={[
            { value: 'list', icon: <UnorderedListOutlined />, label: 'Liste' },
            { value: 'board', icon: <ProjectOutlined />, label: 'Pano' },
          ]}
        />
        {canOperate && <Button type="primary" icon={<PlusOutlined />} onClick={() => setRouteParams({ yeni: '1' }, true)}>Talep kaydet</Button>}
        </>
      }
    >
      <div className="toolbar">
        <Input
          allowClear
          className="toolbar-search"
          prefix={<SearchOutlined />}
          placeholder="Açıklama veya bilgisayar ara"
          aria-label="Talep ara"
          value={search}
          onChange={(e) => setRouteParams({ ara: e.target.value || null })}
        />
        {view === 'list' && (
          <Segmented
            aria-label="Duruma göre süz"
            value={status}
            onChange={(value) => setRouteParams({ durum: value === 'acik' ? null : value })}
            options={[
              { value: 'acik', label: `Açık (${counts.Pending + counts.InProgress})` },
              ...TICKET_STATUSES.map((s) => ({ value: s.value, label: `${s.label} (${counts[s.value]})` })),
              { value: 'tumu', label: 'Tümü' },
            ]}
          />
        )}
        <Select
          allowClear
          placeholder="Talep türü"
          aria-label="Türe göre süz"
          style={{ minWidth: 190 }}
          value={kind || undefined}
          onChange={(value) => setRouteParams({ tur: value ?? null })}
          options={[
            { value: 'program', label: 'Program talebi' },
            { value: 'ariza', label: 'Tüm arızalar' },
            ...TICKET_CATEGORIES.map((c) => ({ value: c.value, label: `Arıza: ${c.label}` })),
          ]}
        />
        <Select
          allowClear
          placeholder="Sorumlu"
          aria-label="Sorumluya göre süz"
          style={{ minWidth: 150 }}
          value={owner || undefined}
          onChange={(value) => setRouteParams({ sorumlu: value ?? null })}
          options={[
            { value: 'ben', label: 'Bana atananlar' },
            { value: 'yok', label: 'Atanmayanlar' },
          ]}
        />
      </div>

      {loading && <Loading />}
      {all && view === 'board' && (
        <TicketBoard items={matching} changes={changes} counts={filtered ? null : counts} onOpen={open} />
      )}
      {all && view === 'list' && listed.length === 0 && (
        <div className="card">
          <Empty
            art={filtered ? 'search' : 'tickets'}
            action={filtered && <Button onClick={() => setRouteParams({ ara: null, tur: null, sorumlu: null })}>Süzgeçleri temizle</Button>}
          >
            {filtered ? 'Aramayla eşleşen talep yok.' : status === 'acik' ? 'Açık talep yok.' : 'Bu durumda talep yok.'}
          </Empty>
        </div>
      )}
      {all && view === 'list' && listed.length > 0 && (
        <Table<Ticket>
          className="card-table"
          scroll={{ x: 1080 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={listed}
          rowClassName={(t) => (changes.has(t.id) ? `row-${changes.get(t.id)}` : '')}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Talep',
              render: (_, t) => (
                <button type="button" className="link-button ticket-cell" onClick={() => open(t.id)}>
                  <span className={`kind-icon ${t.type === 'Info' ? 'kind-software' : 'kind-issue'}`}>
                    {t.type === 'Info' ? <AppstoreAddOutlined /> : <ToolOutlined />}
                  </span>
                  <span>
                    <span className="two-lines">{t.message}</span>
                    <span className="cell-sub">{ticketKind(t)}{t.reporterName && t.entityId && `, ${t.reporterName}`}{t.commentCount > 0 && `, ${t.commentCount} not`}</span>
                  </span>
                </button>
              ),
            },
            { title: 'Bilgisayar', width: 170, render: (_, t) => ticketHost(t, hosts ?? []) ?? '—' },
            {
              title: 'Öncelik',
              width: 110,
              sorter: (a, b) => priorityRank(a) - priorityRank(b),
              render: (_, t) => (t.priority === 'Normal' ? 'Normal' : <PriorityTag ticket={t} />),
            },
            { title: 'Sorumlu', width: 140, render: (_, t) => t.assignedTo ?? '—' },
            {
              title: 'Geldiği zaman',
              width: 150,
              sorter: (a, b) => parseUtc(a.createdAt).getTime() - parseUtc(b.createdAt).getTime(),
              render: (_, t) => <span title={formatDateTime(t.createdAt)}>{timeAgo(t.createdAt)}</span>,
            },
            { title: 'Durum', width: 150, render: (_, t) => <TicketStatus status={t.status} /> },
            {
              width: 150,
              align: 'right',
              render: (_, t) =>
                canOperate &&
                t.status !== 'Completed' && (
                  <Button
                    type={t.status === 'Pending' ? 'primary' : 'default'}
                    onClick={() => void setStatus(t, t.status === 'Pending' ? 'InProgress' : 'Completed')}
                  >
                    {t.status === 'Pending' ? 'İlgileniyorum' : 'Tamamlandı'}
                  </Button>
                ),
            },
          ]}
        />
      )}
      {remaining > 0 && (
        <p className="more-note">
          En yeni {all?.length} talep listeleniyor, {remaining} eski talep daha var.{' '}
          {(all?.length ?? 0) < 1000 && <Button type="link" onClick={loadMore}>Daha fazla yükle</Button>}
        </p>
      )}

      <NewTicket />
      <TicketPanel ticket={opened} onClose={() => setRouteParams({ ac: null })} />
    </Page>
  );
};
