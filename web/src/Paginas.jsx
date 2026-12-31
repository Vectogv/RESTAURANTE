import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function usePaginas(lista, porPagina, clave = '') {
  const [pagina, setPagina] = useState(1);
  useEffect(() => { setPagina(1); }, [clave]);
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  useEffect(() => { setPagina(p => (p > total ? total : p)); }, [total]);
  const actual = Math.min(pagina, total);
  const desde = (actual - 1) * porPagina;
  const hasta = Math.min(desde + porPagina, lista.length);
  const visibles = lista.slice(desde, hasta);
  const irA = i => { const n = Math.floor(i / porPagina) + 1; setPagina(Math.min(Math.max(n, 1), total)); };
  const pie = lista.length <= porPagina ? null : (
    <nav className="paginas" aria-label="Páginas">
      <button type="button" disabled={actual === 1} onClick={() => setPagina(p => Math.max(1, p - 1))}><ChevronLeft aria-hidden="true" />Anterior</button>
      <span aria-live="polite">{lista.length ? `${desde + 1}–${hasta} de ${lista.length}` : '0 de 0'}</span>
      <button type="button" disabled={actual === total} onClick={() => setPagina(p => Math.min(total, p + 1))}>Siguiente<ChevronRight aria-hidden="true" /></button>
    </nav>
  );
  return [visibles, pie, irA];
}
