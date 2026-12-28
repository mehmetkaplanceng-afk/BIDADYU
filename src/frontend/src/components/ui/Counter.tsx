import React, { useEffect, useRef, useState } from 'react';
import { isReducedMotion } from '../../lib/preferences';

const DURATION = 600;

/** Değer değişince eskisinden yenisine sayar. */
export const Counter: React.FC<{ value: number }> = ({ value }) => {
  const [shown, setShown] = useState(() => (isReducedMotion() ? value : 0));
  const from = useRef(shown);

  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const began = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = isReducedMotion() || document.hidden ? 1 : Math.min(1, (now - began) / DURATION);
      from.current = Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    // Arka plandaki sekmede kare çizilmez; sayı yarım kalmasın
    const settle = setTimeout(() => {
      from.current = value;
      setShown(value);
    }, DURATION + 100);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [value]);

  return <span className="num">{shown.toLocaleString('tr-TR')}</span>;
};
