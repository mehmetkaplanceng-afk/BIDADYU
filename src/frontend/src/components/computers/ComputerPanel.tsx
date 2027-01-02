import React, { useEffect, useState } from 'react';
import { Button, Popconfirm, Tabs, Tooltip } from 'antd';
import { DeleteOutlined, DownOutlined, EyeOutlined, PlusOutlined, SendOutlined, StarFilled, StarOutlined, UpOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { usePermissions } from '../../hooks/usePermissions';
import { activityOf, latestTargets } from '../../lib/deployments';
import { formatDateTime, formatOs, plainText, timeAgo } from '../../lib/format';
import { installHint } from '../../lib/installErrors';
import { toggleFavorite, usePreferences } from '../../lib/preferences';
import { addRecent } from '../../lib/recent';
import type { Computer } from '../../services/types';
import { ApproveButton } from '../ApproveButton';
import { InstalledSoftwareList } from '../InstalledSoftwareList';
import { Empty } from '../Page';
import { AssetStatus, ComputerStatus, TargetStatus, TicketStatus } from '../Status';
import { SidePanel } from '../ui/SidePanel';
import { CopyText } from '../ui/bits';
import { ComputerArt } from '../visuals/ComputerArt';
import { deployTo } from './deployTo';
import { ScreenViewer } from './ScreenViewer';

const Facts: React.FC<{ computer: Computer }> = ({ computer: c }) => (
  <dl className="facts">
    <dt>Bilgisayar adı</dt>
    <dd><CopyText value={c.hostname} /></dd>
    <dt>IP adresi</dt>
    <dd><CopyText value={c.ipAddress} /></dd>
    <dt>MAC adresi</dt>
    <dd><CopyText value={c.macAddress} /></dd>
    <dt>İşletim sistemi</dt>
    <dd>{formatOs(c.osVersion)}{c.osVersion && <small className="mono">{c.osVersion}</small>}</dd>
    {(c.manufacturer || c.model) && (<><dt>Marka ve model</dt><dd>{[c.manufacturer, c.model].filter(Boolean).join(' ')}</dd></>)}
    {c.serialNumber && (<><dt>Seri no</dt><dd><CopyText value={c.serialNumber} /></dd></>)}
    {c.cpuInfo && (<><dt>İşlemci</dt><dd>{c.cpuInfo}</dd></>)}
    {c.ramGb && (<><dt>Bellek</dt><dd>{c.ramGb} GB</dd></>)}
    {c.diskInfo && (<><dt>Disk</dt><dd className="pre-line">{c.diskInfo}</dd></>)}
    {c.printers && (<><dt>Yazıcılar</dt><dd className="pre-line">{c.printers}</dd></>)}
    <dt>Agent sürümü</dt>
    <dd className="mono">{c.agentVersion ?? 'Agent kurulu değil'}</dd>
    {c.canInstall !== null && (
      <>
        <dt>Program kurma</dt>
        <dd>{c.canInstall ? 'Yönetici yetkisiyle kurabilir' : 'Yönetici izni isteyen programlar kurulamaz'}{!c.canInstall && <small>Bilgisayarda agent simgesine sağ tıklayıp program kurma hizmetini kurun.</small>}</dd>
      </>
    )}
    <dt>Onay</dt>
    <dd>{c.isApproved ? 'Onaylandı' : 'Onaylanmadı'}</dd>
    <dt>Son bağlantı</dt>
    <dd>{c.lastSeen ? `${formatDateTime(c.lastSeen)} (${timeAgo(c.lastSeen)})` : 'Henüz bağlanmadı'}</dd>
  </dl>
);

const History: React.FC<{ computer: Computer }> = ({ computer }) => {
  const { deployments } = useData();
  const rows = (deployments.data ?? []).flatMap((job) =>
    job.targetComputers.filter((t) => t.computerId === computer.id).map((target) => ({ job, target })),
  );
  if (rows.length === 0) return <Empty art="deployments">Bu bilgisayara henüz program gönderilmedi.</Empty>;
  return (
    <ul className="rows">
      {rows.map(({ job, target }) => {
        const text = plainText(target.message);
        const hint = target.status === 'Failed' ? installHint(text) : null;
        return (
          <li key={job.id}>
            <a href={`#dagitimlar?takip=${job.id}`}>
              {job.softwareName} {job.version}
              <small>{formatDateTime(target.completedAt ?? job.createdAt)}</small>
              {target.status === 'Failed' && <small className="bad-text">{hint ?? text}</small>}
            </a>
            <TargetStatus target={target} online={computer.status === 'Online'} copyOnly={job.action === 'CopyOnly'} />
          </li>
        );
      })}
    </ul>
  );
};

const Tickets: React.FC<{ computer: Computer }> = ({ computer }) => {
  const { tickets } = useData();
  const rows = (tickets.all ?? []).filter((t) => t.entityId?.toLowerCase() === computer.id.toLowerCase());
  return (
    <>
      {rows.length === 0 && <Empty art="tickets">Bu bilgisayardan talep gelmedi.</Empty>}
      <ul className="rows">
        {rows.map((t) => (
          <li key={t.id}>
            <a href={`#talepler?ac=${t.id}`}>
              {t.message}
              <small>{plainText(t.title)}, {formatDateTime(t.createdAt)}</small>
            </a>
            <TicketStatus status={t.status} />
          </li>
        ))}
      </ul>
      {tickets.remaining > 0 && (
        <Button type="link" onClick={tickets.loadMore}>Daha eski taleplere de bak</Button>
      )}
    </>
  );
};

const Assets: React.FC<{ computer: Computer }> = ({ computer }) => {
  const { assets } = useData();
  const { canOperate } = usePermissions();
  const rows = (assets.data ?? []).filter((a) => a.computerId === computer.id);
  const add = canOperate && <Button icon={<PlusOutlined />} href={`#envanter?yeni=1&bilgisayar=${computer.id}`}>Envantere ekle</Button>;
  if (rows.length === 0) return <Empty art="packages" action={add}>Bu bilgisayara bağlı demirbaş kaydı yok.</Empty>;
  return (
    <>
      <ul className="rows">
        {rows.map((a) => (
          <li key={a.id}>
            <a href={`#envanter?ac=${a.id}`}>{a.name}<small>{[a.tag, a.assignedTo].filter(Boolean).join(', ')}</small></a>
            <AssetStatus status={a.status} />
          </li>
        ))}
      </ul>
      {add}
    </>
  );
};

interface Props {
  computer: Computer | undefined;
  /** Listedeki sıra; önceki ve sonraki düğmeleri buna göre gezer */
  siblings: Computer[];
  onOpen: (id: string) => void;
  onClose: () => void;
  onDelete: (ids: string[]) => Promise<void>;
}

export const ComputerPanel: React.FC<Props> = ({ computer, siblings, onOpen, onClose, onDelete }) => {
  const { computers, deployments } = useData();
  const { canOperate } = usePermissions();
  const { favorites } = usePreferences();
  const [viewing, setViewing] = useState(false);
  const index = siblings.findIndex((c) => c.id === computer?.id);
  const latest = computer && latestTargets(deployments.data ?? []).get(computer.id);
  const favorite = !!computer && favorites.includes(computer.id);
  const id = computer?.id;
  const hostname = computer?.hostname;

  useEffect(() => {
    if (id && hostname) addRecent({ title: hostname, href: `#bilgisayarlar?ac=${id}` });
  }, [id, hostname]);

  return (
    <SidePanel
      open={!!computer}
      onClose={onClose}
      width={600}
      expandable
      title={hostname}
      extra={
        computer && (
          <>
            <Tooltip title={favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}>
              <Button
                type="text"
                aria-label={favorite ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                aria-pressed={favorite}
                icon={favorite ? <StarFilled className="star" /> : <StarOutlined />}
                onClick={() => toggleFavorite(computer.id)}
              />
            </Tooltip>
            <Button type="text" aria-label="Önceki bilgisayar" title="Önceki bilgisayar" icon={<UpOutlined />} disabled={index <= 0} onClick={() => onOpen(siblings[index - 1].id)} />
            <Button type="text" aria-label="Sonraki bilgisayar" title="Sonraki bilgisayar" icon={<DownOutlined />} disabled={index < 0 || index >= siblings.length - 1} onClick={() => onOpen(siblings[index + 1].id)} />
          </>
        )
      }
      footer={
        computer &&
        canOperate && (
          <div className="panel-footer">
            <Popconfirm
              title={`${computer.hostname} silinsin mi?`}
              description="Kaydı ve yazılım listesi silinir. Agent çalışıyorsa yeniden onaya düşer."
              okText="Sil"
              okButtonProps={{ danger: true }}
              cancelText="Vazgeç"
              onConfirm={() => onDelete([computer.id])}
            >
              <Button danger icon={<DeleteOutlined />}>Sil</Button>
            </Popconfirm>
            <ApproveButton computer={computer} onDone={computers.reload} />
            {computer.isApproved && (
              <Button type="primary" icon={<SendOutlined />} onClick={() => deployTo([computer.id])}>Program kur</Button>
            )}
          </div>
        )
      }
    >
      {computer && (
        <>
          {canOperate && (
            <ScreenViewer computerId={computer.id} hostname={computer.hostname} open={viewing} onClose={() => setViewing(false)} />
          )}
          <div className="device-hero">
            <ComputerArt state={activityOf(computer, latest)} size={150} />
            <div>
              <ComputerStatus status={computer.status} />
              <span className="cell-sub">
                {computer.lastSeen ? `Son görülme ${timeAgo(computer.lastSeen)}` : 'Henüz bağlanmadı'}
              </span>
              {latest && (
                <span className="cell-sub">
                  Son işlem: {latest.job.softwareName} {latest.job.version}
                </span>
              )}
              {canOperate && computer.isApproved && computer.status === 'Online' && (
                <Button className="watch-button" icon={<EyeOutlined />} onClick={() => setViewing(true)}>Ekranı izle</Button>
              )}
            </div>
          </div>
          <Tabs
            key={computer.id}
            items={[
              { key: 'genel', label: 'Genel bilgiler', children: <Facts computer={computer} /> },
              { key: 'yazilim', label: 'Yazılımlar', children: <InstalledSoftwareList computerId={computer.id} /> },
              ...(canOperate ? [{ key: 'dagitim', label: 'Dağıtımlar', children: <History computer={computer} /> }] : []),
              { key: 'demirbas', label: 'Demirbaş', children: <Assets computer={computer} /> },
              { key: 'talep', label: 'Talepler', children: <Tickets computer={computer} /> },
            ]}
          />
        </>
      )}
    </SidePanel>
  );
};
