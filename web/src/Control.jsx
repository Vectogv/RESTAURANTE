import { useState } from 'react';
import { CircleAlert, CircleCheck, ClipboardCheck, HandCoins, Landmark, Receipt, Undo2, XCircle } from 'lucide-react';
import { api, CAMPO_PESOS, cuando, Dialogo, pesos } from './comun.jsx';
import { usePaginas } from './Paginas.jsx';

const plata = t => +String(t || '').replace(/\D/g, '');

/** Una pregunta corta con uno o dos campos. Si el servidor la rechaza, se queda abierta y dice por qué. */
function Pregunta({ titulo, texto, boton, enviar, cerrar, children }) {
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const mandar = async e => {
    e.preventDefault();
    setError(''); setOcupado(true);
    try { await enviar(Object.fromEntries(new FormData(e.target))); cerrar(); } catch (x) { setError(x.message); setOcupado(false); }
  };
  return (
    <Dialogo alCerrar={cerrar}>
      <h2>{titulo}</h2>
      {texto && <p>{texto}</p>}
      <form className="pila" onSubmit={mandar}>
        {children}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="ng-boton ng-primario" disabled={ocupado}>{boton}</button>
        <button type="button" className="ng-boton" onClick={cerrar}>Cancelar</button>
      </form>
    </Dialogo>
  );
}

function Grupo({ icono: Icono, titulo, ayuda, filas, children }) {
  const [visibles, pie] = usePaginas(filas, 5, titulo);
  if (!filas.length) return null;
  return (
    <div className="ng-revisar">
      <h3><Icono size={18} aria-hidden="true" />{titulo} <span className="fc-contador">{filas.length}</span></h3>
      <p className="fc-ayuda">{ayuda}</p>
      <ul>{visibles.map(children)}</ul>
      {pie}
    </div>
  );
}

function Fila({ titulo, monto, detalle, children }) {
  return (
    <li>
      <div>
        <strong>{titulo}</strong>
        <span>{detalle}</span>
      </div>
      <strong className="ng-monto">{pesos(monto)}</strong>
      <div className="ng-botones">{children}</div>
    </li>
  );
}

const Foto = ({ gasto: g }) => g.foto
  ? <a className="ng-boton" href={`/api/admin/dinero/${g.id}/foto`} target="_blank" rel="noopener noreferrer"><Receipt size={16} aria-hidden="true" />Ver recibo</a>
  : <span className="ng-sin-recibo">{g.persona_tipo ? 'Pago a personal' : 'Sin recibo'}</span>;

const sobraOFalta = (n, donde) => n !== 0 && <strong className={n < 0 ? 'ng-falta' : 'ng-sobra'}>{n < 0 ? 'Faltan' : 'Sobran'} {pesos(Math.abs(n))} {donde}</strong>;

/** Cajas que cerraron con dinero de más o de menos, primero las que faltan. Se quedan hasta que el dueño dice que se enteró. */
export function Alertas({ control: [d, recargar] }) {
  const [ocupado, setOcupado] = useState(null);
  const [fallo, setFallo] = useState('');
  const falta = x => x.diferencia < 0 || x.diferencia_banco < 0;
  if (!d?.descuadres.length) return null;
  const enterado = async id => {
    setFallo(''); setOcupado(id);
    try { await api(`/api/admin/turno/${id}/enterado`, {}); } catch (x) { setFallo(x.message); }
    await recargar();
    setOcupado(null);
  };
  return (
    <section className="ng-alertas" aria-label="Cajas descuadradas">
      {[...d.descuadres].sort((a, b) => falta(b) - falta(a)).map(x => (
        <div className={`fc-panel ng-alerta-caja ${falta(x) ? 'ng-alerta-falta' : ''}`} role="alert" key={x.id}>
          <CircleAlert size={24} aria-hidden="true" />
          <div>
            <h2>{x.cajero} <span>cerró {cuando(x.cerrado)}</span></h2>
            <p>{sobraOFalta(x.diferencia, 'en efectivo')}{sobraOFalta(x.diferencia_banco, 'en el banco')}</p>
          </div>
          <button type="button" className="ng-boton" disabled={ocupado === x.id} onClick={() => enterado(x.id)}><CircleCheck size={17} aria-hidden="true" />Enterado</button>
        </div>
      ))}
      {fallo && <p className="error" role="alert">{fallo}</p>}
    </section>
  );
}

