import { useState } from 'react';
import { BookOpen, ChefHat, ConciergeBell, Leaf, Wine } from 'lucide-react';
import { Hoja } from './Marca.jsx';
import './portada.css';

function Esquinas() {
  return (
    <div className="pl-esquinas" aria-hidden="true">
      {[0, 1, 2, 3].map(indice => (
        <svg
          key={indice}
          className={`pl-esquina pl-esquina-${indice}`}
          viewBox="0 0 84 84"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
        >
          <path d="M2 81V28C2 12 12 2 28 2H81" />
          <path d="M9 72V32C9 17 17 9 32 9H72" />
          <path d="M2 44C11 44 16 39 16 30C16 21 21 16 30 16C39 16 44 11 44 2" />
          <path d="M9 53C23 53 29 46 29 35C29 29 35 29 35 29C46 29 53 23 53 9" />
          <path d="M15 15C26 14 33 21 35 35C21 33 14 26 15 15Z" />
          <path d="M15 15L39 39M21 21L28 22M25 25L26 31" />
          <path d="M35 35C38 23 48 20 60 23C53 31 46 35 35 35Z" />
          <path d="M35 35C23 38 20 48 23 60C31 53 35 46 35 35Z" />
          <path d="M35 35L53 25M35 35L25 53" />
          <path d="M39 39Q46 46 41 53Q37 58 34 54Q32 51 36 49" />
          <path d="M39 39Q46 46 53 41Q58 37 54 34Q51 32 49 36" />
          <path d="M56 9L61 14L66 9M9 56L14 61L9 66" />
          <path d="M47 47L51 55L55 51L47 47Z" fill="currentColor" />
          <circle cx="9" cy="9" r="2.2" fill="currentColor" />
          <circle cx="73" cy="9" r="1.5" fill="currentColor" />
          <circle cx="9" cy="73" r="1.5" fill="currentColor" />
        </svg>
      ))}
    </div>
  );
}

function Floron({ className = '' }) {
  return (
    <div className={`pl-filete ${className}`} aria-hidden="true">
      <svg
        viewBox="0 0 96 28"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        <path d="M2 14H19C29 14 31 6 25 6C19 6 20 12 25 11" />
        <path d="M94 14H77C67 14 65 6 71 6C77 6 76 12 71 11" />
        <path d="M19 14C29 14 30 22 38 22C44 22 46 17 48 14C50 17 52 22 58 22C66 22 67 14 77 14" />
        <path d="M48 14C40 13 35 9 34 4C41 4 46 7 48 14Z" />
        <path d="M48 14C56 13 61 9 62 4C55 4 50 7 48 14Z" />
        <path d="M48 2L52 10L48 16L44 10Z" fill="currentColor" />
        <path d="M48 16L51 21L48 26L45 21Z" fill="currentColor" />
        <circle cx="10" cy="14" r="1.5" fill="currentColor" />
        <circle cx="86" cy="14" r="1.5" fill="currentColor" />
      </svg>
    </div>
  );
}

