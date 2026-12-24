import React, { useState } from 'react';
import { Button, Drawer, Input, Popconfirm, Segmented, Table, message } from 'antd';
import { ApproveButton } from '../components/ApproveButton';
import { InstalledSoftwareList } from '../components/InstalledSoftwareList';
import { Page } from '../components/Page';
import { ComputerStatus } from '../components/Status';
import { useResource } from '../hooks/useResource';
import { formatDateTime, matches, timeAgo } from '../lib/format';
import api, { errorText } from '../services/api';
import type { Computer } from '../services/types';

export const ComputersPage: React.FC = () => {
  const { data, failed, reload } = useResource<Computer[]>('/Computers', 10_000);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<React.Key[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);

  const all = data ?? [];
  const count = (s: string) => all.filter((c) => c.status === s).length;
  const opened = all.find((c) => c.id === openId);
  const visible = all.filter(
    (c) => (status === 'all' || c.status === status) && (matches(c.hostname, search) || matches(c.ipAddress, search)),
  );

  const remove = async (ids: React.Key[]) => {
    try {
      await api.post('/Computers/bulk-delete', ids);
      message.success(ids.length === 1 ? 'Bilgisayar silindi.' : `${ids.length} bilgisayar silindi.`);
      setSelectedIds([]);
      setOpenId(null);
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Silinemedi.'));
    }
  };

  return (
    <Page
      title="Bilgisayarlar"
      failed={failed}
      actions={
        selectedIds.length > 0 && (
          <Popconfirm
            title={`Seçili ${selectedIds.length} bilgisayar silinsin mi?`}
            okText="Sil"
            cancelText="Vazgeç"
            onConfirm={() => remove(selectedIds)}
          >
            <Button danger>Seçilenleri sil ({selectedIds.length})</Button>
          </Popconfirm>
        )
      }
    >
      <div className="toolbar">
        <Segmented
          value={status}
          onChange={(value) => {
            setStatus(value);
            setSelectedIds([]);
          }}
          options={[
            { value: 'all', label: `Tümü (${all.length})` },
            { value: 'Online', label: `Çevrimiçi (${count('Online')})` },
            { value: 'Offline', label: `Çevrimdışı (${count('Offline')})` },
            { value: 'Pending', label: `Onay bekleyen (${count('Pending')})` },
          ]}
        />
        <Input
          allowClear
          placeholder="Ad veya IP ara"
          aria-label="Bilgisayar ara"
          style={{ width: 240 }}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setSelectedIds([]);
          }}
        />
      </div>

      <Table<Computer>
        size="middle"
        rowKey="id"
        loading={!data && !failed}
        dataSource={visible}
        rowSelection={{ selectedRowKeys: selectedIds, onChange: setSelectedIds }}
        pagination={{ defaultPageSize: 20, hideOnSinglePage: true }}
        locale={{ emptyText: all.length ? 'Aramayla eşleşen bilgisayar yok.' : 'Henüz agent kurulu bilgisayar yok.' }}
        columns={[
          {
            title: 'Bilgisayar',
            sorter: (a, b) => a.hostname.localeCompare(b.hostname, 'tr', { numeric: true }),
            defaultSortOrder: 'ascend',
            render: (_, c) => (
              <button type="button" className="link-button" onClick={() => setOpenId(c.id)}>
                {c.hostname}
              </button>
            ),
          },
          { title: 'IP adresi', render: (_, c) => <span className="num">{c.ipAddress ?? '—'}</span> },
          { title: 'İşletim sistemi', render: (_, c) => c.osVersion ?? '—' },
          {
            title: 'Son görülme',
            render: (_, c) =>
              c.lastSeen ? <span title={formatDateTime(c.lastSeen)}>{timeAgo(c.lastSeen)}</span> : '—',
          },
          { title: 'Durum', width: 150, render: (_, c) => <ComputerStatus status={c.status} /> },
          { width: 100, align: 'right', render: (_, c) => <ApproveButton small computer={c} onDone={reload} /> },
        ]}
      />

      <Drawer title={opened?.hostname} size={460} open={!!opened} onClose={() => setOpenId(null)}>
        {opened && (
          <>
            <dl className="facts">
              <dt>Durum</dt>
              <dd><ComputerStatus status={opened.status} /></dd>
              <dt>IP adresi</dt>
              <dd className="num">{opened.ipAddress ?? '—'}</dd>
              <dt>MAC adresi</dt>
              <dd className="num">{opened.macAddress ?? '—'}</dd>
              <dt>İşletim sistemi</dt>
              <dd>{opened.osVersion ?? '—'}</dd>
              <dt>Agent sürümü</dt>
              <dd>{opened.agentVersion ?? 'Agent kurulu değil'}</dd>
              <dt>Son görülme</dt>
              <dd>{opened.lastSeen ? formatDateTime(opened.lastSeen) : '—'}</dd>
            </dl>
            <div className="row-actions" style={{ marginBottom: 28 }}>
              <ApproveButton computer={opened} onDone={reload} />
              <Popconfirm
                title={`${opened.hostname} silinsin mi?`}
                okText="Sil"
                cancelText="Vazgeç"
                onConfirm={() => remove([opened.id])}
              >
                <Button danger>Bilgisayarı sil</Button>
              </Popconfirm>
            </div>
            <h2 className="section-title">Kurulu yazılımlar</h2>
            <InstalledSoftwareList key={opened.id} computerId={opened.id} />
          </>
        )}
      </Drawer>
    </Page>
  );
};
