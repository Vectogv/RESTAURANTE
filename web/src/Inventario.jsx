import { useState } from 'react';
import { api, CAMPO_PESOS, Dialogo, miles, pesos, useAviso, useConsulta } from './comun.jsx';
import { usePaginas } from './Paginas.jsx';

const SUGERIDAS = ['Carnes', 'Verduras y frutas', 'Granos y abarrotes', 'Lácteos', 'Bebidas', 'Utensilios de cocina', 'Aseo'];
const TIPOS = { inicial: 'Inicial', compra: 'Compra', uso: 'Uso', daño: 'Daño o pérdida', conteo: 'Conteo' };
const cant = n => n.toLocaleString('es-CO', { maximumFractionDigits: 3 });
const signo = n => (n < 0 ? '−' : '') + pesos(Math.abs(n));
/** Acepta coma o punto decimal. Vacío es 0. */
const decimal = t => { const n = Number((t || '0').trim().replace(',', '.')); if (!Number.isFinite(n)) throw new Error(`"${t}" no es una cantidad válida`); return n; };
/** El costo por gramo o mililitro puede tener centavos: 0,3 o 1.250,75. */
const conComa = (n, max) => { const [e, c] = String(+n.toFixed(max)).split('.'); return miles(e) + (c ? `,${c}` : ''); };
const costoUnidad = t => { const n = Number((t || '0').replace(/\./g, '').replace(',', '.')); if (!Number.isFinite(n)) throw new Error(`"${t}" no es un costo válido`); return n; };
const CAMPO_COSTO = { inputMode: 'decimal', autoComplete: 'off', onInput: e => {
  const [entero, ...resto] = e.target.value.replace(/[^\d,]/g, '').split(',');
  e.target.value = (entero && miles(+entero.slice(0, 9))) + (resto.length ? `,${resto.join('').slice(0, 4)}` : '');
} };
const dinero = t => +(t || '').replace(/\D/g, '');

function Formulario({ titulo, cerrar, enviar, boton, children }) {
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const mandar = async e => {
    e.preventDefault(); setError(''); setOcupado(true);
    try { await enviar(Object.fromEntries(new FormData(e.target))); } catch (x) { setError(x.message); setOcupado(false); }
  };
  return <Dialogo alCerrar={cerrar}><h2>{titulo}</h2><form className="pila" onSubmit={mandar}>{children}
    {error && <p className="nota" role="alert">{error}</p>}<button className="primario" disabled={ocupado}>{boton}</button><button type="button" onClick={cerrar}>Cancelar</button></form></Dialogo>;
}

function Articulo({ i, d, listo, cerrar }) {
  const cats = [...new Set([...SUGERIDAS, ...d.insumos.map(x => x.categoria)])];
  return <Formulario titulo={i.id ? `Editar ${i.nombre}` : 'Agregar artículo'} boton="Guardar" cerrar={cerrar} enviar={async f => {
    await api('/api/admin/insumo', { ...f, id: i.id, costo: costoUnidad(f.costo), minimo: decimal(f.minimo), cantidad: decimal(f.cantidad) }); listo('Artículo guardado');
  }}>
    <label>Categoría<input name="categoria" list="cat-ins" maxLength="40" required defaultValue={i.categoria} /></label><datalist id="cat-ins">{cats.map(c => <option key={c} value={c} />)}</datalist>
    <label>Nombre<input name="nombre" maxLength="80" required defaultValue={i.nombre} placeholder="Carne de res" /></label>
    <label>Se mide en<select name="unidad" defaultValue={i.unidad || 'unidad'}>{d.unidades.map(u => <option key={u}>{u}</option>)}</select></label>
    {!i.id && <label>Cantidad que hay ahora<input name="cantidad" inputMode="decimal" /></label>}
    <label>Costo por unidad de medida (COP)<input name="costo" {...CAMPO_COSTO} defaultValue={i.costo == null ? '' : conComa(i.costo, 4)} /></label>
    <label>Avisar cuando queden<input name="minimo" inputMode="decimal" defaultValue={i.minimo} /></label></Formulario>;
}

function Movimiento({ i, tipoInicial, listo, cerrar }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const compra = tipo === 'compra';
  return <Formulario titulo={i.nombre} boton={compra ? 'Registrar compra' : 'Registrar salida'} cerrar={cerrar} enviar={async f => {
    await api(`/api/admin/insumo/${i.id}/movimiento`, { tipo, cantidad: decimal(f.cantidad), total: dinero(f.total), nota: f.nota, de_caja: false }); listo('Movimiento registrado');
  }}>
    <p>Hay {cant(i.cantidad)} {i.unidad}.</p>
    {!compra && <label>Motivo<select value={tipo} onChange={e => setTipo(e.target.value)}><option value="uso">Uso en cocina</option><option value="daño">Daño o pérdida</option></select></label>}
    <label>Cantidad ({i.unidad})<input name="cantidad" inputMode="decimal" required /></label>
    {compra && <label>Total pagado (COP)<input name="total" {...CAMPO_PESOS} required /></label>}
    <label>Nota (opcional)<input name="nota" maxLength="140" /></label></Formulario>;
}

