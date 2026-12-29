import { lazy } from 'react';

/** Her sayfa ilk açıldığında indirilir. */
export const PAGES: Record<string, React.LazyExoticComponent<React.FC>> = {
  genel: lazy(() => import('../../pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))),
  talepler: lazy(() => import('../../pages/TicketsPage').then((m) => ({ default: m.TicketsPage }))),
  bilgisayarlar: lazy(() => import('../../pages/ComputersPage').then((m) => ({ default: m.ComputersPage }))),
  yazilimlar: lazy(() => import('../../pages/SoftwarePage').then((m) => ({ default: m.SoftwarePage }))),
  paketler: lazy(() => import('../../pages/PackagesPage').then((m) => ({ default: m.PackagesPage }))),
  dagitimlar: lazy(() => import('../../pages/DeploymentsPage').then((m) => ({ default: m.DeploymentsPage }))),
  envanter: lazy(() => import('../../pages/AssetsPage').then((m) => ({ default: m.AssetsPage }))),
  stok: lazy(() => import('../../pages/StockPage').then((m) => ({ default: m.StockPage }))),
  lisanslar: lazy(() => import('../../pages/LicensesPage').then((m) => ({ default: m.LicensesPage }))),
  kullanicilar: lazy(() => import('../../pages/UsersPage').then((m) => ({ default: m.UsersPage }))),
  ayarlar: lazy(() => import('../../pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))),
};
