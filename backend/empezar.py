"""Crea una copia limpia de la base para empezar a trabajar con información real.

    python empezar.py ORIGEN.db DESTINO.db [--sin-usuarios]

El origen solo se lee. En la copia se borra el historial de prueba y se conservan
mesas (con sus QR), carta, fotos, insumos, configuración y usuarios.
"""
import argparse
import hashlib
import hmac
import os
import secrets
import sqlite3
import sys
from pathlib import Path

# Los hijos van antes que las tablas de las que dependen.
BORRAR = ["gasto_fotos", "gastos", "pagos", "items", "pedidos", "cuentas", "dinero", "turnos", "movimientos"]
USUARIOS = ["cajeros", "meseros", "aseadores"]
CONSERVAR = ["config", "mesas", "fotos", "platos", "insumos"]
DEMO = ("caja@demo.com", "Demo2026")  # acceso de ejemplo de app.py: es público


def contar(c, tablas):
    return {t: c.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in tablas}


def huella(c, tablas, sin_usuarios):
    """Resumen del contenido que no debe cambiar (config se revisa aparte)."""
    h = hashlib.sha256()
    for t in tablas:
        cols = [x[1] for x in c.execute(f'PRAGMA table_info("{t}")')]
        if t == "mesas" and sin_usuarios:
            cols = [x for x in cols if x != "mesero_id"]
        for fila in c.execute(f'SELECT {",".join(cols)} FROM "{t}" ORDER BY id'):
            h.update(repr((t, fila)).encode())
    return h.hexdigest()


def es_clave_demo(guardada):
    """Comprueba el formato scrypt de werkzeug sin necesitar werkzeug."""
    try:
        metodo, sal, resumen = guardada.split("$")
        nombre, n, r, p = metodo.split(":")
        if nombre != "scrypt":
            return False
        n, r, p = int(n), int(r), int(p)
        calculado = hashlib.scrypt(DEMO[1].encode(), salt=sal.encode(), n=n, r=r, p=p, maxmem=132 * n * r * p).hex()
        return hmac.compare_digest(calculado, resumen)
    except ValueError:
        return False


