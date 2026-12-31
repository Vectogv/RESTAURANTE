"""Sistema de restaurante: menú por QR, tickets de cocina y caja."""
import gzip
import os
import re
import secrets
import socket
import sqlite3
import threading
import time
from statistics import median
from datetime import date, datetime, timedelta
from functools import lru_cache, wraps

import segno
from flask import Flask, Response, g, jsonify, request, send_from_directory, session
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

AQUI = os.path.dirname(os.path.abspath(__file__))
DB = os.environ.get("RESTAURANTE_DB", os.path.join(AQUI, "restaurante.db"))
PUERTO = int(os.environ.get("PORT", "8080"))
WEB = os.path.join(AQUI, "..", "web", "dist")
ESTADOS = ["nuevo", "preparando", "listo", "entregado"]
PUBLICO = os.environ.get("COOKIE_SEGURA") == "1"  # publicado en internet, detrás de Railway y Vercel
# Acceso inicial del dueño; se cambia en Ajustes. En internet nunca se usa la clave de ejemplo.
DEMO = (os.environ.get("DUENO_CORREO", "caja@demo.com").strip().lower(),
        os.environ.get("DUENO_CLAVE") or (secrets.token_urlsafe(12) if PUBLICO else "Demo2026"))
METODOS = ["Efectivo", "Tarjeta", "Transferencia"]  # Tarjeta solo por cobros viejos: ya no se recibe
METODOS_COBRO = ["Efectivo", "Transferencia"]
UNIDADES = ["unidad", "kg", "g", "litro", "ml", "paquete"]
SALIDAS = ["gasto", "compra", "retiro"]  # solo "gasto" resta de la ganancia
CATEGORIAS_GASTO = ["energia", "agua", "gas", "arriendo", "internet", "nomina", "impuestos", "otros"]

ESQUEMA = """
CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mesas (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
  activa INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS fotos (id INTEGER PRIMARY KEY, jpeg BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS platos (
  id INTEGER PRIMARY KEY, categoria TEXT NOT NULL, nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '', precio INTEGER NOT NULL,
  disponible INTEGER NOT NULL DEFAULT 1, activo INTEGER NOT NULL DEFAULT 1,
  stock INTEGER CHECK (stock >= 0),  -- NULL: no se lleva inventario de este plato
  foto INTEGER REFERENCES fotos(id));
CREATE TABLE IF NOT EXISTS cuentas (
  id INTEGER PRIMARY KEY, mesa_id INTEGER NOT NULL REFERENCES mesas(id),
  abierta TEXT NOT NULL, cerrada TEXT, metodo TEXT, total INTEGER, recibido INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS una_cuenta_abierta ON cuentas(mesa_id) WHERE cerrada IS NULL;
CREATE TABLE IF NOT EXISTS pedidos (
  id INTEGER PRIMARY KEY, cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
  clave TEXT NOT NULL UNIQUE, estado TEXT NOT NULL DEFAULT 'nuevo', creado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY, pedido_id INTEGER NOT NULL REFERENCES pedidos(id),
  plato_id INTEGER NOT NULL REFERENCES platos(id), nombre TEXT NOT NULL,
  precio INTEGER NOT NULL, cantidad INTEGER NOT NULL, nota TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS meseros (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, pin TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS cajeros (
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT NOT NULL, clave TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
CREATE UNIQUE INDEX IF NOT EXISTS un_correo_por_cajero ON cajeros(correo) WHERE activo=1;
CREATE TABLE IF NOT EXISTS aseadores (  -- personal que no entra al sistema
  id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS insumos (
  id INTEGER PRIMARY KEY, categoria TEXT NOT NULL, nombre TEXT NOT NULL, unidad TEXT NOT NULL,
  cantidad REAL NOT NULL DEFAULT 0, costo INTEGER NOT NULL DEFAULT 0,  -- costo promedio por unidad
  minimo REAL NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS movimientos (  -- historial del inventario; cantidad es la diferencia
  id INTEGER PRIMARY KEY, insumo_id INTEGER NOT NULL REFERENCES insumos(id), tipo TEXT NOT NULL,
  cantidad REAL NOT NULL, valor INTEGER NOT NULL DEFAULT 0, nota TEXT NOT NULL DEFAULT '', creado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS turnos (  -- de la apertura al cierre de la caja
  id INTEGER PRIMARY KEY, abierto TEXT NOT NULL, base INTEGER NOT NULL,
  cerrado TEXT, esperado INTEGER, contado INTEGER);
CREATE TABLE IF NOT EXISTS dinero (  -- turno_id NULL: no se pagó con efectivo de la caja
  id INTEGER PRIMARY KEY, turno_id INTEGER REFERENCES turnos(id), tipo TEXT NOT NULL,
  monto INTEGER NOT NULL, motivo TEXT NOT NULL, creado TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS gastos (
  id INTEGER PRIMARY KEY, categoria TEXT NOT NULL, descripcion TEXT NOT NULL DEFAULT '',
  monto INTEGER NOT NULL, fecha TEXT NOT NULL, mes TEXT NOT NULL,
  pagado INTEGER NOT NULL DEFAULT 0, mensual INTEGER NOT NULL DEFAULT 0,
  por_confirmar INTEGER NOT NULL DEFAULT 0, serie TEXT, quitado INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS gasto_fotos (id INTEGER PRIMARY KEY, gasto_id INTEGER NOT NULL REFERENCES gastos(id), jpeg BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS pagos (
  id INTEGER PRIMARY KEY, cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
  metodo TEXT NOT NULL, monto INTEGER NOT NULL, recibido INTEGER, referencia TEXT);
CREATE TABLE IF NOT EXISTS dinero_fotos (  -- recibo de un gasto pagado con la caja
  dinero_id INTEGER PRIMARY KEY REFERENCES dinero(id), jpeg BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS envios (  -- lo ya guardado, por si el aparato repite el envío al fallar la conexión
  clave TEXT PRIMARY KEY, respuesta TEXT NOT NULL, creado TEXT NOT NULL);
"""
# Columnas agregadas después de la primera versión
COLUMNAS = [("platos", "chef", "INTEGER NOT NULL DEFAULT 0"), ("platos", "alergenos", "TEXT NOT NULL DEFAULT ''"),
            ("platos", "especial", "INTEGER NOT NULL DEFAULT 0"), ("platos", "oculto", "INTEGER NOT NULL DEFAULT 0"),
            ("platos", "orden", "INTEGER"),
            ("platos", "costo", "INTEGER"), ("items", "costo", "INTEGER"),
            ("pedidos", "mesero_id", "INTEGER REFERENCES meseros(id)"),
            ("cuentas", "turno_id", "INTEGER REFERENCES turnos(id)"), ("cuentas", "cobro", "TEXT"), ("cuentas", "referencia", "TEXT"),
            # mesas.mesero_id: quién atiende la mesa; pedidos.atiende_id: a quién se le cuenta esa venta
            ("mesas", "mesero_id", "INTEGER REFERENCES meseros(id)"), ("pedidos", "atiende_id", "INTEGER REFERENCES meseros(id)"),
            ("turnos", "abrio", "TEXT"), ("turnos", "cerro", "TEXT"), ("turnos", "transferencias", "INTEGER"),
            ("turnos", "transf_contado", "INTEGER"), ("dinero", "quien", "TEXT"),
            ("dinero", "persona_tipo", "TEXT"), ("dinero", "persona_id", "INTEGER"),  # a quién del personal se le pagó
            ("turnos", "cajero_id", "INTEGER REFERENCES cajeros(id)"),
            ("turnos", "resuelto", "TEXT"), ("turnos", "resuelto_motivo", "TEXT"),  # el dueño disolvió lo pendiente
            ("cuentas", "propina", "INTEGER NOT NULL DEFAULT 0"),
            # Lo que revisa el dueño. visto_bueno: NULL sin revisar, 1 aprobado (o llegó al banco), 0 rechazado (o no llegó)
            ("pagos", "visto_bueno", "INTEGER"), ("dinero", "visto_bueno", "INTEGER"), ("dinero", "rechazo", "TEXT"),
            ("cajeros", "base", "INTEGER"), ("turnos", "base_asignada", "INTEGER"),  # lo que el dueño dice que entregó
            ("turnos", "mesas_sin_cobrar", "TEXT"), ("turnos", "entrega_a", "TEXT"), ("turnos", "queda", "INTEGER"),
            ("turnos", "recibido", "INTEGER"), ("turnos", "recibido_en", "TEXT"),
            ("turnos", "descuadre_visto", "TEXT"),  # el dueño ya se enteró de que faltó o sobró
            ("turnos", "resuelto_falta", "INTEGER"), ("turnos", "resuelto_banco", "INTEGER"),  # cuánto quedó resuelto: lo nuevo se suma aparte
            ("pedidos", "anulado_por", "TEXT"), ("pedidos", "anulado_motivo", "TEXT"), ("pedidos", "anulado_en", "TEXT"),
            ("pedidos", "empezado", "TEXT"), ("pedidos", "listo_en", "TEXT"), ("pedidos", "entregado_en", "TEXT"),
            ("pedidos", "avisar", "INTEGER NOT NULL DEFAULT 0"), ("pedidos", "visto", "TEXT")]  # no lo creó la caja: hay que avisarle; cuándo lo vio

ORDEN = "orden IS NULL, orden, id"  # los platos nuevos van al final de su categoría

# Menú de ejemplo: se reemplaza desde la pantalla Menú
EJEMPLO = [
    ("Entradas", "Empanadas (3 unidades)", "Con ají de la casa", 9000),
    ("Entradas", "Patacones con hogao", "", 11000),
    ("Platos fuertes", "Bandeja paisa", "Fríjol, arroz, carne, chicharrón, huevo y plátano", 32000),
    ("Platos fuertes", "Pechuga a la plancha", "Con arroz, papa y ensalada", 25000),
    ("Platos fuertes", "Trucha al ajillo", "Con patacón y ensalada", 30000),
    ("Bebidas", "Limonada natural", "", 7000),
    ("Bebidas", "Gaseosa", "", 5000),
    ("Postres", "Tres leches", "", 10000),
]

app = Flask(__name__, static_folder=None)
app.config.update(SESSION_COOKIE_SAMESITE="Lax", MAX_CONTENT_LENGTH=2 * 1024 * 1024,
                  SESSION_COOKIE_SECURE=PUBLICO)
if PUBLICO:
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)
app.json.ensure_ascii = False


# ---------- base de datos ----------
def conectar():
    c = sqlite3.connect(DB, timeout=10, isolation_level=None)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    return c


def db():
    if "db" not in g:
        g.db = conectar()
    return g.db


@app.teardown_appcontext
def cerrar_db(_):
    c = g.pop("db", None)
    if c:
        c.close()  # una transacción sin COMMIT se revierte aquí


def transaccion(f):
    """Serializa las escrituras; si algo falla no queda nada a medias.

    Si un envío se guardó pero la respuesta se perdió, el aparato lo repite con la misma marca (X-Envio):
    se devuelve la respuesta de antes y no se guarda dos veces."""
    @wraps(f)
    def w(*a, **k):
        db().execute("BEGIN IMMEDIATE")
        marca = request.headers.get("X-Envio", "") if request.method == "POST" else ""
        clave = marca and f"{session.get('rol')}|{session.get('persona')}|{request.path}|{marca[:64]}"
        if clave:
            previo = db().execute("SELECT respuesta FROM envios WHERE clave=?", (clave,)).fetchone()
            if previo:
                db().execute("COMMIT")
                return Response(previo["respuesta"], mimetype="application/json")
        r = f(*a, **k)
        if clave:
            db().execute("DELETE FROM envios WHERE creado<?", ((datetime.now() - timedelta(days=2)).strftime("%Y-%m-%d %H:%M:%S"),))
            db().execute("INSERT INTO envios(clave,respuesta,creado) VALUES(?,?,?)", (clave, r.get_data(as_text=True), ahora()))
        db().execute("COMMIT")
        if request.method == "POST":  # algunas consultas también escriben; avisar por ellas sería un ciclo sin fin
            avisar_cambio()
        return r
    return w


def lectura(f):
    """Todas las cifras de una pantalla salen del mismo instante, aunque alguien cobre mientras se calculan."""
    @wraps(f)
    def w(*a, **k):
        db().execute("BEGIN")
        r = f(*a, **k)
        db().execute("COMMIT")
        return r
    return w


# ---------- tiempo real ----------
# Las pantallas dejan una petición esperando y el servidor la responde apenas alguien guarda algo.
# Funciona con un solo proceso, que es como corre este sistema.
ARRANQUE = secrets.token_hex(4)
ESPERA_SEG, ESPERAS_MAX, HILOS = 25, 90, 120
cambio, cambios, esperando = threading.Condition(), 0, 0


MIRANDO_SEG = 150
mirando = {}  # mesa -> último momento en que un cliente tuvo la carta abierta; no hace falta guardarlo en la base


def con_carta_abierta():
    """Mesas donde alguien está viendo la carta. El celular se reporta cada 30 s mientras la tenga a la vista."""
    limite = time.monotonic() - MIRANDO_SEG
    return {m for m, visto in list(mirando.items()) if visto > limite}


def avisar_cambio():
    global cambios
    with cambio:
        cambios += 1
        cambio.notify_all()


@app.get("/api/cambio")
def api_cambio():
    """Responde cuando la versión deja de ser `v`. No trae datos, solo avisa; si hay demasiados esperando, responde ya."""
    global esperando
    v = request.args.get("v", "")
    # El personal también se entera de quién abrió o dejó la carta; a los demás clientes no les importa.
    personal = session.get("rol") in ("caja", "cajero", "mesero")
    actual = lambda: f"{ARRANQUE}-{cambios}" + ("-" + ".".join(map(str, sorted(con_carta_abierta()))) if personal else "")
    with cambio:
        lleno = esperando >= ESPERAS_MAX
        if v == actual() and not lleno and request.args.get("ya") != "1":
            esperando += 1
            se_fue = request.environ.get("waitress.client_disconnected", lambda: False)
            limite = time.monotonic() + ESPERA_SEG
            try:
                # Cada segundo mira si la persona cerró la página, para no guardarle el puesto.
                while v == actual() and time.monotonic() < limite and not se_fue():
                    cambio.wait(1)
            finally:
                esperando -= 1
        r = jsonify(v=actual(), lleno=lleno)
    r.headers["Cache-Control"] = "no-store"
    return r


def cfg(clave, defecto=""):
    r = db().execute("SELECT valor FROM config WHERE clave=?", (clave,)).fetchone()
    return r["valor"] if r else defecto


def guardar_cfg(c, clave, valor):
    c.execute("INSERT INTO config VALUES(?,?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor",
              (clave, valor))


def con_cocina():
    """Si la cocina usa su pantalla y marca los pedidos. Apagada (lo normal), todo avanza solo."""
    return cfg("pantalla_cocina", "0") == "1"


def entregar_cobrados(c, cuenta=None):
    """Sin pantalla de cocina nadie marca los pedidos: al cobrar la cuenta quedan entregados."""
    c.execute("UPDATE pedidos SET estado='entregado', entregado_en=(SELECT cerrada FROM cuentas WHERE id=pedidos.cuenta_id) "
              "WHERE estado IN ('nuevo','preparando','listo') AND cuenta_id IN (SELECT id FROM cuentas WHERE cerrada IS NOT NULL"
              + (" AND id=?)" if cuenta else ")"), (cuenta,) if cuenta else ())


