import React, { useMemo, useState } from 'react';
import { Button, Input, message } from 'antd';
import { SearchOutlined, StarFilled } from '@ant-design/icons';
import { ApproveButton } from '../components/ApproveButton';
import { ComputerPanel } from '../components/computers/ComputerPanel';
import { Empty, LoadError, Loading } from '../components/Page';
import { ComputerStatus } from '../components/Status';
import { ComputerArt } from '../components/visuals/ComputerArt';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { useRecentChanges } from '../hooks/useRecentChanges';
import { activityOf, latestTargets } from '../lib/deployments';
import { byName, formatOs, matches, timeAgo } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import api, { errorText } from '../services/api';


const PAGE_SIZE = 30;

// Onay bekleyenler en üstte
const ORDER: Record<string, number> = { Pending: 0, Online: 1, Offline: 2 };

export const MobileComputers: React.FC = () => {
  const { computers, deployments } = useData();
  const { data, failed, updatedAt, reload } = computers;
  const { favorites } = usePreferences();
  const { params } = useRoute();
  const search = params.get('ara') ?? '';
  const status = params.get('durum') ?? '';
  const os = params.get('os') ?? '';
  const [limit, setLimit] = useState(PAGE_SIZE);
  const changes = useRecentChanges(data, (c) => c.id, (c) => `${c.status}${c.isApproved}`);
  const latest = useMemo(() => latestTargets(deployments.data ?? []), [deployments.data]);

  const all = data ?? [];
  const count = (s: string) => all.filter((c) => c.status === s).length;
  const visible = all
    .filter(
      (c) =>
        (!status || (status === 'favori' ? favorites.includes(c.id) : c.status === status)) &&
        (!os || formatOs(c.osVersion) === os) &&
        (matches(c.hostname, search) || matches(c.ipAddress, search)),
    )
    .sort((a, b) => (ORDER[a.status] ?? 3) - (ORDER[b.status] ?? 3) || byName(a.hostname, b.hostname));

  const setFilter = (values: Record<string, string | null>) => {
    setRouteParams(values);
    setLimit(PAGE_SIZE);
  };

  const remove = async (ids: string[]) => {
    try {
      await api.post('/Computers/bulk-delete', ids);
      message.success('Bilgisayar silindi.');
      setRouteParams({ ac: null });
      await reload();
    } catch (err) {
      message.error(errorText(err, 'Silinemedi.'));
    }
  };

  const chips: [string, string][] = [
    ['', `Tümü (${all.length})`],
    ['Pending', `Onay bekleyen (${count('Pending')})`],
    ['Online', `Çevrimiçi (${count('Online')})`],
    ['Offline', `Çevrimdışı (${count('Offline')})`],
    ...(favorites.length ? [['favori', 'Favoriler'] as [string, string]] : []),
  ];

  return (
    <>
      <div className="m-filters">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Ad veya IP ara"
          aria-label="Bilgisayar ara"
          value={search}
          onChange={(e) => setFilter({ ara: e.target.value || null })}
        />
        <div className="chips" role="group" aria-label="Duruma göre süz">
          {chips.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={status === value} onClick={() => setFilter({ durum: value || null })}>{label}</button>
          ))}
          {os && <button type="button" aria-pressed="true" onClick={() => setFilter({ os: null })}>{os} ×</button>}
        </div>
        {failed && <LoadError updatedAt={updatedAt} onRetry={reload} />}
      </div>

      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <Empty art="computers" action={(search || status || os) && <Button onClick={() => setFilter({ ara: null, durum: null, os: null })}>Süzgeçleri temizle</Button>}>
          {all.length ? 'Bu süzgeçle eşleşen bilgisayar yok.' : 'Henüz bilgisayar yok.'}
        </Empty>
      )}

      {visible.slice(0, limit).map((c) => {
        const activity = activityOf(c, latest.get(c.id));
        return (
          <article key={c.id} className="m-item" data-change={changes.get(c.id)}>
            <button type="button" className="m-item-open" onClick={() => setRouteParams({ ac: c.id }, true)}>
              <ComputerArt state={activity} size={56} decorative />
              <span>
                <strong>{c.hostname} {favorites.includes(c.id) && <StarFilled className="star" aria-label="Favori" />}</strong>
                <small className="mono">{c.ipAddress ?? 'IP yok'}</small>
                <small>{c.lastSeen ? `${timeAgo(c.lastSeen)} görüldü` : 'Henüz bağlanmadı'}</small>
              </span>
              <ComputerStatus status={c.status} />
            </button>
            {c.status === 'Pending' && <div className="row-actions"><ApproveButton computer={c} onDone={reload} /></div>}
          </article>
        );
      })}
      {visible.length > limit && (
        <Button block onClick={() => setLimit(limit + PAGE_SIZE)}>Daha fazla göster ({visible.length - limit})</Button>
      )}

      <ComputerPanel
        computer={all.find((c) => c.id === params.get('ac'))}
        siblings={visible}
        onOpen={(id) => setRouteParams({ ac: id })}
        onClose={() => setRouteParams({ ac: null })}
        onDelete={remove}
      />
    </>
  );
};
