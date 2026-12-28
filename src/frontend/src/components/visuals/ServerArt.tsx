import React from 'react';

/** Merkezinde (0,0) duran sunucu; başka bir SVG'nin içinde kullanılır. */
export const ServerNode: React.FC<{ busy?: boolean }> = ({ busy }) => (
  <g className="server" data-busy={busy || undefined}>
    <circle className="server-halo" r="46" />
    {[-22, -7, 8].map((y) => (
      <g key={y}>
        <rect className="server-unit" x="-25" y={y} width="50" height="13" rx="3.5" />
        <path className="server-vent" d={`M-18 ${y + 6.5}h18`} />
        <circle className="server-led" cx="12" cy={y + 6.5} r="1.8" />
        <circle className="server-led" cx="18" cy={y + 6.5} r="1.8" />
      </g>
    ))}
  </g>
);
