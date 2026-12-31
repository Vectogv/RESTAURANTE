import { useEffect, useRef, useState } from 'react';
import { api, claseEstado, conCocina, nombreEstado, pesos, useAviso, useConsulta } from './comun.jsx';
import { usePaginas } from './Paginas.jsx';
import CancelarPedido from './CancelarPedido.jsx';

const FILTROS = [['Todos', null], ['En cocina', 'nuevo'], ['En preparación', 'preparando'], ['Listos', 'listo'], ['Entregados', 'entregado'], ['Anulados', 'anulado']];
const SIN_COCINA = [['Todos', null], ['Por cobrar', 'cobrar'], ['Cobrados', 'cobrado'], ['Anulados', 'anulado']];
const grupo = p => conCocina() || p.estado === 'anulado' ? p.estado : p.pagado ? 'cobrado' : 'cobrar';
const SIGUIENTE = { nuevo: 'Empezar', preparando: 'Marcar listo', listo: 'Entregado' };

export default function Pedidos() {
  const [dia, setDia] = useState('');
  const [filtro, setFiltro] = useState(null);
  const [d, recargar, error] = useConsulta('/api/admin/pedidos?dia=' + dia, true);
  const [aviso, avisar] = useAviso();
  const [ocupado, setOcupado] = useState(null);
  const cargado = !!d;
  const hacer = async (p, f) => { setOcupado(p.id); try { await f(); } catch (e) { avisar(e.message, true); } await recargar(); setOcupado(null); };
  const lista = d?.pedidos.filter(p => !filtro || grupo(p) === filtro) ?? [];
  const [visibles, pie, irA] = usePaginas(lista, 12, (dia || d?.dia || '') + '|' + (filtro || ''));
  const buscado = useRef('');
  useEffect(() => {
    if (!cargado || !location.hash) return;
    if (buscado.current === location.hash) return;
    const id = +location.hash.slice(2);
    const i = lista.findIndex(p => p.id === id);
    if (i >= 0 && !visibles.some(p => p.id === id)) { irA(i); return; }  // primero su página, luego el salto
    buscado.current = location.hash;
    location.replace(location.hash);
  }, [cargado, lista, visibles]);
  return <main className="pila">{aviso}<header className="cabecera"><div><h1>Pedidos</h1><p className="suave">Llegan solos desde las mesas.</p></div>
    <label>Día<input type="date" value={dia || d?.dia || ''} onChange={e => setDia(e.target.value)} /></label></header>
    <div className="chips" role="group" aria-label="Estado">{(conCocina() ? FILTROS : SIN_COCINA).map(([t, e]) => <button key={t} aria-pressed={filtro === e} onClick={() => setFiltro(e)}>{t} ({d?.pedidos.filter(p => !e || grupo(p) === e).length ?? 0})</button>)}</div>
    {error && <p className="nota" role="alert">{error.message}</p>}
    {d && !lista.length && <p className="suave">No hay pedidos para mostrar.</p>}
    <div className="tickets">{visibles.map(p => <article className="pedido pila" id={`p${p.id}`} key={p.id}>
      <div className="fila"><h2>{p.mesa}</h2><span className={'estado ' + claseEstado(p)}>{nombreEstado(p)}</span></div>
      <p className="suave">Pedido #{p.id}, {p.creado.slice(0, 10) !== d.dia && p.creado.slice(0, 10) + ' '}{p.creado.slice(11, 16)}{p.mesero && `, tomó ${p.mesero}`}</p>
      <div>{p.items.map((i, k) => <div key={k}><div className="fila"><span>{i.cantidad} × {i.nombre}</span><span className="num">{pesos(i.precio * i.cantidad)}</span></div>{i.nota && <p className="nota">{i.nota}</p>}</div>)}</div>
      <div className="fila"><b>Total</b><b className="num">{pesos(p.total)}</b></div>
      {p.anulado_motivo && <p className="suave">Cancelado{p.anulado_por ? ` por ${p.anulado_por}` : ''}: {p.anulado_motivo}</p>}
      <div className="acciones">{conCocina() && SIGUIENTE[p.estado] && <button className="primario" disabled={ocupado === p.id} onClick={() => hacer(p, () => api(`/api/pedido/${p.id}/estado`, { desde: p.estado }))}>{SIGUIENTE[p.estado]}</button>}
        <a className="boton" href={`/ticket/${p.id}`} target="_blank" rel="noreferrer">Imprimir</a>
        {p.estado !== 'anulado' && !p.pagado && <CancelarPedido pedido={p} alCancelar={recargar} />}</div></article>)}</div>
    {pie}</main>;
}
