import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/layout.css'
import './styles/components.css'
import './styles/visuals.css'
import './styles/mobile.css'
import App from './App.tsx'

// Güncellemeden sonra eski sayfa parçaları sunucuda kalmaz; açık sekme bir kez yenilenir
window.addEventListener('vite:preloadError', (event) => {
  const key = 'bidadyu:yenilendi';
  if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 60_000) return;
  event.preventDefault();
  sessionStorage.setItem(key, String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.error('Service worker kaydedilemedi:', err));
  });
}
