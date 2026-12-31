import { useEffect, useRef, useState } from 'react';
import {
  Armchair,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Banknote,
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  CreditCard,
  History,
  Landmark,
  LockKeyhole,
  LockKeyholeOpen,
  Plus,
  ReceiptText,
  RefreshCw,
  Shuffle,
  Store,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { conCocina, api, CAMPO_PESOS, cuando, pesos, useAviso, useConsulta } from './comun.jsx';
import { Cobro, duracion, useMinutos } from './PuntoVenta.jsx';
import { usePaginas } from './Paginas.jsx';
import { reducirFactura } from './Gastos.jsx';
import './efectivo.css';

const CUENTA_GUARDADA = 'fc-cuenta-seleccionada-v1';
const CAJA_CAMBIO = 'caja-cambio';

const OPCIONES = {
  gasto: {
    nombre: 'Gasto',
    descripcion: 'Sale dinero de la caja para pagar algo.',
    ejemplos: 'Hielo, domicilio, aseo…',
    motivos: ['Hielo', 'Domicilio', 'Aseo', 'Transporte', 'Insumos'],
    boton: 'Registrar gasto',
    Icono: ArrowUpRight,
  },
  entrada: {
    nombre: 'Entrada de dinero',
    descripcion: 'Entra dinero a la caja que no es una venta.',
    ejemplos: 'Más cambio o dinero para la base.',
    motivos: ['Más cambio', 'Aumento de base', 'Aporte del dueño', 'Devolución'],
    boton: 'Registrar entrada',
    Icono: ArrowDownLeft,
  },
};

const CARGOS = { cajero: ['Cajero', 'cajeros'], mesero: ['Mesero', 'meseros'], aseador: ['Aseador', 'aseadores'] };

const FILTROS = [
  ['todos', 'Todos'],
  ['venta', 'Ventas'],
  ['gasto', 'Gastos'],
  ['entrada', 'Entradas'],
];

const ICONOS_PAGO = {
  Efectivo: Banknote,
  Transferencia: Landmark,
  Tarjeta: CreditCard,
  Mixto: Shuffle,
};

const TIPOS_SALIDA = {
  compra: 'Compra de inventario',
  retiro: 'Retiro del dueño',
};

const hora = fecha => fecha?.slice(11, 16) || '–';

const fechaCorta = fecha => {
  if (!fecha) return '–';
  const [anio, mes, dia] = fecha.slice(0, 10).split('-');
  return `${dia}/${mes}/${anio}`;
};

const importe = valor => {
  if (valor == null) return '–';
  return `${valor < 0 ? '−' : ''}${pesos(Math.abs(valor))}`;
};

const cuadro = n =>
  n === 0 ? 'Cuadra' : n > 0 ? `Sobran ${pesos(n)}` : `Faltan ${pesos(-n)}`;

function dinero(texto) {
  const n = String(texto ?? '').replace(/\D/g, '');
  if (!n) throw new Error('Escribe el monto en números');
  return Number(n);
}

function mensajeError(error) {
  return error?.message || 'Algo falló. Intenta de nuevo.';
}

function leerCuenta() {
  try {
    return sessionStorage.getItem(CUENTA_GUARDADA) || null;
  } catch {
    return null;
  }
}

function guardarCuenta(cuenta) {
  try {
    if (cuenta == null) sessionStorage.removeItem(CUENTA_GUARDADA);
    else sessionStorage.setItem(CUENTA_GUARDADA, String(cuenta));
  } catch {
    // La selección sigue disponible durante esta visita.
  }
}

function pedidosValidos(mesa) {
  return (mesa.pedidos || []).filter(p => p.estado !== 'anulado');
}

function pendientes(mesa) {
  return pedidosValidos(mesa).filter(p => p.estado !== 'entregado').length;
}

function consolidar(mesa) {
  const platos = new Map();

  for (const pedido of pedidosValidos(mesa)) {
    for (const item of pedido.items || []) {
      const clave = JSON.stringify([item.plato_id, item.precio]);
      const anterior = platos.get(clave);

      if (anterior) {
        anterior.cantidad += item.cantidad;
      } else {
        platos.set(clave, {
          clave,
          nombre: item.nombre,
          precio: item.precio,
          cantidad: item.cantidad,
        });
      }
    }
  }

  return [...platos.values()];
}

function movimientosTurno(turno) {
  const ventas = (turno.cobros || []).map(c => ({
    clave: `venta-${c.cuenta}`,
    tipo: 'venta',
    titulo: `Venta · ${c.metodo}`,
    detalle: c.mesa || `Cuenta ${c.cuenta}`,
    fecha: c.cerrada,
    quien: c.quien,
    monto: c.total,
    propina: c.propina || 0,
    metodo: c.metodo,
    cuenta: c.cuenta,
    pagos: c.pagos || [],
  }));

  const otros = (turno.movimientos || []).map(m => {
    const entrada = m.tipo === 'entrada';
    const categoria = TIPOS_SALIDA[m.tipo];

    return {
      clave: `movimiento-${m.id}`,
      tipo: entrada ? 'entrada' : 'gasto',
      titulo: entrada ? 'Entrada' : 'Gasto',
      detalle: [categoria, m.motivo].filter(Boolean).join(' · ') || 'Sin motivo',
      fecha: m.creado,
      quien: m.quien,
      monto: Math.abs(m.monto),
      id: m.id,
      faltaRecibo: m.tipo === 'gasto' && !m.foto && !m.persona_tipo,
      rechazo: m.visto_bueno === 0 ? m.rechazo : null,
    };
  });

  return [...ventas, ...otros].sort((a, b) =>
    String(b.fecha || '').replace('T', ' ').localeCompare(
      String(a.fecha || '').replace('T', ' ')
    )
  );
}

function Titulo({ icono: Icono, children, cantidad }) {
  return (
    <div className="fc-titulo">
      <Icono size={22} aria-hidden="true" />
      <h2>{children}</h2>
      {cantidad != null && <span className="fc-contador">{cantidad}</span>}
    </div>
  );
}

function ErrorConsulta({ error, actualizar, ocupado }) {
  return (
    <div className="fc-mensaje fc-error" role="alert">
      <CircleAlert size={20} aria-hidden="true" />
      <p>{mensajeError(error)}</p>
      <button type="button" onClick={actualizar} disabled={ocupado}>
        <RefreshCw size={16} aria-hidden="true" />
        Reintentar
      </button>
    </div>
  );
}

function Encabezado({
  turno,
  cargando,
  sinConexion,
  icono: Icono = Banknote,
  titulo = 'Flujo de caja',
  detalle = 'Cobra mesas y controla el dinero del turno.',
}) {
  const minutos = useMinutos(turno?.minutos ?? 0);
  return (
    <header className="fc-cabecera">
      <div className="fc-identidad">
        <Icono size={35} strokeWidth={1.7} aria-hidden="true" />
        <div>
          <h1>{titulo}</h1>
          <p>{detalle}</p>
        </div>
      </div>

      {!cargando && (
        <div className="fc-indicadores">
          <span className={`fc-estado ${turno && !sinConexion ? 'fc-abierta' : 'fc-cerrada'}`} role="status">
            {turno && !sinConexion
              ? <i aria-hidden="true" />
              : <LockKeyhole size={16} aria-hidden="true" />}
            {sinConexion ? 'Sin conexión' : turno ? 'En línea' : 'Caja cerrada'}
          </span>
          {turno && (
            <span className="fc-desde" title={turno.abrio ? `Caja abierta por ${turno.abrio}` : undefined}>
              <Clock3 size={16} aria-hidden="true" />
              Ingreso {cuando(turno.abierto)} · {duracion(minutos)}
            </span>
          )}
        </div>
      )}
    </header>
  );
}

function AbrirCaja({ enviar, ocupado, asignada }) {
  return (
    <form className="fc-panel fc-apertura fc-pila" onSubmit={enviar}>
      <Titulo icono={LockKeyholeOpen}>Abrir caja</Titulo>
      <p className="fc-ayuda">
        Cuenta el efectivo con el que empieza el turno. Esta es la base para dar cambio.
      </p>
      {asignada != null && (
        <p className="fc-ayuda">
          El dueño anotó que te entregó <strong>{importe(asignada)}</strong>. Si recibiste otra cantidad, escribe la real.
        </p>
      )}
      <div className="fc-campos fc-campos-apertura">
        <label>
          Dinero con el que empieza (COP)
          <input
            {...CAMPO_PESOS}
            name="base"
            required
            placeholder="0"
            disabled={ocupado}
          />
        </label>
        <button type="submit" className="fc-primario" disabled={ocupado}>
          <LockKeyholeOpen size={19} aria-hidden="true" />
          Abrir caja
        </button>
      </div>
    </form>
  );
}

function TarjetaMesa({ mesa, seleccionada, elegir, ocupado }) {
  const faltan = pendientes(mesa);
  const Icono = faltan ? ChefHat : CircleCheck;

  return (
    <button
      type="button"
      className="fc-mesa"
      aria-pressed={seleccionada}
      aria-controls={seleccionada ? 'fc-detalle-cuenta' : undefined}
      disabled={ocupado}
      onClick={() => elegir(mesa)}
    >
      <span className="fc-mesa-cabecera">
        <span className="fc-mesa-nombre">
          <Armchair size={21} aria-hidden="true" />
          {mesa.nombre}
        </span>
        {seleccionada
          ? <Check size={20} aria-hidden="true" />
          : <ChevronRight size={19} aria-hidden="true" />}
      </span>
      <strong className="fc-mesa-total">{importe(mesa.total)}</strong>
      <span className="fc-mesa-hora">
        <Clock3 size={15} aria-hidden="true" />
        Abierta {cuando(mesa.abierta)}
      </span>
      {conCocina() && <span className={`fc-entrega ${faltan ? 'fc-pendiente' : 'fc-entregado'}`}>
        <Icono size={15} aria-hidden="true" />
        {faltan
          ? `${faltan} ${faltan === 1 ? 'pedido sin entregar' : 'pedidos sin entregar'}`
          : 'Todo entregado'}
      </span>}
    </button>
  );
}

function DetalleCuenta({
  mesa,
  abierta,
  ocupado,
  ejecutar,
  actualizar,
  errorConsulta,
  avisar,
  alCobrar,
  volver,
  detalleRef,
}) {
  const [porcentaje, setPorcentaje] = useState(null);
  const platos = consolidar(mesa);
  const pedidos = pedidosValidos(mesa);

  return (
    <aside
      id="fc-detalle-cuenta"
      ref={detalleRef}
      tabIndex={-1}
      className="fc-panel fc-detalle fc-pila"
      aria-label={`Cuenta de ${mesa.nombre}`}
    >
      <button
        type="button"
        className="fc-volver"
        onClick={volver}
        disabled={ocupado}
      >
        <ArrowLeft size={18} aria-hidden="true" />
        Volver a las mesas
      </button>

      <div className="fc-fila">
        <div className="fc-nombre-cuenta">
          <Armchair size={23} aria-hidden="true" />
          <h3>{mesa.nombre}</h3>
        </div>
        <button
          type="button"
          className="fc-icono-boton fc-quitar-cuenta"
          aria-label="Cerrar detalle de la mesa"
          onClick={volver}
          disabled={ocupado}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <div className="fc-info-cuenta">
        <span>
          <Clock3 size={15} aria-hidden="true" />
          Abierta {cuando(mesa.abierta)}
        </span>
        <span>{mesa.mesero || 'Sin mesero asignado'}</span>
      </div>

      <div className="fc-consumo">
        <div className="fc-fila">
          <h4>Consumo de la mesa</h4>
          <span className="fc-ayuda">
            {pedidos.length} {pedidos.length === 1 ? 'pedido' : 'pedidos'}
          </span>
        </div>

        {platos.length ? (
          <ul className="fc-platos">
            {platos.map(plato => (
              <li key={plato.clave}>
                <span>
                  <strong>{plato.cantidad} × </strong>
                  {plato.nombre}
                </span>
                <strong>{importe(plato.precio * plato.cantidad)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="fc-ayuda">Esta cuenta todavía no tiene consumos.</p>
        )}
      </div>

      {abierta ? (
        <div className="fc-cobro">
          <div className="pv-raiz">
            <Cobro
              key={mesa.cuenta}
              mesa={mesa}
              abierta={abierta}
              pendiente={false}
              subtotalBorrador={0}
              ocupado={ocupado}
              ejecutar={ejecutar}
              actualizar={actualizar}
              alCobrar={alCobrar}
              errorConsulta={errorConsulta}
              avisar={avisar}
              porcentaje={porcentaje}
              cambiarPorcentaje={setPorcentaje}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="fc-fila fc-total-cuenta">
            <strong>Total de la cuenta</strong>
            <strong>{importe(mesa.total)}</strong>
          </div>
          <div className="fc-mensaje fc-advertencia">
            <LockKeyhole size={18} aria-hidden="true" />
            <p>Abre la caja para registrar esta venta.</p>
          </div>
        </>
      )}
    </aside>
  );
}

function Comprobante({ recibo, cerrar, referencia }) {
  return (
    <div
      className="fc-mensaje fc-exito"
      role="status"
      ref={referencia}
      tabIndex={-1}
    >
      <CircleCheck size={26} aria-hidden="true" />
      <div className="fc-comprobante">
        <strong>Venta registrada · {recibo.mesa}</strong>
        <p>
          Total {importe(recibo.total)}
          <span> · </span>
          Cambio {importe(recibo.cambio ?? 0)}
        </p>
      </div>
      <a
        className="fc-enlace"
        href={`/recibo/${encodeURIComponent(recibo.cuenta)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <ReceiptText size={18} aria-hidden="true" />
        Ver recibo
      </a>
      <button
        type="button"
        className="fc-icono-boton"
        aria-label="Cerrar comprobante"
        onClick={cerrar}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** A quién del personal activo se le paga, agrupado por cargo. */
function ElegirPersona({ elegida, elegir, ocupado }) {
  const [d, recargar, error] = useConsulta('/api/personal', true);

  if (error) return <ErrorConsulta error={error} actualizar={recargar} ocupado={ocupado} />;
  if (!d) return <p className="fc-ayuda" role="status">Cargando el personal…</p>;
  if (!d.personal.length) {
    return <p className="fc-ayuda">No hay personal activo. El dueño lo agrega en Usuarios.</p>;
  }

  return (
    <div className="fc-personal">
      <span className="fc-etiqueta">
        ¿A quién se le paga? <small>{d.personal.length} {d.personal.length === 1 ? 'activo' : 'activos'}</small>
      </span>
      {Object.entries(CARGOS).map(([tipo, [uno, varios]]) => {
        const lista = d.personal.filter(p => p.tipo === tipo);
        return (
          <div className="fc-cargo" key={tipo} role="group" aria-label={`Personal: ${varios}`}>
            <span>{lista.length} {lista.length === 1 ? uno.toLowerCase() : varios}</span>
            <div className="fc-motivos">
              {lista.map(p => (
                <button
                  type="button"
                  key={p.id}
                  aria-pressed={elegida?.tipo === tipo && elegida.id === p.id}
                  disabled={ocupado}
                  onClick={() => elegir(p)}
                >
                  {p.nombre}
                </button>
              ))}
              {!lista.length && <small className="fc-ayuda">Ninguno activo</small>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RegistrarMovimiento({ ejecutar, ocupado, avisar }) {
  const [tipo, setTipo] = useState('gasto');
  const [motivo, setMotivo] = useState('');
  const [personal, setPersonal] = useState(false);
  const [persona, setPersona] = useState(null);
  const campoMotivo = useRef(null);
  const [recibo, setRecibo] = useState(null);
  const [sinRecibo, setSinRecibo] = useState(false);
  const pideRecibo = tipo === 'gasto' && !personal;
  const opcion = OPCIONES[tipo];

  function seleccionar(nuevoTipo) {
    if (ocupado || nuevoTipo === tipo) return;
    setTipo(nuevoTipo);
    setMotivo('');
    setPersonal(false);
    setPersona(null);
  }

  function pagarPersonal() {
    setPersonal(true);
    setPersona(null);
    setMotivo('');
  }

  function elegirPersona(p) {
    setPersona(p);
    setMotivo(`Pago a ${p.nombre} (${CARGOS[p.tipo][0].toLowerCase()})`);
  }

  function completar(texto) {
    setPersonal(false);
    setPersona(null);
    setMotivo(texto);
    requestAnimationFrame(() => {
      const campo = campoMotivo.current;
      if (!campo) return;
      campo.focus({ preventScroll: true });
      campo.setSelectionRange(texto.length, texto.length);
    });
  }

  function registrar(e) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const datos = new FormData(formulario);

    ejecutar(async () => {
      const monto = dinero(datos.get('monto'));
      const descripcion = motivo.trim();

      if (monto <= 0) throw new Error('Escribe un monto mayor que cero.');
      if (personal && !persona) throw new Error('Elige a quién se le paga.');
      if (!descripcion) throw new Error('Escribe el motivo del movimiento.');
      if (pideRecibo && !recibo && !sinRecibo) throw new Error('Toma la foto del recibo o marca que no hay recibo.');
      const foto = pideRecibo && recibo ? await reducirFactura(recibo) : null;

      const movimiento = {
        tipo,
        monto,
        motivo: descripcion,
        ...(persona ? { persona: { tipo: persona.tipo, id: persona.id } } : {}),
      };
      let guardado;
      try {
        guardado = await api('/api/admin/efectivo/movimiento', movimiento);
      } catch (x) {
        if (!x.repetido) throw x;
        if (!window.confirm(`${x.message}\n\n${descripcion} · ${pesos(monto)}\n\n¿Es otro igual y quieres registrarlo también?`)) {
          avisar('No se registró de nuevo. Ya estaba guardado.');
          return;
        }
        guardado = await api('/api/admin/efectivo/movimiento', { ...movimiento, repetir: true });
      }
      let sinFoto = false;
      if (foto) await api(`/api/admin/dinero/${guardado.id}/foto`, foto).catch(() => { sinFoto = true; });

      formulario.reset();
      setMotivo('');
      setPersonal(false);
      setPersona(null);
      setRecibo(null);
      setSinRecibo(false);
      if (sinFoto) avisar('El gasto quedó guardado, pero el recibo no subió. Agrégalo abajo, en la lista.', true);
      else avisar(`${tipo === 'gasto' ? 'Gasto registrado' : 'Entrada registrada'} · ${pesos(monto)}`);
    });
  }

  return (
    <section className="fc-panel fc-pila fc-registro">
      <div className="fc-pila-corta">
        <Titulo icono={Wallet}>Registrar movimiento</Titulo>
        <p className="fc-ayuda">
          Las ventas se registran solas al cobrar una mesa. No las escribas aquí.
        </p>
      </div>

      <div className="fc-opciones" role="group" aria-label="Tipo de movimiento">
        {Object.entries(OPCIONES).map(([clave, datos]) => {
          const Icono = datos.Icono;
          return (
            <button
              type="button"
              key={clave}
              className={`fc-opcion fc-opcion-${clave}`}
              aria-pressed={tipo === clave}
              disabled={ocupado}
              onClick={() => seleccionar(clave)}
            >
              <span className="fc-icono-movimiento">
                <Icono size={25} aria-hidden="true" />
              </span>
              <span className="fc-opcion-texto">
                <strong>{datos.nombre}</strong>
                <span>{datos.descripcion}</span>
                <small>{datos.ejemplos}</small>
              </span>
              <span className="fc-seleccion" aria-hidden="true">
                {tipo === clave && <Check size={15} strokeWidth={3} />}
              </span>
            </button>
          );
        })}
      </div>

      <form className="fc-pila" onSubmit={registrar}>
        <div className="fc-pila-corta">
          <span className="fc-etiqueta">Motivos rápidos</span>
          <div className="fc-motivos" role="group" aria-label="Motivos rápidos">
            {opcion.motivos.map(texto => (
              <button
                type="button"
                key={texto}
                aria-pressed={motivo === texto}
                disabled={ocupado}
                onClick={() => completar(texto)}
              >
                {texto}
              </button>
            ))}
            {tipo === 'gasto' && (
              <button type="button" aria-pressed={personal} disabled={ocupado} onClick={pagarPersonal}>
                <Users size={17} aria-hidden="true" />
                Personal
              </button>
            )}
          </div>
        </div>

        {personal && <ElegirPersona elegida={persona} elegir={elegirPersona} ocupado={ocupado} />}

        {pideRecibo && (
          <div className="fc-pila-corta">
            <span className="fc-etiqueta">Recibo</span>
            <div className="fc-motivos fc-recibo-gasto">
              <BotonFoto elegir={f => { setRecibo(f); setSinRecibo(false); }} ocupado={ocupado} lista={Boolean(recibo)}>
                {recibo ? 'Foto lista. Cambiar' : 'Foto del recibo'}
              </BotonFoto>
              <button type="button" aria-pressed={sinRecibo} disabled={ocupado} onClick={() => { setSinRecibo(!sinRecibo); setRecibo(null); }}>
                No hay recibo
              </button>
            </div>
          </div>
        )}

        <div className="fc-campos fc-campos-movimiento">
          <label>
            Monto (COP)
            <input
              {...CAMPO_PESOS}
              name="monto"
              required
              placeholder="0"
              disabled={ocupado}
            />
          </label>
          <label>
            Motivo
            <input
              ref={campoMotivo}
              name="motivo"
              value={motivo}
              onChange={e => setMotivo(e.target.value)}
              placeholder={tipo === 'gasto' ? '¿En qué se gastó?' : '¿Por qué entró dinero?'}
              maxLength={100}
              autoComplete="off"
              required
              disabled={ocupado}
            />
          </label>
          <button type="submit" className="fc-primario" disabled={ocupado}>
            <Plus size={19} aria-hidden="true" />
            {opcion.boton}
          </button>
        </div>
      </form>
    </section>
  );
}

function BotonFoto({ elegir, ocupado, lista = false, children }) {
  const campo = useRef(null);
  return (
    <>
      <input ref={campo} hidden type="file" accept="image/*" aria-label="Foto del recibo" disabled={ocupado}
        onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) elegir(f); }} />
      <button type="button" aria-pressed={lista} disabled={ocupado} onClick={() => campo.current.click()}>
        <Camera size={17} aria-hidden="true" />
        {children}
      </button>
    </>
  );
}

/** Las ventas según por dónde entró el dinero. Una venta mixta queda en cada grupo solo con su parte. */
function ventasPorMedio(ventas) {
  const partes = ventas.flatMap(m => (m.pagos.length ? m.pagos : [{ metodo: m.metodo, monto: m.monto }]).map(p => ({
    ...m,
    clave: `${m.clave}-${p.metodo}`,
    metodo: p.metodo,
    titulo: m.detalle,
    mesa: m.detalle,
    detalle: m.metodo === 'Mixto' ? `Mixto: parte de ${importe(m.monto + (m.propina || 0))}` : 'Pago completo',
    parte: p.monto,
    mixto: m.metodo === 'Mixto',
  })));
  return ['Efectivo', 'Transferencia', 'Tarjeta']
    .map(metodo => {
      const lista = partes.filter(p => p.metodo === metodo);
      return { metodo, lista, total: lista.reduce((suma, p) => suma + p.parte, 0) };
    })
    .filter(g => g.metodo !== 'Tarjeta' || g.lista.length);
}

function GrupoVentas({ metodo, lista, total }) {
  const [visibles, pie] = usePaginas(lista, 10, metodo);
  const Icono = ICONOS_PAGO[metodo] || ReceiptText;
  return (
    <section className={`fc-medio-ventas fc-medio-${metodo.toLowerCase()}`} aria-label={`Ventas en ${metodo.toLowerCase()}`}>
      <header>
        <Icono size={20} aria-hidden="true" />
        <h3>{metodo}</h3>
        <strong>{importe(total)}</strong>
      </header>
      {lista.length
        ? <><ul className="fc-lista-movimientos">{visibles.map(m => <Movimiento key={m.clave} movimiento={m} />)}</ul>{pie}</>
        : <p className="fc-ayuda">Nada por {metodo.toLowerCase()} todavía.</p>}
    </section>
  );
}

function VentasPorMedio({ ventas }) {
  return (
    <div className="fc-medios-ventas">
      {ventasPorMedio(ventas).map(g => <GrupoVentas key={g.metodo} {...g} />)}
    </div>
  );
}

function Movimiento({ movimiento: m, agregarRecibo }) {
  const venta = m.tipo === 'venta';
  const porParte = m.parte != null;
  const gasto = m.tipo === 'gasto';
  const Icono = venta
    ? ICONOS_PAGO[m.metodo] || ReceiptText
    : gasto ? ArrowUpRight : ArrowDownLeft;

  return (
    <li className={`fc-movimiento fc-mov-${m.tipo}`}>
      <span className="fc-icono-movimiento">
        <Icono size={20} aria-hidden="true" />
      </span>

      <div className="fc-mov-concepto">
        <strong>{m.titulo}</strong>
        <span>{m.detalle}</span>
        {m.rechazo && <small className="fc-negativo">El dueño lo rechazó: {m.rechazo}</small>}
        {m.faltaRecibo && (agregarRecibo
          ? <span className="fc-motivos fc-recibo-gasto"><BotonFoto elegir={f => agregarRecibo(m, f)}>Agregar recibo</BotonFoto></span>
          : <small>Sin recibo</small>)}
        {venta && m.metodo === 'Mixto' && m.pagos.length > 0 && (
          <small>
            {m.pagos.map(p => `${p.metodo} ${importe(p.monto)}`).join(' · ')}
          </small>
        )}
      </div>

      <div className="fc-mov-autor">
        <time dateTime={m.fecha || undefined}>
          <Clock3 size={14} aria-hidden="true" />
          {hora(m.fecha)}
        </time>
        <span>{m.quien || '–'}</span>
      </div>

      <div className="fc-mov-importe">
        <strong className={gasto ? 'fc-negativo' : 'fc-positivo'}>
          {gasto ? '−' : '+'}{pesos(Math.abs(porParte ? m.parte : m.monto))}
        </strong>
        {venta && m.propina > 0 && (
          <small>
            {!porParte ? 'Propina aparte +' : m.mixto ? 'La cuenta incluye propina de ' : 'Incluye propina de '}
            {pesos(m.propina)}
          </small>
        )}
      </div>

      {venta && (
        <a
          className="fc-recibo-icono"
          href={`/recibo/${encodeURIComponent(m.cuenta)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ver recibo de ${m.mesa || m.detalle}, ${hora(m.fecha)}`}
          title="Ver recibo"
        >
          <ReceiptText size={18} aria-hidden="true" />
        </a>
      )}
    </li>
  );
}

function Movimientos({ turno, otros = false, agregarRecibo }) {
  const [filtro, setFiltro] = useState('todos');
  const movimientos = movimientosTurno(turno).filter(m => !otros || m.tipo !== 'venta');
  const filtros = FILTROS.filter(([clave]) => !otros || clave !== 'venta');
  const lista = filtro === 'todos' ? movimientos : movimientos.filter(m => m.tipo === filtro);
  const [visibles, pie] = usePaginas(lista, 10, filtro);

  return (
    <section className="fc-panel fc-pila fc-movimientos">
      <div className="fc-fila fc-mov-cabecera">
        <Titulo icono={ReceiptText} cantidad={movimientos.length}>
          {otros ? 'Gastos y entradas del turno' : 'Movimientos de esta caja'}
        </Titulo>

        <div className="fc-filtros" role="group" aria-label="Filtrar movimientos">
          {filtros.map(([clave, nombre]) => (
            <button
              type="button"
              key={clave}
              aria-pressed={filtro === clave}
              onClick={() => setFiltro(clave)}
            >
              {nombre}
            </button>
          ))}
        </div>
      </div>

      {filtro === 'venta' && lista.length > 0 ? (
        <VentasPorMedio ventas={lista} />
      ) : lista.length > 0 ? (
        <>
          <ul className="fc-lista-movimientos">
            {visibles.map(m => <Movimiento key={m.clave} movimiento={m} agregarRecibo={agregarRecibo} />)}
          </ul>
          {pie}
        </>
      ) : (
        <div className="fc-vacio fc-vacio-movimientos" role="status">
          <ReceiptText size={29} aria-hidden="true" />
          <p>
            {filtro === 'todos'
              ? (otros ? 'Todavía no hay gastos ni entradas en este turno.' : 'Todavía no hay movimientos en esta caja.')
              : `No hay ${FILTROS.find(([clave]) => clave === filtro)[1].toLowerCase()} en esta caja.`}
          </p>
          {filtro !== 'todos' && (
            <button type="button" onClick={() => setFiltro('todos')}>
              Ver todos
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function CerrarCaja({ turno, enviar, ocupado }) {
  const transferencias = turno.por_metodo?.Transferencia ?? 0;
  const hayTransferencias = transferencias > 0;
  // Lo esperado cuando se escribió cada conteo: si después entra otro movimiento, hay que volver a contar.
  const visto = useRef({});
  // Lo que se va escribiendo, para decir al instante si falta o sobra.
  const [escrito, setEscrito] = useState({});
  const valor = nombre => (escrito[nombre] ? dinero(escrito[nombre]) : null);
  const contado = valor('contado');
  const llegaron = valor('transferencias');
  const queda = valor('queda') ?? 0;
  const sobra = contado == null ? 0 : Math.max(0, contado - turno.esperado);
  const anotar = e => {
    const { name, value } = e.target;
    setEscrito(antes => ({ ...antes, [name]: value }));
    if (e.target.name === 'contado') visto.current.visto = turno.esperado;
    else if (e.target.name === 'transferencias') visto.current.visto_transferencias = transferencias;
  };

  return (
    <form className="fc-panel fc-pila fc-cierre" onInput={anotar} onReset={() => setEscrito({})} onSubmit={e => enviar(e, visto.current)}>
      <div className="fc-pila-corta">
        <Titulo icono={LockKeyhole}>Cerrar caja</Titulo>
        <p className="fc-ayuda">
          Cuenta solo los billetes y monedas que hay en la caja, incluida la base.
        </p>
      </div>

      <div className={`fc-campos fc-campos-cierre ${hayTransferencias ? 'fc-con-banco' : ''}`}>
        <label>
          Efectivo contado (COP)
          <input
            {...CAMPO_PESOS}
            name="contado"
            placeholder="0"
            required
            disabled={ocupado}
          />
          <span className="fc-campo-ayuda">
            Efectivo esperado <strong>{importe(turno.esperado)}</strong>
          </span>
          <span className="fc-cuenta-viva" aria-live="polite">
            {contado != null && <Resultado esperado={turno.esperado} contado={contado} />}
          </span>
        </label>

        {hayTransferencias && (
          <label>
            Transferencias que llegaron al banco (COP)
            <input
              {...CAMPO_PESOS}
              name="transferencias"
              placeholder="0"
              required
              disabled={ocupado}
            />
            <span className="fc-campo-ayuda">
              Transferencias esperadas <strong>{importe(turno.por_metodo.Transferencia)}</strong>. Revisa en el banco.
            </span>
            <span className="fc-cuenta-viva" aria-live="polite">
              {llegaron != null && <Resultado esperado={transferencias} contado={llegaron} />}
            </span>
          </label>
        )}

        <label>
          Queda en la caja (COP)
          <input {...CAMPO_PESOS} name="queda" placeholder="0" disabled={ocupado} />
          <span className="fc-campo-ayuda">Déjalo vacío si entregas todo.</span>
          <span className="fc-cuenta-viva" aria-live="polite">
            {contado != null && (queda > contado - sobra
              ? <span className="fc-resultado fc-falta"><CircleAlert size={15} aria-hidden="true" />{sobra > 0 ? `Pueden quedar máximo ${pesos(contado - sobra)}` : `Solo contaste ${pesos(contado)}`}</span>
              : <span className="fc-campo-ayuda">Entregas <strong>{pesos(contado - sobra - queda)}</strong>{sobra > 0 && <> y aparte <strong>{pesos(sobra)}</strong></>}</span>)}
          </span>
        </label>
        <label>
          ¿A quién le entregas el dinero?
          <input name="entrega_a" maxLength={60} autoComplete="off" required disabled={ocupado} placeholder="Nombre" />
        </label>

        {sobra > 0 && (
          <p className="fc-aparte" role="status">
            <CircleAlert size={18} aria-hidden="true" />
            <span>Sobran <strong>{pesos(sobra)}</strong>. Cuenta otra vez. Si es correcto, <strong>déjalos aparte</strong>: no los mezcles con lo que entregas ni con la base. Al dueño le llega un aviso.</span>
          </p>
        )}

        <button type="submit" className="fc-boton-cierre" disabled={ocupado}>
          <LockKeyhole size={18} aria-hidden="true" />
          Cerrar caja
        </button>
      </div>
    </form>
  );
}

function Resultado({ esperado, contado }) {
  if (esperado == null || contado == null) return <span>–</span>;

  const diferencia = contado - esperado;
  const Icono = diferencia === 0 ? CircleCheck : CircleAlert;
  const clase = diferencia < 0 ? 'fc-falta' : diferencia > 0 ? 'fc-sobra' : 'fc-cuadra';

  return (
    <span className={`fc-resultado ${clase}`}>
      <Icono size={15} aria-hidden="true" />
      {cuadro(diferencia)}
    </span>
  );
}

function Comparacion({ banco = false, esperado, contado }) {
  return (
    <div className="fc-comparacion">
      <h4>{banco ? 'Transferencias al banco' : 'Efectivo en caja'}</h4>
      <div className="fc-fila">
        <span>{banco ? 'Transferencias' : 'Esperado'}</span>
        <strong>{importe(esperado)}</strong>
      </div>
      <div className="fc-fila">
        <span>{banco ? 'Llegó al banco' : 'Contado'}</span>
        <strong>{importe(contado)}</strong>
      </div>
      <div className="fc-fila">
        <span>Resultado</span>
        <Resultado esperado={esperado} contado={contado} />
      </div>
    </div>
  );
}

function Cierres({ cierres }) {
  const [visibles, pie] = usePaginas(cierres, 5);
  return (
    <details className="fc-panel fc-historial">
      <summary>
        <span className="fc-titulo">
          <History size={21} aria-hidden="true" />
          <span>Cierres de hoy</span>
          <span className="fc-contador">{cierres.length}</span>
        </span>
        <ChevronDown className="fc-flecha" size={20} aria-hidden="true" />
      </summary>

      {!cierres.length ? (
        <p className="fc-ayuda fc-sin-cierres">Todavía no hay cierres hoy.</p>
      ) : (
        <div className="fc-lista-cierres">
          {visibles.map(c => (
            <article className="fc-cierre-anterior" key={c.id}>
              <div className="fc-datos-cierre">
                <div>
                  <span>Apertura</span>
                  <time dateTime={c.abierto || undefined}>
                    <strong>{hora(c.abierto)}</strong> · {fechaCorta(c.abierto)}
                  </time>
                  <span>{c.abrio || '–'}</span>
                </div>
                <div>
                  <span>Cierre</span>
                  <time dateTime={c.cerrado || undefined}>
                    <strong>{hora(c.cerrado)}</strong> · {fechaCorta(c.cerrado)}
                  </time>
                  <span>{c.cerro || '–'}</span>
                </div>
              </div>

              <Comparacion esperado={c.esperado} contado={c.contado} />

              <Comparacion
                banco
                esperado={c.transferencias}
                contado={c.transf_contado}
              />

              <div className="fc-ventas-cierre">
                <span>Total de ventas</span>
                <strong>{importe(c.total_ventas)}</strong>
                {c.propinas > 0 && (
                  <small>
                    + {pesos(c.propinas)} de propinas dentro del dinero recibido
                    (no son venta)
                  </small>
                )}
              </div>
            </article>
          ))}
          {pie}
        </div>
      )}
    </details>
  );
}

export default function Efectivo() {
  const [datos, recargar, errorTurno] = useConsulta('/api/admin/efectivo', true);
  const [caja, actualizar, errorCaja] = useConsulta('/api/caja', true);
  const [aviso, avisar] = useAviso();
  const [cuenta, setCuenta] = useState(leerCuenta);
  const [ocupado, setOcupado] = useState(false);
  const [errorAccion, setErrorAccion] = useState('');
  const [recibo, setRecibo] = useState(null);
  const [mensajeMesa, setMensajeMesa] = useState('');
  const [verificada, setVerificada] = useState(false);

  const bloqueo = useRef(false);
  const detalleRef = useRef(null);
  const listaRef = useRef(null);
  const reciboRef = useRef(null);
  const nombreSeleccionado = useRef('');
  const enfocarDetalle = useRef(false);
  const ultimaCobrada = useRef(null);

  const turno = datos?.turno;
  const mesas = (caja?.mesas || []).filter(m => m.cuenta != null);
  const mesa = mesas.find(m => String(m.cuenta) === cuenta);
  const abierta = Boolean(turno && caja?.caja_abierta);
  const errorConsulta = errorCaja || errorTurno;
  const desactualizada = Boolean(datos && caja && Boolean(turno) !== Boolean(caja.caja_abierta));

  useEffect(() => {
    let vivo = true;

    actualizar().then(() => {
      if (vivo) setVerificada(true);
    });

    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (!verificada || !caja || errorCaja || ocupado || cuenta == null) return;

    if (mesa) {
      nombreSeleccionado.current = mesa.nombre;
      return;
    }

    const nombre = nombreSeleccionado.current || 'La mesa seleccionada';
    const cobrada = ultimaCobrada.current === cuenta;
    guardarCuenta(null);
    setCuenta(null);

    if (!cobrada) {
      const mensaje = `${nombre} ya no tiene esa cuenta abierta. Es posible que otra persona la haya cobrado.`;
      setMensajeMesa(mensaje);
      avisar(mensaje, true);
    }

    nombreSeleccionado.current = '';
  }, [verificada, caja, errorCaja, ocupado, cuenta, mesa]);

  useEffect(() => {
    if (!mesa || !enfocarDetalle.current) return;

    enfocarDetalle.current = false;
    const frame = requestAnimationFrame(() => {
      const detalle = detalleRef.current;
      if (!detalle) return;
      detalle.focus({ preventScroll: true });
      detalle.scrollIntoView({ block: 'nearest' });
      const volver = detalle.querySelector('.fc-volver');
      if (volver && getComputedStyle(volver).display !== 'none') {
        detalle.scrollIntoView({ block: 'start' });
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [mesa?.cuenta]);

  useEffect(() => {
    if (!recibo) return;
    const frame = requestAnimationFrame(() => {
      reciboRef.current?.focus({ preventScroll: true });
      reciboRef.current?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [recibo]);

  async function refrescar() {
    await Promise.all([actualizar(), recargar()]);
  }

  async function ejecutar(accion) {
    if (bloqueo.current) return;

    bloqueo.current = true;
    setOcupado(true);
    setErrorAccion('');

    try {
      await accion();
    } catch (error) {
      const mensaje = mensajeError(error);
      setErrorAccion(mensaje);
      avisar(mensaje, true);
    } finally {
      try {
        await refrescar();
      } finally {
        bloqueo.current = false;
        setOcupado(false);
      }
    }
  }

  function elegir(m) {
    if (bloqueo.current) return;
    const id = String(m.cuenta);
    nombreSeleccionado.current = m.nombre;
    enfocarDetalle.current = true;
    guardarCuenta(id);
    setCuenta(id);
    setMensajeMesa('');
    setErrorAccion('');

    if (id === cuenta) {
      enfocarDetalle.current = false;
      detalleRef.current?.focus({ preventScroll: true });
      detalleRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }

  function volver() {
    if (bloqueo.current) return;
    const anterior = cuenta;
    guardarCuenta(null);
    setCuenta(null);
    nombreSeleccionado.current = '';

    requestAnimationFrame(() => {
      const lista = listaRef.current;
      const tarjeta = lista?.querySelector(`[data-cuenta="${CSS.escape(String(anterior))}"] button`);
      const destino = tarjeta || lista;
      destino?.focus({ preventScroll: true });
      destino?.scrollIntoView({ block: 'nearest' });
    });
  }

  function alCobrar(resultado) {
    ultimaCobrada.current = String(resultado.cuenta);
    guardarCuenta(null);
    setCuenta(null);
    setMensajeMesa('');
    nombreSeleccionado.current = '';
    setRecibo(resultado);
  }

  function abrir(e) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const campos = new FormData(formulario);

    ejecutar(async () => {
      const base = dinero(campos.get('base'));
      await api('/api/admin/efectivo/abrir', { base });
      formulario.reset();
      avisar('Caja abierta');
    });
  }

  function cerrar(e, visto) {
    e.preventDefault();
    const formulario = e.currentTarget;
    const campos = new FormData(formulario);
    const hayTransferencias = (turno?.por_metodo?.Transferencia ?? 0) > 0;

    ejecutar(async () => {
      const contado = dinero(campos.get('contado'));
      const transferencias = hayTransferencias
        ? dinero(campos.get('transferencias'))
        : undefined;

      const pregunta = `¿Cerrar la caja?\n\nEfectivo contado: ${pesos(contado)}. ${cuadro(contado - turno.esperado)}.${hayTransferencias
        ? `\nTransferencias en el banco: ${pesos(transferencias)}. ${cuadro(transferencias - turno.por_metodo.Transferencia)}.` : ''}`;

      if (!window.confirm(pregunta)) return;

      const enviar = extra => api('/api/admin/efectivo/cerrar', {
        contado,
        queda: campos.get('queda') ? dinero(campos.get('queda')) : 0,
        entrega_a: campos.get('entrega_a'),
        turno_id: turno.id,
        ...visto,
        ...(hayTransferencias ? { transferencias } : {}),
        ...extra,
      });
      let resultado;
      let avisadas;
      while (!resultado) try {
        resultado = await enviar(avisadas && { mesas_avisadas: avisadas });
      } catch (x) {
        if (!x.mesas) {
          if (x.codigo === 409) formulario.reset();
          throw x;
        }
        if (!window.confirm(`Todavía hay mesas sin cobrar:\n\n${x.mesas.join('\n')}\n\nEl dueño verá que cerraste así. ¿Cerrar de todas formas?`)) return;
        avisadas = x.mesas;
      }

      formulario.reset();
      avisar(`Caja cerrada. Efectivo: ${cuadro(resultado.diferencia)}${
        hayTransferencias ? `. Transferencias: ${cuadro(resultado.dif_transferencias)}` : ''
      }`);
      window.dispatchEvent(new Event(CAJA_CAMBIO));
    });
  }

  if (!datos) {
    return (
      <main className="fc-raiz">
        <Encabezado cargando />
        {errorTurno ? (
          <ErrorConsulta error={errorTurno} actualizar={refrescar} ocupado={ocupado} />
        ) : (
          <div className="fc-panel fc-vacio" role="status">
            <RefreshCw className="fc-girando" size={26} aria-hidden="true" />
            <p>Cargando la caja…</p>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="fc-raiz">
      {aviso}

      <Encabezado turno={turno} sinConexion={Boolean(errorConsulta)} />

      {errorTurno && (
        <ErrorConsulta error={errorTurno} actualizar={refrescar} ocupado={ocupado} />
      )}

      {errorAccion && (
        <div className="fc-mensaje fc-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <p>{errorAccion}</p>
          <button
            type="button"
            className="fc-icono-boton"
            aria-label="Cerrar mensaje de error"
            onClick={() => setErrorAccion('')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {!turno && (
        <AbrirCaja
          enviar={abrir}
          ocupado={ocupado || Boolean(errorTurno) || desactualizada}
          asignada={datos.base_asignada}
        />
      )}

      {desactualizada && !errorConsulta && (
        <div className="fc-mensaje fc-advertencia" role="status">
          <CircleAlert size={20} aria-hidden="true" />
          <p>El estado de la caja cambió. Actualiza los datos antes de continuar.</p>
          <button type="button" disabled={ocupado} onClick={refrescar}>
            <RefreshCw size={16} aria-hidden="true" />
            Actualizar
          </button>
        </div>
      )}

      <section className="fc-pila fc-seccion-mesas" aria-label="Mesas por cobrar">
        <div className="fc-fila fc-cabecera-mesas">
          <Titulo icono={Armchair} cantidad={caja ? mesas.length : undefined}>
            Mesas por cobrar
          </Titulo>

          {mesas.length > 0 && (
            <div className="fc-saldo-mesas">
              <span>Total pendiente</span>
              <strong>{importe(mesas.reduce((suma, m) => suma + m.total, 0))}</strong>
            </div>
          )}
        </div>

        {recibo && (
          <Comprobante
            recibo={recibo}
            cerrar={() => setRecibo(null)}
            referencia={reciboRef}
          />
        )}

        {mensajeMesa && (
          <div className="fc-mensaje fc-advertencia" role="status">
            <CircleAlert size={20} aria-hidden="true" />
            <p>{mensajeMesa}</p>
            <button
              type="button"
              className="fc-icono-boton"
              aria-label="Cerrar aviso"
              onClick={() => setMensajeMesa('')}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}

        {errorCaja && (
          <ErrorConsulta error={errorCaja} actualizar={refrescar} ocupado={ocupado} />
        )}

        {!caja && !errorCaja && (
          <div className="fc-panel fc-vacio" role="status">
            <RefreshCw className="fc-girando" size={25} aria-hidden="true" />
            <p>Cargando las mesas…</p>
          </div>
        )}

        {caja && !errorCaja && !mesas.length && (
          <div className="fc-panel fc-vacio fc-sin-mesas">
            <span className="fc-icono-vacio">
              <CircleCheck size={29} aria-hidden="true" />
            </span>
            <div>
              <h3>No hay mesas por cobrar</h3>
              <p>Cuando una mesa tenga una cuenta abierta, aparecerá aquí.</p>
            </div>
            <a href="/caja" className="fc-enlace fc-primario">
              <Store size={19} aria-hidden="true" />
              Ir al punto de venta
            </a>
          </div>
        )}

        {mesas.length > 0 && (
          <div className={`fc-espacio ${mesa ? 'fc-con-detalle' : ''}`}>
            <div className="fc-panel fc-listado" ref={listaRef} tabIndex={-1}>
              <p className="fc-instruccion">
                {abierta
                  ? 'Elige una mesa para revisar el consumo y cobrar.'
                  : 'Puedes revisar las cuentas. Abre la caja para cobrar.'}
              </p>

              <ul className="fc-cuadricula">
                {mesas.map(m => (
                  <li key={m.cuenta} data-cuenta={String(m.cuenta)}>
                    <TarjetaMesa
                      mesa={m}
                      seleccionada={String(m.cuenta) === cuenta}
                      elegir={elegir}
                      ocupado={ocupado || ultimaCobrada.current === String(m.cuenta)}
                    />
                  </li>
                ))}
              </ul>
            </div>

            {mesa && (
              <DetalleCuenta
                key={mesa.cuenta}
                mesa={mesa}
                abierta={abierta}
                ocupado={ocupado}
                ejecutar={ejecutar}
                actualizar={refrescar}
                alCobrar={alCobrar}
                errorConsulta={errorConsulta}
                avisar={avisar}
                volver={volver}
                detalleRef={detalleRef}
              />
            )}
          </div>
        )}
      </section>

      {datos.sin_turno > 0 && (
        <div className="fc-mensaje fc-advertencia" role="status">
          <CircleAlert size={20} aria-hidden="true" />
          <p>
            Hoy se cobraron <strong>{importe(datos.sin_turno)}</strong> con la caja
            cerrada. No están en este turno.
          </p>
        </div>
      )}

      {turno && (
        <>
          <Movimientos key={`movimientos-${turno.id ?? turno.abierto}`} turno={turno} />

          <CerrarCaja
            key={`cierre-${turno.id ?? turno.abierto}`}
            turno={turno}
            enviar={cerrar}
            ocupado={ocupado || Boolean(errorTurno) || desactualizada}
          />
        </>
      )}

      <Cierres cierres={datos.cierres || []} />
    </main>
  );
}

/** El cajero abre su caja al entrar: hasta que escribe la base no ve las demás pantallas. */
export function PedirBase({ persona, children }) {
  const [datos, recargar, error] = useConsulta('/api/admin/efectivo', true);
  const [aviso, avisar] = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const actualizar = useRef(recargar);
  actualizar.current = recargar;

  useEffect(() => {
    const cambio = () => actualizar.current();
    window.addEventListener(CAJA_CAMBIO, cambio);
    return () => window.removeEventListener(CAJA_CAMBIO, cambio);
  }, []);

  if (datos?.turno) return children(true);

  async function abrir(e) {
    e.preventDefault();
    const base = new FormData(e.currentTarget).get('base');
    setOcupado(true);
    try {
      await api('/api/admin/efectivo/abrir', { base: dinero(base) });
    } catch (x) {
      avisar(mensajeError(x), true);
    }
    await recargar();
    setOcupado(false);
  }

  const ultimo = datos?.cierres?.[0];
  return children(false, (
    <main className="fc-raiz fc-entrada">
      {aviso}
      {error && <ErrorConsulta error={error} actualizar={recargar} ocupado={ocupado} />}
      {!datos && !error && (
        <div className="fc-panel fc-vacio" role="status">
          <RefreshCw className="fc-girando" size={26} aria-hidden="true" />
          <p>Cargando tu caja…</p>
        </div>
      )}
      {datos && (
        <>
          <header className="fc-pila-corta">
            <h1>Hola{persona ? `, ${persona}` : ''}</h1>
            <p className="fc-ayuda">Antes de empezar, escribe con cuánto dinero abres la caja.</p>
          </header>
          <AbrirCaja enviar={abrir} ocupado={ocupado} asignada={datos.base_asignada} />
          {ultimo && (
            <p className="fc-ayuda">
              Tu último cierre de hoy fue a las {hora(ultimo.cerrado)}.{' '}
              {ultimo.contado == null
                ? 'Lo cerró el dueño.'
                : `Efectivo: ${cuadro(ultimo.contado - ultimo.esperado)}.`}
              {ultimo.transferencias > 0 && ultimo.transf_contado != null
                && ` Transferencias: ${cuadro(ultimo.transf_contado - ultimo.transferencias)}.`}
            </p>
          )}
        </>
      )}
    </main>
  ));
}

/** Gastos y entradas de dinero que no son ventas, en su propia pantalla. */
export function GastosEntradas() {
  const [datos, recargar, error] = useConsulta('/api/admin/efectivo', true);
  const [aviso, avisar] = useAviso();
  const [ocupado, setOcupado] = useState(false);
  const bloqueo = useRef(false);
  const turno = datos?.turno;
  const encabezado = {
    icono: Wallet,
    titulo: 'Gastos y entradas',
    detalle: 'Anota el dinero que sale o entra a la caja y no es una venta.',
  };

  async function ejecutar(accion) {
    if (bloqueo.current) return;
    bloqueo.current = true;
    setOcupado(true);
    try {
      await accion();
    } catch (x) {
      avisar(mensajeError(x), true);
    }
    await recargar();
    bloqueo.current = false;
    setOcupado(false);
  }

  return (
    <main className="fc-raiz">
      {aviso}
      <Encabezado {...encabezado} turno={turno} cargando={!datos} sinConexion={Boolean(error)} />

      {error && <ErrorConsulta error={error} actualizar={recargar} ocupado={ocupado} />}

      {!datos && !error && (
        <div className="fc-panel fc-vacio" role="status">
          <RefreshCw className="fc-girando" size={26} aria-hidden="true" />
          <p>Cargando la caja…</p>
        </div>
      )}

      {datos && !turno && (
        <div className="fc-panel fc-vacio fc-sin-mesas">
          <span className="fc-icono-vacio">
            <LockKeyhole size={29} aria-hidden="true" />
          </span>
          <div>
            <h3>La caja está cerrada</h3>
            <p>Ábrela para registrar gastos o entradas de dinero.</p>
          </div>
          <a href="/efectivo" className="fc-enlace fc-primario">
            <LockKeyholeOpen size={19} aria-hidden="true" />
            Abrir caja
          </a>
        </div>
      )}

      {turno && (
        <>
          <RegistrarMovimiento
            key={`registro-${turno.id}`}
            ejecutar={ejecutar}
            ocupado={ocupado || Boolean(error)}
            avisar={avisar}
          />
          <Movimientos
            key={`otros-${turno.id}`}
            turno={turno}
            otros
            agregarRecibo={(m, archivo) => ejecutar(async () => {
              await api(`/api/admin/dinero/${m.id}/foto`, await reducirFactura(archivo));
              avisar('Recibo guardado');
            })}
          />
        </>
      )}
    </main>
  );
}