function RamaCafe({ transform }) {
  return (
    <g transform={transform}>
      <path
        d="M119 207C86 201 58 184 43 156C30 132 29 99 43 73C48 63 55 54 65 46"
        strokeWidth="2.1"
      />
      <path d="M113 207C79 198 54 180 40 154C27 129 28 102 41 77" />
      <path d="M42 155Q54 153 68 143M35 129Q48 124 57 113M35 102Q45 99 52 89M43 76Q48 72 57 69" />

      <g transform="translate(44 158) rotate(-61)">
        <path d="M0 0C-12-8-17-23-12-38C-8-48-2-53 0-61C5-53 14-47 16-34C19-19 12-8 0 0Z" strokeWidth="1.45" />
        <path d="M0 0Q4-30 0-57M1-9Q-8-17-12-27M2-17Q10-23 14-33M2-25Q-6-32-10-41M2-34Q9-39 11-45M1-42L-4-49" />
        <path d="M-3-6Q-12-17-13-29M5-8Q15-21 15-30M-5-28L-11-37M8-29L13-39" strokeWidth=".65" />
      </g>

      <g transform="translate(34 127) rotate(-31)">
        <path d="M0 0C-15-10-18-24-13-38C-9-49-3-51 0-59C3-52 12-48 15-36C19-20 12-8 0 0Z" strokeWidth="1.45" />
        <path d="M0 0Q2-25 0-56M1-9Q-8-15-13-25M1-16Q11-22 15-33M1-24Q-8-31-12-41M1-32Q9-37 12-44M1-41L-5-49" />
        <path d="M-4-8Q-13-19-14-31M5-8Q14-19 15-29M-4-25L-12-36M6-26L14-37" strokeWidth=".65" />
      </g>

      <g transform="translate(36 99) rotate(-10) scale(.83)">
        <path d="M0 0C-16-12-17-26-12-39C-8-49-2-54 0-62C4-53 12-49 15-36C18-20 12-9 0 0Z" strokeWidth="1.5" />
        <path d="M0 0Q3-24 0-58M1-9L-12-24M1-16L14-32M2-26L-11-41M1-34L11-45M1-42L-5-50" />
        <path d="M-4-8Q-14-22-13-32M5-10Q14-21 14-32" strokeWidth=".7" />
      </g>

      <g transform="translate(48 66) rotate(24) scale(.75)">
        <path d="M0 0C-14-10-16-25-11-38C-7-48-3-51 0-60C5-51 13-45 15-34C18-19 11-8 0 0Z" strokeWidth="1.5" />
        <path d="M0 0Q3-30 0-57M1-10L-12-26M1-18L14-33M1-27L-10-41M1-36L10-46M1-44L-4-50" />
      </g>

      <g transform="translate(67 174) rotate(36) scale(.72)">
        <path d="M0 0C-15-10-17-24-12-38C-8-48-3-53 0-60C4-52 13-47 15-34C18-18 12-8 0 0Z" strokeWidth="1.6" />
        <path d="M0 0Q2-29 0-57M1-10L-12-25M1-17L14-32M1-26L-11-40M1-34L11-45M1-42L-5-49" />
      </g>

      <g transform="translate(87 192) rotate(63) scale(.58)">
        <path d="M0 0C-15-10-17-24-12-38C-8-48-3-53 0-60C4-52 13-47 15-34C18-18 12-8 0 0Z" strokeWidth="1.7" />
        <path d="M0 0Q2-29 0-57M1-10L-12-25M1-17L14-32M1-26L-11-40M1-34L11-45M1-42L-5-49" />
      </g>

      {[
        [51, 139, 7.7],
        [62, 132, 7.1],
        [52, 123, 6.8],
        [46, 111, 6.3],
        [56, 103, 6.9],
        [49, 92, 6.4],
        [60, 80, 6],
        [65, 67, 5.4],
      ].map(([x, y, r]) => (
        <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
          <ellipse rx={r} ry={r * 1.1} strokeWidth="1.4" />
          <path d={`M${-r * .55} ${-r * .58}Q${-r * .9} 0 ${-r * .43} ${r * .65}`} strokeWidth=".85" />
          <path d={`M${-r * .25} ${-r}l1.5 2.4 2-2.4`} />
          <path d={`M${r * .38} ${r * .47}l1.1-2M${r * .1} ${r * .72}l1-2`} strokeWidth=".7" />
        </g>
      ))}

      <path d="M49 164Q53 175 46 180Q38 184 36 178Q34 173 40 173Q44 174 42 177" />
      <path d="M78 185Q76 198 65 199Q57 199 58 193Q59 189 63 191" />
    </g>
  );
}

