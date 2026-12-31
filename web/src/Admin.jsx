import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import Inicio, { Interruptor } from './Inicio.jsx';
import TarjetaQr from './TarjetaQr.jsx';
import { api, CAMPO_PESOS, Dialogo, miles, pesos, useAviso, useConsulta } from './comun.jsx';

/** Reduce la foto a 900 px antes de subirla: las del celular pesan varios MB. */
async function reducir(archivo) {
  let img;
  try { img = await createImageBitmap(archivo); } catch { throw new Error('No se pudo leer la foto. Usa JPG o PNG.'); }
  const k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, 'image/jpeg', .82));
}

/** Foto del plato: subir una nueva o elegir entre las que ya están en el sistema. */
function ElegirFoto({ foto, elegir, alFallar }) {
  const [d, recargar] = useConsulta('/api/admin/fotos');
  const [abierta, setAbierta] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const subir = async e => {
    const a = e.target.files[0]; e.target.value = ''; if (!a) return;
    setSubiendo(true); alFallar('');
    try { elegir((await api('/api/admin/foto', await reducir(a))).foto); setAbierta(false); await recargar(); } catch (x) { alFallar(x.message); }
    setSubiendo(false);
  };
  return <fieldset className="elegir-foto"><legend>Foto</legend>
    <div className="foto-vista">{foto ? <img src={`/api/foto/${foto}`} alt="Foto elegida" /> : <span className="suave">Sin foto</span>}</div>
    <div className="grupo-botones"><label className="boton subir">{subiendo ? 'Subiendo…' : 'Subir foto'}<input type="file" accept="image/*" disabled={subiendo} onChange={subir} /></label>
      {d?.fotos.length > 0 && <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>{abierta ? 'Cerrar galería' : 'Elegir de la galería'}</button>}
      {foto && <button type="button" className="peligro" onClick={() => elegir(null)}>Quitar foto</button>}</div>
    {abierta && <div className="galeria">{d.fotos.map((f, i) => <button type="button" key={f} aria-label={`Usar foto ${i + 1}`} aria-pressed={f === foto} onClick={() => { elegir(f); setAbierta(false); }}><img src={`/api/foto/${f}`} alt="" loading="lazy" /></button>)}</div>}
  </fieldset>;
}

function Plato({ p, categorias, listo, cerrar }) {
  const [foto, setFoto] = useState(p.foto ?? null);
  const [error, setError] = useState('');
  const enviar = async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target)), precio = f.precio.replace(/\D/g, ''), costo = f.costo.replace(/\D/g, '');
    if (!precio) return setError('Escribe el precio en números');
    try { await api('/api/admin/plato', { ...f, precio: +precio, costo: costo ? +costo : null, chef: f.chef === 'on', especial: f.especial === 'on', foto, id: p.id, disponible: p.id ? !!p.disponible : true }); listo(); }
    catch (x) { setError(x.message); }
  };
  return <Dialogo alCerrar={cerrar}><h2>{p.id ? 'Editar plato' : 'Agregar plato'}</h2><form className="pila" onSubmit={enviar}>
    <ElegirFoto foto={foto} elegir={setFoto} alFallar={setError} />
    <label>Categoría<input name="categoria" list="cats" maxLength="40" required defaultValue={p.categoria} /></label>
    <datalist id="cats">{categorias.map(c => <option key={c} value={c} />)}</datalist>
    <label>Nombre<input name="nombre" maxLength="80" required defaultValue={p.nombre} /></label>
    <label>Descripción<input name="descripcion" maxLength="200" defaultValue={p.descripcion} /></label>
    <label>Precio de venta (COP)<input name="precio" {...CAMPO_PESOS} required defaultValue={p.precio === undefined ? '' : miles(p.precio)} /></label>
    <label>Costo aproximado de prepararlo (COP, opcional)<input name="costo" {...CAMPO_PESOS} defaultValue={p.costo == null ? '' : miles(p.costo)} /></label>
    <label>Alérgenos e información (opcional)<input name="alergenos" maxLength="300" defaultValue={p.alergenos} placeholder="Contiene lácteos y gluten" /></label>
    <label className="marca"><input type="checkbox" name="chef" defaultChecked={!!p.chef} /> Recomendado del chef</label>
    <label className="marca"><input type="checkbox" name="especial" defaultChecked={!!p.especial} /> Especial: sale en el botón "Especiales"</label>
    {error && <p className="nota" role="alert">{error}</p>}
    <button className="primario">Guardar plato</button><button type="button" onClick={cerrar}>Cancelar</button></form></Dialogo>;
}

