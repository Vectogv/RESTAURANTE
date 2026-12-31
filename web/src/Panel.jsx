import { useEffect, useId, useRef, useState } from 'react';
import { CircleUserRound, LogOut, Menu, X } from 'lucide-react';
import { Hoja } from './Marca.jsx';
import './panel.css';

function MarcaPanel({ negocio, rol, compacta = false }) {
  return (
    <div className={`p-marca${compacta ? ' p-marca-compacta' : ''}`}>
      <Hoja />
      <span>{negocio}</span>
      {!compacta && <small>{rol}</small>}
    </div>
  );
}

function Conexion({ enLinea }) {
  return (
    <span
      className={`p-conexion${enLinea ? '' : ' p-sin-conexion'}`}
      role="status"
    >
      <span aria-hidden="true" />
      {enLinea ? 'En línea' : 'Sin conexión'}
    </span>
  );
}

export default function Panel({
  negocio,
  rol,
  persona,
  items,
  actual,
  nuevos, descuadres = 0,
  enLinea,
  salir,
  children,
}) {
  const [abierto, setAbierto] = useState(false);
  const [movil, setMovil] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 900px)').matches
  );
  const botonMenu = useRef(null);
  const botonCerrar = useRef(null);
  const cajon = useRef(null);
  const idCajon = useId();
  const compacto = items.length <= 2;
  const titulo = items.find(item => item.ruta === actual)?.titulo ?? rol;

  useEffect(() => {
    const consulta = window.matchMedia('(max-width: 900px)');
    const actualizar = () => {
      setMovil(consulta.matches);
      if (!consulta.matches) setAbierto(false);
    };

    actualizar();
    consulta.addEventListener('change', actualizar);
    return () => consulta.removeEventListener('change', actualizar);
  }, []);

  useEffect(() => {
    setAbierto(false);
  }, [actual, compacto]);

  useEffect(() => {
    const dialogo = cajon.current;
    if (!dialogo || !movil || compacto) return;

    if (abierto) {
      if (!dialogo.open) dialogo.showModal();
      botonCerrar.current?.focus();

      const anterior = document.body.style.overflow;
      document.body.style.overflow = 'hidden';

      return () => {
        document.body.style.overflow = anterior;
        if (dialogo.open) dialogo.close();
        botonMenu.current?.focus();
      };
    }
  }, [abierto, movil, compacto]);

  const cerrar = () => setAbierto(false);

  const navegacion = (
    <>
      <div className="p-lateral-cabeza">
        <MarcaPanel negocio={negocio} rol={rol} />
        {movil && (
          <button
            ref={botonCerrar}
            type="button"
            className="icono p-cerrar"
            aria-label="Cerrar menú"
            onClick={cerrar}
          >
            <X size={22} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav className="p-navegacion" aria-label="Administración">
        {items.map(({ ruta, titulo, icono: Icono }) => (
          <a
            key={ruta}
            href={ruta}
            aria-current={actual === ruta ? 'page' : undefined}
            onClick={cerrar}
          >
            <Icono size={19} strokeWidth={1.7} aria-hidden="true" />
            <span>{titulo}</span>
            {ruta === '/pedidos' && nuevos > 0 && (
              <span className="p-contador" aria-label={`${nuevos} pedidos nuevos`}>
                {nuevos}
              </span>
            )}
            {ruta === '/efectivo' && descuadres > 0 && (
              <span className="p-contador" aria-label={`${descuadres} ${descuadres === 1 ? 'caja descuadrada' : 'cajas descuadradas'}`}>
                {descuadres}
              </span>
            )}
          </a>
        ))}
      </nav>

      <div className="p-cuenta">
        <div className="p-usuario">
          <CircleUserRound size={22} strokeWidth={1.7} aria-hidden="true" />
          <span>{persona ?? 'Administrador'}</span>
        </div>
        <button type="button" className="p-salir" onClick={salir}>
          <LogOut size={17} aria-hidden="true" />
          Salir
        </button>
      </div>
    </>
  );

  return (
    <div className="panel">
      {!compacto && (
        movil ? (
          <dialog
            ref={cajon}
            id={idCajon}
            className="p-cajon"
            aria-label="Menú de administración"
            onCancel={e => {
              e.preventDefault();
              cerrar();
            }}
            onClick={e => {
              if (e.target !== e.currentTarget) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < rect.left ||
                e.clientX > rect.right ||
                e.clientY < rect.top ||
                e.clientY > rect.bottom
              ) cerrar();
            }}
          >
            <div className="p-lateral">{navegacion}</div>
          </dialog>
        ) : (
          <aside className="p-lateral">{navegacion}</aside>
        )
      )}

      <div className={`p-contenido${compacto ? ' p-compacto' : ''}`}>
        <header className="p-superior">
          {compacto ? (
            <>
              <MarcaPanel negocio={negocio} compacta />
              <nav className="p-rutas-compactas" aria-label="Personal">
                {items.length > 1 ? items.map(item => (
                  <a
                    key={item.ruta}
                    href={item.ruta}
                    aria-current={actual === item.ruta ? 'page' : undefined}
                  >
                    {item.titulo}
                  </a>
                )) : <strong>{titulo}</strong>}
              </nav>
            </>
          ) : movil ? (
            <>
              <button
                ref={botonMenu}
                type="button"
                className="icono p-abrir"
                aria-label="Abrir menú"
                aria-haspopup="dialog"
                aria-controls={idCajon}
                aria-expanded={abierto}
                onClick={() => setAbierto(true)}
              >
                <Menu size={24} aria-hidden="true" />
              </button>
              <MarcaPanel negocio={negocio} compacta />
            </>
          ) : null}

          <Conexion enLinea={enLinea} />

          {compacto && (
            <button type="button" className="p-salir" onClick={salir}>
              <LogOut size={18} aria-hidden="true" />
              Salir
            </button>
          )}
        </header>
        {children}
      </div>
    </div>
  );
}
