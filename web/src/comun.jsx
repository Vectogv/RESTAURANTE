import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** Cambia de pantalla con un fundido corto; si el navegador no puede, cambia sin más. */
export function suave(cambio) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return cambio();
  const t = document.startViewTransition(() => flushSync(cambio));
  t.ready.catch(() => {});  // otra navegación la interrumpió: el cambio igual se aplica
}


export const miles = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
export const pesos = n => `$${miles(n)}\u00a0COP`;
/** Para <input {...CAMPO_PESOS}>: pone los puntos de miles mientras se escribe. */
export const CAMPO_PESOS = { inputMode: 'numeric', autoComplete: 'off', onInput: e => {
  const n = e.target.value.replace(/\D/g, '').slice(0, 9);
  e.target.value = n && miles(+n);
} };
export const ESTADO = { nuevo: 'En cocina', preparando: 'En preparación', listo: 'Listo', entregado: 'Entregado', anulado: 'Anulado' };

export async function api(url, cuerpo) {
  let r;
  const foto = cuerpo instanceof Blob;
  try {
    r = await fetch(url, cuerpo === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': foto ? 'image/jpeg' : 'application/json' },
      body: foto ? cuerpo : JSON.stringify(cuerpo),
    });
  } catch { throw new Error('Sin conexión con el sistema. Revisa el WiFi.'); }
  if (r.status === 401) location.assign('/');
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Intenta de nuevo.'), { codigo: r.status });
  return d;
}

const ultimas = new Map();  // lo último visto de cada consulta: al volver a una pantalla no aparece vacía

/** Consulta url cada ms. Devuelve [datos, recargar, error]. */
export function useConsulta(url, ms) {
  const [datos, setDatos] = useState(() => ultimas.get(url) ?? null);
  const [error, setError] = useState(null);
  const turno = useRef(0);
  const cargar = async () => {
    const t = ++turno.current;  // descarta respuestas viejas que lleguen tarde
    try { const d = await api(url); if (t === turno.current) { ultimas.set(url, d); setDatos(d); setError(null); } }
    catch (e) { if (t === turno.current) setError(e); }
  };
  useEffect(() => {
    let vivo = true, reloj;
    (async function vuelta() { await cargar(); if (vivo && ms) reloj = setTimeout(vuelta, ms); })();
    return () => { vivo = false; clearTimeout(reloj); turno.current++; };
  }, [url, ms]);
  return [datos, cargar, error];
}

/** Mensaje flotante. Devuelve [elemento, avisar(texto, esError)]. */
export function useAviso() {
  const [a, setA] = useState(null);
  useEffect(() => { if (a) { const t = setTimeout(() => setA(null), 4500); return () => clearTimeout(t); } }, [a]);
  return [a && <div id="aviso" role="status" className={a.mal ? 'mal' : ''}>{a.t}</div>, (t, mal) => setA({ t, mal })];
}

export function Dialogo({ alCerrar, children }) {
  const ref = useRef();
  useEffect(() => { ref.current.showModal(); ref.current.focus(); }, []);
  return <dialog ref={ref} tabIndex={-1} onClose={alCerrar}><div className="pila">{children}</div></dialog>;
}
