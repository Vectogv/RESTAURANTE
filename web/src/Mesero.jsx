import { useState } from 'react';
import { api, pesos, useAviso, useConsulta } from './comun.jsx';

export default function Mesero() {
  const [d, recargar, error] = useConsulta('/api/mesero', 4000);
  const [aviso, avisar] = useAviso();
  const [ocupado, setOcupado] = useState(null);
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
    <h1>{d.ventas ? 'Tus mesas' : 'Tomar pedido'}</h1>{!d.mesas.length && <p className="suave">No tienes mesas asignadas. Pídele a la caja que te asigne.</p>}<div className="mesas">{d.mesas.map(m => <a key={m.id} className={'boton mesa' + (m.ocupada ? ' abierta' : '')} href={`/mesero/${m.token}`}><strong>{m.nombre}</strong>{m.ocupada ? 'Ocupada' : 'Libre'}</a>)}</div>
    {d.ventas && <section className="tarjeta pila"><h2>Tus ventas de hoy</h2>{d.ventas.map(v => <div className="fila" key={v.id}><span>{v.nombre}<br /><span className="suave">{v.pedidos} {v.pedidos === 1 ? 'pedido' : 'pedidos'}</span></span><span className="num">{pesos(v.total)}</span></div>)}
      {d.ventas.length ? <div className="fila"><b>Total</b><b className="num">{pesos(d.ventas.reduce((s, v) => s + v.total, 0))}</b></div> : <p className="suave">Todavía no tienes ventas hoy.</p>}</section>}</main>;
}
