import React, { useMemo, useState } from 'react';
import { Button, Dropdown, Input, Select, Table } from 'antd';
import { DownloadOutlined, MoreOutlined, PlusOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons';
import { Empty, Loading, Page } from '../components/Page';
import { AssetStatus } from '../components/Status';
import { AssetForm } from '../components/inventory/AssetForm';
import { AssetPanel } from '../components/inventory/AssetPanel';
import { ImportAssets } from '../components/inventory/ImportAssets';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { useIsMobile } from '../hooks/useIsMobile';
import { usePermissions } from '../hooks/usePermissions';
import { CSV_COLUMNS } from '../lib/assetCsv';
import { downloadCsv } from '../lib/csv';
import { byName, matches } from '../lib/format';
import { ASSET_STATUSES, CATEGORIES, assetStatusOf, categoryOf, formatDay, warrantySoon } from '../lib/inventory';
import { usePreferences } from '../lib/preferences';
import type { Asset } from '../services/types';

const MOBILE_PAGE = 30;

export const AssetsPage: React.FC = () => {
  const { assets, computers } = useData();
  const { data, failed, updatedAt, reload } = assets;
  const { canOperate } = usePermissions();
  const { density } = usePreferences();
  const mobile = useIsMobile();
  const { params } = useRoute();
  const search = params.get('ara') ?? '';
  const category = params.get('kategori') ?? '';
  const status = params.get('durum') ?? '';
  const department = params.get('birim') ?? '';
  const warranty = params.get('garanti') === 'yakin';
  const [editing, setEditing] = useState<Asset | null>(null);
  const [importing, setImporting] = useState(false);
  const [limit, setLimit] = useState(MOBILE_PAGE);

  const all = useMemo(() => data ?? [], [data]);
  const departments = [...new Set(all.map((a) => a.department).filter((d): d is string => !!d))].sort(byName);
  const matching = all.filter(
    (a) =>
      (!status || a.status === status) &&
      (!department || a.department === department) &&
      (!warranty || warrantySoon(a)) &&
      (!search || [a.name, a.tag, a.serialNumber, a.assignedTo, a.location, a.department, a.ipAddress, a.hostname].some((text) => matches(text, search))),
  );
  const visible = matching.filter((a) => !category || a.category === category).sort((a, b) => byName(a.name, b.name));
  const filtered = !!(search || category || status || department || warranty);
  const clear = () => setRouteParams({ ara: null, kategori: null, durum: null, birim: null, garanti: null });
  const open = (a: Asset) => setRouteParams({ ac: a.id }, true);

  // Bilgisayar panelindeki "Envantere ekle" bağlantısı alanları doldurur
  const source = computers.data?.find((c) => c.id === params.get('bilgisayar'));
  const adding = canOperate && params.has('yeni') && (!params.has('bilgisayar') || !!computers.data);
  const draft = useMemo<Partial<Asset>>(
    () =>
      source
        ? {
            category: 'Computer',
            name: [source.manufacturer, source.model].filter(Boolean).join(' ') || source.hostname,
            serialNumber: source.serialNumber,
            ipAddress: source.ipAddress,
            computerId: source.id,
          }
        : category
          ? { category }
          : {},
    [source, category],
  );

  const exportCsv = () =>
    downloadCsv('demirbaslar', CSV_COLUMNS, visible.map((a) => [
      a.tag, categoryOf(a.category).label, a.name, a.serialNumber, assetStatusOf(a.status).label, a.location, a.department, a.assignedTo,
      a.ipAddress, a.supplier, a.purchasedOn, a.warrantyEndsOn, a.notes,
    ]));

  return (
    <Page
      title="Demirbaşlar"
      description="Yazıcılar, monitörler, ağ cihazları ve diğer donanımlar; kimde ve nerede oldukları"
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={
        <>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'al', label: 'Listeden ekle (CSV)', icon: <UploadOutlined />, disabled: !canOperate, onClick: () => setImporting(true) },
                { key: 'ver', label: 'Listeyi indir (CSV)', icon: <DownloadOutlined />, disabled: visible.length === 0, onClick: exportCsv },
              ],
            }}
          >
            <Button icon={<MoreOutlined />}>Liste</Button>
          </Dropdown>
          {canOperate && <Button type="primary" icon={<PlusOutlined />} onClick={() => setRouteParams({ yeni: '1' }, true)}>Demirbaş ekle</Button>}
        </>
      }
    >
      {all.length > 0 && (
        <>
          <div className="chips category-chips" role="group" aria-label="Kategoriye göre süz">
            <button type="button" aria-pressed={!category} onClick={() => setRouteParams({ kategori: null })}>Tümü ({matching.length})</button>
            {CATEGORIES.filter((c) => c.value === category || all.some((a) => a.category === c.value)).map((c) => (
              <button key={c.value} type="button" aria-pressed={category === c.value} onClick={() => setRouteParams({ kategori: c.value })}>
                {c.icon} {c.label} ({matching.filter((a) => a.category === c.value).length})
              </button>
            ))}
          </div>
          <div className="toolbar">
            <Input
              allowClear
              className="toolbar-search"
              prefix={<SearchOutlined />}
              placeholder="Model, demirbaş no, kişi veya yer ara"
              aria-label="Demirbaş ara"
              value={search}
              onChange={(e) => setRouteParams({ ara: e.target.value || null })}
            />
            <Select
              allowClear
              placeholder="Durum"
              aria-label="Duruma göre süz"
              style={{ minWidth: 140 }}
              value={status || undefined}
              onChange={(value) => setRouteParams({ durum: value ?? null })}
              options={ASSET_STATUSES.map(({ value, label }) => ({ value, label }))}
            />
            {departments.length > 1 && (
              <Select
                allowClear
                showSearch
                placeholder="Birim"
                aria-label="Birime göre süz"
                style={{ minWidth: 170 }}
                value={department || undefined}
                onChange={(value) => setRouteParams({ birim: value ?? null })}
                options={departments.map((d) => ({ value: d, label: d }))}
              />
            )}
            <Button aria-pressed={warranty} type={warranty ? 'primary' : 'default'} onClick={() => setRouteParams({ garanti: warranty ? null : 'yakin' })}>
              Garantisi bitmek üzere
            </Button>
          </div>
        </>
      )}

      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <div className="card">
          {filtered && all.length > 0 ? (
            <Empty action={<Button onClick={clear}>Süzgeçleri temizle</Button>}>Süzgeçlerle eşleşen demirbaş yok.</Empty>
          ) : (
            <Empty
              art="packages"
              action={
                canOperate && (
                  <span className="row-actions">
                    <Button type="primary" onClick={() => setRouteParams({ yeni: '1' }, true)}>Demirbaş ekle</Button>
                    <Button onClick={() => setImporting(true)}>Excel listesinden ekle</Button>
                  </span>
                )
              }
            >
              Henüz demirbaş eklenmedi.
            </Empty>
          )}
        </div>
      )}

      {mobile && visible.slice(0, limit).map((a) => (
        <article key={a.id} className="m-item">
          <button type="button" className="m-item-open" onClick={() => open(a)}>
            <span className="kind-icon kind-software">{categoryOf(a.category).icon}</span>
            <span>
              <strong>{a.name}</strong>
              <small>{[a.tag, a.assignedTo].filter(Boolean).join(', ') || categoryOf(a.category).label}</small>
              <small>{[a.department, a.location].filter(Boolean).join(', ')}</small>
            </span>
            <AssetStatus status={a.status} />
          </button>
        </article>
      ))}
      {mobile && visible.length > limit && (
        <Button block onClick={() => setLimit(limit + MOBILE_PAGE)}>Daha fazla göster ({visible.length - limit})</Button>
      )}

      {!mobile && visible.length > 0 && (
        <Table<Asset>
          className="card-table"
          scroll={{ x: 1100 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={visible}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Demirbaş',
              sorter: (a, b) => byName(a.name, b.name),
              render: (_, a) => (
                <button type="button" className="link-button ticket-cell" onClick={() => open(a)}>
                  <span className="kind-icon kind-software">{categoryOf(a.category).icon}</span>
                  <span>
                    {a.name}
                    <span className="cell-sub">{categoryOf(a.category).label}{a.serialNumber && `, ${a.serialNumber}`}</span>
                  </span>
                </button>
              ),
            },
            { title: 'Demirbaş no', width: 140, sorter: (a, b) => byName(a.tag ?? '', b.tag ?? ''), render: (_, a) => <span className="mono">{a.tag ?? '—'}</span> },
            { title: 'Zimmetli kişi', width: 170, sorter: (a, b) => byName(a.assignedTo ?? '', b.assignedTo ?? ''), render: (_, a) => a.assignedTo ?? '—' },
            {
              title: 'Birim ve yer',
              width: 200,
              sorter: (a, b) => byName(a.department ?? '', b.department ?? ''),
              render: (_, a) => <>{a.department ?? a.location ?? '—'}{a.department && a.location && <span className="cell-sub wrap">{a.location}</span>}</>,
            },
            {
              title: 'Garanti bitişi',
              width: 140,
              sorter: (a, b) => (a.warrantyEndsOn ?? '9').localeCompare(b.warrantyEndsOn ?? '9'),
              render: (_, a) => formatDay(a.warrantyEndsOn) ?? '—',
            },
            { title: 'Durum', width: 130, render: (_, a) => <AssetStatus status={a.status} /> },
          ]}
        />
      )}

      <AssetPanel asset={editing ? undefined : all.find((a) => a.id === params.get('ac'))} onEdit={setEditing} onClose={() => setRouteParams({ ac: null })} />
      <AssetForm
        key={editing?.id ?? source?.id ?? 'yeni'}
        value={editing ?? (adding ? draft : null)}
        onClose={() => (editing ? setEditing(null) : setRouteParams({ yeni: null, bilgisayar: null }))}
        onSaved={(id) => {
          setEditing(null);
          setRouteParams({ yeni: null, bilgisayar: null, ac: id });
        }}
      />
      <ImportAssets open={importing} onClose={() => setImporting(false)} />
    </Page>
  );
};
