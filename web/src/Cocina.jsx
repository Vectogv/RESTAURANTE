import { useEffect, useRef, useState } from 'react';
import { api, ESTADO, useAviso, useConsulta } from './comun.jsx';

function minutos(creado, ahora) {
  const a = new Date(ahora.replace(' ', 'T'));
  const c = new Date(creado.replace(' ', 'T'));
  return Math.max(0, Math.floor((a - c) / 60000));
}

function pitar(ctx) {
  const t = ctx.currentTime;
  [0, 0.25].forEach((d) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.18, t + d);
    g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.14);
    o.start(t + d);
    o.stop(t + d + 0.15);
  });
}

const SIGUIENTE = {
  nuevo: 'Empezar',
  preparando: 'Marcar listo',
  listo: 'Entregado',
};

export default function Cocina() {
  const [datos, recargar, error] = useConsulta('/api/cocina', true);
  const [aviso, avisar] = useAviso();
  const [sonido, setSonido] = useState(false);
  const [ocupado, setOcupado] = useState(null);
  const audioRef = useRef(null);
  const vistos = useRef(new Set());
  const primera = useRef(true);

  useEffect(() => {
    if (!datos?.pedidos) return;
    const ids = new Set(datos.pedidos.map((p) => p.id));
    if (primera.current) {
      primera.current = false;
      vistos.current = ids;
      return;
    }
    const hayNuevo = datos.pedidos.some((p) => !vistos.current.has(p.id));
    if (hayNuevo && audioRef.current) pitar(audioRef.current);
    vistos.current = ids;
  }, [datos]);

  const activar = () => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    audioRef.current = ctx;
    pitar(ctx);
    setSonido(true);
  };

  const avanzar = async (p) => {
    setOcupado(p.id);
    try {
      await api(`/api/pedido/${p.id}/estado`, { desde: p.estado });
      await recargar();
    } catch (e) {
      avisar(e.message, true);
    } finally {
      setOcupado(null);
    }
  };

  const pedidos = (datos?.pedidos ?? []).slice().sort((a, b) => {
    const la = a.estado === 'listo' ? 1 : 0;
    const lb = b.estado === 'listo' ? 1 : 0;
    return la - lb || a.id - b.id;
  });

  return (
    <main style={{ maxWidth: 'none' }}>
      {aviso}
      <div className="fila" style={{ marginBottom: '1rem' }}>
        <h1>Pedidos en cocina</h1>
        {!sonido && <button onClick={activar}>Activar sonido</button>}
      </div>
      {error && <p className="nota" role="alert">No se pudo actualizar la cocina. Se intentará de nuevo.</p>}
      {!datos ? (
        <p className="suave">Cargando pedidos...</p>
      ) : pedidos.length === 0 ? (
        <p className="suave">No hay pedidos pendientes. Los nuevos aparecen aquí solos.</p>
      ) : (
        <div className="tickets">
          {pedidos.map((p) => {
            const mins = minutos(p.creado, datos.ahora);
            const tarde = (p.estado === 'nuevo' || p.estado === 'preparando') && mins > 15;
            return (
              <article key={p.id} className={`ticket ${p.estado}${tarde ? ' tarde' : ''}`}>
                <div className="fila">
                  <h2>{p.mesa}</h2>
                  <span className={`estado ${p.estado}`}>{ESTADO[p.estado] || p.estado}</span>
                </div>
                <p className="suave">Pedido {p.id}, hace {mins} min{p.mesero && `, tomó ${p.mesero}`}</p>
                <ul>
                  {p.items.map((it, i) => (
                    <li key={i}>
                      <b>{it.cantidad}</b> {it.nombre}
                      {it.nota && <div className="nota">{it.nota}</div>}
                    </li>
                  ))}
                </ul>
                <div className="acciones">
                  <button
                    className="primario"
                    onClick={() => avanzar(p)}
                    disabled={ocupado === p.id}
                  >
                    {SIGUIENTE[p.estado] || 'Avanzar'}
                  </button>
                  <a className="boton" href={`/ticket/${p.id}`} target="_blank" rel="noreferrer">
                    Imprimir
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