function Existencias({ p, listo, cerrar }) {
  const [error, setError] = useState('');
  const enviar = async cuerpo => { try { await api(`/api/admin/plato/${p.id}/stock`, cuerpo); listo(); } catch (x) { setError(x.message); } };
  const con = campo => e => { e.preventDefault(); enviar({ [campo]: +new FormData(e.target).get('n') }); };
  return <Dialogo alCerrar={cerrar}><h2>Porciones de {p.nombre}</h2>
    <p>{p.stock === null ? 'No llevas la cuenta de este plato: siempre se puede pedir.' : `Quedan ${p.stock}. Cada pedido las descuenta.`}</p>
    <form className="pila" onSubmit={con('sumar')}><label>Entraron<input name="n" type="number" min="1" required /></label><button className="primario">Sumar entrada</button></form>
    <form className="pila" onSubmit={con('stock')}><label>Conteo real<input name="n" type="number" min="0" required /></label><button>Corregir conteo</button></form>
    {error && <p className="nota" role="alert">{error}</p>}
    {p.stock !== null && <button onClick={() => enviar({ stock: null })}>Dejar de contar</button>}<button onClick={cerrar}>Cancelar</button></Dialogo>;
}

function Mover({ nombre, sube, baja }) {
  return <span className="mover"><button aria-label={`Subir ${nombre}`} disabled={!sube} onClick={sube}><ArrowUp size={18} aria-hidden="true" /></button>
    <button aria-label={`Bajar ${nombre}`} disabled={!baja} onClick={baja}><ArrowDown size={18} aria-hidden="true" /></button></span>;
}

/** Devuelve una función que cambia de lugar dos elementos vecinos, o null si no hay vecino. */
const cambio = (lista, i, j, guardar) => lista[j] === undefined ? null : () => {
  const n = [...lista]; [n[i], n[j]] = [n[j], n[i]]; guardar(n);
};

/** Acciones y diálogos de los platos: los comparten el inicio y la carta. */
function useCarta(platos, recargar) {
  const [dlg, setDlg] = useState(null);
  const [aviso, avisar] = useAviso();
  const cerrar = () => setDlg(null);
  const listo = () => { cerrar(); recargar(); avisar('Guardado'); };
  const hacer = async f => { try { await f(); } catch (e) { avisar(e.message, true); } await recargar(); };
  return {
    hacer, agregar: () => setDlg(['plato', {}]), editar: p => setDlg(['plato', p]), porciones: p => setDlg(['stock', p]),
    alternar: p => hacer(() => api(`/api/admin/plato/${p.id}/ocultar`, { oculto: !p.oculto })),
    quitar: p => confirm(`¿Quitar ${p.nombre} del menú?`) && hacer(() => api(`/api/admin/plato/${p.id}/quitar`, {})),
    extras: <>{aviso}
      {dlg?.[0] === 'plato' && <Plato p={dlg[1]} categorias={[...new Set(platos.map(p => p.categoria))]} listo={listo} cerrar={cerrar} />}
      {dlg?.[0] === 'stock' && <Existencias p={dlg[1]} listo={listo} cerrar={cerrar} />}</>,
  };
}

export function Principal() {
  const [d, recargar, error] = useConsulta('/api/admin/inicio', true);
  const c = useCarta(d?.platos ?? [], recargar);
  if (!d) return <main>{error ? error.message : 'Cargando…'}</main>;
  return <><Inicio d={d} alternar={c.alternar} editar={c.editar} quitar={c.quitar} agregar={c.agregar} />{c.extras}</>;
}

const agrupar = platos => [...Map.groupBy(platos, p => p.categoria.trim())];
const guardarOrden = grupos => api('/api/admin/orden', { ids: grupos.flatMap(([, l]) => l.map(p => p.id)) });

