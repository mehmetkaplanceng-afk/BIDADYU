import React, { useMemo, useState } from 'react';
import { Button, Popconfirm, Segmented, Table, message } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { useRecentChanges } from '../../hooks/useRecentChanges';
import { isActive, isFinished, jobSummary, type Activity } from '../../lib/deployments';
import { byName, formatDateTime, plainText } from '../../lib/format';
import { installHint } from '../../lib/installErrors';
import api, { errorText } from '../../services/api';
import type { DeploymentTarget } from '../../services/types';
import { Empty, Loading, Page } from '../Page';
import { TargetStatus } from '../Status';
import { Counter } from '../ui/Counter';
import { JobProgress } from '../ui/bits';
import { DeviceMap, type MapNode } from '../visuals/DeviceMap';
import { deployTo } from '../computers/deployTo';
import { JobStatus } from './JobStatus';

const FILTERS: Record<string, (t: DeploymentTarget) => boolean> = {
  all: () => true,
  active: isActive,
  waiting: (t) => !isActive(t) && !isFinished(t),
  failed: (t) => isFinished(t) && t.status !== 'Success',
  success: (t) => t.status === 'Success',
};

export const Tracking: React.FC<{ jobId: string }> = ({ jobId }) => {
  const { deployments, computers } = useData();
  const [filter, setFilter] = useState('all');
  const job = deployments.data?.find((d) => d.id === jobId);
  const targets = useMemo(() => (job ? [...job.targetComputers].sort((a, b) => byName(a.hostname, b.hostname)) : null), [job]);
  const changes = useRecentChanges(targets, (t) => t.computerId, (t) => t.status);
  // Çevrimiçi bilgisi bütün ekranlarda aynı kaynaktan gelir
  const online = useMemo(() => new Set((computers.data ?? []).filter((c) => c.status === 'Online').map((c) => c.id)), [computers.data]);

  const nodes: MapNode[] = useMemo(() => {
    const stateOf = (t: DeploymentTarget): [Activity, string] => {
      if (t.status === 'Success') return ['success', 'tamamlandı'];
      if (isFinished(t)) return ['error', 'başarısız'];
      if (!online.has(t.computerId)) return ['offline', 'bağlanması bekleniyor'];
      if (t.status === 'Downloading') return ['downloading', 'indiriliyor'];
      if (t.status === 'Installing') return ['installing', 'kuruluyor'];
      return ['online', 'sırada'];
    };
    return (targets ?? []).map((t) => {
      const [state, detail] = stateOf(t);
      return { id: t.computerId, label: t.hostname, state, detail };
    });
  }, [targets, online]);

  if (!job) {
    return (
      <Page title="Dağıtım takibi" failed={deployments.failed} onRetry={deployments.reload}>
        {deployments.data ? (
          <div className="card"><Empty art="deployments" action={<Button href="#dagitimlar">Dağıtımlara dön</Button>}>Bu dağıtım bulunamadı. Silinmiş olabilir.</Empty></div>
        ) : (
          !deployments.failed && <Loading />
        )}
      </Page>
    );
  }

  const s = jobSummary(job);
  const copyOnly = job.action === 'CopyOnly';
  const failedIds = targets!.filter(FILTERS.failed).map((t) => t.computerId);
  const visible = targets!.filter(FILTERS[filter]);

  const remove = async () => {
    try {
      await api.delete(`/Deployments/${job.id}`);
      message.success('Dağıtım silindi.');
      window.location.replace('#dagitimlar');
      await deployments.reload();
    } catch (err) {
      message.error(errorText(err, 'Dağıtım silinemedi.'));
    }
  };

  return (
    <Page
      title={`${job.softwareName} ${job.version}`}
      description={<>{copyOnly ? 'Dosya kopyalama' : 'Sessiz kurulum'}, {formatDateTime(job.createdAt)}, <span className="mono">{job.jobNumber}</span></>}
      failed={deployments.failed}
      updatedAt={deployments.updatedAt}
      onRetry={deployments.reload}
      actions={
        <>
          <Button icon={<ArrowLeftOutlined />} href="#dagitimlar">Dağıtımlar</Button>
          {failedIds.length > 0 && <Button onClick={() => deployTo(failedIds)}>Başarısızları yeniden dene</Button>}
          <Popconfirm
            title="Dağıtım silinsin mi?"
            description="Henüz başlamamış bilgisayarlarda iptal edilir, sonuç kayıtları silinir."
            okText="Sil"
            okButtonProps={{ danger: true }}
            cancelText="Vazgeç"
            onConfirm={remove}
          >
            <Button danger>Sil</Button>
          </Popconfirm>
        </>
      }
    >
      <section className="card track">
        <div className="track-head">
          <JobStatus job={job} />
          <span className="num">%{s.completion} tamamlandı{s.successRate !== null && `, bitenlerin %${s.successRate}'i başarılı`}</span>
        </div>
        <JobProgress {...s} label={`${s.total} bilgisayarın ${s.finished} tanesi bitti`} />
        <dl className="track-figures">
          <div><dt>Toplam</dt><dd><Counter value={s.total} /></dd></div>
          <div className="ok-text"><dt>Başarılı</dt><dd><Counter value={s.success} /></dd></div>
          <div className="bad-text"><dt>Başarısız</dt><dd><Counter value={s.failed} /></dd></div>
          <div className="busy-text"><dt>Süren</dt><dd><Counter value={s.active} /></dd></div>
          <div><dt>Bekleyen</dt><dd><Counter value={s.waiting} /></dd></div>
        </dl>
      </section>

      {nodes.length > 0 && (
        <div className="card map-card">
          <DeviceMap
            height={nodes.length > 12 ? 520 : 400}
            groups={nodes.length <= 24
              ? [{ key: 'all', label: 'Bilgisayarlar', nodes }]
              : [
                  { key: 'active', label: 'Süren', nodes: nodes.filter((n) => n.state === 'downloading' || n.state === 'installing') },
                  { key: 'failed', label: 'Başarısız', nodes: nodes.filter((n) => n.state === 'error') },
                  { key: 'waiting', label: 'Bekleyen', nodes: nodes.filter((n) => n.state === 'online' || n.state === 'offline') },
                  { key: 'success', label: 'Tamamlanan', nodes: nodes.filter((n) => n.state === 'success') },
                ]}
            onSelect={(id) => { window.location.hash = `bilgisayarlar?ac=${id}`; }}
            onOpenGroup={setFilter}
          />
        </div>
      )}

      <div className="toolbar">
        <Segmented
          aria-label="Duruma göre süz"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Tümü (${s.total})` },
            { value: 'active', label: `Süren (${s.active})` },
            { value: 'waiting', label: `Bekleyen (${s.waiting})` },
            { value: 'failed', label: `Başarısız (${s.failed})` },
            { value: 'success', label: `Başarılı (${s.success})` },
          ]}
        />
      </div>
      <Table<DeploymentTarget>
        className="card-table"
        scroll={{ x: 760 }}
        size="middle"
        rowKey="computerId"
        dataSource={visible}
        locale={{ emptyText: <Empty>Bu durumda bilgisayar yok.</Empty> }}
        rowClassName={(t) => (changes.has(t.computerId) ? 'row-changed' : '')}
        pagination={{ pageSize: 25, hideOnSinglePage: true, showSizeChanger: false }}
        columns={[
          {
            title: 'Bilgisayar',
            render: (_, t) => (
              <a className="cell-main" href={`#bilgisayarlar?ac=${t.computerId}`}>
                {t.hostname}
                <span className="cell-sub mono">{t.ipAddress ?? '—'}</span>
              </a>
            ),
          },
          { title: 'Durum', render: (_, t) => <TargetStatus target={t} online={online.has(t.computerId)} copyOnly={copyOnly} /> },
          {
            title: 'Ayrıntı',
            render: (_, t) => {
              const text = plainText(t.message);
              const hint = t.status === 'Failed' ? installHint(text) : null;
              return (
                <span className="wrap">
                  {hint ?? (text || '—')}
                  {hint && <span className="cell-sub">{text}</span>}
                </span>
              );
            },
          },
          { title: 'Bitiş', width: 180, render: (_, t) => (t.completedAt ? formatDateTime(t.completedAt) : '—') },
        ]}
      />
    </Page>
  );
};
