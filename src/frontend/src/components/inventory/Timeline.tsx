import React from 'react';
import { formatDateTime, timeAgo } from '../../lib/format';

export interface TimelineItem {
  id: string;
  text: string;
  userName: string;
  createdAt: string;
  /** Kendiliğinden eklenen satır; personelin yazdığından silik görünür */
  quiet?: boolean;
  label?: string;
}

export const Timeline: React.FC<{ items: TimelineItem[] }> = ({ items }) => (
  <ol className="timeline">
    {items.map((i) => (
      <li key={i.id} data-quiet={i.quiet || undefined}>
        {i.label && <strong>{i.label}</strong>}
        <p>{i.text}</p>
        <small title={formatDateTime(i.createdAt)}>{[i.userName, timeAgo(i.createdAt)].filter(Boolean).join(', ')}</small>
      </li>
    ))}
  </ol>
);
