export function Hoja(props) {
  return (
    <svg
      viewBox="0 0 64 56"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        fill="currentColor"
        d="M15 38C16 20 29 12 45 8c5-1 10-3 15-6-2 12-6 24-16 31-7 5-15 7-25 6 8-10 19-17 30-24-13 5-25 13-34 23Z"
      />
      <path
        d="M10 52C16 37 29 26 45 17M15 42C11 37 7 36 3 36M15 42c4 0 7 1 10 3"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M28 30c4 0 8 0 12-2M35 24c1-3 3-5 5-7"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Marca({ negocio, compacta = false }) {
  const palabras = String(negocio ?? '').trim().split(/\s+/);
  const primera = palabras.length > 1 ? palabras[0] : '';
  const nombre = palabras.length > 1 ? palabras.slice(1).join(' ') : palabras[0];

  return (
    <div className={`c-marca${compacta ? ' c-marca-compacta' : ''}`}>
      <Hoja className="c-marca-hoja" />
      <div className="c-marca-nombre">
        {primera && <span className="c-marca-primera">{primera}</span>}
        <span className="c-marca-resto">{nombre}</span>
      </div>
      {!compacta && (
        <span className="c-marca-lema">Restaurante campestre</span>
      )}
    </div>
  );
}