export function Menu() {
  const [d, recargar, error] = useConsulta('/api/admin', true);
  const [cual, setCual] = useState(null);
  const c = useCarta(d?.platos ?? [], recargar);
  if (!d) return <main>{error ? error.message : 'Cargando…'}</main>;
  const grupos = agrupar(d.platos), elegida = grupos.some(([n]) => n === cual) ? cual : null;
  const ordenar = g => c.hacer(() => guardarOrden(g));
  return <main className="pila"><header className="cabecera"><div><h1>Carta / Menú</h1><p className="suave">Así, en este orden, lo ve el cliente. Los cambios llegan solos a los celulares.</p></div>
    <button className="primario" onClick={c.agregar}><Plus size={18} aria-hidden="true" /> Agregar plato</button></header>
    <div className="chips" role="group" aria-label="Categorías">{[null, ...grupos.map(([n]) => n)].map(n => <button key={n ?? ''} aria-pressed={n === elegida} onClick={() => setCual(n)}>{n ?? 'Todos'}</button>)}</div>
    {grupos.map(([cat, lista], g) => (!elegida || cat === elegida) && <section className="tarjeta" key={cat}><h2>{cat}</h2><div className="lista-filas">
      {lista.map((p, i) => <div key={p.id} className={'fila-item' + (p.oculto ? ' oculto' : '')}>
        <label className="foto">{p.foto ? <img src={`/api/foto/${p.foto}`} alt="" /> : <span>Subir foto</span>}
          <input type="file" accept="image/*" aria-label={`Foto de ${p.nombre}`} onChange={e => { const a = e.target.files[0]; e.target.value = ''; if (a) c.hacer(async () => api(`/api/admin/plato/${p.id}/foto`, await reducir(a))); }} /></label>
        <div className="fila-texto"><b>{p.nombre}</b><span className="num precio">{pesos(p.precio)}</span>
          <span className="suave">{[p.costo === null ? 'Sin costo registrado' : `Costo ${pesos(p.costo)}`, p.chef && 'Del chef', p.especial && 'Especial', p.oculto && 'Oculto en la carta'].filter(Boolean).join(' · ')}</span></div>
        <div className="fila-acciones">
          <button className={p.stock !== null && p.stock <= 5 ? 'peligro' : ''} aria-label={`Porciones de ${p.nombre}`} onClick={() => c.porciones(p)}>{p.stock === null ? 'Porciones: sin límite' : `${p.stock} porciones`}</button>
          <button onClick={() => c.hacer(() => api('/api/admin/plato', { ...p, disponible: !p.disponible }))}>{p.disponible ? 'Marcar agotado' : 'Volver a ofrecer'}</button>
          <Mover nombre={p.nombre} sube={cambio(lista, i, i - 1, l => ordenar(grupos.with(g, [cat, l])))} baja={cambio(lista, i, i + 1, l => ordenar(grupos.with(g, [cat, l])))} />
          <Interruptor activo={!p.oculto} etiqueta={`Mostrar ${p.nombre} en la carta`} alCambiar={() => c.alternar(p)} />
          <button className="icono" aria-label={`Editar ${p.nombre}`} title="Editar" onClick={() => c.editar(p)}><Pencil size={19} aria-hidden="true" /></button>
          <button className="icono peligro" aria-label={`Quitar ${p.nombre}`} title="Quitar" onClick={() => c.quitar(p)}><Trash2 size={19} aria-hidden="true" /></button></div></div>)}
    </div></section>)}{c.extras}</main>;
}

export function Categorias() {
  const [d, recargar, error] = useConsulta('/api/admin', true);
  const [edita, setEdita] = useState(null);
  const [aviso, avisar] = useAviso();
  if (!d) return <main>{error ? error.message : 'Cargando…'}</main>;
  const grupos = agrupar(d.platos);
  const hacer = async f => { try { await f(); } catch (e) { avisar(e.message, true); } await recargar(); };
  const guardar = async e => {
    e.preventDefault(); const nuevo = new FormData(e.target).get('nuevo').trim();
    if (nuevo !== edita && grupos.some(([n]) => n === nuevo) && !confirm(`Ya existe ${nuevo}. ¿Juntar las dos categorías?`)) return;
    await hacer(() => api('/api/admin/categoria', { nombre: edita, nuevo })); setEdita(null);
  };
  return <main className="pila">{aviso}<header className="cabecera"><div><h1>Categorías</h1><p className="suave">El orden de aquí es el de la carta. Para crear una, escríbela al agregar un plato.</p></div></header>
    <section className="tarjeta"><div className="lista-filas">{grupos.map(([n, lista], g) => { const foto = lista.find(p => p.foto)?.foto; return <div className="fila-item" key={n}>
      {foto && <img className="miniatura" src={`/api/foto/${foto}`} alt="" />}
      <div className="fila-texto"><b>{n}</b><span className="suave">{lista.length} {lista.length === 1 ? 'plato' : 'platos'}, {lista.filter(p => !p.oculto).length} en la carta</span></div>
      <div className="fila-acciones"><Mover nombre={n} sube={cambio(grupos, g, g - 1, x => hacer(() => guardarOrden(x)))} baja={cambio(grupos, g, g + 1, x => hacer(() => guardarOrden(x)))} />
        <button className="icono" aria-label={`Cambiar nombre de ${n}`} title="Cambiar nombre" onClick={() => setEdita(n)}><Pencil size={19} aria-hidden="true" /></button></div></div>; })}</div></section>
    {edita && <Dialogo alCerrar={() => setEdita(null)}><h2>Cambiar nombre</h2><form className="pila" onSubmit={guardar}><label>Nombre de la categoría<input name="nuevo" maxLength="40" required defaultValue={edita} /></label>
      <button className="primario">Guardar</button><button type="button" onClick={() => setEdita(null)}>Cancelar</button></form></Dialogo>}</main>;
}