/** Lo que solo el dueño puede confirmar: el banco, los gastos y el dinero que le entregan. */
export function PorRevisar({ control: [d, recargar, error] }) {
  const [pregunta, setPregunta] = useState(null);
  const [ocupado, setOcupado] = useState('');
  const [fallo, setFallo] = useState('');

  const transferencias = d?.transferencias || [];
  const gastos = d?.gastos || [];
  const entregas = d?.entregas || [];
  const buenos = d ? [...d.llegaron.map(x => ({ ...x, que: 'transferencia' })), ...d.aprobados.map(x => ({ ...x, que: 'gasto' }))] : [];
  const malos = d ? [...d.no_llegaron.map(x => ({ ...x, que: 'transferencia' })), ...d.rechazados.map(x => ({ ...x, que: 'gasto' }))] : [];
  const [buenosVisibles, pieBuenos] = usePaginas(buenos, 10, 'buenos');
  const [malosVisibles, pieMalos] = usePaginas(malos, 10, 'malos');

  if (!d) return error ? <p className="fc-panel ng-vacio" role="alert">{error.message}</p> : null;

  const guardar = async (url, cuerpo) => { await api(url, cuerpo); await recargar(); };
  const directo = async (url, cuerpo) => {
    setFallo(''); setOcupado(url);
    try { await guardar(url, cuerpo); } catch (x) { setFallo(x.message); await recargar(); }
    setOcupado('');
  };
  const boton = (texto, url, cuerpo, clase = '') =>
    <button type="button" className={`ng-boton ${clase}`} disabled={ocupado === url} onClick={() => directo(url, cuerpo)}>{texto}</button>;
  const cerrar = () => setPregunta(null);
  const total = transferencias.length + gastos.length + entregas.length;

  return (
    <section className="fc-panel ng-seccion ng-control" aria-label="Por revisar">
      <div className="fc-seccion-titulo">
        <ClipboardCheck size={21} aria-hidden="true" />
        <h2>Por revisar</h2>
        <span className="fc-contador">{total}</span>
      </div>
      <p className="ng-ayuda-seccion">Pendientes que solo tú puedes confirmar, incluidos los de otros días.</p>
      {fallo && <p className="error" role="alert">{fallo}</p>}
      {total === 0 && <p className="ng-vacio"><CircleCheck size={18} aria-hidden="true" /> No tienes nada pendiente por revisar.</p>}

      <Grupo icono={Landmark} titulo="Transferencias" ayuda="Búscalas en tu banco por la referencia." filas={transferencias}>
        {t => {
          const url = `/api/admin/control/transferencia/${t.id}`;
          return (
            <Fila key={t.id} titulo={`Ref. ${t.referencia || 'sin referencia'}`} monto={t.monto} detalle={`${t.mesa} · ${cuando(t.cerrada)} · ${t.cajero || 'Sin cajero'}`}>
              {boton('Llegó', url, { ok: true }, 'ng-primario')}
              <button type="button" className="ng-boton ng-quitar" onClick={() => setPregunta({ tipo: 'transferencia', x: t, url })}>No llegó</button>
            </Fila>
          );
        }}
      </Grupo>

      <Grupo icono={Receipt} titulo="Gastos de caja" ayuda="El dinero ya salió de la caja. Aprueba el gasto o recházalo." filas={gastos}>
        {g => {
          const url = `/api/admin/control/gasto/${g.id}`;
          return (
            <Fila key={g.id} titulo={g.motivo} monto={g.monto} detalle={`${cuando(g.creado)} · ${g.cajero || 'Sin cajero'}`}>
              <Foto gasto={g} />
              {boton('Aprobar', url, { ok: true }, 'ng-primario')}
              <button type="button" className="ng-boton ng-quitar" onClick={() => setPregunta({ tipo: 'gasto', x: g, url })}>Rechazar</button>
            </Fila>
          );
        }}
      </Grupo>

      <Grupo icono={HandCoins} titulo="Dinero entregado al cerrar" ayuda="Confirma cuánto recibiste de verdad." filas={entregas}>
        {e => {
          const url = `/api/admin/turno/${e.id}/recibido`;
          const monto = e.contado - (e.queda || 0);
          return (
            <Fila key={e.id} titulo={`${e.cajero || 'Sin cajero'} → ${e.entrega_a}`} monto={monto}
              detalle={`Cerró ${cuando(e.cerrado)}${e.queda ? ` · dejó ${pesos(e.queda)} en la caja` : ''}${e.contado > e.esperado ? ` · incluye ${pesos(e.contado - e.esperado)} que sobró, aparte` : ''}`}>
              {boton('Recibí todo', url, { monto }, 'ng-primario')}
              <button type="button" className="ng-boton" onClick={() => setPregunta({ tipo: 'entrega', x: { ...e, monto }, url })}>Recibí otra cantidad</button>
            </Fila>
          );
        }}
      </Grupo>

      {malos.length > 0 && (
        <details className="ng-revisar ng-rechazados">
          <summary>Lo que rechazaste ({malos.length})</summary>
          <ul>
            {malosVisibles.map(x => (
              <Fila key={x.que + x.id} monto={x.monto} titulo={x.que === 'gasto' ? x.motivo : `Ref. ${x.referencia || 'sin referencia'}`}
                detalle={`${x.que === 'gasto' ? `Gasto rechazado: ${x.rechazo}` : 'No llegó al banco'} · ${cuando(x.creado || x.cerrada)} · ${x.cajero || 'Sin cajero'}`}>
                <button type="button" className="ng-boton" disabled={!!ocupado} onClick={() => directo(`/api/admin/control/${x.que}/${x.id}`, { ok: true })}>
                  <Undo2 size={16} aria-hidden="true" />{x.que === 'gasto' ? 'Aprobar' : 'Sí llegó'}
                </button>
              </Fila>
            ))}
          </ul>
          {pieMalos}
        </details>
      )}

      {buenos.length > 0 && (
        <details className="ng-revisar ng-rechazados">
          <summary>Lo último que aprobaste ({buenos.length})</summary>
          <ul>
            {buenosVisibles.map(x => (
              <Fila key={x.que + x.id} monto={x.monto} titulo={x.que === 'gasto' ? x.motivo : `Ref. ${x.referencia || 'sin referencia'}`}
                detalle={`${x.que === 'gasto' ? 'Gasto aprobado' : 'Llegó al banco'} · ${cuando(x.creado || x.cerrada)} · ${x.cajero || 'Sin cajero'}`}>
                <button type="button" className="ng-boton" disabled={!!ocupado} onClick={() => directo(`/api/admin/control/${x.que}/${x.id}`, { ok: null })}>
                  <Undo2 size={16} aria-hidden="true" />Volver a revisar
                </button>
              </Fila>
            ))}
          </ul>
          {pieBuenos}
        </details>
      )}

      {pregunta?.tipo === 'transferencia' && (
        <Pregunta titulo="¿No llegó al banco?" boton="Marcar que no llegó" cerrar={cerrar} enviar={() => guardar(pregunta.url, { ok: false })}
          texto={`${pesos(pregunta.x.monto)}, referencia ${pregunta.x.referencia || 'sin número'}. Quedará como dinero pendiente de ${pregunta.x.cajero || 'el cajero'}.`} />
      )}
      {pregunta?.tipo === 'gasto' && (
        <Pregunta titulo="Rechazar gasto" boton="Rechazar gasto" cerrar={cerrar} enviar={f => guardar(pregunta.url, { ok: false, motivo: f.motivo })}
          texto={`${pregunta.x.motivo}, ${pesos(pregunta.x.monto)}. Quedará como dinero pendiente de ${pregunta.x.cajero || 'el cajero'}.`}>
          <label>¿Por qué?<input name="motivo" maxLength="200" autoComplete="off" required placeholder="Ej. No hay recibo" /></label>
        </Pregunta>
      )}
      {pregunta?.tipo === 'entrega' && (
        <Pregunta titulo="¿Cuánto recibiste?" boton="Guardar" cerrar={cerrar} enviar={f => guardar(pregunta.url, { monto: plata(f.monto) })}
          texto={`${pregunta.x.cajero || 'El cajero'} dijo que entregaba ${pesos(pregunta.x.monto)}.`}>
          <label>Dinero recibido (COP)<input {...CAMPO_PESOS} name="monto" required placeholder="0" /></label>
        </Pregunta>
      )}
    </section>
  );
}

