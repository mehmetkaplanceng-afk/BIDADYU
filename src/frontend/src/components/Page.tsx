import React from 'react';
import { Alert } from 'antd';

interface Props {
  title: string;
  actions?: React.ReactNode;
  failed?: boolean;
  children: React.ReactNode;
}

export const Page: React.FC<Props> = ({ title, actions, failed, children }) => (
  <>
    <div className="page-head">
      <h1>{title}</h1>
      <div className="page-actions">{actions}</div>
    </div>
    {failed && <LoadError />}
    {children}
  </>
);

export const LoadError: React.FC = () => (
  <Alert type="error" title="Veriler alınamadı. Gösterilen bilgiler güncel olmayabilir." style={{ marginBottom: 12 }} />
);
