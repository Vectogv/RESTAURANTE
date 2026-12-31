import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './estilo.css';

// Quien escanea el QR descarga solo la carta; caja, reportes y administración van aparte.
const Cliente = lazy(() => import('./Cliente.jsx'));
const Personal = lazy(() => import('./Personal.jsx'));

const mesa = location.pathname.match(/^\/m\/([\w-]+)$/);

// La carta se va guardando en el celular: con mala señal, al recargar sigue donde iba.
if (mesa) navigator.serviceWorker?.register('/sw.js', { scope: '/m/' }).catch(() => {});

/** Espera a que vuelva la señal y recarga; mientras tanto no se pierde la pantalla. */
const seguir = () => fetch(location.href, { cache: 'no-store' })
  .then(async r => {
    if (!r.ok) throw new Error();
    const actual = document.querySelector('script[type=module][src]')?.getAttribute('src');
    if (!(await r.text()).includes(actual)) await window.caches?.delete('carta-base-1');  // hay versión nueva: la guardada ya no sirve
    location.reload();
  })
  .catch(() => setTimeout(seguir, 4000));

// Una parte no llegó: por mala señal, o porque se publicó una versión nueva y la vieja ya no existe.
window.addEventListener('vite:preloadError', e => {
  if (mesa) {
    e.preventDefault();
    const seguidas = Date.now() - Number(sessionStorage.getItem('recarga') || 0) < 60000;
    sessionStorage.setItem('recarga', Date.now());
    const boton = document.getElementById('reintentar');
    if (seguidas && boton) boton.hidden = false;
    setTimeout(seguir, seguidas ? 12000 : 1500);
    return;
  }
  if (Date.now() - Number(sessionStorage.getItem('recarga') || 0) < 60000) return;
  e.preventDefault();
  sessionStorage.setItem('recarga', Date.now());
  location.reload();
});

const arranque = (
  <div id="arranque" role="status">
    <span>Cargando…</span>
    <button id="reintentar" type="button" hidden onClick={() => location.reload()}>Seguir cargando</button>
  </div>
);
createRoot(document.getElementById('root')).render(<Suspense fallback={arranque}>{mesa ? <Cliente token={mesa[1]} /> : <Personal />}</Suspense>);
