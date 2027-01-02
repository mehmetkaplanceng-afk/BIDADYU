import { useCallback, useMemo, useState } from 'react';
import { isRecent, jobSummary } from '../lib/deployments';
import { parseUtc, plainText } from '../lib/format';
import { isLow, licenseProblem } from '../lib/inventory';
import type { Tone } from '../components/Status';
import { useData } from './useData';
import { useAuthConfig } from './useAuthConfig';
import { usePermissions } from './usePermissions';

export interface Note {
  id: string;
  tone: Tone;
  title: string;
  text: string;
  /** Milisaniye; zamanı bilinmeyen süregelen durumlarda null */
  at: number | null;
  href: string;
}

const KEY = 'bidadyu:okunan-bildirimler';

const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};

/**
 * Bildirimler mevcut kayıtlardan üretilir. "Okundu" bilgisi yalnızca bu tarayıcıda tutulur:
 * sunucudaki okundu adresi talebi "ilgileniliyor" yapıyor, bakmak bunu tetiklememeli.
 */
export const useNotes = () => {
  const { tickets, computers, deployments, stock, licenses } = useData();
  const { isSuperAdmin, canAdminister } = usePermissions();
  const config = useAuthConfig();
  const [seen, setSeen] = useState(readSeen);

  const notes = useMemo(() => {
    const list: Note[] = [];
    if (isSuperAdmin && config?.passwordResetEnabled === false) {
      list.push({
        id: 's:eposta', tone: 'wait', title: 'E-posta gönderimi kapalı',
        text: 'Kullanıcılar şifrelerini kendileri sıfırlayamaz.', at: null, href: '#ayarlar?bolum=eposta',
      });
    }
    for (const c of computers.data ?? []) {
      if (c.status !== 'Pending') continue;
      list.push({
        id: `c:${c.id}`, tone: 'wait', title: `${c.hostname} onay bekliyor`,
        text: c.ipAddress ?? 'Yeni bilgisayar', at: null, href: `#bilgisayarlar?ac=${c.id}`,
      });
    }
    for (const s of (stock.data ?? []).filter(isLow)) {
      list.push({
        id: `m:${s.id}:${s.quantity === 0}`, tone: s.quantity ? 'wait' : 'bad', title: s.quantity ? `${s.name} azaldı` : `${s.name} bitti`,
        text: `Stokta ${s.quantity} ${s.unit}, alt sınır ${s.minQuantity}`, at: null, href: `#stok?ac=${s.id}`,
      });
    }
    for (const l of licenses.data ?? []) {
      const problem = licenseProblem(l);
      if (problem) list.push({ id: `l:${l.id}:${l.expiresOn}:${l.seats}`, tone: 'wait', title: `${l.name} lisansı`, text: problem, at: null, href: `#lisanslar?ac=${l.id}` });
    }
    const events: Note[] = [];
    for (const t of tickets.all ?? []) {
      if (t.status !== 'Pending') continue;
      // Başkasına atanan talep personele bildirilmez, yönetici hepsini görür
      if (!canAdminister && t.assignedToId && !t.assignedToMe) continue;
      events.push({
        id: `t:${t.id}`, tone: 'busy', title: t.assignedToMe ? `Size atandı: ${plainText(t.title)}` : plainText(t.title), text: t.message,
        at: parseUtc(t.createdAt).getTime(), href: `#talepler?ac=${t.id}`,
      });
    }
    for (const d of deployments.data ?? []) {
      const s = jobSummary(d);
      if (!isRecent(d) || (s.failed === 0 && !s.done)) continue;
      const ended = d.targetComputers.map((t) => (t.completedAt ? parseUtc(t.completedAt).getTime() : 0));
      events.push({
        id: `d:${d.id}:${s.failed}:${s.done}`,
        tone: s.failed ? 'bad' : 'ok',
        title: `${d.softwareName} ${d.version}`,
        text: s.failed ? `${s.failed} bilgisayarda başarısız oldu` : `${s.success} bilgisayarda tamamlandı`,
        at: Math.max(parseUtc(d.createdAt).getTime(), ...ended),
        href: `#dagitimlar?takip=${d.id}`,
      });
    }
    return [...list, ...events.sort((a, b) => b.at! - a.at!)];
  }, [tickets.all, computers.data, deployments.data, stock.data, licenses.data, isSuperAdmin, canAdminister, config]);

  const unread = useMemo(() => new Set(notes.filter((n) => !seen.includes(n.id)).map((n) => n.id)), [notes, seen]);

  const markSeen = useCallback(
    (ids: string[]) => {
      // Artık var olmayan kayıtların izi tutulmaz
      const current = new Set(notes.map((n) => n.id));
      const next = [...new Set([...readSeen(), ...ids])].filter((id) => current.has(id));
      localStorage.setItem(KEY, JSON.stringify(next));
      setSeen(next);
    },
    [notes],
  );

  return { notes, unread, markSeen };
};
