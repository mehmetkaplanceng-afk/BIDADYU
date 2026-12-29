import React, { useState } from 'react';
import { Button, Dropdown, Popconfirm, Steps } from 'antd';
import { CheckOutlined, DeleteOutlined, DesktopOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { useIsMobile } from '../../hooks/useIsMobile';
import { usePermissions } from '../../hooks/usePermissions';
import { formatDateTime, timeAgo } from '../../lib/format';
import { TICKET_STATUSES, ticketHost, ticketKind } from '../../lib/tickets';
import type { Ticket } from '../../services/types';
import { ComputerStatus } from '../Status';
import { TicketDetails } from './TicketDetails';
import { SidePanel } from '../ui/SidePanel';

export const TicketPanel: React.FC<{ ticket: Ticket | undefined; onClose: () => void }> = ({ ticket, onClose }) => {
  const { tickets, computers } = useData();
  const { canOperate } = usePermissions();
  const mobile = useIsMobile();
  const [busy, setBusy] = useState(false);
  const computer = ticket && computers.data?.find((c) => c.id.toLowerCase() === ticket.entityId?.toLowerCase());
  const step = TICKET_STATUSES.findIndex((s) => s.value === ticket?.status);

  const move = async (status: Ticket['status']) => {
    setBusy(true);
    await tickets.setStatus(ticket!, status);
    setBusy(false);
  };

  return (
    <SidePanel
      open={!!ticket}
      onClose={onClose}
      title={ticket && ticketKind(ticket)}
      footer={
        ticket &&
        canOperate && (
          <div className="panel-footer">
            <Popconfirm
              title="Talep silinsin mi?"
              okText="Sil"
              okButtonProps={{ danger: true }}
              cancelText="Vazgeç"
              onConfirm={async () => {
                if (await tickets.remove(ticket)) onClose();
              }}
            >
              <Button danger icon={<DeleteOutlined />}>Sil</Button>
            </Popconfirm>
            <Dropdown
              trigger={['click']}
              menu={{
                items: TICKET_STATUSES.filter((s) => s.value !== ticket.status).map((s) => ({ key: s.value, label: s.label, onClick: () => move(s.value) })),
              }}
            >
              <Button disabled={busy}>Durumu değiştir</Button>
            </Dropdown>
            {ticket.status === 'Pending' && (
              <Button type="primary" loading={busy} onClick={() => move('InProgress')}>İlgileniyorum</Button>
            )}
            {ticket.status === 'InProgress' && (
              <Button type="primary" icon={<CheckOutlined />} loading={busy} onClick={() => move('Completed')}>Tamamlandı</Button>
            )}
          </div>
        )
      }
    >
      {ticket && (
        <>
          <Steps
            size="small"
            responsive={false}
            titlePlacement={mobile ? 'vertical' : 'horizontal'}
            className="ticket-steps"
            current={ticket.status === 'Completed' ? 3 : step}
            items={TICKET_STATUSES.map((s) => ({ title: s.label }))}
          />
          <p className="ticket-message">{ticket.message}</p>
          <dl className="facts">
            <dt>Geldiği zaman</dt>
            <dd>{formatDateTime(ticket.createdAt)} ({timeAgo(ticket.createdAt)})</dd>
            <dt>{ticket.entityId ? 'Bilgisayar' : 'Bildiren'}</dt>
            <dd>{ticketHost(ticket, computers.data ?? []) ?? 'Belirtilmedi'}{ticket.entityId && computers.data && !computer && <small>Kaydı silinmiş</small>}</dd>
            {computer && (
              <>
                <dt>Bağlantı</dt>
                <dd><ComputerStatus status={computer.status} /></dd>
                <dt>IP adresi</dt>
                <dd className="mono">{computer.ipAddress ?? '—'}</dd>
              </>
            )}
          </dl>
          {computer && (
            <Button className="ticket-computer" icon={<DesktopOutlined />} href={`#bilgisayarlar?ac=${computer.id}`}>Bilgisayarı aç</Button>
          )}
          <TicketDetails key={ticket.id} ticket={ticket} />
        </>
      )}
    </SidePanel>
  );
};
