import { useEffect, useState } from 'react';
import { api, cuando, Dialogo, pesos, sonar, useAviso, useAvisoCarta, useConsulta } from './comun.jsx';

const SITUACION = { libre: 'Libre', carta: 'Revisando carta', pidiendo: 'Solicitando pedido', pedido: 'Ya pidió', ocupada: 'Ocupada' };
const lista = platos => platos.map(p => `${p.nombre} × ${p.cantidad}`);

/** Qué hay en la mesa, sin precios ni notas: solo para que el mesero sepa qué está pasando. */
function Detalle({ mesa, cerrar }) {
  return <Dialogo alCerrar={cerrar}><div className="fila"><h2>{mesa.nombre}</h2><span className={`ms-estado ms-${mesa.situacion}`}>{SITUACION[mesa.situacion]}</span></div>
    {mesa.abierta && <p className="suave">Desde {cuando(mesa.abierta)}</p>}
    {mesa.platos.length ? <ul className="ms-platos">{mesa.platos.map(p => <li key={p.nombre}><span>{p.nombre}</span><b>× {p.cantidad}</b></li>)}</ul> : <p className="suave">Ya no hay platos en esta mesa.</p>}
    <a className="boton primario" href={`/mesero/${mesa.token}`}>Agregar pedido</a><button type="button" onClick={cerrar}>Cerrar</button></Dialogo>;
}

export default function Mesero({ rol }) {
  const [d, recargar, error] = useConsulta('/api/mesero', true);
  const [aviso, avisar] = useAviso();
  const [ocupado, setOcupado] = useState(null);
  const [abierta, setAbierta] = useState(null);
  useAvisoCarta(rol === 'mesero' ? d?.mesas.filter(m => m.situacion === 'carta') : null, avisar);  // a la caja ya le avisa el menú
  useEffect(() => {  // suena una vez cuando un cliente pide desde su celular
    if (!d) return;
    // Se recuerda en la pestaña: si estaba tomando otro pedido, el aviso le sale al volver.
    let ultimo = null;
    try { ultimo = sessionStorage.getItem('mesero:ultimo'); sessionStorage.setItem('mesero:ultimo', Math.max(+ultimo, ...d.del_qr.map(p => p.id))); } catch { /* sin memoria */ }
    const nuevos = ultimo === null ? [] : d.del_qr.filter(p => p.id > +ultimo);
    if (!nuevos.length || rol !== 'mesero') return;
    sonar();
    avisar(`${[...new Set(nuevos.map(p => d.mesas.find(m => m.id === p.mesa)?.nombre))].join(', ')}: hay un pedido nuevo`);
  }, [d?.del_qr]);
  if (!d) return <main>{error ? error.message : 'Cargando…'}</main>;
  const entregar = async p => {
    setOcupado(p.id);
    try { await api(`/api/pedido/${p.id}/estado`, { desde: 'listo' }); } catch (e) { avisar(e.message, true); }
    await recargar(); setOcupado(null);
  };
  return <main className="pila">{aviso}{error && <p className="nota">{error.message}</p>}
    {d.listos.length > 0 && <section className="pila"><h1>Listos para llevar</h1>{d.listos.map(p => <article className="tarjeta pila" key={p.id}><h2>{p.mesa}</h2>
      <ul>{p.items.map((i, k) => <li key={k}>{i.cantidad} × {i.nombre}{i.nota && <span className="nota"> ({i.nota})</span>}</li>)}</ul>
      <button className="primario" disabled={ocupado === p.id} onClick={() => entregar(p)}>Entregado</button></article>)}</section>}
    <h1>{d.ventas ? 'Tus mesas' : 'Tomar pedido'}</h1>{!d.mesas.length && <p className="suave">No tienes mesas asignadas. Pídele a la caja que te asigne.</p>}<div className="mesas">{d.mesas.map(m => {
      const dentro = <><strong>{m.nombre}</strong><span className={`ms-estado ms-${m.situacion}`}>{SITUACION[m.situacion]}</span>
        {m.platos.length > 0 && <span className="ms-resumen">{lista(m.platos.slice(0, 2)).join(', ')}{m.platos.length > 2 && ` y ${m.platos.length - 2} más`}</span>}</>;
      const clase = 'mesa' + (m.situacion === 'libre' ? '' : ' abierta');
      return m.platos.length ? <button type="button" key={m.id} className={clase} onClick={() => setAbierta(m.id)}>{dentro}</button>
        : <a key={m.id} className={'boton ' + clase} href={`/mesero/${m.token}`}>{dentro}</a>;
    })}</div>
    {abierta && d.mesas.some(m => m.id === abierta) && <Detalle mesa={d.mesas.find(m => m.id === abierta)} cerrar={() => setAbierta(null)} />}
    {d.ventas && <section className="tarjeta pila"><h2>Tus ventas de hoy</h2>{d.ventas.map(v => <div className="fila" key={v.id}><span>{v.nombre}<br /><span className="suave">{v.pedidos} {v.pedidos === 1 ? 'pedido' : 'pedidos'}</span></span><span className="num">{pesos(v.total)}</span></div>)}
      {d.ventas.length ? <div className="fila"><b>Total</b><b className="num">{pesos(d.ventas.reduce((s, v) => s + v.total, 0))}</b></div> : <p className="suave">Todavía no tienes ventas hoy.</p>}</section>}</main>;
}
