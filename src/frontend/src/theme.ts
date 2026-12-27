import type { ThemeConfig } from 'antd';

// Vurgu rengi BİDB logosundaki lacivertten gelir; diğer her şey nötrdür.
export const theme: ThemeConfig = {
  token: {
    colorPrimary: '#1b4f8f',
    colorInfo: '#1b4f8f',
    colorLink: '#1b4f8f',
    colorSuccess: '#2b7a4b',
    colorWarning: '#a86400',
    colorError: '#b3261e',
    colorText: '#1d2530',
    colorTextSecondary: '#5b6675',
    colorBorder: '#cfd5dc',
    colorBorderSecondary: '#e3e7eb',
    fontSize: 15,
    controlHeight: 36,
    // Vurgu renkleri koyu olduğu için Ant'ın türettiği zeminler grileşiyor
    colorInfoBg: '#eef4fb',
    colorInfoBorder: '#c5d6ea',
    colorSuccessBg: '#eef7f1',
    colorSuccessBorder: '#bfdfca',
    colorWarningBg: '#fff8ea',
    colorWarningBorder: '#efd8a6',
    colorErrorBg: '#fdf1f0',
    colorErrorBorder: '#efc4c0',
    borderRadius: 6,
    borderRadiusLG: 8,
    fontFamily: "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif",
  },
  components: {
    Table: {
      headerBg: '#fff',
      headerColor: '#5b6675',
      headerSplitColor: 'transparent',
      bodySortBg: '#fff',
      headerSortActiveBg: '#fff',
      headerSortHoverBg: '#f5f7f9',
      rowExpandedBg: '#fff',
      rowHoverBg: '#f5f7f9',
      cellPaddingBlockMD: 12,
    },
    Button: { primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none' },
  },
};