def ip_local():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("192.168.255.255", 1))  # no envía datos; solo elige la interfaz
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def ahora():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def iniciar():
    """Crea la base la primera vez. Devuelve los PIN iniciales si acaba de crearlos."""
    c = conectar()
    c.execute("PRAGMA journal_mode=WAL")
    c.executescript(ESQUEMA)
    for tabla, col, tipo in COLUMNAS:
        if col not in [x["name"] for x in c.execute(f"PRAGMA table_info({tabla})")]:
            c.execute(f"ALTER TABLE {tabla} ADD COLUMN {col} {tipo}")
    c.execute("DROP INDEX IF EXISTS un_turno_abierto")
    # Sin estos índices cada pantalla recorre toda la historia y el sistema se vuelve más lento cada mes
    for tabla, col in (("cuentas", "turno_id"), ("cuentas", "cerrada"), ("dinero", "turno_id"), ("dinero", "creado"), ("pagos", "cuenta_id"),
                       ("items", "pedido_id"), ("items", "plato_id"), ("pedidos", "cuenta_id"), ("pedidos", "estado"), ("pedidos", "creado"),
                       ("turnos", "cajero_id")):
        c.execute(f"CREATE INDEX IF NOT EXISTS por_{tabla}_{col} ON {tabla}({col})")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS un_turno_abierto_por_cajero ON turnos(cajero_id) WHERE cerrado IS NULL AND cajero_id IS NOT NULL")
    c.execute("CREATE UNIQUE INDEX IF NOT EXISTS un_gasto_mensual_por_serie ON gastos(serie, mes) WHERE serie IS NOT NULL")
    # Migración: turnos viejos sin cajero_id se asignan si 'abrio' coincide con un único cajero (máx 1 abierto por cajero)
    turnos_viejos = c.execute(
        "SELECT id, abrio, cerrado FROM turnos WHERE cajero_id IS NULL AND abrio IS NOT NULL AND TRIM(abrio)<>'' ORDER BY id").fetchall()
    for tv in turnos_viejos:
        cand = c.execute("SELECT id FROM cajeros WHERE nombre=?", (tv["abrio"],)).fetchall()
        if len(cand) != 1:
            continue
        cid = cand[0]["id"]
        if tv["cerrado"] is None:
            ya = c.execute("SELECT 1 FROM turnos WHERE cajero_id=? AND cerrado IS NULL AND id<>?", (cid, tv["id"])).fetchone()
            if ya:
                continue
        c.execute("UPDATE turnos SET cajero_id=? WHERE id=? AND cajero_id IS NULL", (cid, tv["id"]))
    # Migración: cuentas cobradas viejas sin pagos -> crear un pago por cuenta (una sola vez)
    viejas = c.execute(
        "SELECT c.id, c.metodo, c.total, c.recibido, c.referencia FROM cuentas c "
        "WHERE c.cerrada IS NOT NULL AND c.metodo IS NOT NULL AND c.metodo<>'Anulada' "
        "AND NOT EXISTS(SELECT 1 FROM pagos p WHERE p.cuenta_id=c.id)").fetchall()
    for x in viejas:
        metodo = x["metodo"] if x["metodo"] in METODOS else "Efectivo"
        monto = x["total"] or 0
        recibido = x["recibido"] if metodo == "Efectivo" else None
        ref = x["referencia"] if metodo == "Transferencia" else None
        c.execute("INSERT INTO pagos(cuenta_id,metodo,monto,recibido,referencia) VALUES(?,?,?,?,?)",
                  (x["id"], metodo, monto, recibido, ref))
    # Lo vendido antes de saber el costo toma el costo actual y ya no cambia más 
    c.execute("UPDATE items SET costo=(SELECT costo FROM platos WHERE id=items.plato_id) WHERE costo IS NULL "
              "AND EXISTS(SELECT 1 FROM platos WHERE id=items.plato_id AND costo IS NOT NULL)")
    fila = c.execute("SELECT valor FROM config WHERE clave='pantalla_cocina'").fetchone()
    if not fila or fila[0] != "1":
        entregar_cobrados(c)
    pines = None
    if not c.execute("SELECT 1 FROM config WHERE clave='secreto'").fetchone():
        pines = {"cocina": f"{secrets.randbelow(10**6):06d}"}
        c.execute("BEGIN")
        guardar_cfg(c, "secreto", secrets.token_hex(32))
        guardar_cfg(c, "nombre", "Mi Restaurante")
        guardar_cfg(c, "pin_cocina", generate_password_hash(pines["cocina"]))
        for n in range(1, 6):
            c.execute("INSERT INTO mesas(nombre,token) VALUES(?,?)", (f"Mesa {n}", secrets.token_urlsafe(9)))
        for n, plato in enumerate(EJEMPLO, 1):
            foto, ruta = None, os.path.join(AQUI, "ejemplo", f"{n}.jpg")
            if os.path.exists(ruta):
                with open(ruta, "rb") as f:
                    foto = c.execute("INSERT INTO fotos(jpeg) VALUES(?)", (f.read(),)).lastrowid
            c.execute("INSERT INTO platos(categoria,nombre,descripcion,precio,foto) VALUES(?,?,?,?,?)", (*plato, foto))
        c.execute("COMMIT")
    if not c.execute("SELECT 1 FROM config WHERE clave='correo'").fetchone():
        guardar_cfg(c, "clave", generate_password_hash(DEMO[1]))
        guardar_cfg(c, "correo", DEMO[0])
        c.execute("DELETE FROM config WHERE clave='pin_caja'")  # la caja ya no entra con PIN
    app.secret_key = c.execute("SELECT valor FROM config WHERE clave='secreto'").fetchone()[0]
    c.close()
    return pines


# ---------- utilidades ----------
class Error(Exception):
    def __init__(self, mensaje, codigo=400, **extra):
        self.mensaje, self.codigo, self.extra = mensaje, codigo, extra


@app.errorhandler(Error)
def al_fallar(e):
    return jsonify(error=e.mensaje, **e.extra), e.codigo


def datos():
    d = request.get_json()
    if not isinstance(d, dict):
        raise Error("Datos inválidos")
    return d


def texto(d, campo, maximo, obligatorio=True):
    v = d.get(campo, "")
    v = v.strip() if isinstance(v, str) else ""
    if obligatorio and not v:
        raise Error(f"Falta: {campo}")
    if len(v) > maximo:
        raise Error(f"Demasiado largo: {campo}")
    return v


def entero(v, minimo, maximo, que):
    if type(v) is not int or not minimo <= v <= maximo:
        raise Error(f"Valor inválido: {que}")
    return v


def mesero_actual():
    return persona_actual() if session.get("rol") == "mesero" else None


def persona_actual():
    """El mesero o cajero de esta sesión, o None si ya le quitaron el acceso."""
    tabla = {"mesero": "meseros", "cajero": "cajeros"}.get(session.get("rol"))
    return tabla and db().execute(f"SELECT id, nombre FROM {tabla} WHERE id=? AND activo=1", (session.get("persona"),)).fetchone()


def quien_soy():
    p = persona_actual()
    return p["nombre"] if p else "Administrador"


