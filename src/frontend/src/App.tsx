import React, { useEffect, useState } from 'react';
import { Button, ConfigProvider, Dropdown, message } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import trTR from 'antd/locale/tr_TR';
import bidbLogo from './assets/bidb.png';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { useHash } from './hooks/useHash';
import { useIsMobile } from './hooks/useIsMobile';
import { useTickets, type TicketActions } from './hooks/useTickets';
import { MobileComputers } from './mobile/MobileComputers';
import { MobileTickets } from './mobile/MobileTickets';
import { ComputersPage } from './pages/ComputersPage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { LoginPage } from './pages/LoginPage';
import { PackagesPage } from './pages/PackagesPage';
import { SoftwarePage } from './pages/SoftwarePage';
import { TicketsPage } from './pages/TicketsPage';
import { AUTH_EXPIRED_EVENT, clearSession, getUser } from './services/api';
import type { User } from './services/types';
import { theme } from './theme';

const PAGES = [
  { key: 'talepler', label: 'Destek talepleri' },
  { key: 'bilgisayarlar', label: 'Bilgisayarlar' },
  { key: 'yazilimlar', label: 'Yazılımlar' },
  { key: 'paketler', label: 'Paketler' },
  { key: 'dagitimlar', label: 'Dağıtımlar' },
];

interface ShellProps {
  user: User;
  tickets: TicketActions;
  onChangePassword: () => void;
  onLogout: () => void;
}

const DesktopShell: React.FC<ShellProps> = ({ user, tickets, onChangePassword, onLogout }) => {
  const hash = useHash();
  const page = PAGES.some((p) => p.key === hash) ? hash : PAGES[0].key;

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <img src={bidbLogo} alt="" />
          <div>
            BİDADYU
            <small>Adıyaman Üniversitesi</small>
          </div>
        </div>
        <nav aria-label="Ana menü">
          {PAGES.map((p) => (
            <a key={p.key} href={`#${p.key}`} aria-current={p.key === page ? 'page' : undefined}>
              {p.label}
              {p.key === 'talepler' && tickets.waiting > 0 && (
                <span className="count num" title="Bekleyen talep">{tickets.waiting}</span>
              )}
            </a>
          ))}
        </nav>
        <div className="account">
          <strong>{`${user.firstName} ${user.lastName}`.trim() || user.username}</strong>
          <Button type="link" onClick={onChangePassword}>Şifre değiştir</Button>
          <Button type="link" onClick={onLogout}>Çıkış yap</Button>
        </div>
      </aside>
      <main className="content">
        {page === 'talepler' && <TicketsPage tickets={tickets} />}
        {page === 'bilgisayarlar' && <ComputersPage />}
        {page === 'yazilimlar' && <SoftwarePage />}
        {page === 'paketler' && <PackagesPage />}
        {page === 'dagitimlar' && <DeploymentsPage />}
      </main>
    </div>
  );
};

/** Telefonda yalnızca sahada gereken iki sayfa var; paket ve dağıtım işleri masaüstünde yapılır. */
const MobileShell: React.FC<ShellProps> = ({ tickets, onChangePassword, onLogout }) => {
  const showComputers = useHash() === 'bilgisayarlar';

  return (
    <ConfigProvider theme={{ token: { controlHeight: 44 } }}>
      <div className="m-app">
        <header className="m-head">
          <h1>{showComputers ? 'Bilgisayarlar' : 'Destek talepleri'}</h1>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'password', label: 'Şifre değiştir', onClick: onChangePassword },
                { key: 'logout', label: 'Çıkış yap', onClick: onLogout },
              ],
            }}
          >
            <Button type="text" aria-label="Hesap menüsü" icon={<MoreOutlined style={{ fontSize: 20 }} />} />
          </Dropdown>
        </header>
        <main className="m-main">
          {showComputers ? <MobileComputers /> : <MobileTickets tickets={tickets} />}
        </main>
        <nav className="m-nav" aria-label="Ana menü">
          <a href="#talepler" aria-current={showComputers ? undefined : 'page'}>
            Talepler{tickets.waiting > 0 && ` (${tickets.waiting})`}
          </a>
          <a href="#bilgisayarlar" aria-current={showComputers ? 'page' : undefined}>Bilgisayarlar</a>
        </nav>
      </div>
    </ConfigProvider>
  );
};

const Panel: React.FC<Omit<ShellProps, 'tickets'>> = (props) => {
  const tickets = useTickets();
  const Shell = useIsMobile() ? MobileShell : DesktopShell;
  return <Shell {...props} tickets={tickets} />;
};

const App: React.FC = () => {
  const [user, setUser] = useState(getUser);
  const [changingPassword, setChangingPassword] = useState(false);

  const logout = () => {
    clearSession();
    setChangingPassword(false);
    setUser(null);
  };

  // Oturum yenilenemediğinde giriş ekranına dön
  useEffect(() => {
    const onExpired = () => {
      setChangingPassword(false);
      setUser(null);
      message.warning('Oturumunuz sona erdi, yeniden giriş yapın.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  return (
    <ConfigProvider theme={theme} locale={trTR}>
      {!user && <LoginPage onLogin={() => setUser(getUser())} />}
      {user && !user.mustChangePassword && (
        <Panel user={user} onChangePassword={() => setChangingPassword(true)} onLogout={logout} />
      )}
      {user && (
        <ChangePasswordModal
          open={changingPassword || user.mustChangePassword}
          forced={user.mustChangePassword}
          onClose={() => setChangingPassword(false)}
          onChanged={() => {
            setChangingPassword(false);
            setUser(getUser());
          }}
          onLogout={logout}
        />
      )}
    </ConfigProvider>
  );
};

export default App;
