import { useEffect, useRef, useState, type RefObject } from 'react';

const TRIGGER = 72;

/** Listenin en üstündeyken aşağı çekince yeniler. Dönen değer çekilen mesafedir. */
export const usePullToRefresh = (element: RefObject<HTMLElement | null>, onRefresh: () => Promise<unknown>) => {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = useRef(onRefresh);

  useEffect(() => {
    refresh.current = onRefresh;
  });

  useEffect(() => {
    const target = element.current;
    if (!target) return;
    let startY: number | null = null;
    let distance = 0;
    const start = (e: TouchEvent) => {
      startY = target.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (startY === null) return;
      distance = target.scrollTop > 0 ? 0 : Math.min(110, Math.max(0, (e.touches[0].clientY - startY) * 0.5));
      setPull(distance);
    };
    const end = async () => {
      const enough = distance >= TRIGGER;
      startY = null;
      distance = 0;
      setPull(0);
      if (!enough) return;
      setRefreshing(true);
      await refresh.current();
      setRefreshing(false);
    };
    target.addEventListener('touchstart', start, { passive: true });
    target.addEventListener('touchmove', move, { passive: true });
    target.addEventListener('touchend', end);
    target.addEventListener('touchcancel', end);
    return () => {
      target.removeEventListener('touchstart', start);
      target.removeEventListener('touchmove', move);
      target.removeEventListener('touchend', end);
      target.removeEventListener('touchcancel', end);
    };
  }, [element]);

  return { pull, refreshing, ready: pull >= TRIGGER };
};