/** Anota el dinero que el dueño saca de una caja abierta, para que al cajero no le falte. */
export function BotonRetiro({ caja, alGuardar }) {
  const [abierto, setAbierto] = useState(false);
  const enviar = async f => {
    const cuerpo = { tipo: 'retiro', turno_id: caja.id, monto: plata(f.monto), motivo: f.motivo };
    try {
      await api('/api/admin/efectivo/movimiento', cuerpo);
    } catch (x) {
      if (!x.repetido || !window.confirm(`${x.message}\n\n¿Es otro retiro igual?`)) throw x;
      await api('/api/admin/efectivo/movimiento', { ...cuerpo, repetir: true });
    }
    await alGuardar();
  };
  return (
    <>
      <button type="button" className="ng-boton" onClick={() => setAbierto(true)}><HandCoins size={17} aria-hidden="true" />Retirar dinero</button>
      {abierto && (
        <Pregunta titulo={`Retirar de la caja de ${caja.cajero || 'este cajero'}`} boton="Guardar retiro" cerrar={() => setAbierto(false)} enviar={enviar}
          texto={`En la caja debe haber ${pesos(caja.esperado)}.`}>
          <label>¿Cuánto sacas? (COP)<input {...CAMPO_PESOS} name="monto" required placeholder="0" /></label>
          <label>¿Para qué?<input name="motivo" maxLength="100" autoComplete="off" required placeholder="Ej. Consignar en el banco" /></label>
        </Pregunta>
      )}
    </>
  );
}

