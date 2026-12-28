import React from 'react';
import { ServerNode } from './ServerArt';

const NODES = [
  { x: 84, y: 74 },
  { x: 330, y: 58 },
  { x: 396, y: 178 },
  { x: 322, y: 296 },
  { x: 92, y: 288 },
  { x: 26, y: 180 },
];

/** Giriş ekranının solundaki sunucu ve bağlı bilgisayarlar */
export const AuthArt: React.FC = () => (
  <svg className="auth-art" viewBox="-20 10 460 340" aria-hidden="true">
    {NODES.map((n, i) => (
      <g key={i}>
        <path className="auth-link" d={`M210 180L${n.x} ${n.y}`} />
        <path className="auth-packet" d={`M210 180L${n.x} ${n.y}`} pathLength="100" style={{ animationDelay: `${i * -1.3}s` }} />
      </g>
    ))}
    {NODES.map((n, i) => (
      <g key={i} transform={`translate(${n.x} ${n.y})`}>
        <circle className="auth-disc" r="34" />
        <rect className="auth-monitor" x="-19" y="-16" width="38" height="25" rx="3.5" />
        <path className="auth-line" d="M-12-8h14M-12-2h20M-7 16H7M0 9v7" />
        <circle className="auth-led" cx="13" cy="-9" r="2" />
      </g>
    ))}
    <g transform="translate(210 180) scale(1.25)">
      <ServerNode busy />
    </g>
  </svg>
);