export function Usuarios() {
  const [aviso, avisar] = useAviso();
  const guardar = async e => {
    e.preventDefault(); const f = e.target;
    try { await api('/api/admin/pin-cocina', { pin: new FormData(f).get('pin') }); f.reset(); avisar('PIN de cocina cambiado'); } catch (x) { avisar(x.message, true); }
  };
  const [s] = useConsulta('/api/sesion');
  return <main className="pila">{aviso}<header className="cabecera"><div><h1>Usuarios</h1><p className="suave">Admin ve todo. Cada cajero y mesero entra con lo suyo y solo ve su parte.</p></div></header>
    <div className="dos"><Cajeros avisar={avisar} /><Meseros avisar={avisar} /><Aseadores avisar={avisar} />
      {s?.cocina && <form className="tarjeta pila" onSubmit={guardar}><h2>Cocina</h2><p className="suave">La cocina entra con un solo PIN. Si lo cambias, el anterior deja de servir para entrar.</p>
        <label>Nuevo PIN (4 números o más)<input name="pin" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4,12}" title="De 4 a 12 números" required /></label><button className="primario">Cambiar PIN</button></form>}</div></main>;
}

export function Qr() {
  const [s] = useConsulta('/api/sesion');
  const [base, setBase] = useState('');
  const [mesas, setMesas] = useState([]);
  const [fija, setFija] = useState(null);
  const [aviso, avisar] = useAviso();
  const cargar = async b => { try { const r = await api('/api/qr?base=' + encodeURIComponent(b)); setMesas(r.mesas); setFija(r.fija); setBase(r.base); } catch (e) { avisar(e.message, true); } };
  useEffect(() => {
    // Un celular no puede abrir "localhost": en ese caso se usa la IP de este computador.
    (async () => {
      const b = ['localhost', '127.0.0.1'].includes(location.hostname) ? (await api('/api/red')).url : location.origin;
      await cargar(b);
    })().catch(e => avisar(e.message, true));
  }, []);
  const agregar = async e => {
    e.preventDefault(); const f = e.target;
    try { await api('/api/admin/mesa', { nombre: new FormData(f).get('nombre') }); f.reset(); await cargar(base); } catch (x) { avisar(x.message, true); }
  };
  const fijar = async e => {
    e.preventDefault();
    if (!confirm(fija ? 'Los QR que ya imprimiste dejarán de coincidir con los nuevos. ¿Cambiar la dirección fija?' : `¿Fijar los QR en ${base}? Quedarán siempre con esa dirección.`)) return;
    try { await api('/api/admin/qr-direccion', { direccion: base }); await cargar(base); avisar('Dirección fija guardada'); } catch (x) { avisar(x.message, true); }
  };
  const quitar = async m => {
    if (!confirm(`¿Quitar ${m.nombre}? Su código QR dejará de funcionar.`)) return;
    try { await api(`/api/admin/mesa/${m.id}/quitar`, {}); await cargar(base); } catch (x) { avisar(x.message, true); }
  };
  return <main className="pila">{aviso}<div className="fila noimp"><h1>Mesas y códigos QR</h1><button className="primario" onClick={() => print()}>Imprimir códigos</button></div>
    <div className="tarjeta campos noimp"><form className="campos" onSubmit={agregar}><label>Nueva mesa<input name="nombre" maxLength="30" placeholder="Mesa 6" required /></label><button>Agregar mesa</button></form>
      <form className="campos" onSubmit={fijar}><label>Dirección que abren los QR<input value={base} onChange={e => setBase(e.target.value)} required /></label><button>{fija ? 'Cambiar dirección fija' : 'Fijar dirección'}</button></form></div>
    {fija !== null && <p className={'noimp ' + (fija ? 'suave' : 'nota')}>{fija ? 'Dirección fija: estos códigos no cambian. Puedes imprimirlos.' : 'Dirección temporal: puede cambiar con la red. Fíjala antes de imprimir.'}</p>}
    <div className="qrs">{s && mesas.map(m => <TarjetaQr key={m.id} mesa={m} negocio={s.negocio}><button className="peligro noimp" onClick={() => quitar(m)}>Quitar {m.nombre}</button></TarjetaQr>)}</div></main>;
}

