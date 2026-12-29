import React from 'react';

import {
  CheckCircleFilled,
  ClockCircleFilled,
  CloseCircleFilled,
  MinusCircleFilled,
  SyncOutlined,
} from '@ant-design/icons';
import { assetStatusOf } from '../lib/inventory';
import { PRIORITIES } from '../lib/tickets';
import type { DeploymentTarget, Ticket } from '../services/types';

export type Tone = 'ok' | 'wait' | 'bad' | 'busy' | 'idle';

const ICONS: Record<Tone, React.ReactNode> = {
  ok: <CheckCircleFilled />,
  wait: <ClockCircleFilled />,
  bad: <CloseCircleFilled />,
  busy: <SyncOutlined className="turning" />,
  idle: <MinusCircleFilled />,
};

/** Renk tek başına bilgi taşımaz: her durumun simgesi ve metni de var. */
export const Status: React.FC<{ tone: Tone; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`status status-${tone}`}>{ICONS[tone]}{children}</span>
);

const COMPUTER: Record<string, [Tone, string]> = {
  Online: ['ok', 'Çevrimiçi'],
  Pending: ['wait', 'Onay bekliyor'],
  Offline: ['idle', 'Çevrimdışı'],
};

export const ComputerStatus: React.FC<{ status: string }> = ({ status }) => {
  const [tone, label] = COMPUTER[status] ?? ['idle', status];
  return <Status tone={tone}>{label}</Status>;
};

const TICKET: Record<string, [Tone, string]> = {
  Pending: ['wait', 'Bekliyor'],
  InProgress: ['busy', 'İlgileniliyor'],
  Completed: ['ok', 'Tamamlandı'],
};

export const TicketStatus: React.FC<{ status: string }> = ({ status }) => {
  const [tone, label] = TICKET[status] ?? ['idle', status];
  return <Status tone={tone}>{label}</Status>;
};

/** Normal öncelik yazılmaz; liste kalabalıklaşmasın */
export const PriorityTag: React.FC<{ ticket: Ticket }> = ({ ticket }) =>
  ticket.priority === 'Normal' ? null : (
    <span className={`priority priority-${ticket.priority}`}>{PRIORITIES.find((p) => p.value === ticket.priority)?.label}</span>
  );

export const AssetStatus: React.FC<{ status: string }> = ({ status }) => {
  const { tone, label } = assetStatusOf(status);
  return <Status tone={tone}>{label}</Status>;
};

interface TargetProps {
  target: DeploymentTarget;
  /** Bilgisayar listesindeki güncel bağlantı durumu */
  online: boolean;
  copyOnly: boolean;
}

export const TargetStatus: React.FC<TargetProps> = ({ target, online, copyOnly }) => {
  switch (target.status) {
    case 'Success':
      return <Status tone="ok">Tamamlandı</Status>;
    case 'Failed':
      return <Status tone="bad">Başarısız</Status>;
    case 'Timeout':
      return <Status tone="bad">Zaman aşımı</Status>;
    case 'Cancelled':
    case 'Skipped':
      return <Status tone="idle">Yapılmadı</Status>;
    case 'Downloading':
      return online ? <Status tone="busy">{copyOnly ? 'İndirilip kopyalanıyor' : 'İndiriliyor'}</Status> : <Status tone="idle">İndirirken bağlantı kesildi</Status>;
    case 'Installing':
      return online ? <Status tone="busy">Kuruluyor</Status> : <Status tone="idle">Kurarken bağlantı kesildi</Status>;
    default:
      return online ? <Status tone="wait">Sırada</Status> : <Status tone="idle">Bağlanması bekleniyor</Status>;
  }
};
