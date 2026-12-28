import React from 'react';
import bidbLogo from '../assets/bidb.png';
import { AuthArt } from './visuals/AuthArt';

/** Giriş, şifremi unuttum ve şifre sıfırlama ekranlarının ortak çerçevesi */
export const AuthLayout: React.FC<{ title: string; description: string; children: React.ReactNode }> = ({
  title,
  description,
  children,
}) => (
  <div className="auth">
    <aside className="auth-side">
      <div className="auth-brand">
        <img src={bidbLogo} alt="" />
        <span>
          BİDADYU
          <small>Adıyaman Üniversitesi</small>
        </span>
      </div>
      <AuthArt />
      <div className="auth-text">
        <strong>Bilgi İşlem Daire Başkanlığı</strong>
        <p>Bilgisayar envanteri, uzaktan program kurulumu ve destek talepleri</p>
      </div>
    </aside>
    <main className="auth-main">
      <div className="auth-card">
        <div className="auth-brand auth-brand-small">
          <img src={bidbLogo} alt="" />
          <span>
            BİDADYU
            <small>Adıyaman Üniversitesi Bilgi İşlem</small>
          </span>
        </div>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
      </div>
    </main>
  </div>
);
