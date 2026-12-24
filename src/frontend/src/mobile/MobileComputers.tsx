import React, { useState } from 'react';
import { Button, Drawer, Input, Select, Spin } from 'antd';
import { ApproveButton } from '../components/ApproveButton';
import { InstalledSoftwareList } from '../components/InstalledSoftwareList';
import { LoadError } from '../components/Page';
import { ComputerStatus } from '../components/Status';
import { useResource } from '../hooks/useResource';
import { matches, timeAgo } from '../lib/format';
import type { Computer } from '../services/types';

const PAGE_SIZE = 30;

// Onay bekleyenler en üstte
const ORDER: Record<string, number> = { Pending: 0, Online: 1, Offline: 2 };

export const MobileComputers: React.FC = () => {
  const { data, failed, reload } = useResource<Computer[]>('/Computers', 10_000);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [selected, setSelected] = useState<Computer | null>(null);

  const all = data ?? [];
  const count = (s: string) => all.filter((c) => c.status === s).length;
  const visible = all
    .filter((c) => status === 'all' || c.status === status)
    .filter((c) => matches(c.hostname, search) || matches(c.ipAddress, search))
    .sort(
      (a, b) =>
        (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) || a.hostname.localeCompare(b.hostname, 'tr', { numeric: true }),
    );

  return (
    <>
      <div className="m-filters">
        <Input
          allowClear
          placeholder="Ad veya IP ara"
          aria-label="Bilgisayar ara"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setLimit(PAGE_SIZE);
          }}
        />
        <Select
          aria-label="Duruma göre süz"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setLimit(PAGE_SIZE);
          }}
          options={[
            { value: 'all', label: `Tümü (${all.length})` },
            { value: 'Pending', label: `Onay bekleyen (${count('Pending')})` },
            { value: 'Online', label: `Çevrimiçi (${count('Online')})` },
            { value: 'Offline', label: `Çevrimdışı (${count('Offline')})` },
          ]}
        />
        {failed && <LoadError />}
      </div>

      {!data && !failed && <Spin style={{ display: 'block', margin: '48px auto' }} />}
      {data && visible.length === 0 && <p className="empty">Bilgisayar bulunamadı.</p>}

      {visible.slice(0, limit).map((c) => (
        <article key={c.id} className="m-item">
          <div className="m-item-top">
            <h2>{c.hostname}</h2>
            <ComputerStatus status={c.status} />
          </div>
          <div className="m-item-meta">
            <span className="num">{c.ipAddress ?? 'IP yok'}</span>
            {c.lastSeen && `, ${timeAgo(c.lastSeen)} görüldü`}
          </div>
          <div className="row-actions">
            <Button onClick={() => setSelected(c)}>Yazılımlar</Button>
            <ApproveButton computer={c} onDone={reload} />
          </div>
        </article>
      ))}

      {visible.length > limit && (
        <Button block style={{ marginTop: 16 }} onClick={() => setLimit(limit + PAGE_SIZE)}>
          Daha fazla göster ({visible.length - limit})
        </Button>
      )}

      <Drawer title={selected?.hostname} placement="bottom" size="85%" open={!!selected} onClose={() => setSelected(null)}>
        {selected && <InstalledSoftwareList key={selected.id} computerId={selected.id} />}
      </Drawer>
    </>
  );
};
