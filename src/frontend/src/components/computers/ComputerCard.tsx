import React from 'react';
import { Button, Checkbox, Dropdown, type MenuProps } from 'antd';
import { MoreOutlined, StarFilled } from '@ant-design/icons';
import type { Activity, LatestTarget } from '../../lib/deployments';
import { formatOs, plainText, timeAgo } from '../../lib/format';
import { installHint } from '../../lib/installErrors';
import type { Computer } from '../../services/types';
import { ApproveButton } from '../ApproveButton';
import { ComputerStatus, Status } from '../Status';
import { ComputerArt } from '../visuals/ComputerArt';

interface Props {
  computer: Computer;
  activity: Activity;
  latest?: LatestTarget;
  change?: 'new' | 'changed';
  favorite: boolean;
  selected: boolean;
  onSelect?: (selected: boolean) => void;
  onOpen: () => void;
  onDone: () => Promise<void>;
  menu: MenuProps;
}

const WorkStatus: React.FC<{ activity: Activity; latest?: LatestTarget }> = ({ activity, latest }) => {
  if (!latest) return null;
  const name = `${latest.job.softwareName} ${latest.job.version}`;
  if (activity === 'downloading') return <Status tone="busy">{name} indiriliyor</Status>;
  if (activity === 'installing') return <Status tone="busy">{name} kuruluyor</Status>;
  if (activity !== 'error') return null;
  const text = plainText(latest.target.message);
  return <a className="device-error" href={`#dagitimlar?takip=${latest.job.id}`}>{name} kurulamadı. {installHint(text) ?? 'Ayrıntıya bakın.'}</a>;
};

export const ComputerCard: React.FC<Props> = ({ computer: c, activity, latest, change, favorite, selected, onSelect, onOpen, onDone, menu }) => (
  <Dropdown menu={menu} trigger={['contextMenu']}>
    <article className="device" data-state={activity} data-change={change} data-selected={selected || undefined}>
      <div className="device-top">
        {onSelect && <Checkbox checked={selected} aria-label={`${c.hostname} seç`} onChange={(e) => onSelect(e.target.checked)} />}
        {favorite && <StarFilled className="star" aria-label="Favori" />}
        <Dropdown menu={menu} trigger={['click']}>
          <Button type="text" size="small" aria-label={`${c.hostname} işlemleri`} icon={<MoreOutlined />} />
        </Dropdown>
      </div>
      <button type="button" className="device-open" onClick={onOpen}>
        <ComputerArt state={activity} size={132} decorative />
        <strong>{c.hostname}</strong>
      </button>
      <ComputerStatus status={c.status} />
      <WorkStatus activity={activity} latest={latest} />
      <dl>
        <dt>IP</dt>
        <dd className="mono">{c.ipAddress ?? '—'}</dd>
        <dt>Sistem</dt>
        <dd>{formatOs(c.osVersion)}</dd>
        <dt>Görülme</dt>
        <dd>{c.lastSeen ? timeAgo(c.lastSeen) : 'Henüz yok'}</dd>
      </dl>
      <ApproveButton computer={c} onDone={onDone} />
    </article>
  </Dropdown>
);
