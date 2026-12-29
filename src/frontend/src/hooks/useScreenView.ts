import { useEffect, useRef, useState } from 'react';
import api, { errorText } from '../services/api';

export type ScreenPhase = 'connecting' | 'waiting' | 'active' | 'blocked' | 'ended';

interface ScreenStatus {
  state: 'Requested' | 'Active' | 'Ended';
  blocked: boolean;
  reason: string | null;
}

export type Grant = 'Off' | 'Requested' | 'On' | 'Refused';

export interface ScreenExtras {
  control: Grant;
  audio: Grant;
  /** old: agent desteklemiyor, open: sunucuya şifresiz bağlanıyor */
  agent: 'old' | 'open' | 'private';
  screens: number;
}

const NO_EXTRAS: ScreenExtras = { control: 'Off', audio: 'Off', agent: 'old', screens: 1 };

const STATE_CODE = { Requested: 0, Active: 1, Ended: 2 };

/** Ekran izleme oturumunu açar, kareleri tuvale çizer; bileşen kapanınca oturumu da kapatır. */
export const useScreenView = (computerId: string) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<ScreenPhase>('connecting');
  const [reason, setReason] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [hasImage, setHasImage] = useState(false);
  const [session, setSession] = useState<string | null>(null);
  const [extras, setExtras] = useState(NO_EXTRAS);

  useEffect(() => {
    const abort = new AbortController();
    let id: string | null = null;
    const stop = () => {
      if (id) void api.delete(`/Screen/${id}`).catch(() => undefined);
      id = null;
      setSession(null);
    };

    const run = async () => {
      try {
        id = (await api.post('/Screen', { computerId })).data.id;
        if (abort.signal.aborted) return stop();
        setSession(id);
        setPhase('waiting');

        let known: ScreenStatus = { state: 'Requested', blocked: false, reason: null };
        let after = 0;
        let knownExtras = '';
        while (!abort.signal.aborted) {
          const { data, headers } = await api.get<Blob>(`/Screen/${id}`, {
            params: { after, state: STATE_CODE[known.state], blocked: known.blocked, extras: knownExtras },
            responseType: 'blob',
            signal: abort.signal,
          });
          if (headers['x-extras'] !== knownExtras) {
            knownExtras = String(headers['x-extras']);
            const [control, audio, agent, screens] = knownExtras.split(',');
            setExtras({ control: control as Grant, audio: audio as Grant, agent: agent as ScreenExtras['agent'], screens: Number(screens) });
          }
          if (data.type.startsWith('image/')) {
            after = Number(headers['x-frame']);
            known = { ...known, state: 'Active' };
            const image = await createImageBitmap(data);
            const target = canvas.current;
            if (target) {
              target.width = image.width;
              target.height = image.height;
              target.getContext('2d')?.drawImage(image, 0, 0);
            }
            image.close();
            setHasImage(true);
            if (!known.blocked) setPhase('active');
            continue;
          }
          known = JSON.parse(await data.text());
          if (known.state === 'Ended') {
            id = null;
            setSession(null);
            setReason(known.reason ?? 'Bağlantı kapandı.');
            setPhase('ended');
            return;
          }
          setPhase(known.state === 'Requested' ? 'waiting' : known.blocked ? 'blocked' : 'active');
        }
      } catch (err) {
        if (abort.signal.aborted) return;
        stop();
        setReason(errorText(err, 'Ekran izleme bağlantısı koptu.'));
        setPhase('ended');
      }
    };

    // Geliştirme kipindeki çift çalıştırmada boş istek gitmesin
    const timer = window.setTimeout(run, 0);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
      stop();
    };
  }, [computerId, attempt]);

  const retry = () => {
    setPhase('connecting');
    setHasImage(false);
    setExtras(NO_EXTRAS);
    setAttempt((n) => n + 1);
  };

  return { canvas, phase, reason, hasImage, session, extras, retry };
};
