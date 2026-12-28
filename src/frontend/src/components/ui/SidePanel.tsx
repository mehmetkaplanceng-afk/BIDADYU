import React, { useState } from 'react';
import { Button, Drawer, Modal } from 'antd';
import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons';
import { useIsMobile } from '../../hooks/useIsMobile';

interface Props {
  open: boolean;
  title: React.ReactNode;
  onClose: () => void;
  /** Başlığın sağındaki düğmeler */
  extra?: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
  /** Tam ekran düğmesi ve sürükleyerek genişletme */
  expandable?: boolean;
  /** true ise kapanmadan önce sorulur */
  dirty?: () => boolean;
  children: React.ReactNode;
}

/** Masaüstünde sağdan, telefonda alttan açılan panel */
export const SidePanel: React.FC<Props> = ({ open, title, onClose, extra, footer, width = 560, expandable, dirty, children }) => {
  const mobile = useIsMobile();
  const [full, setFull] = useState(false);
  const [dragged, setDragged] = useState<number | null>(null);

  const close = () => {
    if (!dirty?.()) {
      onClose();
      return;
    }
    Modal.confirm({
      title: 'Kaydedilmemiş değişiklikler var',
      content: 'Paneli kapatırsanız yazdıklarınız silinir.',
      okText: 'Kapat',
      okButtonProps: { danger: true },
      cancelText: 'Düzenlemeye dön',
      onOk: onClose,
    });
  };

  return (
    <Drawer
      open={open}
      title={title}
      onClose={close}
      destroyOnHidden
      placement={mobile ? 'bottom' : 'right'}
      size={mobile ? '88%' : full ? '100vw' : (dragged ?? `min(${width}px, 94vw)`)}
      resizable={expandable && !mobile && !full ? { onResize: (size) => setDragged(Math.max(420, size)) } : false}
      className={mobile ? 'sheet' : 'side-panel'}
      footer={footer}
      extra={
        <span className="panel-tools">
          {extra}
          {expandable && !mobile && (
            <Button
              type="text"
              aria-label={full ? 'Paneli küçült' : 'Tam ekran göster'}
              title={full ? 'Paneli küçült' : 'Tam ekran göster'}
              icon={full ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
              onClick={() => setFull(!full)}
            />
          )}
        </span>
      }
    >
      {children}
    </Drawer>
  );
};
