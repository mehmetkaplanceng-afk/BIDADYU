import React, { useState } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import { AuthLayout } from '../components/AuthLayout';
import { Recaptcha } from '../components/Recaptcha';
import { useAuthConfig } from '../hooks/useAuthConfig';
import api, { errorText, saveSession } from '../services/api';

export const LoginPage: React.FC<{ onLogin: () => void }> = ({ onLogin }) => {
  const config = useAuthConfig();
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (values: { username: string; password: string }) => {
    if (config?.recaptchaSiteKey && !recaptchaToken) {
      setError('"Ben robot değilim" kutusunu işaretleyin.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/Auth/login', { ...values, recaptchaToken });
      saveSession(res.data);
      onLogin();
    } catch (err) {
      setError(errorText(err, 'Giriş yapılamadı.'));
      setRecaptchaToken(null);
      setAttempt((n) => n + 1);
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="Giriş yapın" description="Bilgisayar ve yazılım yönetim paneli">
      <Form layout="vertical" size="large" requiredMark={false} onFinish={submit}>
        <Form.Item
          name="username"
          label="Kullanıcı adı veya e-posta"
          rules={[{ required: true, message: 'Kullanıcı adınızı veya e-posta adresinizi girin.' }]}
        >
          <Input autoComplete="username" autoCapitalize="none" autoFocus />
        </Form.Item>
        <Form.Item name="password" label="Şifre" rules={[{ required: true, message: 'Şifrenizi girin.' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        {config?.recaptchaSiteKey && (
          <Recaptcha key={attempt} siteKey={config.recaptchaSiteKey} onChange={setRecaptchaToken} />
        )}
        {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" loading={loading} block>
          Giriş yap
        </Button>
        <a className="login-link" href="#sifremi-unuttum">Şifremi unuttum</a>
      </Form>
    </AuthLayout>
  );
};
