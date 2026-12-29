import React, { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Badge, Button, Drawer } from 'antd';
import { LogoutOutlined, MenuOutlined, MoonOutlined, SearchOutlined, SunOutlined, SyncOutlined, WifiOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { hrefFor, useRoute } from '../../hooks/useHash';
import { usePermissions } from '../../hooks/usePermissions';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';
import { roleLabel } from '../../lib/permissions';
import { setPreferences, useDark } from '../../lib/preferences';
import { MobileComputers } from '../../mobile/MobileComputers';
import { MobileTickets } from '../../mobile/MobileTickets';
import { ErrorBoundary } from '../ErrorBoundary';
import { Loading } from '../Page';
import { Avatar } from '../ui/bits';
import { CommandPalette } from './CommandPalette';
import { NotificationCenter } from './NotificationCenter';
import { SECTIONS, pagesFor } from './navigation';
import { PAGES } from './pages';

const MOBILE_PAGES: Record<string, React.ComponentType> = { ...PAGES, talepler: MobileTickets, bilgisayarlar: MobileComputers };

const TABS: [string, string][] = [
  ['genel', 'Genel'],
  ['talepler', 'Talepler'],
  ['bilgisayarlar', 'Cihazlar'],
  ['dagitimlar', 'Dağıtım'],
];

const onOnlineChange = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
  };
};

export const MobileShell: React.FC = () => {
  const { user, tickets, computers, deployments, packages, software, assets, stock, licenses, onLogout } = useData();
  const can = usePermissions();
  const { page: requested, params } = useRoute();
  const dark = useDark();
  const online = useSyncExternalStore(onOnlineChange, () => navigator.onLine);
  const [searching, setSearching] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const pages = pagesFor(can);
  const link = pages.find((p) => p.key === requested) ?? pages[0];
  const PageComponent = MOBILE_PAGES[link.key];
  const tabs = TABS.filter(([key]) => pages.some((p) => p.key === key));
  const name = `${user.firstName} ${user.lastName}`.trim() || user.username;
  const job = params.get('takip');

  const { pull, refreshing, ready } = usePullToRefresh(main, () =>
    Promise.all([tickets.reload(), computers.reload(), deployments.reload(), packages.reload(), software.reload(), assets.reload(), stock.reload(), licenses.reload()]),
  );

  useEffect(() => {
    main.current?.scrollTo(0, 0);
  }, [link.key, job]);

  return (
    <div className="m-app">
      <header className="m-head">
        <h1>{link.label}</h1>
        <Button type="text" aria-label="Ara" icon={<SearchOutlined />} onClick={() => setSearching(true)} />
        <NotificationCenter />
      </header>
      {!online && (
        <p className="m-offline" role="status"><WifiOutlined /> İnternet bağlantısı yok, bilgiler güncellenmiyor</p>
      )}
      <main className="content m-main" ref={main} data-page={link.key}>
        <div className="m-pull" style={{ height: refreshing ? 48 : pull }} aria-hidden={!refreshing}>
          <SyncOutlined spin={refreshing} rotate={refreshing ? undefined : pull * 3} />
          <span role="status">{refreshing ? 'Yenileniyor' : ready ? 'Bırakınca yenilenecek' : ''}</span>
        </div>
        <Suspense fallback={<Loading />}>
          <div className="page-enter" key={`${link.key}/${job}`}>
            <ErrorBoundary><PageComponent /></ErrorBoundary>
          </div>
        </Suspense>
      </main>
      <nav className="m-nav" aria-label="Ana menü">
        {tabs.map(([key, label]) => (
          <a key={key} href={key === link.key ? `#${key}` : hrefFor(key)} aria-current={key === link.key ? 'page' : undefined}>
            <Badge size="small" count={key === 'talepler' ? tickets.waiting : 0}>
              <span className="m-nav-icon">{pages.find((p) => p.key === key)!.icon}</span>
            </Badge>
            {label}
          </a>
        ))}
        <button type="button" aria-current={tabs.some(([key]) => key === link.key) ? undefined : 'page'} onClick={() => setMenuOpen(true)}>
          <span className="m-nav-icon"><MenuOutlined /></span>
          Menü
        </button>
      </nav>

      <Drawer
        open={menuOpen}
        placement="bottom"
        size="auto"
        className="sheet"
        title={
          <span className="device-name">
            <Avatar name={name} size={40} />
            <span>{name}<span className="cell-sub">{roleLabel(user.roles[0])}</span></span>
          </span>
        }
        onClose={() => setMenuOpen(false)}
      >
        <ul className="m-menu" onClick={() => setMenuOpen(false)}>
          {SECTIONS.flatMap((s) => s.pages)
            .filter((p) => pages.includes(p) && !tabs.some(([key]) => key === p.key))
            .map((p) => (
              <li key={p.key}><a href={`#${p.key}`}>{p.icon}{p.label}</a></li>
            ))}
          <li>
            <button type="button" onClick={() => setPreferences({ theme: dark ? 'light' : 'dark' })}>
              {dark ? <SunOutlined /> : <MoonOutlined />}{dark ? 'Açık temaya geç' : 'Koyu temaya geç'}
            </button>
          </li>
          <li><button type="button" onClick={onLogout}><LogoutOutlined />Çıkış yap</button></li>
        </ul>
      </Drawer>
      <CommandPalette open={searching} onClose={() => setSearching(false)} />
    </div>
  );
};
