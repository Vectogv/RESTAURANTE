import { useEffect, useRef, useState } from 'react';
import { usePaginas } from './Paginas.jsx';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileImage,
  FolderOpen,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Repeat2,
  Trash2,
  Wallet,
  X
} from 'lucide-react';
import {
  api,
  CAMPO_PESOS,
  Dialogo,
  pesos,
  useAviso,
  useConsulta
} from './comun.jsx';
import './flujo.css';
import './negocio.css';

const CATEGORIAS = {
  energia: 'Energía',
  agua: 'Agua',
  gas: 'Gas',
  arriendo: 'Arriendo',
  internet: 'Internet',
  nomina: 'Nómina',
  impuestos: 'Impuestos',
  otros: 'Otros'
};

const dos = n => String(n).padStart(2, '0');

const fechaLocal = (d = new Date()) =>
  `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

const mesLocal = () => fechaLocal().slice(0, 7);

const dinero = n =>
  n == null ? '–' : `${n < 0 ? '−' : ''}${pesos(Math.abs(n))}`;

const fechaCorta = fecha => {
  if (!fecha) return '–';
  const [a, m, d] = fecha.split('-');
  return `${d}/${m}/${a}`;
};

function moverMes(mes, pasos) {
  const [a, m] = mes.split('-').map(Number);
  return fechaLocal(new Date(a, m - 1 + pasos, 1, 12)).slice(0, 7);
}

function nombreMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  const texto = new Date(a, m - 1, 1, 12).toLocaleDateString('es-CO', {
    month: 'long',
    year: 'numeric'
  });

  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export async function reducirFactura(archivo) {
  if (!archivo || (archivo.type && !archivo.type.startsWith('image/'))) {
    throw new Error('Elige una imagen de la factura.');
  }

  const origen = URL.createObjectURL(archivo);

  try {
    const imagen = new Image();

    await new Promise((resolver, rechazar) => {
      imagen.onload = resolver;
      imagen.onerror = () =>
        rechazar(new Error('No se pudo leer la foto. Prueba con otra imagen.'));
      imagen.src = origen;
    });

    const ancho = imagen.naturalWidth;
    const alto = imagen.naturalHeight;

    if (!ancho || !alto) {
      throw new Error('La foto está vacía. Elige otra imagen.');
    }

    const escala = Math.min(1, 1600 / Math.max(ancho, alto));
    const canvas = document.createElement('canvas');

    canvas.width = Math.max(1, Math.round(ancho * escala));
    canvas.height = Math.max(1, Math.round(alto * escala));

    const contexto = canvas.getContext('2d');

    if (!contexto) {
      throw new Error('No se pudo preparar la foto. Intenta de nuevo.');
    }

    contexto.fillStyle = '#fff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.imageSmoothingEnabled = true;
    contexto.imageSmoothingQuality = 'high';
    contexto.drawImage(imagen, 0, 0, canvas.width, canvas.height);

    const foto = await new Promise((resolver, rechazar) => {
      canvas.toBlob(
        blob => {
          if (blob && blob.type === 'image/jpeg') resolver(blob);
          else rechazar(new Error('No se pudo guardar la imagen como foto.'));
        },
        'image/jpeg',
        0.86
      );
    });

    return foto;
  } finally {
    URL.revokeObjectURL(origen);
  }
}

function ResumenGastos({ datos }) {
  const tarjetas = [
    {
      titulo: 'Total del mes',
      valor: datos.total,
      icono: Wallet,
      color: 'dorado',
      clase: 'ng-ventas',
      ayuda: 'Gastos con valor confirmado'
    },
    {
      titulo: 'Pagado',
      valor: datos.pagado,
      icono: CircleCheck,
      color: 'verde',
      clase: 'fc-caja',
      ayuda: 'Lo que ya pagaste'
    },
    {
      titulo: 'Pendiente',
      valor: datos.pendiente,
      icono: Clock3,
      color: 'azul',
      clase: '',
      ayuda: 'Lo que falta por pagar'
    }
  ];

  return (
    <section className="ng-tres" aria-label="Resumen de gastos">
      {tarjetas.map(({ titulo, valor, icono: Icono, color, clase, ayuda }) => (
        <article key={titulo} className={`fc-panel ng-indicador ${clase}`}>
          <div className="fc-medio-titulo">
            <span className={`fc-icono fc-icono-${color}`}>
              <Icono size={23} aria-hidden="true" />
            </span>
            <div>
              <h2>{titulo}</h2>
              <p>{ayuda}</p>
            </div>
          </div>
          <strong className="fc-cantidad">{dinero(valor)}</strong>
        </article>
      ))}
    </section>
  );
}

function PorCategoria({ categorias, total }) {
  const filas = [...categorias].sort((a, b) => b.total - a.total);

  return (
    <section className="fc-panel ng-seccion">
      <div className="fc-seccion-titulo">
        <FolderOpen size={21} aria-hidden="true" />
        <h2>Gastos por categoría</h2>
      </div>

      {filas.length === 0 ? (
        <p className="ng-vacio">Todavía no hay gastos confirmados para este mes.</p>
      ) : (
        <ul className="ng-categorias">
          {filas.map(c => {
            const porcentaje = total > 0
              ? Math.min(100, Math.max(0, c.total / total * 100))
              : 0;

            return (
              <li key={c.categoria}>
                <div className="ng-fila">
                  <span>{CATEGORIAS[c.categoria] || c.categoria}</span>
                  <strong>{dinero(c.total)}</strong>
                </div>
                <div className="ng-pista" aria-hidden="true">
                  <span style={{ width: `${porcentaje}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function EstadoGasto({ gasto }) {
  const pendiente = gasto.por_confirmar;
  const Icono = pendiente ? CircleAlert : gasto.pagado ? CircleCheck : Clock3;
  const clase = pendiente ? 'fc-sobra' : gasto.pagado ? 'fc-cuadra' : 'ng-pendiente';

  return (
    <span className={`fc-resultado ${clase}`}>
      <Icono size={15} aria-hidden="true" />
      {pendiente ? 'Por confirmar' : gasto.pagado ? 'Pagado' : 'Pendiente'}
    </span>
  );
}

