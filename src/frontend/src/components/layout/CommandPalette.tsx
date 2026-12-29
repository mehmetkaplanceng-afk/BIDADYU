import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from 'antd';
import { BulbOutlined, ClockCircleOutlined, KeyOutlined, PlusOutlined, SearchOutlined, SendOutlined, UploadOutlined } from '@ant-design/icons';
import { useData } from '../../hooks/useData';
import { usePermissions } from '../../hooks/usePermissions';
import { matches, plainText } from '../../lib/format';
import { categoryOf } from '../../lib/inventory';
import { isDark, setPreferences } from '../../lib/preferences';
import { recentItems } from '../../lib/recent';
import { AssetStatus, ComputerStatus, TicketStatus } from '../Status';
import { Kbd, SoftwareIcon } from '../ui/bits';
import { pagesFor } from './navigation';

interface Command {
  id: string;
  group: string;
  title: string;
  text?: string;
  icon: React.ReactNode;
  side?: React.ReactNode;
  run: string | (() => void);
}

const LIMIT = 6;

export const CommandPalette: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => (
  <Modal
    open={open}
    onCancel={onClose}
    footer={null}
    closable={false}
    destroyOnHidden
    width={640}
    style={{ top: 88 }}
    className="palette"
    aria-label="Arama ve hızlı komutlar"
  >
    <Palette onClose={onClose} />
  </Modal>
);

