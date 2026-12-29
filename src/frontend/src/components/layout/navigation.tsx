import React from 'react';
import {
  AppstoreOutlined,
  CustomerServiceOutlined,
  BarcodeOutlined,
  DesktopOutlined,
  ExperimentOutlined,
  FileProtectOutlined,
  HomeOutlined,
  InboxOutlined,
  SendOutlined,
  SettingOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { permissions } from '../../lib/permissions';

export interface PageLink {
  key: string;
  label: string;
  icon: React.ReactNode;
  /** Bu izin yoksa menüde görünmez */
  needs?: keyof ReturnType<typeof permissions>;
}

export const SECTIONS: { title: string; pages: PageLink[] }[] = [
  {
    title: 'Çalışma alanı',
    pages: [
      { key: 'genel', label: 'Genel bakış', icon: <HomeOutlined /> },
      { key: 'talepler', label: 'Destek talepleri', icon: <CustomerServiceOutlined /> },
    ],
  },
  {
    title: 'Cihaz yönetimi',
    pages: [
      { key: 'bilgisayarlar', label: 'Bilgisayarlar', icon: <DesktopOutlined /> },
      { key: 'yazilimlar', label: 'Yazılımlar', icon: <AppstoreOutlined /> },
      { key: 'paketler', label: 'Paketler', icon: <InboxOutlined /> },
      { key: 'dagitimlar', label: 'Dağıtımlar', icon: <SendOutlined />, needs: 'canOperate' },
    ],
  },
  {
    title: 'Envanter',
    pages: [
      { key: 'envanter', label: 'Demirbaşlar', icon: <BarcodeOutlined /> },
      { key: 'stok', label: 'Sarf malzemeler', icon: <ExperimentOutlined /> },
      { key: 'lisanslar', label: 'Lisanslar', icon: <FileProtectOutlined /> },
    ],
  },
  {
    title: 'Sistem yönetimi',
    pages: [
      { key: 'kullanicilar', label: 'Kullanıcılar', icon: <TeamOutlined />, needs: 'canAdminister' },
      { key: 'ayarlar', label: 'Ayarlar', icon: <SettingOutlined /> },
    ],
  },
];

export const pagesFor = (can: ReturnType<typeof permissions>) =>
  SECTIONS.flatMap((s) => s.pages).filter((p) => !p.needs || can[p.needs]);
