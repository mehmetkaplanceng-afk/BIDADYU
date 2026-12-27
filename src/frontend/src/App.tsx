import React, { useEffect, useState } from 'react';
import { Button, ConfigProvider, Dropdown, message } from 'antd';
import {
  AppstoreOutlined,
  CustomerServiceOutlined,
  DesktopOutlined,
  HomeOutlined,
  InboxOutlined,
  MoreOutlined,
  SendOutlined,
  SettingOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import trTR from 'antd/locale/tr_TR';
import bidbLogo from './assets/bidb.png';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { EmailModal } from './components/EmailModal';
import { useRoute } from './hooks/useHash';
import { useIsMobile } from './hooks/useIsMobile';
import { PermissionsContext } from './hooks/usePermissions';
import { useTickets, type TicketActions } from './hooks/useTickets';
import { MobileComputers } from './mobile/MobileComputers';
import { MobileTickets } from './mobile/MobileTickets';
import { ComputersPage } from './pages/ComputersPage';
import { DeploymentsPage } from './pages/DeploymentsPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { PackagesPage } from './pages/PackagesPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SettingsPage } from './pages/SettingsPage';
import { SoftwarePage } from './pages/SoftwarePage';
import { UsersPage } from './pages/UsersPage';
import { TicketsPage } from './pages/TicketsPage';
import { permissions, roleLabel } from './lib/permissions';
import { AUTH_EXPIRED_EVENT, USER_CHANGED_EVENT, getUser, logout as endSession } from './services/api';
import type { User } from './services/types';
import { theme } from './theme';

interface PageLink {
  key: string;
  label: string;
  icon: React.ReactNode;
  /** Bu izin yoksa menüde görünmez */
  needs?: keyof ReturnType<typeof permissions>;
}

const PAGES: PageLink[] = [
  { key: 'genel', label: 'Genel bakış', icon: <HomeOutlined /> },
  { key: 'talepler', label: 'Destek talepleri', icon: <CustomerServiceOutlined /> },
  { key: 'bilgisayarlar', label: 'Bilgisayarlar', icon: <DesktopOutlined /> },
  { key: 'yazilimlar', label: 'Yazılımlar', icon: <AppstoreOutlined /> },
  { key: 'paketler', label: 'Paketler', icon: <InboxOutlined /> },
  { key: 'dagitimlar', label: 'Dağıtımlar', icon: <SendOutlined />, needs: 'canOperate' },
  { key: 'kullanicilar', label: 'Kullanıcılar', icon: <TeamOutlined />, needs: 'canAdminister' },
  { key: 'ayarlar', label: 'Ayarlar', icon: <SettingOutlined />, needs: 'isSuperAdmin' },
];

interface ShellProps {
  user: User;
  tickets: TicketActions;
  onChangePassword: () => void;
  onChangeEmail: () => void;
  onLogout: () => void;
}

const DesktopShell: React.FC<ShellProps> = ({ user, tickets, onChangePassword, onChangeEmail, onLogout }) => {
  const { page: requested, params } = useRoute();
  const pages = PAGES.filter((p) => !p.needs || permissions(user)[p.needs]);
  const page = pages.some((p) => p.key === requested) ? requested : pages[0].key;
  // Bağlantıdaki parametreler sayfanın başlangıç durumudur; değişince sayfa baştan kurulur
  const routeKey = params.toString();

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
          {pages.map((p) => (
            <a key={p.key} href={`#${p.key}`} aria-current={p.key === page ? 'page' : undefined}>
              {p.icon}
              <span>{p.label}</span>
              {p.key === 'talepler' && tickets.waiting > 0 && (
                <span className="count num" title="Bekleyen talep">{tickets.waiting}</span>
              )}
            </a>
          ))}
        </nav>
        <div className="account">
          <strong>{`${user.firstName} ${user.lastName}`.trim() || user.username}</strong>
          <span className="cell-sub">{roleLabel(user.roles[0])}</span>
          <Button type="link" onClick={onChangeEmail}>E-posta adresi</Button>
          <Button type="link" onClick={onChangePassword}>Şifre değiştir</Button>
          <Button type="link" onClick={onLogout}>Çıkış yap</Button>
        </div>
      </aside>
      <main className="content">
        {page === 'genel' && <OverviewPage user={user} tickets={tickets} onChangeEmail={onChangeEmail} />}
        {page === 'talepler' && <TicketsPage tickets={tickets} />}
        {page === 'bilgisayarlar' && <ComputersPage key={routeKey} initialStatus={params.get('durum') ?? undefined} />}
        {page === 'kullanicilar' && <UsersPage me={user} />}
        {page === 'ayarlar' && <SettingsPage user={user} onChangeEmail={onChangeEmail} />}
        {page === 'yazilimlar' && <SoftwarePage />}
        {page === 'paketler' && <PackagesPage />}
        {page === 'dagitimlar' && (
          <DeploymentsPage
            key={routeKey}
            packageId={params.get('paket') ?? undefined}
            startNew={params.has('yeni')}
            expandedId={params.get('ac') ?? undefined}
          />
        )}
      </main>
    </div>
  );
};

