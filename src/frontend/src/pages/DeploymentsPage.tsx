import React from 'react';
import { Button, Input, Segmented, Table } from 'antd';
import { SearchOutlined, SendOutlined } from '@ant-design/icons';
import { JobStatus } from '../components/deployments/JobStatus';
import { Tracking } from '../components/deployments/Tracking';
import { Wizard } from '../components/deployments/Wizard';
import { Empty, Loading, Page } from '../components/Page';
import { JobProgress, SoftwareIcon } from '../components/ui/bits';
import { useData } from '../hooks/useData';
import { setRouteParams, useRoute } from '../hooks/useHash';
import { useRecentChanges } from '../hooks/useRecentChanges';
import { jobSummary } from '../lib/deployments';
import { formatDateTime, matches, timeAgo } from '../lib/format';
import { usePreferences } from '../lib/preferences';
import type { Deployment } from '../services/types';

const FILTERS: Record<string, [string, (d: Deployment) => boolean]> = {
  '': ['Tümü', () => true],
  suren: ['Bitmeyen', (d) => !jobSummary(d).done],
  hatali: ['Hatalı', (d) => jobSummary(d).failed > 0],
};

const List: React.FC = () => {
  const { deployments } = useData();
  const { data, failed, updatedAt, reload } = deployments;
  const { density } = usePreferences();
  const { params } = useRoute();
  const search = params.get('ara') ?? '';
  const filter = FILTERS[params.get('durum') ?? ''] ? (params.get('durum') ?? '') : '';
  const changes = useRecentChanges(data, (d) => d.id, (d) => `${d.successCount}/${d.failedCount}`);
  const all = data ?? [];
  const visible = all.filter((d) => FILTERS[filter][1](d) && (matches(d.softwareName, search) || matches(d.jobNumber, search)));
  const start = <Button type="primary" icon={<SendOutlined />} href="#dagitimlar?yeni=1">Yeni dağıtım</Button>;

  return (
    <Page
      title="Dağıtımlar"
      description="Bilgisayarlara gönderilen kurulumlar ve sonuçları"
      failed={failed}
      updatedAt={updatedAt}
      onRetry={reload}
      actions={start}
    >
      {all.length > 0 && (
        <div className="toolbar">
          <Input
            allowClear
            className="toolbar-search"
            prefix={<SearchOutlined />}
            placeholder="Program veya iş numarası ara"
            aria-label="Dağıtım ara"
            value={search}
            onChange={(e) => setRouteParams({ ara: e.target.value || null })}
          />
          <Segmented
            aria-label="Duruma göre süz"
            value={filter}
            onChange={(value) => setRouteParams({ durum: value || null })}
            options={Object.entries(FILTERS).map(([value, [label, test]]) => ({ value, label: `${label} (${all.filter(test).length})` }))}
          />
        </div>
      )}
      {!data && !failed && <Loading />}
      {data && visible.length === 0 && (
        <div className="card">
          {all.length === 0 ? <Empty art="deployments" action={start}>Henüz dağıtım yapılmadı.</Empty> : <Empty>Bu süzgeçle eşleşen dağıtım yok.</Empty>}
        </div>
      )}
      {visible.length > 0 && (
        <Table<Deployment>
          className="card-table"
          scroll={{ x: 900 }}
          size={density === 'compact' ? 'small' : 'middle'}
          rowKey="id"
          sticky
          dataSource={visible}
          rowClassName={(d) => (changes.has(d.id) ? `row-${changes.get(d.id)}` : '')}
          pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
          columns={[
            {
              title: 'Program',
              render: (_, d) => (
                <a className="device-name cell-main" href={`#dagitimlar?takip=${d.id}`}>
                  <SoftwareIcon name={d.softwareName} size={34} />
                  <span>
                    {d.softwareName} {d.version}
                    <span className="cell-sub mono">{d.jobNumber}</span>
                  </span>
                </a>
              ),
            },
            { title: 'İşlem', width: 110, render: (_, d) => (d.action === 'CopyOnly' ? 'Kopyalama' : 'Kurulum') },
            {
              title: 'İlerleme',
              width: 220,
              render: (_, d) => {
                const s = jobSummary(d);
                return (
                  <span className="rows-progress">
                    <JobProgress {...s} label={`${s.success} başarılı, ${s.failed} başarısız, ${s.total - s.finished} bekleyen`} />
                    <small className="num">{s.finished} / {s.total}</small>
                  </span>
                );
              },
            },
            { title: 'Durum', width: 190, render: (_, d) => <JobStatus job={d} /> },
            { title: 'Başlatıldı', width: 140, render: (_, d) => <span title={formatDateTime(d.createdAt)}>{timeAgo(d.createdAt)}</span> },
          ]}
        />
      )}
    </Page>
  );
};

export const DeploymentsPage: React.FC = () => {
  const { params } = useRoute();
  // "ac" eski bağlantılarda kullanılıyordu
  const jobId = params.get('takip') ?? params.get('ac');
  if (jobId) return <Tracking key={jobId} jobId={jobId} />;
  return params.has('yeni') || params.has('paket') ? <Wizard /> : <List />;
};