const Palette: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { computers, software, packages, tickets, assets, stock, onChangePassword } = useData();
  const can = usePermissions();
  const [text, setText] = useState('');
  const query = useDeferredValue(text.trim());
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const commands = useMemo(() => {
    const pages: Command[] = pagesFor(can).map((p) => ({ id: `p:${p.key}`, group: 'Sayfalar', title: p.label, icon: p.icon, run: `#${p.key}` }));
    const actions: Command[] = [
      ...(can.canOperate
        ? [
            { id: 'a:kur', group: 'Komutlar', title: 'Program kur', icon: <SendOutlined />, run: '#dagitimlar?yeni=1' },
            { id: 'a:yukle', group: 'Komutlar', title: 'Paket yükle', icon: <UploadOutlined />, run: '#paketler?yeni=1' },
            { id: 'a:talep', group: 'Komutlar', title: 'Talep kaydet', icon: <PlusOutlined />, run: '#talepler?yeni=1' },
            { id: 'a:demirbas', group: 'Komutlar', title: 'Demirbaş ekle', icon: <PlusOutlined />, run: '#envanter?yeni=1' },
          ]
        : []),
      {
        id: 'a:tema', group: 'Komutlar', title: isDark() ? 'Açık temaya geç' : 'Koyu temaya geç', icon: <BulbOutlined />,
        run: () => setPreferences({ theme: isDark() ? 'light' : 'dark' }),
      },
      { id: 'a:sifre', group: 'Komutlar', title: 'Şifre değiştir', icon: <KeyOutlined />, run: onChangePassword },
    ];
    if (!query) {
      const recent = recentItems().map((r): Command => ({ id: `r:${r.href}`, group: 'Son açılanlar', title: r.title, icon: <ClockCircleOutlined />, run: r.href }));
      return [...recent, ...actions, ...pages];
    }
    const bare = query.replace(/[:-]/g, '');
    const found: Command[] = [
      ...(computers.data ?? [])
        .filter((c) => matches(c.hostname, query) || matches(c.ipAddress, query) || (bare.length > 3 && matches(c.macAddress?.replace(/[:-]/g, ''), bare)))
        .slice(0, LIMIT)
        .map((c) => ({
          id: c.id, group: 'Bilgisayarlar', title: c.hostname, text: c.ipAddress ?? undefined,
          icon: pages.find((p) => p.id === 'p:bilgisayarlar')?.icon, side: <ComputerStatus status={c.status} />, run: `#bilgisayarlar?ac=${c.id}`,
        })),
      ...(tickets.all ?? [])
        .filter((t) => matches(t.title, query) || matches(t.message, query))
        .slice(0, LIMIT)
        .map((t) => ({
          id: t.id, group: 'Destek talepleri', title: plainText(t.title), text: t.message,
          icon: pages.find((p) => p.id === 'p:talepler')?.icon, side: <TicketStatus status={t.status} />, run: `#talepler?ac=${t.id}`,
        })),
      ...(assets.data ?? [])
        .filter((a) => [a.name, a.tag, a.serialNumber, a.assignedTo, a.ipAddress].some((text) => matches(text, query)))
        .slice(0, LIMIT)
        .map((a) => ({
          id: a.id, group: 'Demirbaşlar', title: a.name, text: [a.tag, a.assignedTo, a.location].filter(Boolean).join(', ') || undefined,
          icon: categoryOf(a.category).icon, side: <AssetStatus status={a.status} />, run: `#envanter?ac=${a.id}`,
        })),
      ...(stock.data ?? [])
        .filter((s) => matches(s.name, query) || matches(s.usedWith, query))
        .slice(0, LIMIT)
        .map((s) => ({
          id: s.id, group: 'Sarf malzemeler', title: s.name, text: `${s.quantity} ${s.unit}`,
          icon: pages.find((p) => p.id === 'p:stok')?.icon, run: `#stok?ac=${s.id}`,
        })),
      ...(software.data ?? [])
        .filter((s) => matches(s.name, query) || matches(s.publisher, query))
        .slice(0, LIMIT)
        .map((s) => ({
          id: s.id, group: 'Yazılımlar', title: s.name, text: s.publisher || undefined,
          icon: <SoftwareIcon name={s.name} size={24} />, run: `#yazilimlar?ac=${s.id}`,
        })),
      ...(packages.data ?? [])
        .filter((p) => matches(p.fileName, query) || matches(p.softwareName, query))
        .slice(0, LIMIT)
        .map((p) => ({
          id: p.id, group: 'Paketler', title: p.fileName, text: `${p.softwareName} ${p.version}`,
          icon: pages.find((x) => x.id === 'p:paketler')?.icon, run: `#paketler?ac=${p.id}`,
        })),
    ];
    return [...found, ...[...actions, ...pages].filter((c) => matches(c.title, query))];
  }, [query, can, computers.data, software.data, packages.data, tickets.all, assets.data, stock.data, onChangePassword]);

  const selected = Math.min(index, commands.length - 1);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const run = (command: Command) => {
    onClose();
    if (typeof command.run === 'string') window.location.hash = command.run;
    else command.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step && commands.length) {
      e.preventDefault();
      setIndex((selected + step + commands.length) % commands.length);
    } else if (e.key === 'Enter' && commands[selected]) {
      e.preventDefault();
      run(commands[selected]);
    }
  };

  return (
    <>
      <label className="palette-input">
        <SearchOutlined />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={commands[selected] ? `palette-${selected}` : undefined}
          aria-label="Bilgisayar, demirbaş, talep, yazılım veya komut ara"
          placeholder="Bilgisayar, demirbaş, talep, yazılım veya komut"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setIndex(0);
          }}
          onKeyDown={onKeyDown}
        />
        <Kbd>Esc</Kbd>
      </label>
      <div className="palette-list" id="palette-list" role="listbox" ref={list}>
        {commands.map((c, i) => (
          <React.Fragment key={c.id}>
            {c.group !== commands[i - 1]?.group && <div className="palette-group" role="presentation">{c.group}</div>}
            <div
              id={`palette-${i}`}
              role="option"
              aria-selected={i === selected}
              className="palette-item"
              onMouseMove={() => i !== selected && setIndex(i)}
              onClick={() => run(c)}
            >
              <span className="palette-icon">{c.icon}</span>
              <span className="palette-title">
                {c.title}
                {c.text && <small>{c.text}</small>}
              </span>
              {c.side}
            </div>
          </React.Fragment>
        ))}
        {commands.length === 0 && <p className="palette-none">"{query}" ile eşleşen kayıt yok. Ad, IP veya MAC adresiyle deneyin.</p>}
      </div>
    </>
  );
};
