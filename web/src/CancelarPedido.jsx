import { useState } from 'react';
import { api, conCocina, Dialogo } from './comun.jsx';

export default function CancelarPedido({ pedido, alCancelar, texto = 'Cancelar pedido' }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [preparado, setPreparado] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cocina = conCocina();
  const puede = !cocina || pedido.estado === 'nuevo' || pedido.estado === 'preparando';
  if (pedido.estado === 'anulado' || pedido.pagado || (cocina && pedido.estado === 'entregado')) return null;
  if (!puede) return <p className="suave">Ya está listo: no se puede cancelar.</p>;

  const enviar = async e => {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      await api(`/api/pedido/${pedido.id}/anular`, { motivo: motivo.trim(), ...(!cocina && { preparado }) });
      setAbierto(false);
      setMotivo('');
      await alCancelar();
    } catch (err) {
      setError(err.message);
    }
    setOcupado(false);
  };

  return <>
    <button className="peligro" disabled={ocupado} onClick={() => { setError(''); setPreparado(pedido.estado !== 'nuevo'); setAbierto(true); }}>{texto}</button>
    {abierto && <Dialogo alCerrar={() => !ocupado && setAbierto(false)}>
      <form className="pila" onSubmit={enviar}>
        <h2>Cancelar pedido #{pedido.id}</h2>
        <p className="suave">{cocina ? 'Esta acción lo quita de la cocina y de la cuenta.' : 'Se quita de la cuenta. Avísale a la cocina.'}</p>
        <label>Motivo<input maxLength="100" autoComplete="off" required value={motivo} placeholder="Ej. El cliente cambió de idea" onChange={e => setMotivo(e.target.value)} /></label>
        {!cocina && <label className="casilla"><input type="checkbox" checked={preparado} onChange={e => setPreparado(e.target.checked)} />La comida ya se preparó (no vuelve al inventario)</label>}
        {!motivo.trim() && <p className="suave">Escribe el motivo para poder confirmar.</p>}
        {error && <p className="nota" role="alert">{error}</p>}
        <div className="acciones">
          <button type="button" disabled={ocupado} onClick={() => setAbierto(false)}>Volver</button>
          <button className="peligro" disabled={ocupado || !motivo.trim()}>{ocupado ? 'Cancelando…' : 'Confirmar cancelación'}</button>
        </div>
      </form>
    </Dialogo>}
  </>;
}
