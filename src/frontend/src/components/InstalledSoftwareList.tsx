import React, { useState } from 'react';
import { Input, Spin } from 'antd';
import { useResource } from '../hooks/useResource';
import type { InstalledSoftware } from '../services/types';
import { matches } from '../lib/format';
import { LoadError } from './Page';

export const InstalledSoftwareList: React.FC<{ computerId: string }> = ({ computerId }) => {
  const { data, failed } = useResource<InstalledSoftware[]>(`/Computers/${computerId}/software`);
  const [search, setSearch] = useState('');

  if (failed && !data) return <LoadError />;
  if (!data) return <Spin />;
  if (data.length === 0) return <p className="empty">Bu bilgisayardan henüz yazılım listesi gelmedi.</p>;

  const visible = data.filter((s) => matches(s.softwareName, search) || matches(s.publisher, search));

  return (
    <>
      <Input
        allowClear
        placeholder={`${data.length} yazılım içinde ara`}
        aria-label="Yazılım ara"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <ul className="software-list">
        {visible.map((s) => (
          <li key={s.id}>
            <span>
              {s.softwareName}
              {s.publisher && <small>{s.publisher}</small>}
            </span>
            <span className="num">{s.version}</span>
          </li>
        ))}
      </ul>
      {visible.length === 0 && <p className="empty">Aramayla eşleşen yazılım yok.</p>}
    </>
  );
};
