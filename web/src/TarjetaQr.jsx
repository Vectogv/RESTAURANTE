import '@fontsource-variable/playfair-display';
import '@fontsource-variable/inter';
import './qr.css';

function HojaMarca() {
  return (
    <svg
      className="qr-marca-hoja"
      viewBox="0 0 120 88"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#c79c4e"
        d="M27 69C31 45 43 29 65 20C81 13 99 13 111 4C108 27 100 46 82 57C66 67 47 67 33 66Z"
      />
      <path
        fill="#ecc97f"
        d="M30 64C37 39 55 27 75 21C89 17 100 14 111 4C96 24 76 37 58 46C48 51 38 58 30 64Z"
      />
      <path
        d="M29 70C45 50 65 43 81 32C91 25 100 17 107 10"
        stroke="#06140e"
        strokeWidth="2.9"
        strokeLinecap="round"
      />
      <path
        d="M45 54C49 45 54 38 60 33M61 44C71 45 80 42 89 37M78 33C81 27 85 22 90 19"
        stroke="#06140e"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity=".75"
      />
      <path
        d="M18 83C24 70 34 60 46 52"
        stroke="#ecc97f"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        fill="#c79c4e"
        d="M27 70C20 70 10 66 5 57C14 56 24 59 27 70Z"
      />
      <path
        d="M10 60C17 62 22 66 27 70"
        stroke="#06140e"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function HojaRama({ transform, clara = false }) {
  return (
    <g transform={transform}>
      <path
        d="M0 0C-8-7-10-19-7-30C-5-38-1-45 0-52C4-45 11-36 12-25C13-14 8-5 0 0Z"
        fill={clara ? '#ecc97f' : '#c79c4e'}
      />
      <path
        d="M0 0C-3-13 2-31 0-52C5-42 11-34 12-25C13-14 8-5 0 0Z"
        fill="#06140e"
        opacity=".2"
      />
      <path
        d="M0-1C-1-13 2-31 0-46M0-12L-6-22M1-21L8-31M1-29L-4-36M1-9L7-18"
        fill="none"
        stroke="#06140e"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity=".88"
      />
    </g>
  );
}

function RamaDorada({ derecha = false }) {
  return (
    <svg
      className={`qr-rama ${derecha ? 'qr-rama-derecha' : 'qr-rama-izquierda'}`}
      viewBox="0 0 220 390"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g transform={derecha ? 'translate(220 0) scale(-1 1)' : undefined}>
        <g
          stroke="#c79c4e"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M208 380C159 373 119 358 88 331C56 303 38 262 30 216C21 166 22 111 13 54" />
          <path d="M88 331C68 295 64 267 69 234C73 212 83 193 98 174" />
          <path d="M126 357C106 334 104 311 111 287C115 272 124 258 138 248" />
          <path d="M154 368C143 352 145 331 159 313" />
          <path d="M58 293C38 280 23 261 13 237" />
          <path d="M40 255C40 228 48 205 62 184" />
          <path d="M28 204C31 181 41 159 54 144" />
          <path d="M24 153C22 131 29 112 40 96" />
          <path d="M110 347C78 345 49 336 25 320" />
          <path d="M164 371C129 376 98 374 71 365" />
        </g>

        <HojaRama transform="translate(14 65) rotate(-8) scale(.94 1.12)" clara />
        <HojaRama transform="translate(23 119) rotate(-22) scale(.82 .94)" />
        <HojaRama transform="translate(32 110) rotate(31) scale(.91 1.07)" clara />
        <HojaRama transform="translate(25 162) rotate(-21) scale(.94 1.04)" />
        <HojaRama transform="translate(43 158) rotate(38) scale(.96 1.12)" />
        <HojaRama transform="translate(30 207) rotate(-27) scale(.9 1.08)" clara />
        <HojaRama transform="translate(53 199) rotate(33) scale(1.01 1.13)" />
        <HojaRama transform="translate(42 252) rotate(-31) scale(1 1.09)" />
        <HojaRama transform="translate(73 221) rotate(8) scale(.91 1.02)" clara />
        <HojaRama transform="translate(91 183) rotate(40) scale(1.03 1.15)" />
        <HojaRama transform="translate(68 258) rotate(43) scale(1.02 1.15)" />
        <HojaRama transform="translate(68 283) rotate(-13) scale(.87 .99)" />
        <HojaRama transform="translate(53 289) rotate(-53) scale(.92 1.04)" clara />
        <HojaRama transform="translate(83 322) rotate(16) scale(1 1.05)" />
        <HojaRama transform="translate(110 302) rotate(13) scale(.97 1)" />
        <HojaRama transform="translate(130 256) rotate(49) scale(1.02 1.1)" clara />
        <HojaRama transform="translate(111 323) rotate(49) scale(1.06 1.14)" />
        <HojaRama transform="translate(124 353) rotate(26) scale(.95 1.04)" clara />
        <HojaRama transform="translate(151 335) rotate(37) scale(.85 .95)" />
        <HojaRama transform="translate(154 321) rotate(63) scale(.95 1.04)" />
        <HojaRama transform="translate(160 367) rotate(58) scale(.9 1)" clara />
        <HojaRama transform="translate(52 334) rotate(-63) scale(.88 .94)" />
        <HojaRama transform="translate(92 344) rotate(-73) scale(1 1.09)" />
        <HojaRama transform="translate(102 372) rotate(-74) scale(.89 1.02)" clara />
        <HojaRama transform="translate(142 375) rotate(-86) scale(.78 .93)" />
      </g>
    </svg>
  );
}

function medirTexto(texto) {
  return Array.from(texto).reduce((ancho, letra) => {
    if (/[ilIíìïî.,:!'| ]/u.test(letra)) return ancho + 0.34;
    if (/[MWmw@%&]/u.test(letra)) return ancho + 1.03;
    if (/[A-ZÁÉÍÓÚÑÜ]/u.test(letra)) return ancho + 0.79;
    if (/[0-9]/u.test(letra)) return ancho + 0.61;
    return ancho + 0.59;
  }, 0);
}

function calcularTamano(texto, ancho, maximo, minimo) {
  return Math.max(
    minimo,
    Math.min(maximo, ancho / Math.max(medirTexto(texto), 1))
  );
}

export default function TarjetaQr({ mesa, negocio, children }) {
  const nombreMesa = mesa.nombre.trim().replace(/\s+/gu, ' ');
  const nombreNegocio = negocio.trim().replace(/\s+/gu, ' ');
  const palabras = nombreNegocio.split(' ');
  const primeraPalabra = palabras.length > 1 ? palabras[0] : '';
  const nombrePrincipal = primeraPalabra
    ? palabras.slice(1).join(' ')
    : nombreNegocio;

  const tamanoPrimera = calcularTamano(primeraPalabra, 80, 5.8, 2.6);
  const tamanoPrincipal = calcularTamano(nombrePrincipal, 84, 9.2, 2.8);
  const tamanoMesa = calcularTamano(nombreMesa, 54, 6.5, 3.1);

  return (
    <article className="tarjeta-qr">
      <div className="qr-hoja">
        <header className="qr-cabecera">
          <HojaMarca />

          <div
            className={`qr-negocio${primeraPalabra ? '' : ' qr-negocio-unico'}`}
            style={{
              '--qr-tamano-primera': `${Math.min(
                tamanoPrimera,
                tamanoPrincipal * 0.78
              )}cqw`,
              '--qr-tamano-principal': `${tamanoPrincipal}cqw`,
            }}
          >
            {primeraPalabra && (
              <span className="qr-negocio-primera">
                {primeraPalabra}
              </span>
            )}
            <span className="qr-negocio-principal">
              {nombrePrincipal}
            </span>
          </div>

          <p className="qr-descriptor">Restaurante campestre</p>
        </header>

        <div className="qr-contenido">
          <div className="qr-codigo">
            <img
              src={mesa.imagen}
              alt={`Código QR de la carta de ${nombreNegocio}, ${nombreMesa}`}
              width="600"
              height="600"
              draggable="false"
            />
          </div>

          <p className="qr-instrucciones">
            Escanea y conoce
            <br />
            nuestra carta
          </p>

          <div className="qr-identificacion">
            <div className="qr-separador" aria-hidden="true" />

            <h2
              className="qr-mesa"
              style={{ '--qr-tamano-mesa': `${tamanoMesa}cqw` }}
            >
              {nombreMesa}
            </h2>
          </div>
        </div>

        <RamaDorada />
        <RamaDorada derecha />
      </div>

      {children}
    </article>
  );
}
