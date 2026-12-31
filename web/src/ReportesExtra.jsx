import { useId, useState } from 'react';
import {
  AlertCircle,
  ArrowDownWideNarrow,
  ArrowUpRight,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock3,
  Info,
  Megaphone,
  Pencil,
  RefreshCw,
  Star,
  Target,
  Timer,
  TrendingUp,
  Utensils,
  X,
} from 'lucide-react';
import { conCocina, api, useConsulta, useAviso, pesos } from './comun.jsx';
import './reportes.css';

const CONSEJOS = {
  estrella: {
    titulo: 'Estrella',
    texto: 'Se vende mucho y deja buena ganancia por unidad.',
    icono: Star,
  },
  promover: {
    titulo: 'Promuévelo',
    texto: 'Deja buena ganancia, pero se vende poco. Recomiéndalo más.',
    icono: Megaphone,
  },
  revisar: {
    titulo: 'Revisa precio o costo',
    texto: 'Se vende mucho, pero deja poca ganancia por unidad.',
    icono: TrendingUp,
  },
  pensar: {
    titulo: 'Piensa si sigue en la carta',
    texto: 'Se vende poco y deja poca ganancia por unidad.',
    icono: Utensils,
  },
};

const ETAPAS = [
  ['cocina', 'Tiempo en cocina', 'Desde que llega hasta que está listo.'],
  ['espera', 'Espera', 'Desde que llega hasta que empiezan a prepararlo.'],
  ['preparacion', 'Preparación', 'Desde que empiezan hasta que está listo.'],
  ['entrega', 'Entrega', 'Desde que está listo hasta que lo entregan.'],
];

const numero = n => n.toLocaleString('es-CO');

const dinero = n => n == null
  ? 'Sin costo'
  : n < 0 ? `−${pesos(-n)}` : pesos(n);

const porcentaje = n => n == null
  ? '—'
  : `${n < 0 ? '−' : ''}${numero(Math.abs(n))} %`;

const tiempo = n => {
  if (n == null) return 'Sin datos';
  if (n < 60) return `${n} s`;
  return `${Math.round(n / 60)} min`;
};

const pedidos = n => `${numero(n)} ${n === 1 ? 'pedido' : 'pedidos'}`;

const hora = n => `${String(n).padStart(2, '0')}:00`;

