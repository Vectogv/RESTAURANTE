import { useEffect, useState } from 'react';
import { api, ESTADO, pesos, useAviso, useConsulta } from './comun.jsx';
import CancelarPedido from './CancelarPedido.jsx';

const FILTROS = [['Todos', null], ['En cocina', 'nuevo'], ['En preparación', 'preparando'], ['Listos', 'listo'], ['Entregados', 'entregado'], ['Anulados', 'anulado']];
const SIGUIENTE = { nuevo: 'Empezar', preparando: 'Marcar listo', listo: 'Entregado' };

export default function Pedidos() {
  const [dia, setDia] = useState('');
  const [filtro, setFiltro] = useState(null);
  const [d, recargar, error] = useConsulta('/api/admin/pedidos?dia=' + dia, 4000);
  const [aviso, avisar] = useAviso();
  const [ocupado, setOcupado] = useState(null);
  const cargado = !!d;
  // El pedido enlazado aún no existe cuando abre la página: se busca al llegar los datos.
  useEffect(() => { if (cargado && location.hash) location.replace(location.hash); }, [cargado]);
  const hacer = async (p, f) => { setOcupado(p.id); try { await f(); } catch (e) { avisar(e.message, true); } await recargar(); setOcupado(null); };
  const lista = d?.pedidos.filter(p => !filtro || p.estado === filtro) ?? [];
  return <main className="pila">{aviso}<header className="cabecera"><div><h1>Pedidos</h1><p className="suave">Llegan solos desde las mesas.</p></div>
    <label>Día<input type="date" value={dia || d?.dia || ''} onChange={e => setDia(e.target.value)} /></label></header>
    <div className="chips" role="group" aria-label="Estado">{FILTROS.map(([t, e]) => <button key={t} aria-pressed={filtro === e} onClick={() => setFiltro(e)}>{t} ({d?.pedidos.filter(p => !e || p.estado === e).length ?? 0})</button>)}</div>
    {error && <p className="nota" role="alert">{error.message}</p>}
    {d && !lista.length && <p className="suave">No hay pedidos para mostrar.</p>}
    <div className="tickets">{lista.map(p => <article className="pedido pila" id={`p${p.id}`} key={p.id}>
      <div className="fila"><h2>{p.mesa}</h2><span className={'estado ' + p.estado}>{ESTADO[p.estado]}</span></div>
      <p className="suave">Pedido #{p.id}, {p.creado.slice(0, 10) !== d.dia && p.creado.slice(0, 10) + ' '}{p.creado.slice(11, 16)}{p.mesero && `, tomó ${p.mesero}`}</p>
      <div>{p.items.map((i, k) => <div key={k}><div className="fila"><span>{i.cantidad} × {i.nombre}</span><span className="num">{pesos(i.precio * i.cantidad)}</span></div>{i.nota && <p className="nota">{i.nota}</p>}</div>)}</div>
      <div className="fila"><b>Total</b><b className="num">{pesos(p.total)}</b></div>
      {p.anulado_motivo && <p className="suave">Cancelado{p.anulado_por ? ` por ${p.anulado_por}` : ''}: {p.anulado_motivo}</p>}
      <div className="acciones">{SIGUIENTE[p.estado] && <button className="primario" disabled={ocupado === p.id} onClick={() => hacer(p, () => api(`/api/pedido/${p.id}/estado`, { desde: p.estado }))}>{SIGUIENTE[p.estado]}</button>}
        <a className="boton" href={`/ticket/${p.id}`} target="_blank" rel="noreferrer">Imprimir</a>
        {p.estado !== 'anulado' && <CancelarPedido pedido={p} alCancelar={recargar} />}</div></article>)}</div></main>;
}