function Conteo({ d, listo, cancelar, avisar }) {
  const [n, setN] = useState({});
  const [ocupado, setOcupado] = useState(false);
  const dif = i => { if (!n[i.id]?.trim()) return null; try { return Math.round((decimal(n[i.id]) - i.cantidad) * 1000) / 1000; } catch { return NaN; } };
  const enviar = async e => {
    e.preventDefault(); setOcupado(true);
    try {
      const lineas = d.insumos.filter(i => n[i.id]?.trim()).map(i => ({ id: i.id, contado: decimal(n[i.id]) }));
      const r = await api('/api/admin/conteo', { lineas });
      listo(`Conteo guardado: ${r.contados} contados, ${r.ajustes} con diferencia (${signo(r.valor)})`);
    } catch (x) { avisar(x.message, true); setOcupado(false); }
  };
  return <form className="tarjeta pila" onSubmit={enviar}><h2>Conteo de inventario</h2><p>Escribe lo que cuentes. Lo que dejes vacío no cambia.</p>
    <div className="desliza"><table className="tabla"><thead><tr><th>Artículo</th><th>Sistema</th><th>Contado</th><th>Diferencia</th></tr></thead><tbody>
      {d.insumos.map(i => { const x = dif(i); return <tr key={i.id}><td><b>{i.nombre}</b><br /><span className="suave">{i.categoria}</span></td><td className="num">{cant(i.cantidad)} {i.unidad}</td>
        <td><input className="corto" inputMode="decimal" aria-label={`Contado de ${i.nombre}`} value={n[i.id] || ''} onChange={e => setN({ ...n, [i.id]: e.target.value })} /></td>
        <td className="num">{x === null ? '' : Number.isNaN(x) ? 'No válido' : <span className={x < 0 ? 'nota' : ''}>{x > 0 && '+'}{cant(x)}</span>}</td></tr>; })}
    </tbody></table></div>
    <div className="grupo-botones"><button className="primario" disabled={ocupado || !Object.values(n).some(v => v.trim())}>Guardar conteo</button><button type="button" onClick={cancelar}>Cancelar</button></div></form>;
}

export default function Inventario() {
  const [d, recargar, error] = useConsulta('/api/admin/insumos', true);
  const [dlg, setDlg] = useState(null);
  const [conteo, setConteo] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [aviso, avisar] = useAviso();
  const lista = (d?.insumos || []).filter(i => !filtro || i.categoria === filtro);
  const [visibles, pie] = usePaginas(lista, 20, filtro);
  const movimientos = d?.movimientos || [];
  const [movVisibles, pieMov] = usePaginas(movimientos, 10, 'mov');
  if (!d) return <main>{error ? error.message : 'Cargando…'}</main>;
  const listo = t => { setDlg(null); setConteo(false); recargar(); avisar(t); };
  const cerrar = () => setDlg(null);
  const quitar = async i => { if (!confirm(`¿Quitar ${i.nombre} del inventario?`)) return; try { await api(`/api/admin/insumo/${i.id}/quitar`, {}); listo('Artículo quitado'); } catch (e) { avisar(e.message, true); } };
  return <main className="pila">{aviso}<div className="fila"><h1>Inventario</h1><div className="grupo-botones">
    {!conteo && d.insumos.length > 0 && <button onClick={() => setConteo(true)}>Hacer conteo</button>}<button className="primario" onClick={() => setDlg(['articulo', {}])}>Agregar artículo</button></div></div>
    {error && <p className="nota">{error.message}</p>}
    {conteo ? <Conteo d={d} listo={listo} avisar={avisar} cancelar={() => setConteo(false)} /> : !d.insumos.length ?
      <p className="tarjeta">Todavía no hay artículos. Agrega carnes, verduras, utensilios y todo lo que quieras controlar.</p> : <section className="tarjeta pila">
        <div className="fila"><label>Categoría<select value={filtro} onChange={e => setFiltro(e.target.value)}><option value="">Todas</option>{[...new Set(d.insumos.map(i => i.categoria))].map(c => <option key={c}>{c}</option>)}</select></label>
          <span>Valor: <b className="num">{pesos(Math.round(lista.reduce((s, i) => s + i.cantidad * i.costo, 0)))}</b></span></div>
        <div className="desliza"><table className="tabla"><thead><tr><th>Artículo</th><th>Hay</th><th>Costo</th><th>Valor</th><th></th></tr></thead><tbody>
          {visibles.map(i => <tr key={i.id}><td><b>{i.nombre}</b><br /><span className="suave">{i.categoria}</span></td>
            <td className="num">{cant(i.cantidad)} {i.unidad}{i.cantidad <= i.minimo && <div className="nota">Por acabarse</div>}</td><td className="num">${conComa(i.costo, 2)} COP</td><td className="num">{pesos(Math.round(i.cantidad * i.costo))}</td>
            <td className="num"><button onClick={() => setDlg(['compra', i])}>Compra</button> <button onClick={() => setDlg(['uso', i])}>Salida</button> <button onClick={() => setDlg(['articulo', i])}>Editar</button> <button className="peligro" onClick={() => quitar(i)}>Quitar</button></td></tr>)}
        </tbody></table></div>
        {pie}</section>}
    {!conteo && movimientos.length > 0 && <section className="tarjeta desliza"><h2>Últimos movimientos</h2><table className="tabla"><thead><tr><th>Fecha</th><th>Artículo</th><th>Tipo</th><th>Cantidad</th><th>Valor</th></tr></thead><tbody>
      {movVisibles.map(m => <tr key={m.id}><td className="num">{m.creado.slice(0, 16)}</td><td>{m.nombre}{m.nota && <><br /><span className="suave">{m.nota}</span></>}</td><td>{TIPOS[m.tipo]}</td><td className="num">{m.cantidad > 0 && '+'}{cant(m.cantidad)} {m.unidad}</td><td className="num">{signo(m.valor)}</td></tr>)}</tbody></table>{pieMov}</section>}
    {dlg?.[0] === 'articulo' && <Articulo i={dlg[1]} d={d} listo={listo} cerrar={cerrar} />}
      {(dlg?.[0] === 'compra' || dlg?.[0] === 'uso') && <Movimiento tipoInicial={dlg[0]} i={dlg[1]} listo={listo} cerrar={cerrar} />}</main>;
}
