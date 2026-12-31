import { useEffect, useRef, useState } from 'react';
import {
  Armchair, ArrowLeft, ArrowRightLeft, Banknote, Beef, CakeSlice,
  CalendarDays, Check, CheckCheck, ChefHat, CirclePlus, ClipboardList, Clock3,
  Coins, Coffee, CookingPot, Ellipsis, Fish, Flame,
  IceCreamCone, Landmark, LayoutGrid, Leaf, List, Maximize2,
  Minimize2, Minus, Pizza, Plus, Printer, ReceiptText, Salad,
  Search, Shuffle, Soup, Star, Store, Trash2, UserRound,
  Utensils, Wine, X,
} from 'lucide-react';
import {
  api, CAMPO_PESOS, claseEstado, conCocina, cuando, Dialogo, nombreEstado, pesos, useAviso, useConsulta,
} from './comun.jsx';
import ControlMesas from './ControlMesas.jsx';
import CancelarPedido from './CancelarPedido.jsx';
import './puntoventa.css';

const MEDIOS = [
  { nombre: 'Efectivo', Icono: Banknote },
  { nombre: 'Transferencia', Icono: Landmark },
  { nombre: 'Mixto', Icono: Shuffle },
];

const ALMACEN = 'pv-borradores-v1';
const RECOMENDADOS = '__pv_especiales__';
const VACIO = { items: [], clave: '' };

function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function iconoCategoria(nombre) {
  const valor = normalizar(nombre);
  const tiene = patron => new RegExp(`\\b(?:${patron})`).test(valor);
  if (tiene('pescado|marisco|mar y|ceviche|trucha')) return Fish;
  if (tiene('carne|res|cerdo|parrilla|asado|churrasco')) return Beef;
  if (tiene('ensalada|vegetar|vegano')) return Salad;
  if (tiene('entrada|acompan|guarnicion')) return Leaf;
  if (tiene('sopa|crema|caldo')) return Soup;
  if (tiene('helado')) return IceCreamCone;
  if (tiene('postre|dulce|pastel')) return CakeSlice;
  if (tiene('licor|vino|cerveza|coctel')) return Wine;
  if (tiene('bebida|jugo|cafe|refresco|limonada')) return Coffee;
  if (tiene('pizza')) return Pizza;
  if (tiene('pollo|frito|brasa')) return Flame;
  if (tiene('fuerte|principal|almuerzo|ejecutivo|especial')) return CookingPot;
  return Utensils;
}

function nuevaClave() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
}

function leerBorradores() {
  try {
    const datos = JSON.parse(sessionStorage.getItem(ALMACEN) || '{}');
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return {};
    return Object.fromEntries(
      Object.entries(datos).filter(([, b]) =>
        b && typeof b.clave === 'string' && Array.isArray(b.items) &&
        b.items.every(i =>
          i && i.plato != null && Number.isInteger(i.cantidad) &&
          i.cantidad > 0 && i.cantidad <= 30 &&
          typeof i.nota === 'string' && Number.isFinite(i.precio)
        )
      )
    );
  } catch {
    return {};
  }
}

function guardarBorradores(datos) {
  try {
    sessionStorage.setItem(ALMACEN, JSON.stringify(datos));
    return true;
  } catch {
    return false;
  }
}

function numero(texto) {
  return Number(String(texto ?? '').replace(/\D/g, '')) || 0;
}

function maximo(plato) {
  if (!plato || !plato.disponible) return 0;
  return plato.stock == null ? 30 : Math.max(0, Math.min(30, plato.stock));
}

function activo(pedido) {
  return pedido.estado !== 'anulado' && (!conCocina() || pedido.estado !== 'entregado');
}

function sinEntregar(pedidos) {
  return conCocina() && pedidos.some(activo);
}

function horaPedido(fecha) {
  return fecha ? cuando(fecha) : '—';
}

function ultimoPedido(pedidos) {
  return pedidos
    .filter(p => p.estado !== 'anulado')
    .reduce((ultimo, p) => {
      if (!ultimo || p.creado > ultimo.creado ||
        (p.creado === ultimo.creado && Number(p.id) > Number(ultimo.id))) {
        return p;
      }
      return ultimo;
    }, null);
}

function mensajeError(error) {
  return error?.message || 'No fue posible completar la operación. Intenta de nuevo.';
}

export const duracion = n => n < 60 ? `${n} min` : `${Math.floor(n / 60)} h ${String(n % 60).padStart(2, '0')} min`;

/** Suma en pantalla los minutos que pasan entre una respuesta del servidor y la siguiente. */
export function useMinutos(minutos) {
  const [, repintar] = useState(0);
  const recibido = useRef({ minutos, a: Date.now() });
  if (recibido.current.minutos !== minutos) recibido.current = { minutos, a: Date.now() };
  useEffect(() => {
    const reloj = setInterval(() => repintar(n => n + 1), 10000);
    return () => clearInterval(reloj);
  }, []);
  return minutos + Math.floor((Date.now() - recibido.current.a) / 60000);
}

function Encabezado({ desde, minutos: base, enLinea, avisar }) {
  const minutos = useMinutos(base);
  const [completa, setCompleta] = useState(() => Boolean(document.fullscreenElement));

  useEffect(() => {
    const cambiar = () => setCompleta(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', cambiar);
    return () => {
      document.removeEventListener('fullscreenchange', cambiar);
    };
  }, []);

  async function alternarPantalla() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        avisar('Este navegador no permite activar la pantalla completa.', true);
      }
    } catch {
      avisar('No se pudo cambiar la pantalla completa.', true);
    }
  }

  const fecha = (desde ? new Date(desde.replace(' ', 'T')) : new Date()).toLocaleDateString('es-CO', {
    day: 'numeric', month: 'short', year: 'numeric',
  });

  return (
    <header className="pv-encabezado">
      <div className="pv-identidad">
        <div className="pv-emblema" aria-hidden="true">
          <Store size={35} strokeWidth={1.7} />
        </div>
        <div>
          <h1>Punto de Venta (Caja)</h1>
          <p>Registra órdenes, gestiona mesas y realiza cobros.</p>
        </div>
      </div>
      <div className="pv-indicadores">
        <span className={`pv-turno ${enLinea ? 'pv-abierto' : 'pv-cerrado'}`} role="status">
          <i aria-hidden="true" />
          {enLinea ? 'En línea' : 'Sin conexión'}
        </span>
        <span className="pv-fecha">
          <CalendarDays size={17} aria-hidden="true" />
          {fecha}
        </span>
        {desde && (
          <span className="pv-hora" title="Hora en que abriste la caja y tiempo que llevas">
            <Clock3 size={17} aria-hidden="true" />
            Ingreso {desde.slice(11, 16)} · {duracion(minutos)}
          </span>
        )}
        <button
          type="button"
          className="pv-icono"
          aria-label={completa ? 'Salir de pantalla completa' : 'Pantalla completa'}
          title={completa ? 'Salir de pantalla completa' : 'Pantalla completa'}
          onClick={alternarPantalla}
        >
          {completa
            ? <Minimize2 size={18} aria-hidden="true" />
            : <Maximize2 size={18} aria-hidden="true" />}
        </button>
      </div>
    </header>
  );
}

