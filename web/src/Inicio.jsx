import {
  ArrowRight,
  ChartNoAxesCombined,
  ChevronRight,
  CookingPot,
  Pencil,
  Plus,
  ReceiptText,
  Table2,
  Trash2,
  Utensils,
} from 'lucide-react';
import { claseEstado, nombreEstado, pesos } from './comun.jsx';

export function Interruptor({ activo, etiqueta, alCambiar }) {
  return (
    <button
      type="button"
      className="p-interruptor"
      role="switch"
      aria-checked={Boolean(activo)}
      aria-label={etiqueta}
      onClick={() => alCambiar()}
    >
      <span aria-hidden="true" />
    </button>
  );
}

function Indicador({ icono: Icono, tipo, titulo, valor }) {
  return (
    <article className={`tarjeta p-indicador p-indicador-${tipo}`}>
      <div className="p-indicador-icono">
        <Icono size={23} strokeWidth={1.8} aria-hidden="true" />
      </div>
      <div>
        <h2>{titulo}</h2>
        <strong>{valor}</strong>
      </div>
    </article>
  );
}

function FilaPlato({ plato, alternar, editar, quitar }) {
  const p = plato;

  return (
    <div className="fila-item p-fila-plato">
      {p.foto ? (
        <img
          className="miniatura"
          src={`/api/foto/${p.foto}`}
          alt=""
          width="76"
          height="56"
          loading="lazy"
        />
      ) : (
        <div className="miniatura p-sin-foto" aria-hidden="true">
          <CookingPot size={26} strokeWidth={1.6} />
        </div>
      )}

      <div className="p-plato-info">
        <h3>{p.nombre}</h3>
        <span className="num">{pesos(p.precio)}</span>
      </div>

      <div className="iconos p-plato-acciones">
        <Interruptor
          activo={!p.oculto}
          etiqueta={`Mostrar ${p.nombre} en la carta`}
          alCambiar={() => alternar(p)}
        />
        <button
          type="button"
          className="icono"
          aria-label={`Editar ${p.nombre}`}
          title="Editar plato"
          onClick={() => editar(p)}
        >
          <Pencil size={19} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icono peligro"
          aria-label={`Eliminar ${p.nombre}`}
          title="Eliminar plato"
          onClick={() => quitar(p)}
        >
          <Trash2 size={19} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function FilaPedido({ pedido }) {
  const { id, mesa, total } = pedido;

  return (
    <a className="p-pedido-fila" href={`/pedidos#p${id}`}>
      <span className="p-pedido-id">#{id}</span>
      <span className="p-pedido-mesa">{mesa}</span>
      <span className="p-pedido-total num">{pesos(total)}</span>
      <span className="p-pedido-estado">
        <span className={'estado ' + claseEstado(pedido)}>{nombreEstado(pedido)}</span>
      </span>
      <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
    </a>
  );
}

export default function Inicio({ d, alternar, editar, quitar, agregar }) {
  const platos = d.platos.slice(0, 3);
  const pedidos = d.pedidos.slice(0, 6);

  return (
    <main className="p-inicio">
      <header className="cabecera">
        <div>
          <h1>Panel de Administración</h1>
          <p className="suave">Gestiona tu carta, pedidos y restaurante</p>
        </div>
      </header>

      <section className="p-indicadores" aria-label="Resumen de hoy">
        <Indicador
          icono={Utensils}
          tipo="pedidos"
          titulo="Pedidos hoy"
          valor={d.pedidos_hoy}
        />
        <Indicador
          icono={ChartNoAxesCombined}
          tipo="ventas"
          titulo="Ventas hoy"
          valor={pesos(d.ventas_hoy)}
        />
        <Indicador
          icono={Table2}
          tipo="mesas"
          titulo="Mesas activas"
          valor={`${d.mesas_ocupadas} / ${d.mesas_total}`}
        />
      </section>

      <section className="tarjeta p-gestion" aria-labelledby="p-titulo-carta">
        <div className="p-seccion-cabeza">
          <h2 id="p-titulo-carta">Gestión de la Carta</h2>
          <button type="button" className="primario" onClick={() => agregar()}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />
            Agregar plato
          </button>
        </div>

        {platos.length > 0 ? (
          <div className="lista-filas">
            {platos.map(p => (
              <FilaPlato
                key={p.id}
                plato={p}
                alternar={alternar}
                editar={editar}
                quitar={quitar}
              />
            ))}
          </div>
        ) : (
          <div className="p-vacio">
            <CookingPot size={30} strokeWidth={1.5} aria-hidden="true" />
            <p>Aún no hay platos en la carta.</p>
          </div>
        )}

        <div className="p-seccion-pie">
          <a className="p-ver" href="/menu">
            Ver toda la carta
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </section>

      <section className="tarjeta p-recientes" aria-labelledby="p-titulo-pedidos">
        <div className="p-seccion-cabeza">
          <h2 id="p-titulo-pedidos">Pedidos en tiempo real</h2>
          <a className="p-ver" href="/pedidos">
            Ver todos
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>

        {pedidos.length > 0 ? (
          <div className="p-pedidos-lista">
            <div className="p-pedidos-titulos" aria-hidden="true">
              <span># Pedido</span>
              <span>Mesa</span>
              <span>Total</span>
              <span>Estado</span>
              <span />
            </div>
            {pedidos.map(p => <FilaPedido key={p.id} pedido={p} />)}
          </div>
        ) : (
          <div className="p-vacio">
            <ReceiptText size={30} strokeWidth={1.5} aria-hidden="true" />
            <p>No hay pedidos por ahora.</p>
          </div>
        )}
      </section>
    </main>
  );
}