export function Ajustes() {
  const [s] = useConsulta('/api/sesion');
  const [aviso, avisar] = useAviso();
  if (!s) return null;
  const guardar = async e => {
    e.preventDefault(); const f = e.target;
    try { await api('/api/admin/ajustes', Object.fromEntries(new FormData(f))); f.clave.value = ''; avisar('Ajustes guardados'); } catch (x) { avisar(x.message, true); }
  };
  const cocina = async () => {
    if (!confirm(s.cocina ? '¿Apagar la pantalla de cocina? Las órdenes avanzarán solas: se crean, se cobran y quedan entregadas.' : '¿Encender la pantalla de cocina? El cocinero tendrá que entrar con PIN y marcar cada pedido.')) return;
    try { await api('/api/admin/pantalla-cocina', { activa: !s.cocina }); location.reload(); } catch (x) { avisar(x.message, true); }
  };
  return <main className="pila">{aviso}<form className="tarjeta pila angosto" onSubmit={guardar}><h1>Configuración</h1>
    <label>Nombre del restaurante<input name="nombre" maxLength="60" required defaultValue={s.negocio} /></label>
    <label>Correo del dueño<input name="correo" type="email" maxLength="120" required defaultValue={s.correo} /></label>
    <label>Nueva contraseña<input name="clave" type="password" minLength="8" autoComplete="new-password" placeholder="Sin cambios" /></label>
    <button className="primario">Guardar ajustes</button></form>
    <section className="tarjeta pila angosto"><h2>Pantalla de cocina: {s.cocina ? 'encendida' : 'apagada'}</h2>
      <p className="suave">{s.cocina ? 'El cocinero entra con PIN y marca cada pedido.' : 'Todo es automático: la orden se crea, se puede cobrar enseguida y al cobrar queda entregada. Nadie tiene que marcar nada.'}</p>
      <button type="button" onClick={cocina}>{s.cocina ? 'Apagar pantalla de cocina' : 'Encender pantalla de cocina'}</button></section></main>;
}

function Aseadores({ avisar }) {
  const [d, recargar] = useConsulta('/api/personal', true);
  const lista = d?.personal.filter(p => p.tipo === 'aseador');
  const hacer = async (f, listo) => { try { await f(); await recargar(); listo?.(); } catch (e) { avisar(e.message, true); } };
  const agregar = e => { e.preventDefault(); const f = e.target; hacer(() => api('/api/admin/aseador', Object.fromEntries(new FormData(f))), () => { f.reset(); avisar('Aseador agregado'); }); };
  return <section className="tarjeta pila"><h2>Aseadores</h2><p className="suave">No entran al sistema. Sirven para anotar sus pagos en Gastos y entradas.</p>
    {lista?.map(a => <div className="fila" key={a.id}><b>{a.nombre}</b><button className="peligro" onClick={() => confirm(`¿Quitar a ${a.nombre}? Sus pagos anteriores se conservan.`) && hacer(() => api(`/api/admin/aseador/${a.id}/quitar`, {}))}>Quitar</button></div>)}
    {lista?.length === 0 && <p className="suave">Todavía no hay aseadores.</p>}
    <form className="pila" onSubmit={agregar}><label>Nombre<input name="nombre" maxLength="40" autoComplete="off" required /></label><button className="primario">Agregar aseador</button></form></section>;
}

