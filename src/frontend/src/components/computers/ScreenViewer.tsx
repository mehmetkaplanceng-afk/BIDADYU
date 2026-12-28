import React, { useRef } from 'react';
import { Button, Modal, Spin } from 'antd';
import { CloseOutlined, FullscreenOutlined, ReloadOutlined } from '@ant-design/icons';
import { useScreenView, type ScreenPhase } from '../../hooks/useScreenView';
import { Status } from '../Status';

const PHASES: Record<ScreenPhase, { tone: 'busy' | 'wait' | 'ok' | 'bad'; label: string }> = {
  connecting: { tone: 'busy', label: 'Bağlanıyor' },
  waiting: { tone: 'wait', label: 'Kullanıcının onayı bekleniyor' },
  active: { tone: 'ok', label: 'İzleniyor' },
  blocked: { tone: 'wait', label: 'Görüntü duraklatıldı' },
  ended: { tone: 'bad', label: 'Bağlantı kapandı' },
};

const Viewer: React.FC<{ computerId: string; hostname: string; onClose: () => void }> = ({ computerId, hostname, onClose }) => {
  const { canvas, phase, reason, hasImage, retry } = useScreenView(computerId);
  const stage = useRef<HTMLDivElement>(null);
  const live = hasImage && phase !== 'ended';
  const { tone, label } = PHASES[phase];

  return (
    <div className="screen-view">
      <header>
        <strong>{hostname}</strong>
        <span role="status"><Status tone={tone}>{label}</Status></span>
        <span className="screen-actions">
          {live && (
            <Button icon={<FullscreenOutlined />} onClick={() => void stage.current?.requestFullscreen?.()}>Tam ekran</Button>
          )}
          <Button danger={phase !== 'ended'} icon={<CloseOutlined />} onClick={onClose}>
            {phase === 'ended' ? 'Kapat' : phase === 'waiting' || phase === 'connecting' ? 'Vazgeç' : 'İzlemeyi bitir'}
          </Button>
        </span>
      </header>
      <div className="screen-stage" ref={stage}>
        <canvas ref={canvas} hidden={!live} role="img" aria-label={`${hostname} ekranı`} />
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
    </div>
  );
};

/** Kullanıcının onayıyla ekranı izler; fare ve klavye göndermez. */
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