def minutos_turno(t):
    """Los cuenta el servidor: el reloj del aparato puede estar mal. Al abrir la caja va el minuto 1."""
    return max(0, int((datetime.now() - datetime.fromisoformat(t["abierto"])).total_seconds() // 60)) + 1


def turno_abierto(cajero_id=None):
    if cajero_id is None:
        if session.get("rol") != "cajero":
            return None
        cajero_id = session.get("persona")
    return db().execute("SELECT * FROM turnos WHERE cerrado IS NULL AND cajero_id=?", (cajero_id,)).fetchone()


def dueno_del_pin(pin):
    """(rol, id del mesero) a quien pertenece el PIN, o None."""
    if check_password_hash(cfg("pin_cocina"), pin):
        return "cocina", None
    for m in db().execute("SELECT id, pin FROM meseros WHERE activo=1").fetchall():
        if check_password_hash(m["pin"], pin):
            return "mesero", m["id"]
    return None


def pin_nuevo(d, campo):
    pin = texto(d, campo, 12)
    minimo = 6 if PUBLICO else 4  # en internet un PIN corto se adivina
    if not (pin.isascii() and pin.isdigit() and len(pin) >= minimo):
        raise Error(f"El PIN debe tener de {minimo} a 12 números")
    if dueno_del_pin(pin):
        raise Error("Ese PIN ya está en uso. Elige otro.", 409)
    return generate_password_hash(pin)


def requiere(*roles):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            rol = session.get("rol")
            if not rol:
                raise Error("Vuelve a ingresar el PIN", 401)
            # Quitar a un mesero o cajero le cierra el acceso de inmediato
            if rol in ("mesero", "cajero") and not persona_actual():
                session.clear()
                raise Error("Vuelve a ingresar el PIN", 401)
            if rol not in roles:
                raise Error("No tienes permiso para hacer esto", 403)
            return f(*a, **k)
        return w
    return deco


def pedidos_con_items(where, args=()):
    filas = db().execute(
        "SELECT p.id, p.estado, p.creado, p.cuenta_id, m.nombre AS mesa, w.nombre AS mesero, "
        "p.anulado_por, p.anulado_motivo, p.anulado_en, p.empezado, c.cerrada IS NOT NULL AS pagado FROM pedidos p "
        "JOIN cuentas c ON c.id=p.cuenta_id JOIN mesas m ON m.id=c.mesa_id LEFT JOIN meseros w ON w.id=p.mesero_id "
        f"WHERE {where} ORDER BY p.id", args).fetchall()
    out = {p["id"]: {**dict(p), "items": [], "total": 0} for p in filas}
    # Los platos de todos los pedidos en una sola consulta (de a 500, el límite de SQLite es mayor)
    ids = list(out)
    for n in range(0, len(ids), 500):
        lote = ids[n:n + 500]
        for i in db().execute("SELECT pedido_id, plato_id, nombre, precio, cantidad, nota FROM items "
                              f"WHERE pedido_id IN ({','.join('?' * len(lote))}) ORDER BY id", lote):
            p, i = out[i["pedido_id"]], dict(i)
            del i["pedido_id"]
            p["items"].append(i)
            p["total"] += i["precio"] * i["cantidad"]
    return list(out.values())


def total_cuenta(cuenta_id):
    return db().execute(
        "SELECT COALESCE(SUM(i.precio*i.cantidad),0) FROM items i JOIN pedidos p ON p.id=i.pedido_id "
        "WHERE p.cuenta_id=? AND p.estado<>'anulado'", (cuenta_id,)).fetchone()[0]


# ---------- ingreso del personal ----------
fallos = {}  # (ip, cuenta) -> [intentos, bloqueado_hasta]


@app.get("/api/sesion")
def api_sesion():
    rol, m = session.get("rol"), persona_actual()
    if rol in ("mesero", "cajero") and not m or rol == "cocina" and not con_cocina():
        session.clear()
        rol = None
    return jsonify(rol=rol, persona=m["nombre"] if m else None, negocio=cfg("nombre"), correo=cfg("correo") if rol == "caja" else None, cocina=con_cocina())


@app.post("/api/entrar")
def api_entrar():
    """El dueño y los cajeros entran con correo y contraseña; cocina y meseros, con PIN."""
    d = datos()
    if "pin" in d:
        pin = texto(d, "pin", 12)
        valido = lambda: dueno_del_pin(pin)
    else:
        correo, clave = texto(d, "correo", 120).lower(), d.get("clave")
        if not isinstance(clave, str) or not 0 < len(clave) <= 200:
            raise Error("Escribe la contraseña")
        def valido():
            if correo == cfg("correo"):
                return check_password_hash(cfg("clave"), clave) and ("caja", None)
            c = db().execute("SELECT id, clave FROM cajeros WHERE correo=? AND activo=1", (correo,)).fetchone()
            # Se compara siempre algo: así la demora no revela qué correos existen.
            return check_password_hash(c["clave"] if c else cfg("clave"), clave) and c and ("cajero", c["id"])
    # Por conexión y por cuenta: en internet todos llegan por la misma dirección y uno no debe bloquear a los demás.
    quien_intenta = (request.remote_addr, "pin" if "pin" in d else correo)
    if len(fallos) > 5000:
        fallos.clear()
    f = fallos.setdefault(quien_intenta, [0, 0])
    if time.time() < f[1]:
        raise Error("Demasiados intentos. Espera un minuto.", 429)
    quien = valido()
    if quien and quien[0] == "cocina" and not con_cocina():
        raise Error("La pantalla de cocina está apagada. El dueño la enciende en Configuración.", 403)
    if quien:
        fallos.pop(quien_intenta, None)
        session.clear()
        session["rol"], session["persona"] = quien
        return jsonify(rol=quien[0])
    f[0] += 1
    if f[0] >= 5:
        f[0], f[1] = 0, time.time() + 60
    raise Error("PIN incorrecto" if "pin" in d else "Correo o contraseña incorrectos", 403)


@app.post("/api/salir")
def api_salir():
    datos()
    session.clear()
    return jsonify(ok=True)


# ---------- cliente ----------
def mesa_por_token(token):
    m = db().execute("SELECT * FROM mesas WHERE token=? AND activa=1", (token,)).fetchone()
    if not m:
        raise Error("Este código QR no es válido. Pide ayuda al personal.", 404)
    return m


@app.get("/api/mesa/<token>")
def api_mesa(token):
    m = mesa_por_token(token)
    if not session.get("rol") and m["id"] in con_carta_abierta():
        mirando[m["id"]] = time.monotonic()  # sigue ahí
    platos = [dict(p) for p in db().execute(
        "SELECT id,categoria,nombre,descripcion,precio,foto,stock,chef,especial,alergenos,(disponible AND COALESCE(stock,1)>0) AS disponible "
        f"FROM platos WHERE activo=1 AND oculto=0 ORDER BY {ORDEN}")]
    c = db().execute("SELECT id FROM cuentas WHERE mesa_id=? AND cerrada IS NULL", (m["id"],)).fetchone()
    return jsonify(negocio=cfg("nombre"), cocina=con_cocina(), mesa=m["nombre"], platos=platos, pedidos=pedidos_con_items("p.cuenta_id=?", (c["id"],)) if c else [],
                   total=total_cuenta(c["id"]) if c else 0)


@app.post("/api/mesa/<token>/abierta")
def api_carta_abierta(token):
    """El cliente acaba de abrir la carta. Solo se anota la mesa: nada de lo que mira."""
    datos()
    m = mesa_por_token(token)
    if not session.get("rol"):
        mirando[m["id"]] = time.monotonic()
        with cambio:  # despierta ya mismo las pantallas del mesero y de la caja
            cambio.notify_all()
    return jsonify(ok=True)


@app.get("/api/mesa/<token>/envio/<clave>")
def api_envio(token, clave):
    """Para cuando el celular mandó el pedido y se quedó sin respuesta: dice si sí llegó."""
    m = mesa_por_token(token)
    p = db().execute("SELECT p.id FROM pedidos p JOIN cuentas c ON c.id=p.cuenta_id WHERE p.clave=? AND c.mesa_id=?", (clave, m["id"])).fetchone()
    return jsonify(pedido=p["id"] if p else None)


@app.post("/api/mesa/<token>/pedido")
@transaccion
def api_pedir(token):
    m = mesa_por_token(token)
    d = datos()
    clave = texto(d, "clave", 64)
    # Si el celular reintenta el mismo envío, no se duplica el pedido.
    previo = db().execute("SELECT id FROM pedidos WHERE clave=?", (clave,)).fetchone()
    if previo:
        return jsonify(pedido=previo["id"])
    w = mesero_actual()
    if w and m["mesero_id"] not in (None, w["id"]):
        raise Error("Esa mesa la atiende otro mesero", 403)
    items = d.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 50:
        raise Error("El pedido está vacío")
    lineas = []
    for i in items:
        if not isinstance(i, dict):
            raise Error("Datos inválidos")
        pid = entero(i.get("plato"), 1, 2**31, "plato")
        cant = entero(i.get("cantidad"), 1, 30, "cantidad")
        p = db().execute("SELECT * FROM platos WHERE id=? AND activo=1 AND oculto=0", (pid,)).fetchone()
        if not p:
            raise Error("Un plato ya no está en el menú", 409)
        if not p["disponible"]:
            raise Error(f"{p['nombre']} se agotó. Quítalo para continuar.", 409)
        if p["stock"] is not None:
            if p["stock"] < cant:
                raise Error(f"Solo quedan {p['stock']} de {p['nombre']}", 409)
            db().execute("UPDATE platos SET stock=stock-? WHERE id=?", (cant, pid))
        # El precio siempre sale de la base, nunca del celular.
        lineas.append((pid, p["nombre"], p["precio"], cant, texto(i, "nota", 140, False), p["costo"]))
    c = db().execute("SELECT id FROM cuentas WHERE mesa_id=? AND cerrada IS NULL", (m["id"],)).fetchone()
    cuenta = c["id"] if c else db().execute(
        "INSERT INTO cuentas(mesa_id,abierta) VALUES(?,?)", (m["id"], ahora())).lastrowid
    # Lo que piden por el QR se le cuenta al mesero que atiende esa mesa.
    pedido = db().execute("INSERT INTO pedidos(cuenta_id,clave,creado,mesero_id,atiende_id,avisar) VALUES(?,?,?,?,?,?)",
                          (cuenta, clave, ahora(), w["id"] if w else None, w["id"] if w else m["mesero_id"], int(session.get("rol") not in ("caja", "cajero")))).lastrowid
    db().executemany("INSERT INTO items(pedido_id,plato_id,nombre,precio,cantidad,nota,costo) VALUES(?,?,?,?,?,?,?)",
                     [(pedido, *l) for l in lineas])
    if w and m["mesero_id"] is None:
        db().execute("UPDATE mesas SET mesero_id=? WHERE id=?", (w["id"], m["id"]))
    return jsonify(pedido=pedido)


# ---------- cocina ----------
@app.get("/api/cocina")
@requiere("cocina", "caja")
def api_cocina():
    return jsonify(pedidos=pedidos_con_items("p.estado IN ('nuevo','preparando','listo')"), ahora=ahora())


@app.post("/api/pedido/<int:pid>/estado")
@requiere("cocina", "caja", "mesero")
@transaccion
def api_estado(pid):
    d = datos()
    p = db().execute("SELECT p.estado, m.mesero_id FROM pedidos p JOIN cuentas c ON c.id=p.cuenta_id "
                     "JOIN mesas m ON m.id=c.mesa_id WHERE p.id=?", (pid,)).fetchone()
    if not p:
        raise Error("Pedido no encontrado", 404)
    if session["rol"] == "mesero" and p["mesero_id"] not in (None, session["persona"]):
        raise Error("Esa mesa la atiende otro mesero", 403)
    if session["rol"] == "mesero" and p["estado"] != "listo":
        raise Error("El mesero solo entrega pedidos listos", 403)
    # Solo avanza un paso; un doble toque o dos pantallas no saltan estados.
    if p["estado"] != d.get("desde") or p["estado"] not in ESTADOS[:-1]:
        raise Error("El pedido ya cambió de estado", 409)
    nuevo = ESTADOS[ESTADOS.index(p["estado"]) + 1]
    hora = {"preparando": "empezado", "listo": "listo_en", "entregado": "entregado_en"}[nuevo]
    db().execute(f"UPDATE pedidos SET estado=?, {hora}=? WHERE id=?", (nuevo, ahora(), pid))
    return jsonify(estado=nuevo)


@app.get("/api/pedido/<int:pid>")
@requiere("cocina", "caja", "cajero")
def api_pedido(pid):
    p = pedidos_con_items("p.id=?", (pid,))
    if not p:
        raise Error("Pedido no encontrado", 404)
    return jsonify(p[0])


# ---------- meseros ----------
@app.get("/api/mesero")
@requiere("mesero", "caja", "cajero")
def api_mesero():
    """El mesero ve sus mesas y las que nadie atiende, y sus ventas de hoy por mesa."""
    w = mesero_actual()
    mias, args = ("(m.mesero_id IS NULL OR m.mesero_id=?)", (w["id"],)) if w else ("1", ())
    viendo, platos, sin_ver, del_qr = con_carta_abierta(), {}, set(), []
    for x in db().execute("SELECT m.id, i.nombre, SUM(i.cantidad) AS cantidad FROM items i JOIN pedidos p ON p.id=i.pedido_id "
                          "JOIN cuentas c ON c.id=p.cuenta_id JOIN mesas m ON m.id=c.mesa_id WHERE c.cerrada IS NULL "
                          "AND p.estado<>'anulado' AND " + mias + " GROUP BY m.id, i.plato_id, i.nombre ORDER BY MIN(i.id)", args):
        platos.setdefault(x["id"], []).append({"nombre": x["nombre"], "cantidad": x["cantidad"]})
    for x in db().execute("SELECT p.id, p.mesero_id, p.visto, c.mesa_id FROM pedidos p JOIN cuentas c ON c.id=p.cuenta_id JOIN mesas m ON m.id=c.mesa_id "
                          "WHERE c.cerrada IS NULL AND p.estado='nuevo' AND p.avisar=1 AND " + mias + " ORDER BY p.id", args):
        if x["mesero_id"] is None:  # lo que tomó un mesero ya lo sabe él
            if not x["visto"]:
                sin_ver.add(x["mesa_id"])
            del_qr.append({"id": x["id"], "mesa": x["mesa_id"]})
    def situacion(m):
        if m["id"] in platos:
            return "pidiendo" if m["id"] in sin_ver else "pedido"
        return "carta" if m["id"] in viendo else "ocupada" if m["ocupada"] else "libre"
    return jsonify(
        ventas=[dict(v) for v in db().execute(
            "SELECT m.id, m.nombre, COUNT(DISTINCT p.id) AS pedidos, SUM(i.precio*i.cantidad) AS total FROM pedidos p "
            "JOIN items i ON i.pedido_id=p.id JOIN cuentas c ON c.id=p.cuenta_id JOIN mesas m ON m.id=c.mesa_id "
            "WHERE p.atiende_id=? AND p.estado<>'anulado' AND p.creado GLOB ? GROUP BY m.id ORDER BY m.id",
            (w["id"], ahora()[:10] + "*"))] if w else None,
        del_qr=del_qr,
        mesas=[{**dict(m), "situacion": situacion(m), "platos": platos.get(m["id"], [])} for m in db().execute(
            "SELECT m.id, m.nombre, m.token, c.id IS NOT NULL AS ocupada, c.abierta FROM mesas m "
            "LEFT JOIN cuentas c ON c.mesa_id=m.id AND c.cerrada IS NULL WHERE m.activa=1 AND " + mias + " ORDER BY m.id", args)],
        listos=pedidos_con_items("p.estado='listo' AND " + mias, args) if con_cocina() else [])


@app.get("/api/admin/meseros")
@requiere("caja")
def api_meseros():
    return jsonify(meseros=[dict(m) for m in db().execute(
        "SELECT w.id, w.nombre, w.activo, COUNT(DISTINCT p.id) AS hoy, COALESCE(SUM(i.precio*i.cantidad),0) AS ventas, "
        "(SELECT GROUP_CONCAT(nombre, ', ') FROM mesas WHERE mesero_id=w.id AND activa=1) AS mesas "
        "FROM meseros w LEFT JOIN pedidos p ON p.atiende_id=w.id "
        "AND p.estado<>'anulado' AND p.creado GLOB ? LEFT JOIN items i ON i.pedido_id=p.id "
        "GROUP BY w.id HAVING w.activo=1 OR hoy > 0 ORDER BY w.activo DESC, w.nombre", (ahora()[:10] + "*",))])


@app.post("/api/admin/mesero")
@requiere("caja")
@transaccion
def api_mesero_nuevo():
    d = datos()
    db().execute("INSERT INTO meseros(nombre,pin) VALUES(?,?)", (texto(d, "nombre", 40), pin_nuevo(d, "pin")))
    return jsonify(ok=True)


@app.post("/api/admin/mesero/<int:wid>/quitar")
@requiere("caja")
@transaccion
def api_quitar_mesero(wid):
    datos()
    db().execute("UPDATE meseros SET activo=0 WHERE id=?", (wid,))
    db().execute("UPDATE mesas SET mesero_id=NULL WHERE mesero_id=?", (wid,))
    return jsonify(ok=True)


def clave_nueva(d):
    clave = d.get("clave")
    if not isinstance(clave, str) or not 8 <= len(clave) <= 200:
        raise Error("La contraseña debe tener al menos 8 caracteres")
    return generate_password_hash(clave)


@app.get("/api/admin/cajeros")
@requiere("caja")
@lectura
def api_cajeros():
    return jsonify(cajeros=[{**dict(c), "pendientes": pendientes_cajero(c["id"])} for c in db().execute(
        "SELECT id, nombre, correo, base FROM cajeros WHERE activo=1 ORDER BY nombre").fetchall()])


def pendientes_cajero(cid):
    """Lo que impide quitar a un cajero: su caja abierta y los cierres donde faltó dinero que el dueño no ha resuelto."""
    pendientes = []
    for t in db().execute("SELECT * FROM turnos WHERE cajero_id=? AND (resuelto IS NULL OR resuelto_falta IS NOT NULL) ORDER BY id DESC", (cid,)).fetchall():
        p = {"turno": t["id"], "abierto": t["abierto"], "cerrado": t["cerrado"]}
        if t["cerrado"] is None:
            q = cuadre(t)
            pendientes.append({**p, "tipo": "abierta", "esperado": q["esperado"], "ventas": q["total_ventas"], "falta": 0, "falta_banco": 0})
            continue
        banco = max(0, (t["transferencias"] or 0) - t["transf_contado"]) if t["transf_contado"] is not None else 0
        no_llego, rechazado = rechazos(t["id"])
        # Un gasto rechazado debía seguir en la caja: si el dinero sobró en el conteo, no falta.
        falta = rechazado if t["contado"] is None else max(0, (t["esperado"] or 0) + rechazado - t["contado"])
        if t["recibido"] is not None:  # contó el dinero, pero entregó menos
            falta += max(0, t["contado"] - (t["queda"] or 0) - t["recibido"])
        falta, banco = max(0, falta - (t["resuelto_falta"] or 0)), max(0, max(banco, no_llego) - (t["resuelto_banco"] or 0))
        if falta or banco:
            pendientes.append({**p, "tipo": "faltante", "esperado": t["esperado"], "falta": falta, "falta_banco": banco})
    return pendientes


@app.post("/api/admin/cajero")
@requiere("caja")
@transaccion
def api_cajero_nuevo():
    d = datos()
    nombre, correo = texto(d, "nombre", 40), texto(d, "correo", 120).lower()
    if "@" not in correo or " " in correo:
        raise Error("Escribe un correo válido")
    if correo == cfg("correo") or db().execute("SELECT 1 FROM cajeros WHERE correo=? AND activo=1", (correo,)).fetchone():
        raise Error("Ese correo ya está en uso", 409)
    db().execute("INSERT INTO cajeros(nombre,correo,clave) VALUES(?,?,?)", (nombre, correo, clave_nueva(d)))
    return jsonify(ok=True)


@app.post("/api/admin/cajero/<int:cid>/base")
@requiere("caja")
@transaccion
def api_base_cajero(cid):
    """La base que el dueño le entrega; al abrir se compara con la que escribe el cajero."""
    v = datos().get("base")
    if not db().execute("UPDATE cajeros SET base=? WHERE id=? AND activo=1", (None if v is None else entero(v, 0, 10**9, "base"), cid)).rowcount:
        raise Error("Ese cajero ya no existe", 404)
    return jsonify(ok=True)


@app.post("/api/admin/cajero/<int:cid>/clave")
@requiere("caja")
@transaccion
def api_clave_cajero(cid):
    if not db().execute("UPDATE cajeros SET clave=? WHERE id=? AND activo=1", (clave_nueva(datos()), cid)).rowcount:
        raise Error("Ese cajero ya no existe", 404)
    return jsonify(ok=True)


@app.post("/api/admin/cajero/<int:cid>/quitar")
@requiere("caja")
@transaccion
def api_quitar_cajero(cid):
    datos()
    pendientes = pendientes_cajero(cid)
    if any(p["tipo"] == "abierta" for p in pendientes):
        raise Error("No puedes quitar un cajero con caja abierta. Primero ciérrala o resuélvela con un motivo.", 409)
    if pendientes:
        raise Error("Este cajero tiene dinero faltante sin resolver. Resuélvelo con un motivo antes de quitarlo.", 409)
    db().execute("UPDATE cajeros SET activo=0 WHERE id=?", (cid,))
    return jsonify(ok=True)


@app.post("/api/admin/cajero/<int:cid>/resolver")
@requiere("caja")
@transaccion
def api_resolver_pendiente(cid):
    """El dueño disuelve un pendiente del cajero. Nada se borra: queda el motivo junto al cierre."""
    d = datos()
    turno, tipo = entero(d.get("turno"), 1, 2**31, "turno"), texto(d, "tipo", 10)
    motivo = texto(d, "motivo", 200)
    if len(motivo) < 5:
        raise Error("Escribe el motivo con un poco más de detalle")
    p = next((x for x in pendientes_cajero(cid) if x["turno"] == turno), None)
    if not p or p["tipo"] != tipo:
        raise Error("Ese pendiente cambió. Revísalo de nuevo.", 409)
    if tipo == "abierta":
        # Sin conteo queda en blanco: no se inventa que el dinero cuadró.
        contado = None if d.get("contado") is None else entero(d["contado"], 0, 10**9, "efectivo contado")
        q = cuadre(db().execute("SELECT * FROM turnos WHERE id=?", (turno,)).fetchone())
        db().execute("UPDATE turnos SET cerrado=?, esperado=?, contado=?, transferencias=?, cerro=? WHERE id=?",
                     (ahora(), q["esperado"], contado, q["por_metodo"]["Transferencia"], quien_soy(), turno))
    # Si ya se había resuelto y después se rechazó algo, se conserva también el motivo de antes.
    p = next((x for x in pendientes_cajero(cid) if x["turno"] == turno), {"falta": 0, "falta_banco": 0})  # ya cerrada
    db().execute("UPDATE turnos SET resuelto_falta=COALESCE(resuelto_falta,0)+?, resuelto_banco=COALESCE(resuelto_banco,0)+? WHERE id=?",
                 (p["falta"], p["falta_banco"], turno))
    db().execute("UPDATE turnos SET resuelto=?, resuelto_motivo=CASE WHEN resuelto_motivo IS NULL THEN ? ELSE resuelto_motivo||' / '||? END WHERE id=?",
                 (ahora(), motivo, motivo, turno))
    return jsonify(ok=True)


PERSONAL = {"cajero": "cajeros", "mesero": "meseros", "aseador": "aseadores"}


@app.get("/api/personal")
@requiere("caja", "cajero")
def api_personal():
    """Empleados activos, para elegir a quién se le paga. Sin correos ni claves."""
    return jsonify(personal=[{"tipo": t, "id": x["id"], "nombre": x["nombre"]} for t, tabla in PERSONAL.items()
                             for x in db().execute(f"SELECT id, nombre FROM {tabla} WHERE activo=1 ORDER BY nombre")])


@app.post("/api/admin/aseador")
@requiere("caja")
@transaccion
def api_aseador_nuevo():
    db().execute("INSERT INTO aseadores(nombre) VALUES(?)", (texto(datos(), "nombre", 40),))
    return jsonify(ok=True)


@app.post("/api/admin/aseador/<int:aid>/quitar")
@requiere("caja")
@transaccion
def api_quitar_aseador(aid):
    datos()
    db().execute("UPDATE aseadores SET activo=0 WHERE id=?", (aid,))
    return jsonify(ok=True)


# ---------- caja ----------
@app.get("/api/caja")
@requiere("caja", "cajero")
@lectura
def api_caja():
    mesas, por_cuenta, viendo = [], {}, con_carta_abierta()
    for p in pedidos_con_items("c.cerrada IS NULL"):
        por_cuenta.setdefault(p["cuenta_id"], []).append(p)
    for m in db().execute(
            "SELECT m.id, m.nombre, m.token, m.mesero_id, w.nombre AS mesero, c.id AS cuenta, c.abierta FROM mesas m "
            "LEFT JOIN meseros w ON w.id=m.mesero_id LEFT JOIN cuentas c ON c.mesa_id=m.id AND c.cerrada IS NULL "
            "WHERE m.activa=1 OR c.id IS NOT NULL ORDER BY m.id").fetchall():
        pedidos = por_cuenta.get(m["cuenta"], [])
        mesas.append({**dict(m), "mirando": m["id"] in viendo, "pedidos": pedidos, "total": sum(p["total"] for p in pedidos if p["estado"] != "anulado")})
    hoy = datetime.now().strftime("%Y-%m-%d") + "*"
    ventas = [dict(v) for v in db().execute(
        "SELECT c.id, m.nombre AS mesa, c.cerrada, c.metodo, c.total, c.propina FROM cuentas c "
        "JOIN mesas m ON m.id=c.mesa_id WHERE c.cerrada GLOB ? AND c.metodo<>'Anulada' ORDER BY c.cerrada DESC", (hoy,))]
    por = {k: 0 for k in METODOS}
    for x in db().execute(
            "SELECT pa.metodo, SUM(pa.monto) AS s FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id "
            "WHERE c.cerrada GLOB ? AND c.metodo<>'Anulada' GROUP BY pa.metodo", (hoy,)):
        if x["metodo"] in por:
            por[x["metodo"]] = x["s"]
    t = turno_abierto() if session["rol"] == "cajero" else None
    minutos = minutos_turno(t) if t else None
    return jsonify(mesas=mesas, ventas=ventas, por_metodo=por, total_dia=sum(v["total"] for v in ventas), propinas_dia=sum(v["propina"] for v in ventas),
                   caja_abierta=bool(t), caja_desde=t["abierto"] if t else None, caja_minutos=minutos,
                   meseros=[dict(w) for w in db().execute("SELECT id, nombre FROM meseros WHERE activo=1 ORDER BY nombre")])


@app.post("/api/caja/mesa/<int:mid>/mesero")
@requiere("caja", "cajero")
@transaccion
def api_asignar_mesa(mid):
    """Los pedidos nuevos de la mesa se le cuentan al mesero asignado; los anteriores no cambian."""
    w = datos().get("mesero")
    if w is not None and not db().execute("SELECT 1 FROM meseros WHERE id=? AND activo=1", (entero(w, 1, 2**31, "mesero"),)).fetchone():
        raise Error("Ese mesero ya no existe", 404)
    if not db().execute("UPDATE mesas SET mesero_id=? WHERE id=? AND activa=1", (w, mid)).rowcount:
        raise Error("Esa mesa ya no existe", 404)
    return jsonify(ok=True)


@app.post("/api/caja/cuenta/<int:cid>/mover")
@requiere("caja", "cajero")
@transaccion
def api_mover_cuenta(cid):
    """Los clientes se cambiaron de mesa: la cuenta se va con ellos."""
    mesa = entero(datos().get("mesa"), 1, 2**31, "mesa")
    if not db().execute("SELECT 1 FROM mesas WHERE id=? AND activa=1", (mesa,)).fetchone():
        raise Error("Esa mesa ya no existe", 404)
    if db().execute("SELECT 1 FROM cuentas WHERE mesa_id=? AND cerrada IS NULL", (mesa,)).fetchone():
        raise Error("Esa mesa está ocupada", 409)
    if not db().execute("UPDATE cuentas SET mesa_id=? WHERE id=? AND cerrada IS NULL", (mesa, cid)).rowcount:
        raise Error("Esa cuenta ya fue cobrada", 409)
    return jsonify(ok=True)


@app.post("/api/cuenta/<int:cid>/cobrar")
@requiere("cajero")
@transaccion
def api_cobrar(cid):
    d = datos()
    c = db().execute("SELECT * FROM cuentas WHERE id=? AND cerrada IS NULL", (cid,)).fetchone()
    if not c:
        raise Error("Esta cuenta ya fue cobrada", 409)
    t = turno_abierto()
    if not t:
        raise Error("Abre la caja antes de cobrar", 409)
    consumo = total_cuenta(cid)
    if d.get("total") != consumo:
        raise Error("La mesa hizo otro pedido y el total cambió. Revisa antes de cobrar.", 409)

    # Soporta forma nueva {total,propina,pagos:[...]} y la vieja {metodo,total,recibido,referencia}
    if "pagos" in d:
        propina = entero(d.get("propina", 0), 0, consumo, "propina")
        pagos_in = d.get("pagos")
    else:
        metodo = d.get("metodo")
        if metodo not in METODOS_COBRO:
            raise Error("Elige el medio de pago")
        propina = 0
        pagos_in = [{"metodo": metodo, "monto": consumo, "recibido": d.get("recibido"), "referencia": d.get("referencia", "")}]

    if not isinstance(pagos_in, list) or not 1 <= len(pagos_in) <= 3:
        raise Error("Revisa los pagos")
    pagos = []
    vistos = set()
    for p in pagos_in:
        if not isinstance(p, dict):
            raise Error("Datos inválidos")
        metodo = p.get("metodo")
        if metodo not in METODOS_COBRO:
            raise Error("Elige el medio de pago")
        if metodo in vistos:
            raise Error("Cada medio de pago debe ser distinto")
        vistos.add(metodo)
        monto = entero(p.get("monto"), 1, 10**9, "monto")
        recibido = monto
        if metodo == "Efectivo":
            recibido = entero(p.get("recibido"), 0, 10**9, "efectivo recibido")
            if recibido < monto:
                raise Error("El efectivo recibido no alcanza")
        ref = texto(p, "referencia", 40, False) if metodo == "Transferencia" else ""
        if metodo == "Transferencia" and not re.sub(r"[ .-]", "", ref):
            raise Error("Escribe la referencia de la transferencia")
        otra = ref and db().execute(
            "SELECT m.nombre, c.cerrada FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id JOIN mesas m ON m.id=c.mesa_id "
            "WHERE pa.metodo='Transferencia' AND REPLACE(REPLACE(REPLACE(pa.referencia,' ',''),'-',''),'.','') COLLATE NOCASE = ?",
            (re.sub(r"[ .-]", "", ref),)).fetchone()
        if otra:
            raise Error(f"Esa referencia ya se usó en {otra['nombre']} el {otra['cerrada'][:16]}", 409)
        pagos.append({"metodo": metodo, "monto": monto, "recibido": recibido, "referencia": ref or None})

    if sum(p["monto"] for p in pagos) != consumo + propina:
        raise Error("La suma de los pagos no coincide con el total")

    metodo_cuenta = pagos[0]["metodo"] if len(pagos) == 1 else "Mixto"
    recibido_cuenta = pagos[0]["recibido"] if len(pagos) == 1 else sum(p["recibido"] for p in pagos)
    ref_cuenta = pagos[0]["referencia"] if len(pagos) == 1 else None
    ts = ahora()
    db().execute("UPDATE cuentas SET cerrada=?, metodo=?, total=?, recibido=?, turno_id=?, cobro=?, referencia=?, propina=? WHERE id=?",
                 (ts, metodo_cuenta, consumo, recibido_cuenta, t["id"], quien_soy(), ref_cuenta, propina, cid))
    db().executemany("INSERT INTO pagos(cuenta_id,metodo,monto,recibido,referencia) VALUES(?,?,?,?,?)",
                     [(cid, p["metodo"], p["monto"], p["recibido"], p["referencia"]) for p in pagos])
    if not con_cocina():
        entregar_cobrados(db(), cid)
    mirando.pop(c["mesa_id"], None)  # ya pagaron: no están escogiendo
    cambio = sum(p["recibido"] - p["monto"] for p in pagos if p["metodo"] == "Efectivo")
    return jsonify(cambio=cambio)


@app.post("/api/pedido/<int:pid>/anular")
@requiere("caja", "cajero")
@transaccion
def api_anular(pid):
    d = datos()
    motivo = texto(d, "motivo", 100)
    p = db().execute("SELECT p.cuenta_id, p.estado FROM pedidos p JOIN cuentas c ON c.id=p.cuenta_id "
                     "WHERE p.id=? AND c.cerrada IS NULL", (pid,)).fetchone()
    if not p or p["estado"] == "anulado":
        raise Error("Ese pedido ya no se puede anular", 409)
    cocina = con_cocina()
    if cocina and p["estado"] in ("listo", "entregado"):
        raise Error("Ese pedido ya está listo y no se puede cancelar", 409)
    # Sin pantalla de cocina se cancela hasta que se cobre, y quien cancela dice si la comida ya se hizo.
    if not cocina and not isinstance(d.get("preparado"), bool):
        raise Error("La configuración cambió. Recarga la página y cancela de nuevo.", 409)
    hecho = not cocina and d["preparado"]
    act = db().execute("UPDATE pedidos SET estado='anulado', anulado_por=?, anulado_motivo=?, anulado_en=?, "
                       "empezado=COALESCE(empezado,?) WHERE id=? AND estado=?",
                       (quien_soy(), motivo, ahora(), ahora() if hecho else None, pid, p["estado"]))
    if not act.rowcount:
        raise Error("Ese pedido ya está listo y no se puede cancelar", 409)
    # Lo que la cocina aún no empezó vuelve al inventario; lo ya preparado se gastó.
    if (not hecho) if not cocina else p["estado"] == "nuevo":
        for i in db().execute("SELECT plato_id, cantidad FROM items WHERE pedido_id=?", (pid,)).fetchall():
            db().execute("UPDATE platos SET stock=stock+? WHERE id=? AND stock IS NOT NULL", (i["cantidad"], i["plato_id"]))
    if not db().execute("SELECT 1 FROM pedidos WHERE cuenta_id=? AND estado<>'anulado'", (p["cuenta_id"],)).fetchone():
        db().execute("UPDATE cuentas SET cerrada=?, metodo='Anulada', total=0, recibido=0 WHERE id=?",
                     (ahora(), p["cuenta_id"]))
    return jsonify(ok=True)


@app.get("/api/cuenta/<int:cid>")
@requiere("caja", "cajero")
@lectura
def api_cuenta(cid):
    c = db().execute("SELECT c.*, m.nombre AS mesa FROM cuentas c JOIN mesas m ON m.id=c.mesa_id WHERE c.id=?",
                     (cid,)).fetchone()
    if not c:
        raise Error("Cuenta no encontrada", 404)
    pagos = [dict(p) for p in db().execute("SELECT metodo, monto, recibido, referencia FROM pagos WHERE cuenta_id=? ORDER BY id", (cid,))]
    return jsonify({**dict(c), "total": total_cuenta(cid), "negocio": cfg("nombre"), "pagos": pagos,
                    "pedidos": pedidos_con_items("p.cuenta_id=? AND p.estado<>'anulado'", (cid,))})


# ---------- administración ----------
@app.get("/api/admin/inicio")
@requiere("caja")
@lectura
def api_inicio():
    hoy = ahora()[:10] + "*"
    def uno(sql, *a):
        return db().execute(sql, a).fetchone()[0]
    return jsonify(
        pedidos_hoy=uno("SELECT COUNT(*) FROM pedidos WHERE estado<>'anulado' AND creado GLOB ?", hoy),
        ventas_hoy=uno("SELECT COALESCE(SUM(i.precio*i.cantidad),0) FROM items i JOIN pedidos p ON p.id=i.pedido_id "
                       "JOIN cuentas c ON c.id=p.cuenta_id WHERE p.estado<>'anulado' AND c.metodo<>'Anulada' AND c.cerrada GLOB ?", hoy),
        mesas_ocupadas=uno("SELECT COUNT(DISTINCT mesa_id) FROM cuentas WHERE cerrada IS NULL"),
        mesas_total=uno("SELECT COUNT(*) FROM mesas m WHERE activa=1 OR EXISTS(SELECT 1 FROM cuentas c WHERE c.mesa_id=m.id AND c.cerrada IS NULL)"),
        platos=[dict(p) for p in db().execute(f"SELECT * FROM platos WHERE activo=1 ORDER BY {ORDEN}")],
        pedidos=pedidos_con_items("p.id IN (SELECT id FROM pedidos WHERE estado<>'anulado' ORDER BY id DESC LIMIT 6)")[::-1])


@app.get("/api/admin/nuevos")
@requiere("caja", "cajero")
def api_nuevos():
    """Avisos del menú. Sin pantalla de cocina, lo que piden por el QR o toma un mesero le avisa a la caja hasta que alguien lo vea."""
    dueno = session["rol"] == "caja"
    if con_cocina():
        por_ver, nuevos = [], db().execute("SELECT COUNT(*) FROM pedidos WHERE estado='nuevo'").fetchone()[0]
    else:
        por_ver = pedidos_con_items("p.avisar=1 AND p.visto IS NULL AND p.estado='nuevo' AND c.cerrada IS NULL")
        nuevos = len(por_ver)
    viendo = con_carta_abierta()
    carta = [dict(m) for m in db().execute("SELECT id, nombre FROM mesas m WHERE activa=1 AND NOT EXISTS("
             "SELECT 1 FROM cuentas c WHERE c.mesa_id=m.id AND c.cerrada IS NULL) ORDER BY id") if m["id"] in viendo]
    return jsonify(nuevos=nuevos, por_ver=por_ver, carta=carta, cocina=con_cocina(), descuadres=descuadres() if dueno else [])


@app.post("/api/pedido/<int:pid>/visto")
@requiere("caja", "cajero")
@transaccion
def api_visto(pid):
    datos()
    db().execute("UPDATE pedidos SET visto=? WHERE id=? AND visto IS NULL", (ahora(), pid))
    return jsonify(ok=True)


@app.post("/api/admin/pantalla-cocina")
@requiere("caja")
@transaccion
def api_pantalla_cocina():
    activa = datos().get("activa")
    if not isinstance(activa, bool):
        raise Error("Datos inválidos")
    guardar_cfg(db(), "pantalla_cocina", "1" if activa else "0")
    if not activa:
        entregar_cobrados(db())
    return jsonify(ok=True)


@app.get("/api/admin/pedidos")
@requiere("caja")
def api_pedidos_dia():
    """Pedidos de un día; hoy incluye también los que siguen sin entregar de días anteriores."""
    try:
        dia = str(date.fromisoformat(request.args.get("dia") or ahora()[:10]))
    except ValueError:
        raise Error("Fecha inválida")
    where = "p.creado GLOB ?"
    if dia == ahora()[:10]:
        where = "(p.creado GLOB ? OR p.estado IN ('nuevo','preparando','listo'))"
    return jsonify(dia=dia, pedidos=pedidos_con_items(where, (dia + "*",))[::-1])


@app.post("/api/admin/categoria")
@requiere("caja")
@transaccion
def api_categoria():
    """Cambia el nombre de una categoría en todos sus platos."""
    d = datos()
    if not db().execute("UPDATE platos SET categoria=? WHERE activo=1 AND TRIM(categoria)=?",
                        (texto(d, "nuevo", 40), texto(d, "nombre", 40))).rowcount:
        raise Error("Esa categoría ya no existe", 404)
    return jsonify(ok=True)


@app.post("/api/admin/pin-cocina")
@requiere("caja")
@transaccion
def api_pin_cocina():
    guardar_cfg(db(), "pin_cocina", pin_nuevo(datos(), "pin"))
    return jsonify(ok=True)


@app.get("/api/admin")
@requiere("caja")
def api_admin():
    return jsonify(
        platos=[dict(p) for p in db().execute(f"SELECT * FROM platos WHERE activo=1 ORDER BY {ORDEN}")],
        mesas=[dict(m) for m in db().execute("SELECT id,nombre FROM mesas WHERE activa=1 ORDER BY id")])


@app.post("/api/admin/plato")
@requiere("caja")
@transaccion
def api_plato():
    d = datos()
    if d.get("precio") == 0:  # una cuenta de $0 no se podría cobrar y dejaría la mesa ocupada
        raise Error("Escribe un precio mayor que cero")
    v = (texto(d, "categoria", 40), texto(d, "nombre", 80), texto(d, "descripcion", 200, False),
         entero(d.get("precio"), 0, 10**8, "precio"), 1 if d.get("disponible", True) else 0,
         None if d.get("costo") is None else entero(d["costo"], 0, 10**8, "costo"),
         1 if d.get("chef") else 0, 1 if d.get("especial") else 0, texto(d, "alergenos", 300, False))
    if d.get("id"):
        pid = entero(d["id"], 1, 2**31, "id")
        n = db().execute("UPDATE platos SET categoria=?,nombre=?,descripcion=?,precio=?,disponible=?,costo=?,chef=?,especial=?,alergenos=? "
                         "WHERE id=? AND activo=1", (*v, pid)).rowcount
        if not n:
            raise Error("Ese plato ya no existe", 404)
        if v[5] is not None:  # las ventas sin costo toman el primero que se escriba; después ya no cambian
            db().execute("UPDATE items SET costo=? WHERE plato_id=? AND costo IS NULL", (v[5], pid))
    else:
        pid = db().execute("INSERT INTO platos(categoria,nombre,descripcion,precio,disponible,costo,chef,especial,alergenos) VALUES(?,?,?,?,?,?,?,?,?)", v).lastrowid
    if "foto" in d:  # null la quita
        foto = None if d["foto"] is None else entero(d["foto"], 1, 2**31, "foto")
        if foto and not db().execute("SELECT 1 FROM fotos WHERE id=?", (foto,)).fetchone():
            raise Error("Esa foto ya no existe", 404)
        db().execute("UPDATE platos SET foto=? WHERE id=?", (foto, pid))
    return jsonify(ok=True)


@app.post("/api/admin/plato/<int:pid>/ocultar")
@requiere("caja")
@transaccion
def api_ocultar_plato(pid):
    """{"oculto": true} lo saca de la carta sin borrarlo; {"oculto": false} lo vuelve a mostrar."""
    oculto = datos().get("oculto")
    if not isinstance(oculto, bool):
        raise Error("Datos inválidos")
    if not db().execute("UPDATE platos SET oculto=? WHERE id=? AND activo=1", (int(oculto), pid)).rowcount:
        raise Error("Ese plato ya no existe", 404)
    return jsonify(ok=True)


@app.post("/api/admin/orden")
@requiere("caja")
@transaccion
def api_orden():
    """Recibe todos los platos en el orden de la carta."""
    ids = datos().get("ids")
    if not isinstance(ids, list) or not all(type(i) is int for i in ids):
        raise Error("Datos inválidos")
    if sorted(ids) != [p["id"] for p in db().execute("SELECT id FROM platos WHERE activo=1 ORDER BY id")]:
        raise Error("El menú cambió. Intenta de nuevo.", 409)
    db().executemany("UPDATE platos SET orden=? WHERE id=?", list(enumerate(ids, 1)))
    return jsonify(ok=True)


@app.post("/api/admin/plato/<int:pid>/quitar")
@requiere("caja")
@transaccion
def api_quitar_plato(pid):
    datos()
    db().execute("UPDATE platos SET activo=0 WHERE id=?", (pid,))
    return jsonify(ok=True)


@app.post("/api/admin/plato/<int:pid>/stock")
@requiere("caja")
@transaccion
def api_stock(pid):
    """{"sumar": n} registra una entrada; {"stock": n} corrige el conteo; {"stock": null} deja de contarlo."""
    d = datos()
    if not db().execute("SELECT 1 FROM platos WHERE id=? AND activo=1", (pid,)).fetchone():
        raise Error("Ese plato ya no existe", 404)
    if "sumar" in d:
        db().execute("UPDATE platos SET stock=COALESCE(stock,0)+? WHERE id=?", (entero(d["sumar"], 1, 10**6, "cantidad"), pid))
    else:
        v = d.get("stock")
        db().execute("UPDATE platos SET stock=? WHERE id=?",
                     (None if v is None else entero(v, 0, 10**6, "existencias"), pid))
    return jsonify(ok=True)


def guardar_foto():
    if request.mimetype != "image/jpeg" or not request.data.startswith(b"\xff\xd8\xff"):
        raise Error("La foto debe ser JPEG")
    # Una foto nunca cambia de contenido: así el celular puede guardarla en caché para siempre.
    igual = db().execute("SELECT id FROM fotos WHERE jpeg=?", (request.data,)).fetchone()
    return igual["id"] if igual else db().execute("INSERT INTO fotos(jpeg) VALUES(?)", (request.data,)).lastrowid


@app.get("/api/admin/fotos")
@requiere("caja")
def api_fotos():
    return jsonify(fotos=[f["id"] for f in db().execute("SELECT id FROM fotos ORDER BY id DESC")])


@app.post("/api/admin/foto")
@requiere("caja")
@transaccion
def api_foto_nueva():
    """Sube una foto a la galería sin asignarla todavía a un plato."""
    return jsonify(foto=guardar_foto())


@app.post("/api/admin/plato/<int:pid>/foto")
@requiere("caja")
@transaccion
def api_subir_foto(pid):
    viejo = db().execute("SELECT foto FROM platos WHERE id=? AND activo=1", (pid,)).fetchone()
    if not viejo:
        raise Error("Ese plato ya no existe", 404)
    nueva = guardar_foto()
    db().execute("UPDATE platos SET foto=? WHERE id=?", (nueva, pid))
    return jsonify(foto=nueva)


@app.get("/api/foto/<int:fid>")
def api_foto(fid):
    f = db().execute("SELECT jpeg FROM fotos WHERE id=?", (fid,)).fetchone()
    if not f:
        raise Error("Foto no encontrada", 404)
    return Response(f["jpeg"], mimetype="image/jpeg", headers={
        "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff"})


@app.post("/api/admin/mesa")
@requiere("caja")
@transaccion
def api_mesa_nueva():
    db().execute("INSERT INTO mesas(nombre,token) VALUES(?,?)",
                 (texto(datos(), "nombre", 30), secrets.token_urlsafe(9)))
    return jsonify(ok=True)


@app.post("/api/admin/mesa/<int:mid>/quitar")
@requiere("caja")
@transaccion
def api_quitar_mesa(mid):
    datos()
    if db().execute("SELECT 1 FROM cuentas WHERE mesa_id=? AND cerrada IS NULL", (mid,)).fetchone():
        raise Error("La mesa tiene una cuenta abierta", 409)
    db().execute("UPDATE mesas SET activa=0 WHERE id=?", (mid,))
    return jsonify(ok=True)


@app.post("/api/admin/ajustes")
@requiere("caja")
@transaccion
def api_ajustes():
    d = datos()
    guardar_cfg(db(), "nombre", texto(d, "nombre", 60))
    correo = texto(d, "correo", 120).lower()
    if "@" not in correo or " " in correo:
        raise Error("Escribe un correo válido")
    guardar_cfg(db(), "correo", correo)
    clave = d.get("clave") or ""
    if clave:
        if not isinstance(clave, str) or not 8 <= len(clave) <= 200:
            raise Error("La contraseña debe tener al menos 8 caracteres")
        guardar_cfg(db(), "clave", generate_password_hash(clave))
    if d.get("pin_cocina"):
        guardar_cfg(db(), "pin_cocina", pin_nuevo(d, "pin_cocina"))
    return jsonify(ok=True)


def direccion_qr(v):
    v = v.strip().rstrip("/") if isinstance(v, str) else ""
    if len(v) > 200 or not re.fullmatch(r"https?://[A-Za-z0-9.-]+(:\d{1,5})?", v):
        raise Error("Escribe solo la dirección, por ejemplo https://mirestaurante.com")
    return v


@app.post("/api/admin/qr-direccion")
@requiere("caja")
@transaccion
def api_fijar_qr():
    guardar_cfg(db(), "qr_direccion", direccion_qr(datos().get("direccion")))
    return jsonify(ok=True)


@app.get("/api/qr")
@requiere("caja")
def api_qr():
    """Con dirección fija guardada, los QR siempre la usan, sin importar desde dónde se abra el panel."""
    fija = cfg("qr_direccion")
    base = fija or direccion_qr(request.args.get("base", ""))
    return jsonify(base=base, fija=bool(fija), mesas=[
        {"id": m["id"], "nombre": m["nombre"], "imagen": segno.make(f"{base}/m/{m['token']}", error="m").svg_data_uri(scale=6)}
        for m in db().execute("SELECT * FROM mesas WHERE activa=1 ORDER BY id")])


@app.get("/api/red")
@requiere("caja")
def api_red():
    """Dirección para los celulares cuando la caja se abre como localhost."""
    return jsonify(url=f"http://{ip_local()}:{PUERTO}")


# ---------- inventario de insumos y utensilios ----------
def numero(v, minimo, maximo, que, decimales=3):
    if type(v) not in (int, float) or not minimo <= v <= maximo:  # NaN tampoco pasa
        raise Error(f"Valor inválido: {que}")
    return round(v, decimales)


def fecha_real(v, que="fecha"):
    if not isinstance(v, str):
        raise Error(f"Fecha inválida: {que}")
    try:
        return date.fromisoformat(v)
    except ValueError:
        raise Error(f"Fecha inválida: {que}")


def mes_real(v):
    if not isinstance(v, str):
        raise Error("Mes inválido")
    try:
        d = datetime.strptime(v, "%Y-%m")
    except ValueError:
        raise Error("Mes inválido")
    return d.strftime("%Y-%m")


def rango_periodo(periodo, fecha):
    f = fecha_real(fecha)
    if f > date.today():
        raise Error("La fecha no puede ser futura")
    if periodo == "dia":
        desde, hasta = f, f
    elif periodo == "semana":
        desde = f - timedelta(days=f.weekday())
        hasta = desde + timedelta(days=6)
    elif periodo == "mes":
        desde = f.replace(day=1)
        sig = (desde.replace(day=28) + timedelta(days=4)).replace(day=1)
        hasta = sig - timedelta(days=1)
    else:
        raise Error("Periodo inválido")
    return periodo, desde, hasta


def insumo(iid):
    i = db().execute("SELECT * FROM insumos WHERE id=? AND activo=1", (iid,)).fetchone()
    if not i:
        raise Error("Ese artículo ya no existe", 404)
    return i


def mover(iid, tipo, cantidad, valor, nota=""):
    db().execute("UPDATE insumos SET cantidad=ROUND(cantidad+?,3) WHERE id=?", (cantidad, iid))
    db().execute("INSERT INTO movimientos(insumo_id,tipo,cantidad,valor,nota,creado) VALUES(?,?,?,?,?,?)",
                 (iid, tipo, cantidad, valor, nota, ahora()))


@app.get("/api/admin/insumos")
@requiere("caja")
def api_insumos():
    return jsonify(
        unidades=UNIDADES, caja_abierta=bool(turno_abierto()) if session["rol"] == "cajero" else False,
        insumos=[dict(i) for i in db().execute("SELECT * FROM insumos WHERE activo=1 ORDER BY categoria, nombre")],
        movimientos=[dict(m) for m in db().execute(
            "SELECT v.*, i.nombre, i.unidad FROM movimientos v JOIN insumos i ON i.id=v.insumo_id ORDER BY v.id DESC LIMIT 40")])


@app.post("/api/admin/insumo")
@requiere("caja")
@transaccion
def api_insumo():
    d = datos()
    unidad = d.get("unidad")
    if unidad not in UNIDADES:
        raise Error("Elige la unidad")
    v = (texto(d, "categoria", 40), texto(d, "nombre", 80), unidad,
         numero(d.get("costo", 0), 0, 10**9, "costo", 4), numero(d.get("minimo", 0), 0, 10**6, "mínimo"))
    if d.get("id"):
        insumo(entero(d["id"], 1, 2**31, "id"))
        db().execute("UPDATE insumos SET categoria=?,nombre=?,unidad=?,costo=?,minimo=? WHERE id=?", (*v, d["id"]))
    else:
        cant = numero(d.get("cantidad", 0), 0, 10**6, "cantidad")
        iid = db().execute("INSERT INTO insumos(categoria,nombre,unidad,costo,minimo) VALUES(?,?,?,?,?)", v).lastrowid
        if cant:
            mover(iid, "inicial", cant, round(cant * v[3]))
    return jsonify(ok=True)


@app.post("/api/admin/insumo/<int:iid>/quitar")
@requiere("caja")
@transaccion
def api_quitar_insumo(iid):
    datos()
    db().execute("UPDATE insumos SET activo=0 WHERE id=?", (iid,))
    return jsonify(ok=True)


@app.post("/api/admin/insumo/<int:iid>/movimiento")
@requiere("caja")
@transaccion
def api_movimiento(iid):
    d, i = datos(), insumo(iid)
    tipo, cant = d.get("tipo"), numero(d.get("cantidad"), 0.001, 10**6, "cantidad")
    nota = texto(d, "nota", 140, False)
    if tipo == "compra":
        total = entero(d.get("total"), 0, 10**9, "total pagado")
        # Costo promedio ponderado entre lo que había y lo que entra
        # Con decimales: 1.000 g por $300 cuestan $0,3 el gramo, no $0
        costo = round((i["cantidad"] * i["costo"] + total) / (i["cantidad"] + cant), 4)
        db().execute("UPDATE insumos SET costo=? WHERE id=?", (costo, iid))
        mover(iid, tipo, cant, total, nota)
        if d.get("de_caja") and total:
            t = turno_abierto()
            if not t:
                raise Error("No hay caja propia abierta para pagar esta compra", 409)
            if total > cuadre(t)["esperado"]:
                raise Error("No hay tanto efectivo en la caja", 409)
            db().execute("INSERT INTO dinero(turno_id,tipo,monto,motivo,creado,quien) VALUES(?,?,?,?,?,?)",
                         (t["id"], "compra", total, f"Compra: {i['nombre']}", ahora(), quien_soy()))
    elif tipo in ("uso", "daño"):
        if cant > i["cantidad"]:
            raise Error(f"Solo hay {i['cantidad']:g} {i['unidad']}. Si el dato está mal, haz un conteo.", 409)
        mover(iid, tipo, -cant, -round(cant * i["costo"]), nota)
    else:
        raise Error("Elige el tipo de movimiento")
    return jsonify(ok=True)


@app.post("/api/admin/conteo")
@requiere("caja")
@transaccion
def api_conteo():
    """Compara lo contado a mano con el sistema y ajusta la diferencia."""
    lineas = datos().get("lineas")
    if not isinstance(lineas, list) or not 1 <= len(lineas) <= 2000 or not all(isinstance(x, dict) for x in lineas):
        raise Error("Escribe al menos una cantidad contada")
    if len({str(x.get("id")) for x in lineas}) != len(lineas):
        raise Error("Hay un artículo repetido en el conteo")
    ajustes, valor = 0, 0
    for x in lineas:
        i = insumo(entero(x.get("id"), 1, 2**31, "id"))
        dif = round(numero(x.get("contado"), 0, 10**6, i["nombre"]) - i["cantidad"], 3)
        v = round(dif * i["costo"])
        mover(i["id"], "conteo", dif, v)  # también si no hubo diferencia: queda constancia
        ajustes, valor = ajustes + (dif != 0), valor + v
    return jsonify(contados=len(lineas), ajustes=ajustes, valor=valor)


# ---------- control de efectivo ----------


def cuadre(t):
    """La caja física solo cuenta efectivo; transferencias y tarjetas se suman aparte para el consolidado."""
    por = {k: 0 for k in METODOS}
    por.update((x["metodo"], x["s"]) for x in db().execute(
        "SELECT pa.metodo, SUM(pa.monto) AS s FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id "
        "WHERE c.turno_id=? AND c.metodo<>'Anulada' GROUP BY pa.metodo", (t["id"],)))
    ventas = db().execute("SELECT COALESCE(SUM(total),0) FROM cuentas WHERE turno_id=? AND metodo<>'Anulada'", (t["id"],)).fetchone()[0]
    propinas = db().execute("SELECT COALESCE(SUM(propina),0) FROM cuentas WHERE turno_id=? AND metodo<>'Anulada'", (t["id"],)).fetchone()[0]
    movs = [dict(m) for m in db().execute("SELECT d.*, EXISTS(SELECT 1 FROM dinero_fotos f WHERE f.dinero_id=d.id) AS foto "
                                          "FROM dinero d WHERE turno_id=? ORDER BY id DESC", (t["id"],))]
    entradas = sum(m["monto"] for m in movs if m["tipo"] == "entrada")
    salidas = sum(m["monto"] for m in movs if m["tipo"] != "entrada")
    return {"ventas": ventas, "entradas": entradas, "salidas": salidas, "movimientos": movs,
            "por_metodo": por, "total_ventas": ventas, "propinas": propinas,
            "esperado": t["base"] + por["Efectivo"] + entradas - salidas}


def no_repetido(d, t, tipo, monto, motivo, p_tipo=None, p_id=None):
    """Dos movimientos idénticos en pocos minutos casi siempre son el mismo escrito dos veces: se pregunta antes."""
    if d.get("repetir") is True:
        return
    hace = (datetime.now() - timedelta(minutes=10)).strftime("%Y-%m-%d %H:%M:%S")
    x = db().execute("SELECT creado FROM dinero WHERE turno_id=? AND tipo=? AND monto=? AND motivo=? AND persona_tipo IS ? AND persona_id IS ? "
                     "AND creado>=? ORDER BY id DESC", (t["id"], tipo, monto, motivo, p_tipo, p_id, hace)).fetchone()
    if x:
        raise Error(f"Ya registraste ese mismo movimiento a las {x['creado'][11:16]}.", 409, repetido=True)


def cobros_turno(tid):
    """Las cuentas cobradas en un turno, la más nueva primero, con el detalle de sus pagos."""
    pagos = {}
    for x in db().execute("SELECT pa.cuenta_id, pa.metodo, pa.monto FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id "
                          "WHERE c.turno_id=? ORDER BY pa.id", (tid,)):
        pagos.setdefault(x["cuenta_id"], []).append({"metodo": x["metodo"], "monto": x["monto"]})
    return [{**dict(c), "pagos": pagos.get(c["cuenta"], [])} for c in db().execute(
        "SELECT c.id AS cuenta, m.nombre AS mesa, c.cerrada, c.cobro AS quien, c.total, c.propina, c.metodo "
        "FROM cuentas c JOIN mesas m ON m.id=c.mesa_id "
        "WHERE c.turno_id=? AND c.cerrada IS NOT NULL AND c.metodo<>'Anulada' ORDER BY c.cerrada DESC, c.id DESC", (tid,))]


@app.get("/api/admin/efectivo")
@requiere("caja", "cajero")
@lectura
def api_efectivo():
    t = turno_abierto() if session["rol"] == "cajero" else None
    if session["rol"] == "cajero":
        cierres = [dict(x) for x in db().execute(
            "SELECT * FROM turnos WHERE cerrado IS NOT NULL AND cajero_id=? AND cerrado GLOB ? ORDER BY id DESC LIMIT 30",
            (session["persona"], ahora()[:10] + "*")).fetchall()]
    else:
        cierres = [dict(x) for x in db().execute(
            "SELECT t.*, c.nombre AS cajero_nombre FROM turnos t LEFT JOIN cajeros c ON c.id=t.cajero_id "
            "WHERE t.cerrado IS NOT NULL ORDER BY t.id DESC LIMIT 30").fetchall()]
    cierres_con_cuadre = [{**x, **cuadre(x)} for x in cierres]
    return jsonify(
        turno={**dict(t), **cuadre(t), "minutos": minutos_turno(t), "cobros": cobros_turno(t["id"])} if t else None,
        sin_turno=db().execute("SELECT COALESCE(SUM(total),0) FROM cuentas WHERE metodo<>'Anulada' AND turno_id IS NULL "
                               "AND cerrada GLOB ?", (ahora()[:10] + "*",)).fetchone()[0],
        base_asignada=db().execute("SELECT base FROM cajeros WHERE id=?", (session["persona"],)).fetchone()[0] if session["rol"] == "cajero" else None,
        cierres=cierres_con_cuadre)


@app.post("/api/admin/efectivo/abrir")
@requiere("cajero")
@transaccion
def api_abrir_caja():
    base = entero(datos().get("base"), 0, 10**9, "base")
    if turno_abierto():
        raise Error("La caja ya está abierta", 409)
    db().execute("INSERT INTO turnos(abierto,base,abrio,cajero_id,base_asignada) SELECT ?,?,?,id,base FROM cajeros WHERE id=?",
                 (ahora(), base, quien_soy(), session["persona"]))
    return jsonify(ok=True)


@app.post("/api/admin/efectivo/movimiento")
@requiere("caja", "cajero")
@transaccion
def api_dinero():
    d = datos()
    tipo, monto, motivo = d.get("tipo"), entero(d.get("monto"), 1, 10**9, "monto"), texto(d, "motivo", 100)
    if tipo not in ("entrada", *SALIDAS):
        raise Error("Elige el tipo de movimiento")
    if d.get("de_caja") is False:
        raise Error("Los gastos por otro medio se registran en Gastos del negocio", 400)
    if session["rol"] == "cajero":
        if tipo not in ("gasto", "entrada"):
            raise Error("No tienes permiso para hacer este movimiento", 403)
        t = turno_abierto()
        if not t:
            raise Error("La caja ya está cerrada", 409)
        if tipo == "gasto" and monto > cuadre(t)["esperado"]:
            raise Error("No hay tanto efectivo en la caja", 409)
        persona = d.get("persona")
        p_tipo = p_id = None
        if persona is not None:
            if tipo != "gasto" or not isinstance(persona, dict) or persona.get("tipo") not in PERSONAL:
                raise Error("Elige a quién se le paga")
            p_tipo, p_id = persona["tipo"], entero(persona.get("id"), 1, 2**31, "empleado")
            if not db().execute(f"SELECT 1 FROM {PERSONAL[p_tipo]} WHERE id=? AND activo=1", (p_id,)).fetchone():
                raise Error("Esa persona ya no está activa", 409)
        no_repetido(d, t, tipo, monto, motivo, p_tipo, p_id)
        nuevo = db().execute("INSERT INTO dinero(turno_id,tipo,monto,motivo,creado,quien,persona_tipo,persona_id) VALUES(?,?,?,?,?,?,?,?)",
                             (t["id"], tipo, monto, motivo, ahora(), quien_soy(), p_tipo, p_id)).lastrowid
        return jsonify(ok=True, id=nuevo)
    # dueño
    if tipo != "retiro":
        raise Error("El dueño solo puede registrar retiros de caja", 403)
    turno_id = entero(d.get("turno_id"), 1, 2**31, "turno")
    t = db().execute("SELECT * FROM turnos WHERE id=? AND cerrado IS NULL", (turno_id,)).fetchone()
    if not t:
        raise Error("Esa caja no está abierta", 409)
    if monto > cuadre(t)["esperado"]:
        raise Error("No hay tanto efectivo en la caja", 409)
    no_repetido(d, t, tipo, monto, motivo)
    db().execute("INSERT INTO dinero(turno_id,tipo,monto,motivo,creado,quien) VALUES(?,?,?,?,?,?)",
                 (t["id"], "retiro", monto, motivo, ahora(), quien_soy()))
    return jsonify(ok=True)


@app.post("/api/admin/dinero/<int:did>/foto")
@requiere("cajero")
@transaccion
def api_recibo_subir(did):
    """El recibo se agrega una vez y no se cambia: el dueño aprueba lo que vio."""
    t = turno_abierto()
    if not t or not db().execute("SELECT 1 FROM dinero WHERE id=? AND turno_id=? AND tipo='gasto'", (did, t["id"])).fetchone():
        raise Error("Ese gasto no es de tu caja abierta", 409)
    if request.mimetype != "image/jpeg" or not request.data.startswith(b"\xff\xd8\xff"):
        raise Error("La foto debe ser JPEG")
    if db().execute("SELECT 1 FROM dinero_fotos WHERE dinero_id=?", (did,)).fetchone():
        raise Error("Ese gasto ya tiene recibo", 409)
    db().execute("INSERT INTO dinero_fotos(dinero_id,jpeg) VALUES(?,?)", (did, request.data))
    db().execute("UPDATE dinero SET visto_bueno=NULL WHERE id=? AND visto_bueno=1", (did,))  # se aprobó sin ver este recibo
    return jsonify(ok=True)


@app.get("/api/admin/dinero/<int:did>/foto")
@requiere("caja")
def api_recibo_ver(did):
    f = db().execute("SELECT jpeg FROM dinero_fotos WHERE dinero_id=?", (did,)).fetchone()
    if not f:
        raise Error("Foto no encontrada", 404)
    return Response(f["jpeg"], mimetype="image/jpeg", headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


@app.post("/api/admin/efectivo/cerrar")
@requiere("caja", "cajero")
@transaccion
def api_cerrar_caja():
    d = datos()
    contado = entero(d.get("contado"), 0, 10**9, "efectivo contado")
    if session["rol"] == "cajero":
        turno_id = d.get("turno_id")
        if turno_id is not None:
            turno_id = entero(turno_id, 1, 2**31, "turno")
            propio = turno_abierto()
            if not propio or propio["id"] != turno_id:
                if db().execute("SELECT 1 FROM turnos WHERE id=? AND cajero_id=?", (turno_id, session["persona"])).fetchone():
                    raise Error("Esa caja ya se cerró desde otro aparato", 409)
                raise Error("No puedes cerrar la caja de otro cajero", 403)
        t = turno_abierto()
    else:
        turno_id = d.get("turno_id")
        if turno_id is None:
            raise Error("El dueño no cierra cajas de cajeros", 403)
        turno_id = entero(turno_id, 1, 2**31, "turno")
        t = db().execute("SELECT * FROM turnos WHERE id=? AND cerrado IS NULL AND cajero_id IS NULL", (turno_id,)).fetchone()
        if not t:
            raise Error("Solo puedes cerrar un turno viejo sin cajero asignado", 403)
    if not t:
        raise Error("La caja ya está cerrada", 409)
    q = cuadre(t)
    esperado, transf = q["esperado"], q["por_metodo"]["Transferencia"]
    # Lo que la pantalla mostraba cuando se contó. Si entró otro movimiento, ese conteo ya no sirve.
    for campo, real in (("visto", esperado), ("visto_transferencias", transf)):
        if d.get(campo) is not None and entero(d[campo], -10**12, 10**12, campo) != real:
            raise Error("La caja cambió mientras contabas. Mira el nuevo valor esperado y vuelve a contar.", 409)
    # Lo que de verdad llegó al banco según quien cierra; sin transferencias no hace falta decirlo.
    banco = entero(d.get("transferencias"), 0, 10**9, "transferencias recibidas") if transf else 0
    queda = entero(d.get("queda", 0), 0, 10**9, "dinero que queda en la caja")
    if queda > contado:
        raise Error("No puede quedar en la caja más dinero del que contaste")
    if queda > esperado:
        raise Error("Lo que sobra se deja aparte, no en la caja")
    entrega = texto(d, "entrega_a", 60, False) or "No dijo"
    # Se puede cerrar con mesas sin pagar (las cobra otro cajero), pero sabiéndolo y dejando registro.
    abiertas = [(x["nombre"], total_cuenta(x["id"])) for x in db().execute(
        "SELECT c.id, m.nombre FROM cuentas c JOIN mesas m ON m.id=c.mesa_id WHERE c.cerrada IS NULL ORDER BY m.id").fetchall()]
    abiertas = [f"{n} (${v:,})".replace(",", ".") for n, v in abiertas if v]
    if abiertas and d.get("mesas_avisadas") not in (True, abiertas):  # la lista exacta que se le mostró
        raise Error("Hay mesas sin cobrar: " + ", ".join(abiertas), 409, mesas=abiertas)
    db().execute("UPDATE turnos SET cerrado=?, esperado=?, contado=?, transferencias=?, transf_contado=?, cerro=?, "
                 "mesas_sin_cobrar=?, entrega_a=?, queda=? WHERE id=?",
                 (ahora(), esperado, contado, transf, banco, quien_soy(), ", ".join(abiertas) or None, entrega, queda, t["id"]))
    return jsonify(esperado=esperado, diferencia=contado - esperado, dif_transferencias=banco - transf)


# ---------- gastos del dueño ----------
def validar_gasto(d, con_id=False):
    categoria = texto(d, "categoria", 40)
    if categoria not in CATEGORIAS_GASTO:
        raise Error("Categoría inválida")
    descripcion = texto(d, "descripcion", 200, False)
    monto = entero(d.get("monto"), 1, 10**9, "monto")
    fecha = str(fecha_real(d.get("fecha")))
    mes = mes_real(d.get("mes"))
    pagado = bool(d.get("pagado"))
    mensual = bool(d.get("mensual"))
    gid = entero(d.get("id"), 1, 2**31, "id") if con_id and d.get("id") else None
    return gid, categoria, descripcion, monto, fecha, mes, int(pagado), int(mensual)


def materializar_gastos_mes(mes):
    mes_real(mes)
    if mes > ahora()[:7]:
        return
    series = [x["serie"] for x in db().execute(
        "SELECT DISTINCT serie FROM gastos WHERE serie IS NOT NULL AND mensual=1 AND mes < ?", (mes,))]
    for serie in series:
        base = db().execute(
            "SELECT * FROM gastos WHERE serie=? AND mes < ? ORDER BY mes DESC, id DESC LIMIT 1", (serie, mes)).fetchone()
        if not base or base["quitado"] or not base["mensual"]:
            continue
        dia = min(int(base["fecha"][8:10]), 28)
        fecha = f"{mes}-{dia:02d}"
        db().execute(
            "INSERT OR IGNORE INTO gastos(categoria,descripcion,monto,fecha,mes,pagado,mensual,por_confirmar,serie,quitado) "
            "VALUES(?,?,?,?,?,?,?,?,?,0)",
            (base["categoria"], base["descripcion"], base["monto"], fecha, mes, 0, 1, 1, serie))


def gasto_publico(g):
    foto = db().execute("SELECT id FROM gasto_fotos WHERE gasto_id=? ORDER BY id DESC LIMIT 1", (g["id"],)).fetchone()
    return {"id": g["id"], "categoria": g["categoria"], "descripcion": g["descripcion"], "monto": g["monto"],
            "fecha": g["fecha"], "mes": g["mes"], "pagado": bool(g["pagado"]), "mensual": bool(g["mensual"]),
            "por_confirmar": bool(g["por_confirmar"]), "foto": f"/api/admin/gasto/{g['id']}/foto" if foto else None}


@app.get("/api/admin/gastos")
@requiere("caja")
@transaccion
def api_gastos():
    mes = mes_real(request.args.get("mes") or ahora()[:7])
    materializar_gastos_mes(mes)
    gastos = [dict(g) for g in db().execute(
        "SELECT * FROM gastos WHERE mes=? AND quitado=0 ORDER BY por_confirmar DESC, fecha DESC, id DESC", (mes,))]
    visibles = [g for g in gastos if not g["por_confirmar"]]
    por_categoria = []
    for cat in CATEGORIAS_GASTO:
        total = sum(g["monto"] for g in visibles if g["categoria"] == cat)
        if total:
            por_categoria.append({"categoria": cat, "total": total})
    return jsonify(mes=mes, total=sum(g["monto"] for g in visibles), pagado=sum(g["monto"] for g in visibles if g["pagado"]),
                   pendiente=sum(g["monto"] for g in visibles if not g["pagado"]), por_categoria=por_categoria,
                   gastos=[gasto_publico(g) for g in gastos])


@app.post("/api/admin/gasto")
@requiere("caja")
@transaccion
def api_gasto_guardar():
    d = datos()
    gid, categoria, descripcion, monto, fecha, mes, pagado, mensual = validar_gasto(d, con_id=True)
    if gid:
        actual = db().execute("SELECT * FROM gastos WHERE id=? AND quitado=0", (gid,)).fetchone()
        if not actual:
            raise Error("Ese gasto ya no existe", 404)
        serie = actual["serie"]
        if actual["serie"] and mes != actual["mes"]:
            raise Error("No puedes cambiar el mes de un gasto mensual ya generado", 409)
        if mensual and not serie:
            serie = secrets.token_hex(6)
        db().execute("UPDATE gastos SET categoria=?, descripcion=?, monto=?, fecha=?, mes=?, pagado=?, mensual=?, por_confirmar=?, serie=? WHERE id=?",
                     (categoria, descripcion, monto, fecha, mes, pagado, mensual, 0, serie, gid))
        return jsonify(id=gid)
    serie = secrets.token_hex(6) if mensual else None
    gid = db().execute(
        "INSERT INTO gastos(categoria,descripcion,monto,fecha,mes,pagado,mensual,por_confirmar,serie,quitado) "
        "VALUES(?,?,?,?,?,?,?,?,?,0)",
        (categoria, descripcion, monto, fecha, mes, pagado, mensual, 0, serie)).lastrowid
    return jsonify(id=gid)


@app.post("/api/admin/gasto/<int:gid>/pagado")
@requiere("caja")
@transaccion
def api_gasto_pagado(gid):
    d = datos()
    pagado = d.get("pagado")
    if not isinstance(pagado, bool):
        raise Error("Valor inválido: pagado")
    g = db().execute("SELECT * FROM gastos WHERE id=? AND quitado=0", (gid,)).fetchone()
    if not g:
        raise Error("Ese gasto ya no existe", 404)
    if g["por_confirmar"] and pagado:
        raise Error("Confirma el monto del gasto antes de marcarlo como pagado", 409)
    db().execute("UPDATE gastos SET pagado=? WHERE id=?", (int(pagado), gid))
    return jsonify(ok=True)


@app.post("/api/admin/gasto/<int:gid>/quitar")
@requiere("caja")
@transaccion
def api_gasto_quitar(gid):
    datos()
    if not db().execute("UPDATE gastos SET quitado=1 WHERE id=? AND quitado=0", (gid,)).rowcount:
        raise Error("Ese gasto ya no existe", 404)
    return jsonify(ok=True)


@app.post("/api/admin/gasto/<int:gid>/foto")
@requiere("caja")
@transaccion
def api_gasto_foto(gid):
    g = db().execute("SELECT id FROM gastos WHERE id=? AND quitado=0", (gid,)).fetchone()
    if not g:
        raise Error("Ese gasto ya no existe", 404)
    if request.mimetype != "image/jpeg" or not request.data.startswith(b"\xff\xd8\xff"):
        raise Error("La foto debe ser JPEG")
    db().execute("DELETE FROM gasto_fotos WHERE gasto_id=?", (gid,))
    db().execute("INSERT INTO gasto_fotos(gasto_id,jpeg) VALUES(?,?)", (gid, request.data))
    return jsonify(ok=True)


@app.get("/api/admin/gasto/<int:gid>/foto")
@requiere("caja")
def api_gasto_foto_ver(gid):
    f = db().execute(
        "SELECT gf.jpeg FROM gasto_fotos gf JOIN gastos g ON g.id=gf.gasto_id "
        "WHERE gf.gasto_id=? AND g.quitado=0 ORDER BY gf.id DESC LIMIT 1", (gid,)).fetchone()
    if not f:
        raise Error("Foto no encontrada", 404)
    return Response(f["jpeg"], mimetype="image/jpeg", headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"})


# ---------- consolidado ----------
def diferencia_cierre(t):
    """Lo que sobró o faltó; una caja que el dueño cerró sin contar no tiene diferencia."""
    return 0 if t["contado"] is None else t["contado"] - (t["esperado"] or 0)


def diferencia_banco(t):
    """Transferencias anotadas que no llegaron (negativo) o llegaron de más, según el cierre."""
    return 0 if t["transf_contado"] is None else t["transf_contado"] - (t["transferencias"] or 0)


def sobras_y_faltas(cierres):
    """Lo que sobró y lo que faltó van por separado: un sobrante de un cierre no tapa el faltante de otro."""
    efectivo, banco = [diferencia_cierre(t) for t in cierres], [diferencia_banco(t) for t in cierres]
    return {"falta": sum(-d for d in efectivo if d < 0), "sobra": sum(d for d in efectivo if d > 0),
            "falta_banco": sum(-d for d in banco if d < 0), "sobra_banco": sum(d for d in banco if d > 0)}


def sin_contar(t):
    """Dinero de un cierre que nadie contó (el dueño lo resolvió a distancia). No es lo mismo que cuadrar."""
    return ((t["esperado"] or 0) if t["contado"] is None else 0) + ((t["transferencias"] or 0) if t["transf_contado"] is None else 0)


def rechazos(tid):
    """Lo que el dueño rechazó de un turno: transferencias que no llegaron y gastos que no aprobó."""
    return (db().execute("SELECT COALESCE(SUM(pa.monto),0) FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id "
                         "WHERE c.turno_id=? AND pa.metodo='Transferencia' AND pa.visto_bueno=0", (tid,)).fetchone()[0],
            db().execute("SELECT COALESCE(SUM(monto),0) FROM dinero WHERE turno_id=? AND tipo='gasto' AND visto_bueno=0", (tid,)).fetchone()[0])


def descuadres():
    """Cierres donde faltó o sobró dinero y el dueño todavía no ha dicho que se enteró."""
    return [{"id": t["id"], "cajero": t["nombre"] or t["cerro"] or "Sin cajero", "cerrado": t["cerrado"], "esperado": t["esperado"], "contado": t["contado"],
             "diferencia": diferencia_cierre(t), "diferencia_banco": diferencia_banco(t),
             "recaudo": db().execute("SELECT COALESCE(SUM(pa.monto),0) FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id WHERE c.turno_id=?", (t["id"],)).fetchone()[0]}
            for t in db().execute(
                "SELECT t.*, c.nombre FROM turnos t LEFT JOIN cajeros c ON c.id=t.cajero_id WHERE t.cerrado IS NOT NULL AND t.descuadre_visto IS NULL "
                "AND t.resuelto IS NULL AND (t.contado<>t.esperado OR t.transf_contado<>COALESCE(t.transferencias,0)) ORDER BY t.id DESC").fetchall()]


@app.post("/api/admin/turno/<int:tid>/enterado")
@requiere("caja")
@transaccion
def api_enterado(tid):
    db().execute("UPDATE turnos SET descuadre_visto=? WHERE id=? AND cerrado IS NOT NULL AND descuadre_visto IS NULL", (ahora(), tid))
    return jsonify(ok=True)


@app.get("/api/admin/control")
@requiere("caja")
@lectura
def api_control():
    """Lo que espera la revisión del dueño, de cualquier fecha, y lo último que rechazó por si se equivocó."""
    transf = ("SELECT pa.id, pa.monto, pa.referencia, c.id AS cuenta, c.cerrada, c.cobro AS cajero, m.nombre AS mesa FROM pagos pa "
              "JOIN cuentas c ON c.id=pa.cuenta_id JOIN mesas m ON m.id=c.mesa_id WHERE pa.metodo='Transferencia' AND c.metodo<>'Anulada' AND ")
    gastos = ("SELECT d.id, d.monto, d.motivo, d.creado, d.quien AS cajero, d.rechazo, d.persona_tipo, EXISTS(SELECT 1 FROM dinero_fotos f WHERE f.dinero_id=d.id) AS foto "
              "FROM dinero d WHERE d.tipo='gasto' AND d.turno_id IS NOT NULL AND ")
    def lista(sql):
        return [dict(x) for x in db().execute(sql)]
    return jsonify(
        transferencias=lista(transf + "pa.visto_bueno IS NULL ORDER BY c.cerrada DESC"),
        gastos=lista(gastos + "d.visto_bueno IS NULL ORDER BY d.id DESC"),
        descuadres=descuadres(),
        entregas=lista("SELECT t.id, t.cerrado, t.contado, t.esperado, t.queda, t.entrega_a, COALESCE(c.nombre, t.cerro) AS cajero FROM turnos t LEFT JOIN cajeros c ON c.id=t.cajero_id "
                       "WHERE t.cerrado IS NOT NULL AND t.entrega_a IS NOT NULL AND t.recibido IS NULL AND t.contado>COALESCE(t.queda,0) ORDER BY t.id DESC"),
        no_llegaron=lista(transf + "pa.visto_bueno=0 ORDER BY c.cerrada DESC"),
        rechazados=lista(gastos + "d.visto_bueno=0 ORDER BY d.id DESC"),
        llegaron=lista(transf + "pa.visto_bueno=1 ORDER BY c.cerrada DESC LIMIT 20"),
        aprobados=lista(gastos + "d.visto_bueno=1 ORDER BY d.id DESC LIMIT 20"))


@app.post("/api/admin/control/<any(transferencia,gasto):que>/<int:xid>")
@requiere("caja")
@transaccion
def api_control_revisar(que, xid):
    """ok: true aprueba, false rechaza y null devuelve a revisión algo aprobado por error."""
    d = datos()
    if "ok" not in d or d["ok"] not in (True, False, None) or type(d["ok"]) is int:
        raise Error("Datos inválidos")
    if que == "transferencia":
        x = db().execute("SELECT pa.id, pa.visto_bueno FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id WHERE pa.id=? AND pa.metodo='Transferencia'", (xid,)).fetchone()
    else:
        x = db().execute("SELECT id, visto_bueno FROM dinero WHERE id=? AND tipo='gasto' AND turno_id IS NOT NULL", (xid,)).fetchone()
    if not x:
        raise Error("Eso ya no existe", 404)
    if x["visto_bueno"] not in {True: (None, 0), False: (None,), None: (1,)}[d["ok"]]:  # otra pestaña lo revisó antes
        raise Error("Eso ya se había revisado. Mira cómo quedó.", 409)
    if que == "transferencia":
        db().execute("UPDATE pagos SET visto_bueno=? WHERE id=?", (d["ok"], xid))
    else:
        db().execute("UPDATE dinero SET visto_bueno=?, rechazo=? WHERE id=?", (d["ok"], texto(d, "motivo", 200) if d["ok"] is False else None, xid))
    return jsonify(ok=True)


@app.post("/api/admin/turno/<int:tid>/recibido")
@requiere("caja")
@transaccion
def api_turno_recibido(tid):
    monto = entero(datos().get("monto"), 0, 10**9, "dinero recibido")
    if not db().execute("UPDATE turnos SET recibido=?, recibido_en=? WHERE id=? AND cerrado IS NOT NULL AND entrega_a IS NOT NULL AND recibido IS NULL",
                        (monto, ahora(), tid)).rowcount:
        raise Error("Esa entrega ya se había confirmado", 409)
    return jsonify(ok=True)


def nombre_cajero_turno(cajero_id, nombre_cache):
    if cajero_id is None:
        return "Sin cajero"
    if cajero_id in nombre_cache:
        return nombre_cache[cajero_id]
    r = db().execute("SELECT nombre FROM cajeros WHERE id=?", (cajero_id,)).fetchone()
    nombre_cache[cajero_id] = r["nombre"] if r else f"Cajero {cajero_id}"
    return nombre_cache[cajero_id]


@app.get("/api/admin/consolidado")
@requiere("caja")
@transaccion
def api_consolidado():
    periodo, desde, hasta = rango_periodo(request.args.get("periodo"), request.args.get("fecha") or str(date.today()))
    r_ini = f"{desde} 00:00:00"
    r_fin = f"{hasta} 23:59:59"
    cuentas = [dict(x) for x in db().execute(
        "SELECT c.*, t.cajero_id, j.nombre AS cajero_nombre FROM cuentas c "
        "LEFT JOIN turnos t ON t.id=c.turno_id LEFT JOIN cajeros j ON j.id=t.cajero_id "
        "WHERE c.cerrada BETWEEN ? AND ? AND c.metodo<>'Anulada'", (r_ini, r_fin))]
    ventas = sum(c["total"] or 0 for c in cuentas)
    propinas = sum(c["propina"] or 0 for c in cuentas)
    por_pago = {k: 0 for k in METODOS}
    for x in db().execute(
            "SELECT pa.metodo, COALESCE(SUM(pa.monto),0) AS s FROM pagos pa JOIN cuentas c ON c.id=pa.cuenta_id "
            "WHERE c.cerrada BETWEEN ? AND ? AND c.metodo<>'Anulada' GROUP BY pa.metodo", (r_ini, r_fin)):
        if x["metodo"] in por_pago:
            por_pago[x["metodo"]] = x["s"]
    efectivo, transferencias, tarjetas = por_pago["Efectivo"], por_pago["Transferencia"], por_pago["Tarjeta"]

    costo_platos = 0
    platos_sin_costo = 0
    for x in db().execute(
            "SELECT i.cantidad, COALESCE(i.costo, pl.costo) AS costo FROM items i "
            "JOIN pedidos p ON p.id=i.pedido_id JOIN cuentas c ON c.id=p.cuenta_id "
            "JOIN platos pl ON pl.id=i.plato_id "
            "WHERE p.estado<>'anulado' AND c.metodo<>'Anulada' AND c.cerrada BETWEEN ? AND ?", (r_ini, r_fin)):
        if x["costo"] is None:
            platos_sin_costo += x["cantidad"]
        else:
            costo_platos += x["costo"] * x["cantidad"]

    gastos_caja = db().execute("SELECT COALESCE(SUM(monto),0) FROM dinero WHERE tipo='gasto' AND creado BETWEEN ? AND ?",
                               (r_ini, r_fin)).fetchone()[0]

    gastos_fijos = 0
    meses = []
    cur = desde.replace(day=1)
    fin_mes = hasta.replace(day=1)
    while cur <= fin_mes:
        meses.append(cur.strftime("%Y-%m"))
        cur = (cur.replace(day=28) + timedelta(days=4)).replace(day=1)
    for mes in meses:
        materializar_gastos_mes(mes)
        ini_mes = date.fromisoformat(mes + "-01")
        sig = (ini_mes.replace(day=28) + timedelta(days=4)).replace(day=1)
        fin_mes_real = sig - timedelta(days=1)
        dias_mes = (fin_mes_real - ini_mes).days + 1
        total_mes = db().execute("SELECT COALESCE(SUM(monto),0) FROM gastos WHERE mes=? AND quitado=0 AND por_confirmar=0",
                                 (mes,)).fetchone()[0]
        inter_ini = max(desde, ini_mes)
        inter_fin = min(min(hasta, date.today()), fin_mes_real)
        if inter_fin >= inter_ini:
            dias_aplicados = (inter_fin - inter_ini).days + 1
            gastos_fijos += total_mes * dias_aplicados / dias_mes
    gastos_fijos = int(round(gastos_fijos))

    nombres = {}
    por_cajero = {}
    for c in cuentas:
        cid = c["cajero_id"]
        key = "none" if cid is None else str(cid)
        if key not in por_cajero:
            por_cajero[key] = {"cajero_id": cid, "nombre": c["cajero_nombre"] or nombre_cajero_turno(cid, nombres),
                               "ventas": 0, "efectivo": 0, "transferencias": 0, "tarjetas": 0, "propinas": 0, "diferencia": 0, "diferencia_banco": 0, "sin_contar": 0, "cierres": 0, **sobras_y_faltas([]),
                               "cuentas": 0, "con_propina": 0, "no_llegaron": 0, "rechazados": 0}
        fila = por_cajero[key]
        fila["ventas"] += c["total"] or 0
        fila["propinas"] += c["propina"] or 0
        fila["cuentas"] += 1
        fila["con_propina"] += 1 if c["propina"] else 0
    for x in db().execute(
            "SELECT c.turno_id, t.cajero_id, j.nombre AS cajero_nombre, pa.metodo, pa.monto FROM pagos pa "
            "JOIN cuentas c ON c.id=pa.cuenta_id LEFT JOIN turnos t ON t.id=c.turno_id LEFT JOIN cajeros j ON j.id=t.cajero_id "
            "WHERE c.cerrada BETWEEN ? AND ? AND c.metodo<>'Anulada'", (r_ini, r_fin)):
        cid = x["cajero_id"]
        key = "none" if cid is None else str(cid)
        if key not in por_cajero:
            por_cajero[key] = {"cajero_id": cid, "nombre": x["cajero_nombre"] or nombre_cajero_turno(cid, nombres),
                               "ventas": 0, "efectivo": 0, "transferencias": 0, "tarjetas": 0, "propinas": 0, "diferencia": 0, "diferencia_banco": 0, "sin_contar": 0, "cierres": 0, **sobras_y_faltas([]),
                               "cuentas": 0, "con_propina": 0, "no_llegaron": 0, "rechazados": 0}
        if x["metodo"] == "Efectivo":
            por_cajero[key]["efectivo"] += x["monto"] or 0
        elif x["metodo"] == "Transferencia":
            por_cajero[key]["transferencias"] += x["monto"] or 0
        elif x["metodo"] == "Tarjeta":
            por_cajero[key]["tarjetas"] += x["monto"] or 0

    cierres = [dict(x) for x in db().execute(
        "SELECT t.*, c.nombre AS cajero_nombre FROM turnos t LEFT JOIN cajeros c ON c.id=t.cajero_id "
        "WHERE t.cerrado BETWEEN ? AND ? ORDER BY t.cerrado DESC", (r_ini, r_fin))]
    for t in cierres:
        key = "none" if t["cajero_id"] is None else str(t["cajero_id"])
        if key not in por_cajero:
            por_cajero[key] = {"cajero_id": t["cajero_id"], "nombre": t["cajero_nombre"] or nombre_cajero_turno(t["cajero_id"], nombres),
                               "ventas": 0, "efectivo": 0, "transferencias": 0, "tarjetas": 0, "propinas": 0, "diferencia": 0, "diferencia_banco": 0, "sin_contar": 0, "cierres": 0, **sobras_y_faltas([]),
                               "cuentas": 0, "con_propina": 0, "no_llegaron": 0, "rechazados": 0}
        dif = diferencia_cierre(t)
        por_cajero[key]["diferencia"] += dif
        por_cajero[key]["diferencia_banco"] += diferencia_banco(t)
        por_cajero[key]["sin_contar"] += sin_contar(t)
        for k, v in sobras_y_faltas([t]).items():
            por_cajero[key][k] += v
        t["no_llegaron"], t["rechazados"] = rechazos(t["id"])
        por_cajero[key]["no_llegaron"] += t["no_llegaron"]
        por_cajero[key]["rechazados"] += t["rechazados"]
        q = cuadre(t)
        t.update(total_ventas=q["total_ventas"], propinas=q["propinas"], retiros=sum(m["monto"] for m in q["movimientos"] if m["tipo"] == "retiro"))
        por_cajero[key]["cierres"] += 1

    abiertas = []
    for t in db().execute(
            "SELECT t.*, c.nombre AS cajero_nombre FROM turnos t LEFT JOIN cajeros c ON c.id=t.cajero_id "
            "WHERE t.cerrado IS NULL ORDER BY t.abierto DESC"):
        q = cuadre(t)
        abiertas.append({"id": t["id"], "cajero": t["cajero_nombre"] or nombre_cajero_turno(t["cajero_id"], nombres),
                         "abierto": t["abierto"], "base": t["base"], "esperado": q["esperado"],
                         "ventas": q["total_ventas"], "propinas": q["propinas"],
                         "transferencias": q["por_metodo"]["Transferencia"], "base_asignada": t["base_asignada"],
                         "retiros": sum(m["monto"] for m in q["movimientos"] if m["tipo"] == "retiro")})

    diferencia = sum(diferencia_cierre(t) for t in cierres)
    ganancia = ventas - costo_platos - gastos_caja - gastos_fijos
    return jsonify(
        periodo=periodo, desde=str(desde), hasta=str(hasta),
        total={"ventas": ventas, "efectivo": efectivo, "transferencias": transferencias, "tarjetas": tarjetas,
               "propinas": propinas, "costo_platos": costo_platos, "platos_sin_costo": platos_sin_costo, "gastos_caja": gastos_caja,
               "gastos_fijos": gastos_fijos, "ganancia": ganancia, "diferencia": diferencia,
               "diferencia_banco": sum(diferencia_banco(t) for t in cierres), "sin_contar": sum(sin_contar(t) for t in cierres),
               **sobras_y_faltas(cierres)},
        cajeros=sorted(por_cajero.values(), key=lambda x: (-x["ventas"], x["nombre"])),
        abiertas=abiertas,
        cancelados=pedidos_con_items(
            "p.estado='anulado' AND p.anulado_en BETWEEN ? AND ?", (r_ini, r_fin))[::-1],
        cierres=[{"id": t["id"], "cajero": t["cajero_nombre"] or nombre_cajero_turno(t["cajero_id"], nombres),
                  "abierto": t["abierto"], "cerrado": t["cerrado"], "base": t["base"], "esperado": t["esperado"],
                  "contado": t["contado"], "transferencias": t["transferencias"], "transf_contado": t["transf_contado"],
                  "resuelto_motivo": t["resuelto_motivo"] if t["resuelto"] else None,
                  **{k: t[k] for k in ("base_asignada", "mesas_sin_cobrar", "entrega_a", "queda", "recibido", "recibido_en",
                                        "no_llegaron", "rechazados", "retiros", "total_ventas", "propinas")}} for t in cierres])


# ---------- resumen del dueño ----------
def periodo_pedido():
    try:
        desde, hasta = (date.fromisoformat(request.args.get(k) or ahora()[:10]) for k in ("desde", "hasta"))
    except ValueError:
        raise Error("Fecha inválida")
    if not 0 <= (hasta - desde).days <= 366:
        raise Error("Elige un periodo de hasta un año, con la fecha inicial primero")
    return desde, hasta, (f"{desde} 00:00:00", f"{hasta} 23:59:59")


@app.get("/api/admin/resumen")
@requiere("caja")
@lectura
def api_resumen():
    desde, hasta, r = periodo_pedido()
    dias = {str(desde + timedelta(n)): {"dia": str(desde + timedelta(n)), "ventas": 0, "costo": 0, "gastos": 0, "sin_costo": 0}
            for n in range((hasta - desde).days + 1)}
    platos = {}
    # Si el plato no tenía costo al venderse, se usa el costo actual como aproximación.
    for x in db().execute(
            "SELECT substr(c.cerrada,1,10) AS dia, i.plato_id, i.nombre, i.cantidad AS n, i.precio*i.cantidad AS venta, "
            "COALESCE(i.costo,pl.costo)*i.cantidad AS costo FROM items i JOIN pedidos p ON p.id=i.pedido_id "
            "JOIN cuentas c ON c.id=p.cuenta_id JOIN platos pl ON pl.id=i.plato_id "
            "WHERE p.estado<>'anulado' AND c.metodo<>'Anulada' AND c.cerrada BETWEEN ? AND ?", r):
        d = dias[x["dia"]]
        d["ventas"] += x["venta"]
        d["costo"] += x["costo"] or 0
        d["sin_costo"] += x["venta"] if x["costo"] is None else 0
        p = platos.setdefault(x["plato_id"], {"nombre": x["nombre"], "cantidad": 0, "ventas": 0})
        p["cantidad"] += x["n"]
        p["ventas"] += x["venta"]
    for x in db().execute("SELECT substr(creado,1,10) AS dia, SUM(monto) AS monto FROM dinero "
                          "WHERE tipo='gasto' AND creado BETWEEN ? AND ? GROUP BY 1", r):
        dias[x["dia"]]["gastos"] += x["monto"]
    for d in dias.values():
        d["ganancia"] = d["ventas"] - d["costo"] - d["gastos"]
    mesas = [dict(x) for x in db().execute(
        "SELECT m.id, m.nombre, EXISTS(SELECT 1 FROM cuentas c WHERE c.mesa_id=m.id AND c.cerrada IS NULL) AS ocupada, "
        "COUNT(DISTINCT p.id) AS pedidos, COALESCE(SUM(i.precio*i.cantidad),0) AS pedido FROM mesas m "
        "LEFT JOIN cuentas c ON c.mesa_id=m.id "
        "LEFT JOIN pedidos p ON p.cuenta_id=c.id AND p.estado<>'anulado' AND p.creado BETWEEN ? AND ? "
        "LEFT JOIN items i ON i.pedido_id=p.id GROUP BY m.id HAVING m.activa=1 OR COUNT(p.id)>0 ORDER BY pedidos DESC, m.id", r)]
    abiertos = db().execute("SELECT * FROM turnos WHERE cerrado IS NULL").fetchall()
    ins = db().execute("SELECT * FROM insumos WHERE activo=1").fetchall()
    return jsonify(
        desde=str(desde), hasta=str(hasta), dias=list(dias.values()), mesas=mesas,
        total={k: sum(d[k] for d in dias.values()) for k in ("ventas", "costo", "gastos", "ganancia", "sin_costo")},
        platos=sorted(platos.values(), key=lambda p: -p["cantidad"])[:10],
        efectivo=sum(cuadre(t)["esperado"] for t in abiertos) if abiertos else None,
        por_acabarse=[{k: i[k] for k in ("nombre", "cantidad", "unidad", "minimo")} for i in ins if i["cantidad"] <= i["minimo"]],
        valor_inventario=round(sum(i["cantidad"] * i["costo"] for i in ins)))


@app.get("/api/admin/reporte-platos")
@requiere("caja")
@lectura
def api_reporte_platos():
    """Qué se vende y qué deja plata. El consejo sale de reglas fijas: compara cada plato con la mitad de la carta."""
    r = periodo_pedido()[2]
    platos = {x["id"]: {"plato_id": x["id"], "nombre": x["nombre"], "categoria": x["categoria"], "cantidad": 0, "ventas": 0, "costo": 0}
              for x in db().execute("SELECT id, nombre, categoria FROM platos WHERE activo=1")}
    for x in db().execute(
            "SELECT i.plato_id, pl.nombre, pl.categoria, i.cantidad AS n, i.precio*i.cantidad AS venta, "
            "COALESCE(i.costo,pl.costo)*i.cantidad AS costo FROM items i JOIN pedidos p ON p.id=i.pedido_id "
            "JOIN cuentas c ON c.id=p.cuenta_id JOIN platos pl ON pl.id=i.plato_id "
            "WHERE p.estado<>'anulado' AND c.metodo<>'Anulada' AND c.cerrada BETWEEN ? AND ?", r):
        p = platos.setdefault(x["plato_id"], {"plato_id": x["plato_id"], "nombre": x["nombre"], "categoria": x["categoria"],
                                              "cantidad": 0, "ventas": 0, "costo": 0})
        p["cantidad"] += x["n"]
        p["ventas"] += x["venta"]
        p["costo"] = None if p["costo"] is None or x["costo"] is None else p["costo"] + x["costo"]
    for p in platos.values():
        if not p["cantidad"]:
            p["costo"] = None
        p["ganancia"] = None if p["costo"] is None else p["ventas"] - p["costo"]
        p["margen"] = round(p["ganancia"] * 100 / p["ventas"]) if p["ganancia"] is not None and p["ventas"] else None
        p["consejo"] = None
    comparables = [p for p in platos.values() if p["ganancia"] is not None]
    if len(comparables) >= 4:
        vende = median(p["cantidad"] for p in comparables)
        deja = median(p["ganancia"] / p["cantidad"] for p in comparables)
        for p in comparables:
            mucho, bueno = p["cantidad"] >= vende, p["ganancia"] / p["cantidad"] >= deja
            p["consejo"] = ("estrella" if bueno else "revisar") if mucho else ("promover" if bueno else "pensar")
    return jsonify(platos=sorted(platos.values(), key=lambda p: (-p["cantidad"], -p["ventas"], p["nombre"])),
                   sin_costo=sum(1 for p in platos.values() if p["cantidad"] and p["costo"] is None))


def meta_cocina():
    return int(cfg("meta_cocina") or 20)


@app.get("/api/admin/reporte-cocina")
@requiere("caja")
def api_reporte_cocina():
    """Tiempos en segundos. Los pedidos de antes de guardar las horas no cuentan."""
    r = periodo_pedido()[2]
    def seg(a, b):
        return max(0, int((datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds())) if a and b else None
    def prom(v):
        v = [x for x in v if x is not None]
        return round(sum(v) / len(v)) if v else None
    lista = [{"id": x["id"], "mesa": x["mesa"], "creado": x["creado"], "espera": seg(x["creado"], x["empezado"]),
              "preparacion": seg(x["empezado"], x["listo_en"]), "cocina": seg(x["creado"], x["listo_en"]),
              "entrega": seg(x["listo_en"], x["entregado_en"])}
             for x in db().execute(
                 "SELECT p.id, m.nombre AS mesa, p.creado, p.empezado, p.listo_en, p.entregado_en FROM pedidos p "
                 "JOIN cuentas c ON c.id=p.cuenta_id JOIN mesas m ON m.id=c.mesa_id "
                 "WHERE p.estado<>'anulado' AND p.listo_en IS NOT NULL AND p.creado BETWEEN ? AND ?", r)]
    cocina = {p["id"]: p["cocina"] for p in lista}
    horas, platos = {}, {}
    for p in lista:
        horas.setdefault(int(p["creado"][11:13]), []).append(p["cocina"])
    for x in db().execute(
            "SELECT DISTINCT i.pedido_id, i.plato_id, pl.nombre FROM items i JOIN pedidos p ON p.id=i.pedido_id "
            "JOIN platos pl ON pl.id=i.plato_id WHERE p.estado<>'anulado' AND p.listo_en IS NOT NULL AND p.creado BETWEEN ? AND ?", r):
        if x["pedido_id"] in cocina:
            platos.setdefault((x["plato_id"], x["nombre"]), []).append(cocina[x["pedido_id"]])
    meta = meta_cocina()
    tarde = sorted((p for p in lista if p["cocina"] > meta * 60), key=lambda p: -p["cocina"])
    return jsonify(
        pedidos=len(lista), meta_min=meta, a_tiempo=len(lista) - len(tarde), demorados_total=len(tarde),
        prom={k: prom(p[k] for p in lista) for k in ("espera", "preparacion", "cocina", "entrega")},
        por_hora=[{"hora": h, "pedidos": len(v), "cocina": prom(v)} for h, v in sorted(horas.items())],
        por_plato=sorted(({"plato_id": i, "nombre": n, "pedidos": len(v), "cocina": prom(v)} for (i, n), v in platos.items()),
                         key=lambda x: (-x["cocina"], x["nombre"])),
        demorados=[{k: p[k] for k in ("id", "mesa", "creado", "cocina")} for p in tarde[:10]])


@app.post("/api/admin/meta-cocina")
@requiere("caja")
@transaccion
def api_meta_cocina():
    guardar_cfg(db(), "meta_cocina", str(entero(datos().get("minutos"), 1, 180, "minutos")))
    return jsonify(ok=True)


# ---------- interfaz React ya compilada (uso local) ----------
@lru_cache(maxsize=16)
def archivo_comprimido(ruta, _modificado):
    with open(ruta, "rb") as f:
        return gzip.compress(f.read(), 9)


@app.after_request
def comprimir(r):
    """Textos comprimidos: pesan 4 o 5 veces menos y cargan antes con poca señal."""
    if r.status_code != 200 or r.mimetype not in ("application/json", "text/javascript", "application/javascript", "text/css"):
        return r
    r.vary.add("Accept-Encoding")
    if not request.accept_encodings["gzip"] or r.headers.get("Content-Encoding") or "Range" in request.headers:
        return r
    if r.direct_passthrough:
        ruta = os.path.join(WEB, request.path.lstrip("/"))
        cuerpo = archivo_comprimido(ruta, os.path.getmtime(ruta))
        r.direct_passthrough = False
    elif len(r.get_data()) > 1000:
        cuerpo = gzip.compress(r.get_data(), 5)
    else:
        return r
    r.set_data(cuerpo)
    r.headers["Content-Encoding"] = "gzip"
    if r.headers.get("ETag"):
        r.set_etag(r.get_etag()[0], weak=True)
    return r


@app.get("/", defaults={"ruta": ""})
@app.get("/<path:ruta>")
def interfaz(ruta):
    if ruta.startswith("api/"):
        raise Error("No existe", 404)
    if ruta.startswith("assets/"):  # su nombre cambia con el contenido: el aparato los guarda y no los vuelve a pedir
        r = send_from_directory(WEB, ruta, max_age=31536000)
        r.cache_control.immutable = True
        return r
    if ruta and os.path.isfile(os.path.join(WEB, ruta)):
        return send_from_directory(WEB, ruta)
    return send_from_directory(WEB, "index.html", max_age=0)


if __name__ == "__main__":
    from waitress import serve
    pines = iniciar()
    print(f"\n  Sistema de restaurante en marcha: http://localhost:{PUERTO}")
    print(f"  Desde otros equipos del mismo WiFi: http://{ip_local()}:{PUERTO}\n")
    if pines:
        print("  PRIMER INICIO. Accesos (puedes cambiarlos en Ajustes):")
        print(f"    Dueño (caja): {DEMO[0]}  contraseña: {'la de DUENO_CLAVE' if os.environ.get('DUENO_CLAVE') else DEMO[1]}")
        print(f"    Cocina, PIN:  {pines['cocina']}\n")
    print("  Deja esta ventana abierta. Ctrl+C para apagar.\n", flush=True)
    serve(app, host="0.0.0.0", port=PUERTO, threads=HILOS, connection_limit=600, channel_request_lookahead=1)
