import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './estilo.css';

// Quien escanea el QR descarga solo la carta; caja, reportes y administración van aparte.
const Cliente = lazy(() => import('./Cliente.jsx'));
const Personal = lazy(() => import('./Personal.jsx'));

// Si se publicó una versión nueva, una parte vieja puede no existir ya: se recarga una vez.
window.addEventListener('vite:preloadError', e => {
  if (Date.now() - Number(sessionStorage.getItem('recarga') || 0) < 60000) return;
  e.preventDefault();
  sessionStorage.setItem('recarga', Date.now());
  location.reload();
});

const mesa = location.pathname.match(/^\/m\/([\w-]+)$/);
createRoot(document.getElementById('root')).render(<Suspense>{mesa ? <Cliente token={mesa[1]} /> : <Personal />}</Suspense>);
