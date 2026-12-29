import React, { useRef } from 'react';
import { Button, Modal, Spin, message } from 'antd';
import { AimOutlined, CloseOutlined, FullscreenOutlined, LoadingOutlined, ReloadOutlined, SoundOutlined, SwapOutlined } from '@ant-design/icons';
import { useRemoteAudio } from '../../hooks/useRemoteAudio';
import { nextScreen, useRemoteInput } from '../../hooks/useRemoteInput';
import { useScreenView, type Grant, type ScreenPhase } from '../../hooks/useScreenView';
import api, { errorText } from '../../services/api';
import { Status } from '../Status';

const PHASES: Record<ScreenPhase, { tone: 'busy' | 'wait' | 'ok' | 'bad'; label: string }> = {
  connecting: { tone: 'busy', label: 'Bağlanıyor' },
  waiting: { tone: 'wait', label: 'Kullanıcının onayı bekleniyor' },
  active: { tone: 'ok', label: 'İzleniyor' },
  blocked: { tone: 'wait', label: 'Görüntü duraklatıldı' },
  ended: { tone: 'bad', label: 'Bağlantı kapandı' },
};

const CONTROL: Record<Grant, string> = { Off: 'Kontrol iste', Refused: 'Kontrol iste', Requested: 'Onay bekleniyor, vazgeç', On: 'Kontrolü bırak' };
const AUDIO: Record<Grant, string> = { Off: 'Ses iste', Refused: 'Ses iste', Requested: 'Onay bekleniyor, vazgeç', On: 'Sesi kapat' };

const Viewer: React.FC<{ computerId: string; hostname: string; onClose: () => void }> = ({ computerId, hostname, onClose }) => {
  const { canvas, phase, reason, hasImage, session, extras, retry } = useScreenView(computerId);
  const stage = useRef<HTMLDivElement>(null);
  const live = hasImage && phase !== 'ended';
  const { tone, label } = PHASES[phase];
  const controlling = live && extras.control === 'On';
  const prepareAudio = useRemoteAudio(session, extras.audio === 'On');
  useRemoteInput(canvas, session, controlling);

  const toggle = async (extra: 'control' | 'audio', grant: Grant) => {
    if (extra === 'audio' && grant !== 'On') prepareAudio();
    try {
      if (grant === 'On' || grant === 'Requested') await api.delete(`/Screen/${session}/${extra}`);
      else await api.post(`/Screen/${session}/${extra}`);
    } catch (err) {
      message.error(errorText(err, 'İstek gönderilemedi.'));
    }
  };

  const fullscreen = async () => {
    await stage.current?.requestFullscreen?.();
    // Tam ekranda Windows tuşu ve Alt+Tab da uzaktaki bilgisayara gider (Chrome ve Edge)
    if (controlling) await (navigator as { keyboard?: { lock?: () => Promise<void> } }).keyboard?.lock?.().catch(() => undefined);
    canvas.current?.focus();
  };

  // Sunucu da denetler; burada yalnızca nedeni açıklanır
  const unavailable = !window.isSecureContext
    ? 'Fare, klavye ve ses için panele https adresinden girin.'
    : extras.agent === 'old'
      ? 'Bu bilgisayardaki agent yalnızca izlemeyi destekliyor. Fare, klavye ve ses için 1.4.0 veya üstü gerekir.'
      : extras.agent === 'open'
        ? 'Bu bilgisayardaki agent sunucuya şifresiz bağlanıyor. Fare, klavye ve ses için https adresiyle bağlanmalı.'
        : null;
  const refused = [extras.control === 'Refused' && 'fare ve klavye', extras.audio === 'Refused' && 'ses'].filter(Boolean).join(', ');

  return (
    <div className="screen-view">
      <header>
        <strong>{hostname}</strong>
        <span role="status"><Status tone={tone}>{label}</Status></span>
        <span className="screen-actions">
          {live && !unavailable && (
            <>
              <Button type={controlling ? 'primary' : 'default'} icon={extras.control === 'Requested' ? <LoadingOutlined /> : <AimOutlined />} onClick={() => toggle('control', extras.control)}>
                {CONTROL[extras.control]}
              </Button>
              <Button type={extras.audio === 'On' ? 'primary' : 'default'} icon={extras.audio === 'Requested' ? <LoadingOutlined /> : <SoundOutlined />} onClick={() => toggle('audio', extras.audio)}>
                {AUDIO[extras.audio]}
              </Button>
              {controlling && extras.screens > 1 && (
                <Button icon={<SwapOutlined />} onClick={() => void nextScreen(session!).catch(() => undefined)}>Diğer ekran</Button>
              )}
            </>
          )}
          {live && <Button icon={<FullscreenOutlined />} onClick={() => void fullscreen()}>Tam ekran</Button>}
          <Button danger={phase !== 'ended'} icon={<CloseOutlined />} onClick={onClose}>
            {phase === 'ended' ? 'Kapat' : phase === 'waiting' || phase === 'connecting' ? 'Vazgeç' : 'İzlemeyi bitir'}
          </Button>
        </span>
      </header>
      <div className="screen-stage" ref={stage}>
        <canvas
          ref={canvas}
          hidden={!live}
          tabIndex={controlling ? 0 : undefined}
          data-control={controlling || undefined}
          role={controlling ? 'application' : 'img'}
          aria-label={controlling ? `${hostname} ekranı, fare ve klavye bu bilgisayara gidiyor` : `${hostname} ekranı`}
        />
        {phase === 'blocked' && (
          <p className="screen-note">Ekran kilitli veya Windows izin penceresi açık. Kapanınca görüntü devam eder.</p>
        )}
        {(phase === 'connecting' || phase === 'waiting' || (phase === 'active' && !hasImage)) && (
          <div className="screen-message">
            <Spin />
            <p>
              {phase === 'waiting'
                ? 'Bilgisayarda izin penceresi açıldı. Kullanıcı "İzin ver" derse ekran burada görünecek.'
                : 'Bilgisayara bağlanılıyor.'}
            </p>
          </div>
        )}
        {phase === 'ended' && (
          <div className="screen-message">
            <p>{reason}</p>
            <Button type="primary" icon={<ReloadOutlined />} onClick={retry}>Yeniden iste</Button>
          </div>
        )}
      </div>
      {live && (unavailable || refused || controlling) && (
        <p className="screen-hint" role="status">
          {unavailable ??
            (refused
              ? `Kullanıcı izin vermedi veya kapattı: ${refused}. Yeniden isteyebilirsiniz.`
              : 'Fare ve klavyeniz bu bilgisayara gidiyor. Yönetici olarak çalışan pencerelere ve Windows izin ekranına tıklanamaz.')}
        </p>
      )}
    </div>
  );
};

/** Kullanıcının onayıyla ekranı izler; fare, klavye ve ses için ayrıca onay istenir. */
export const ScreenViewer: React.FC<{ computerId: string; hostname: string; open: boolean; onClose: () => void }> = ({ open, ...props }) => (
  <Modal
    open={open}
    onCancel={props.onClose}
    footer={null}
    closable={false}
    mask={{ closable: false }}
    destroyOnHidden
    width="min(1500px, 96vw)"
    centered
    className="screen-modal"
    aria-label={`${props.hostname} ekranı`}
  >
    <Viewer {...props} />
  </Modal>
);
