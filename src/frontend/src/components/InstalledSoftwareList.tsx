import React, { useState } from 'react';
import { Input, Select, Skeleton } from 'antd';
import { useResource } from '../hooks/useResource';
import type { InstalledSoftware } from '../services/types';
import { byName, matches } from '../lib/format';
import { Empty, LoadError } from './Page';
import { SoftwareIcon } from './ui/bits';

export const InstalledSoftwareList: React.FC<{ computerId: string }> = ({ computerId }) => {
  const { data, failed, reload } = useResource<InstalledSoftware[]>(`/Computers/${computerId}/software`);
  const [search, setSearch] = useState('');
  const [publisher, setPublisher] = useState<string>();

  if (failed && !data) return <LoadError onRetry={reload} />;
  if (!data) return <Skeleton active title={false} paragraph={{ rows: 6 }} />;
  if (data.length === 0) return <Empty art="packages">Bu bilgisayardan henüz yazılım listesi gelmedi.</Empty>;

  const publishers = [...new Set(data.map((s) => s.publisher).filter((p): p is string => !!p))].sort(byName);
  const visible = data.filter(
    (s) => (!publisher || s.publisher === publisher) && (matches(s.softwareName, search) || matches(s.publisher, search)),
  );

  return (
    <>
      <div className="software-filters">
      <Input
        allowClear
        placeholder={`${data.length} yazılım içinde ara`}
        aria-label="Yazılım ara"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {publishers.length > 1 && (
        <Select
          allowClear
          showSearch
          placeholder="Yayıncı"
          aria-label="Yayıncıya göre süz"
          value={publisher}
          onChange={setPublisher}
          options={publishers.map((p) => ({ value: p, label: p }))}
        />
      )}
      </div>
      <ul className="software-list">
        {visible.map((s) => (
          <li key={s.id}>
            <SoftwareIcon name={s.softwareName} size={32} />
            <span>
              {s.softwareName}
              {s.publisher && <small>{s.publisher}</small>}
            </span>
            <span className="mono">{s.version}</span>
          </li>
        ))}
      </ul>
      {visible.length === 0 && <Empty>Aramayla eşleşen yazılım yok.</Empty>}
    </>
  );
};