function ListaGastos({
  gastos,
  confirmar = false,
  ocupado,
  editar,
  verFoto,
  cambiarPago,
  quitar
}) {
  const [visibles, pie] = usePaginas(gastos, 10, gastos[0]?.mes);
  return (
    <section className={`fc-panel ng-seccion ${confirmar ? 'ng-confirmaciones' : ''}`}>
      <div className="fc-seccion-titulo">
        {confirmar ? (
          <CircleAlert size={21} aria-hidden="true" />
        ) : (
          <ReceiptText size={21} aria-hidden="true" />
        )}
        <h2>{confirmar ? 'Valores por confirmar' : 'Gastos del mes'}</h2>
        <span className="fc-contador">{gastos.length}</span>
      </div>

      {confirmar && (
        <p className="ng-ayuda-seccion">
          Estos gastos se repiten cada mes. Revisa el valor anterior y
          confírmalo para incluirlo en los totales.
        </p>
      )}

      {gastos.length === 0 ? (
        <p className="ng-vacio">No hay gastos confirmados en este mes.</p>
      ) : (
        <>
          <ul className="ng-lista-gastos">
            {(confirmar ? gastos : visibles).map(g => (
              <li key={g.id} className="ng-gasto">
                <div className="ng-gasto-info">
                  <div className="ng-gasto-titulo">
                    <h3>{g.descripcion}</h3>
                    <EstadoGasto gasto={g} />
                  </div>

                  <div className="ng-detalles">
                    <span>{CATEGORIAS[g.categoria] || g.categoria}</span>
                    <time dateTime={g.fecha}>{fechaCorta(g.fecha)}</time>
                    {g.mensual && (
                      <span className="ng-mensual">
                        <Repeat2 size={15} aria-hidden="true" />
                        Cada mes
                      </span>
                    )}
                  </div>
                </div>

                <div className="ng-gasto-valor">
                  {confirmar && <span>Valor anterior</span>}
                  <strong>{dinero(g.monto)}</strong>
                </div>

                <div className="ng-acciones">
                  {confirmar ? (
                    <button
                      type="button"
                      className="ng-boton ng-primario"
                      onClick={() => editar(g)}
                      disabled={ocupado}
                    >
                      <Check size={18} aria-hidden="true" />
                      Confirmar valor
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ng-boton"
                      onClick={() => cambiarPago(g)}
                      disabled={ocupado}
                      aria-label={`${g.pagado ? 'Marcar pendiente' : 'Marcar pagado'}: ${g.descripcion}`}
                    >
                      {g.pagado ? (
                        <Clock3 size={17} aria-hidden="true" />
                      ) : (
                        <CircleCheck size={17} aria-hidden="true" />
                      )}
                      {g.pagado ? 'Marcar pendiente' : 'Marcar pagado'}
                    </button>
                  )}

                  {g.foto && (
                    <button
                      type="button"
                      className="ng-boton"
                      onClick={() => verFoto(g)}
                      disabled={ocupado}
                      aria-label={`Ver factura de ${g.descripcion}`}
                    >
                      <FileImage size={17} aria-hidden="true" />
                      Ver factura
                    </button>
                  )}

                  {!confirmar && (
                    <button
                      type="button"
                      className="ng-boton"
                      onClick={() => editar(g)}
                      disabled={ocupado}
                      aria-label={`Editar ${g.descripcion}`}
                    >
                      <Pencil size={17} aria-hidden="true" />
                      Editar
                    </button>
                  )}

                  <button
                    type="button"
                    className="ng-boton ng-quitar"
                    onClick={() => quitar(g)}
                    disabled={ocupado}
                    aria-label={`Quitar ${g.descripcion}`}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                    Quitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {!confirmar && pie}
        </>
      )}
    </section>
  );
}

function Ventana({ titulo, alCerrar, ocupado = false, children }) {
  const contenido = useRef(null);

  useEffect(() => {
    const dialogo = contenido.current?.closest('dialog');
    if (!dialogo) return;

    dialogo.setAttribute('aria-labelledby', 'ng-titulo-dialogo');

    const evitarCierre = e => {
      if (ocupado) e.preventDefault();
    };

    dialogo.addEventListener('cancel', evitarCierre);

    return () => dialogo.removeEventListener('cancel', evitarCierre);
  }, [ocupado]);

  const cerrar = () => {
    if (!ocupado) contenido.current?.closest('dialog')?.close();
  };

  return (
    <Dialogo alCerrar={alCerrar}>
      <div className="ng-ventana" ref={contenido}>
        <header className="ng-fila">
          <h2 id="ng-titulo-dialogo">{titulo}</h2>
          <button
            type="button"
            className="ng-boton ng-flecha"
            aria-label="Cerrar ventana"
            disabled={ocupado}
            onClick={cerrar}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {children(cerrar)}
      </div>
    </Dialogo>
  );
}

function Factura({ gasto, alCerrar }) {
  const [error, setError] = useState(false);
  const [cargando, setCargando] = useState(true);

  return (
    <Ventana titulo="Foto de la factura" alCerrar={alCerrar}>
      {cerrar => (
        <>
          <div className="ng-factura-datos">
            <strong>{gasto.descripcion}</strong>
            <span>{fechaCorta(gasto.fecha)} · {dinero(gasto.monto)}</span>
          </div>

          {cargando && <p className="fc-ayuda" role="status">Cargando la foto…</p>}

          {error ? (
            <p className="ng-error-texto" role="alert">
              No se pudo mostrar la factura. Revisa la conexión e intenta de nuevo.
            </p>
          ) : (
            <img
              className="ng-factura"
              src={gasto.foto}
              alt={`Factura de ${gasto.descripcion}`}
              onLoad={() => setCargando(false)}
              onError={() => {
                setCargando(false);
                setError(true);
              }}
            />
          )}

          <button type="button" className="ng-boton ng-primario" onClick={cerrar}>
            Volver
          </button>
        </>
      )}
    </Ventana>
  );
}

function ConfirmarQuitar({ gasto, alCerrar, alQuitar }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const quitar = async () => {
    if (ocupado) return;
    setOcupado(true);
    setError('');

    try {
      await api(`/api/admin/gasto/${gasto.id}/quitar`, {});
      await alQuitar();
    } catch (e) {
      setError(e.message);
      setOcupado(false);
    }
  };

  return (
    <Ventana titulo="¿Quitar este gasto?" alCerrar={alCerrar} ocupado={ocupado}>
      {cerrar => (
        <>
          <div className="ng-factura-datos">
            <strong>{gasto.descripcion}</strong>
            <span>{nombreMes(gasto.mes)} · {dinero(gasto.monto)}</span>
          </div>

          <p className="fc-ayuda">
            Se quitará este registro de los gastos del negocio. Esta acción
            no se puede deshacer.
          </p>

          {error && <p className="ng-error-texto" role="alert">{error}</p>}

          <div className="ng-acciones-dialogo">
            <button
              type="button"
              className="ng-boton"
              disabled={ocupado}
              onClick={cerrar}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="ng-boton ng-peligro"
              disabled={ocupado}
              onClick={quitar}
            >
              <Trash2 size={18} aria-hidden="true" />
              {ocupado ? 'Quitando…' : 'Sí, quitar'}
            </button>
          </div>
        </>
      )}
    </Ventana>
  );
}

function FormularioGasto({ gasto, mes, alCerrar, alGuardar }) {
  const [ocupado, setOcupado] = useState(false);
  const [preparando, setPreparando] = useState(false);
  const [foto, setFoto] = useState(null);
  const [vista, setVista] = useState('');
  const [error, setError] = useState('');
  const [errorFoto, setErrorFoto] = useState('');
  const [guardado, setGuardado] = useState(null);
  const camara = useRef(null);
  const archivo = useRef(null);
  const turnoFoto = useRef(0);
  const enviando = useRef(false);

  const confirmar = !!gasto?.por_confirmar;
  const titulo = confirmar
    ? 'Confirmar valor'
    : gasto
      ? 'Editar gasto'
      : 'Nuevo gasto';

  const fechaInicial = gasto?.fecha ||
    (mes === mesLocal() ? fechaLocal() : `${mes}-01`);

  useEffect(() => {
    if (!foto) {
      setVista('');
      return;
    }

    const url = URL.createObjectURL(foto);
    setVista(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);

  useEffect(() => () => {
    turnoFoto.current++;
  }, []);

  const elegirFoto = async e => {
    const imagen = e.target.files?.[0];
    e.target.value = '';

    if (!imagen) return;

    const turno = ++turnoFoto.current;
    setPreparando(true);
    setErrorFoto('');

    try {
      const resultado = await reducirFactura(imagen);
      if (turno === turnoFoto.current) setFoto(resultado);
    } catch (x) {
      if (turno === turnoFoto.current) {
        setErrorFoto(x.message || 'No se pudo preparar la foto.');
      }
    } finally {
      if (turno === turnoFoto.current) setPreparando(false);
    }
  };

  const guardar = async e => {
    e.preventDefault();

    if (enviando.current || preparando) return;

    let registro = guardado;

    if (!registro) {
      const f = new FormData(e.currentTarget);
      const descripcion = String(f.get('descripcion') || '').trim();
      const monto = Number(String(f.get('monto') || '').replace(/\D/g, ''));
      const mesGasto = String(f.get('mes') || '');
      const fecha = String(f.get('fecha') || '');

      if (!descripcion) {
        setError('Escribe una descripción del gasto.');
        return;
      }

      if (!Number.isSafeInteger(monto) || monto <= 0) {
        setError('Escribe un valor mayor que cero.');
        return;
      }

      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesGasto)) {
        setError('Elige el mes al que corresponde el gasto.');
        return;
      }

      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        setError('Elige una fecha válida.');
        return;
      }

      registro = {
        ...(gasto?.id != null ? { id: gasto.id } : {}),
        categoria: f.get('categoria'),
        descripcion,
        monto,
        fecha,
        mes: mesGasto,
        pagado: f.has('pagado'),
        mensual: f.has('mensual')
      };
    }

    enviando.current = true;
    setOcupado(true);
    setError('');
    setErrorFoto('');

    let persistido = guardado;

    try {
      if (!persistido) {
        const respuesta = await api('/api/admin/gasto', registro);
        persistido = { ...registro, id: respuesta.id };
        setGuardado(persistido);
      }

      if (foto) {
        await api(`/api/admin/gasto/${persistido.id}/foto`, foto);
      }

      await alGuardar(
        persistido.mes,
        confirmar ? 'Valor confirmado' : 'Gasto guardado'
      );
    } catch (x) {
      if (persistido) {
        setErrorFoto(
          `El gasto ya se guardó, pero la foto no se pudo subir. ${x.message}`
        );
      } else {
        setError(x.message);
      }
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  };

  const terminarSinFoto = () => {
    if (guardado && !ocupado) {
      alGuardar(guardado.mes, 'Gasto guardado sin la foto nueva');
    }
  };

  return (
    <Ventana
      titulo={titulo}
      ocupado={ocupado}
      alCerrar={guardado ? terminarSinFoto : alCerrar}
    >
      {cerrar => (
        <form className="fc-formulario ng-formulario" onSubmit={guardar}>
          {confirmar && !guardado && (
            <div className="fc-alerta">
              <CircleAlert size={19} aria-hidden="true" />
              <p>
                El valor anterior fue <strong>{dinero(gasto.monto)}</strong>.
                Revísalo antes de incluirlo en los gastos de este mes.
              </p>
            </div>
          )}

          <fieldset className="ng-cuerpo-form" disabled={ocupado || !!guardado}>
            <label>
              Categoría
              <select
                name="categoria"
                defaultValue={gasto?.categoria || ''}
                required
              >
                <option value="" disabled>Elige una categoría</option>
                {Object.entries(CATEGORIAS).map(([valor, nombre]) => (
                  <option key={valor} value={valor}>{nombre}</option>
                ))}
              </select>
            </label>

            <label>
              Descripción
              <input
                name="descripcion"
                defaultValue={gasto?.descripcion || ''}
                placeholder="Ej. Factura de energía del local"
                required
              />
            </label>

            <label>
              Valor (COP)
              <input
                {...CAMPO_PESOS}
                name="monto"
                defaultValue={
                  gasto?.monto != null
                    ? String(gasto.monto).replace(/\B(?=(\d{3})+$)/g, '.')
                    : ''
                }
                placeholder="0"
                required
              />
            </label>

            <div className="ng-fechas-form">
              <label>
                Fecha del gasto
                <input
                  type="date"
                  name="fecha"
                  defaultValue={fechaInicial}
                  required
                />
              </label>

              <label>
                Mes del gasto
                <input
                  type="month"
                  name="mes"
                  defaultValue={gasto?.mes || mes}
                  pattern="[0-9]{4}-(0[1-9]|1[0-2])"
                  placeholder="AAAA-MM"
                  required
                />
              </label>
            </div>

            <div className="ng-marcas">
              <label className="fc-marca">
                <input
                  type="checkbox"
                  name="pagado"
                  defaultChecked={!!gasto?.pagado}
                />
                <span>Ya está pagado</span>
              </label>

              <label className="fc-marca">
                <input
                  type="checkbox"
                  name="mensual"
                  defaultChecked={!!gasto?.mensual}
                />
                <span>Se repite cada mes</span>
              </label>
            </div>

            <p className="fc-ayuda">
              Si se repite, cada mes podrás confirmar el valor antes de
              sumarlo a los gastos.
            </p>
          </fieldset>

          <fieldset className="ng-foto-campo" disabled={ocupado || preparando}>
            <legend>Foto de la factura <span>(opcional)</span></legend>

            <input
              ref={camara}
              hidden
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Tomar foto de la factura"
              onChange={elegirFoto}
            />

            <input
              ref={archivo}
              hidden
              type="file"
              accept="image/*"
              aria-label="Elegir imagen de la factura"
              onChange={elegirFoto}
            />

            <div className="ng-acciones">
              <button
                type="button"
                className="ng-boton"
                onClick={() => camara.current?.click()}
              >
                <Camera size={18} aria-hidden="true" />
                Tomar foto
              </button>
              <button
                type="button"
                className="ng-boton"
                onClick={() => archivo.current?.click()}
              >
                <FileImage size={18} aria-hidden="true" />
                Elegir archivo
              </button>
            </div>

            {(vista || gasto?.foto) && (
              <div className="ng-previa">
                <img
                  src={vista || gasto.foto}
                  alt={vista ? 'Foto elegida para la factura' : 'Factura actual'}
                  onError={() => setErrorFoto('No se pudo mostrar la foto.')}
                />

                <div>
                  <strong>{vista ? 'Foto nueva' : 'Factura guardada'}</strong>
                  {vista && (
                    <button
                      type="button"
                      className="ng-boton"
                      onClick={() => {
                        setFoto(null);
                        setErrorFoto('');
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                      Descartar foto nueva
                    </button>
                  )}
                </div>
              </div>
            )}
          </fieldset>

          {preparando && (
            <p className="fc-ayuda" role="status">Preparando la foto…</p>
          )}

          {errorFoto && (
            <p className="ng-error-texto" role="alert">{errorFoto}</p>
          )}

          {error && <p className="ng-error-texto" role="alert">{error}</p>}

          <div className="ng-acciones-dialogo">
            <button
              type="button"
              className="ng-boton"
              disabled={ocupado}
              onClick={guardado ? terminarSinFoto : cerrar}
            >
              {guardado ? 'Terminar sin foto nueva' : 'Cancelar'}
            </button>

            <button
              type="submit"
              className="ng-boton ng-primario"
              disabled={ocupado || preparando || (!!guardado && !foto)}
            >
              <Check size={18} aria-hidden="true" />
              {ocupado
                ? 'Guardando…'
                : guardado
                  ? 'Reintentar foto'
                  : confirmar
                    ? 'Confirmar valor'
                    : 'Guardar gasto'}
            </button>
          </div>
        </form>
      )}
    </Ventana>
  );
}

function GastosMes({ mes, cambiarMes, avisar }) {
  const [d, recargar, error] = useConsulta(`/api/admin/gastos?mes=${mes}`, true);
  const [ventana, setVentana] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [errorAccion, setErrorAccion] = useState('');
  const enviando = useRef(false);

  const cerrar = () => setVentana(null);

  const abrir = (tipo, gasto = null) => {
    setErrorAccion('');
    setVentana({ tipo, gasto });
  };

  const cambiarPago = async gasto => {
    if (enviando.current || gasto.por_confirmar) return;

    enviando.current = true;
    setOcupado(true);
    setErrorAccion('');

    try {
      await api(`/api/admin/gasto/${gasto.id}/pagado`, {
        pagado: !gasto.pagado
      });

      await recargar();
      avisar(gasto.pagado ? 'Gasto marcado como pendiente' : 'Gasto marcado como pagado');
    } catch (e) {
      setErrorAccion(e.message);
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  };

  const alGuardar = async (destino, mensaje) => {
    cerrar();
    avisar(mensaje);

    if (destino !== mes) {
      cambiarMes(destino);
    } else {
      await recargar();
    }
  };

  const alQuitar = async () => {
    cerrar();
    avisar('Gasto quitado');
    await recargar();
  };

  const porConfirmar = d?.gastos.filter(g => g.por_confirmar) || [];
  const confirmados = d?.gastos.filter(g => !g.por_confirmar) || [];

  const acciones = {
    ocupado,
    editar: g => abrir('formulario', g),
    verFoto: g => abrir('foto', g),
    cambiarPago,
    quitar: g => abrir('quitar', g)
  };

  return (
    <>
      <div className="ng-barra">
        <nav className="ng-navegacion" aria-label="Cambiar mes">
          <button
            type="button"
            className="ng-boton ng-flecha"
            aria-label="Mes anterior"
            disabled={ocupado}
            onClick={() => cambiarMes(moverMes(mes, -1))}
          >
            <ChevronLeft size={21} aria-hidden="true" />
          </button>

          <strong aria-live="polite" aria-atomic="true">{nombreMes(mes)}</strong>

          <button
            type="button"
            className="ng-boton ng-flecha"
            aria-label="Mes siguiente"
            disabled={ocupado}
            onClick={() => cambiarMes(moverMes(mes, 1))}
          >
            <ChevronRight size={21} aria-hidden="true" />
          </button>
        </nav>

        <button
          type="button"
          className="ng-boton ng-primario"
          disabled={ocupado}
          onClick={() => abrir('formulario')}
        >
          <Plus size={20} aria-hidden="true" />
          Nuevo gasto
        </button>
      </div>

      {error && (
        <div className="ng-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <p>
            {error.message}
            {d && ' Se muestran los últimos datos disponibles.'}
          </p>
          <button
            type="button"
            className="ng-boton"
            disabled={ocupado}
            onClick={recargar}
          >
            <RefreshCw size={17} aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}

      {errorAccion && (
        <div className="ng-error" role="alert">
          <CircleAlert size={20} aria-hidden="true" />
          <p>{errorAccion}</p>
        </div>
      )}

      {!d && !error && (
        <div className="fc-panel ng-vacio" role="status">
          Cargando los gastos del mes…
        </div>
      )}

      {d && (
        <>
          <ResumenGastos datos={d} />

          {porConfirmar.length > 0 && (
            <ListaGastos gastos={porConfirmar} confirmar {...acciones} />
          )}

          {d.gastos.length === 0 ? (
            <section className="fc-panel ng-sin-gastos">
              <span className="fc-icono fc-icono-dorado">
                <ReceiptText size={25} aria-hidden="true" />
              </span>
              <h2>Sin gastos este mes</h2>
              <p className="fc-ayuda">
                Registra el primer gasto para ver cuánto has pagado y cuánto
                queda pendiente.
              </p>
              <button
                type="button"
                className="ng-boton ng-primario"
                disabled={ocupado}
                onClick={() => abrir('formulario')}
              >
                <Plus size={19} aria-hidden="true" />
                Registrar primer gasto
              </button>
            </section>
          ) : (
            <>
              <PorCategoria categorias={d.por_categoria} total={d.total} />
              <ListaGastos gastos={confirmados} {...acciones} />
            </>
          )}
        </>
      )}

      {ventana?.tipo === 'formulario' && (
        <FormularioGasto
          gasto={ventana.gasto}
          mes={mes}
          alCerrar={cerrar}
          alGuardar={alGuardar}
        />
      )}

      {ventana?.tipo === 'foto' && (
        <Factura gasto={ventana.gasto} alCerrar={cerrar} />
      )}

      {ventana?.tipo === 'quitar' && (
        <ConfirmarQuitar
          gasto={ventana.gasto}
          alCerrar={cerrar}
          alQuitar={alQuitar}
        />
      )}
    </>
  );
}

export default function Gastos() {
  const [mes, setMes] = useState(() => mesLocal());
  const [aviso, avisar] = useAviso();

  return (
    <main className="pila flujo ng-pagina">
      {aviso}

      <header className="fc-cabecera">
        <div>
          <h1>Gastos del negocio</h1>
          <p>Controla las facturas y los pagos del restaurante.</p>
        </div>
      </header>

      <div className="ng-info">
        <Wallet size={19} aria-hidden="true" />
        <p>Estos gastos no se descuentan de la caja de ningún cajero.</p>
      </div>

      <GastosMes key={mes} mes={mes} cambiarMes={setMes} avisar={avisar} />

      <p className="ng-nota">
        Información para el control interno de Mi Finquita. No reemplaza la
        contabilidad para la DIAN.
      </p>
    </main>
  );
}
