import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, Dropdown, Modal, Tooltip } from 'antd';
import {
  FullscreenExitOutlined,
  FullscreenOutlined,
  KeyOutlined,
  LogoutOutlined,
  MailOutlined,
  MoonOutlined,
  QuestionCircleOutlined,
  SearchOutlined,
  SunOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { formatTime } from '../../lib/format';
import { roleLabel } from '../../lib/permissions';
import { setPreferences, useDark } from '../../lib/preferences';
import { Avatar, Kbd } from '../ui/bits';
import { NotificationCenter } from './NotificationCenter';
import { SECTIONS } from './navigation';

const onFullscreenChange = (listener: () => void) => {
  document.addEventListener('fullscreenchange', listener);
  return () => document.removeEventListener('fullscreenchange', listener);
};

const SHORTCUTS: [string[], string][] = [
  [['Ctrl', 'K'], 'Arama ve komutlar'],
  [['/'], 'Aramayı aç'],
  [['G', 'sonra', 'B'], 'Bilgisayarlar'],
  [['G', 'sonra', 'T'], 'Destek talepleri'],
  [['G', 'sonra', 'D'], 'Dağıtımlar'],
  [['G', 'sonra', 'G'], 'Genel bakış'],
  [['?'], 'Bu pencere'],
  [['Esc'], 'Açık paneli kapat'],
];

export const ShortcutHelp: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => (
  <Modal title="Klavye kısayolları" open={open} onCancel={onClose} footer={null} width={440}>
    <dl className="shortcuts">
      {SHORTCUTS.map(([keys, label]) => (
        <React.Fragment key={label}>
          <dt>{label}</dt>
          <dd>{keys.map((k) => (k === 'sonra' ? <span key={k}> sonra </span> : <Kbd key={k}>{k}</Kbd>))}</dd>
        </React.Fragment>
      ))}
    </dl>
  </Modal>
);

export const Connection: React.FC = () => {
  const { computers } = useData();
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 5000);
    return () => clearInterval(timer);
  }, []);
  const down = computers.failed || !navigator.onLine;
  const at = computers.updatedAt;
  return (
    <Tooltip title={at ? `Son güncelleme ${formatTime(at)}` : 'Henüz veri alınmadı'}>
      <button type="button" className="connection" data-down={down || undefined} onClick={() => void computers.reload()} aria-live="polite">
        <i />
        {down ? 'Yeniden bağlanıyor' : at ? `Güncel, ${formatTime(at).slice(0, 5)}` : 'Bağlanıyor'}
      </button>
    </Tooltip>
  );
};

interface Props {
  page: string;
  detail?: string;
  onSearch: () => void;
  onHelp: () => void;
}

export const Topbar: React.FC<Props> = ({ page, detail, onSearch, onHelp }) => {
  const { user, onChangeEmail, onChangePassword, onLogout } = useData();
  const dark = useDark();
  const fullscreen = useSyncExternalStore(onFullscreenChange, () => !!document.fullscreenElement);
  const section = SECTIONS.find((s) => s.pages.some((p) => p.key === page))!;
  const link = section.pages.find((p) => p.key === page)!;
  const name = `${user.firstName} ${user.lastName}`.trim() || user.username;

  return (
    <header className="topbar">
      <nav className="crumbs" aria-label="Konum">
        <span>{section.title}</span>
        {detail ? <a href={`#${page}`}>{link.label}</a> : <span aria-current="page">{link.label}</span>}
        {detail && <span aria-current="page">{detail}</span>}
      </nav>
      <button type="button" className="search-button" onClick={onSearch} aria-keyshortcuts="Control+K">
        <SearchOutlined />
        <span>Ara</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <Connection />
      <div className="topbar-tools">
        <NotificationCenter />
        <Tooltip title={dark ? 'Açık temaya geç' : 'Koyu temaya geç'}>
          <Button
            type="text"
            aria-label={dark ? 'Açık temaya geç' : 'Koyu temaya geç'}
            icon={dark ? <SunOutlined /> : <MoonOutlined />}
            onClick={() => setPreferences({ theme: dark ? 'light' : 'dark' })}
          />
        </Tooltip>
        <Tooltip title={fullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}>
          <Button
            type="text"
            className="fullscreen-button"
            aria-label={fullscreen ? 'Tam ekrandan çık' : 'Tam ekran'}
            icon={fullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            onClick={() => void (fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}
          />
        </Tooltip>
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          menu={{
            items: [
              { key: 'who', type: 'group', label: `${user.username}, ${roleLabel(user.roles[0])}` },
              { key: 'profile', icon: <UserOutlined />, label: <a href="#ayarlar?bolum=profil">Profil ve görünüm</a> },
              { key: 'email', icon: <MailOutlined />, label: 'E-posta adresi', onClick: onChangeEmail },
              { key: 'password', icon: <KeyOutlined />, label: 'Şifre değiştir', onClick: onChangePassword },
              { key: 'help', icon: <QuestionCircleOutlined />, label: 'Klavye kısayolları', onClick: onHelp },
              { type: 'divider' },
              { key: 'logout', icon: <LogoutOutlined />, label: 'Çıkış yap', danger: true, onClick: onLogout },
            ],
          }}
        >
          <button type="button" className="avatar-button" aria-label={`${name}, hesap menüsü`}>
            <Avatar name={name} size={32} />
          </button>
        </Dropdown>
      </div>
    </header>
  );
};
