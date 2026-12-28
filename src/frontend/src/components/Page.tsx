import React from 'react';
import { Alert, Button, Skeleton } from 'antd';
import { formatTime } from '../lib/format';

interface Props {
  title: string;
  /** Sayfanın ne işe yaradığını bir cümleyle anlatır */
  description?: React.ReactNode;
  actions?: React.ReactNode;
  failed?: boolean;
  /** Gösterilen verinin alındığı zaman; hata uyarısında yazılır */
  updatedAt?: number | null;
  onRetry?: () => void;
  children: React.ReactNode;
}

export const Page: React.FC<Props> = ({ title, description, actions, failed, updatedAt, onRetry, children }) => (
  <div className="page">
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="page-actions">{actions}</div>
    </div>
    {failed && <LoadError updatedAt={updatedAt} onRetry={onRetry} />}
    {children}
  </div>
);

export const LoadError: React.FC<{ updatedAt?: number | null; onRetry?: () => void }> = ({ updatedAt, onRetry }) => (
  <Alert
    type="error"
    showIcon
    className="load-error"
    title={updatedAt ? 'Bağlantı kurulamıyor, eski bilgiler gösteriliyor' : 'Veriler alınamadı'}
    description={
      updatedAt
        ? `Son güncelleme ${formatTime(updatedAt)}. Bağlantı gelince kendiliğinden yenilenecek.`
        : 'Sunucuya ulaşılamıyor. İnternet bağlantınızı kontrol edip yeniden deneyin.'
    }
    action={onRetry && <Button onClick={onRetry}>Yeniden dene</Button>}
  />
);

const ART = {
  computers: <path d="M34 22h52a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4V26a4 4 0 0 1 4-4zM60 62v10M46 73h28M42 34h20M42 42h32" />,
  tickets: <path d="M32 28h56a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H56L42 75V64H32a5 5 0 0 1-5-5V33a5 5 0 0 1 5-5zM42 41h36M42 51h22" />,
  packages: <path d="M60 18l30 14v32L60 78 30 64V32zM30 32l30 14 30-14M60 46v32M45 25l30 14" />,
  deployments: <path d="M28 34h26v28H28zM66 24h26v20H66zM66 54h26v20H66zM54 48h6V34h6M60 48v16h6" />,
  search: <path d="M54 24a20 20 0 1 1 0 40 20 20 0 0 1 0-40zM69 59l18 18M46 44h16" />,
  done: <path d="M60 20a28 28 0 1 1 0 56 28 28 0 0 1 0-56zM47 49l9 9 17-19" />,
};

/** Boş listede ne olduğunu ve ne yapılacağını söyler. */
export const Empty: React.FC<{ art?: keyof typeof ART; children: React.ReactNode; action?: React.ReactNode }> = ({
  art = 'search',
  children,
  action,
}) => (
  <div className="empty">
    <svg viewBox="0 0 120 96" width="120" height="96" aria-hidden="true">
      <circle className="empty-disc" cx="60" cy="48" r="44" />
      {ART[art]}
    </svg>
    <p>{children}</p>
    {action}
  </div>
);

export const Loading: React.FC<{ rows?: number }> = ({ rows = 6 }) => (
  <div className="card loading" role="status" aria-label="Yükleniyor">
    <Skeleton active title={false} paragraph={{ rows }} />
  </div>
);
