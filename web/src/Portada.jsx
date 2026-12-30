import { useState } from 'react';
import { ChefHat, ConciergeBell, Leaf, Wine } from 'lucide-react';
import normal from './img/portada.webp';
import alta from './img/portada-alta.webp';
import fondo from './img/portada-fondo.webp';
import './portada.css';

function Arte() {
  return (
    <picture>
      <source media="(max-aspect-ratio: 61/100)" srcSet={alta} />
      <img src={normal} alt="" draggable="false" />
    </picture>
  );
}

/** Tapa del libro: lo primero que ve el cliente. Al tocar un botón se abre y muestra la carta. */
export default function Portada({
  negocio,
  mesa,
  categorias,
  hayChef,
  hayEspeciales,
  abrir: alAbrir,
}) {
  const [abriendo, setAbriendo] = useState(false);

  const bebidas = categorias.find(nombre =>
    nombre.toLocaleLowerCase('es').includes('bebida'),
  );

  function abrir(...destino) {
    if (abriendo) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      alAbrir(...destino);
      return;
    }
    setAbriendo(true);
    setTimeout(() => alAbrir(...destino), 850);
  }

  const accesos = [
    ['Menú', ConciergeBell, () => abrir()],
    bebidas && ['Bebidas', Wine, () => abrir(bebidas)],
    hayEspeciales && ['Especiales', Leaf, () => abrir(null, 'especial')],
    hayChef && ['Del chef', ChefHat, () => abrir(null, 'chef')],
  ].filter(Boolean);

  return (
    <main className={`pl-inicio${abriendo ? ' pl-abriendo' : ''}`}>
      <div className="pl-ambiente" style={{ backgroundImage: `url(${fondo})` }} aria-hidden="true" />

      <div className="pl-escena">
        <Arte />

        <div className="pl-hojas" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>

        <div className="pl-tapa">
          <div className="pl-cuero" aria-hidden="true">
            <Arte />
          </div>

          <h1 className="pl-oculto">{negocio || 'Mi Finquita'}, restaurante campestre</h1>

          <p className={`pl-mesa${mesa?.length > 11 ? ' pl-mesa-larga' : ''}`}>
            <span>{mesa}</span>
          </p>

          <button type="button" className="pl-ver-carta" onClick={() => abrir()}>
            <span className="pl-oculto">Ver la carta</span>
          </button>

          <nav className="pl-accesos" aria-label="Accesos a la carta">
            {accesos.map(([nombre, Icono, ir]) => (
              <button type="button" key={nombre} onClick={ir}>
                <Icono strokeWidth={1.4} aria-hidden="true" />
                {nombre}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </main>
  );
}
