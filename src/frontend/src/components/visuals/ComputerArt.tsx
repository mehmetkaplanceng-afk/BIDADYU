import React, { useId } from 'react';
import type { Activity } from '../../lib/deployments';

const LABELS: Record<Activity, string> = {
  online: 'Çevrimiçi bilgisayar',
  offline: 'Çevrimdışı bilgisayar',
  pending: 'Onay bekleyen bilgisayar',
  downloading: 'Dosya indiren bilgisayar',
  installing: 'Kurulum yapılan bilgisayar',
  error: 'Kurulumu başarısız olan bilgisayar',
  success: 'İşlemi tamamlanan bilgisayar',
};

const GEAR =
  'M-2.2-11h4.4l.8 3.1 2.6 1.1 2.8-1.6 3.1 3.1-1.6 2.8 1.1 2.6 3.1.8v4.4l-3.1.8-1.1 2.6 1.6 2.8-3.1 3.1-2.8-1.6-2.6 1.1-.8 3.1h-4.4l-.8-3.1-2.6-1.1-2.8 1.6-3.1-3.1 1.6-2.8-1.1-2.6-3.1-.8v-4.4l3.1-.8 1.1-2.6-1.6-2.8 3.1-3.1 2.8 1.6 2.6-1.1z';

/**
 * Durumu ekranında gösteren bilgisayar. Ekranın açılıp kapanması CSS geçişidir:
 * yalnızca durum değiştiğinde oynar, liste yenilenince tekrarlanmaz.
 */
export const ComputerArt: React.FC<{ state: Activity; size?: number; decorative?: boolean }> = ({
  state,
  size = 120,
  decorative,
}) => {
  const id = useId();
  return (
    <svg
      className="pc"
      data-state={state}
      width={size}
      height={size * 0.8}
      viewBox="0 0 120 96"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': LABELS[state] })}
    >
      <defs>
        <linearGradient id={`${id}-screen`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" className="pc-stop-a" />
          <stop offset="1" className="pc-stop-b" />
        </linearGradient>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="pc-body-a" />
          <stop offset="1" className="pc-body-b" />
        </linearGradient>
        <clipPath id={`${id}-clip`}>
          <rect x="13" y="9" width="94" height="54" rx="3" />
        </clipPath>
      </defs>
      <ellipse className="pc-shadow" cx="60" cy="91" rx="36" ry="3" />
      <path d="M52 71h16l2.5 15h-21z" fill={`url(#${id}-body)`} />
      <rect x="38" y="85" width="44" height="4.5" rx="2.25" fill={`url(#${id}-body)`} />
      <rect className="pc-bezel" x="8" y="4" width="104" height="69" rx="7" fill={`url(#${id}-body)`} />
      <rect className="pc-off" x="13" y="9" width="94" height="54" rx="3" />
      <g clipPath={`url(#${id}-clip)`}>
        <g className="pc-on">
          <rect x="13" y="9" width="94" height="54" fill={`url(#${id}-screen)`} />
          <path className="pc-wave" d="M13 50c18-16 34-2 50-12s28-14 44-6v31H13z" />
          <rect className="pc-taskbar" x="13" y="57" width="94" height="6" />
          <g className="pc-tiles">
            <rect x="54" y="58.8" width="2.6" height="2.6" rx=".6" />
            <rect x="58.7" y="58.8" width="2.6" height="2.6" rx=".6" />
            <rect x="63.4" y="58.8" width="2.6" height="2.6" rx=".6" />
          </g>
        </g>
        <path className="pc-glare" d="M13 9h38L29 63H13z" />
      </g>
      <g className="pc-symbol" transform="translate(60 34)">
        {state === 'downloading' && (
          <>
            <g className="pc-arrow">
              <path d="M0-13V5M-7-2l7 7 7-7" />
            </g>
            <path d="M-12 8v5h24V8" />
          </>
        )}
        {state === 'installing' && (
          <g className="pc-gear">
            <path className="pc-fill" d={GEAR} transform="scale(.92)" />
            <circle className="pc-hole" r="4.4" />
          </g>
        )}
        {state === 'pending' && (
          <>
            <circle r="12" />
            <path d="M0-7V0l5 3.5" />
          </>
        )}
        {state === 'error' && <path d="M0-11 13 11h-26zM0-3v6M0 6.6v.6" />}
        {state === 'success' && <path className="pc-check" d="m-11 0 8 8L11-8" pathLength="1" />}
      </g>
      <circle className="pc-led" cx="60" cy="68" r="1.9" />
    </svg>
  );
};
