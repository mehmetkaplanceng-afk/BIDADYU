import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'antd';

interface Grecaptcha {
  ready: (callback: () => void) => void;
  render: (element: HTMLElement, options: Record<string, unknown>) => number;
}

declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
  }
}

let loading: Promise<Grecaptcha> | null = null;

const loadRecaptcha = () => {
  loading ??= new Promise<Grecaptcha>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.google.com/recaptcha/api.js?render=explicit&hl=tr';
    script.async = true;
    script.onload = () => window.grecaptcha!.ready(() => resolve(window.grecaptcha!));
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error('reCAPTCHA yüklenemedi'));
    };
    document.head.append(script);
  });
  return loading;
};

interface Props {
  siteKey: string;
  /** Doğrulama süresi dolunca null gelir */
  onChange: (token: string | null) => void;
}

/** Her yanıt bir kez kullanılabilir; başarısız gönderimden sonra yeni bir key ile baştan çizin. */
export const Recaptcha: React.FC<Props> = ({ siteKey, onChange }) => {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const box = document.createElement('div');
    container.current?.append(box);
    loadRecaptcha()
      .then((grecaptcha) => {
        if (!active) return;
        grecaptcha.render(box, {
          sitekey: siteKey,
          callback: onChange,
          'expired-callback': () => onChange(null),
          'error-callback': () => onChange(null),
        });
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      box.remove();
    };
  }, [siteKey, onChange]);

  return (
    <div className="recaptcha">
      <div ref={container} />
      {failed && (
        <Alert type="error" title="Robot doğrulaması yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin." />
      )}
    </div>
  );
};
