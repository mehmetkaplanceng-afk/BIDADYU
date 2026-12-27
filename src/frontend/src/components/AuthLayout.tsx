import React from 'react';
import bidbLogo from '../assets/bidb.png';

/** Giriş, şifremi unuttum ve şifre sıfırlama ekranlarının ortak çerçevesi */
export const AuthLayout: React.FC<{ title: string; description: string; children: React.ReactNode }> = ({
  title,
  description,
  children,
}) => (
  <main className="login">
    <div className="login-card">
      <div className="login-brand">
        <img src={bidbLogo} alt="" />
        <span>
          BİDADYU
          <small>Adıyaman Üniversitesi Bilgi İşlem</small>
        </span>
      </div>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
    </div>
  </main>
);
