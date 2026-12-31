import { useEffect } from 'react';
import { api, pesos, useConsulta } from './comun.jsx';

function Hoja({ url, alCargar, children }) {
  const [d, , error] = useConsulta(url);
  useEffect(() => { if (d) { alCargar?.(); print(); } }, [d]);
  if (!d) return <main>{error?.message}</main>;
  return <div className="rollo">{children(d)}</div>;
}
export function Ticket({ id }) {
  const visto = () => { api(`/api/pedido/${id}/visto`, {}).catch(() => {}); };  // con la comanda en pantalla, la caja ya lo vio
  return <Hoja url={`/api/pedido/${id}`} alCargar={visto}>{p => <><h1>{p.mesa}</h1><p className="c">Pedido {p.id}<br />{p.creado}{p.mesero && <><br />Tomó {p.mesero}</>}</p><hr />
  {p.items.map((i, k) => <div key={k}><p className="grande">{i.cantidad} x {i.nombre}</p>{i.nota && <p>** {i.nota}</p>}</div>)}<hr /></>}</Hoja>;
}

export const Recibo = ({ id }) => <Hoja url={`/api/cuenta/${id}`}>{c => {
  const propina = c.propina || 0;
  const pagos = c.pagos?.length ? c.pagos : [{ metodo: c.metodo, monto: c.total + propina, recibido: c.recibido, referencia: c.referencia }];
  const cambio = pagos.reduce((s, p) => s + (p.metodo === 'Efectivo' ? (p.recibido || 0) - p.monto : 0), 0);
  return <><p className="c grande">{c.negocio}</p><p className="c">{c.mesa}, cuenta {c.id}<br />{c.cerrada || c.abierta}</p><hr />
    {c.pedidos.flatMap(p => p.items).map((i, k) => <div className="fila" key={k}><span>{i.cantidad} x {i.nombre}</span><span>{pesos(i.precio * i.cantidad)}</span></div>)}<hr />
    {c.cerrada ? <>
      <div className="fila"><span>Consumo</span><span>{pesos(c.total)}</span></div>
      {propina > 0 && <div className="fila"><span>Propina voluntaria</span><span>{pesos(propina)}</span></div>}
      <div className="fila grande"><span>Total pagado</span><span>{pesos(c.total + propina)}</span></div>
      <hr />
      {pagos.map((p, k) => <div className="fila" key={k}><span>{p.metodo}{p.referencia ? ` · ${p.referencia}` : ''}</span><span>{pesos(p.monto)}</span></div>)}
      {cambio > 0 && <div className="fila"><span>Cambio en efectivo</span><span>{pesos(cambio)}</span></div>}
    </> : <>
      <div className="fila grande"><span>TOTAL</span><span>{pesos(c.total)}</span></div>
      <p className="c">Pendiente de pago</p>
    </>}
    <hr /><p className="c">No es factura de venta</p></>;
}}</Hoja>;
