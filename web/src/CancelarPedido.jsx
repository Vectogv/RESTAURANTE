import { useState } from 'react';
import { api, Dialogo } from './comun.jsx';

export default function CancelarPedido({ pedido, alCancelar, texto = 'Cancelar pedido' }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const puede = pedido.estado === 'nuevo' || pedido.estado === 'preparando';
  if (pedido.estado === 'anulado' || pedido.estado === 'entregado') return null;
  if (!puede) return <p className="suave">Ya está listo: no se puede cancelar.</p>;

  const enviar = async e => {
    e.preventDefault();
    setOcupado(true);
    setError('');
    try {
      await api(`/api/pedido/${pedido.id}/anular`, { motivo: motivo.trim() });
      setAbierto(false);
      setMotivo('');
      await alCancelar();
    } catch (err) {
      setError(err.message);
    }
    setOcupado(false);
  };

  return <>
    <button className="peligro" disabled={ocupado} onClick={() => { setError(''); setAbierto(true); }}>{texto}</button>
    {abierto && <Dialogo alCerrar={() => !ocupado && setAbierto(false)}>
      <form className="pila" onSubmit={enviar}>
        <h2>Cancelar pedido #{pedido.id}</h2>
        <p className="suave">Esta acción lo quita de la cocina y de la cuenta.</p>
        <label>Motivo<input maxLength="100" autoComplete="off" required value={motivo} placeholder="Ej. El cliente cambió de idea" onChange={e => setMotivo(e.target.value)} /></label>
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
