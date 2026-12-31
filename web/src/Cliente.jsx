import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Utensils,
  Wine,
  Leaf,
  ChefHat,
  ShoppingCart,
  Bell,
  Heart,
  Menu,
  ChevronLeft,
  ChevronDown,
  Info,
  Send,
  ConciergeBell,
  Plus,
  Minus,
  X,
  Check,
} from 'lucide-react';
import { api, useConsulta, useAviso, Dialogo, pesos, ESTADO, suave } from './comun.jsx';
import Marca, { Hoja } from './Marca.jsx';
import Portada from './Portada.jsx';
import '@fontsource-variable/playfair-display';
import '@fontsource-variable/inter';
import './cliente.css';

function crearClave() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function limite(plato) {
  if (!plato || !plato.disponible) return 0;
  return plato.stock == null ? 30 : Math.max(0, Math.min(30, plato.stock));
}

function fotoDe(plato) {
  return plato?.foto != null
    ? `/api/foto/${encodeURIComponent(plato.foto)}`
    : null;
}

function categoriaDe(plato) {
  return plato.categoria?.trim() || 'Otros';
}

function leerFavoritos(clave) {
  try {
    const guardados = JSON.parse(localStorage.getItem(clave) || '[]');
    return new Set(Array.isArray(guardados) ? guardados.map(String) : []);
  } catch {
    return new Set();
  }
}

/** Lo que queda en el celular por si la señal falla. Nunca se guardan los pedidos ni la cuenta de la mesa. */
function leer(caja, clave, horas) {
  try {
    const d = JSON.parse(caja().getItem(clave));
    return d && Date.now() - d.a < horas * 3600000 ? d : null;
  } catch {
    return null;
  }
}

function guardar(caja, clave, d) {
  try {
    if (d) caja().setItem(clave, JSON.stringify({ ...d, a: Date.now() }));
    else caja().removeItem(clave);
  } catch { /* sin espacio o navegación privada: solo se pierde la copia */ }
}

const enCelular = () => localStorage;
const enPestana = () => sessionStorage;

function movimiento() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 'instant'
    : 'smooth';
}

function Selector({ nombre, cantidad, maximo, cambiar, bloqueado = false }) {
  return (
    <div className="c-selector">
      <button
        type="button"
        aria-label={`Quitar una unidad de ${nombre}`}
        disabled={bloqueado || cantidad === 0}
        onClick={() => cambiar(cantidad - 1)}
      >
        <Minus size={19} aria-hidden="true" />
      </button>
      <span aria-live="polite" aria-atomic="true">{cantidad}</span>
      <button
        type="button"
        aria-label={`Agregar una unidad de ${nombre}`}
        disabled={bloqueado || cantidad >= maximo}
        onClick={() => cambiar(cantidad + 1)}
      >
        <Plus size={19} aria-hidden="true" />
      </button>
    </div>
  );
}

function InsigniaChef() {
  return (
    <span className="c-insignia" role="img" aria-label="Recomendación del chef">
      <ChefHat size={18} aria-hidden="true" />
    </span>
  );
}

function Cabecera({ negocio, mesa, activos, abrirMenu, abrirCuenta, botonMenu }) {
  return (
    <header className="c-cabecera">
      <div className="c-cabecera-interior">
        <button
          ref={botonMenu}
          type="button"
          className="c-icono"
          aria-label="Abrir menú"
          aria-haspopup="dialog"
          onClick={abrirMenu}
        >
          <Menu size={28} aria-hidden="true" />
        </button>

        <div className="c-identidad">
          <Marca negocio={negocio} compacta />
          <span className="c-mesa">{mesa}</span>
        </div>

        <button
          type="button"
          className="c-icono c-campana"
          aria-label={`Pedidos de la mesa, ${activos} ${
            activos === 1 ? 'pedido activo' : 'pedidos activos'
          }`}
          onClick={abrirCuenta}
        >
          <Bell size={26} aria-hidden="true" />
          {activos > 0 && <span className="c-globo">{activos}</span>}
        </button>
      </div>
    </header>
  );
}

function Panel({
  categorias,
  hayFavoritos,
  hayChef,
  hayEspeciales,
  abrir,
  abrirCuenta,
  cerrar,
}) {
  const cabecera = useRef(null);

  useEffect(() => {
    const dialogo = cabecera.current?.closest('dialog');
    dialogo?.setAttribute('aria-labelledby', 'c-titulo-menu');
  }, []);

  return (
    <Dialogo alCerrar={cerrar}>
      <div className="c-panel">
        <div className="c-fila c-panel-cabecera" ref={cabecera}>
          <h2 id="c-titulo-menu">Menú</h2>
          <button
            type="button"
            className="c-icono"
            aria-label="Cerrar menú"
            onClick={cerrar}
          >
            <X aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Secciones de la carta">
          <button type="button" onClick={() => abrir()}>
            <ConciergeBell aria-hidden="true" />
            Toda la carta
          </button>

          {categorias.map(nombre => (
            <button
              type="button"
              key={nombre}
              onClick={() => abrir(nombre)}
            >
              <Utensils aria-hidden="true" />
              {nombre}
            </button>
          ))}

          {hayEspeciales && (
            <button type="button" onClick={() => abrir(null, 'especial')}>
              <Leaf aria-hidden="true" />
              Especiales
            </button>
          )}

          {hayChef && (
            <button type="button" onClick={() => abrir(null, 'chef')}>
              <ChefHat aria-hidden="true" />
              Del chef
            </button>
          )}

          {hayFavoritos && (
            <button type="button" onClick={() => abrir(null, 'favoritos')}>
              <Heart aria-hidden="true" />
              Favoritos
            </button>
          )}

          <button type="button" onClick={abrirCuenta}>
            <Bell aria-hidden="true" />
            Pedidos de la mesa
          </button>
        </nav>
      </div>
    </Dialogo>
  );
}