def limpiar(c, sin_usuarios):
    """Devuelve (conteos antes, conteos después, avisos)."""
    tablas = [x[0] for x in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    raras = set(tablas) - {*BORRAR, *USUARIOS, *CONSERVAR}
    if raras:
        raise RuntimeError(f"Hay tablas que este programa no conoce: {', '.join(sorted(raras))}. Actualiza empezar.py primero.")
    faltan = {"config", "mesas", "platos", "fotos"} - set(tablas)
    if faltan:
        raise RuntimeError("El origen no parece una base de este sistema")
    avisos = []
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("BEGIN IMMEDIATE")
    antes = contar(c, tablas)
    fijas = [t for t in tablas if t != "config" and t not in BORRAR and not (sin_usuarios and t in USUARIOS)]
    previa = huella(c, fijas, sin_usuarios)

    for t in BORRAR:
        if t in tablas:
            c.execute(f'DELETE FROM "{t}"')
    if sin_usuarios:
        if "mesero_id" in [x[1] for x in c.execute("PRAGMA table_info(mesas)")]:
            c.execute("UPDATE mesas SET mesero_id=NULL")
        for t in USUARIOS:
            if t in tablas:
                c.execute(f'DELETE FROM "{t}"')

    # app.py firma las sesiones con este valor: al cambiarlo, todos deben volver a entrar.
    if not c.execute("UPDATE config SET valor=? WHERE clave='secreto'", (secrets.token_hex(32),)).rowcount:
        raise RuntimeError("El origen no tiene terminada su configuración. Abre el sistema una vez y vuelve a intentar.")
    cfg = dict(c.execute("SELECT clave, valor FROM config WHERE clave IN ('correo','clave')"))
    if es_clave_demo(cfg.get("clave", "")):
        if cfg.get("correo") == DEMO[0]:
            # Sin correo guardado, app.py crea el acceso del dueño con DUENO_CORREO y DUENO_CLAVE.
            c.execute("DELETE FROM config WHERE clave IN ('correo','clave')")
            avisos.append("El dueño tenía el acceso de ejemplo, que es público, y se quitó de la copia.\n"
                          "  Pon DUENO_CORREO y DUENO_CLAVE ANTES del primer arranque en internet; sin ellas nadie podrá entrar como dueño.\n"
                          "  En el computador, sin esas variables, vuelve a quedar el acceso de ejemplo.")
        else:
            avisos.append("La contraseña del dueño es la de ejemplo, que es pública. Cámbiala en Configuración ANTES de publicar.")

    if huella(c, fijas, sin_usuarios) != previa:
        raise RuntimeError("Cambió información que debía conservarse")
    if c.execute("PRAGMA foreign_key_check").fetchone():
        raise RuntimeError("Quedaron datos sin su registro principal (foreign_key_check)")
    despues = contar(c, tablas)
    c.execute("COMMIT")

    c.execute("VACUUM")  # también elimina del archivo los restos de lo borrado
    if c.execute("PRAGMA foreign_key_check").fetchone():
        raise RuntimeError("Falló foreign_key_check")
    if c.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise RuntimeError("Falló integrity_check")
    return antes, despues, avisos


def crear(origen, destino, sin_usuarios=False):
    origen, destino = Path(origen).resolve(), Path(destino).resolve()
    if not origen.is_file():
        raise RuntimeError(f"No existe el origen: {origen}")
    if origen == destino or (destino.exists() and os.path.samefile(origen, destino)):
        raise RuntimeError("El destino es el mismo archivo de origen")
    restos = [Path(f"{destino}{s}") for s in ("", "-wal", "-shm", "-journal")]
    for r in restos:
        if r.exists():
            raise RuntimeError(f"Ya existe {r}. Elige otro nombre; no se reemplaza nada.")
    if not destino.parent.is_dir():
        raise RuntimeError(f"No existe la carpeta {destino.parent}")

    destino.touch(exist_ok=False)
    o = d = None
    try:
        o = sqlite3.connect(f"{origen.as_uri()}?mode=ro", uri=True, timeout=10)
        d = sqlite3.connect(destino, timeout=10, isolation_level=None)
        o.backup(d)
        d.execute("PRAGMA journal_mode=DELETE")  # un solo archivo; app.py vuelve a activar WAL al arrancar
        resultado = limpiar(d, sin_usuarios)
        d.close()
        sobran = [r.name for r in restos[1:] if r.exists()]
        if sobran:
            raise RuntimeError(f"Quedaron archivos sueltos: {', '.join(sobran)}")
        return resultado
    except BaseException:
        if d:
            d.close()
        for r in restos:
            r.unlink(missing_ok=True)  # todos los creó este programa
        raise
    finally:
        if o:
            o.close()


def main():
    p = argparse.ArgumentParser(description="Crea una copia limpia para empezar con información real. El origen no se modifica.")
    p.add_argument("origen")
    p.add_argument("destino")
    p.add_argument("--sin-usuarios", action="store_true", help="quita también cajeros, meseros y aseadores")
    a = p.parse_args()
    try:
        antes, despues, avisos = crear(a.origen, a.destino, a.sin_usuarios)
    except (RuntimeError, sqlite3.Error, OSError) as e:
        print(f"No se creó la copia: {e}", file=sys.stderr)
        return 1
    print(f"{'Tabla':<14}{'Antes':>8}{'Después':>10}")
    for t in antes:
        print(f"{t:<14}{antes[t]:>8}{despues[t]:>10}")
    print(f"\nCopia lista y revisada: {Path(a.destino).resolve()}\nEl origen no se modificó. Todos deben volver a entrar.")
    for x in avisos:
        print(f"\nATENCIÓN: {x}")
    return 0


if __name__ == "__main__":
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(errors="replace")
    sys.exit(main())
