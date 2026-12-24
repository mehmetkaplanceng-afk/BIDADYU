import React, { useState } from 'react';
import { Badge, Button, ConfigProvider, Popconfirm } from 'antd';
import { CustomerServiceOutlined, DesktopOutlined, LogoutOutlined } from '@ant-design/icons';
import bidbLogo from '../assets/bidb.png';
import { MobileTickets } from './MobileTickets';
import { MobileComputers } from './MobileComputers';
import './mobile.css';

interface Props {
  username: string;
  notifications: any[];
  unreadCount: number;
  loadFailed: boolean;
  onSetStatus: (item: any, status: string) => Promise<void>;
  onLogout: () => void;
}

export const MobileApp: React.FC<Props> = ({
  username,
  notifications,
  unreadCount,
  loadFailed,
  onSetStatus,
  onLogout,
}) => {
  const [tab, setTab] = useState<'tickets' | 'computers'>('tickets');

  return (
    <ConfigProvider theme={{ token: { colorPrimary: '#1677ff', borderRadius: 8, controlHeight: 44 } }}>
      <div className="m-app">
        <header className="m-header">
          <img src={bidbLogo} alt="" />
          <div className="m-header-text">
            <h1>{tab === 'tickets' ? 'Destek Talepleri' : 'Bilgisayarlar'}</h1>
            <span>{username}</span>
          </div>
          <Popconfirm title="Çıkış yapılsın mı?" okText="Çıkış yap" cancelText="Vazgeç" onConfirm={onLogout} placement="bottomRight">
            <Button type="text" aria-label="Çıkış yap" icon={<LogoutOutlined style={{ color: '#fff', fontSize: 18 }} />} />
          </Popconfirm>
        </header>

        <main className="m-main">
          {tab === 'tickets' ? (
            <MobileTickets tickets={notifications} loadFailed={loadFailed} onSetStatus={onSetStatus} />
          ) : (
            <MobileComputers />
          )}
        </main>

        <nav className="m-nav">
          <button type="button" aria-current={tab === 'tickets' ? 'page' : undefined} onClick={() => setTab('tickets')}>
            <Badge count={unreadCount} size="small">
              <CustomerServiceOutlined />
            </Badge>
            Talepler
          </button>
          <button type="button" aria-current={tab === 'computers' ? 'page' : undefined} onClick={() => setTab('computers')}>
            <DesktopOutlined />
            Bilgisayarlar
          </button>
        </nav>
      </div>
    </ConfigProvider>
  );
};
