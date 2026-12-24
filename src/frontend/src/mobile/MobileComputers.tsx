import React, { useEffect, useState } from 'react';
import { Alert, Button, Drawer, Empty, Input, Popconfirm, Select, Spin, Tag, message } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import api, { approveAgent, getComputers } from '../services/api';
import { timeAgo } from './time';

const PAGE_SIZE = 30;

const STATUS: Record<string, { label: string; color: string }> = {
  Online: { label: 'Çevrimiçi', color: 'success' },
  Pending: { label: 'Onay bekliyor', color: 'warning' },
  Offline: { label: 'Çevrimdışı', color: 'default' },
};

// Onay bekleyenler en üstte
const ORDER: Record<string, number> = { Pending: 0, Online: 1, Offline: 2 };

const matches = (text: string | undefined, query: string) =>
  (text ?? '').toLocaleLowerCase('tr').includes(query.toLocaleLowerCase('tr'));

export const MobileComputers: React.FC = () => {
  const [computers, setComputers] = useState<any[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  const [selected, setSelected] = useState<any>(null);

  const load = async () => {
    try {
      const res = await getComputers();
      setComputers(res.data);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  };

  useEffect(() => {
    load();
    const interval = setInterval(load, 10_000);
    return () => clearInterval(interval);
  }, []);

  const approve = async (computer: any) => {
    try {
      await approveAgent(computer.id);
      message.success(`${computer.hostname} onaylandı.`);
      await load();
    } catch {
      message.error('Onaylanamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    }
  };

  const all = computers ?? [];
  const count = (s: string) => all.filter((c) => c.status === s).length;
  const visible = all
    .filter((c) => status === 'all' || c.status === status)
    .filter((c) => !search || matches(c.hostname, search) || matches(c.ipAddress, search))
    .sort(
      (a, b) =>
        (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) ||
        (a.hostname ?? '').localeCompare(b.hostname ?? '', 'tr', { numeric: true }),
    );

  return (
    <>
      <div className="m-filters">
        <Input
          allowClear
          type="search"
          placeholder="Ad veya IP ara"
          aria-label="Bilgisayar ara"
          prefix={<SearchOutlined />}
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
      </div>

      {loadFailed && (
        <Alert type="error" showIcon title="Sunucuya ulaşılamıyor. Liste güncel olmayabilir." />
      )}

      {computers === null && !loadFailed && <Spin style={{ margin: '48px auto' }} />}
      {computers !== null && visible.length === 0 && (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Bilgisayar bulunamadı" />
      )}

      {visible.slice(0, limit).map((c) => {
        const s = STATUS[c.status] ?? { label: c.status, color: 'default' };
        return (
          <article key={c.id} className="m-card">
            <div className="m-card-top">
              <h2>{c.hostname}</h2>
              <Tag color={s.color}>{s.label}</Tag>
            </div>
            <div className="m-meta">
              {[c.ipAddress, c.osVersion].filter(Boolean).join(' · ')}
              {c.lastSeen && <div>Son görülme: {timeAgo(c.lastSeen)}</div>}
            </div>
            <div className="m-actions">
              <Button onClick={() => setSelected(c)}>Yazılımlar</Button>
              {/* Yalnızca agent'ı olan kayıt onaylanabilir */}
              {c.status === 'Pending' && c.agentId && (
                <Popconfirm
                  title={`${c.hostname} onaylansın mı?`}
                  description={`IP: ${c.ipAddress ?? '—'} · MAC: ${c.macAddress ?? '—'}`}
                  okText="Onayla"
                  cancelText="Vazgeç"
                  onConfirm={() => approve(c)}
                >
                  <Button type="primary">Onayla</Button>
                </Popconfirm>
              )}
            </div>
          </article>
        );
      })}

      {visible.length > limit && (
        <Button block onClick={() => setLimit(limit + PAGE_SIZE)}>
          Daha fazla göster ({visible.length - limit})
        </Button>
      )}

      <Drawer
        title={selected?.hostname}
        placement="bottom"
        size="80%"
        open={selected !== null}
        onClose={() => setSelected(null)}
      >
        {selected && <InstalledSoftware key={selected.id} computerId={selected.id} />}
      </Drawer>
    </>
  );
};

const InstalledSoftware: React.FC<{ computerId: string }> = ({ computerId }) => {
  const [software, setSoftware] = useState<any[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get(`/Computers/${computerId}/software`)
      .then((res) => active && setSoftware(res.data))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [computerId]);

  if (failed) return <Alert type="error" showIcon title="Yazılım listesi yüklenemedi." />;
  if (!software) return <Spin />;
  if (software.length === 0) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Taranmış yazılım yok" />;
  }

  return (
    <>
      <Input
        allowClear
        type="search"
        placeholder="Yazılım ara"
        aria-label="Yazılım ara"
        prefix={<SearchOutlined />}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="m-software">
        {software
          .filter((s) => matches(s.softwareName, search) || matches(s.publisher, search))
          .map((s) => (
            <li key={s.id}>
              <strong>{s.softwareName}</strong>
              <span>{[s.version, s.publisher].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
      </ul>
    </>
  );
};