const cuando = f => `${f.slice(8, 10)}/${f.slice(5, 7)} a las ${f.slice(11, 16)}`;
const faltan = p => [p.falta > 0 && `${pesos(p.falta)} en efectivo`, p.falta_banco > 0 && `${pesos(p.falta_banco)} en transferencias`].filter(Boolean).join(' y ');

function resumenPendientes(lista) {
  const cierres = lista.filter(p => p.tipo === 'faltante').length;
  return [lista.some(p => p.tipo === 'abierta') && 'Caja abierta', cierres > 0 && (cierres === 1 ? 'Faltó dinero en 1 cierre' : `Faltó dinero en ${cierres} cierres`)].filter(Boolean).join(' · ');
}

/** El dueño disuelve lo pendiente de un cajero, uno por uno y con motivo. */
function Pendientes({ cajero, recargar, avisar, cerrar }) {
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const p = cajero.pendientes[0];
  const abierta = p.tipo === 'abierta';
  const enviar = async e => {
    e.preventDefault(); const f = new FormData(e.target); const contado = String(f.get('contado') || '').replace(/\D/g, '');
    setOcupado(true); setError('');
    try {
      await api(`/api/admin/cajero/${cajero.id}/resolver`, { turno: p.turno, tipo: p.tipo, motivo: f.get('motivo'), ...(contado ? { contado: Number(contado) } : {}) });
      avisar(cajero.pendientes.length > 1 ? 'Resuelto. Falta otro pendiente.' : `Listo. Ya puedes quitar a ${cajero.nombre} si quieres.`);
    } catch (x) { setError(x.message); }
    await recargar(); setOcupado(false);
  };
  return <Dialogo alCerrar={cerrar}><h2>Pendiente de {cajero.nombre}</h2>
    {cajero.pendientes.length > 1 && <p className="suave">Tiene {cajero.pendientes.length} pendientes. Resuélvelos uno por uno.</p>}
    <form className="pila" key={`${p.turno}-${p.tipo}`} onSubmit={enviar}>
      {abierta
        ? <p>Tiene la <b>caja abierta</b> desde el {cuando(p.abierto)}. Debería haber <b>{pesos(p.esperado)}</b> en efectivo. Al resolverlo, la caja se cierra.</p>
        : <p>En el cierre del {cuando(p.cerrado)} faltaron <b>{faltan(p)}</b>.</p>}
      {abierta && <label>Efectivo que contaste (opcional)<input {...CAMPO_PESOS} name="contado" placeholder="Déjalo vacío si no se contó" /></label>}
      <label>Motivo<textarea name="motivo" rows="3" minLength="5" maxLength="200" required placeholder={abierta ? 'Ej. Se fue sin cerrar la caja' : 'Ej. Se le descontó del pago'} /></label>
      <p className="suave">No se borra nada: el motivo queda guardado en Consolidado, junto al cierre.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primario" disabled={ocupado}>{abierta ? 'Cerrar la caja y resolver' : 'Marcar como resuelto'}</button>
      <button type="button" onClick={cerrar}>Cancelar</button></form></Dialogo>;
}

