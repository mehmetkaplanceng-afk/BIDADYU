import React from 'react';
import { Alert, Button } from 'antd';

/** Bir sayfadaki beklenmeyen hata menüyü ve diğer sayfaları kapatmaz. */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Alert
        type="error"
        showIcon
        title="Bu sayfa gösterilemedi"
        description="Beklenmeyen bir hata oluştu. Sayfayı yenileyin; sürerse sistem yöneticisine bildirin."
        action={<Button onClick={() => window.location.reload()}>Sayfayı yenile</Button>}
      />
    );
  }
}
