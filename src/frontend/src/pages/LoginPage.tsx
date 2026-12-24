import React, { useState } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import bidbLogo from '../assets/bidb.png';
import api, { errorText, saveSession } from '../services/api';

export const LoginPage: React.FC<{ onLogin: () => void }> = ({ onLogin }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (values: { username: string; password: string }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/Auth/login', values);
      saveSession(res.data);
      onLogin();
    } catch (err) {
      setError(errorText(err, 'Giriş yapılamadı.'));
      setLoading(false);
    }
  };

  return (
    <main className="login">
      <img src={bidbLogo} alt="Adıyaman Üniversitesi Bilgi İşlem Daire Başkanlığı" />
      <h1>BİDADYU</h1>
      <p>Bilgisayar ve yazılım yönetimi</p>
      <Form layout="vertical" size="large" requiredMark={false} onFinish={submit}>
        <Form.Item name="username" label="Kullanıcı adı" rules={[{ required: true, message: 'Kullanıcı adınızı girin.' }]}>
          <Input autoComplete="username" autoCapitalize="none" autoFocus />
        </Form.Item>
        <Form.Item name="password" label="Şifre" rules={[{ required: true, message: 'Şifrenizi girin.' }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        {error && <Alert type="error" title={error} style={{ marginBottom: 16 }} />}
        <Button type="primary" htmlType="submit" loading={loading} block>
          Giriş yap
        </Button>
      </Form>
    </main>
  );
};
