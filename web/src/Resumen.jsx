import { useState } from 'react';
import { pesos, useConsulta } from './comun.jsx';
import ReportesExtra from './ReportesExtra.jsx';

const iso = d => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const hace = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const PERIODOS = [['Hoy', 0, 0], ['Ayer', 1, 1], ['Últimos 2 días', 1, 0], ['Últimos 7 días', 6, 0], ['Últimos 30 días', 29, 0]];
const signo = n => n < 0 ? '−' + pesos(-n) : pesos(n);

const Dato = ({ t, v, children }) => <div className="tarjeta"><h2>{t}</h2><b className="num grande">{v}</b>{children && <p className="suave">{children}</p>}</div>;

export default function Resumen() {
  const [[desde, hasta], setRango] = useState([hace(0), hace(0)]);
  const [d, , error] = useConsulta(`/api/admin/resumen?desde=${desde}&hasta=${hasta}`, 10000);
  const conPedidos = d?.mesas.filter(m => m.pedidos) ?? [];
  return <main className="pila"><h1>Reportes</h1>
    <div className="tarjeta pila"><div className="grupo-botones">{PERIODOS.map(([t, a, b]) => {
      const activo = desde === hace(a) && hasta === hace(b);
      return <button key={t} aria-pressed={activo} className={activo ? 'primario' : ''} onClick={() => setRango([hace(a), hace(b)])}>{t}</button>;
    })}</div>
      <div className="campos"><label>Desde<input type="date" value={desde} max={hasta} onChange={e => e.target.value && setRango([e.target.value, hasta])} /></label>
        <label>Hasta<input type="date" value={hasta} min={desde} onChange={e => e.target.value && setRango([desde, e.target.value])} /></label></div></div>
    {error && <p className="nota" role="alert">{error.message}</p>}
    {d && <>
      <section className="datos">
        <Dato t="Ganancia aproximada" v={signo(d.total.ganancia)}>Ventas menos costo de platos y gastos</Dato>
        <Dato t="Ventas cobradas" v={pesos(d.total.ventas)} />
        <Dato t="Costo de los platos" v={pesos(d.total.costo)} />
        <Dato t="Gastos" v={pesos(d.total.gastos)} />
        <Dato t="Efectivo en caja ahora" v={d.efectivo === null ? 'Caja cerrada' : pesos(d.efectivo)}><a href="/efectivo">Control de efectivo</a></Dato>
        <Dato t="Mesas ocupadas ahora" v={`${d.mesas.filter(m => m.ocupada).length} de ${d.mesas.length}`} />
        <Dato t="Mesas que pidieron" v={conPedidos.length}>{conPedidos.reduce((s, m) => s + m.pedidos, 0)} pedidos en el periodo</Dato>
        <Dato t="Valor del inventario" v={pesos(d.valor_inventario)}><a href="/inventario">Ver inventario</a></Dato>
      </section>
      {d.total.sin_costo > 0 && <p className="nota">{pesos(d.total.sin_costo)} en ventas son de platos sin costo registrado, así que la ganancia real es menor. <a href="/menu">Poner costos en Menú</a></p>}
      {d.por_acabarse.length > 0 && <section className="tarjeta"><h2>Por acabarse</h2><ul>{d.por_acabarse.map(i => <li key={i.nombre}>{i.nombre}: quedan {i.cantidad.toLocaleString('es-CO')} {i.unidad}</li>)}</ul></section>}
      <section className="tarjeta desliza"><h2>Por mesa</h2><table className="tabla"><thead><tr><th>Mesa</th><th>Ahora</th><th>Pedidos</th><th>Total pedido</th></tr></thead>
        <tbody>{d.mesas.map(m => <tr key={m.id}><td>{m.nombre}</td><td>{m.ocupada ? 'Ocupada' : 'Libre'}</td><td className="num">{m.pedidos}</td><td className="num">{pesos(m.pedido)}</td></tr>)}</tbody></table></section>
      <section className="tarjeta desliza"><h2>Por día</h2><table className="tabla"><thead><tr><th>Día</th><th>Ventas</th><th>Costo</th><th>Gastos</th><th>Ganancia aprox.</th></tr></thead>
        <tbody>{[...d.dias].reverse().map(x => <tr key={x.dia}><td className="num">{x.dia}</td><td className="num">{pesos(x.ventas)}</td><td className="num">{pesos(x.costo)}</td><td className="num">{pesos(x.gastos)}</td><td className="num"><b>{signo(x.ganancia)}</b></td></tr>)}</tbody></table></section>
    </>}
    <ReportesExtra desde={desde} hasta={hasta} /></main>;
}
