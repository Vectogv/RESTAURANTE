import { Armchair } from 'lucide-react';
import { conCocina, cuando, pesos } from './comun.jsx';
import './mesas.css';

const estados = {
  disponible: 'Disponible',
  carta: 'Revisando carta',
  cocina: 'En cocina',
  ocupada: 'Ocupada',
  cobrar: 'Por cobrar',
};

function estadoMesa({ cuenta, mirando, pedidos = [] }) {
  if (cuenta == null) return mirando ? 'carta' : 'disponible';
  if (!conCocina()) return pedidos.some(p => p.estado !== 'anulado') ? 'cobrar' : 'ocupada';

  if (pedidos.some(({ estado }) =>
    estado === 'nuevo' || estado === 'preparando'
  )) {
    return 'cocina';
  }

  if (pedidos.some(({ estado }) => estado === 'listo')) {
    return 'ocupada';
  }

  if (pedidos.some(({ estado }) => estado === 'entregado')) {
    return 'cobrar';
  }

  return 'ocupada';
}

export default function ControlMesas({
  mesas,
  abrir,
  titulo = 'Control de mesas',
  zona = 'Salón principal',
}) {
  return (
    <section className="mc-panel" aria-label={titulo}>
      <header className="mc-cabecera">
        <h2 className="mc-titulo">{titulo}</h2>
        {zona && <span className="mc-zona">{zona}</span>}
      </header>

      {mesas.length === 0 ? (
        <p className="mc-vacio">No hay mesas para mostrar.</p>
      ) : (
        <div className="mc-cuadricula">
          {mesas.map((mesa) => {
            const { id, nombre, cuenta, mesero, abierta, total } = mesa;
            const tieneCuenta = cuenta != null;
            const estado = estadoMesa(mesa);
            const etiqueta = estados[estado];
            const valor = tieneCuenta ? pesos(total) : '—';
            const hora = tieneCuenta && abierta
              ? cuando(abierta)
              : null;
            const desde = hora ? `Desde ${hora}` : null;

            const nombreAccesible = [
              nombre,
              etiqueta,
              tieneCuenta ? `Total ${valor}` : 'Sin cuenta',
              mesero ? `Mesero ${mesero}` : null,
              desde,
            ].filter(Boolean).join(', ');

            return (
              <button
                key={id}
                type="button"
                className={`mesa mc-mesa mc-${estado}${tieneCuenta ? ' abierta' : ''}`}
                aria-label={nombreAccesible}
                onClick={() => abrir(id)}
              >
                <Armchair
                  className="mc-icono"
                  size={32}
                  strokeWidth={2.15}
                  aria-hidden="true"
                />

                <span className="mc-nombre" title={nombre}>
                  {nombre}
                </span>

                <span className="mc-estado">
                  {etiqueta}
                </span>

                <span className="mc-total">
                  {valor}
                </span>

                {(mesero || desde) && (
                  <span className="mc-detalles">
                    {mesero && (
                      <span className="mc-mesero" title={mesero}>
                        {mesero}
                      </span>
                    )}
                    {desde && (
                      <span className="mc-desde">{desde}</span>
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
