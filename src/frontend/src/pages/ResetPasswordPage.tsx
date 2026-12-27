import React, { useEffect, useState } from 'react';
import { Alert, Button, Form, message } from 'antd';
import { AuthLayout } from '../components/AuthLayout';
import { NewPasswordFields } from '../components/NewPasswordFields';
import api, { errorText } from '../services/api';

export const ResetPasswordPage: React.FC<{ token: string; onDone: () => void }> = ({ token: initialToken, onDone }) => {
  const [token, setToken] = useState(initialToken);
  // Aynı sekmede ikinci bir bağlantı açılırsa yenisi geçerlidir
  if (initialToken && initialToken !== token) setToken(initialToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bağlantı tarayıcı geçmişinde kalmasın
  useEffect(() => window.history.replaceState(null, '', '#sifre-sifirla'), [initialToken]);

  const submit = async (values: { newPassword: string }) => {
    setLoading(true);
    setError(null);
    try {
      await api.post('/Auth/reset-password', { token, newPassword: values.newPassword });
      message.success('Şifreniz değiştirildi. Yeni şifrenizle giriş yapın.');
      onDone();
    } catch (err) {
      setError(errorText(err, 'Şifre değiştirilemedi.'));
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Yeni şifre belirleyin" description="Şifreniz değişince diğer cihazlardaki oturumlar kapatılır.">
      {token ? (
        <Form layout="vertical" size="large" requiredMark={false} onFinish={submit}>
          <NewPasswordFields />
          {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
          <Button type="primary" htmlType="submit" loading={loading} block>
            Şifreyi değiştir
          </Button>
        </Form>
      ) : (
        <Alert type="error" title="Bağlantı eksik. E-postadaki bağlantıyı yeniden açın." />
      )}
      <a className="login-link" href="#sifremi-unuttum">Yeni bağlantı iste</a>
    </AuthLayout>
  );
};