function FotoPlato({ plato }) {
  const [fallo, setFallo] = useState(false);
  const Icono = iconoCategoria(plato.categoria);

  useEffect(() => {
    setFallo(false);
  }, [plato.foto]);

  if (plato.foto != null && !fallo) {
    return (
      <img
        className="pv-foto"
        src={`/api/foto/${plato.foto}`}
        alt=""
        loading="lazy"
        decoding="async"
        onError={() => setFallo(true)}
      />
    );
  }

  return (
    <span className="pv-ilustracion" aria-hidden="true">
      <span><Icono size={38} strokeWidth={1.35} /></span>
    </span>
  );
}

function Catalogo({ platos, cargando, error, borrador, agregar, ocupado, reintentar }) {
  const [categoria, setCategoria] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [lista, setLista] = useState(false);
  const categorias = [...new Set(platos.map(p => p.categoria || 'Otros'))];
  const especiales = platos.some(p => p.especial);
  const opciones = especiales ? [RECOMENDADOS, ...categorias] : categorias;
  const seleccionada = opciones.includes(categoria) ? categoria : opciones[0];
  const consulta = normalizar(busqueda);

  const visibles = platos.filter(p => {
    if (consulta) {
      return normalizar(`${p.nombre} ${p.descripcion || ''}`).includes(consulta);
    }
    if (seleccionada === RECOMENDADOS) return Boolean(p.especial);
    return (p.categoria || 'Otros') === seleccionada;
  });

  return (
    <section className="pv-catalogo pv-panel" aria-label="Carta del restaurante">
      {opciones.length > 0 && (
        <div className="pv-categorias" aria-label="Categorías">
          {opciones.map(c => {
            const especial = c === RECOMENDADOS;
            const Icono = especial ? Star : iconoCategoria(c);
            return (
              <button
                type="button"
                key={c}
                className="pv-categoria"
                aria-pressed={!consulta && seleccionada === c}
                onClick={() => {
                  setCategoria(c);
                  setBusqueda('');
                }}
              >
                <Icono size={25} strokeWidth={1.7} aria-hidden="true" />
                <span>{especial ? 'Recomendados' : c}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="pv-herramientas">
        <div className="pv-buscador">
          <Search size={19} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar por nombre o descripción"
            placeholder="Buscar plato o bebida…"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
          />
          {busqueda && (
            <button
              type="button"
              className="pv-icono"
              aria-label="Limpiar búsqueda"
              onClick={() => setBusqueda('')}
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="pv-vistas" aria-label="Presentación de la carta">
          <button
            type="button"
            aria-label="Vista de cuadrícula"
            aria-pressed={!lista}
            onClick={() => setLista(false)}
          >
            <LayoutGrid size={19} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Vista de lista"
            aria-pressed={lista}
            onClick={() => setLista(true)}
          >
            <List size={20} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div className="pv-error" role="alert">
          <p>{mensajeError(error)}</p>
          <button type="button" onClick={reintentar}>Reintentar</button>
        </div>
      )}

      {cargando && !error && <p className="pv-vacio">Cargando la carta…</p>}

      {!cargando && !error && !visibles.length && (
        <div className="pv-vacio">
          <Utensils size={32} aria-hidden="true" />
          <p>{consulta ? 'No encontramos platos con esa búsqueda.' : 'No hay platos en esta categoría.'}</p>
          {consulta && (
            <button type="button" onClick={() => setBusqueda('')}>
              Volver a la carta
            </button>
          )}
        </div>
      )}

      <div className={`pv-platos ${lista ? 'pv-lista' : ''}`}>
        {visibles.map(p => {
          const cantidad = borrador.items.find(i => i.plato === p.id)?.cantidad || 0;
          const limite = maximo(p);
          const agotado = limite === 0;
          const alcanzado = cantidad >= limite;
          const motivo = agotado
            ? 'Agotado'
            : alcanzado
              ? limite === 30 ? 'Máximo por pedido' : 'Stock completo'
              : '';

          return (
            <button
              type="button"
              className={`pv-plato ${agotado ? 'pv-agotado' : ''}`}
              key={p.id}
              disabled={ocupado || alcanzado}
              onClick={() => agregar(p)}
              aria-label={`${motivo || 'Agregar'} ${p.nombre}, ${pesos(p.precio)}${cantidad ? `, ${cantidad} por enviar` : ''}`}
            >
              <span className="pv-imagen">
                <FotoPlato plato={p} />
                {Boolean(p.especial) && (
                  <span className="pv-estrella" title="Recomendado">
                    <Star size={14} fill="currentColor" aria-hidden="true" />
                  </span>
                )}
                {cantidad > 0 && (
                  <span className="pv-cantidad-plato">{cantidad}</span>
                )}
              </span>
              <span className="pv-info-plato">
                <span className="pv-nombre">{p.nombre}</span>
                {lista && p.descripcion && (
                  <span className="pv-descripcion">{p.descripcion}</span>
                )}
                <span className="pv-precio">{pesos(p.precio)}</span>
                {motivo && <span className="pv-limite">{motivo}</span>}
              </span>
              <span className="pv-agregar" aria-hidden="true">
                <Plus size={18} strokeWidth={2.6} />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function EstadoPedido({ pedido }) {
  return (
    <span className={`pv-estado pv-estado-${claseEstado(pedido)}`}>
      {conCocina() && <ChefHat size={15} aria-hidden="true" />}
      {nombreEstado(pedido)}
    </span>
  );
}

function PedidoEnviado({ pedido, alCancelar }) {
  return (
    <article className="pv-pedido">
      <div className="pv-fila">
        <span className="pv-secundario">
          <Clock3 size={14} aria-hidden="true" />
          {horaPedido(pedido.creado)}
          {pedido.mesero && ` · ${pedido.mesero}`}
        </span>
        <EstadoPedido pedido={pedido} />
      </div>
      {pedido.items.map((item, indice) => (
        <div className="pv-enviado" key={`${item.plato_id}-${indice}`}>
          <div>
            <span>{item.cantidad} × {item.nombre}</span>
            {item.nota && <small>{item.nota}</small>}
          </div>
          <span className="pv-dinero">{pesos(item.precio * item.cantidad)}</span>
        </div>
      ))}
      {pedido.anulado_motivo && (
        <p className="pv-secundario">
          Cancelado{pedido.anulado_por ? ` por ${pedido.anulado_por}` : ''}: {pedido.anulado_motivo}
        </p>
      )}
      <CancelarPedido pedido={pedido} alCancelar={alCancelar} />
    </article>
  );
}

/** Lo entregado se guarda en una línea: ya no hay nada que hacer con ello hasta cobrar. */
function PedidosEnviados({ pedidos, alCancelar }) {
  if (!pedidos.length) return <p className="pv-ayuda">Todavía no hay órdenes creadas.</p>;
  const entregado = p => conCocina() && p.estado === 'entregado';
  const entregados = pedidos.filter(entregado);
  const items = entregados.flatMap(p => p.items);
  const platos = items.reduce((suma, i) => suma + i.cantidad, 0);
  const total = items.reduce((suma, i) => suma + i.precio * i.cantidad, 0);
  const mostrar = p => <PedidoEnviado key={p.id} pedido={p} alCancelar={alCancelar} />;

  return (
    <>
      {pedidos.filter(p => !entregado(p)).map(mostrar)}
      {entregados.length > 0 && (
        <details className="pv-entregados">
          <summary>
            <CheckCheck size={17} aria-hidden="true" />
            <span>Entregado · {platos} {platos === 1 ? 'plato' : 'platos'}</span>
            <strong className="pv-dinero">{pesos(total)}</strong>
          </summary>
          {entregados.map(mostrar)}
        </details>
      )}
    </>
  );
}

function OrdenesActivas({ ordenes, abrir, alCancelar }) {
  return (
    <section className="pv-panel pv-activas">
      <div className="pv-fila">
        <h2>Órdenes activas</h2>
        <span className="pv-secundario">{ordenes.length} {conCocina() ? 'pendientes' : 'por cobrar'}</span>
      </div>

      {!ordenes.length && (
        <div className="pv-vacio">
          <Check size={34} aria-hidden="true" />
          <p>{conCocina() ? 'No hay órdenes pendientes de entrega.' : 'No hay órdenes por cobrar.'}</p>
        </div>
      )}

      <div className="pv-grilla-activas">
        {ordenes.map(({ mesa, pedido }) => (
          <article className="pv-activa" key={pedido.id}>
            <div className="pv-fila">
              <h3>{mesa.nombre}</h3>
              <EstadoPedido pedido={pedido} />
            </div>
            <p className="pv-secundario">
              <Clock3 size={16} aria-hidden="true" />
              {horaPedido(pedido.creado)}
              {pedido.mesero && ` · ${pedido.mesero}`}
            </p>
            <div className="pv-resumen-activa">
              {pedido.items.map((item, indice) => (
                <div key={indice}>
                  <span>{item.cantidad} × {item.nombre}</span>
                  {item.nota && <small>{item.nota}</small>}
                </div>
              ))}
            </div>
            <strong className="pv-precio">{pesos(pedido.total)}</strong>
            <div className="pv-dos">
              <button type="button" onClick={() => abrir(mesa.id)}>
                <Armchair size={17} aria-hidden="true" />
                Abrir mesa
              </button>
              <a
                className="pv-boton pv-dorado"
                href={`/ticket/${pedido.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ReceiptText size={17} aria-hidden="true" />
                Ver comanda
              </a>
            </div>
            <CancelarPedido pedido={pedido} alCancelar={alCancelar} />
          </article>
        ))}
      </div>
    </section>
  );
}

function SelectorMesa({ mesa, mesas, meseros, elegir, asignar, mover, ocupado, borradores }) {
  const [menu, setMenu] = useState(false);
  const [destino, setDestino] = useState('');
  const libres = mesas.filter(m => m.id !== mesa.id && m.cuenta == null);
  const elegida = libres.find(m => String(m.id) === destino);

  useEffect(() => {
    setMenu(false);
    setDestino('');
  }, [mesa.id, mesa.cuenta]);

  return (
    <div className="pv-seleccion">
      <div className="pv-selector-fila">
        <label className="pv-selector">
          <Armchair size={20} aria-hidden="true" />
          <select
            aria-label="Seleccionar mesa"
            value={mesa.id}
            disabled={ocupado}
            onChange={e => {
              const m = mesas.find(x => String(x.id) === e.target.value);
              if (m) elegir(m.id);
            }}
          >
            {mesas.map(m => (
              <option key={m.id} value={m.id}>
                {m.nombre}{borradores[m.id]?.items.length ? ' · Por enviar' : ''}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="pv-icono"
          aria-label="Más opciones de la mesa"
          aria-expanded={menu}
          disabled={ocupado}
          onClick={() => setMenu(!menu)}
        >
          <Ellipsis size={22} aria-hidden="true" />
        </button>
      </div>

      <label className="pv-selector pv-mesero">
        <UserRound size={18} aria-hidden="true" />
        <span>Mesero</span>
        <select
          aria-label="Mesero que atiende la mesa"
          value={mesa.mesero_id ?? ''}
          disabled={ocupado}
          onChange={e => {
            const valor = e.target.value;
            const mesero = meseros.find(m => String(m.id) === valor);
            asignar(mesero?.id ?? null);
          }}
        >
          <option value="">Sin asignar</option>
          {meseros.map(m => (
            <option key={m.id} value={m.id}>{m.nombre}</option>
          ))}
        </select>
      </label>

      {menu && (
        <div className="pv-menu">
          <div className="pv-fila">
            <strong>Pasar a otra mesa</strong>
            <button
              type="button"
              className="pv-icono"
              aria-label="Cerrar opciones"
              onClick={() => setMenu(false)}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
          {mesa.cuenta == null ? (
            <p className="pv-secundario">Esta mesa todavía no tiene una cuenta abierta.</p>
          ) : !libres.length ? (
            <p className="pv-secundario">No hay mesas libres en este momento.</p>
          ) : (
            <>
              <label>
                Mesa de destino
                <select
                  value={destino}
                  disabled={ocupado}
                  onChange={e => setDestino(e.target.value)}
                >
                  <option value="">Elegir mesa libre</option>
                  {libres.map(m => (
                    <option key={m.id} value={m.id}>{m.nombre}</option>
                  ))}
                </select>
              </label>
              <p className="pv-secundario">
                Se trasladará la cuenta creada. Los borradores se conservan en sus mesas.
              </p>
              <button
                type="button"
                disabled={!elegida || ocupado}
                onClick={() => {
                  if (elegida && window.confirm(
                    `¿Pasar la cuenta de ${mesa.nombre} a ${elegida.nombre}?`
                  )) {
                    mover(elegida);
                    setMenu(false);
                  }
                }}
              >
                <ArrowRightLeft size={17} aria-hidden="true" />
                Pasar cuenta
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function LineaBorrador({ item, plato, cambiar, ocupado, cargando }) {
  const limite = maximo(plato);
  const invalido = !cargando && item.cantidad > limite;
  const precio = plato?.precio ?? item.precio;

  return (
    <article className="pv-linea">
      <div className="pv-linea-superior">
        <div className="pv-miniatura">
          <FotoPlato plato={plato || item} />
        </div>
        <div className="pv-linea-nombre">
          <strong>{plato?.nombre || item.nombre}</strong>
          <span className="pv-dinero">{pesos(precio * item.cantidad)}</span>
        </div>
        <div className="pv-contador">
          <button
            type="button"
            aria-label={`Restar una unidad de ${item.nombre}`}
            disabled={ocupado || item.cantidad <= 1}
            onClick={() => cambiar({ cantidad: item.cantidad - 1 })}
          >
            <Minus size={16} aria-hidden="true" />
          </button>
          <span aria-label={`${item.cantidad} unidades`}>{item.cantidad}</span>
          <button
            type="button"
            aria-label={`Sumar una unidad de ${item.nombre}`}
            disabled={ocupado || cargando || item.cantidad >= limite}
            onClick={() => cambiar({ cantidad: item.cantidad + 1 })}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="pv-icono pv-quitar"
          aria-label={`Quitar ${item.nombre} de la orden`}
          disabled={ocupado}
          onClick={() => cambiar(null)}
        >
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
      <input
        className="pv-nota"
        aria-label={`Nota para ${item.nombre}`}
        placeholder="Nota para cocina (opcional)"
        maxLength={140}
        value={item.nota}
        disabled={ocupado}
        onChange={e => cambiar({ nota: e.target.value })}
      />
      {invalido && (
        <p className="pv-alerta">
          {limite === 0
            ? 'Plato agotado o no disponible. Quítalo para continuar.'
            : `Solo quedan ${limite} unidades. Ajusta la cantidad.`}
        </p>
      )}
    </article>
  );
}

function CampoDinero({ etiqueta, valor, cambiar, disabled }) {
  return (
    <label className="pv-campo-dinero">
      {etiqueta}
      <input
        {...CAMPO_PESOS}
        value={valor}
        disabled={disabled}
        placeholder="0"
        onChange={e => cambiar(e.target.value)}
      />
    </label>
  );
}

/** null: aún no se ha preguntado. Un número es porcentaje; { valor } es lo que escribió el cajero. */
const valorPropina = (p, subtotal) => p == null ? 0 : typeof p === 'object' ? numero(p.valor) : Math.round(subtotal * p / 100);

export function Cobro({
  mesa, abierta, pendiente, subtotalBorrador, ocupado, ejecutar,
  actualizar, alCobrar, errorConsulta, avisar, porcentaje, cambiarPorcentaje,
}) {
  const [metodo, setMetodo] = useState('Efectivo');
  const [recibido, setRecibido] = useState('');
  const [referencia, setReferencia] = useState('');
  const [reparto, setReparto] = useState({
    Efectivo: '', Transferencia: '',
  });
  const [confirmacion, setConfirmacion] = useState(null);
  const [advertencia, setAdvertencia] = useState('');
  const anterior = useRef(mesa.total);
  const consumo = mesa.total || 0;
  const subtotal = consumo + subtotalBorrador;
  const propina = valorPropina(porcentaje, subtotal);
  const otra = porcentaje !== null && typeof porcentaje === 'object';
  const total = subtotal + propina;
  const mixto = metodo === 'Mixto';
  const importes = MEDIOS.slice(0, 2).map(({ nombre }) => ({
    metodo: nombre,
    monto: mixto ? numero(reparto[nombre]) : metodo === nombre ? total : 0,
  }));
  const pagos = importes.filter(p => p.monto > 0).map(p => {
    if (p.metodo === 'Efectivo') return { ...p, recibido: numero(recibido) };
    if (p.metodo === 'Transferencia') return { ...p, referencia: referencia.trim() };
    return p;
  });
  const efectivo = importes[0].monto;
  const transferencia = importes[1].monto;
  const diferencia = total - importes.reduce((s, p) => s + p.monto, 0);
  const cambio = numero(recibido) - efectivo;
  const porEntregar = sinEntregar(mesa.pedidos);

  useEffect(() => {
    if (anterior.current !== mesa.total) {
      anterior.current = mesa.total;
      setConfirmacion(null);
      setAdvertencia('La cuenta cambió. Recalculamos el total. Revisa los valores antes de cobrar.');
    }
  }, [mesa.total]);

  useEffect(() => {
    if (!abierta || pendiente || errorConsulta) setConfirmacion(null);
  }, [abierta, pendiente, errorConsulta]);

  let motivo = '';
  if (!abierta) motivo = 'La caja está cerrada.';
  else if (pendiente) motivo = 'Envía o quita los platos pendientes antes de cobrar.';
  else if (mesa.cuenta == null || consumo <= 0) motivo = 'No hay una cuenta con saldo para cobrar.';
  else if (errorConsulta) motivo = 'Actualiza la cuenta antes de cobrar.';
  else if (porcentaje === null || (otra && !porcentaje.valor)) motivo = 'Pregunta por la propina y márcala. Si no dejó, elige 0%.';
  else if (propina > consumo) motivo = 'La propina no puede ser mayor que la cuenta.';
  else if (mixto && diferencia !== 0) motivo = 'Ajusta los importes hasta completar el total.';
  else if (mixto && pagos.length < 2) motivo = 'Escribe un valor en efectivo y otro en transferencia.';
  else if (efectivo > 0 && (!recibido || cambio < 0)) motivo = 'Ingresa el efectivo recibido suficiente.';
  else if (transferencia > 0 && !referencia.trim()) motivo = 'Ingresa la referencia de la transferencia.';

  const billetes = [5000, 10000, 20000, 50000, 100000];
  const sugerencias = [...new Set(
    billetes.map(b => Math.ceil(efectivo / b) * b)
      .filter(v => v > efectivo && v <= 999999999)
  )].sort((a, b) => a - b).slice(0, 3);

  function prepararCobro() {
    if (motivo || ocupado) return;
    setAdvertencia('');
    setConfirmacion({
      cuenta: mesa.cuenta,
      mesa: mesa.id,
      nombre: mesa.nombre,
      consumo,
      total,
      propina,
      pagos,
      porEntregar,
    });
  }

  async function confirmarCobro() {
    const c = confirmacion;
    if (!c || motivo || ocupado) return;

    await ejecutar(async () => {
      const datos = await api('/api/caja');
      const actual = datos.mesas.find(m => m.id === c.mesa);
      if (!datos.caja_abierta) {
        setConfirmacion(null);
        throw new Error('La caja se cerró. Ábrela antes de cobrar.');
      }
      if (!actual || actual.cuenta !== c.cuenta || actual.total !== c.consumo) {
        setConfirmacion(null);
        setAdvertencia('La cuenta cambió. Revisa el nuevo total y confirma de nuevo.');
        throw new Error('La cuenta cambió. No se realizó el cobro.');
      }
      if (!c.porEntregar && sinEntregar(actual.pedidos)) {
        setConfirmacion(null);
        throw new Error('Hay pedidos pendientes de entrega. Revisa la cuenta y confirma otra vez.');
      }

      try {
        const resultado = await api(`/api/cuenta/${c.cuenta}/cobrar`, {
          total: c.consumo,
          propina: c.propina,
          pagos: c.pagos,
        });
        setConfirmacion(null);
        alCobrar({
          cuenta: c.cuenta,
          mesa: c.nombre,
          cambio: resultado.cambio ?? 0,
          total: c.total,
        });
        avisar(`Cobro realizado. Cambio ${pesos(resultado.cambio ?? 0)}`);
      } catch (error) {
        setConfirmacion(null);
        if (!error.codigo) {
          throw new Error('No pudimos verificar el cobro. Revisa la cuenta y la caja del turno antes de intentarlo otra vez.');
        }
        throw error;
      }
    });
  }

  return (
    <section className="pv-cobro" aria-label="Cobro de la cuenta">
      <div className="pv-totales">
        <div className="pv-fila">
          <span>Subtotal</span>
          <span className="pv-dinero">{pesos(subtotal)}</span>
        </div>
        {pendiente && (
          <p className="pv-secundario">
            Incluye {pesos(subtotalBorrador)} por enviar.
          </p>
        )}
        <div className="pv-propina">
          <span>Propina voluntaria</span>
          <div className="pv-porcentajes" aria-label="Propina voluntaria">
            {[0, 5, 10].map(n => (
              <button
                type="button"
                key={n}
                aria-pressed={porcentaje === n}
                disabled={ocupado}
                onClick={() => cambiarPorcentaje(n)}
              >
                {n}%
              </button>
            ))}
            <button type="button" aria-pressed={otra} disabled={ocupado} onClick={() => cambiarPorcentaje({ valor: '' })}>Otra</button>
          </div>
          <span className="pv-dinero">{pesos(propina)}</span>
        </div>
        {otra && <CampoDinero etiqueta="Propina que dejó (COP)" valor={porcentaje.valor} disabled={ocupado} cambiar={valor => cambiarPorcentaje({ valor })} />}
        <div className="pv-fila pv-total">
          <strong>Total a pagar</strong>
          <strong className="pv-dinero">{pesos(total)}</strong>
        </div>
      </div>

      {advertencia && (
        <div className="pv-advertencia" role="status">
          <p>{advertencia}</p>
          <button
            type="button"
            className="pv-icono"
            aria-label="Descartar aviso"
            onClick={() => setAdvertencia('')}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="pv-medios" aria-label="Medio de pago">
        {MEDIOS.map(({ nombre, Icono }) => (
          <button
            type="button"
            key={nombre}
            disabled={ocupado}
            aria-pressed={metodo === nombre}
            onClick={() => setMetodo(nombre)}
          >
            <Icono size={22} strokeWidth={1.7} aria-hidden="true" />
            <span>{nombre}</span>
          </button>
        ))}
      </div>

      {mixto && (
        <div className="pv-mixto">
          <p className="pv-secundario">Reparte el total entre efectivo y transferencia.</p>
          <div className="pv-reparto">
            {MEDIOS.slice(0, 2).map(({ nombre }) => (
              <CampoDinero
                key={nombre}
                etiqueta={nombre}
                valor={reparto[nombre]}
                disabled={ocupado}
                cambiar={valor => setReparto(r => ({ ...r, [nombre]: valor }))}
              />
            ))}
          </div>
          <p
            className={diferencia === 0 && pagos.length >= 2 ? 'pv-correcto' : 'pv-alerta'}
            aria-live="polite"
          >
            {diferencia > 0
              ? `Faltan ${pesos(diferencia)}`
              : diferencia < 0
                ? `Sobran ${pesos(-diferencia)}`
                : pagos.length < 2
                  ? 'Escribe un valor en cada uno.'
                  : 'El reparto coincide con el total.'}
          </p>
        </div>
      )}

      {(metodo === 'Efectivo' || efectivo > 0) && (
        <div className="pv-efectivo">
          <CampoDinero
            etiqueta="Efectivo recibido (COP)"
            valor={recibido}
            cambiar={setRecibido}
            disabled={ocupado}
          />
          <div className="pv-billetes">
            <button
              type="button"
              disabled={ocupado || efectivo <= 0}
              onClick={() => setRecibido(efectivo.toLocaleString('es-CO'))}
            >
              Exacto
            </button>
            {sugerencias.map(valor => (
              <button
                type="button"
                key={valor}
                disabled={ocupado}
                onClick={() => setRecibido(valor.toLocaleString('es-CO'))}
              >
                ${valor.toLocaleString('es-CO')}
              </button>
            ))}
          </div>
          <div className="pv-fila pv-cambio" aria-live="polite">
            <span>{recibido && cambio < 0 ? 'Falta efectivo' : 'Cambio'}</span>
            <strong className={recibido && cambio < 0 ? 'pv-alerta' : 'pv-correcto'}>
              {pesos(recibido ? Math.abs(cambio) : 0)}
            </strong>
          </div>
        </div>
      )}

      {(metodo === 'Transferencia' || transferencia > 0) && (
        <div className="pv-transferencia">
          <label>
            Referencia de la transferencia
            <input
              required
              autoComplete="off"
              maxLength={40}
              value={referencia}
              disabled={ocupado}
              placeholder="Ej.: M1234567"
              onChange={e => setReferencia(e.target.value)}
            />
          </label>
          <p className="pv-secundario">Copia el número del comprobante y verifica en el banco que el dinero haya llegado.</p>
        </div>
      )}

      {porEntregar && (
        <p className="pv-advertencia">
          Hay pedidos sin entregar. Puedes cobrar antes de que salgan de cocina.
        </p>
      )}

      <button
        type="button"
        className="pv-dorado pv-cobrar"
        disabled={Boolean(motivo) || ocupado}
        aria-describedby={motivo ? 'pv-motivo-cobro' : undefined}
        onClick={prepararCobro}
      >
        <Banknote size={22} aria-hidden="true" />
        Cobrar y cerrar orden
      </button>

      {motivo && (
        <div id="pv-motivo-cobro" className="pv-motivo">
          <span>{motivo}</span>
          {!abierta && <a href="/efectivo">Abrir caja</a>}
          {abierta && errorConsulta && (
            <button type="button" onClick={actualizar}>Actualizar cuenta</button>
          )}
        </div>
      )}

      {confirmacion && (
        <Dialogo alCerrar={() => setConfirmacion(null)}>
          <div className="pv-dialogo">
            <h2>Confirmar cobro</h2>
            <p>{confirmacion.nombre}</p>
            <div className="pv-fila">
              <span>Consumo</span>
              <strong>{pesos(confirmacion.consumo)}</strong>
            </div>
            <div className="pv-fila">
              <span>Propina voluntaria</span>
              <strong>{pesos(confirmacion.propina)}</strong>
            </div>
            <div className="pv-fila pv-total">
              <strong>Total a pagar</strong>
              <strong>{pesos(confirmacion.total)}</strong>
            </div>
            {confirmacion.pagos.map(p => (
              <div className="pv-confirmar-medio" key={p.metodo}>
                <div className="pv-fila">
                  <strong>{p.metodo}</strong>
                  <span>{pesos(p.monto)}</span>
                </div>
                {p.metodo === 'Efectivo' && (
                  <>
                    <div className="pv-fila">
                      <span>Recibido</span>
                      <span>{pesos(p.recibido)}</span>
                    </div>
                    <div className="pv-fila pv-correcto">
                      <span>Cambio</span>
                      <strong>{pesos(p.recibido - p.monto)}</strong>
                    </div>
                  </>
                )}
                {p.referencia && <p>Referencia {p.referencia}</p>}
              </div>
            ))}
            {confirmacion.porEntregar && (
              <p className="pv-advertencia">Quedan pedidos pendientes de entrega.</p>
            )}
            <div className="pv-dos">
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setConfirmacion(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="pv-dorado"
                disabled={ocupado || Boolean(motivo)}
                onClick={confirmarCobro}
              >
                <Check size={18} aria-hidden="true" />
                {ocupado ? 'Procesando…' : 'Confirmar cobro'}
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </section>
  );
}

function EspacioOrden({
  mesa, datos, borradores, actualizarBorrador, elegir, ejecutar, ocupado,
  actualizar, avisar, errorConsulta, alCobrar, mostrarOrden, setMostrarOrden,
  alCancelar,
}) {
  const [carta, recargarCarta, errorCarta] = useConsulta(
    `/api/mesa/${encodeURIComponent(mesa.token)}`, true
  );
  const [porcentaje, setPorcentaje] = useState(null);
  const [ultimoEnviado, setUltimoEnviado] = useState(null);
  const ordenRef = useRef(null);
  const barraRef = useRef(null);
  const catalogoRef = useRef(null);
  const platos = carta?.platos || [];
  const porId = new Map(platos.map(p => [p.id, p]));
  const borrador = borradores[mesa.id] || VACIO;
  const pendiente = borrador.items.length > 0;
  const pedidos = mesa.pedidos.filter(p => p.estado !== 'anulado');
  const ultimo = ultimoPedido(pedidos);
  const anulados = mesa.pedidos.filter(p => p.estado === 'anulado').map(p => Number(p.id));
  const ticket = ultimoEnviado && !anulados.includes(Number(ultimoEnviado)) && (
    !ultimo || Number(ultimoEnviado) > Number(ultimo.id)
  ) ? ultimoEnviado : ultimo?.id;
  const subtotalBorrador = borrador.items.reduce(
    (suma, i) => suma + (porId.get(i.plato)?.precio ?? i.precio) * i.cantidad, 0
  );
  const subtotal = (mesa.total || 0) + subtotalBorrador;
  const total = subtotal + valorPropina(porcentaje, subtotal);
  const unidades = borrador.items.reduce((s, i) => s + i.cantidad, 0);
  const invalido = borrador.items.some(i => i.cantidad > maximo(porId.get(i.plato)));

  useEffect(() => {
    setPorcentaje(null);
    if (mesa.cuenta == null && !mesa.pedidos.length) setUltimoEnviado(null);
  }, [mesa.cuenta]);

  useEffect(() => {
    if (!mostrarOrden) return;
    const frame = requestAnimationFrame(() => {
      if (barraRef.current && getComputedStyle(barraRef.current).display !== 'none') {
        ordenRef.current?.focus({ preventScroll: true });
        ordenRef.current?.scrollIntoView({ block: 'start' });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [mostrarOrden]);

  function editar(items) {
    actualizarBorrador(mesa.id, items.length ? { items, clave: nuevaClave() } : null);
  }

  function agregar(plato) {
    if (ocupado) return;
    const existente = borrador.items.find(i => i.plato === plato.id);
    if ((existente?.cantidad || 0) >= maximo(plato)) {
      avisar('No hay más unidades disponibles para este pedido.', true);
      return;
    }
    if (existente) {
      editar(borrador.items.map(i =>
        i.plato === plato.id ? { ...i, cantidad: i.cantidad + 1 } : i
      ));
    } else {
      editar([...borrador.items, {
        plato: plato.id,
        nombre: plato.nombre,
        precio: plato.precio,
        categoria: plato.categoria,
        foto: plato.foto,
        cantidad: 1,
        nota: '',
      }]);
    }
  }

  function cambiarItem(id, cambios) {
    if (ocupado) return;
    if (!cambios) {
      editar(borrador.items.filter(i => i.plato !== id));
      return;
    }
    editar(borrador.items.map(i => {
      if (i.plato !== id) return i;
      if (cambios.cantidad > i.cantidad && cambios.cantidad > maximo(porId.get(id))) return i;
      return { ...i, ...cambios };
    }));
  }

  function enviar() {
    if (ocupado || !pendiente || invalido || !carta || errorCarta) return;
    ejecutar(async () => {
      try {
        const resultado = await api(`/api/mesa/${encodeURIComponent(mesa.token)}/pedido`, {
          clave: borrador.clave,
          items: borrador.items.map(({ plato, cantidad, nota }) => ({
            plato, cantidad, nota,
          })),
        });
        actualizarBorrador(mesa.id, null);
        setUltimoEnviado(resultado.pedido);
        avisar(`Orden de ${mesa.nombre} creada. Ya la puedes cobrar.`);
      } finally {
        await recargarCarta();
      }
    });
  }

  function asignar(mesero) {
    ejecutar(async () => {
      await api(`/api/caja/mesa/${mesa.id}/mesero`, { mesero });
      avisar('Mesero actualizado.');
    });
  }

  function mover(destino) {
    if (mesa.cuenta == null) return;
    ejecutar(async () => {
      await api(`/api/caja/cuenta/${mesa.cuenta}/mover`, { mesa: destino.id });
      avisar(`Cuenta trasladada a ${destino.nombre}.`);
      elegir(destino.id);
    });
  }

  function volverCarta() {
    setMostrarOrden(false);
    requestAnimationFrame(() => {
      catalogoRef.current?.focus({ preventScroll: true });
      catalogoRef.current?.scrollIntoView({ block: 'start' });
    });
  }

  return (
    <div className={`pv-espacio ${mostrarOrden ? 'pv-orden-visible' : ''}`}>
      <div className="pv-zona-carta" ref={catalogoRef} tabIndex={-1}>
        <Catalogo
          platos={platos}
          cargando={!carta}
          error={errorCarta}
          borrador={borrador}
          agregar={agregar}
          ocupado={ocupado}
          reintentar={recargarCarta}
        />
      </div>

      <aside
        className="pv-orden pv-panel"
        aria-label={`Orden de ${mesa.nombre}`}
        ref={ordenRef}
        tabIndex={-1}
      >
        <button type="button" className="pv-volver" onClick={volverCarta}>
          <ArrowLeft size={19} aria-hidden="true" />
          Volver a la carta
        </button>

        <SelectorMesa
          mesa={mesa}
          mesas={datos.mesas}
          meseros={datos.meseros}
          elegir={elegir}
          asignar={asignar}
          mover={mover}
          ocupado={ocupado}
          borradores={borradores}
        />

        <div className="pv-bloque-orden">
          <div className="pv-fila">
            <h2>Órdenes creadas</h2>
            <span className="pv-secundario">
              {pedidos.length} {pedidos.length === 1 ? 'orden' : 'órdenes'}
            </span>
          </div>
          <PedidosEnviados pedidos={pedidos} alCancelar={alCancelar} />
        </div>

        <div className="pv-bloque-orden">
          <div className="pv-fila">
            <h2>Orden nueva</h2>
            {pendiente && <span className="pv-insignia">{unidades}</span>}
          </div>
          {pendiente ? (
            borrador.items.map(i => (
              <LineaBorrador
                key={i.plato}
                item={i}
                plato={porId.get(i.plato)}
                cambiar={cambios => cambiarItem(i.plato, cambios)}
                ocupado={ocupado}
                cargando={!carta}
              />
            ))
          ) : (
            <p className="pv-ayuda">Selecciona platos de la carta para agregarlos.</p>
          )}
        </div>

        <div className="pv-acciones">
          <button
            type="button"
            className="pv-cocina"
            onClick={enviar}
            disabled={ocupado || !pendiente || invalido || !carta || Boolean(errorCarta)}
          >
            <ClipboardList size={21} aria-hidden="true" />
            Crear orden
          </button>
          {ticket != null ? (
            <a
              className="pv-boton"
              href={`/ticket/${ticket}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Printer size={19} aria-hidden="true" />
              Imprimir comanda
            </a>
          ) : (
            <button type="button" disabled>
              <Printer size={19} aria-hidden="true" />
              Imprimir comanda
            </button>
          )}
          {mesa.cuenta != null ? (
            <a
              className="pv-boton pv-imprimir-cuenta"
              href={`/recibo/${mesa.cuenta}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ReceiptText size={19} aria-hidden="true" />
              Imprimir cuenta
            </a>
          ) : (
            <button type="button" className="pv-imprimir-cuenta" disabled>
              <ReceiptText size={19} aria-hidden="true" />
              Imprimir cuenta
            </button>
          )}
        </div>

        {pendiente && errorCarta && (
          <div className="pv-error">
            <p>No se pudo verificar la disponibilidad de los platos.</p>
            <button type="button" onClick={recargarCarta}>Actualizar carta</button>
          </div>
        )}

        <Cobro
          key={mesa.cuenta ?? 'libre'}
          mesa={mesa}
          abierta={datos.caja_abierta}
          pendiente={pendiente}
          subtotalBorrador={subtotalBorrador}
          ocupado={ocupado}
          ejecutar={ejecutar}
          actualizar={actualizar}
          alCobrar={alCobrar}
          errorConsulta={errorConsulta}
          avisar={avisar}
          porcentaje={porcentaje}
          cambiarPorcentaje={setPorcentaje}
        />
      </aside>

      <div className="pv-barra" ref={barraRef}>
        {mostrarOrden ? (
          <button type="button" onClick={volverCarta}>
            <ArrowLeft size={20} aria-hidden="true" />
            Volver a la carta
          </button>
        ) : (
          <button
            type="button"
            className="pv-dorado"
            onClick={() => setMostrarOrden(true)}
          >
            <ClipboardList size={20} aria-hidden="true" />
            Ver orden · {pesos(total)}
            {unidades > 0 && <span className="pv-barra-cantidad">{unidades}</span>}
          </button>
        )}
      </div>
    </div>
  );
}

export default function PuntoVenta() {
  const [datos, actualizar, errorConsulta] = useConsulta('/api/caja', true);
  const [aviso, avisar] = useAviso();
  const [pestana, setPestana] = useState('nueva');
  const [mesaId, setMesaId] = useState(null);
  const [borradores, setBorradores] = useState(leerBorradores);
  const [sinAlmacen, setSinAlmacen] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [recibo, setRecibo] = useState(null);
  const [mostrarOrden, setMostrarOrden] = useState(false);
  const bloqueo = useRef(false);
  const borradoresRef = useRef(borradores);

  const mesas = datos?.mesas || [];
  const mesa = mesas.find(m => m.id === mesaId) || mesas[0];
  const ordenes = mesas.flatMap(m =>
    m.pedidos.filter(activo).map(pedido => ({ mesa: m, pedido }))
  ).sort((a, b) => String(b.pedido.creado).localeCompare(String(a.pedido.creado)));

  useEffect(() => {
    if (mesa && mesa.id !== mesaId) setMesaId(mesa.id);
  }, [mesa?.id, mesaId]);

  function actualizarBorrador(id, contenido) {
    const siguientes = { ...borradoresRef.current };
    if (contenido) siguientes[id] = contenido;
    else delete siguientes[id];
    borradoresRef.current = siguientes;
    setBorradores(siguientes);
    setSinAlmacen(!guardarBorradores(siguientes));
  }

  async function ejecutar(accion) {
    if (bloqueo.current) return;
    bloqueo.current = true;
    setOcupado(true);
    setError('');
    try {
      await accion();
    } catch (e) {
      const mensaje = mensajeError(e);
      setError(mensaje);
      avisar(mensaje, true);
    } finally {
      try {
        await actualizar();
      } finally {
        bloqueo.current = false;
        setOcupado(false);
      }
    }
  }

  function abrir(id) {
    setMesaId(id);
    setPestana('nueva');
    setMostrarOrden(false);
    setError('');
  }

  function cambiarPestana(valor) {
    setPestana(valor);
    setMostrarOrden(false);
  }

  if (!datos) {
    return (
      <main className="pv-raiz">
        <div className="pv-panel pv-vacio" role="status">
          {errorConsulta ? (
            <>
              <p>{mensajeError(errorConsulta)}</p>
              <button type="button" onClick={actualizar}>Reintentar</button>
            </>
          ) : 'Cargando el punto de venta…'}
        </div>
      </main>
    );
  }

  return (
    <main className="pv-raiz">
      {aviso}
      <Encabezado
        desde={datos.caja_desde}
        minutos={datos.caja_minutos}
        enLinea={!errorConsulta}
        avisar={avisar}
      />

      <nav className="pv-pestanas" aria-label="Punto de venta">
        <button
          type="button"
          aria-pressed={pestana === 'nueva'}
          onClick={() => cambiarPestana('nueva')}
        >
          <CirclePlus size={21} aria-hidden="true" />
          Nueva orden
        </button>
        <button
          type="button"
          aria-pressed={pestana === 'mesas'}
          onClick={() => cambiarPestana('mesas')}
        >
          <Armchair size={21} aria-hidden="true" />
          Mesas
        </button>
        <button
          type="button"
          aria-pressed={pestana === 'activas'}
          onClick={() => cambiarPestana('activas')}
        >
          <ClipboardList size={20} aria-hidden="true" />
          Órdenes activas
          {ordenes.length > 0 && <span className="pv-contador-activas">{ordenes.length}</span>}
        </button>
        <a href="/efectivo" className="pv-boton">
          <Coins size={21} aria-hidden="true" />
          Caja del turno
        </a>
      </nav>

      {errorConsulta && (
        <div className="pv-error" role="alert">
          <p>{mensajeError(errorConsulta)} Los datos pueden estar desactualizados.</p>
          <button type="button" onClick={actualizar}>Reintentar</button>
        </div>
      )}

      {error && (
        <div className="pv-error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="pv-icono"
            aria-label="Cerrar mensaje de error"
            onClick={() => setError('')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {sinAlmacen && (
        <p className="pv-advertencia" role="status">
          El navegador no permite guardar los borradores. Se conservarán mientras permanezcas en esta pantalla.
        </p>
      )}

      {recibo && (
        <div className="pv-exito" role="status">
          <Check size={23} aria-hidden="true" />
          <div>
            <strong>Cobro realizado · {recibo.mesa}</strong>
            <p>{pesos(recibo.total)} · Cambio {pesos(recibo.cambio)}</p>
          </div>
          <a
            className="pv-boton"
            href={`/recibo/${recibo.cuenta}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ReceiptText size={18} aria-hidden="true" />
            Ver recibo
          </a>
          <button
            type="button"
            className="pv-icono"
            aria-label="Cerrar comprobante de cobro"
            onClick={() => setRecibo(null)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      )}

      {pestana === 'mesas' && (
        <div className="pv-mesas">
          <ControlMesas mesas={mesas} abrir={id => abrir(id)} />
        </div>
      )}

      {pestana === 'activas' && (
        <OrdenesActivas ordenes={ordenes} abrir={abrir} alCancelar={actualizar} />
      )}

      {mesa ? (
        <div className="pv-contenido-orden" hidden={pestana !== 'nueva'}>
          <EspacioOrden
            key={mesa.id}
            mesa={mesa}
            datos={datos}
            borradores={borradores}
            actualizarBorrador={actualizarBorrador}
            elegir={setMesaId}
            ejecutar={ejecutar}
            ocupado={ocupado}
            actualizar={actualizar}
            avisar={avisar}
            errorConsulta={errorConsulta}
            alCobrar={setRecibo}
            mostrarOrden={mostrarOrden}
            setMostrarOrden={setMostrarOrden}
            alCancelar={actualizar}
          />
        </div>
      ) : pestana === 'nueva' && (
        <div className="pv-panel pv-vacio">
          <Armchair size={36} aria-hidden="true" />
          <h2>No hay mesas disponibles</h2>
          <p>Solicita al administrador que registre las mesas del restaurante.</p>
        </div>
      )}
    </main>
  );
}
