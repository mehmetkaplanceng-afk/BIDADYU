import React, { useEffect, useMemo } from 'react';
import { notification } from 'antd';
import { DataContext, useData, type AppData } from '../../hooks/useData';
import { useIsMobile } from '../../hooks/useIsMobile';
import { PermissionsContext } from '../../hooks/usePermissions';
import { useRecentChanges } from '../../hooks/useRecentChanges';
import { useResource } from '../../hooks/useResource';
import { useTickets } from '../../hooks/useTickets';
import { isActive } from '../../lib/deployments';
import { parseUtc, plainText } from '../../lib/format';
import { permissions } from '../../lib/permissions';
import { usePreferences } from '../../lib/preferences';
import type { Asset, Computer, Deployment, License, Package, Software, StockItem, Ticket } from '../../services/types';
import { DesktopShell } from './DesktopShell';
import { MobileShell } from './MobileShell';

const FRESH_MS = 10 * 60_000;

/** Panel açıkken gelen talepleri köşede bildirir. */
const TicketToasts: React.FC = () => {
  const { tickets } = useData();
  const { ticketToasts } = usePreferences();
  const changes = useRecentChanges<Ticket>(tickets.all, (t) => t.id, () => '');

  useEffect(() => {
    if (!ticketToasts) return;
    for (const ticket of tickets.all ?? []) {
      // "Daha fazla yükle" ile gelen eski talepler yeni sayılmaz
      if (changes.get(ticket.id) !== 'new' || Date.now() - parseUtc(ticket.createdAt).getTime() > FRESH_MS) continue;
      notification.info({
        key: ticket.id, // Aynı talep iki kez gösterilmez
        title: plainText(ticket.title),
        description: ticket.message.length > 140 ? `${ticket.message.slice(0, 140)}…` : ticket.message,
        placement: 'bottomRight',
        duration: 8,
        onClick: () => {
          notification.destroy(ticket.id);
          window.location.hash = `talepler?ac=${ticket.id}`;
        },
      });
    }
    // Yalnızca yeni kayıt bulunduğunda çalışmalı
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [changes]);

  return null;
};

type Props = Pick<AppData, 'user' | 'onChangeEmail' | 'onChangePassword' | 'onLogout'>;

export const Panel: React.FC<Props> = ({ user, onChangeEmail, onChangePassword, onLogout }) => {
  const can = useMemo(() => permissions(user), [user]);
  const tickets = useTickets();
  const computers = useResource<Computer[]>('/Computers', 10_000);
  const [busy, setBusy] = React.useState(false);
  // Süren dağıtım varken daha sık yenilenir
  const deployments = useResource<Deployment[]>(can.canOperate ? '/Deployments' : null, busy ? 5_000 : 15_000);
  const nowBusy = (deployments.data ?? []).some((d) => d.targetComputers.some(isActive));
  if (nowBusy !== busy) setBusy(nowBusy);
  const packages = useResource<Package[]>('/Packages', 60_000);
  const software = useResource<Software[]>('/Software', 60_000);
  const assets = useResource<Asset[]>('/Assets', 60_000);
  const stock = useResource<StockItem[]>('/Stock', 60_000);
  const licenses = useResource<License[]>('/Licenses', 60_000);
  const Shell = useIsMobile() ? MobileShell : DesktopShell;

  return (
    <DataContext value={{ user, tickets, computers, deployments, packages, software, assets, stock, licenses, onChangeEmail, onChangePassword, onLogout }}>
      <PermissionsContext value={can}>
        <Shell />
        <TicketToasts />
      </PermissionsContext>
    </DataContext>
  );
};
