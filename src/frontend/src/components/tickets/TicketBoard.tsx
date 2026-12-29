import React, { useState } from 'react';
import { Button, Dropdown } from 'antd';
import { AppstoreAddOutlined, MoreOutlined, ToolOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { usePermissions } from '../../hooks/usePermissions';
import { formatDateTime, timeAgo } from '../../lib/format';
import { TICKET_STATUSES, ticketHost, ticketKind } from '../../lib/tickets';
import { PriorityTag } from '../Status';
import type { Ticket } from '../../services/types';

const COLUMN_LIMIT = 40;

interface Props {
  items: Ticket[];
  changes: ReadonlyMap<string, 'new' | 'changed'>;
  /** Süzgeç yokken sunucunun kesin toplamları gösterilir */
  counts: Record<Ticket['status'], number> | null;
  onOpen: (id: string) => void;
}

export const TicketBoard: React.FC<Props> = ({ items, changes, counts, onOpen }) => {
  const { tickets, computers } = useData();
  const { canOperate } = usePermissions();
  const [dragged, setDragged] = useState<Ticket | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [limits, setLimits] = useState<Record<string, number>>({});

  return (
    <div className="board">
      {TICKET_STATUSES.map((column) => {
        const cards = items.filter((t) => t.status === column.value);
        const limit = limits[column.value] ?? COLUMN_LIMIT;
        return (
          <section
            key={column.value}
            className={`board-column board-${column.value}`}
            data-over={(over === column.value && dragged?.status !== column.value) || undefined}
            aria-label={column.label}
            onDragOver={(e) => {
              if (!dragged) return;
              e.preventDefault();
              setOver(column.value);
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              if (dragged && dragged.status !== column.value) void tickets.setStatus(dragged, column.value);
              setDragged(null);
              setOver(null);
            }}
          >
            <h2>{column.label} <span className="num">{counts?.[column.value] ?? cards.length}</span></h2>
            <div className="board-cards">
              {cards.slice(0, limit).map((t) => (
                <article
                  key={t.id}
                  className="ticket"
                  data-change={changes.get(t.id)}
                  data-dragged={dragged?.id === t.id || undefined}
                  draggable={canOperate}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', t.id);
                    setDragged(t);
                  }}
                  onDragEnd={() => {
                    setDragged(null);
                    setOver(null);
                  }}
                >
                  <button type="button" className="ticket-open" onClick={() => onOpen(t.id)}>
                    <span className="ticket-kind">
                      {t.type === 'Info' ? <AppstoreAddOutlined /> : <ToolOutlined />} {ticketKind(t)} <PriorityTag ticket={t} />
                    </span>
                    <strong>{t.message}</strong>
                    <span className="ticket-meta">
                      {[ticketHost(t, computers.data ?? []), t.assignedTo].filter(Boolean).join(', ')}
                      <time title={formatDateTime(t.createdAt)}>{timeAgo(t.createdAt)}</time>
                    </span>
                  </button>
                  {canOperate && (
                    <Dropdown
                      trigger={['click']}
                      menu={{
                        items: TICKET_STATUSES.filter((s) => s.value !== t.status).map((s) => ({
                          key: s.value,
                          label: `"${s.label}" sütununa taşı`,
                          onClick: () => void tickets.setStatus(t, s.value),
                        })),
                      }}
                    >
                      <Button type="text" size="small" aria-label="Talebi taşı" icon={<MoreOutlined />} />
                    </Dropdown>
                  )}
                </article>
              ))}
              {cards.length === 0 && <p className="board-none">Talep yok</p>}
              {cards.length > limit && (
                <Button block type="text" onClick={() => setLimits({ ...limits, [column.value]: limit + COLUMN_LIMIT })}>
                  Daha fazla göster ({cards.length - limit})
                </Button>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
