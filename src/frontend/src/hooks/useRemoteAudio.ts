import { useCallback, useEffect, useRef } from 'react';
import api from '../services/api';

const RATE = 24_000;
const BUFFER = 0.25; // ağdaki dalgalanma için saniye
const MAX_DELAY = 1.2;

/** Uzaktaki bilgisayarın sesini çalar. Tarayıcı sesi ancak bir tıklamayla açtığı için önce prepare çağrılır. */
export const useRemoteAudio = (session: string | null, enabled: boolean) => {
  const context = useRef<AudioContext | null>(null);

  const prepare = useCallback(() => {
    context.current ??= new AudioContext({ sampleRate: RATE });
    void context.current.resume();
  }, []);

  useEffect(
    () => () => {
      void context.current?.close();
      context.current = null;
    },
    [],
  );

  useEffect(() => {
    const audio = context.current;
    if (!session || !enabled || !audio) return;
    const abort = new AbortController();
    const playing = new Set<AudioBufferSourceNode>();

    const run = async () => {
      let after = 0;
      let playAt = 0;
      while (!abort.signal.aborted) {
        try {
          const { data, headers } = await api.get<ArrayBuffer>(`/Screen/${session}/audio`, {
            params: { after }, responseType: 'arraybuffer', signal: abort.signal,
          });
          after = Number(headers['x-audio']);
          if (data.byteLength === 0 || playAt > audio.currentTime + MAX_DELAY) continue; // geride kalındı, parça atlanır
          const samples = new Int16Array(data);
          const buffer = audio.createBuffer(1, samples.length, RATE);
          const channel = buffer.getChannelData(0);
          for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
          const source = audio.createBufferSource();
          source.buffer = buffer;
          source.connect(audio.destination);
          if (playAt < audio.currentTime + 0.02) playAt = audio.currentTime + BUFFER;
          source.start(playAt);
          playAt += buffer.duration;
          playing.add(source);
          source.onended = () => playing.delete(source);
        } catch {
          if (!abort.signal.aborted) await new Promise((done) => setTimeout(done, 1000));
        }
      }
    };
    void run();
    return () => {
      abort.abort();
      playing.forEach((s) => s.stop());
    };
  }, [session, enabled]);

  return prepare;
};
