import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/inter';
import '@fontsource-variable/playfair-display';
import './panel.css';
import { Armchair, Banknote, ChartColumn, ChefHat, ClipboardList, House, LayoutList, Package, QrCode, Receipt, Settings, Smartphone, Users, UtensilsCrossed, Wallet } from 'lucide-react';
import { api, fijarCocina, pesos, sonar, suave, useAviso, useAvisoCarta, useConsulta } from './comun.jsx';
import Cocina from './Cocina.jsx';
import Caja from './Caja.jsx';
import { Ajustes, Categorias, Menu, Principal, Qr, Usuarios } from './Admin.jsx';
import Consolidado from './Consolidado.jsx';
import Efectivo, { GastosEntradas, PedirBase } from './Efectivo.jsx';
import Gastos from './Gastos.jsx';
import PuntoVenta from './PuntoVenta.jsx';
import Mesero from './Mesero.jsx';
import Inventario from './Inventario.jsx';
import Panel from './Panel.jsx';
import Pedidos from './Pedidos.jsx';
import Resumen from './Resumen.jsx';
import { Recibo, Ticket } from './Impresion.jsx';

const Cliente = lazy(() => import('./Cliente.jsx'));

const RUTAS = {
  '/inicio': ['Inicio', Principal, ['caja'], House],
  '/menu': ['Carta / Menú', Menu, ['caja'], UtensilsCrossed],
  '/categorias': ['Categorías', Categorias, ['caja'], LayoutList],
  '/pedidos': ['Pedidos', Pedidos, ['caja'], ClipboardList],
  '/caja': ['Mesas y cobro', Caja, ['caja', 'cajero'], Armchair],
  '/qr': ['Códigos QR', Qr, ['caja'], QrCode],
  '/inventario': ['Inventario', Inventario, ['caja'], Package],
  '/efectivo': ['Flujo de caja', Efectivo, ['caja', 'cajero'], Banknote],
  '/movimientos': ['Gastos y entradas', GastosEntradas, ['cajero'], Wallet],
  '/gastos': ['Gastos', Gastos, ['caja'], Receipt],
  '/resumen': ['Reportes', Resumen, ['caja'], ChartColumn],
  '/cocina': ['Cocina', Cocina, ['caja', 'cocina'], ChefHat],
  '/mesero': ['Tomar pedido', Mesero, ['mesero', 'caja', 'cajero'], Smartphone],
  '/usuarios': ['Usuarios', Usuarios, ['caja'], Users],
  '/ajustes': ['Configuración', Ajustes, ['caja'], Settings],
};

/** Lo que pidieron por el QR o tomó un mesero: se queda en pantalla y suena hasta que alguien imprima la comanda o diga que lo vio. */
function PorVer({ pedidos, avisar }) {
  const ids = pedidos.map(p => p.id).join();
  useEffect(() => {
    if (!ids) return;
    sonar();
    const t = setInterval(sonar, 30000);
    return () => clearInterval(t);
  }, [ids]);
  if (!ids) return null;
  return <section className="p-qr" aria-label="Pedidos nuevos" role="status"><h2>{pedidos.length === 1 ? 'Pedido nuevo' : `${pedidos.length} pedidos nuevos`}</h2>
    {pedidos.map(p => <div className="p-qr-pedido" key={p.id}><div><b>{p.mesa} · {p.mesero ? `tomó ${p.mesero}` : 'por QR'}</b><span>{p.items.map(i => `${i.cantidad} × ${i.nombre}${i.nota ? ` (${i.nota})` : ''}`).join(', ')}</span></div>
      <a className="boton primario" href={`/ticket/${p.id}`} target="_blank" rel="noreferrer">Imprimir comanda</a>
      <button type="button" onClick={() => api(`/api/pedido/${p.id}/visto`, {}).catch(e => avisar(e.message, true))}>Ya lo vi</button></div>)}</section>;
}

const ROL = { caja: 'Admin', cajero: 'Cajero', mesero: 'Mesero', cocina: 'Cocina' };

/** Menú del personal; de paso comprueba cada pocos segundos que el sistema responda. */
function Marco({ s, items, actual, children }) {
  const [d, , error] = useConsulta(['caja', 'cajero'].includes(s.rol) ? '/api/admin/nuevos' : '/api/sesion', true);
  const [aviso, avisar] = useAviso();
  const conocidos = useRef(null);
  useAvisoCarta(d?.carta, avisar);
  useEffect(() => { if (d?.cocina !== undefined && d.cocina !== s.cocina) location.reload(); }, [d?.cocina]);  // la encendieron o apagaron en otro equipo
  const descuadres = d?.descuadres;
  useEffect(() => {  // avisa en cualquier pantalla apenas un cajero cierra con dinero de más o de menos
    if (!descuadres) return;
    const nuevo = conocidos.current && descuadres.find(x => !conocidos.current.has(x.id));
    conocidos.current = new Set(descuadres.map(x => x.id));
    if (!nuevo) return;
    const texto = (n, donde) => n && `${n < 0 ? 'faltan' : 'sobran'} ${pesos(Math.abs(n))} ${donde}`;
    avisar(`${nuevo.cajero} cerró la caja: ${[texto(nuevo.diferencia, 'en efectivo'), texto(nuevo.diferencia_banco, 'en el banco')].filter(Boolean).join(' y ')}`, true);
  }, [descuadres]);
  const salir = () => api('/api/salir', {}).then(() => location.assign('/'), e => alert(e.message));
  return <Panel negocio={s.negocio} rol={ROL[s.rol]} persona={s.persona} items={items} actual={actual} nuevos={d?.nuevos ?? 0} descuadres={descuadres?.length ?? 0} enLinea={!error} salir={salir}>{aviso}<PorVer pedidos={d?.por_ver ?? []} avisar={avisar} />{children}</Panel>;
}