function fechaPedido(valor) {
  if (!valor) return 'Sin fecha';
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return String(valor);
  return fecha.toLocaleString('es-CO', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function nombreMesa(mesa) {
  if (mesa == null || mesa === '') return 'Sin mesa';
  return /^\d+$/.test(String(mesa)) ? `Mesa ${mesa}` : String(mesa);
}

function maximo(filas, campo) {
  return filas.reduce(
    (mayor, fila) => Math.max(mayor, Math.abs(fila[campo] ?? 0)),
    0,
  );
}

function Barra({ valor, max, tono = 'oro' }) {
  const ancho = max > 0
    ? Math.min(100, Math.abs(valor ?? 0) / max * 100)
    : 0;

  return (
    <span className="rp-barra" aria-hidden="true">
      <span
        className={`rp-relleno rp-relleno-${valor < 0 ? 'rojo' : tono}`}
        style={{ width: `${ancho}%` }}
      />
    </span>
  );
}

function Encabezado({ icono: Icono, titulo, descripcion, id }) {
  return (
    <header className="rp-encabezado">
      <span className="rp-icono">
        <Icono size={22} strokeWidth={1.8} aria-hidden="true" />
      </span>
      <div>
        <h2 id={id}>{titulo}</h2>
        <p>{descripcion}</p>
      </div>
    </header>
  );
}

function EstadoConsulta({ datos, error, recargar, nombre }) {
  if (error) {
    return (
      <div className="rp-error" role="alert">
        <AlertCircle size={20} aria-hidden="true" />
        <div>
          <strong>No se pudo actualizar el reporte de {nombre}.</strong>
          <p>{error.message}</p>
          {datos && <p>Se muestran los últimos datos disponibles.</p>}
        </div>
        <button type="button" onClick={recargar}>
          <RefreshCw size={16} aria-hidden="true" />
          Reintentar
        </button>
      </div>
    );
  }

  if (datos) return null;

  return (
    <div className="rp-cargando" role="status">
      <span className="rp-giro" aria-hidden="true" />
      Cargando reporte de {nombre}…
    </div>
  );
}

function Vacio({ icono: Icono, titulo, children }) {
  return (
    <div className="rp-vacio">
      <Icono size={30} strokeWidth={1.6} aria-hidden="true" />
      <strong>{titulo}</strong>
      <p>{children}</p>
    </div>
  );
}

function Consejo({ plato }) {
  const consejo = CONSEJOS[plato.consejo];

  if (!consejo) {
    return (
      <div className="rp-consejo">
        <span className="rp-sin-consejo">
          {plato.costo == null && plato.cantidad > 0
            ? 'Falta registrar el costo'
            : plato.cantidad === 0
              ? 'Sin ventas'
              : 'Aún sin comparación'}
        </span>
      </div>
    );
  }

  const Icono = consejo.icono;

  return (
    <div className="rp-consejo">
      <span className={`rp-etiqueta rp-${plato.consejo}`}>
        <Icono size={14} strokeWidth={2} aria-hidden="true" />
        {consejo.titulo}
      </span>
      <small>{consejo.texto}</small>
    </div>
  );
}

function Celda({ titulo, children, clase = '' }) {
  return (
    <td className={clase}>
      <span className="rp-etiqueta-movil" aria-hidden="true">{titulo}</span>
      {children}
    </td>
  );
}

function TablaPlatos({ filas, orden, escala }) {
  const porCantidad = orden === 'cantidad';

  return (
    <table className="rp-tabla rp-tabla-platos">
      <caption className="rp-lector">
        Platos ordenados de mayor a menor por {porCantidad ? 'cantidad vendida' : 'ganancia total'}.
      </caption>
      <thead>
        <tr>
          <th scope="col">Plato</th>
          <th scope="col" aria-sort={porCantidad ? 'descending' : undefined}>
            Cantidad
          </th>
          <th scope="col">Ventas</th>
          <th scope="col">Costo</th>
          <th scope="col" aria-sort={!porCantidad ? 'descending' : undefined}>
            Ganancia
          </th>
          <th scope="col">Margen</th>
          <th scope="col">Consejo</th>
        </tr>
      </thead>
      <tbody>
        {filas.map(p => (
          <tr key={p.plato_id}>
            <th scope="row">
              <span className="rp-nombre">{p.nombre}</span>
              {p.categoria && <small>{p.categoria}</small>}
            </th>
            <Celda titulo="Cantidad">
              <div className="rp-valor">
                <span className={porCantidad ? 'rp-destacado' : ''}>
                  {numero(p.cantidad)}
                </span>
                {porCantidad && <Barra valor={p.cantidad} max={escala} />}
              </div>
            </Celda>
            <Celda titulo="Ventas">
              <span>{dinero(p.ventas)}</span>
            </Celda>
            <Celda titulo="Costo">
              <span className={p.costo == null ? 'rp-pendiente' : ''}>
                {dinero(p.costo)}
              </span>
            </Celda>
            <Celda titulo="Ganancia">
              <div className="rp-valor">
                {p.ganancia == null ? (
                  <span className="rp-pendiente">Sin calcular</span>
                ) : (
                  <>
                    <strong className={p.ganancia < 0 ? 'rp-negativo' : 'rp-positivo'}>
                      {dinero(p.ganancia)}
                    </strong>
                    {!porCantidad && (
                      <Barra valor={p.ganancia} max={escala} tono="verde" />
                    )}
                  </>
                )}
              </div>
            </Celda>
            <Celda titulo="Margen">
              <span className={p.margen < 0 ? 'rp-negativo' : ''}>
                {p.margen == null
                  ? <span aria-label="Sin calcular">—</span>
                  : porcentaje(p.margen)}
              </span>
            </Celda>
            <Celda titulo="Consejo" clase="rp-celda-consejo">
              <Consejo plato={p} />
            </Celda>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Platos({ consulta }) {
  const [datos, recargar, error] = useConsulta(
    `/api/admin/reporte-platos?${consulta}`,
    true,
  );
  const [orden, setOrden] = useState('cantidad');
  const [todos, setTodos] = useState(false);
  const tituloId = useId();
  const tablaId = useId();

  const platos = datos?.platos ?? [];

  const ordenados = [...platos].sort((a, b) => {
    const primero = a[orden];
    const segundo = b[orden];

    if (primero == null && segundo != null) return 1;
    if (primero != null && segundo == null) return -1;

    return (segundo ?? 0) - (primero ?? 0)
      || b.cantidad - a.cantidad
      || a.nombre.localeCompare(b.nombre, 'es');
  });

  const visibles = todos ? ordenados : ordenados.slice(0, 10);
  const escala = maximo(platos, orden);
  const conVentas = platos.some(p => p.cantidad > 0);
  const comparables = platos.filter(p => p.cantidad > 0 && p.costo != null).length;

  function cambiarOrden(nuevo) {
    if (nuevo === orden) return;
    setOrden(nuevo);
    setTodos(false);
  }

  return (
    <section className="rp-seccion" aria-labelledby={tituloId}>
      <Encabezado
        id={tituloId}
        icono={Utensils}
        titulo="Platos: qué se vende y qué deja ganancia"
        descripcion="Solo cuentas cobradas, sin propinas ni pedidos anulados."
      />

      <EstadoConsulta
        datos={datos}
        error={error}
        recargar={recargar}
        nombre="platos"
      />

      {datos && (
        <>
          {datos.sin_costo > 0 && (
            <div className="rp-alerta">
              <AlertCircle size={20} aria-hidden="true" />
              <div>
                <strong>
                  {datos.sin_costo === 1
                    ? 'Falta el costo de 1 plato.'
                    : `Falta el costo de ${numero(datos.sin_costo)} platos.`}
                </strong>
                <p>
                  Sin ese dato no podemos calcular su ganancia ni su margen.
                </p>
              </div>
              <a href="/menu">
                Poner costos en Menú
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </div>
          )}

          {!platos.length ? (
            <Vacio icono={Utensils} titulo="No hay platos para mostrar">
              Cuando tengas platos en la carta, aquí podrás comparar sus ventas y ganancias.
            </Vacio>
          ) : (
            <>
              {!conVentas && (
                <div className="rp-informacion">
                  <Info size={18} aria-hidden="true" />
                  <p>
                    No hay ventas cobradas en este periodo. Los platos activos aparecen con cero ventas.
                  </p>
                </div>
              )}

              <div className="rp-herramientas">
                <div className="rp-orden" role="group" aria-label="Ordenar platos">
                  <button
                    type="button"
                    aria-pressed={orden === 'cantidad'}
                    onClick={() => cambiarOrden('cantidad')}
                  >
                    <ArrowDownWideNarrow size={17} aria-hidden="true" />
                    Más vendidos
                  </button>
                  <button
                    type="button"
                    aria-pressed={orden === 'ganancia'}
                    onClick={() => cambiarOrden('ganancia')}
                  >
                    <TrendingUp size={17} aria-hidden="true" />
                    Más ganancia
                  </button>
                </div>
                <p className="rp-contador" role="status">
                  {numero(visibles.length)} de {numero(platos.length)} platos
                </p>
              </div>

              <div className="rp-explicacion">
                <p>
                  {orden === 'cantidad'
                    ? 'Las barras muestran cuántas unidades se vendieron.'
                    : 'Las barras muestran la ganancia total. Los valores con signo menos son pérdidas.'}
                </p>
                <p>Ganancia = ventas menos costo. El margen indica qué porcentaje de la venta queda como ganancia.</p>
              </div>

              <div id={tablaId}>
                <TablaPlatos filas={visibles} orden={orden} escala={escala} />
              </div>

              {platos.length > 10 && (
                <div className="rp-ver-mas">
                  <button
                    type="button"
                    aria-expanded={todos}
                    aria-controls={tablaId}
                    onClick={() => setTodos(actual => !actual)}
                  >
                    {todos ? (
                      <>Ver solo 10 <ChevronUp size={17} aria-hidden="true" /></>
                    ) : (
                      <>Ver todos ({numero(platos.length)}) <ChevronDown size={17} aria-hidden="true" /></>
                    )}
                  </button>
                </div>
              )}

              <div className="rp-pie">
                <Info size={17} aria-hidden="true" />
                <p>
                  {comparables < 4
                    ? `Para dar consejos necesitamos al menos 4 platos vendidos con costo registrado. En este periodo hay ${numero(comparables)}.`
                    : 'Los consejos comparan la cantidad vendida y la ganancia por unidad con las de los demás platos vendidos que tienen costo registrado.'}
                </p>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}

function EditorMeta({ meta, recargar, avisar }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(String(meta));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const campoId = useId();
  const ayudaId = useId();
  const errorId = useId();

  function abrir() {
    setValor(String(meta));
    setError('');
    setEditando(true);
  }

  function cancelar() {
    setError('');
    setEditando(false);
  }

  async function guardar(evento) {
    evento.preventDefault();
    if (guardando) return;

    const minutos = Number(valor);

    if (!Number.isInteger(minutos) || minutos < 1 || minutos > 180) {
      setError('Escribe un número entero entre 1 y 180.');
      return;
    }

    if (minutos === meta) {
      cancelar();
      return;
    }

    setGuardando(true);
    setError('');

    try {
      await api('/api/admin/meta-cocina', { minutos });
      await recargar();
      setEditando(false);
      avisar(`Meta de cocina guardada: ${minutos} min.`);
    } catch (e) {
      setError(e.message || 'No se pudo guardar la meta.');
    } finally {
      setGuardando(false);
    }
  }

  if (!editando) {
    return (
      <div className="rp-meta">
        <Target size={19} aria-hidden="true" />
        <div>
          <span>Meta de cocina</span>
          <strong>{meta} min</strong>
        </div>
        <button type="button" onClick={abrir}>
          <Pencil size={15} aria-hidden="true" />
          Editar meta
        </button>
      </div>
    );
  }

  return (
    <form className="rp-editor" onSubmit={guardar} noValidate>
      <div className="rp-campo">
        <label htmlFor={campoId}>Meta de cocina en minutos</label>
        <input
          id={campoId}
          type="number"
          inputMode="numeric"
          min="1"
          max="180"
          step="1"
          required
          autoFocus
          disabled={guardando}
          value={valor}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${ayudaId} ${errorId}` : ayudaId}
          onChange={e => {
            setValor(e.target.value);
            setError('');
          }}
          onKeyDown={e => {
            if (e.key === 'Escape' && !guardando) cancelar();
          }}
        />
      </div>
      <div className="rp-acciones">
        <button type="submit" className="rp-principal" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar meta'}
        </button>
        <button type="button" disabled={guardando} onClick={cancelar}>
          <X size={16} aria-hidden="true" />
          Cancelar
        </button>
      </div>
      <p id={ayudaId}>
        Entre 1 y 180 minutos. La meta se usa para comparar los tiempos de cocina.
      </p>
      {error && <p id={errorId} className="rp-negativo" role="alert">{error}</p>}
    </form>
  );
}

function Promedios({ prom, meta }) {
  return (
    <div className="rp-promedios">
      {ETAPAS.map(([campo, titulo, descripcion]) => {
        const valor = prom[campo];
        const principal = campo === 'cocina';
        const supera = principal && valor != null && valor > meta * 60;

        return (
          <div
            key={campo}
            className={`rp-dato${principal ? ' rp-dato-principal' : ''}`}
          >
            <h3>{titulo}</h3>
            <strong className={
              valor == null ? 'rp-sin-dato' : supera ? 'rp-negativo' : ''
            }>
              {tiempo(valor)}
            </strong>
            <p>{descripcion}</p>
          </div>
        );
      })}
    </div>
  );
}

function Cumplimiento({ datos }) {
  const total = datos.a_tiempo + datos.demorados_total;
  const proporcion = total ? datos.a_tiempo / total * 100 : 0;

  return (
    <div className="rp-cumplimiento">
      <div className="rp-titulo-fila">
        <h3>Cumplimiento de la meta</h3>
        {total > 0 && (
          <strong className="rp-positivo">
            {porcentaje(Math.round(proporcion))} a tiempo
          </strong>
        )}
      </div>

      <p>Un pedido está a tiempo si queda listo en {datos.meta_min} min o menos desde que llega.</p>

      {total > 0 ? (
        <>
          <div className="rp-proporcion" aria-hidden="true">
            <span style={{ width: `${proporcion}%` }} />
            <span style={{ width: `${100 - proporcion}%` }} />
          </div>
          <div className="rp-leyenda">
            <div>
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>A tiempo</span>
              <strong>{numero(datos.a_tiempo)}</strong>
            </div>
            <div>
              <Clock3 size={18} aria-hidden="true" />
              <span>Demorados</span>
              <strong>{numero(datos.demorados_total)}</strong>
            </div>
          </div>
        </>
      ) : (
        <p className="rp-sin-registros">Aún no hay pedidos con tiempo de cocina completo.</p>
      )}
    </div>
  );
}

function PorHora({ filas, meta }) {
  const horas = [...filas]
    .filter(f => f.pedidos > 0 && f.cocina != null)
    .sort((a, b) => a.hora - b.hora);

  const escala = maximo(horas, 'cocina');

  return (
    <div className="rp-bloque">
      <h3>Tiempo de cocina por hora</h3>
      <p>Promedio de los pedidos que llegaron en cada hora del día.</p>

      {horas.length ? (
        <ul className="rp-horas">
          {horas.map(f => {
            const demora = f.cocina > meta * 60;
            return (
              <li key={f.hora}>
                <div className="rp-hora">
                  <strong>{hora(f.hora)}</strong>
                  <small>{pedidos(f.pedidos)}</small>
                </div>
                <Barra
                  valor={f.cocina}
                  max={escala}
                  tono={demora ? 'rojo' : 'verde'}
                />
                <div className="rp-tiempo-hora">
                  <strong className={demora ? 'rp-negativo' : ''}>
                    {tiempo(f.cocina)}
                  </strong>
                  <small>{demora ? 'Supera la meta' : 'En la meta'}</small>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rp-sin-registros">No hay tiempos registrados por hora en este periodo.</p>
      )}
    </div>
  );
}

function MasLentos({ filas, meta }) {
  return (
    <div className="rp-bloque">
      <h3>Pedidos que más tardaron</h3>
      <p>Hasta 10 pedidos demorados, del más lento al más rápido.</p>

      {filas.length ? (
        <ol className="rp-lentos">
          {filas.map(f => (
            <li key={f.id}>
              <div>
                <strong>{nombreMesa(f.mesa)}</strong>
                <small>Pedido #{f.id} · {fechaPedido(f.creado)}</small>
              </div>
              <div className="rp-duracion">
                <strong className={f.cocina > meta * 60 ? 'rp-negativo' : ''}>
                  {tiempo(f.cocina)}
                </strong>
                {f.cocina > meta * 60 && (
                  <small>{tiempo(f.cocina - meta * 60)} sobre la meta</small>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="rp-exito">
          <CheckCircle2 size={20} aria-hidden="true" />
          <p>No hay pedidos demorados en este periodo.</p>
        </div>
      )}
    </div>
  );
}

function TiemposPorPlato({ filas, meta }) {
  const [todos, setTodos] = useState(false);
  const listaId = useId();

  const ordenados = [...filas].sort((a, b) =>
    (b.cocina ?? -1) - (a.cocina ?? -1)
    || b.pedidos - a.pedidos
    || a.nombre.localeCompare(b.nombre, 'es'),
  );

  const visibles = todos ? ordenados : ordenados.slice(0, 10);
  const escala = maximo(ordenados, 'cocina');

  return (
    <div className="rp-bloque rp-por-plato">
      <h3>Tiempo de los pedidos por plato</h3>
      <div className="rp-informacion">
        <Info size={18} aria-hidden="true" />
        <p>
          Es el tiempo promedio del <strong>pedido completo</strong> que incluye cada plato.
          Un pedido con varios platos cuenta para cada uno de ellos.
        </p>
      </div>

      {filas.length ? (
        <>
          <div id={listaId}>
            <table className="rp-tabla rp-tabla-tiempos">
              <caption className="rp-lector">
                Tiempo de cocina de los pedidos completos que incluyen cada plato.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Plato</th>
                  <th scope="col">Pedidos</th>
                  <th scope="col" aria-sort="descending">Promedio en cocina</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map(f => {
                  const demora = f.cocina != null && f.cocina > meta * 60;
                  return (
                    <tr key={f.plato_id}>
                      <th scope="row">{f.nombre}</th>
                      <Celda titulo="Pedidos">
                        <span>{numero(f.pedidos)}</span>
                      </Celda>
                      <Celda titulo="Promedio en cocina">
                        <div className="rp-tiempo-plato">
                          {f.cocina != null && (
                            <Barra
                              valor={f.cocina}
                              max={escala}
                              tono={demora ? 'rojo' : 'verde'}
                            />
                          )}
                          <div>
                            <strong className={demora ? 'rp-negativo' : ''}>
                              {tiempo(f.cocina)}
                            </strong>
                            {demora && <small>Supera la meta</small>}
                          </div>
                        </div>
                      </Celda>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filas.length > 10 && (
            <div className="rp-ver-mas">
              <button
                type="button"
                aria-controls={listaId}
                aria-expanded={todos}
                onClick={() => setTodos(actual => !actual)}
              >
                {todos ? (
                  <>Ver solo 10 <ChevronUp size={17} aria-hidden="true" /></>
                ) : (
                  <>Ver todos ({numero(filas.length)}) <ChevronDown size={17} aria-hidden="true" /></>
                )}
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="rp-sin-registros">No hay tiempos de pedidos por plato en este periodo.</p>
      )}
    </div>
  );
}

function Cocina({ consulta }) {
  const [datos, recargar, error] = useConsulta(
    `/api/admin/reporte-cocina?${consulta}`,
    true,
  );
  const [aviso, avisar] = useAviso();
  const tituloId = useId();

  const hayTiempos = datos && (
    Object.values(datos.prom).some(valor => valor != null)
    || datos.a_tiempo + datos.demorados_total > 0
    || datos.por_hora.length > 0
    || datos.por_plato.length > 0
    || datos.demorados.length > 0
  );

  return (
    <section className="rp-seccion" aria-labelledby={tituloId}>
      <div className="rp-cabecera-cocina">
        <Encabezado
          id={tituloId}
          icono={ChefHat}
          titulo="Tiempos de cocina"
          descripcion="Desde que llega cada pedido hasta que se entrega."
        />
        {datos && (
          <EditorMeta
            meta={datos.meta_min}
            recargar={recargar}
            avisar={avisar}
          />
        )}
      </div>

      {aviso}

      <EstadoConsulta
        datos={datos}
        error={error}
        recargar={recargar}
        nombre="cocina"
      />

      {datos && (
        hayTiempos ? (
          <>
            <div className="rp-titulo-fila">
              <h3>Promedios del periodo</h3>
              <span className="rp-contador">{pedidos(datos.pedidos)}</span>
            </div>

            <Promedios prom={datos.prom} meta={datos.meta_min} />

            <div className="rp-pie">
              <Info size={17} aria-hidden="true" />
              <p>
                Cada promedio usa solo los pedidos con las horas necesarias registradas.
                El tiempo en cocina incluye la espera y la preparación.
              </p>
            </div>

            <Cumplimiento datos={datos} />

            <div className="rp-columnas">
              <PorHora filas={datos.por_hora} meta={datos.meta_min} />
              <MasLentos filas={datos.demorados} meta={datos.meta_min} />
            </div>

            <TiemposPorPlato filas={datos.por_plato} meta={datos.meta_min} />
          </>
        ) : (
          <Vacio icono={Timer} titulo="Todavía no hay tiempos registrados en este periodo">
            La medición empieza cuando se activa esta función. Los pedidos anteriores
            no tienen estos datos. Para medir los tiempos, cocina debe tocar{' '}
            <strong>Empezar</strong> al iniciar cada pedido y{' '}
            <strong>Marcar listo</strong> cuando termine.
          </Vacio>
        )
      )}
    </section>
  );
}

export default function ReportesExtra({ desde, hasta }) {
  const consulta = new URLSearchParams({ desde, hasta }).toString();

  return (
    <div className="rp-reportes">
      <Platos key={`platos-${consulta}`} consulta={consulta} />
      {conCocina() && <Cocina key={`cocina-${consulta}`} consulta={consulta} />}
    </div>
  );
}
