import React, { useLayoutEffect, useRef, useState } from 'react';
import { Tooltip } from 'antd';
import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import bidbLogo from '../../assets/bidb.png';
import { useData } from '../../hooks/useData';
import { hrefFor } from '../../hooks/useHash';
import { usePermissions } from '../../hooks/usePermissions';
import { roleLabel } from '../../lib/permissions';
import { setPreferences } from '../../lib/preferences';
import { Avatar } from '../ui/bits';
import { SECTIONS } from './navigation';

export const Sidebar: React.FC<{ page: string; collapsed: boolean; canExpand: boolean }> = ({ page, collapsed, canExpand }) => {
  const { user, tickets } = useData();
  const can = usePermissions();
  const nav = useRef<HTMLElement>(null);
  const [marker, setMarker] = useState<{ top: number; height: number } | null>(null);
  const name = `${user.firstName} ${user.lastName}`.trim() || user.username;

  // Seçim göstergesi açık sayfanın yanına kayar
  useLayoutEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (active) setMarker({ top: active.offsetTop, height: active.offsetHeight });
  }, [page, collapsed, can]);

  return (
    <aside className="side" data-collapsed={collapsed || undefined}>
      <a className="brand" href="#genel" aria-label="BİDADYU, genel bakış">
        <img src={bidbLogo} alt="" />
        <span className="side-text">
          BİDADYU
          <small>Adıyaman Üniversitesi</small>
        </span>
      </a>
      <nav aria-label="Ana menü" ref={nav}>
        {marker && <span className="side-marker" style={{ transform: `translateY(${marker.top}px)`, height: marker.height }} />}
        {SECTIONS.map((section) => {
          const pages = section.pages.filter((p) => !p.needs || can[p.needs]);
          return (
            <div key={section.title} className="side-section">
              <h2 className="side-text">{section.title}</h2>
              {pages.map((p) => {
                const count = p.key === 'talepler' ? tickets.waiting : 0;
                return (
                  <Tooltip key={p.key} title={collapsed ? p.label : undefined} placement="right">
                    <a href={p.key === page ? `#${p.key}` : hrefFor(p.key)} aria-current={p.key === page ? 'page' : undefined} aria-label={p.label}>
                      {p.icon}
                      <span className="side-text">{p.label}</span>
                      {count > 0 && (
                        <span key={count} className="side-count num" title="Bekleyen talep">{count}</span>
                      )}
                    </a>
                  </Tooltip>
                );
              })}
            </div>
          );
        })}
      </nav>
      <a className="side-user" href="#ayarlar?bolum=profil" title={collapsed ? name : 'Profil ayarları'}>
        <Avatar name={name} />
        <span className="side-text">
          {name}
          <small>{roleLabel(user.roles[0])}</small>
        </span>
      </a>
      {canExpand && (
        <button
          type="button"
          className="side-toggle"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Menüyü genişlet' : 'Menüyü daralt'}
          onClick={() => setPreferences({ sidebarCollapsed: !collapsed })}
        >
          {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          <span className="side-text">Menüyü daralt</span>
        </button>
      )}
    </aside>
  );
};