function Entrar({ negocio, cocina, alEntrar }) {
  const [conPin, setConPin] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const enviar = async e => {
    e.preventDefault(); setError(''); setOcupado(true);
    try { await api('/api/entrar', Object.fromEntries(new FormData(e.target))); alEntrar(); }
    catch (x) { setError(x.message); setOcupado(false); }
  };
  return <div className="acceso"><header><p>{negocio}</p></header>
    <main><form key={String(conPin)} className="pila" onSubmit={enviar}>
      <h1>{conPin ? (cocina ? 'Cocina y meseros' : 'Meseros') : 'Administra tu restaurante'}</h1>
      {conPin ? <label>Tu PIN<input name="pin" type="password" inputMode="numeric" autoComplete="off" required autoFocus /></label> : <>
        <label>Correo<input name="correo" type="email" autoComplete="username" required autoFocus /></label>
        <label>Contraseña<input name="clave" type="password" autoComplete="current-password" required /></label></>}
      {error && <p className="nota" role="alert">{error}</p>}
      <button className="primario" disabled={ocupado}>Ingresar</button>
      <button type="button" className="enlace" onClick={() => { setConPin(!conPin); setError(''); }}>{conPin ? 'Entrar con correo (dueño y cajeros)' : `Entrar con PIN (${cocina ? 'cocina y meseros' : 'meseros'})`}</button>
    </form></main></div>;
}

/** Los enlaces entre pantallas del personal cambian la vista sin recargar la página. */
function useRuta() {
  const [ruta, setRuta] = useState(location.pathname);
  useEffect(() => {
    const ir = () => suave(() => { setRuta(location.pathname); window.scrollTo(0, 0); });
    const clic = e => {
      const a = e.target.closest?.('a[href]');
      if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || a.target || a.origin !== location.origin || !RUTAS[a.pathname]) return;
      e.preventDefault();
      if (a.href === location.href) return;
      history.pushState(null, '', a.href); ir();
    };
    const volver = () => { if (RUTAS[location.pathname] || location.pathname === '/') ir(); };
    document.addEventListener('click', clic); window.addEventListener('popstate', volver);
    return () => { document.removeEventListener('click', clic); window.removeEventListener('popstate', volver); };
  }, []);
  return ruta;
}

export default function Personal() {
  const ruta = useRuta();
  const [s, setS] = useState(null);
  const [error, setError] = useState('');
  const cargar = () => api('/api/sesion').then(x => { fijarCocina(x.cocina); setS(x); }, e => setError(e.message));
  useEffect(() => { cargar(); }, []);
  if (error) return <main><p className="nota">{error}</p><button onClick={() => location.reload()}>Reintentar</button></main>;
  if (!s) return null;
  if (!s.rol) return <Entrar negocio={s.negocio} cocina={s.cocina} alEntrar={cargar} />;
  const imp = ruta.match(/^\/(ticket|recibo)\/(\d+)$/);
  if (imp) return imp[1] === 'ticket' ? <Ticket id={imp[2]} /> : <Recibo id={imp[2]} />;
  const pedir = ruta.match(/^\/mesero\/([\w-]+)$/);
  const items = permitidas => permitidas.map(([r, [t, , , icono]]) => ({ ruta: r, titulo: t, icono }));
  // El cajero escribe primero la base de su caja; hasta entonces no hay menú ni pantallas.
  const conBase = vista => s.rol !== 'cajero' ? vista
    : <PedirBase persona={s.persona}>{(lista, formulario) => lista ? vista : <Marco s={s} actual="" items={[]}>{formulario}</Marco>}</PedirBase>;
  if (pedir && s.rol !== 'cocina') return conBase(<Suspense><Cliente token={pedir[1]} volver="/mesero" /></Suspense>);
  const permitidas = Object.entries(RUTAS).filter(([r, c]) => c[2].includes(s.rol) && (r !== '/cocina' || s.cocina)).map(([r, cfg]) => r === '/efectivo' && s.rol === 'caja' ? [r, ['Consolidado', Consolidado, ...cfg.slice(2)]]
      : r === '/caja' && s.rol === 'cajero' ? [r, ['Punto de venta', PuntoVenta, ...cfg.slice(2)]] : [r, cfg]);
  const [aqui, [titulo, Pantalla]] = permitidas.find(([r]) => r === ruta) || permitidas[0];
  document.title = `${titulo} · ${s.negocio}`;
  return conBase(<Marco s={s} actual={aqui} items={items(permitidas)}><Pantalla key={aqui} rol={s.rol} /></Marco>);
}
