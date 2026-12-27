import { useEffect, useState } from 'react';
import api from '../services/api';

export interface AuthConfig {
  recaptchaSiteKey: string | null;
  passwordResetEnabled: boolean;
}

/** Yanıt gelene kadar null */
export const useAuthConfig = () => {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  useEffect(() => {
    let active = true;
    api
      .get<AuthConfig>('/Auth/config')
      .then((res) => active && setConfig(res.data))
      .catch(() => undefined); // Sunucuya ulaşılamıyorsa form gönderilince söylenir
    return () => {
      active = false;
    };
  }, []);
  return config;
};
