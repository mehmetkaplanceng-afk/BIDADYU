import React, { useMemo, useState } from 'react';
import { Button, Checkbox, Dropdown, Input, Modal, Popconfirm, Popover, Segmented, Select, Table, Tooltip, message, type MenuProps, type TableColumnsType } from 'antd';
import {
  ApartmentOutlined,
  AppstoreOutlined,
  ClearOutlined,
  ControlOutlined,
  DownloadOutlined,
  MoreOutlined,
  SearchOutlined,
  SendOutlined,
  StarFilled,
  StarOutlined,
  TableOutlined,
} from '@ant-design/icons';
import { ApproveButton } from '../components/ApproveButton';
import { ComputerCard } from '../components/computers/ComputerCard';
import { ComputerPanel } from '../components/computers/ComputerPanel';
import { deployTo } from '../components/computers/deployTo';
import { Empty, Loading, Page } from '../components/Page';
import { ComputerStatus } from '../components/Status';
import { DeviceMap, type MapGroup } from '../components/visuals/DeviceMap';
import { ComputerArt } from '../components/visuals/ComputerArt';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { usePermissions } from '../hooks/usePermissions';
import { useRecentChanges } from '../hooks/useRecentChanges';
import { downloadCsv } from '../lib/csv';
import { activityOf, latestTargets, type Activity } from '../lib/deployments';
import { byName, formatDateTime, formatOs, matches, parseUtc, timeAgo } from '../lib/format';
import { setPreferences, toggleFavorite, usePreferences, type Preferences } from '../lib/preferences';
import api, { errorText } from '../services/api';
import type { Computer } from '../services/types';

const CARDS = 48;

const STATUSES: [string, string][] = [
  ['Online', 'Çevrimiçi'],
  ['Offline', 'Çevrimdışı'],
  ['Pending', 'Onay bekleyen'],
];

const ACTIVITY_TEXT: Record<Activity, string> = {
  online: 'çevrimiçi',
  offline: 'çevrimdışı',
  pending: 'onay bekliyor',
  downloading: 'dosya indiriyor',
  installing: 'kurulum yapıyor',
  error: 'son kurulum başarısız',
  success: 'tamamlandı',
};

const OPTIONAL_COLUMNS: [string, string][] = [
  ['ip', 'IP adresi'],
  ['mac', 'MAC adresi'],
  ['os', 'İşletim sistemi'],
  ['agent', 'Agent sürümü'],
  ['seen', 'Son görülme'],
];

type Grouping = 'status' | 'os' | 'subnet';

const subnetOf = (ip: string | null) => {
  const parts = ip?.split('.');
  return parts?.length === 4 ? `${parts.slice(0, 3).join('.')}.x` : 'IP yok';
};

