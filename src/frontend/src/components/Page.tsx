import React from 'react';
import { Alert } from 'antd';

interface Props {
  title: string;
  /** Sayfanın ne işe yaradığını bir cümleyle anlatır */
  description?: string;
  actions?: React.ReactNode;
  failed?: boolean;
  children: React.ReactNode;
}

export const Page: React.FC<Props> = ({ title, description, actions, failed, children }) => (
  <>
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="page-actions">{actions}</div>
    </div>
    {failed && <LoadError />}
    {children}
  </>
);

export const LoadError: React.FC = () => (
  <Alert type="error" title="Veriler alınamadı. Gösterilen bilgiler güncel olmayabilir." style={{ marginBottom: 12 }} />
);

/** Boş listede ne yapılacağını söyler. */
export const Empty: React.FC<{ children: React.ReactNode; action?: React.ReactNode }> = ({ children, action }) => (
  <div className="empty">
    <p>{children}</p>
    {action}
  </div>
);