function Cajeros({ avisar }) {
  const [d, recargar] = useConsulta('/api/admin/cajeros', true);
  const [cambia, setCambia] = useState(null);
  const [resuelve, setResuelve] = useState(null);
  const [base, setBase] = useState(null);
  const pendiente = d?.cajeros.find(c => c.id === resuelve);
  const hacer = async (f, listo) => { try { await f(); await recargar(); listo?.(); } catch (e) { avisar(e.message, true); } };
  const agregar = e => { e.preventDefault(); const f = e.target; hacer(() => api('/api/admin/cajero', Object.fromEntries(new FormData(f))), () => { f.reset(); avisar('Cajero agregado'); }); };
  const clave = e => { e.preventDefault(); const f = e.target; hacer(() => api(`/api/admin/cajero/${cambia.id}/clave`, { clave: new FormData(f).get('clave') }), () => { setCambia(null); avisar('Contraseña cambiada'); }); };
  const guardarBase = e => { e.preventDefault(); const v = String(new FormData(e.target).get('base')).replace(/\D/g, ''); hacer(() => api(`/api/admin/cajero/${base.id}/base`, { base: v === '' ? null : +v }), () => { setBase(null); avisar('Base guardada'); }); };
  return <section className="tarjeta pila"><h2>Cajeros</h2><p className="suave">Ven las mesas, cobran y manejan el flujo de caja del día.</p>
    {d?.cajeros.map(c => <div className="fila" key={c.id}><span><b>{c.nombre}</b><br /><span className="suave">{c.correo}{c.base != null && <><br />Base que le entregas: {pesos(c.base)}</>}</span>{c.pendientes.length > 0 && <span className="aviso-pendiente">{resumenPendientes(c.pendientes)}</span>}</span>
      <span className="grupo-botones"><button onClick={() => setBase(c)}>Base</button><button onClick={() => setCambia(c)}>Contraseña</button>{c.pendientes.length > 0
        ? <button className="primario" onClick={() => setResuelve(c.id)}>Resolver pendiente</button>
        : <button className="peligro" onClick={() => confirm(`¿Quitar a ${c.nombre}? Perderá el acceso de inmediato.`) && hacer(() => api(`/api/admin/cajero/${c.id}/quitar`, {}))}>Quitar</button>}</span></div>)}
    {d?.cajeros.length === 0 && <p className="suave">Todavía no hay cajeros.</p>}
    <form className="pila" onSubmit={agregar}><label>Nombre<input name="nombre" maxLength="40" required /></label><label>Correo<input name="correo" type="email" maxLength="120" autoComplete="off" required /></label>
      <label>Contraseña (8 caracteres o más)<input name="clave" type="password" minLength="8" autoComplete="new-password" required /></label><button>Agregar cajero</button></form>
    {pendiente?.pendientes.length > 0 && <Pendientes cajero={pendiente} recargar={recargar} avisar={avisar} cerrar={() => setResuelve(null)} />}
    {base && <Dialogo alCerrar={() => setBase(null)}><h2>Base de {base.nombre}</h2><p>El dinero que le entregas para empezar. Si al abrir la caja escribe otra cantidad, lo verás en Consolidado.</p>
      <form className="pila" onSubmit={guardarBase}><label>Base (COP)<input {...CAMPO_PESOS} name="base" defaultValue={base.base == null ? '' : miles(base.base)} placeholder="Déjalo vacío para no controlarla" /></label>
      <button className="primario">Guardar</button><button type="button" onClick={() => setBase(null)}>Cancelar</button></form></Dialogo>}
    {cambia && <Dialogo alCerrar={() => setCambia(null)}><h2>Contraseña de {cambia.nombre}</h2><form className="pila" onSubmit={clave}><label>Nueva contraseña<input name="clave" type="password" minLength="8" autoComplete="new-password" required /></label>
      <button className="primario">Guardar</button><button type="button" onClick={() => setCambia(null)}>Cancelar</button></form></Dialogo>}</section>;
}

function Meseros({ avisar }) {
  const [d, recargar] = useConsulta('/api/admin/meseros', true);
  const hacer = async (f, listo) => { try { await f(); await recargar(); listo?.(); } catch (e) { avisar(e.message, true); } };
  const agregar = e => { e.preventDefault(); const f = e.target; hacer(() => api('/api/admin/mesero', Object.fromEntries(new FormData(f))), () => { f.reset(); avisar('Mesero agregado'); }); };
  return <section className="tarjeta pila"><h2>Meseros</h2>
    {d?.meseros.map(m => <div className="fila" key={m.id}><span><b>{m.nombre}</b><br /><span className="suave">{m.hoy} {m.hoy === 1 ? 'pedido' : 'pedidos'} hoy, {pesos(m.ventas)}<br />{m.activo === 0 ? 'Ya no trabaja aquí' : (m.mesas ? `Atiende ${m.mesas}` : 'Sin mesas asignadas')}</span></span>
      {m.activo !== 0 && <button className="peligro" onClick={() => confirm(`¿Quitar a ${m.nombre}? Perderá el acceso de inmediato.`) && hacer(() => api(`/api/admin/mesero/${m.id}/quitar`, {}))}>Quitar</button>}</div>)}
    {d?.meseros.length === 0 && <p className="suave">Todavía no hay meseros.</p>}
    <form className="pila" onSubmit={agregar}><label>Nombre<input name="nombre" maxLength="40" required /></label><label>PIN (4 números o más)<input name="pin" inputMode="numeric" autoComplete="off" pattern="[0-9]{4,12}" title="De 4 a 12 números" required /></label><button>Agregar mesero</button></form></section>;
}
