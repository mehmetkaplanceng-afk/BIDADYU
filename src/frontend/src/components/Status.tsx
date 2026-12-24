import React from 'react';

export type Tone = 'ok' | 'wait' | 'bad' | 'busy' | 'idle';

export const Status: React.FC<{ tone: Tone; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`status status-${tone}`}>{children}</span>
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