export const ComputersPage: React.FC = () => {
  const { computers, deployments } = useData();
  const { data, failed, updatedAt, reload } = computers;
  const { canOperate } = usePermissions();
  const { computerView: view, density, hiddenColumns, favorites } = usePreferences();
  const { params } = useRoute();
  const status = params.get('durum') ?? '';
  const os = params.get('os') ?? '';
  const search = params.get('ara') ?? '';
  const onlyFavorites = params.has('favori');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [limit, setLimit] = useState(CARDS);
  const [grouping, setGrouping] = useState<Grouping>('status');
  const changes = useRecentChanges(data, (c) => c.id, (c) => `${c.status}${c.isApproved}`);

  const all = useMemo(() => [...(data ?? [])].sort((a, b) => byName(a.hostname, b.hostname)), [data]);
  const latest = useMemo(() => latestTargets(deployments.data ?? []), [deployments.data]);
  const systems = useMemo(() => [...new Set(all.map((c) => formatOs(c.osVersion)))].sort(byName), [all]);
  const bareSearch = search.replace(/[:-]/g, '');

  const visible = useMemo(
    () =>
      all.filter(
        (c) =>
          (!status || c.status === status) &&
          (!os || formatOs(c.osVersion) === os) &&
          (!onlyFavorites || favorites.includes(c.id)) &&
          (!search ||
            matches(c.hostname, search) ||
            matches(c.ipAddress, search) ||
            (bareSearch !== '' && matches(c.macAddress?.replace(/[:-]/g, ''), bareSearch))),
      ),
    [all, status, os, onlyFavorites, favorites, search, bareSearch],
  );
  // Süzgeç dışında kalan veya silinen bilgisayar seçili sayılmaz
  const selected = visible.filter((c) => selectedIds.includes(c.id));
  const opened = all.find((c) => c.id === params.get('ac'));
  const filtered = !!(status || os || search || onlyFavorites);

  const setFilter = (changesToApply: Record<string, string | null>) => {
    setRouteParams(changesToApply);
    setLimit(CARDS);
  };
  const open = (id: string) => setRouteParams({ ac: id }, !params.has('ac'));
  const clear = () => setFilter({ durum: null, os: null, ara: null, favori: null });

  const remove = async (ids: string[]) => {
    try {
      await api.post('/Computers/bulk-delete', ids);
      message.success(ids.length === 1 ? 'Bilgisayar silindi.' : `${ids.length} bilgisayar silindi.`);
      setSelectedIds([]);
      setRouteParams({ ac: null });
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Silinemedi.'));
    }
  };

  const exportCsv = () => {
    const rows = selected.length ? selected : visible;
    downloadCsv(
      'bilgisayarlar',
      ['Ad', 'IP adresi', 'MAC adresi', 'İşletim sistemi', 'Agent sürümü', 'Durum', 'Son görülme'],
      rows.map((c) => [
        c.hostname, c.ipAddress, c.macAddress, formatOs(c.osVersion), c.agentVersion,
        STATUSES.find(([key]) => key === c.status)?.[1] ?? c.status, c.lastSeen && formatDateTime(c.lastSeen),
      ]),
    );
  };

  const copy = (text: string) =>
    navigator.clipboard?.writeText(text).then(
      () => message.success('Kopyalandı.'),
      () => message.error('Kopyalanamadı.'),
    );

  const menuFor = (c: Computer): MenuProps => ({
    items: [
      { key: 'open', label: 'Ayrıntıları aç', onClick: () => open(c.id) },
      { key: 'star', label: favorites.includes(c.id) ? 'Favorilerden çıkar' : 'Favorilere ekle', onClick: () => toggleFavorite(c.id) },
      // Panoya yazma yalnızca güvenli adreslerde (https veya localhost) çalışır
      ...(navigator.clipboard && c.ipAddress ? [{ key: 'ip', label: 'IP adresini kopyala', onClick: () => copy(c.ipAddress!) }] : []),
      ...(navigator.clipboard && c.macAddress ? [{ key: 'mac', label: 'MAC adresini kopyala', onClick: () => copy(c.macAddress!) }] : []),
      ...(canOperate && c.isApproved ? [{ key: 'deploy', label: 'Program kur', onClick: () => deployTo([c.id]) }] : []),
      ...(canOperate
        ? [
            { type: 'divider' as const },
            {
              key: 'delete',
              label: 'Sil',
              danger: true,
              onClick: () =>
                Modal.confirm({
                  title: `${c.hostname} silinsin mi?`,
                  content: 'Kaydı ve yazılım listesi silinir. Agent çalışıyorsa yeniden onaya düşer.',
                  okText: 'Sil',
                  okButtonProps: { danger: true },
                  cancelText: 'Vazgeç',
                  onOk: () => remove([c.id]),
                }),
            },
          ]
        : []),
    ],
  });

  const columns: TableColumnsType<Computer> = [
    {
      title: 'Bilgisayar',
      key: 'name',
      sorter: (a, b) => byName(a.hostname, b.hostname),
      render: (_, c) => (
        <button type="button" className="link-button device-name" onClick={() => open(c.id)}>
          <ComputerArt state={activityOf(c, latest.get(c.id))} size={34} decorative />
          {c.hostname}
          {favorites.includes(c.id) && <StarFilled className="star" aria-label="Favori" />}
        </button>
      ),
    },
    {
      title: 'IP adresi',
      key: 'ip',
      sorter: (a, b) => byName(a.ipAddress ?? '', b.ipAddress ?? ''),
      render: (_, c) => <span className="mono">{c.ipAddress ?? '—'}</span>,
    },
    { title: 'MAC adresi', key: 'mac', render: (_, c) => <span className="mono">{c.macAddress ?? '—'}</span> },
    {
      title: 'İşletim sistemi',
      key: 'os',
      sorter: (a, b) => byName(formatOs(a.osVersion), formatOs(b.osVersion)),
      render: (_, c) => <span title={c.osVersion ?? undefined}>{formatOs(c.osVersion)}</span>,
    },
    {
      title: 'Agent sürümü',
      key: 'agent',
      sorter: (a, b) => byName(a.agentVersion ?? '', b.agentVersion ?? ''),
      render: (_, c) => <span className="mono">{c.agentVersion ?? '—'}</span>,
    },
    { title: 'Durum', key: 'status', render: (_, c) => <ComputerStatus status={c.status} /> },
    {
      title: 'Son görülme',
      key: 'seen',
      sorter: (a, b) => (a.lastSeen ? parseUtc(a.lastSeen).getTime() : 0) - (b.lastSeen ? parseUtc(b.lastSeen).getTime() : 0),
      render: (_, c) => (c.lastSeen ? <span title={formatDateTime(c.lastSeen)}>{timeAgo(c.lastSeen)}</span> : '—'),
    },
    {
      key: 'actions',
      align: 'right',
      render: (_, c) => (
        <span className="row-actions row-actions-end row-actions-line">
          <ApproveButton computer={c} onDone={reload} />
          <Dropdown menu={menuFor(c)} trigger={['click']}>
            <Button type="text" aria-label={`${c.hostname} işlemleri`} icon={<MoreOutlined />} />
          </Dropdown>
        </span>
      ),
    },
  ];

  const groups: MapGroup[] = useMemo(() => {
    const label = (c: Computer) =>
      grouping === 'status'
        ? (STATUSES.find(([key]) => key === c.status)?.[1] ?? c.status)
        : grouping === 'os'
          ? formatOs(c.osVersion)
          : subnetOf(c.ipAddress);
    const map = new Map<string, MapGroup>();
    for (const c of visible) {
      const key = label(c);
      const group = map.get(key) ?? { key, label: key, nodes: [] };
      const state = activityOf(c, latest.get(c.id));
      group.nodes.push({ id: c.id, label: c.hostname, state, detail: `${ACTIVITY_TEXT[state]}${c.ipAddress ? `, ${c.ipAddress}` : ''}` });
      map.set(key, group);
    }
    const sorted = [...map.values()].sort((a, b) => b.nodes.length - a.nodes.length);
    // Çok parçalı ağlarda okunabilir kalsın
    if (sorted.length <= 10) return sorted;
    return [...sorted.slice(0, 9), { key: 'diger', label: 'Diğer', nodes: sorted.slice(9).flatMap((g) => g.nodes) }];
  }, [visible, grouping, latest]);

  const none = (
    <Empty art="computers" action={filtered && <Button onClick={clear}>Süzgeçleri temizle</Button>}>
      {filtered
        ? 'Bu süzgeçle eşleşen bilgisayar yok.'
        : 'Henüz bilgisayar yok. BIDADYUAgent.exe çalıştırılan bilgisayarlar burada onayınıza düşer.'}
    </Empty>
  );

  return (
    <Page
      title="Bilgisayarlar"
      description={data ? `${all.length} kayıtlı bilgisayar` : 'Üniversitedeki kayıtlı bilgisayarlar'}
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={
        <Segmented<Preferences['computerView']>
          aria-label="Görünüm"
          value={view}
          onChange={(computerView) => setPreferences({ computerView })}
          options={[
            { value: 'table', icon: <TableOutlined />, label: 'Tablo' },
            { value: 'cards', icon: <AppstoreOutlined />, label: 'Kart' },
            { value: 'network', icon: <ApartmentOutlined />, label: 'Bağlantı' },
          ]}
        />
      }
    >
      <div className="toolbar">
        <Input
          allowClear
          className="toolbar-search"
          prefix={<SearchOutlined />}
          placeholder="Ad, IP veya MAC ara"
          aria-label="Bilgisayar ara"
          value={search}
          onChange={(e) => setFilter({ ara: e.target.value || null })}
        />
        <Segmented
          aria-label="Duruma göre süz"
          value={status}
          onChange={(value) => setFilter({ durum: value || null })}
          options={[
            { value: '', label: 'Tümü' },
            ...STATUSES.map(([value, label]) => ({ value, label: `${label} (${all.filter((c) => c.status === value).length})` })),
          ]}
        />
        {systems.length > 1 && (
          <Select
            allowClear
            placeholder="İşletim sistemi"
            aria-label="İşletim sistemine göre süz"
            style={{ minWidth: 150 }}
            value={os || undefined}
            onChange={(value) => setFilter({ os: value ?? null })}
            options={systems.map((s) => ({ value: s, label: s === '—' ? 'Bilinmiyor' : s }))}
          />
        )}
        <Tooltip title={onlyFavorites ? 'Bütün bilgisayarları göster' : 'Yalnızca favoriler'}>
          <Button
            aria-label="Yalnızca favoriler"
            aria-pressed={onlyFavorites}
            icon={onlyFavorites ? <StarFilled className="star" /> : <StarOutlined />}
            onClick={() => setFilter({ favori: onlyFavorites ? null : '1' })}
          />
        </Tooltip>
        {filtered && <Button type="text" icon={<ClearOutlined />} onClick={clear}>Temizle</Button>}
        <span className="toolbar-end">
          {view === 'network' && (
            <Select<Grouping>
              aria-label="Gruplama"
              value={grouping}
              onChange={setGrouping}
              options={[
                { value: 'status', label: 'Duruma göre grupla' },
                { value: 'os', label: 'İşletim sistemine göre' },
                { value: 'subnet', label: 'IP bloğuna göre' },
              ]}
            />
          )}
          {view === 'table' && (
            <Popover
              trigger="click"
              placement="bottomRight"
              title="Görünüm"
              content={
                <div className="column-options">
                  {OPTIONAL_COLUMNS.map(([key, label]) => (
                    <Checkbox
                      key={key}
                      checked={!hiddenColumns.includes(key)}
                      onChange={(e) =>
                        setPreferences({ hiddenColumns: e.target.checked ? hiddenColumns.filter((h) => h !== key) : [...hiddenColumns, key] })
                      }
                    >
                      {label}
                    </Checkbox>
                  ))}
                  <Checkbox checked={density === 'compact'} onChange={(e) => setPreferences({ density: e.target.checked ? 'compact' : 'comfortable' })}>
                    Sıkışık satırlar
                  </Checkbox>
                </div>
              }
            >
              <Button icon={<ControlOutlined />}>Sütunlar</Button>
            </Popover>
          )}
          <Tooltip title={selected.length ? 'Seçilenleri dışa aktar' : 'Görünen listeyi dışa aktar'}>
            <Button aria-label="CSV olarak indir" icon={<DownloadOutlined />} disabled={visible.length === 0} onClick={exportCsv} />
          </Tooltip>
        </span>
      </div>

      {selected.length > 0 && (
        <div className="batch" role="region" aria-label="Seçilen bilgisayarlar">
          <strong>{selected.length} bilgisayar seçildi</strong>
          <Button
            type="primary"
            icon={<SendOutlined />}
            disabled={!selected.some((c) => c.isApproved)}
            onClick={() => deployTo(selected.filter((c) => c.isApproved).map((c) => c.id))}
          >
            Program kur
          </Button>
          <Popconfirm
            title={`Seçili ${selected.length} bilgisayar silinsin mi?`}
            description="Kayıtları ve yazılım listeleri silinir."
            okText="Sil"
            okButtonProps={{ danger: true }}
            cancelText="Vazgeç"
            onConfirm={() => remove(selected.map((c) => c.id))}
          >
            <Button danger>Sil</Button>
          </Popconfirm>
          <Button type="text" onClick={() => setSelectedIds([])}>Seçimi kaldır</Button>
        </div>
      )}

      {!data && !failed && <Loading />}
      {data && visible.length === 0 && <div className="card">{none}</div>}

      {view === 'table' && visible.length > 0 && (
        <Table<Computer>
          className="card-table"
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          scroll={{ x: 'max-content' }}
          dataSource={visible}
          rowSelection={canOperate ? { selectedRowKeys: selected.map((c) => c.id), onChange: (keys) => setSelectedIds(keys as string[]) } : undefined}
          rowClassName={(c) => (changes.has(c.id) ? `row-${changes.get(c.id)}` : '')}
          pagination={{ defaultPageSize: 25, pageSizeOptions: [25, 50, 100], hideOnSinglePage: visible.length <= 25, showTotal: (total) => `${total} bilgisayar` }}
          columns={columns.filter((c) => !hiddenColumns.includes(String(c.key)))}
        />
      )}

      {view === 'cards' && visible.length > 0 && (
        <>
          <div className="devices">
            {visible.slice(0, limit).map((c) => (
              <ComputerCard
                key={c.id}
                computer={c}
                activity={activityOf(c, latest.get(c.id))}
                latest={latest.get(c.id)}
                change={changes.get(c.id)}
                favorite={favorites.includes(c.id)}
                selected={selectedIds.includes(c.id)}
                onSelect={canOperate ? (on) => setSelectedIds((ids) => (on ? [...ids, c.id] : ids.filter((id) => id !== c.id))) : undefined}
                onOpen={() => open(c.id)}
                onDone={reload}
                menu={menuFor(c)}
              />
            ))}
          </div>
          {visible.length > limit && (
            <Button block onClick={() => setLimit(limit + CARDS)}>Daha fazla göster ({visible.length - limit})</Button>
          )}
        </>
      )}

      {view === 'network' && visible.length > 0 && (
        <div className="card map-card">
          <DeviceMap
            groups={groups}
            onSelect={open}
            onOpenGroup={(key) => {
              if (grouping === 'status') setFilter({ durum: STATUSES.find(([, label]) => label === key)?.[0] ?? null });
              else if (grouping === 'os' && key !== 'diger') setFilter({ os: key });
              else if (key !== 'diger') setFilter({ ara: key.replace(/x$/, '') });
              setPreferences({ computerView: 'table' });
            }}
          />
          <p className="map-note">
            Bilgisayarların BİDADYU sunucusuyla bağlantısını gösterir; ağ kablolaması veya anahtar yerleşimi değildir.
          </p>
        </div>
      )}

      <ComputerPanel
        computer={opened}
        siblings={visible}
        onOpen={open}
        onClose={() => setRouteParams({ ac: null })}
        onDelete={remove}
      />
    </Page>
  );
};
