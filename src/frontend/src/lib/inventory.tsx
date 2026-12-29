import React from 'react';
import {
  ApartmentOutlined,
  AppstoreOutlined,
  CameraOutlined,
  CloudServerOutlined,
  DesktopOutlined,
  LaptopOutlined,
  PhoneOutlined,
  PrinterOutlined,
  ProjectOutlined,
  ScanOutlined,
  ThunderboltOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons';
import type { Tone } from '../components/Status';
import type { Asset, License, StockItem } from '../services/types';

export const CATEGORIES: { value: string; label: string; icon: React.ReactNode }[] = [
  { value: 'Computer', label: 'Masaüstü bilgisayar', icon: <DesktopOutlined /> },
  { value: 'Laptop', label: 'Dizüstü bilgisayar', icon: <LaptopOutlined /> },
  { value: 'Monitor', label: 'Monitör', icon: <ProjectOutlined /> },
  { value: 'Printer', label: 'Yazıcı', icon: <PrinterOutlined /> },
  { value: 'Scanner', label: 'Tarayıcı', icon: <ScanOutlined /> },
  { value: 'Projector', label: 'Projeksiyon', icon: <VideoCameraOutlined /> },
  { value: 'Network', label: 'Ağ cihazı', icon: <ApartmentOutlined /> },
  { value: 'Server', label: 'Sunucu', icon: <CloudServerOutlined /> },
  { value: 'Phone', label: 'Telefon', icon: <PhoneOutlined /> },
  { value: 'Ups', label: 'Güç kaynağı (UPS)', icon: <ThunderboltOutlined /> },
  { value: 'Camera', label: 'Kamera', icon: <CameraOutlined /> },
  { value: 'Other', label: 'Diğer', icon: <AppstoreOutlined /> },
];

export const categoryOf = (value: string) => CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1];

export const ASSET_STATUSES: { value: string; label: string; tone: Tone }[] = [
  { value: 'InUse', label: 'Kullanımda', tone: 'ok' },
  { value: 'InStock', label: 'Depoda', tone: 'idle' },
  { value: 'Faulty', label: 'Arızalı', tone: 'bad' },
  { value: 'InRepair', label: 'Serviste', tone: 'wait' },
  { value: 'Retired', label: 'Hurda', tone: 'idle' },
];

export const assetStatusOf = (value: string) => ASSET_STATUSES.find((s) => s.value === value) ?? ASSET_STATUSES[0];

/** Garantisi veya lisansı bu kadar gün içinde bitecekler uyarılır */
export const SOON_DAYS = 30;

const localDay = (date: string) => new Date(`${date}T00:00:00`);

export const formatDay = (date: string | null) => (date ? localDay(date).toLocaleDateString('tr-TR', { dateStyle: 'medium' }) : null);

/** Bugün biten 0, geçmiş tarihler eksi */
export const daysLeft = (date: string) => Math.round((localDay(date).getTime() - new Date().setHours(0, 0, 0, 0)) / 86_400_000);

export const endText = (date: string) => {
  const days = daysLeft(date);
  if (days < 0) return `${-days} gün önce bitti`;
  return days === 0 ? 'bugün bitiyor' : `${days} gün kaldı`;
};

export const isSoon = (date: string | null) => date !== null && daysLeft(date) >= 0 && daysLeft(date) <= SOON_DAYS;

export const warrantySoon = (a: Asset) => a.status !== 'Retired' && isSoon(a.warrantyEndsOn);

export const isLow = (s: StockItem) => s.quantity <= s.minQuantity && s.minQuantity > 0;

export const licenseProblem = (l: License): string | null => {
  const problems = [];
  if (l.expiresOn && daysLeft(l.expiresOn) <= SOON_DAYS) problems.push(endText(l.expiresOn));
  if (l.seats !== null && l.used !== null && l.used > l.seats) problems.push(`${l.used - l.seats} fazla kurulum`);
  return problems.join(', ') || null;
};
