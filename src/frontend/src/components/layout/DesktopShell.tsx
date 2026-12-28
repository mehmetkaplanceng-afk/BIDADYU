import React, { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePermissions } from '../../hooks/usePermissions';
import { useRoute } from '../../hooks/useHash';
import { usePreferences } from '../../lib/preferences';
import { ErrorBoundary } from '../ErrorBoundary';
import { Loading } from '../Page';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { ShortcutHelp, Topbar } from './Topbar';
import { pagesFor } from './navigation';
import { PAGES } from './pages';

const narrow = window.matchMedia('(max-width: 1179px)');
const onNarrowChange = (listener: () => void) => {
  narrow.addEventListener('change', listener);
  return () => narrow.removeEventListener('change', listener);
};

const JUMPS: Record<string, string> = { g: 'genel', b: 'bilgisayarlar', t: 'talepler', d: 'dagitimlar' };

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export const DesktopShell: React.FC = () => {
  const can = usePermissions();
  const { page: requested, params } = useRoute();
  const { sidebarCollapsed } = usePreferences();
  const isNarrow = useSyncExternalStore(onNarrowChange, () => narrow.matches);
  const [searching, setSearching] = useState(false);
  const [helping, setHelping] = useState(false);
  const main = useRef<HTMLElement>(null);
  const scrolls = useRef(new Map<string, number>());
  const page = pagesFor(can).some((p) => p.key === requested) ? requested : 'genel';
  const view = page === 'dagitimlar' ? (params.has('takip') || params.has('ac') ? 'takip' : params.has('yeni') || params.has('paket') ? 'yeni' : '') : '';
  const PageComponent = PAGES[page];

  // Her sayfa bırakıldığı yerden devam eder
  useLayoutEffect(() => {
    const element = main.current!;
    const positions = scrolls.current;
    const key = `${page}/${view}`;
    element.scrollTop = positions.get(key) ?? 0;
    const onScroll = () => positions.set(key, element.scrollTop);
    element.addEventListener('scroll', onScroll, { passive: true });
    return () => element.removeEventListener('scroll', onScroll);
  }, [page, view]);

  useEffect(() => {
    let waitingSince = 0;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearching((open) => !open);
        return;
      }
      // Açık pencere veya paneldeyken tek tuşlu kısayollar çalışmaz
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('.ant-modal-wrap:not([style*="none"]), .ant-drawer-open')) return;
      const key = e.key.toLowerCase();
      if (Date.now() - waitingSince < 1200 && JUMPS[key]) {
        waitingSince = 0;
        window.location.hash = JUMPS[key];
      } else if (key === 'g') waitingSince = Date.now();
      else if (key === '/') {
        e.preventDefault();
        setSearching(true);
      } else if (key === '?') setHelping(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="shell">
      <a className="skip-link" href="#icerik" onClick={(e) => { e.preventDefault(); main.current?.focus(); }}>İçeriğe geç</a>
      <Sidebar page={page} collapsed={sidebarCollapsed || isNarrow} canExpand={!isNarrow} />
      <div className="workspace">
        <Topbar
          page={page}
          detail={view === 'takip' ? 'Dağıtım takibi' : view === 'yeni' ? 'Yeni dağıtım' : undefined}
          onSearch={() => setSearching(true)}
          onHelp={() => setHelping(true)}
        />
        <main className="content" ref={main} tabIndex={-1}>
          <Suspense fallback={<Loading />}>
            <div className="page-enter" key={`${page}/${view}`}>
              <ErrorBoundary><PageComponent /></ErrorBoundary>
            </div>
          </Suspense>
        </main>
      </div>
      <CommandPalette open={searching} onClose={() => setSearching(false)} />
      <ShortcutHelp open={helping} onClose={() => setHelping(false)} />
    </div>
  );
};
