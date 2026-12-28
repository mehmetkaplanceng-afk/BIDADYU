import { theme as antTheme, type ThemeConfig } from 'antd';

const FONT = "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, Roboto, sans-serif";
const MONO = "'Cascadia Mono', Consolas, ui-monospace, 'SF Mono', Menlo, monospace";

const LIGHT = {
  colorPrimary: '#1b4f8f',
  colorInfo: '#0369a1',
  colorLink: '#1b4f8f',
  colorSuccess: '#15803d',
  colorWarning: '#b45309',
  colorError: '#c62828',
  colorText: '#142033',
  colorTextSecondary: '#52647a',
  colorTextTertiary: '#5f7086',
  colorTextDescription: '#52647a',
  colorTextPlaceholder: '#5f7086',
  colorBgLayout: '#f4f7fb',
  colorBgContainer: '#ffffff',
  colorBgElevated: '#ffffff',
  colorBorder: '#c9d4e1',
  colorBorderSecondary: '#dfe6ef',
  // Vurgu renkleri koyu olduğu için Ant'ın türettiği zeminler grileşiyor
  colorInfoBg: '#eef6fc',
  colorInfoBorder: '#bcd9ec',
  colorSuccessBg: '#edf8f1',
  colorSuccessBorder: '#b7dfc5',
  colorWarningBg: '#fff7ea',
  colorWarningBorder: '#efd3a4',
  colorErrorBg: '#fdf1f1',
  colorErrorBorder: '#f0c2c2',
};

const DARK = {
  colorPrimary: '#3b82f6',
  colorInfo: '#38bdf8',
  colorLink: '#78b5ff',
  colorSuccess: '#4ade80',
  colorWarning: '#fbbf24',
  colorError: '#f87171',
  colorText: '#f1f5f9',
  colorTextSecondary: '#a7b6cc',
  colorTextTertiary: '#93a4bc',
  colorTextDescription: '#a7b6cc',
  colorTextPlaceholder: '#8496b0',
  colorBgLayout: '#0b1220',
  colorBgContainer: '#131e30',
  colorBgElevated: '#1a2940',
  colorBorder: '#3b4f6c',
  colorBorderSecondary: '#2a3a51',
  colorInfoBg: '#10283c',
  colorInfoBorder: '#1e4a68',
  colorSuccessBg: '#122b22',
  colorSuccessBorder: '#1f5038',
  colorWarningBg: '#2e2615',
  colorWarningBorder: '#5a4618',
  colorErrorBg: '#321d25',
  colorErrorBorder: '#643039',
};

export const buildTheme = (dark: boolean, reducedMotion: boolean): ThemeConfig => {
  const c = dark ? DARK : LIGHT;
  return {
    algorithm: dark ? antTheme.darkAlgorithm : antTheme.defaultAlgorithm,
    token: {
      ...c,
      fontFamily: FONT,
      fontFamilyCode: MONO,
      fontSize: 14,
      controlHeight: 36,
      borderRadius: 8,
      borderRadiusLG: 12,
      borderRadiusSM: 6,
      motion: !reducedMotion,
      motionDurationFast: '0.12s',
      motionDurationMid: '0.2s',
      motionDurationSlow: '0.28s',
      boxShadowSecondary: dark
        ? '0 12px 32px rgb(0 0 0 / 0.45), 0 2px 8px rgb(0 0 0 / 0.3)'
        : '0 12px 32px rgb(15 39 71 / 0.14), 0 2px 8px rgb(15 39 71 / 0.06)',
    },
    components: {
      Button: {
        // Beyaz yazı, koyu temadaki açık mavide yeterince okunmuyor
        ...(dark ? { colorPrimary: '#2563eb', colorPrimaryHover: '#1d55cf', colorPrimaryActive: '#1a49b3' } : {}),
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        fontWeight: 500,
      },
      Table: {
        headerBg: dark ? '#17243a' : '#f8fafc',
        headerColor: c.colorTextSecondary,
        headerSplitColor: 'transparent',
        bodySortBg: 'transparent',
        rowHoverBg: dark ? '#1a2940' : '#f5f9fd',
        rowSelectedBg: dark ? '#1a3050' : '#eaf2fc',
        rowSelectedHoverBg: dark ? '#1f385d' : '#e0ecfa',
        rowExpandedBg: 'transparent',
        cellPaddingBlockMD: 12,
        cellPaddingInlineMD: 16,
        cellPaddingInlineSM: 16,
      },
      Tabs: { itemSelectedColor: c.colorLink, inkBarColor: dark ? '#60a5fa' : '#2563eb' },
      Segmented: { trackBg: dark ? '#0f1a2c' : '#e9eff6', itemSelectedBg: dark ? '#24364f' : '#ffffff' },
      Modal: { borderRadiusLG: 14 },
      Badge: { colorError: '#c62828' },
      Pagination: { itemActiveColor: c.colorLink },
      Tooltip: { colorBgSpotlight: dark ? '#2a3a51' : '#0f2747' },
      Progress: { defaultColor: dark ? '#60a5fa' : '#2563eb', remainingColor: dark ? '#24344b' : '#e3eaf3' },
    },
  };
};
