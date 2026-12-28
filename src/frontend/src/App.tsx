import React, { useEffect, useState } from 'react';
import { ConfigProvider, message } from 'antd';
import trTR from 'antd/locale/tr_TR';
import { AuthLayout } from './components/AuthLayout';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { EmailModal } from './components/EmailModal';
import { Panel } from './components/layout/Panel';
import { useRoute } from './hooks/useHash';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { LoginPage } from './pages/LoginPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { useDark, useReducedMotion } from './lib/preferences';
import { clearRecent } from './lib/recent';
import { AUTH_EXPIRED_EVENT, USER_CHANGED_EVENT, getUser, logout as endSession } from './services/api';
import { buildTheme } from './theme';

const Themed: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ConfigProvider theme={buildTheme(useDark(), useReducedMotion())} locale={trTR}>
    {children}
  </ConfigProvider>
);

// message, notification ve Modal.confirm bileşen ağacının dışında çizilir; temayı böyle alırlar
ConfigProvider.config({ holderRender: (children) => <Themed>{children}</Themed> });

const App: React.FC = () => {
  const [user, setUser] = useState(getUser);
  const [changingPassword, setChangingPassword] = useState(false);
  const [changingEmail, setChangingEmail] = useState(false);
  const { page, params } = useRoute();

  const logout = () => {
    endSession();
    clearRecent();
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
      <Themed>
        <ResetPasswordPage
          token={params.get('token') ?? ''}
          onDone={() => {
            logout();
            window.location.hash = 'giris';
          }}
        />
      </Themed>
    );
  }

  return (
    <Themed>
      {!user && (page === 'sifremi-unuttum' ? <ForgotPasswordPage /> : <LoginPage onLogin={() => setUser(getUser())} />)}
      {user?.mustChangePassword && (
        <AuthLayout title="Şifrenizi belirleyin" description="Panele girmeden önce geçici şifrenizi değiştirin.">
          <span />
        </AuthLayout>
      )}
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
    </Themed>
  );
};

export default App;
