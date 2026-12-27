import React, { useState } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import { AuthLayout } from '../components/AuthLayout';
import { Recaptcha } from '../components/Recaptcha';
import { useAuthConfig } from '../hooks/useAuthConfig';
import api, { errorText } from '../services/api';

export const ForgotPasswordPage: React.FC = () => {
  const config = useAuthConfig();
  const [recaptchaToken, setRecaptchaToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (values: { account: string }) => {
    if (config?.recaptchaSiteKey && !recaptchaToken) {
      setError('"Ben robot değilim" kutusunu işaretleyin.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await api.post('/Auth/forgot-password', { ...values, recaptchaToken });
      setSent(true);
    } catch (err) {
      setError(errorText(err, 'İstek gönderilemedi.'));
      setRecaptchaToken(null);
      setAttempt((n) => n + 1);
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout
        title="E-postanızı kontrol edin"
        description="Bilgiler kayıtlıysa sıfırlama bağlantısını gönderdik. Bağlantı 30 dakika geçerlidir."
      >
        <p>İleti birkaç dakika içinde gelmezse istenmeyen posta klasörüne bakın.</p>
        <a className="login-link" href="#giris">Girişe dön</a>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Şifremi unuttum" description="Hesabınızda kayıtlı e-posta adresine bir sıfırlama bağlantısı göndereceğiz.">
      {config && !config.passwordResetEnabled ? (
        <Alert type="info" title="E-posta gönderimi henüz ayarlanmamış. Şifrenizi sıfırlamak için sistem yöneticinize başvurun." />
      ) : (
        <Form layout="vertical" size="large" requiredMark={false} onFinish={submit}>
          <Form.Item
            name="account"
            label="Kullanıcı adı veya e-posta"
            rules={[{ required: true, message: 'Kullanıcı adınızı veya e-posta adresinizi girin.' }]}
          >
            <Input autoComplete="username" autoCapitalize="none" autoFocus />
          </Form.Item>
          {config?.recaptchaSiteKey && (
            <Recaptcha key={attempt} siteKey={config.recaptchaSiteKey} onChange={setRecaptchaToken} />
          )}
          {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
          <Button type="primary" htmlType="submit" loading={loading} block>
            Bağlantı gönder
          </Button>
        </Form>
      )}
      <a className="login-link" href="#giris">Girişe dön</a>
    </AuthLayout>
  );
};
