import { useEffect, type RefObject } from 'react';
import api from '../services/api';

interface InputEvent {
  t: 'm' | 'd' | 'u' | 'w' | 'k' | 'r' | 's';
  x: number;
  y: number;
  b: number;
  d: number;
  c: string | null;
}

/** Olayları sırayla gönderir; istek yoldayken gelen fare hareketlerinin yalnızca sonuncusu tutulur. */
const createSender = (session: string) => {
  let queue: InputEvent[] = [];
  let sending = false;
  const flush = async () => {
    if (sending) return;
    sending = true;
    while (queue.length) {
      const batch = queue.splice(0, 150);
      try {
        await api.post(`/Screen/${session}/input`, batch);
      } catch {
        queue = []; // izin kapandıysa eski olaylar sonradan uygulanmasın
      }
    }
    sending = false;
  };
  return (event: Partial<InputEvent> & Pick<InputEvent, 't'>) => {
    if (event.t === 'm' && queue.at(-1)?.t === 'm') queue.pop();
    queue.push({ x: -1, y: -1, b: 0, d: 0, c: null, ...event });
    void flush();
  };
};

export const nextScreen = (session: string) => api.post(`/Screen/${session}/input`, [{ t: 's', x: 0, y: 0, b: 0, d: 0, c: null }]);

/** Tuvaldeki fare ve klavyeyi uzaktaki bilgisayara iletir. */
export const useRemoteInput = (canvas: RefObject<HTMLCanvasElement | null>, session: string | null, enabled: boolean) => {
  useEffect(() => {
    const target = canvas.current;
    if (!target || !session || !enabled) return;
    const send = createSender(session);
    const keys = new Set<string>();

    const place = (e: MouseEvent) => {
      const box = target.getBoundingClientRect();
      return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height };
    };
    const onMove = (e: PointerEvent) => send({ t: 'm', ...place(e) });
    const onDown = (e: PointerEvent) => {
      if (e.button > 2) return;
      e.preventDefault();
      target.focus();
      target.setPointerCapture(e.pointerId);
      send({ t: 'd', b: e.button, ...place(e) });
    };
    const onUp = (e: PointerEvent) => e.button <= 2 && send({ t: 'u', b: e.button, ...place(e) });
    const onCancel = (e: PointerEvent) => [0, 1, 2].forEach((b) => send({ t: 'u', b, ...place(e) }));
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pixels = e.deltaMode === 0 ? e.deltaY : e.deltaY * 40;
      send({ t: 'w', d: Math.max(-1200, Math.min(1200, Math.round(-pixels * 1.2))), ...place(e) });
    };
    const onMenu = (e: Event) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation(); // paneldeki kısayollar çalışmasın
      keys.add(e.code);
      send({ t: 'k', c: e.code });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (keys.delete(e.code)) send({ t: 'r', c: e.code });
      // Windows, PrintScreen için yalnızca "kalktı" olayı gönderir
      else if (e.code === 'PrintScreen') {
        send({ t: 'k', c: e.code });
        send({ t: 'r', c: e.code });
      }
    };
    // Başka pencereye geçilince Alt veya Ctrl uzakta basılı kalmasın
    const releaseKeys = () => {
      keys.forEach((c) => send({ t: 'r', c }));
      keys.clear();
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerdown', onDown);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onCancel);
    target.addEventListener('wheel', onWheel, { passive: false });
    target.addEventListener('contextmenu', onMenu);
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('blur', releaseKeys);
    target.focus();
    return () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerdown', onDown);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onCancel);
      target.removeEventListener('wheel', onWheel);
      target.removeEventListener('contextmenu', onMenu);
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('blur', releaseKeys);
    };
  }, [canvas, session, enabled]);
};
