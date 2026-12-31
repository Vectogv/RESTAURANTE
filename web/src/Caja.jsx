import { useState } from 'react';
import { api, Dialogo, claseEstado, nombreEstado, pesos, useAviso, useConsulta } from './comun.jsx';
import ControlMesas from './ControlMesas.jsx';
import CancelarPedido from './CancelarPedido.jsx';

function Cuenta({ m, mesas, meseros, admin, recargar, cerrar, avisar }) {
  const libres = mesas.filter(x => !x.cuenta);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const hacer = async f => {
    setOcupado(true); setError('');
    try { await f(); } catch (e) { setError(e.message); }
    await recargar(); setOcupado(false);
  };
  return <Dialogo alCerrar={cerrar}>
    <div className="fila"><h2>{m.nombre}</h2><button onClick={cerrar}>Cerrar</button></div>
    <label>Mesero que la atiende<select value={m.mesero_id ?? ''} disabled={ocupado} onChange={e => { const w = e.target.value; hacer(() => api(`/api/caja/mesa/${m.id}/mesero`, { mesero: w ? +w : null })); }}>
      <option value="">Sin asignar</option>{meseros.map(w => <option key={w.id} value={w.id}>{w.nombre}</option>)}</select></label>
    {m.cuenta && libres.length > 0 && <label>Pasar la cuenta a otra mesa<select value="" disabled={ocupado} onChange={e => {
      const a = libres.find(x => x.id === +e.target.value);
      if (a && confirm(`¿Pasar la cuenta de ${m.nombre} a ${a.nombre}?`)) hacer(async () => { await api(`/api/caja/cuenta/${m.cuenta}/mover`, { mesa: a.id }); avisar(`Cuenta pasada a ${a.nombre}`); cerrar(); });
    }}><option value="">Elegir mesa libre</option>{libres.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>}
    {m.pedidos.length === 0 && <p>Mesa libre, sin pedidos.</p>}
    {m.pedidos.map(p => <div className="tarjeta" key={p.id}>
      <div className="fila"><span className="suave">Pedido {p.id}</span><span className={'estado ' + claseEstado(p)}>{nombreEstado(p)}</span></div>
      {p.items.map((i, k) => <div className="fila" key={k}><span>{i.cantidad} × {i.nombre}</span><span className="num">{pesos(i.precio * i.cantidad)}</span></div>)}
      {p.anulado_motivo && <p className="suave">Motivo: {p.anulado_motivo}{p.anulado_por ? ` · ${p.anulado_por}` : ''}</p>}
      {admin && p.estado !== 'anulado' && <CancelarPedido pedido={p} alCancelar={recargar} />}
    </div>)}
    {error && <p className="nota" role="alert">{error}</p>}
    {m.cuenta && <div className="pila">
      <div className="fila"><b>Total</b><b className="num grande">{pesos(m.total)}</b></div>
      <p>El cobro lo hace el cajero con su caja abierta.</p>
      <a className="boton" href={`/recibo/${m.cuenta}`} target="_blank">Imprimir cuenta</a>
    </div>}
    <a className="boton" href={`/mesero/${m.token}`}>Tomar pedido para esta mesa</a>
  </Dialogo>;
}

export default function Caja({ rol }) {
  const [d, recargar, error] = useConsulta('/api/caja', true);
  const [abierta, setAbierta] = useState(null);
  const [aviso, avisar] = useAviso();
  if (!d) return <main>{error ? error.message : 'Cargando…'}</main>;
  const m = d.mesas.find(x => x.id === abierta);
  return <main className="caja">{aviso}
    <section className="pila"><h1>Mesas y cobro</h1><p className="suave">El cobro lo hace el cajero con su caja abierta.</p>{error && <p className="nota">{error.message}</p>}
      <ControlMesas mesas={d.mesas} abrir={setAbierta} /></section>
    <aside className="tarjeta pila"><h2>Ventas de hoy</h2><b className="num grande">{pesos(d.total_dia)}</b>
      {Object.entries(d.por_metodo).filter(([k, v]) => k !== 'Tarjeta' || v > 0).map(([k, v]) => <div className="fila" key={k}><span>{k}</span><span className="num">{pesos(v)}</span></div>)}
      {d.propinas_dia > 0 && <p className="suave">En el dinero recibido hay {pesos(d.propinas_dia)} de propinas, que no son venta.</p>}
      <h3>Cuentas cobradas ({d.ventas.length})</h3>
      {d.ventas.map(v => <div className="fila" key={v.id}><a href={`/recibo/${v.id}`} target="_blank">{v.mesa}, {v.cerrada.slice(11, 16)}</a><span className="num">{pesos(v.total)}</span></div>)}
      {!d.ventas.length && <p className="suave">Todavía no hay cobros hoy.</p>}</aside>
    {m && <Cuenta key={m.id} m={m} mesas={d.mesas} meseros={d.meseros} admin={rol === 'caja'} recargar={recargar} cerrar={() => setAbierta(null)} avisar={avisar} />}
  </main>;
}
