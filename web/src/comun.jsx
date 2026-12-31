import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** Cambia de pantalla con un fundido corto; si el navegador no puede, cambia sin más. */
export function suave(cambio) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return cambio();
  const t = document.startViewTransition(() => flushSync(cambio));
  t.ready.catch(() => {});  // otra navegación la interrumpió: el cambio igual se aplica
}


export const miles = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
/** Hora de algo: solo la hora si fue hoy; si no, también el día, para no confundirlo con hoy. */
export function cuando(fecha) {
  if (!fecha) return '–';
  const [dia, hora = ''] = fecha.replace('T', ' ').split(' ');
  const clave = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hoy = new Date();
  if (dia === clave(hoy)) return hora.slice(0, 5);
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  const [a, m, d] = dia.split('-').map(Number);
  const texto = dia === clave(ayer) ? 'ayer' : new Date(a, m - 1, d).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
  return `${texto}, ${hora.slice(0, 5)}`;
}

export const pesos = n => `$${miles(n)}\u00a0COP`;
/** Para <input {...CAMPO_PESOS}>: pone los puntos de miles mientras se escribe. */
export const CAMPO_PESOS = { inputMode: 'numeric', autoComplete: 'off', onInput: e => {
  const n = e.target.value.replace(/\D/g, '').slice(0, 9);
  e.target.value = n && miles(+n);
} };
export const ESTADO = { nuevo: 'En cocina', preparando: 'En preparación', listo: 'Listo', entregado: 'Entregado', anulado: 'Anulado' };

/* Sin pantalla de cocina (lo normal) nadie marca los pedidos: solo importa si ya se cobraron. */
let cocina = false;
export const conCocina = () => cocina;
export const fijarCocina = v => { cocina = !!v; };
export const nombreEstado = p => cocina || p.estado === 'anulado' ? ESTADO[p.estado] : p.pagado ? 'Cobrado' : 'Por cobrar';
export const claseEstado = p => cocina || p.estado === 'anulado' ? p.estado : p.pagado ? 'entregado' : 'preparando';

const sinRespuesta = new Map();  // envíos que quizá se guardaron: si se repiten llevan la misma marca y no se duplican
const marcaNueva = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export async function api(url, cuerpo) {
  let r;
  const foto = cuerpo instanceof Blob;
  const envio = cuerpo === undefined || foto ? null : url + JSON.stringify(cuerpo);
  const previo = envio && sinRespuesta.get(envio);
  // Pasados 3 minutos ya no es un reintento: puede ser otro gasto igual.
  const marca = envio && (previo && Date.now() - previo.a < 180000 ? previo.marca : marcaNueva());
  if (envio) sinRespuesta.set(envio, { marca, a: previo?.marca === marca ? previo.a : Date.now() });
  try {
    r = await fetch(url, cuerpo === undefined ? { signal: AbortSignal.timeout?.(25000) } : {
      method: 'POST', headers: { 'Content-Type': foto ? 'image/jpeg' : 'application/json', ...(marca && { 'X-Envio': marca }) },
      body: foto ? cuerpo : JSON.stringify(cuerpo),
    });
  } catch { throw new Error('Sin conexión con el sistema. Revisa el WiFi.'); }
  if (envio && r.status < 500) sinRespuesta.delete(envio);
  if (r.status === 401) location.assign('/');
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Algo falló. Intenta de nuevo.'), { codigo: r.status, repetido: d.repetido, mesas: d.mesas });
  return d;
}

const ultimas = new Map();  // lo último visto de cada consulta: al volver a una pantalla no aparece vacía

/* Tiempo real: una sola petición por pestaña queda esperando en el servidor y vuelve apenas alguien guarda algo.
   Entonces se actualizan todas las consultas abiertas. Cada 30 s se repasan por si acaso (minutos, cambio de día). */
const oyentes = new Set();
const REPASO = 30000;
let escuchando = false;
let despertar = () => {};
const pausa = ms => new Promise(listo => { const t = setTimeout(listo, ms); despertar = () => { clearTimeout(t); listo(); }; });
const repartir = () => oyentes.forEach(f => f());

async function escuchar() {
  if (escuchando) return;
  escuchando = true;
  let version = '', caido = false;
  while (oyentes.size) {
    try {
      // Una pestaña tapada no se queda esperando: el navegador permite pocas conexiones a la vez.
      const r = await fetch(`/api/cambio?v=${version}${document.hidden ? '&ya=1' : ''}`, { cache: 'no-store', signal: AbortSignal.timeout?.(40000) });
      if (!r.ok) throw new Error();
      const d = await r.json();
      if (caido || d.v !== version) repartir();  // también la primera vez: algo pudo cambiar mientras abría
      version = d.v; caido = false;
      if (document.hidden) await pausa(8000);
      else if (d.lleno) await pausa(4000);
      else await pausa(250);
    } catch {
      if (!caido) repartir();  // así cada pantalla muestra que no hay conexión
      caido = true;
      await pausa(3000);
    }
  }
  escuchando = false;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { despertar(); repartir(); } });
window.addEventListener('online', () => { despertar(); repartir(); });
window.addEventListener('offline', repartir);  // sin WiFi, que se vea el aviso de una vez

/** Consulta url. Con enVivo se actualiza sola apenas algo cambia. Devuelve [datos, recargar, error]. */
export function useConsulta(url, enVivo) {
  const [datos, setDatos] = useState(() => ultimas.get(url) ?? null);
  const [error, setError] = useState(null);
  const turno = useRef(0);
  const cargar = async () => {
    const t = ++turno.current;  // descarta respuestas viejas que lleguen tarde
    try {
      let d = await api(url);
      if (t !== turno.current) return;
      const antes = ultimas.get(url);
      if (antes && JSON.stringify(antes) === JSON.stringify(d)) d = antes;  // nada cambió: la pantalla no se vuelve a dibujar
      ultimas.set(url, d); setDatos(d); setError(null);
    }
    catch (e) { if (t === turno.current) setError(e); }
  };
  useEffect(() => {
    cargar();
    if (!enVivo) return () => { turno.current++; };
    const reloj = setInterval(() => { if (!document.hidden) cargar(); }, REPASO);
    oyentes.add(cargar); escuchar();
    return () => { oyentes.delete(cargar); clearInterval(reloj); turno.current++; };
  }, [url, Boolean(enVivo)]);
  return [datos, cargar, error];
}

/** Dos tonos cortos; si el navegador aún no deja sonar, el aviso se ve igual. */
export function sonar() {
  try {
    const c = new AudioContext();
    [[880, 0], [1175, 0.18]].forEach(([tono, a]) => {
      const o = c.createOscillator(), v = c.createGain();
      o.frequency.value = tono; v.gain.value = 0.2; o.connect(v).connect(c.destination);
      o.start(c.currentTime + a); o.stop(c.currentTime + a + 0.15);
    });
    setTimeout(() => c.close(), 1000);
  } catch { /* sin sonido */ }
}

/** Avisa una vez cuando en una mesa libre abren la carta. `mesas`: [{id, nombre}] de las que la están viendo. */
export function useAvisoCarta(mesas, avisar) {
  const antes = useRef(null);
  const ids = mesas?.map(m => m.id).join();
  useEffect(() => {
    if (!mesas) return;
    const nuevas = antes.current ? mesas.filter(m => !antes.current.has(m.id)) : [];
    antes.current = new Set(mesas.map(m => m.id));
    if (nuevas.length) avisar(`${nuevas.map(m => m.nombre).join(', ')}: ${nuevas.length > 1 ? 'están' : 'está'} revisando la carta`);
  }, [ids]);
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