function Emblema({ className = '' }) {
  return (
    <svg
      className={`pl-emblema ${className}`}
      viewBox="0 0 240 232"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.15"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M72 44Q120 10 168 44M75 48Q120 17 165 48" />
      <path d="M82 46Q120 24 158 46" strokeDasharray="1 4" />
      <path d="M120 4L124 14L135 18L124 22L120 32L116 22L105 18L116 14Z" />
      <path d="M120 10V26M112 18H128" />
      <circle cx="99" cy="22" r="1.7" fill="currentColor" />
      <circle cx="141" cy="22" r="1.7" fill="currentColor" />

      <RamaCafe />
      <RamaCafe transform="translate(240 0) scale(-1 1)" />

      <path d="M77 65Q120 42 163 65M77 161Q120 183 163 161" strokeWidth=".85" />
      <path d="M82 68Q120 49 158 68M82 157Q120 177 158 157" strokeDasharray="1 3.5" strokeWidth=".85" />

      <g className="pl-monograma">
        <path
          d="M68 86H88L110 132L131 86H149M78 87V146M73 146H89M137 87V144M130 144H150"
          strokeWidth="2.1"
        />
        <path
          d="M82 89V142M87 87L112 141L136 88M84 96L108 147L113 137M141 89V143"
          strokeWidth="1"
        />
        <path
          d="M69 86Q77 86 80 95M71 146Q78 146 78 137M88 146Q82 146 82 137M131 86Q138 86 138 94"
          strokeWidth="1.15"
        />
        <path
          d="M108 76H166L169 94M117 77V153M108 154H137M118 112H151M151 103V123"
          strokeWidth="2.4"
        />
        <path
          d="M122 79V151M123 80H152Q164 80 168 94M123 116H143Q150 116 151 123M123 109H143Q150 109 151 103M108 76Q117 76 117 85M108 154Q117 154 117 144M137 154Q122 154 122 144"
          strokeWidth="1.1"
        />
        <path d="M126 83H151M126 87H139M126 119H139" strokeWidth=".65" />
      </g>

      <path d="M108 174Q120 183 132 174Q126 189 120 193Q114 189 108 174Z" />
      <path d="M120 179V193M112 177L120 187L128 177" />

      <path d="M95 200Q120 214 145 200M97 204Q120 218 143 204" strokeWidth="1.5" />
      <path d="M110 207Q97 212 86 208Q78 205 76 211Q75 217 83 216Q87 215 85 212" />
      <path d="M130 207Q143 212 154 208Q162 205 164 211Q165 217 157 216Q153 215 155 212" />
      <path d="M111 207L105 223L114 219L120 227L126 219L135 223L129 207" />
      <path d="M115 210L112 218M125 210L128 218" />
      <path d="M120 205L126 211L120 217L114 211Z" fill="currentColor" />
    </svg>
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
    setTimeout(() => alAbrir(...destino), 420);
  }

  return (
    <main className={`pl-inicio${abriendo ? ' pl-abriendo' : ''}`}>
      <div className="pl-tapa">
        <div className="pl-lomo" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>

        <div className="pl-marco-tapa" aria-hidden="true" />
        <Esquinas />

        <div className="pl-tapa-interior">
          <div className="pl-edicion" aria-hidden="true">
            <span />
            La carta
            <span />
          </div>

          <div className="pl-paisaje" aria-hidden="true">
            <Emblema />
          </div>

          <div className="pl-inicio-marca">
            <h1 className="pl-nombre-tapa">
              {negocio || 'Mi Finquita'}
            </h1>
            <span className="pl-marca-lema">Restaurante campestre</span>
          </div>

          <Floron className="pl-floron-tapa" />

          <div className="pl-bienvenida">
            <span className="pl-mesa pl-mesa-tapa">{mesa}</span>

            <button
              type="button"
              className="pl-dorado pl-ver-carta"
              onClick={() => abrir()}
            >
              <BookOpen size={21} aria-hidden="true" />
              Ver la carta
            </button>

            <nav className="pl-accesos" aria-label="Accesos a la carta">
              <button type="button" onClick={() => abrir()}>
                <ConciergeBell aria-hidden="true" />
                Menú
              </button>
              {bebidas && (
                <button type="button" onClick={() => abrir(bebidas)}>
                  <Wine aria-hidden="true" />
                  Bebidas
                </button>
              )}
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
            </nav>
          </div>

          <div className="pl-pie-tapa" aria-hidden="true">
            <span />
            <Hoja />
            <span />
          </div>
        </div>
      </div>
    </main>
  );
}