/** Telefonda yalnızca sahada gereken iki sayfa var; paket ve dağıtım işleri masaüstünde yapılır. */
const MobileShell: React.FC<ShellProps> = ({ tickets, onChangePassword, onChangeEmail, onLogout }) => {
  const showComputers = useRoute().page === 'bilgisayarlar';

  return (
    <ConfigProvider theme={{ token: { controlHeight: 44 } }}>
      <div className="m-app">
        <header className="m-head">
          <h1>{showComputers ? 'Bilgisayarlar' : 'Destek talepleri'}</h1>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'email', label: 'E-posta adresi', onClick: onChangeEmail },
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
            <CustomerServiceOutlined />
            Talepler{tickets.waiting > 0 && ` (${tickets.waiting})`}
          </a>
          <a href="#bilgisayarlar" aria-current={showComputers ? 'page' : undefined}>
            <DesktopOutlined />
            Bilgisayarlar
          </a>
        </nav>
      </div>
    </ConfigProvider>
  );
};

const Panel: React.FC<Omit<ShellProps, 'tickets'>> = (props) => {
  const tickets = useTickets();
  const Shell = useIsMobile() ? MobileShell : DesktopShell;
  return (
    <PermissionsContext value={permissions(props.user)}>
      <Shell {...props} tickets={tickets} />
    </PermissionsContext>
  );
};

const App: React.FC = () => {
  const [user, setUser] = useState(getUser);
  const [changingPassword, setChangingPassword] = useState(false);
  const [changingEmail, setChangingEmail] = useState(false);
  const { page, params } = useRoute();

  const logout = () => {
    endSession();
    setChangingPassword(false);
    setChangingEmail(false);
    setUser(null);
  };

  // Oturum yenilenemediğinde giriş ekranına dön
  useEffect(() => {
    const onExpired = () => {
      setChangingPassword(false);
      setChangingEmail(false);
      setUser(null);
      message.warning('Oturumunuz sona erdi, yeniden giriş yapın.');
    };
    const onUserChanged = () => setUser(getUser());
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    window.addEventListener(USER_CHANGED_EVENT, onUserChanged);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
      window.removeEventListener(USER_CHANGED_EVENT, onUserChanged);
    };
  }, []);

  // E-postadaki bağlantı, açık oturum olsa da şifre belirleme ekranını göstermeli
  if (page === 'sifre-sifirla') {
    return (
      <ConfigProvider theme={theme} locale={trTR}>
        <ResetPasswordPage
          token={params.get('token') ?? ''}
          onDone={() => {
            logout();
            window.location.hash = 'giris';
          }}
        />
      </ConfigProvider>
    );
  }

  return (
    <ConfigProvider theme={theme} locale={trTR}>
      {!user && (page === 'sifremi-unuttum' ? <ForgotPasswordPage /> : <LoginPage onLogin={() => setUser(getUser())} />)}
      {user && !user.mustChangePassword && (
        <>
          <Panel
            user={user}
            onChangePassword={() => setChangingPassword(true)}
            onChangeEmail={() => setChangingEmail(true)}
            onLogout={logout}
          />
          <EmailModal
            user={user}
            open={changingEmail}
            onClose={() => setChangingEmail(false)}
            onChanged={() => {
              setChangingEmail(false);
              setUser(getUser());
            }}
          />
        </>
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
