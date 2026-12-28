import { useEffect, useRef, useState } from 'react';

const VISIBLE_MS = 2400;

/**
 * Yenilemeler arasında eklenen veya imzası değişen kayıtları kısa süreliğine işaretler.
 * İlk yüklemede hiçbir şeyi işaretlemez; böylece her yenilemede bütün liste canlanmaz.
 */
export const useRecentChanges = <T>(items: T[] | null, idOf: (item: T) => string, signatureOf: (item: T) => string) => {
  const known = useRef<Map<string, string> | null>(null);
  const [changes, setChanges] = useState<ReadonlyMap<string, 'new' | 'changed'>>(new Map());
  const read = useRef({ idOf, signatureOf });

  useEffect(() => {
    if (!items) return;
    const next = new Map(items.map((item) => [read.current.idOf(item), read.current.signatureOf(item)]));
    const previous = known.current;
    known.current = next;
    if (!previous) return;
    const found = new Map<string, 'new' | 'changed'>();
    for (const [id, signature] of next) {
      if (!previous.has(id)) found.set(id, 'new');
      else if (previous.get(id) !== signature) found.set(id, 'changed');
    }
    if (found.size === 0) return;
    const show = setTimeout(() => setChanges(found), 0);
    setTimeout(() => setChanges((current) => (current === found ? new Map() : current)), VISIBLE_MS);
    return () => clearTimeout(show);
  }, [items]);

  return changes;
};
