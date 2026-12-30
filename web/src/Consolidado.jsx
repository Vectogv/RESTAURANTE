import { useEffect, useState } from 'react';
import {
  Banknote,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CreditCard,
  History,
  Landmark,
  LockKeyholeOpen,
  RefreshCw,
  Users,
  Wallet
} from 'lucide-react';
import { pesos, useConsulta } from './comun.jsx';
import { BotonRetiro, Cancelados, PorRevisar } from './Control.jsx';
import './flujo.css';
import './negocio.css';

const PERIODOS = {
  dia: 'Día',
  semana: 'Semana',
  mes: 'Mes'
};

const dos = n => String(n).padStart(2, '0');

const fechaLocal = (d = new Date()) =>
  `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

const convertirFecha = fecha => {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(a, m - 1, d, 12);
};

const fechaCorta = fecha => {
  if (!fecha) return '–';
  const [a, m, d] = fecha.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};

const dinero = n =>
  n == null ? '–' : `${n < 0 ? '−' : ''}${pesos(Math.abs(n))}`;

function inicioPeriodo(fecha, periodo) {
  const d = convertirFecha(fecha);

  if (periodo === 'semana') {
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  }

  if (periodo === 'mes') d.setDate(1);

  return fechaLocal(d);
}

function moverPeriodo(fecha, periodo, pasos) {
  const d = convertirFecha(inicioPeriodo(fecha, periodo));

  if (periodo === 'mes') {
    d.setMonth(d.getMonth() + pasos, 1);
  } else {
    d.setDate(d.getDate() + pasos * (periodo === 'semana' ? 7 : 1));
  }

  return fechaLocal(d);
}

function nombrePeriodo(fecha, periodo, hoy) {
  const inicio = inicioPeriodo(fecha, periodo);
  const d = convertirFecha(inicio);

  if (periodo === 'dia') {
    if (fecha === hoy) return `Hoy · ${fechaCorta(fecha)}`;
    return fechaCorta(fecha);
  }

  if (periodo === 'mes') {
    const texto = d.toLocaleDateString('es-CO', {
      month: 'long',
      year: 'numeric'
    });

    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  d.setDate(d.getDate() + 6);
  const fin = fechaLocal(d);

  return `${fechaCorta(inicio)} al ${fechaCorta(fin > hoy ? hoy : fin)}`;
}

function Diferencia({ valor }) {
  if (valor == null) return <span className="fc-vacio">–</span>;

  const Icono = valor === 0 ? CircleCheck : CircleAlert;
  const clase = valor < 0 ? 'falta' : valor > 0 ? 'sobra' : 'cuadra';

  return (
    <span className={`fc-resultado fc-${clase}`}>
      <Icono size={15} aria-hidden="true" />
      <span>
        {valor === 0
          ? 'Cuadra'
          : `${valor > 0 ? 'Sobran' : 'Faltan'} ${dinero(Math.abs(valor))}`}
      </span>
    </span>
  );
}

/** Una caja que nadie contó no "cuadra": se dice cuánto quedó sin verificar. */
function Cuadre({ efectivo, banco, sinContar, noLlegaron = 0, rechazados = 0 }) {
  return (
    <>
      {(efectivo !== 0 || !sinContar) && <Diferencia valor={efectivo} />}
      {banco !== 0 && <span className="fc-campo-ayuda">En el banco: <Diferencia valor={banco} /></span>}
      {sinContar > 0 && <span className="fc-campo-ayuda">Sin contar: <strong>{dinero(sinContar)}</strong></span>}
      {noLlegaron > 0 && <span className="fc-campo-ayuda fc-negativo">No llegaron al banco: <strong>{dinero(noLlegaron)}</strong></span>}
      {rechazados > 0 && <span className="fc-campo-ayuda fc-negativo">Gastos rechazados: <strong>{dinero(rechazados)}</strong></span>}
    </>
  );
}

function FechaHora({ valor }) {
  if (!valor) return <span className="fc-vacio">–</span>;

  return (
    <time className="ng-fecha" dateTime={valor.replace(' ', 'T')}>
      <strong>{valor.slice(11, 16)}</strong>
      <span>{fechaCorta(valor)}</span>
    </time>
  );
}

function Comparacion({ esperado, contado, banco = false }) {
  return (
    <div className="fc-comparacion">
      <div>
        <span>{banco ? 'Registrado' : 'Esperado'}</span>
        <strong>{dinero(esperado)}</strong>
      </div>
      <div>
        <span>{banco ? 'Llegó al banco' : 'Contado'}</span>
        <strong>{dinero(contado)}</strong>
      </div>
      <div className="fc-comparacion-resultado">
        <span>Resultado</span>
        <Diferencia
          valor={
            esperado == null || contado == null
              ? null
              : contado - esperado
          }
        />
      </div>
    </div>
  );
}

function Seccion({ icono: Icono, titulo, cantidad, ayuda, children }) {
  return (
    <section className="fc-panel ng-seccion">
      <div className="fc-seccion-titulo">
        <Icono size={21} aria-hidden="true" />
        <h2>{titulo}</h2>
        <span className="fc-contador">{cantidad}</span>
      </div>

      {ayuda && <p className="ng-ayuda-seccion">{ayuda}</p>}

      {children}
    </section>
  );
}

function Resumen({ total: t }) {
  const cuenta = [
    ['Ventas', t.ventas],
    ['Costo de los platos', -t.costo_platos],
    ['Gastos de caja', -t.gastos_caja],
    ['Parte de los gastos fijos', -t.gastos_fijos]
  ];

  const medios = [
    {
      nombre: 'Efectivo',
      valor: t.efectivo,
      icono: Banknote,
      color: 'verde'
    },
    {
      nombre: 'Transferencias',
      valor: t.transferencias,
      icono: Landmark,
      color: 'azul'
    },
    {
      nombre: 'Tarjetas',
      valor: t.tarjetas,
      icono: CreditCard,
      color: 'violeta'
    }
  ].filter(m => m.nombre !== 'Tarjetas' || m.valor > 0);  // ya no se cobra con tarjeta: solo sale si hay cobros viejos

  return (
    <section className="fc-resumen" aria-label="Resumen del periodo">
      <div className="ng-resumen">
        <article className="fc-panel ng-principal ng-ventas">
          <div className="fc-medio-titulo">
            <span className="fc-icono fc-icono-dorado">
              <ChartNoAxesCombined size={25} aria-hidden="true" />
            </span>
            <div>
              <h2>Ventas del periodo</h2>
              <p>Todo lo vendido por los cajeros</p>
            </div>
          </div>

          <strong className="fc-total-ventas">{dinero(t.ventas)}</strong>

          <dl className="fc-desglose">
            {medios.map(({ nombre, valor }) => (
              <div key={nombre}>
                <dt>{nombre}</dt>
                <dd>{dinero(valor)}</dd>
              </div>
            ))}
            {t.propinas > 0 && (
              <div>
                <dt>Propinas</dt>
                <dd>{dinero(t.propinas)}</dd>
              </div>
            )}
          </dl>

          <p className="fc-aclaracion">
            {t.propinas > 0
              ? `Los medios de pago suman ${dinero(t.ventas + t.propinas)}: ventas + propinas. Las propinas están dentro del dinero recibido, pero no son venta ni ganancia. La base de las cajas tampoco cuenta como venta.`
              : 'La base de las cajas no cuenta como venta.'}
          </p>
        </article>

        <article
          className={`fc-panel ng-principal ${
            t.ganancia < 0 ? 'ng-perdida' : 'fc-caja'
          }`}
        >
          <div className="fc-medio-titulo">
            <span
              className={`fc-icono ${
                t.ganancia < 0 ? 'ng-icono-rojo' : 'fc-icono-verde'
              }`}
            >
              <Wallet size={24} aria-hidden="true" />
            </span>
            <div>
              <h2>Ganancia aproximada</h2>
              <p>{t.ganancia < 0 ? 'Hubo una pérdida' : 'Lo que queda de las ventas'}</p>
            </div>
          </div>

          <strong
            className={`fc-cantidad ${t.ganancia < 0 ? 'fc-negativo' : ''}`}
          >
            {dinero(t.ganancia)}
          </strong>

          <dl className="fc-desglose">
            {cuenta.map(([nombre, valor]) => (
              <div key={nombre}>
                <dt>{nombre}</dt>
                <dd className={valor < 0 ? 'fc-negativo' : ''}>
                  {dinero(valor)}
                </dd>
              </div>
            ))}
          </dl>

          <p className="fc-aclaracion">
            Los gastos fijos del mes se reparten entre sus días. Aquí se
            descuenta solo la parte que corresponde al periodo.
          </p>
        </article>
      </div>

      {t.platos_sin_costo > 0 && (
        <div className="fc-alerta" role="status">
          <CircleAlert size={20} aria-hidden="true" />
          <p>
            <strong>
              {t.platos_sin_costo === 1
                ? 'Se vendió 1 plato sin costo registrado.'
                : `Se vendieron ${t.platos_sin_costo} platos sin costo registrado.`}
            </strong>{' '}
            Falta descontar ese costo. La ganancia real puede ser menor.
          </p>
        </div>
      )}

      <div className="ng-tres">
        {medios.map(({ nombre, valor, icono: Icono, color }) => (
          <article className="fc-panel ng-indicador" key={nombre}>
            <div className="fc-medio-titulo">
              <span className={`fc-icono fc-icono-${color}`}>
                <Icono size={23} aria-hidden="true" />
              </span>
              <h2>{nombre}</h2>
            </div>
            <strong className="fc-cantidad">{dinero(valor)}</strong>
          </article>
        ))}
      </div>
    </section>
  );
}

function Cajeros({ cajeros, total }) {
  const hayPropinas = cajeros.some(c => c.cuentas > 0);  // también en cero: así se nota quién no las anota
  const hayTarjetas = cajeros.some(c => c.tarjetas > 0);
  return (
    <Seccion
      icono={Users}
      titulo="Ventas por cajero"
      cantidad={cajeros.length}
      ayuda="La diferencia suma lo que sobró y lo que faltó en los cierres de cada cajero. Las propinas están dentro del dinero recibido, pero no son venta."
    >
      {cajeros.length === 0 ? (
        <p className="ng-vacio">No hay ventas ni cierres de cajeros en este periodo.</p>
      ) : (
        <>
          <table className="ng-tabla ng-cajeros" aria-label="Ventas y diferencias por cajero">
            <thead>
              <tr>
                <th scope="col">Cajero</th>
                <th scope="col">Efectivo</th>
                <th scope="col">Transferencias</th>
                {hayTarjetas && <th scope="col">Tarjetas</th>}
                {hayPropinas && <th scope="col">Propinas</th>}
                <th scope="col">Ventas</th>
                <th scope="col">Diferencia al cerrar</th>
              </tr>
            </thead>
            <tbody>
              {cajeros.map(c => (
                <tr key={c.cajero_id ?? 'sin'}>
                  <td data-label="Cajero">
                    <div className="ng-persona">
                      <strong>{c.nombre || 'Sin nombre'}</strong>
                      <span>
                        {c.cierres === 1 ? '1 cierre' : `${c.cierres} cierres`}
                      </span>
                    </div>
                  </td>
                  <td data-label="Efectivo">{dinero(c.efectivo)}</td>
                  <td data-label="Transferencias">{dinero(c.transferencias)}</td>
                  {hayTarjetas && <td data-label="Tarjetas">{dinero(c.tarjetas)}</td>}
                  {hayPropinas && <td data-label="Propinas">{dinero(c.propinas)}<span className="fc-campo-ayuda">En {c.con_propina} de {c.cuentas} {c.cuentas === 1 ? 'cuenta' : 'cuentas'}</span></td>}
                  <td data-label="Ventas">
                    <strong className="ng-oro">{dinero(c.ventas)}</strong>
                  </td>
                  <td data-label="Diferencia al cerrar">
                    {c.cierres > 0 ? (
                      <Cuadre efectivo={c.diferencia} banco={c.diferencia_banco} sinContar={c.sin_contar} noLlegaron={c.no_llegaron} rechazados={c.rechazados} />
                    ) : (
                      <span className="fc-vacio">Sin cierres</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ng-pie-tabla">
            <strong>Diferencia de todos los cierres</strong>
            {cajeros.some(c => c.cierres > 0) ? (
              <span>
                <Cuadre efectivo={total.diferencia} banco={total.diferencia_banco} sinContar={total.sin_contar} />
              </span>
            ) : (
              <span className="fc-vacio">Sin cierres</span>
            )}
          </div>
        </>
      )}
    </Seccion>
  );
}

/** Lo que el dueño entregó contra lo que escribió el cajero. */
function BaseDistinta({ base, asignada }) {
  if (asignada == null || asignada === base) return null;
  return <span className="fc-campo-ayuda fc-negativo">Tú asignaste {dinero(asignada)}</span>;
}

function CajasAbiertas({ abiertas, recargar }) {
  return (
    <Seccion
      icono={LockKeyholeOpen}
      titulo="Cajas abiertas ahora"
      cantidad={abiertas.length}
      ayuda="Estas cajas siguen abiertas, aunque estés consultando otro periodo."
    >
      {abiertas.length === 0 ? (
        <p className="ng-vacio">En este momento no hay cajas abiertas.</p>
      ) : (
        <div className="ng-abiertas">
          {abiertas.map(c => (
            <article className="ng-caja-abierta" key={c.id}>
              <div className="ng-fila">
                <h3>{c.cajero || 'Sin nombre'}</h3>
                <span className="fc-estado fc-abierta">
                  <span className="fc-punto" aria-hidden="true" />
                  Abierta
                </span>
              </div>

              <p className="fc-ayuda">
                Desde las {c.abierto.slice(11, 16)} del {fechaCorta(c.abierto)}
              </p>

              <div className="ng-esperado">
                <span>Efectivo esperado</span>
                <strong>{dinero(c.esperado)}</strong>
              </div>

              <dl className="fc-desglose">
                <div>
                  <dt>Base inicial</dt>
                  <dd>{dinero(c.base)}<BaseDistinta base={c.base} asignada={c.base_asignada} /></dd>
                </div>
                <div>
                  <dt>Ventas del turno</dt>
                  <dd>{dinero(c.ventas)}</dd>
                </div>
                {c.propinas > 0 && (
                  <div>
                    <dt>Propinas (no son venta)</dt>
                    <dd>{dinero(c.propinas)}</dd>
                  </div>
                )}
                <div>
                  <dt>Transferencias</dt>
                  <dd>{dinero(c.transferencias)}</dd>
                </div>
                {c.retiros > 0 && (
                  <div>
                    <dt>Tus retiros</dt>
                    <dd>−{dinero(c.retiros)}</dd>
                  </div>
                )}
              </dl>
              <BotonRetiro caja={c} alGuardar={recargar} />
            </article>
          ))}
        </div>
      )}
    </Seccion>
  );
}

function Cierres({ cierres }) {
  return (
    <Seccion icono={History} titulo="Cierres del periodo" cantidad={cierres.length}>
      {cierres.length === 0 ? (
        <p className="ng-vacio">No se cerraron cajas en este periodo.</p>
      ) : (
        <table className="ng-tabla ng-cierres" aria-label="Detalle de los cierres">
          <thead>
            <tr>
              <th scope="col">Cajero y turno</th>
              <th scope="col">Efectivo en caja</th>
              <th scope="col">Transferencias al banco</th>
              <th scope="col">Total de ventas</th>
            </tr>
          </thead>
          <tbody>
            {cierres.map(c => (
              <tr key={c.id}>
                <td data-label="Cajero y turno">
                  <div className="ng-turno">
                    <strong>{c.cajero || 'Sin nombre'}</strong>
                    <div>
                      <span>Apertura</span>
                      <FechaHora valor={c.abierto} />
                    </div>
                    <div>
                      <span>Cierre</span>
                      <FechaHora valor={c.cerrado} />
                    </div>
                    <div>
                      <span>Base</span>
                      <strong>{dinero(c.base)}</strong>
                      <BaseDistinta base={c.base} asignada={c.base_asignada} />
                    </div>
                    {c.retiros > 0 && (
                      <div>
                        <span>Tus retiros</span>
                        <strong>{dinero(c.retiros)}</strong>
                      </div>
                    )}
                    {c.entrega_a && c.contado != null && (
                      <div>
                        <span>Entregó a {c.entrega_a}</span>
                        <strong>{dinero(c.contado - (c.queda || 0))}</strong>
                        {c.recibido != null && c.recibido !== c.contado - (c.queda || 0) && (
                          <span className="fc-campo-ayuda fc-negativo">Tú recibiste {dinero(c.recibido)}</span>
                        )}
                        {c.queda > 0 && <span className="fc-campo-ayuda">Quedaron {dinero(c.queda)} en la caja</span>}
                      </div>
                    )}
                    {c.mesas_sin_cobrar && (
                      <p className="ng-resuelto fc-negativo">Cerró con mesas sin cobrar: {c.mesas_sin_cobrar}</p>
                    )}
                    {c.resuelto_motivo && (
                      <p className="ng-resuelto">
                        <strong>Resuelto por el dueño</strong>
                        {c.contado == null && ' (caja cerrada sin contar)'}: {c.resuelto_motivo}
                      </p>
                    )}
                  </div>
                </td>
                <td data-label="Efectivo en caja">
                  <Comparacion esperado={c.esperado} contado={c.contado} />
                </td>
                <td data-label="Transferencias al banco">
                  <Comparacion
                    banco
                    esperado={c.transferencias}
                    contado={c.transf_contado}
                  />
                </td>
                <td data-label="Total de ventas">
                  <strong className="ng-oro">{dinero(c.total_ventas)}</strong>
                  {c.propinas > 0 && (
                    <span className="fc-campo-ayuda">
                      + {dinero(c.propinas)} de propinas dentro del dinero recibido (no son venta)
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Seccion>
  );
}

function Informe({ url }) {
  const [d, recargar, error] = useConsulta(url, true);

  if (!d && !error) {
    return (
      <div className="fc-panel ng-vacio" role="status">
        Cargando el consolidado…
      </div>
    );
  }

  return (
    <>
      {error && (
        <div className="ng-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <p>
            {error.message}
            {d && ' Se muestran los últimos datos disponibles.'}
          </p>
          <button type="button" className="ng-boton" onClick={recargar}>
            <RefreshCw size={17} aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}

      {d && (
        <>
          <p className="ng-rango">
            <CalendarDays size={17} aria-hidden="true" />
            {d.desde === d.hasta
              ? `Resultados del ${fechaCorta(d.desde)}`
              : `Resultados del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}`}
          </p>

          <Resumen total={d.total} />

          {d.total.ventas === 0 && (
            <p className="fc-panel ng-vacio">
              No se registraron ventas en este periodo.
            </p>
          )}

          <Cajeros cajeros={d.cajeros} total={d.total} />
          <CajasAbiertas abiertas={d.abiertas} recargar={recargar} />
          <Cancelados pedidos={d.cancelados} />
          <Cierres cierres={d.cierres} />
        </>
      )}
    </>
  );
}

export default function Consolidado() {
  const [hoy, setHoy] = useState(() => fechaLocal());
  const [periodo, setPeriodo] = useState('dia');
  const [seleccion, setSeleccion] = useState(null);

  useEffect(() => {
    const actualizar = () => setHoy(fechaLocal());
    const reloj = setInterval(actualizar, 30000);
    window.addEventListener('focus', actualizar);

    return () => {
      clearInterval(reloj);
      window.removeEventListener('focus', actualizar);
    };
  }, []);

  const fecha = seleccion && seleccion < hoy ? seleccion : hoy;
  const actual = inicioPeriodo(fecha, periodo) === inicioPeriodo(hoy, periodo);
  const url = `/api/admin/consolidado?periodo=${periodo}&fecha=${fecha}`;

  const mover = pasos => {
    const destino = moverPeriodo(fecha, periodo, pasos);

    if (destino > hoy) return;

    setSeleccion(
      inicioPeriodo(destino, periodo) === inicioPeriodo(hoy, periodo)
        ? null
        : destino
    );
  };

  return (
    <main className="pila flujo ng-pagina">
      <header className="fc-cabecera">
        <div>
          <h1>Consolidado</h1>
          <p>Revisa las ventas, la ganancia y las cajas del restaurante.</p>
        </div>
      </header>

      <div className="ng-barra">
        <div className="ng-periodos" role="group" aria-label="Periodo">
          {Object.entries(PERIODOS).map(([valor, nombre]) => (
            <button
              type="button"
              className="ng-boton"
              key={valor}
              aria-pressed={periodo === valor}
              onClick={() => setPeriodo(valor)}
            >
              {nombre}
            </button>
          ))}
        </div>

        <nav className="ng-navegacion" aria-label="Cambiar periodo">
          <button
            type="button"
            className="ng-boton ng-flecha"
            aria-label={`${PERIODOS[periodo]} anterior`}
            onClick={() => mover(-1)}
          >
            <ChevronLeft size={21} aria-hidden="true" />
          </button>

          <strong aria-live="polite" aria-atomic="true">
            {nombrePeriodo(fecha, periodo, hoy)}
          </strong>

          <button
            type="button"
            className="ng-boton ng-flecha"
            aria-label={`${PERIODOS[periodo]} siguiente`}
            onClick={() => mover(1)}
            disabled={actual}
          >
            <ChevronRight size={21} aria-hidden="true" />
          </button>
        </nav>
      </div>

      <PorRevisar />

      <Informe key={url} url={url} />

      <p className="ng-nota">
        Información para el control interno de Mi Finquita. La ganancia es
        aproximada y no reemplaza la contabilidad para la DIAN.
      </p>
    </main>
  );
}