export function Cancelados({ pedidos }) {
  const [visibles, pie] = usePaginas(pedidos, 10, 'cancelados');
  return (
    <section className="fc-panel ng-seccion" aria-label="Pedidos cancelados">
      <div className="fc-seccion-titulo">
        <XCircle size={21} aria-hidden="true" />
        <h2>Pedidos cancelados</h2>
        <span className="fc-contador">{pedidos.length}</span>
      </div>
      {!pedidos.length ? <p className="ng-vacio">No se cancelaron pedidos en este periodo.</p> : (
        <>
          <p className="ng-ayuda-seccion">Fíjate en los que ya estaban en preparación: la comida se hizo y no se cobró.</p>
          <div className="ng-revisar">
            <ul>
              {visibles.map(p => (
                <Fila key={p.id} titulo={`${p.mesa} · ${p.items.map(i => `${i.cantidad} ${i.nombre}`).join(', ')}`} monto={p.total}
                  detalle={`${cuando(p.anulado_en)} · ${p.anulado_por || 'Sin nombre'} · “${p.anulado_motivo || 'sin motivo'}”`}>
                  <span className={p.empezado ? 'ng-sin-recibo' : 'ng-suave'}>{p.empezado ? 'Ya en preparación' : 'Sin empezar'}</span>
                </Fila>
              ))}
            </ul>
            {pie}
          </div>
        </>
      )}
    </section>
  );
}