function Categorias({ grupos, secciones }) {
  const categorias = Array.from(grupos.keys());
  const [activa, setActiva] = useState(categorias[0]);
  const botones = useRef(new Map());
  const firma = JSON.stringify(categorias);

  useEffect(() => {
    const nombres = JSON.parse(firma);
    let cuadro = 0;

    function actualizar() {
      cuadro = 0;
      let actual = nombres[0];

      for (const nombre of nombres) {
        const elemento = secciones.current.get(nombre);
        if (elemento && elemento.getBoundingClientRect().top <= 118) {
          actual = nombre;
        }
      }

      if (
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >=
          document.documentElement.scrollHeight - 2
      ) {
        actual = nombres[nombres.length - 1];
      }

      setActiva(actual);
    }

    function programar() {
      if (!cuadro) cuadro = requestAnimationFrame(actualizar);
    }

    actualizar();
    window.addEventListener('scroll', programar, { passive: true });
    window.addEventListener('resize', programar);

    return () => {
      window.removeEventListener('scroll', programar);
      window.removeEventListener('resize', programar);
      if (cuadro) cancelAnimationFrame(cuadro);
    };
  }, [firma, secciones]);

  useEffect(() => {
    const boton = botones.current.get(activa);
    if (!boton) return;

    const contenedor = boton.parentElement;
    const rect = boton.getBoundingClientRect();
    const borde = contenedor.getBoundingClientRect();

    if (rect.left < borde.left || rect.right > borde.right) {
      contenedor.scrollTo({
        left: contenedor.scrollLeft + rect.left - borde.left
          - (contenedor.clientWidth - rect.width) / 2,
        behavior: 'instant',
      });
    }
  }, [activa]);

  function ir(nombre) {
    setActiva(nombre);
    secciones.current.get(nombre)?.scrollIntoView({
      block: 'start',
      behavior: movimiento(),
    });
  }

  return (
    <nav className="c-categorias" aria-label="Categorías del menú">
      <div className="c-carrusel">
        {categorias.map(nombre => {
          const foto = fotoDe(grupos.get(nombre).find(plato => plato.foto != null));
          const Icono = nombre.toLocaleLowerCase('es').includes('bebida')
            ? Wine
            : Utensils;

          return (
            <button
              type="button"
              key={nombre}
              ref={elemento => {
                if (elemento) botones.current.set(nombre, elemento);
                else botones.current.delete(nombre);
              }}
              aria-current={activa === nombre ? 'true' : undefined}
              onClick={() => ir(nombre)}
            >
              <span className="c-categoria-foto">
                {foto ? (
                  <img src={foto} alt="" loading="lazy" decoding="sync" />
                ) : (
                  <Icono size={30} aria-hidden="true" />
                )}
              </span>
              <span>{nombre}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function Plato({ plato, cantidad, cambiar, abrir, registrar }) {
  const maximo = limite(plato);
  const agotado = maximo === 0;
  const foto = fotoDe(plato);

  return (
    <article
      className={`c-plato${foto ? ' c-con-foto' : ''}${
        agotado ? ' c-agotado' : ''
      }${cantidad > 0 ? ' c-seleccionado' : ''}`}
    >
      {foto && (
        <img
          className="c-plato-foto"
          src={foto}
          alt=""
          loading="lazy"
          decoding="sync"
        />
      )}

      <div className="c-plato-contenido">
        <div className="c-plato-titulo">
          <h3>
            <button
              ref={registrar}
              type="button"
              className="c-abrir-plato"
              onClick={abrir}
            >
              {plato.nombre}
            </button>
          </h3>
          {Boolean(plato.chef) && <InsigniaChef />}
        </div>

        {plato.descripcion && (
          <p className="c-descripcion">{plato.descripcion}</p>
        )}

        <div className="c-plato-pie">
          <span className="c-precio">{pesos(plato.precio)}</span>

          <div className="c-mando">
            {cantidad > 0 ? (
              <Selector
                nombre={plato.nombre}
                cantidad={cantidad}
                maximo={maximo}
                cambiar={cambiar}
              />
            ) : agotado ? (
              <span className="c-sin-stock">Agotado</span>
            ) : (
              <button
                type="button"
                className="c-sumar"
                aria-label={`Agregar ${plato.nombre}`}
                onClick={() => cambiar(1)}
              >
                <Plus size={21} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {cantidad > maximo && (
        <p className="c-problema" role="status">
          {agotado
            ? 'Quita este plato antes de enviar el pedido.'
            : `Solo quedan ${maximo}. Ajusta la cantidad.`}
        </p>
      )}
    </article>
  );
}

function Detalle({
  plato,
  linea,
  favorito,
  alternarFavorito,
  volver,
  guardar,
}) {
  const maximo = limite(plato);
  const [cantidad, setCantidad] = useState(
    () => linea?.cantidad ?? (maximo > 0 ? 1 : 0),
  );
  const [nota, setNota] = useState(() => linea?.nota ?? '');
  const foto = fotoDe(plato);
  const invalido = cantidad > maximo;
  const quitar = Boolean(linea) && cantidad === 0;

  if (!plato) {
    return (
      <main className="c-mensaje">
        <section className="c-superficie">
          <Hoja className="c-hoja-grande" />
          <h1>Este plato ya no está en la carta</h1>
          <p>Consulta las demás opciones disponibles.</p>
          <button type="button" className="c-dorado" onClick={volver}>
            <ChevronLeft aria-hidden="true" />
            Volver a la carta
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="c-detalle">
      <div className={`c-portada${foto ? '' : ' c-portada-vacia'}`}>
        {foto ? (
          <img src={foto} alt={plato.nombre} fetchPriority="high" />
        ) : (
          <Hoja className="c-hoja-grande" />
        )}

        <div className="c-detalle-controles">
          <button
            type="button"
            className="c-icono"
            aria-label="Volver a la carta"
            onClick={volver}
          >
            <ChevronLeft size={28} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`c-icono${favorito ? ' c-favorito' : ''}`}
            aria-pressed={favorito}
            aria-label={favorito ? 'Quitar de favoritos' : 'Agregar a favoritos'}
            onClick={alternarFavorito}
          >
            <Heart
              size={26}
              fill={favorito ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      <div className="c-detalle-contenido">
        <div className="c-detalle-titulo">
          <h1>{plato.nombre}</h1>
          {Boolean(plato.chef) && <InsigniaChef />}
        </div>

        {plato.descripcion && (
          <p className="c-detalle-descripcion">{plato.descripcion}</p>
        )}

        <div className="c-fila c-detalle-compra">
          <span className="c-precio">{pesos(plato.precio)}</span>
          <Selector
            nombre={plato.nombre}
            cantidad={cantidad}
            maximo={maximo}
            cambiar={setCantidad}
          />
        </div>

        {maximo === 0 ? (
          <p className="c-problema" role="status">
            Este plato está agotado.
            {linea && ' Puedes quitarlo de tu pedido.'}
          </p>
        ) : invalido ? (
          <p className="c-problema" role="status">
            Solo quedan {maximo}. Ajusta la cantidad.
          </p>
        ) : null}

        <details className="c-informacion">
          <summary>
            <Info size={20} aria-hidden="true" />
            <span>Alérgenos e información</span>
            <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <p>
            {plato.alergenos?.trim() ||
              'No hay alérgenos registrados para este plato. Pregunta al personal antes de pedir.'}
          </p>
        </details>

        <label className="c-nota">
          Nota para la cocina <span>(opcional)</span>
          <input
            type="text"
            aria-label={`Nota para ${plato.nombre}`}
            placeholder="Ej. Sin cebolla"
            maxLength={140}
            value={nota}
            onChange={evento => setNota(evento.target.value.slice(0, 140))}
          />
        </label>

        <button
          type="button"
          className="c-dorado c-detalle-agregar"
          disabled={invalido || (!linea && cantidad === 0)}
          onClick={() => guardar(plato, cantidad, nota)}
        >
          <ShoppingCart size={24} aria-hidden="true" />
          {quitar
            ? 'Quitar del pedido'
            : linea
              ? 'Actualizar pedido'
              : 'Agregar al pedido'}
        </button>
      </div>
    </main>
  );
}

function Cuenta({ cocina, pedidos, total, agregar, actualizando, negocio, mesa }) {
  const hayPedidos = pedidos.some(pedido => pedido.estado !== 'anulado');

  return (
    <main className="c-cuenta">
      <div className="c-cuenta-marca">
        <Marca negocio={negocio} compacta />
        <span className="c-mesa">{mesa}</span>
      </div>

      <div className="c-confirmacion">
        <span className="c-confirmacion-icono">
          {hayPedidos
            ? <Check size={30} aria-hidden="true" />
            : <Bell size={27} aria-hidden="true" />}
        </span>
        <div>
          <h1>{hayPedidos ? 'Pedido tomado' : 'Pedidos de la mesa'}</h1>
          <p>
            {hayPedidos
              ? 'Aquí puedes seguir los pedidos de tu mesa.'
              : 'Aún no hay pedidos activos en tu mesa.'}
          </p>
        </div>
      </div>

      {pedidos.map(pedido => (
        <article className="c-superficie c-pedido" key={pedido.id}>
          <div className="c-fila">
            <h2>Pedido #{pedido.id}</h2>
            <span className="c-estado" data-estado={pedido.estado}>
              {!cocina && pedido.estado !== 'anulado' ? 'Recibido' : ESTADO[pedido.estado] || pedido.estado}
            </span>
          </div>

          <ul>
            {pedido.items.map((item, indice) => (
              <li key={indice}>
                <div>
                  <strong>{item.cantidad} × </strong>
                  {item.nombre}
                  {item.nota && <p className="c-suave">{item.nota}</p>}
                </div>
                <span className="c-numero">
                  {pesos(item.precio * item.cantidad)}
                </span>
              </li>
            ))}
          </ul>

          <div className="c-fila c-subtotal">
            <span>
              {pedido.estado === 'anulado' ? 'Pedido anulado' : 'Subtotal'}
            </span>
            {pedido.estado === 'anulado' ? (
              <del className="c-numero c-suave">{pesos(pedido.total)}</del>
            ) : (
              <strong className="c-numero">{pesos(pedido.total)}</strong>
            )}
          </div>
        </article>
      ))}

      {actualizando && (
        <p className="c-suave" role="status">
          Actualizando los pedidos de tu mesa…
        </p>
      )}

      <section className="c-superficie c-cuenta-total">
        <div className="c-fila c-total">
          <span>Total de la cuenta</span>
          <strong className="c-numero" aria-live="polite">{pesos(total)}</strong>
        </div>
        <button type="button" className="c-dorado" onClick={agregar}>
          <Utensils size={21} aria-hidden="true" />
          Agregar algo más
        </button>
      </section>
    </main>
  );
}

function Revision({
  lineas,
  total,
  cambiarCantidad,
  cambiarNota,
  cerrar,
  enviar,
  enviando,
  error,
}) {
  const cabecera = useRef(null);
  const mensajeError = useRef(null);
  const hayProblemas = lineas.some(linea => linea.problema);

  useEffect(() => {
    const dialogo = cabecera.current?.closest('dialog');
    if (!dialogo) return;

    dialogo.setAttribute('aria-labelledby', 'c-titulo-revision');

    function alCancelar(evento) {
      if (enviando) evento.preventDefault();
    }

    dialogo.addEventListener('cancel', alCancelar);
    return () => dialogo.removeEventListener('cancel', alCancelar);
  }, [enviando]);

  useEffect(() => {
    if (error) {
      mensajeError.current?.scrollIntoView({
        block: 'nearest',
        behavior: movimiento(),
      });
    }
  }, [error]);

  return (
    <Dialogo alCerrar={cerrar}>
      <div className="c-revision">
        <div className="c-fila c-revision-cabecera" ref={cabecera}>
          <ShoppingCart size={26} aria-hidden="true" />
          <h2 id="c-titulo-revision">Resumen de pedido</h2>
          <button
            type="button"
            className="c-icono"
            disabled={enviando}
            onClick={cerrar}
            aria-label="Volver a la carta"
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>

        <div className="c-revision-items">
          {lineas.map(linea => (
            <article className="c-revision-item" key={linea.id}>
              <div className="c-fila">
                <h3>{linea.nombre}</h3>
                <strong className="c-numero">
                  {pesos(linea.precio * linea.cantidad)}
                </strong>
              </div>

              <div className="c-fila">
                <span className="c-suave c-numero">
                  {pesos(linea.precio)} c/u
                </span>
                <Selector
                  nombre={linea.nombre}
                  cantidad={linea.cantidad}
                  maximo={linea.maximo}
                  bloqueado={enviando}
                  cambiar={cantidad => cambiarCantidad(linea, cantidad)}
                />
              </div>

              {linea.problema && (
                <div>
                  <p className="c-problema">{linea.problema}</p>
                  <button
                    type="button"
                    className="c-corregir"
                    disabled={enviando}
                    onClick={() => cambiarCantidad(linea, linea.maximo)}
                  >
                    {linea.maximo === 0
                      ? 'Quitar del pedido'
                      : `Ajustar a ${linea.maximo}`}
                  </button>
                </div>
              )}

              <label className="c-nota">
                Nota para la cocina <span>(opcional)</span>
                <input
                  type="text"
                  aria-label={`Nota para ${linea.nombre}`}
                  placeholder="Ej. Sin cebolla"
                  maxLength={140}
                  value={linea.nota}
                  disabled={enviando}
                  onChange={evento => cambiarNota(linea.id, evento.target.value)}
                />
              </label>
            </article>
          ))}
        </div>

        <div className="c-revision-pie">
          {error && (
            <p className="c-error" role="alert" ref={mensajeError}>
              {error}
            </p>
          )}
          {hayProblemas && !error && (
            <p className="c-error" role="alert">
              Revisa los platos que cambiaron de disponibilidad.
            </p>
          )}

          <div className="c-fila c-total">
            <span>Total</span>
            <strong className="c-numero">{pesos(total)}</strong>
          </div>

          <button
            type="button"
            className="c-dorado"
            disabled={enviando || hayProblemas || lineas.length === 0}
            onClick={enviar}
          >
            <Send size={23} aria-hidden="true" />
            {enviando ? 'Enviando a la cocina…' : 'Enviar pedido'}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}

function Mesa({ token, volver }) {
  const url = `/api/mesa/${encodeURIComponent(token)}`;
  const [alDia, recargar, errorConsulta] = useConsulta(url, true);
  useEffect(() => {  // le avisa al mesero y a la caja que en esta mesa abrieron la carta; no dice qué miran
    if (volver) return;
    const abierta = () => { if (!document.hidden) api(url + '/abierta', {}).catch(() => {}); };
    abierta();
    document.addEventListener('visibilitychange', abierta); window.addEventListener('online', abierta);
    return () => { document.removeEventListener('visibilitychange', abierta); window.removeEventListener('online', abierta); };
  }, [url, volver]);
  const claveCarta = `carta:copia:${token}`;
  const claveCarrito = `carta:carrito:${token}`;
  const [copia] = useState(() => leer(enCelular, claveCarta, 72));
  const [previo] = useState(() => volver ? null : leer(enPestana, claveCarrito, 1));
  const datos = alDia ?? copia;
  const [lento, setLento] = useState(false);
  const [aviso, avisar] = useAviso();
  const [ruta, setRuta] = useState(null);
  const [carrito, setCarrito] = useState(previo?.carrito ?? []);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  const [confirmado, setConfirmado] = useState(null);

  const clave = useRef(previo?.clave ?? null);
  const bloqueo = useRef(false);
  const llego = useRef(false);
  const dudoso = useRef(previo?.dudoso ?? null);  // envío que se quedó sin respuesta: quizá sí llegó
  const secciones = useRef(new Map());
  const botonesPlatos = useRef(new Map());
  const botonRevision = useRef(null);
  const botonMenu = useRef(null);
  const rutaActual = useRef(null);
  const sesion = useRef(null);
  const generacion = useRef(0);
  const raiz = useRef(null);
  const desplazamientos = useRef(new Map());
  const siguienteId = useRef(0);
  const focoPendiente = useRef(null);
  const saltoPendiente = useRef(null);

  const pedidos = datos?.pedidos ?? [];
  const hayPedidos = pedidos.some(pedido => pedido.estado !== 'anulado');
  const platos = datos?.platos ?? [];
  const porId = new Map(platos.map(plato => [plato.id, plato]));
  const claveFavoritos = `carta:favoritos:${token}`;
  const [favoritos, setFavoritos] = useState(() => leerFavoritos(claveFavoritos));

  const vista = ruta?.vista;
  const revision = ruta?.modal === 'revision';
  const panel = ruta?.modal === 'menu';
  const filtro = ruta?.filtro ?? null;

  const grupos = new Map();
  const gruposVisibles = new Map();

  for (const plato of platos) {
    const categoria = categoriaDe(plato);

    if (!grupos.has(categoria)) grupos.set(categoria, []);
    grupos.get(categoria).push(plato);

    if (filtro === 'chef' && !plato.chef) continue;
    if (filtro === 'especial' && !plato.especial) continue;
    if (filtro === 'favoritos' && !favoritos.has(String(plato.id))) continue;

    if (!gruposVisibles.has(categoria)) gruposVisibles.set(categoria, []);
    gruposVisibles.get(categoria).push(plato);
  }

  const hayChef = platos.some(plato => Boolean(plato.chef));
  const hayEspeciales = platos.some(plato => Boolean(plato.especial));
  const hayFavoritos = platos.some(plato => favoritos.has(String(plato.id)));

  const lineas = carrito.map(item => {
    const plato = porId.get(item.id);
    const maximo = limite(plato);
    let problema = '';

    if (!plato) {
      problema = 'Este plato ya no está en el menú. Quítalo del pedido.';
    } else if (maximo === 0) {
      problema = 'Este plato se agotó. Quítalo del pedido.';
    } else if (item.cantidad > maximo) {
      problema = `Solo quedan ${maximo}. Ajusta la cantidad.`;
    }

    return {
      ...item,
      nombre: plato?.nombre ?? item.nombre,
      precio: plato?.precio ?? item.precio,
      maximo,
      problema,
    };
  });

  const cantidades = new Map(lineas.map(linea => [linea.id, linea.cantidad]));
  const cantidadTotal = lineas.reduce((suma, linea) => suma + linea.cantidad, 0);
  const total = lineas.reduce(
    (suma, linea) => suma + linea.precio * linea.cantidad,
    0,
  );
  const problemas = lineas.some(linea => linea.problema);

  const pendiente = confirmado &&
    !pedidos.some(pedido => String(pedido.id) === String(confirmado.id))
    ? confirmado
    : null;

  const pedidosCuenta = pendiente ? [...pedidos, pendiente.pedido] : pedidos;
  const totalCuenta = (datos?.total ?? 0) + (pendiente?.pedido.total ?? 0);
  const activos = pedidosCuenta.filter(
    pedido => pedido.estado !== 'entregado' && pedido.estado !== 'anulado',
  ).length;

  function estadoHistoria(destino) {
    return {
      ...window.history.state,
      comensal: {
        sesion: sesion.current,
        generacion: generacion.current,
        ruta: destino,
      },
    };
  }

  function recordarPosicion() {
    const actual = rutaActual.current;
    if (actual) desplazamientos.current.set(actual.id, window.scrollY);
  }

  function mostrar(destino, conFundido = false) {
    const anterior = rutaActual.current;
    rutaActual.current = destino;
    // Los diálogos tienen su propia animación: el fundido es solo para cambios de pantalla.
    const cambia = anterior?.vista !== destino.vista || anterior?.filtro !== destino.filtro;
    if (conFundido && cambia) suave(() => setRuta(destino));
    else setRuta(destino);
  }

  function navegar(destino, reemplazar = false) {
    if (bloqueo.current) return;
    recordarPosicion();

    const nueva = {
      ...destino,
      id: ++siguienteId.current,
    };

    if (reemplazar) {
      window.history.replaceState(estadoHistoria(nueva), '');
    } else {
      window.history.pushState(estadoHistoria(nueva), '');
    }

    mostrar(nueva, true);
  }

  function establecerRaiz(destino) {
    generacion.current += 1;
    desplazamientos.current.clear();
    saltoPendiente.current = null;
    focoPendiente.current = null;

    const nueva = { ...destino, id: ++siguienteId.current };
    raiz.current = nueva;
    window.history.replaceState(estadoHistoria(nueva), '');
    mostrar(nueva);
  }

  useEffect(() => {
    if (alDia) {
      setLento(false);
      guardar(enCelular, claveCarta, { negocio: alDia.negocio, mesa: alDia.mesa, platos: alDia.platos });
      return;
    }
    const reloj = setTimeout(() => setLento(true), 2500);
    return () => clearTimeout(reloj);
  }, [alDia, claveCarta]);

  useEffect(() => {
    if (errorConsulta?.codigo === 404) guardar(enCelular, claveCarta, null);
  }, [errorConsulta, claveCarta]);

  const guardarCarrito = () => volver || guardar(enPestana, claveCarrito, carrito.length ? { carrito, clave: clave.current, dudoso: dudoso.current } : null);
  useEffect(() => { guardarCarrito(); }, [carrito]);

  /** Antes de volver a enviar se pregunta si el envío anterior llegó: así un pedido nunca sale dos veces. */
  async function yaLlego() {
    if (!dudoso.current) return false;
    const { pedido } = await api(`${url}/envio/${dudoso.current}`);
    dudoso.current = null;
    if (!pedido) { guardarCarrito(); return false; }
    clave.current = null;
    setCarrito([]);
    setErrorEnvio('');
    establecerRaiz({ vista: 'cuenta' });
    avisar('Tu pedido sí había llegado. Si quieres algo más, pídelo aparte.');
    return true;
  }

  useEffect(() => {
    if (alDia && !bloqueo.current) yaLlego().catch(() => {});  // sin señal: se vuelve a preguntar con los próximos datos
  }, [alDia]);

  useEffect(() => {  // la carta abierta pasa a quedar guardada completa
    if (!alDia || volver || !navigator.serviceWorker) return;
    const reloj = setTimeout(async () => {
      const { active } = await navigator.serviceWorker.ready;
      const partes = performance.getEntriesByType('resource').map(r => r.name).filter(n => n.startsWith(`${location.origin}/assets/`));
      active?.postMessage({ tipo: 'guardar', pagina: location.pathname, partes: [...new Set(partes)] });
    }, 2000);
    return () => clearTimeout(reloj);
  }, [Boolean(alDia)]);

  useLayoutEffect(() => {
    if (!datos) return;
    // La copia no trae pedidos: si al llegar los datos la mesa ya tenía, y no ha tocado nada, se muestra su cuenta.
    const acabaDeLlegar = alDia && !llego.current;
    if (alDia) llego.current = true;
    const sinTocar = rutaActual.current?.inicial && rutaActual.current.vista === 'inicio';
    if (rutaActual.current && !(sinTocar && acabaDeLlegar && hayPedidos)) return;

    if (!sesion.current) {
      sesion.current = `${Date.now()}-${performance.now()}-${token}`;
    }

    establecerRaiz({
      vista: hayPedidos ? 'cuenta' : volver ? 'carta' : 'inicio',
      inicial: true,
    });
  }, [datos, hayPedidos, volver, token]);

  useEffect(() => {
    const restauracion = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';

    function retroceder(evento) {
      const entrada = evento.state?.comensal;
      const anterior = rutaActual.current;

      if (!anterior) return;

      if (bloqueo.current) {
        window.history.pushState(estadoHistoria(anterior), '');
        return;
      }

      recordarPosicion();

      if (
        !entrada ||
        entrada.sesion !== sesion.current ||
        entrada.generacion !== generacion.current ||
        !entrada.ruta
      ) {
        if (raiz.current) {
          window.history.replaceState(estadoHistoria(raiz.current), '');
          mostrar(raiz.current);
        }
        return;
      }

      const destino = entrada.ruta;

      if (anterior.modal === 'revision' && !destino.modal) {
        focoPendiente.current = { tipo: 'revision' };
      } else if (anterior.modal === 'menu' && !destino.modal) {
        focoPendiente.current = { tipo: 'menu' };
      } else if (
        anterior.vista === 'detalle' &&
        destino.vista === 'carta'
      ) {
        focoPendiente.current = { tipo: 'plato', id: anterior.platoId };
      }

      mostrar(destino, true);
    }

    window.addEventListener('popstate', retroceder);

    return () => {
      window.removeEventListener('popstate', retroceder);
      window.history.scrollRestoration = restauracion;
    };
  }, []);

  useLayoutEffect(() => {
    if (!ruta || ruta.modal) return;

    const salto = saltoPendiente.current;
    saltoPendiente.current = null;

    if (salto && ruta.vista === 'carta') {
      const seccion = secciones.current.get(salto);
      if (seccion) {
        seccion.scrollIntoView({ block: 'start', behavior: 'instant' });
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    } else {
      window.scrollTo({
        top: desplazamientos.current.get(ruta.id) ?? 0,
        behavior: 'instant',
      });
    }

    const foco = focoPendiente.current;
    focoPendiente.current = null;

    if (foco) {
      const elemento = foco.tipo === 'plato'
        ? botonesPlatos.current.get(foco.id)
        : foco.tipo === 'revision'
          ? botonRevision.current
          : botonMenu.current;

      (elemento ?? botonMenu.current)?.focus({ preventScroll: true });
    }
  }, [ruta]);

  useEffect(() => {
    if (!confirmado || !datos) return;

    if (pedidos.some(pedido => String(pedido.id) === String(confirmado.id))) {
      setConfirmado(null);
    } else if (confirmado.recargado && datos !== confirmado.datosPrevios) {
      setConfirmado(null);
    }
  }, [datos, pedidos, confirmado]);

  useEffect(() => {
    if (
      datos &&
      vista === 'cuenta' &&
      !hayPedidos &&
      !confirmado &&
      !ruta?.consulta
    ) {
      establecerRaiz({ vista: 'carta' });
    }
  }, [datos, vista, hayPedidos, confirmado, ruta?.consulta]);

  useEffect(() => {
    if (revision && !lineas.length && !bloqueo.current) {
      cerrarModal();
    }
  }, [revision, lineas.length]);

  function abrirCarta(categoria = null, nuevoFiltro = null) {
    if (bloqueo.current) return;

    saltoPendiente.current = categoria;
    navegar(
      { vista: 'carta', filtro: nuevoFiltro },
      Boolean(rutaActual.current?.modal),
    );
  }

  function abrirCuenta() {
    navegar(
      { vista: 'cuenta', consulta: true },
      Boolean(rutaActual.current?.modal),
    );
  }

  function abrirModal(modal) {
    const actual = rutaActual.current;
    if (!actual || actual.modal || bloqueo.current) return;

    navegar({
      ...actual,
      modal,
      padre: actual,
    });
  }

  function cerrarModal() {
    if (bloqueo.current || !rutaActual.current?.modal) return;
    window.history.back();
  }

  function abrirDetalle(plato) {
    navegar({
      vista: 'detalle',
      platoId: plato.id,
      filtro,
    });
  }

  function volverDetalle() {
    if (bloqueo.current) return;
    window.history.back();
  }

  function alternarFavorito(id) {
    const nuevo = new Set(favoritos);
    const identificador = String(id);

    if (nuevo.has(identificador)) nuevo.delete(identificador);
    else nuevo.add(identificador);

    setFavoritos(nuevo);

    try {
      localStorage.setItem(claveFavoritos, JSON.stringify([...nuevo]));
    } catch {
      avisar('Tus favoritos se conservarán durante esta visita.');
    }
  }

  function invalidarEnvio() {
    clave.current = crearClave();
    setErrorEnvio('');
  }

  function cambiarCantidad(plato, cantidad, notaNueva) {
    if (bloqueo.current) return;

    const actual = cantidades.get(plato.id) ?? 0;
    const maximo = limite(porId.get(plato.id));
    const nueva = Math.max(0, Math.min(30, cantidad));
    const anterior = carrito.find(item => item.id === plato.id);
    const nota = notaNueva === undefined
      ? anterior?.nota ?? ''
      : notaNueva.slice(0, 140);

    if (nueva > actual && nueva > maximo) return;
    if (nueva === actual && nota === (anterior?.nota ?? '')) return;

    invalidarEnvio();

    if (nueva === 0) {
      setCarrito(items => items.filter(item => item.id !== plato.id));

      if (carrito.length === 1 && revision) {
        avisar('Tu pedido está vacío.');
      }
      return;
    }

    setCarrito(items => {
      if (items.some(item => item.id === plato.id)) {
        return items.map(item =>
          item.id === plato.id ? { ...item, cantidad: nueva, nota } : item,
        );
      }

      return [
        ...items,
        {
          id: plato.id,
          nombre: plato.nombre,
          precio: plato.precio,
          cantidad: nueva,
          nota,
        },
      ];
    });
  }

  function guardarDetalle(plato, cantidad, nota) {
    if (bloqueo.current || cantidad > limite(porId.get(plato.id))) return;
    cambiarCantidad(plato, cantidad, nota);
    volverDetalle();
  }

  function cambiarNota(id, nota) {
    if (bloqueo.current) return;
    invalidarEnvio();
    setCarrito(anterior => anterior.map(item =>
      item.id === id ? { ...item, nota: nota.slice(0, 140) } : item,
    ));
  }

  async function enviar() {
    if (bloqueo.current || !lineas.length || problemas) return;

    bloqueo.current = true;
    setEnviando(true);
    setErrorEnvio('');

    try {
      if (!alDia) throw new Error('La señal está débil y todavía no pudimos confirmar precios. Tu pedido sigue aquí: intenta de nuevo en un momento.');
      if (await yaLlego()) return;
      if (!clave.current) clave.current = crearClave();
      dudoso.current = clave.current;
      guardarCarrito();

      const items = lineas.map(linea => ({
        plato: linea.id,
        cantidad: linea.cantidad,
        nota: linea.nota,
      }));

      const respuesta = await api(`${url}/pedido`, {
        clave: clave.current,
        items,
      });

      const recibido = respuesta.pedido;
      const id = typeof recibido === 'object' && recibido !== null
        ? recibido.id
        : recibido;

      const pedido = {
        id,
        estado: recibido?.estado ?? 'nuevo',
        items: recibido?.items ?? lineas.map(linea => ({
          nombre: linea.nombre,
          precio: linea.precio,
          cantidad: linea.cantidad,
          nota: linea.nota,
        })),
        total: recibido?.total ?? total,
      };

      clave.current = null;
      dudoso.current = null;
      setConfirmado({
        id,
        pedido,
        datosPrevios: datos,
        recargado: false,
      });
      setCarrito([]);
      establecerRaiz({ vista: 'cuenta' });

      recargar().then(() => {
        setConfirmado(anterior =>
          anterior?.id === id ? { ...anterior, recargado: true } : anterior,
        );
      });
    } catch (error) {
      if (error.codigo && error.codigo < 500) dudoso.current = null;  // el servidor sí contestó: no se guardó
      guardarCarrito();
      setErrorEnvio(
        error.message || 'No pudimos enviar tu pedido. Intenta de nuevo.',
      );
      recargar();
    } finally {
      bloqueo.current = false;
      setEnviando(false);
    }
  }

  if (errorConsulta?.codigo === 404) {
    return (
      <main className="c-mensaje">
        <section className="c-superficie" role="alert">
          <Hoja className="c-hoja-grande" />
          <h1>Este código QR no es válido. Pide ayuda al personal.</h1>
        </section>
      </main>
    );
  }

  if (!datos || !ruta) {
    return (
      <main className="c-mensaje">
        {errorConsulta ? (
          <section className="c-superficie">
            <Hoja className="c-hoja-grande" />
            <p role="alert">{errorConsulta.message}</p>
            <button type="button" className="c-dorado" onClick={recargar}>
              Intentar de nuevo
            </button>
          </section>
        ) : (
          <div className="c-cargando" role="status">
            <Hoja className="c-hoja-grande" />
            <p>Cargando tu mesa…</p>
          </div>
        )}
      </main>
    );
  }

  return (
    <>
      {aviso}

      {vista === 'carta' && (
        <Cabecera
          negocio={datos.negocio}
          mesa={datos.mesa}
          activos={activos}
          botonMenu={botonMenu}
          abrirMenu={() => abrirModal('menu')}
          abrirCuenta={abrirCuenta}
        />
      )}

      {(errorConsulta || (!alDia && lento)) && (
        <div className="c-error c-advertencia" role="status">
          {alDia
            ? `${errorConsulta.message} Seguiremos intentando actualizar tu mesa.`
            : 'La señal está débil. Mira la carta mientras confirmamos precios y platos disponibles.'}
        </div>
      )}

      {vista === 'inicio' && (
        <Portada
          negocio={datos.negocio}
          mesa={datos.mesa}
          categorias={Array.from(grupos.keys())}
          hayChef={hayChef}
          hayEspeciales={hayEspeciales}
          abrir={abrirCarta}
        />
      )}

      {vista === 'cuenta' && (
        <Cuenta
          negocio={datos.negocio}
          mesa={datos.mesa}
          cocina={datos?.cocina}
          pedidos={pedidosCuenta}
          total={totalCuenta}
          actualizando={Boolean(pendiente)}
          agregar={() => abrirCarta()}
        />
      )}

      {vista === 'detalle' && (
        <Detalle
          key={ruta.platoId}
          plato={porId.get(ruta.platoId)}
          linea={lineas.find(linea => linea.id === ruta.platoId)}
          favorito={favoritos.has(String(ruta.platoId))}
          alternarFavorito={() => alternarFavorito(ruta.platoId)}
          volver={volverDetalle}
          guardar={guardarDetalle}
        />
      )}

      {vista === 'carta' && (
        <>
          <main className={`c-carta${cantidadTotal ? ' c-con-pedido' : ''}`}>
            <div className="c-titulo-carta">
              <h1>Nuestra carta</h1>
              <div className="c-filete" aria-hidden="true">
                <Hoja />
              </div>
            </div>

            {filtro && (
              <div className="c-filtro">
                {filtro === 'chef'
                  ? <ChefHat size={20} aria-hidden="true" />
                  : filtro === 'especial'
                    ? <Leaf size={20} aria-hidden="true" />
                    : <Heart size={20} aria-hidden="true" />}
                <span>{{ chef: 'Del chef', especial: 'Especiales' }[filtro] ?? 'Favoritos'}</span>
                <button type="button" onClick={() => abrirCarta()}>
                  Quitar filtro
                  <X size={17} aria-hidden="true" />
                </button>
              </div>
            )}

            {gruposVisibles.size > 0 && (
              <Categorias grupos={gruposVisibles} secciones={secciones} />
            )}

            {problemas && (
              <p className="c-error c-advertencia" role="status">
                Algunos platos de tu pedido cambiaron de disponibilidad.
                Revisa tu pedido para ajustarlos.
              </p>
            )}

            {gruposVisibles.size === 0 && (
              <section className="c-superficie c-vacio">
                <Hoja className="c-hoja-grande" />
                <p>
                  {filtro === 'favoritos'
                    ? 'No hay favoritos disponibles por ahora.'
                    : filtro === 'chef'
                      ? 'Por ahora no hay recomendaciones del chef.'
                      : filtro === 'especial'
                        ? 'Por ahora no hay especiales.'
                      : 'Por ahora no hay platos en el menú.'}
                </p>
              </section>
            )}

            {Array.from(gruposVisibles, ([categoria, lista]) => (
              <section
                className="c-grupo"
                key={categoria}
                ref={elemento => {
                  if (elemento) secciones.current.set(categoria, elemento);
                  else secciones.current.delete(categoria);
                }}
              >
                <h2>{categoria}</h2>
                <div className="c-lista">
                  {lista.map(plato => (
                    <Plato
                      key={plato.id}
                      plato={plato}
                      cantidad={cantidades.get(plato.id) ?? 0}
                      cambiar={cantidad => cambiarCantidad(plato, cantidad)}
                      abrir={() => abrirDetalle(plato)}
                      registrar={elemento => {
                        if (elemento) botonesPlatos.current.set(plato.id, elemento);
                        else botonesPlatos.current.delete(plato.id);
                      }}
                    />
                  ))}
                </div>
              </section>
            ))}
          </main>

          {cantidadTotal > 0 && (
            <footer className="c-barra-pedido">
              <button
                ref={botonRevision}
                type="button"
                className="c-dorado"
                onClick={() => abrirModal('revision')}
                aria-haspopup="dialog"
                aria-label={`Ver pedido, ${cantidadTotal} ${
                  cantidadTotal === 1 ? 'unidad' : 'unidades'
                }, ${pesos(total)}`}
              >
                <span className="c-barra-resumen">
                  <ShoppingCart size={21} aria-hidden="true" />
                  <span className="c-contador">{cantidadTotal}</span>
                  <span>Ver pedido</span>
                </span>
                <strong className="c-numero">{pesos(total)}</strong>
              </button>
            </footer>
          )}

          {panel && (
            <Panel
              categorias={Array.from(grupos.keys())}
              hayChef={hayChef}
              hayEspeciales={hayEspeciales}
              hayFavoritos={hayFavoritos}
              abrir={abrirCarta}
              abrirCuenta={abrirCuenta}
              cerrar={cerrarModal}
            />
          )}

          {revision && lineas.length > 0 && (
            <Revision
              lineas={lineas}
              total={total}
              cambiarCantidad={cambiarCantidad}
              cambiarNota={cambiarNota}
              cerrar={cerrarModal}
              enviar={enviar}
              enviando={enviando}
              error={errorEnvio}
            />
          )}
        </>
      )}
    </>
  );
}

export default function Cliente({ token, volver }) {
  return (
    <div className="comensal">
      {volver && (
        <a className="c-volver-mesas" href={volver}>
          <ChevronLeft size={20} aria-hidden="true" />
          Volver a las mesas
        </a>
      )}
      <Mesa key={token} token={token} volver={volver} />
    </div>
  );
}
