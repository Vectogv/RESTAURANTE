"""Prueba el recorrido completo con una base temporal: python pruebas.py"""
import io
import os
import sqlite3
import tempfile
import unittest
from datetime import date, timedelta

os.environ["RESTAURANTE_DB"] = os.path.join(tempfile.mkdtemp(), "prueba.db")
import app as a  # noqa: E402

PINES = a.iniciar()


class Pruebas(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._n = 0

    def setUp(self):
        a.fallos.clear()
        self.cli, self.caja, self.coc = (a.app.test_client() for _ in range(3))
        self.assertEqual(self.caja.post("/api/entrar", json={"correo": "Caja@demo.com", "clave": "Demo2026"}).status_code, 200)
        self.pantalla(True)
        self.assertEqual(self.coc.post("/api/entrar", json={"pin": PINES["cocina"]}).status_code, 200)
        self.caj = self.nuevo_cajero("CajaBase")

    def pantalla(self, activa):
        self.assertEqual(self.caja.post("/api/admin/pantalla-cocina", json={"activa": activa}).status_code, 200)

    def test_sin_pantalla_de_cocina(self):
        """Crear orden -> cobrar enseguida -> queda entregada sola; nadie marca estados."""
        self.pantalla(False)
        self.assertFalse(self.cli.get("/api/sesion").json["cocina"])
        self.assertEqual(self.cli.post("/api/entrar", json={"pin": PINES["cocina"]}).status_code, 403)
        self.assertIsNone(self.coc.get("/api/sesion").json["rol"])
        self.assertEqual(self.caja.post("/api/admin/pantalla-cocina", json={"activa": 1}).status_code, 400)
        self.assertEqual(self.caj.post("/api/admin/pantalla-cocina", json={"activa": True}).status_code, 403)
        for n in range(3):
            self.caja.post("/api/admin/mesa", json={"nombre": f"Auto {n}"})
        mesa = lambda n: [x for x in self.caja.get("/api/caja").json["mesas"] if x["nombre"] == f"Auto {n}"][0]
        def pedir(cli, n, clave, plato=3, cant=1):
            r = cli.post(f"/api/mesa/{mesa(n)['token']}/pedido", json={"clave": clave, "items": [{"plato": plato, "cantidad": cant}]})
            self.assertEqual(r.status_code, 200, r.json)
            return r.json["pedido"]
        por_ver = lambda cli: [x["id"] for x in cli.get("/api/admin/nuevos").json["por_ver"]]
        ficha = lambda i: [x for x in self.caja.get("/api/admin/pedidos").json["pedidos"] if x["id"] == i][0]

        # lo de la caja no se avisa a sí misma; lo del QR sí, al dueño y al cajero, hasta que alguien lo vea
        propio, qr = pedir(self.caj, 0, "au1"), pedir(self.cli, 0, "au2")
        for quien in (self.caja, self.caj):
            self.assertIn(qr, por_ver(quien))
            self.assertNotIn(propio, por_ver(quien))
        self.assertEqual(self.cli.post(f"/api/pedido/{qr}/visto", json={}).status_code, 401)
        self.assertEqual(self.caj.post(f"/api/pedido/{qr}/visto", json={}).status_code, 200)
        self.assertNotIn(qr, por_ver(self.caja))

        # se cobra sin que nadie marque nada, y todo queda entregado
        self.caj.post("/api/admin/efectivo/abrir", json={"base": 0})
        m = mesa(0)
        self.assertEqual([ficha(i)["pagado"] for i in (propio, qr)], [0, 0])
        r = self.caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"metodo": "Efectivo", "total": m["total"], "recibido": m["total"]})
        self.assertEqual(r.status_code, 200, r.json)
        for i in (propio, qr):
            self.assertEqual((ficha(i)["estado"], ficha(i)["pagado"]), ("entregado", 1))
            self.assertEqual(self.caj.post(f"/api/pedido/{i}/anular", json={"motivo": "tarde"}).status_code, 409)

        # cancelar: vuelve al inventario, salvo que la comida ya se haya hecho
        self.caja.post("/api/admin/plato/6/stock", json={"stock": 10})
        stock = lambda: [x for x in self.caja.get("/api/admin").json["platos"] if x["id"] == 6][0]["stock"]
        a1, a2 = pedir(self.cli, 1, "au3", 6, 2), pedir(self.cli, 1, "au4", 6, 3)
        self.assertEqual(stock(), 5)
        self.assertEqual(self.caj.post(f"/api/pedido/{a1}/anular", json={"motivo": "x", "preparado": False}).status_code, 200)
        self.assertEqual(stock(), 7)
        self.assertEqual(self.caj.post(f"/api/pedido/{a2}/anular", json={"motivo": "x", "preparado": True}).status_code, 200)
        self.assertEqual(stock(), 7)
        self.assertTrue(ficha(a2)["empezado"])
        self.assertIsNone(mesa(1)["cuenta"])
        self.assertNotIn(a2, por_ver(self.caja))

        # lo que quedó «listo» cuando había pantalla también se puede cancelar o cobrar
        self.pantalla(True)
        v = pedir(self.cli, 2, "au5")
        for e in ("nuevo", "preparando"):
            self.caja.post(f"/api/pedido/{v}/estado", json={"desde": e})
        self.pantalla(False)
        self.assertEqual(self.caj.post(f"/api/pedido/{v}/anular", json={"motivo": "x", "preparado": True}).status_code, 200)

        # con pantalla, cobrar no saca el pedido de la cocina; al apagarla, lo ya cobrado queda entregado
        self.pantalla(True)
        w = pedir(self.cli, 2, "au6")
        m = mesa(2)
        self.assertEqual(self.caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"metodo": "Efectivo", "total": m["total"], "recibido": m["total"]}).status_code, 200)
        self.assertEqual(ficha(w)["estado"], "nuevo")
        self.pantalla(False)
        self.assertEqual(ficha(w)["estado"], "entregado")

    def test_mesero_ve_que_pasa_en_la_mesa(self):
        self.pantalla(False)
        a.mirando.clear()
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa Ojo"})
        self.caja.post("/api/admin/mesero", json={"nombre": "Ojo", "pin": "7711"})
        mes = a.app.test_client()
        self.assertEqual(mes.post("/api/entrar", json={"pin": "7711"}).status_code, 200)
        mesa = lambda: [x for x in mes.get("/api/mesero").json["mesas"] if x["nombre"] == "Mesa Ojo"][0]
        version = lambda cli: cli.get("/api/cambio?ya=1").json["v"]
        self.assertEqual((mesa()["situacion"], mesa()["platos"]), ("libre", []))
        u = f"/api/mesa/{mesa()['token']}"
        mes.get(u)  # que el personal mire la carta no ocupa la mesa
        self.assertEqual(mesa()["situacion"], "libre")
        v, vc = version(mes), version(self.cli)
        self.cli.get(u)  # una página que solo se refresca no cuenta como abrir la carta
        self.assertEqual(mesa()["situacion"], "libre")
        mes.post(u + "/abierta", json={})
        self.assertEqual(mesa()["situacion"], "libre")
        self.assertEqual(self.cli.post(u + "/abierta", json={}).status_code, 200)
        self.assertEqual(self.cli.post("/api/mesa/noexiste/abierta", json={}).status_code, 404)
        self.assertEqual(mesa()["situacion"], "carta")
        self.assertNotEqual(version(mes), v)     # al mesero le avisa enseguida
        self.assertEqual(version(self.cli), vc)  # a los demás clientes no
        self.assertTrue([x for x in self.caja.get("/api/caja").json["mesas"] if x["nombre"] == "Mesa Ojo"][0]["mirando"])
        a.mirando[mesa()["id"]] -= a.MIRANDO_SEG + 1  # cerró la carta sin pedir
        self.assertEqual(mesa()["situacion"], "libre")
        ids = [self.cli.post(u + "/pedido", json={"clave": f"ojo{n}", "items": [{"plato": 3, "cantidad": n}, {"plato": 7, "cantidad": 1}]}).json["pedido"] for n in (1, 2)]
        self.assertEqual((mesa()["situacion"], [p["cantidad"] for p in mesa()["platos"]]), ("pidiendo", [3, 2]))
        self.assertTrue(set(ids) <= {x["id"] for x in mes.get("/api/mesero").json["del_qr"]})
        for i in ids:
            self.caja.post(f"/api/pedido/{i}/visto", json={})
        self.assertEqual(mesa()["situacion"], "pedido")
        self.assertTrue(set(ids) <= {x["id"] for x in mes.get("/api/mesero").json["del_qr"]})  # que la caja lo vea no le quita el aviso al mesero
        for i in ids:
            self.assertEqual(self.caja.post(f"/api/pedido/{i}/anular", json={"motivo": "x"}).status_code, 409)  # pantalla vieja: no se adivina
            self.caja.post(f"/api/pedido/{i}/anular", json={"motivo": "x", "preparado": False})
        a.mirando.clear()
        self.assertEqual((mesa()["situacion"], mesa()["platos"]), ("libre", []))

    def nuevo_cajero(self, nombre, pin=None):
        Pruebas._n += 1
        correo = f"{nombre.lower()}{Pruebas._n}@finca.co"
        clave = f"clave-{nombre.lower()}-{Pruebas._n}"
        r = self.caja.post("/api/admin/cajero", json={"nombre": nombre, "correo": correo, "clave": clave})
        self.assertEqual(r.status_code, 200, r.json)
        cli = a.app.test_client()
        self.assertEqual(cli.post("/api/entrar", json={"correo": correo, "clave": clave}).status_code, 200)
        return cli

    def mesa(self, n):
        return self.caja.get("/api/caja").json["mesas"][n]

    def pedir(self, n, clave, items):
        return self.cli.post(f"/api/mesa/{self.mesa(n)['token']}/pedido", json={"clave": clave, "items": items})

    def test_recorrido(self):
        antes = self.caja.get("/api/caja").json["total_dia"]
        it = [{"plato": 3, "cantidad": 2, "nota": "sin <b>huevo</b>", "precio": 1}]
        pid = self.pedir(0, "k1", it).json["pedido"]
        self.assertEqual(self.pedir(0, "k1", it).json["pedido"], pid)  # reintento
        p = [x for x in self.coc.get("/api/cocina").json["pedidos"] if x["id"] == pid][0]
        self.assertEqual((p["mesa"], p["items"][0]["nombre"], p["total"]), ("Mesa 1", "Bandeja paisa", 64000))
        self.assertEqual(self.coc.get(f"/api/pedido/{pid}").json["mesa"], "Mesa 1")
        u = f"/api/pedido/{pid}/estado"
        self.assertEqual(self.coc.post(u, json={"desde": "nuevo"}).json["estado"], "preparando")
        self.assertEqual(self.coc.post(u, json={"desde": "nuevo"}).status_code, 409)
        self.pedir(0, "k2", [{"plato": 7, "cantidad": 1}])
        # el dueño no abre/cobra/cierra caja: eso lo hace un cajero
        self.assertEqual(self.caja.post("/api/admin/efectivo/abrir", json={"base": 0}).status_code, 403)
        self.assertEqual(self.caj.post("/api/admin/efectivo/abrir", json={"base": 0}).status_code, 200)
        self.addCleanup(lambda: self.caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 69000}))
        c = f"/api/cuenta/{self.mesa(0)['cuenta']}/cobrar"
        def cobrar(total, rec, cli=None):
            return (cli or self.caj).post(c, json={"metodo": "Efectivo", "total": total, "recibido": rec})
        self.assertEqual(cobrar(69000, 70000, self.caja).status_code, 403)  # dueño no cobra
        self.assertEqual(cobrar(64000, 70000).status_code, 409)  # total viejo
        self.assertEqual(cobrar(69000, 60000).status_code, 400)
        self.assertEqual(cobrar(69000, 70000).json["cambio"], 1000)
        self.assertEqual(cobrar(69000, 70000).status_code, 409)  # doble cobro
        self.assertIsNone(self.mesa(0)["cuenta"])
        self.assertEqual(self.caja.get("/api/caja").json["total_dia"] - antes, 69000)

    def test_anular_y_agotado(self):
        pid = self.pedir(1, "k3", [{"plato": 1, "cantidad": 1}]).json["pedido"]
        self.assertEqual(self.caja.post(f"/api/pedido/{pid}/anular", json={"motivo": "Se fue"}).status_code, 200)
        self.assertIsNone(self.mesa(1)["cuenta"])
        self.caja.post("/api/admin/plato", json={"id": 2, "categoria": "E", "nombre": "P", "precio": 1, "disponible": False})
        self.assertEqual(self.pedir(1, "k4", [{"plato": 2, "cantidad": 1}]).status_code, 409)
        self.assertIsNone(self.mesa(1)["cuenta"])
        for malo in ([], [{"plato": 1, "cantidad": -3}], [{"plato": 1, "cantidad": 0}], ["x"]):
            self.assertEqual(self.pedir(1, "k5", malo).status_code, 400)

    def test_orden_ocultar_y_especial(self):
        def carta():
            return self.cli.get(f"/api/mesa/{self.mesa(3)['token']}").json["platos"]
        ids = [p["id"] for p in self.caja.get("/api/admin").json["platos"]]
        nuevo = ids[::-1]
        self.assertEqual(self.caja.post("/api/admin/orden", json={"ids": nuevo}).status_code, 200)
        self.assertEqual([p["id"] for p in carta()], nuevo)
        self.assertEqual(self.caja.post("/api/admin/orden", json={"ids": nuevo[1:]}).status_code, 409)
        self.assertEqual(self.coc.post("/api/admin/orden", json={"ids": ids}).status_code, 403)
        u = "/api/admin/plato/5/ocultar"
        self.assertEqual(self.caja.post(u, json={"oculto": True}).status_code, 200)
        self.assertNotIn(5, [p["id"] for p in carta()])
        self.assertEqual(self.pedir(3, "oc", [{"plato": 5, "cantidad": 1}]).status_code, 409)
        p = [x for x in self.caja.get("/api/admin").json["platos"] if x["id"] == 5][0]
        self.caja.post("/api/admin/plato", json={**p, "especial": True})  # editar no lo vuelve a mostrar
        self.assertNotIn(5, [p["id"] for p in carta()])
        self.caja.post(u, json={"oculto": False})
        self.assertEqual([x["especial"] for x in carta() if x["id"] == 5], [1])
        self.caja.post("/api/admin/orden", json={"ids": ids})

    def test_qr_fijo(self):
        def qr(base):
            return self.caja.get("/api/qr?base=" + base)
        u = "/api/admin/qr-direccion"
        self.assertFalse(qr("http://192.168.1.5:8080").json["fija"])
        for mala in ("", "ejemplo.com", "https://x.co/ruta", "javascript:alert(1)"):
            self.assertEqual(self.caja.post(u, json={"direccion": mala}).status_code, 400)
        self.assertEqual(self.caja.post(u, json={"direccion": "https://finquita.co/"}).status_code, 200)
        uno, otro = qr("http://192.168.1.5:8080").json, qr("http://10.0.0.9:8080").json
        self.assertEqual((uno["base"], uno["fija"]), ("https://finquita.co", True))
        self.assertEqual(uno, otro)  # la red cambió y los códigos no
        self.assertEqual(self.coc.post(u, json={"direccion": "https://x.co"}).status_code, 403)

    def test_galeria_de_fotos(self):
        def subir(b):
            return self.caja.post("/api/admin/foto", data=b, content_type="image/jpeg")
        jpg = b"\xff\xd8\xffgaleria"
        fid = subir(jpg).json["foto"]
        self.assertEqual(subir(jpg).json["foto"], fid)  # la misma foto no se duplica
        self.assertEqual(subir(b"<svg/>").status_code, 400)
        self.assertEqual(self.caja.get("/api/admin/fotos").json["fotos"][0], fid)
        self.assertEqual(self.coc.get("/api/admin/fotos").status_code, 403)
        nuevo = {"categoria": "Postres", "nombre": "Flan con foto", "precio": 9000}
        self.assertEqual(self.caja.post("/api/admin/plato", json={**nuevo, "foto": 99999}).status_code, 404)
        self.assertEqual(self.caja.post("/api/admin/plato", json={**nuevo, "foto": fid}).status_code, 200)
        flan = [p for p in self.caja.get("/api/admin").json["platos"] if p["nombre"] == "Flan con foto"]
        self.assertEqual([p["foto"] for p in flan], [fid])  # el intento con error no dejó un plato a medias
        self.caja.post(f"/api/admin/plato/{flan[0]['id']}/quitar", json={})

    def test_roles_cajero_y_mesero(self):
        def nuevo():
            return a.app.test_client()
        def ruta(cli, u, **d):
            return cli.post(u, json=d).status_code
        for n in ("Mesa R1", "Mesa R2", "Mesa R3"):
            self.caja.post("/api/admin/mesa", json={"nombre": n})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 3
        c = {"nombre": "Luz", "correo": "Luz@finca.co", "clave": "clave-larga"}
        self.assertEqual(ruta(self.caja, "/api/admin/cajero", **{**c, "clave": "corta"}), 400)
        self.assertEqual(ruta(self.caja, "/api/admin/cajero", **{**c, "correo": "caja@demo.com"}), 409)
        self.assertEqual(ruta(self.caja, "/api/admin/cajero", **c), 200)
        self.assertEqual(ruta(self.caja, "/api/admin/cajero", **c), 409)
        luz, ana, leo = nuevo(), nuevo(), nuevo()
        self.assertEqual(ruta(luz, "/api/entrar", correo="luz@finca.co", clave="Demo2026"), 403)
        self.assertEqual(luz.post("/api/entrar", json={"correo": "luz@finca.co", "clave": "clave-larga"}).json, {"rol": "cajero"})
        for u in ("/api/admin", "/api/admin/resumen", "/api/admin/insumos", "/api/admin/cajeros", "/api/admin/pedidos", "/api/admin/inicio", "/api/cocina"):
            self.assertIn(luz.get(u).status_code, (401, 403, 404), u)
        self.assertEqual(ruta(luz, "/api/admin/plato", categoria="x", nombre="x", precio=1), 403)
        for n, pin, cli in (("AnaR", "7711", ana), ("LeoR", "7722", leo)):
            self.assertEqual(ruta(self.caja, "/api/admin/mesero", nombre=n, pin=pin), 200)
            self.assertEqual(ruta(cli, "/api/entrar", pin=pin), 200)
        ids = {w["nombre"]: w["id"] for w in luz.get("/api/caja").json["meseros"]}
        r1, r2, r3 = (self.mesa(k + i) for i in range(3))
        # el cajero reparte las mesas; el mesero ve las suyas y las libres
        self.assertEqual(ruta(luz, f"/api/caja/mesa/{r1['id']}/mesero", mesero=ids["AnaR"]), 200)
        self.assertEqual(ruta(luz, f"/api/caja/mesa/{r1['id']}/mesero", mesero=9999), 404)
        self.assertEqual(ruta(ana, f"/api/caja/mesa/{r1['id']}/mesero", mesero=None), 403)
        self.assertIn("Mesa R1", [m["nombre"] for m in ana.get("/api/mesero").json["mesas"]])
        self.assertNotIn("Mesa R1", [m["nombre"] for m in leo.get("/api/mesero").json["mesas"]])
        it = [{"plato": 3, "cantidad": 1}]
        self.assertEqual(leo.post(f"/api/mesa/{r1['token']}/pedido", json={"clave": "r0", "items": it}).status_code, 403)
        pid = self.pedir(k, "r1", it).json["pedido"]  # por el QR: la venta es de Ana
        self.assertEqual([(v["nombre"], v["total"]) for v in ana.get("/api/mesero").json["ventas"]], [("Mesa R1", 32000)])
        self.assertEqual(leo.get("/api/mesero").json["ventas"], [])
        for e in ("nuevo", "preparando"):
            self.coc.post(f"/api/pedido/{pid}/estado", json={"desde": e})
        self.assertEqual(ruta(leo, f"/api/pedido/{pid}/estado", desde="listo"), 403)
        self.assertEqual(ruta(ana, f"/api/pedido/{pid}/estado", desde="listo"), 200)
        # cambio de mesa
        cuenta = self.mesa(k)["cuenta"]
        self.pedir(k + 1, "r2", it)
        self.assertEqual(ruta(luz, f"/api/caja/cuenta/{cuenta}/mover", mesa=r2["id"]), 409)
        self.assertEqual(ruta(luz, f"/api/caja/cuenta/{cuenta}/mover", mesa=r3["id"]), 200)
        self.assertEqual((self.mesa(k)["cuenta"], self.mesa(k + 2)["cuenta"]), (None, cuenta))
        # turno: efectivo en la caja, transferencias aparte, total sumado
        self.assertEqual(ruta(luz, "/api/admin/efectivo/abrir", base=100000), 200)
        turno_id = luz.get("/api/admin/efectivo").json["turno"]["id"]
        # retiro solo dueño y sobre turno indicado
        self.assertEqual(ruta(luz, "/api/admin/efectivo/movimiento", tipo="retiro", monto=1, motivo="x", turno_id=turno_id), 403)
        self.assertEqual(ruta(luz, f"/api/cuenta/{cuenta}/cobrar", metodo="Transferencia", total=32000, referencia="M123"), 200)
        otra = self.mesa(k + 1)["cuenta"]
        self.assertEqual(ruta(luz, f"/api/cuenta/{otra}/cobrar", metodo="Transferencia", total=32000, referencia="M123"), 409)
        self.assertEqual(ruta(luz, f"/api/cuenta/{otra}/cobrar", metodo="Efectivo", total=32000, recibido=50000), 200)
        t = luz.get("/api/admin/efectivo").json["turno"]
        self.assertEqual((t["esperado"], t["por_metodo"]["Transferencia"], t["total_ventas"], t["abrio"]), (132000, 32000, 64000, "Luz"))
        # el dueño no cierra caja de otro / no cobra / no abre
        self.assertEqual(ruta(self.caja, "/api/admin/efectivo/cerrar", contado=132000, transferencias=30000), 403)
        self.assertEqual(ruta(luz, "/api/admin/efectivo/cerrar", mesas_avisadas=True, contado=132000), 400)  # falta decir las transferencias
        r = luz.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 132000, "transferencias": 30000}).json
        self.assertEqual((r["diferencia"], r["dif_transferencias"]), (0, -2000))
        cierre = self.caja.get("/api/admin/efectivo").json["cierres"][0]
        self.assertEqual((cierre["cerro"], cierre["transferencias"], cierre["transf_contado"]), ("Luz", 32000, 30000))
        # no se puede quitar cajero con caja abierta
        luz2 = self.nuevo_cajero("Luz2")
        self.assertEqual(luz2.post("/api/admin/efectivo/abrir", json={"base": 1000}).status_code, 200)
        lid2 = [x["id"] for x in self.caja.get("/api/admin/cajeros").json["cajeros"] if x["nombre"] == "Luz2"][0]
        self.assertEqual(self.caja.post(f"/api/admin/cajero/{lid2}/quitar", json={}).status_code, 409)
        self.assertEqual(luz2.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 1000}).status_code, 200)
        self.assertEqual(self.caja.post(f"/api/admin/cajero/{lid2}/quitar", json={}).status_code, 200)
        # quitarlos corta el acceso y libera las mesas
        lid = [x["id"] for x in self.caja.get("/api/admin/cajeros").json["cajeros"] if x["nombre"] == "Luz"][0]
        self.assertEqual(ruta(self.caja, f"/api/admin/cajero/{lid}/quitar"), 409)  # faltaron 2.000 en el banco
        turno = [x for x in self.caja.get("/api/admin/cajeros").json["cajeros"] if x["id"] == lid][0]["pendientes"][0]["turno"]
        self.assertEqual(ruta(self.caja, f"/api/admin/cajero/{lid}/resolver", turno=turno, tipo="faltante", motivo="Llegaron al otro día"), 200)
        self.assertEqual(ruta(self.caja, f"/api/admin/cajero/{lid}/quitar"), 200)
        self.assertEqual(luz.get("/api/caja").status_code, 401)
        for w in ids.values():
            self.caja.post(f"/api/admin/mesero/{w}/quitar", json={})
        self.assertIsNone(self.mesa(k)["mesero_id"])
        ms = {m["nombre"]: m for m in self.caja.get("/api/admin/meseros").json["meseros"]}
        self.assertEqual((ms["AnaR"]["activo"], ms["AnaR"]["ventas"]), (0, 32000))
        self.assertNotIn("LeoR", ms)

    def test_panel(self):
        def panel():
            return self.caja.get("/api/admin/inicio").json
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa del panel"})
        n = len(self.caja.get("/api/caja").json["mesas"]) - 1
        antes = panel()
        nuevos = self.caja.get("/api/admin/nuevos").json["nuevos"]
        pid = self.pedir(n, "panel", [{"plato": 3, "cantidad": 1}]).json["pedido"]
        d = panel()
        self.assertEqual((d["pedidos_hoy"], d["mesas_ocupadas"], d["mesas_total"]), (antes["pedidos_hoy"] + 1, antes["mesas_ocupadas"] + 1, antes["mesas_total"]))
        self.assertEqual((d["pedidos"][0]["id"], d["pedidos"][0]["mesa"]), (pid, "Mesa del panel"))
        self.assertEqual(self.caja.get("/api/admin/nuevos").json["nuevos"], nuevos + 1)
        self.assertEqual(self.caja.get("/api/admin/pedidos").json["pedidos"][0]["id"], pid)
        self.assertEqual(self.caja.get("/api/admin/pedidos?dia=2020-01-01").json["pedidos"], [])
        self.assertEqual(self.caja.get("/api/admin/pedidos?dia=x").status_code, 400)
        m = self.mesa(n)
        self.assertEqual(self.caj.post("/api/admin/efectivo/abrir", json={"base": 0}).status_code, 200)
        self.addCleanup(lambda: self.caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 0}))
        self.caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"metodo": "Transferencia", "total": m["total"], "referencia": "PANEL-1"})
        self.assertEqual(panel()["ventas_hoy"] - antes["ventas_hoy"], 32000)
        self.caja.post(f"/api/pedido/{pid}/estado", json={"desde": "nuevo"})
        u = "/api/admin/categoria"
        self.assertEqual(self.caja.post(u, json={"nombre": "Postres", "nuevo": "Dulces"}).status_code, 200)
        self.assertIn("Dulces", [p["categoria"] for p in panel()["platos"]])
        self.assertEqual(self.caja.post(u, json={"nombre": "Postres", "nuevo": "X"}).status_code, 404)
        self.caja.post(u, json={"nombre": "Dulces", "nuevo": "Postres"})
        for r in ("inicio", "nuevos", "pedidos"):
            self.assertEqual(self.coc.get("/api/admin/" + r).status_code, 403)

    def test_inventario_y_foto(self):
        def stock():
            return [p for p in self.caja.get("/api/admin").json["platos"] if p["id"] == 6][0]["stock"]
        self.caja.post("/api/admin/plato/6/stock", json={"stock": 3})
        dos = [{"plato": 6, "cantidad": 2}]
        self.assertEqual(self.pedir(2, "s0", dos + dos).status_code, 409)
        self.assertEqual(stock(), 3)  # el pedido fallido no descuenta nada
        pid = self.pedir(2, "s1", dos).json["pedido"]
        self.pedir(2, "s1", dos)
        self.assertEqual(stock(), 1)
        self.caja.post(f"/api/pedido/{pid}/anular", json={"motivo": "Error del cliente"})
        self.assertEqual(stock(), 3)
        self.caja.post("/api/admin/plato/6/stock", json={"sumar": 4})
        self.assertEqual(stock(), 7)
        u = "/api/admin/plato/6/foto"
        self.assertEqual(self.caja.post(u, data=b"<svg>", content_type="image/jpeg").status_code, 400)
        f = self.caja.post(u, data=b"\xff\xd8\xffabc", content_type="image/jpeg").json["foto"]
        self.assertEqual(self.cli.get(f"/api/foto/{f}").mimetype, "image/jpeg")

    def test_acceso(self):
        def entrar(**d):
            a.fallos.clear()
            return a.app.test_client().post("/api/entrar", json=d).status_code
        self.assertEqual(entrar(correo="caja@demo.com", clave="mala"), 403)
        self.assertEqual(entrar(correo="otro@demo.com", clave="Demo2026"), 403)
        self.assertEqual(entrar(correo="caja@demo.com"), 400)
        aj = {"nombre": "Mi Restaurante", "correo": "nuevo@demo.com", "clave": "corta"}
        self.assertEqual(self.caja.post("/api/admin/ajustes", json=aj).status_code, 400)
        self.assertEqual(entrar(correo="caja@demo.com", clave="Demo2026"), 200)  # el error no cambió nada
        self.assertEqual(self.caja.post("/api/admin/ajustes", json={**aj, "clave": "Otra clave 1"}).status_code, 200)
        self.assertEqual(entrar(correo="nuevo@demo.com", clave="Otra clave 1"), 200)
        self.caja.post("/api/admin/ajustes", json={**aj, "correo": a.DEMO[0], "clave": a.DEMO[1]})
        self.assertIsNone(self.coc.get("/api/sesion").json["correo"])
        self.assertEqual(self.coc.post("/api/admin/ajustes", json=aj).status_code, 403)

    def ok(self, url, **d):
        r = self.caja.post("/api/admin/" + url, json=d)
        self.assertEqual(r.status_code, 200, r.json)
        return r.json

    def mal(self, codigo, url, **d):
        self.assertEqual(self.caja.post("/api/admin/" + url, json=d).status_code, codigo)

    def test_insumos_y_conteo(self):
        self.ok("insumo", categoria="Carnes", nombre="Res", unidad="kg", costo=20000, cantidad=2, minimo=1)
        ver = lambda: [i for i in self.caja.get("/api/admin/insumos").json["insumos"] if i["nombre"] == "Res"][0]
        i = ver()["id"]
        self.ok(f"insumo/{i}/movimiento", tipo="compra", cantidad=2, total=60000)
        self.assertEqual((ver()["cantidad"], ver()["costo"]), (4, 25000))
        self.ok(f"insumo/{i}/movimiento", tipo="uso", cantidad=0.1)
        self.ok(f"insumo/{i}/movimiento", tipo="uso", cantidad=0.2)
        self.assertEqual(ver()["cantidad"], 3.7)
        self.mal(409, f"insumo/{i}/movimiento", tipo="daño", cantidad=50)
        self.mal(400, f"insumo/{i}/movimiento", tipo="uso", cantidad=-1)
        self.mal(400, "conteo", lineas=[])
        self.mal(400, "conteo", lineas=[{"id": i, "contado": 1}, {"id": i, "contado": 2}])
        self.mal(404, "plato/9999/stock", stock=5)
        self.mal(404, "conteo", lineas=[{"id": i, "contado": 1}, {"id": 9999, "contado": 1}])
        self.assertEqual(ver()["cantidad"], 3.7)  # un conteo con error no ajusta nada
        self.assertEqual(self.ok("conteo", lineas=[{"id": i, "contado": 3.2}]), {"contados": 1, "ajustes": 1, "valor": -12500})
        self.assertEqual(ver()["cantidad"], 3.2)
        self.assertEqual(self.coc.get("/api/admin/insumos").status_code, 403)

    def test_efectivo_y_ganancia(self):
        ver = lambda: self.caja.get("/api/admin/resumen").json
        antes = ver()["total"]
        self.assertEqual(self.caj.post("/api/admin/efectivo/movimiento", json={"tipo": "gasto", "monto": 1, "motivo": "x"}).status_code, 409)  # caja cerrada
        self.assertEqual(self.caj.post("/api/admin/efectivo/abrir", json={"base": 50000}).status_code, 200)
        self.assertEqual(self.caj.post("/api/admin/efectivo/abrir", json={"base": 1}).status_code, 409)
        p = [x for x in self.caja.get("/api/admin").json["platos"] if x["id"] == 5][0]
        self.ok("plato", **{**p, "disponible": True, "costo": 12000})
        self.pedir(3, "g1", [{"plato": 5, "cantidad": 2}])
        self.assertEqual([m["pedidos"] for m in ver()["mesas"] if m["nombre"] == "Mesa 4"], [1])
        self.caj.post(f"/api/cuenta/{self.mesa(3)['cuenta']}/cobrar", json={"metodo": "Efectivo", "total": 60000, "recibido": 100000})
        self.pedir(3, "g2", [{"plato": 5, "cantidad": 1}])
        self.caj.post(f"/api/cuenta/{self.mesa(3)['cuenta']}/cobrar", json={"metodo": "Transferencia", "total": 30000, "referencia": "GAN-1"})
        # gasto de caja del cajero (sale de su caja)
        self.assertEqual(self.caj.post("/api/admin/efectivo/movimiento", json={"tipo": "gasto", "monto": 10000, "motivo": "Gas"}).status_code, 200)
        # dueño no registra otros movimientos de caja (ni gasto, ni entrada, ni gasto fuera de caja)
        self.assertEqual(self.caja.post("/api/admin/efectivo/movimiento", json={"tipo": "gasto", "monto": 5000, "motivo": "Internet", "de_caja": False}).status_code, 400)
        self.assertEqual(self.caja.post("/api/admin/efectivo/movimiento", json={"tipo": "entrada", "monto": 5000, "motivo": "x"}).status_code, 403)
        # retiro: solo dueño y sobre una caja abierta indicada
        turno = self.caj.get("/api/admin/efectivo").json["turno"]["id"]
        self.assertEqual(self.caj.post("/api/admin/efectivo/movimiento", json={"tipo": "retiro", "monto": 20000, "motivo": "Dueño", "turno_id": turno}).status_code, 403)
        self.assertEqual(self.caja.post("/api/admin/efectivo/movimiento", json={"tipo": "retiro", "monto": 20000, "motivo": "Dueño", "turno_id": turno}).status_code, 200)
        self.assertEqual(self.caja.post("/api/admin/efectivo/movimiento", json={"tipo": "retiro", "monto": 10**6, "motivo": "x", "turno_id": turno}).status_code, 409)
        # compra de inventario del dueño nunca sale de una caja (de_caja se rechaza con 409)
        ins = self.caja.post("/api/admin/insumo", json={"categoria": "Prueba", "nombre": "Aceite", "unidad": "litro", "costo": 1000, "cantidad": 0, "minimo": 0})
        self.assertEqual(ins.status_code, 200)
        iid = [i["id"] for i in self.caja.get("/api/admin/insumos").json["insumos"] if i["nombre"] == "Aceite"][0]
        self.assertEqual(self.caja.post(f"/api/admin/insumo/{iid}/movimiento", json={"tipo": "compra", "cantidad": 1, "total": 1000, "de_caja": True}).status_code, 409)
        d = ver()
        dif = {k: d["total"][k] - antes[k] for k in antes}
        # gasto de caja (10000) cuenta como gasto_caja; el gasto del dueño "Internet" no se registró
        self.assertEqual(dif, {"ventas": 90000, "costo": 36000, "gastos": 10000, "ganancia": 44000, "sin_costo": 0})
        self.assertEqual(self.caj.get("/api/admin/efectivo").json["turno"]["esperado"], 80000)  # 50.000 + 60.000 - 10.000 - 20.000; la transferencia no cuenta
        self.assertEqual(self.caja.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 79000}).status_code, 403)
        cierre = self.caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 79000, "transferencias": 30000}).json
        self.assertEqual((cierre["esperado"], cierre["diferencia"], cierre["dif_transferencias"]), (80000, -1000, 0))
        self.assertEqual(self.caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 1}).status_code, 409)
        for q in ("desde=x", "desde=2026-02-02&hasta=2026-02-01"):
            self.assertEqual(self.caja.get("/api/admin/resumen?" + q).status_code, 400)

    def test_mesero(self):
        self.ok("mesero", nombre="Ana", pin="2468")
        self.mal(409, "mesero", nombre="Luis", pin="2468")
        self.mal(409, "mesero", nombre="Luis", pin=PINES["cocina"])
        self.mal(400, "mesero", nombre="Luis", pin="12")
        ana = a.app.test_client()
        self.assertEqual(ana.post("/api/entrar", json={"pin": "2468"}).json["rol"], "mesero")
        mesa = ana.get("/api/mesero").json["mesas"][4]
        pid = ana.post(f"/api/mesa/{mesa['token']}/pedido", json={"clave": "w1", "items": [{"plato": 7, "cantidad": 1}]}).json["pedido"]
        self.assertEqual(self.coc.get(f"/api/pedido/{pid}").json["mesero"], "Ana")
        u = f"/api/pedido/{pid}/estado"
        self.assertEqual(ana.post(u, json={"desde": "nuevo"}).status_code, 403)
        for e in ("nuevo", "preparando"):
            self.coc.post(u, json={"desde": e})
        self.assertIn(pid, [p["id"] for p in ana.get("/api/mesero").json["listos"]])
        self.assertEqual(ana.post(u, json={"desde": "listo"}).json["estado"], "entregado")
        for r in ("/api/caja", "/api/cocina", "/api/admin", "/api/admin/resumen", "/api/admin/efectivo"):
            self.assertIn(ana.get(r).status_code, (401, 403))
        self.ok(f"mesero/{self.caja.get('/api/admin/meseros').json['meseros'][0]['id']}/quitar")
        self.assertEqual(ana.get("/api/mesero").status_code, 401)
        self.assertIsNone(ana.get("/api/sesion").json["rol"])

    def test_chef_y_alergenos(self):
        self.ok("plato", categoria="Parrilla", nombre="Lomo", precio=62000, chef=True, alergenos="Contiene lácteos")
        p = self.cli.get(f"/api/mesa/{self.mesa(0)['token']}").json["platos"][-1]
        self.assertEqual((p["nombre"], p["chef"], p["alergenos"]), ("Lomo", 1, "Contiene lácteos"))
        self.assertNotIn("costo", p)  # el cliente no ve los costos

    def test_reglas_de_cobro_y_mesa(self):
        def nuevo():
            return a.app.test_client()
        def ruta(cli, u, **d):
            return cli.post(u, json=d)
        caj = self.nuevo_cajero("RC")
        # mesas de trabajo propias para no depender de otras pruebas
        for n in ("Mesa RC1", "Mesa RC2", "Mesa RC3"):
            self.caja.post("/api/admin/mesa", json={"nombre": n})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 3
        m1, m2, m3 = (self.mesa(k + i) for i in range(3))

        # cobrar con caja cerrada: 409 en los tres medios y la cuenta sigue abierta
        self.pedir(k, "rc1", [{"plato": 3, "cantidad": 1}])
        cuenta = self.mesa(k)["cuenta"]
        for cuerpo in ({"metodo": "Efectivo", "total": 32000, "recibido": 50000},
                       {"metodo": "Transferencia", "total": 32000, "referencia": "RC-1"}):
            r = ruta(caj, f"/api/cuenta/{cuenta}/cobrar", **cuerpo)
            self.assertEqual(r.status_code, 409)
            self.assertIn("caja", r.json["error"].lower())
        self.assertEqual(self.mesa(k)["cuenta"], cuenta)

        # transferencia: referencia obligatoria (vacía o solo espacios) -> 400
        self.assertEqual(caj.post("/api/admin/efectivo/abrir", json={"base": 0}).status_code, 200)
        self.addCleanup(lambda: caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 32000, "transferencias": 32000}))
        self.assertEqual(ruta(caj, f"/api/cuenta/{cuenta}/cobrar", metodo="Transferencia", total=32000, referencia="").status_code, 400)
        self.assertEqual(ruta(caj, f"/api/cuenta/{cuenta}/cobrar", metodo="Transferencia", total=32000, referencia="   ").status_code, 400)
        self.assertEqual(self.mesa(k)["cuenta"], cuenta)
        # referencia repetida cambiando mayúsculas/minúsculas -> 409
        self.assertEqual(ruta(caj, f"/api/cuenta/{cuenta}/cobrar", metodo="Transferencia", total=32000, referencia="AbC-99").status_code, 200)
        self.pedir(k, "rc1b", [{"plato": 3, "cantidad": 1}])
        cuenta2 = self.mesa(k)["cuenta"]
        self.assertEqual(ruta(caj, f"/api/cuenta/{cuenta2}/cobrar", metodo="Transferencia", total=32000, referencia="abc-99").status_code, 409)
        # dejar la cuenta2 cobrada para no estorbar
        self.assertEqual(ruta(caj, f"/api/cuenta/{cuenta2}/cobrar", metodo="Efectivo", total=32000, recibido=32000).status_code, 200)

        # meseros para reglas de asignación de mesa
        ana, leo = nuevo(), nuevo()
        self.assertEqual(ruta(self.caja, "/api/admin/mesero", nombre="AnaRC", pin="8811").status_code, 200)
        self.assertEqual(ruta(self.caja, "/api/admin/mesero", nombre="LeoRC", pin="8822").status_code, 200)
        self.assertEqual(ruta(ana, "/api/entrar", pin="8811").status_code, 200)
        self.assertEqual(ruta(leo, "/api/entrar", pin="8822").status_code, 200)
        # un mesero que pide en una mesa libre queda asignado
        self.assertIsNone(self.mesa(k + 1)["mesero_id"])
        r = ana.post(f"/api/mesa/{m2['token']}/pedido", json={"clave": "rc-m1", "items": [{"plato": 3, "cantidad": 1}]})
        self.assertEqual(r.status_code, 200)
        self.assertIsNotNone(self.mesa(k + 1)["mesero_id"])
        # otro mesero recibe 403 y ya no la ve en /api/mesero
        self.assertEqual(leo.post(f"/api/mesa/{m2['token']}/pedido", json={"clave": "rc-m2", "items": [{"plato": 3, "cantidad": 1}]}).status_code, 403)
        self.assertNotIn("Mesa RC2", [m["nombre"] for m in leo.get("/api/mesero").json["mesas"]])

        # un pedido por QR en una mesa libre NO asigna
        self.assertIsNone(self.mesa(k + 2)["mesero_id"])
        r = self.cli.post(f"/api/mesa/{m3['token']}/pedido", json={"clave": "rc-qr", "items": [{"plato": 3, "cantidad": 1}]})
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(self.mesa(k + 2)["mesero_id"])

        # un pedido de mesero que falla (plato inexistente) NO asigna
        # usar una mesa nueva libre
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa RC4"})
        m4 = self.mesa(len(self.caja.get("/api/caja").json["mesas"]) - 1)
        self.assertIsNone(m4["mesero_id"])
        r = ana.post(f"/api/mesa/{m4['token']}/pedido", json={"clave": "rc-falla", "items": [{"plato": 99999, "cantidad": 1}]})
        self.assertEqual(r.status_code, 409)
        # recargar mesa por id
        m4b = [x for x in self.caja.get("/api/caja").json["mesas"] if x["id"] == m4["id"]][0]
        self.assertIsNone(m4b["mesero_id"])

    def test_cajas_simultaneas_y_aislamiento(self):
        c1 = self.nuevo_cajero("Sim1")
        c2 = self.nuevo_cajero("Sim2")
        self.assertEqual(c1.post("/api/admin/efectivo/abrir", json={"base": 10000}).status_code, 200)
        self.assertEqual(c2.post("/api/admin/efectivo/abrir", json={"base": 20000}).status_code, 200)  # dos a la vez
        self.assertEqual(c1.post("/api/admin/efectivo/abrir", json={"base": 1}).status_code, 409)  # mismo cajero no abre dos
        # cada uno ve solo su caja
        t1 = c1.get("/api/admin/efectivo").json["turno"]
        t2 = c2.get("/api/admin/efectivo").json["turno"]
        self.assertNotEqual(t1["id"], t2["id"])
        self.assertEqual((t1["base"], t2["base"]), (10000, 20000))
        self.assertIsNone(self.caja.get("/api/admin/efectivo").json["turno"])  # dueño no tiene caja propia
        # cobro entra a la caja de quien cobra
        self.pedir(0, "sim-a", [{"plato": 3, "cantidad": 1}])  # 32000
        cuenta = self.mesa(0)["cuenta"]
        self.assertEqual(c2.post(f"/api/cuenta/{cuenta}/cobrar", json={"metodo": "Efectivo", "total": 32000, "recibido": 32000}).status_code, 200)
        t1b = c1.get("/api/admin/efectivo").json["turno"]
        t2b = c2.get("/api/admin/efectivo").json["turno"]
        self.assertEqual((t1b["total_ventas"], t2b["total_ventas"]), (0, 32000))
        # aislamiento: c1 no cierra la caja de c2
        self.assertEqual(c1.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 10000}).status_code, 200)
        self.assertIsNotNone(c2.get("/api/admin/efectivo").json["turno"])
        # no se puede quitar cajero con caja abierta
        cid = [x["id"] for x in self.caja.get("/api/admin/cajeros").json["cajeros"] if x["nombre"] == "Sim2"][0]
        self.assertEqual(self.caja.post(f"/api/admin/cajero/{cid}/quitar", json={}).status_code, 409)
        # dueño puede cerrar turno viejo sin cajero_id (migrado) especificando turno_id
        con = a.conectar()
        con.execute("INSERT INTO turnos(abierto,base,cajero_id) VALUES(?,?,NULL)", ("2020-01-01 10:00:00", 5000))
        tid = con.execute("SELECT id FROM turnos WHERE cajero_id IS NULL AND cerrado IS NULL").fetchone()["id"]
        con.close()
        self.assertEqual(c2.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 5000, "turno_id": tid}).status_code, 403)
        self.assertEqual(self.caja.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 5000, "turno_id": tid}).status_code, 200)
        # ahora sí se puede cerrar c2 y quitar
        self.assertEqual(c2.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 52000}).status_code, 200)
        self.assertEqual(self.caja.post(f"/api/admin/cajero/{cid}/quitar", json={}).status_code, 200)

    def test_blindaje_de_caja(self):
        """Lo que se encontró en la revisión contable: no debe volver."""
        caj = self.nuevo_cajero("Blindaje")
        caj.post("/api/admin/efectivo/abrir", json={"base": 50000})
        turno = lambda: caj.get("/api/admin/efectivo").json["turno"]
        # un envío repetido con la misma marca se guarda una sola vez; con otra marca es otro gasto
        for marca in ("m1", "m1", "m2"):
            r = caj.post("/api/admin/efectivo/movimiento", json={"tipo": "gasto", "monto": 8000, "motivo": "Hielo", "repetir": marca == "m2"}, headers={"X-Envio": marca})
            self.assertTrue(r.json["ok"])
        self.assertEqual((turno()["salidas"], turno()["esperado"]), (16000, 34000))
        # la marca es de cada persona: la de otro no sirve para saltarse nada
        self.assertEqual(self.caj.post("/api/admin/efectivo/movimiento", json={"tipo": "gasto", "monto": 1, "motivo": "x"}, headers={"X-Envio": "m1"}).status_code, 409)
        # un envío rechazado no queda marcado como hecho
        mal = {"tipo": "gasto", "monto": 40000, "motivo": "x"}
        self.assertEqual(caj.post("/api/admin/efectivo/movimiento", json=mal, headers={"X-Envio": "m3"}).status_code, 409)
        caj.post("/api/admin/efectivo/movimiento", json={"tipo": "entrada", "monto": 10000, "motivo": "x"})
        self.assertEqual(caj.post("/api/admin/efectivo/movimiento", json=mal, headers={"X-Envio": "m3"}).status_code, 200)
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa BL"})
        n = len(self.caja.get("/api/caja").json["mesas"]) - 1
        def cobrar(k, **pago):
            self.pedir(n, k, [{"plato": 8, "cantidad": 1}])
            m = self.mesa(n)
            return caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"total": m["total"], "propina": 0, "pagos": [{"monto": m["total"], **pago}]})
        self.assertEqual(cobrar("bl1", metodo="Tarjeta").status_code, 400)
        self.assertEqual(cobrar("bl1", metodo="Transferencia", referencia="BL-77 1").status_code, 200)
        self.assertEqual(cobrar("bl2", metodo="Transferencia", referencia="bl 77-1").status_code, 409)
        self.assertEqual(cobrar("bl2", metodo="Transferencia", referencia=" - ").status_code, 400)
        self.assertEqual(cobrar("bl2", metodo="Efectivo", recibido=10000).status_code, 200)
        self.assertEqual(self.caja.post("/api/admin/plato", json={"categoria": "X", "nombre": "Agua", "precio": 0}).status_code, 400)
        # lo que no llegó al banco lo ve el dueño
        antes = self.caja.get("/api/admin/consolidado?periodo=dia").json["total"]["diferencia_banco"]
        self.assertEqual(caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": turno()["esperado"], "transferencias": 0}).status_code, 200)
        cons = self.caja.get("/api/admin/consolidado?periodo=dia").json
        self.assertEqual(cons["total"]["diferencia_banco"] - antes, -10000)
        self.assertEqual([c["diferencia_banco"] for c in cons["cajeros"] if c["nombre"] == "Blindaje"], [-10000])

    def test_segunda_revision(self):
        """Fallas que encontró Codex en la revisión de la caja."""
        caj, dueno = self.nuevo_cajero("Segunda"), self.caja
        ruta = "/api/admin/efectivo/"
        turno = lambda: caj.get("/api/admin/efectivo").json["turno"]
        cons = lambda: dueno.get("/api/admin/consolidado?periodo=dia").json
        caj.post(ruta + "abrir", json={"base": 50000})
        # el mismo gasto escrito dos veces se pregunta; si de verdad es otro, entra
        gasto = {"tipo": "gasto", "monto": 5000, "motivo": "Gas"}
        self.assertEqual(caj.post(ruta + "movimiento", json=gasto).status_code, 200)
        r = caj.post(ruta + "movimiento", json=gasto)
        self.assertEqual((r.status_code, r.json["repetido"]), (409, True))
        self.assertEqual(caj.post(ruta + "movimiento", json={**gasto, "monto": 5001}).status_code, 200)
        self.assertEqual(turno()["salidas"], 10001)
        self.assertEqual(caj.post(ruta + "movimiento", json={**gasto, "repetir": True}).status_code, 200)
        c = a.conectar()
        c.execute("UPDATE dinero SET creado='2026-01-01 00:00:00' WHERE motivo='Gas'"); c.close()
        self.assertEqual(caj.post(ruta + "movimiento", json=gasto).status_code, 200)  # pasados 10 minutos ya no pregunta
        retiro = {"tipo": "retiro", "monto": 1000, "motivo": "Banco", "turno_id": turno()["id"]}
        self.assertEqual([dueno.post(ruta + "movimiento", json=retiro).status_code for _ in range(2)], [200, 409])
        # un conteo hecho con cifras viejas no cierra
        visto, viejo = turno()["esperado"], turno()["id"]
        caj.post(ruta + "movimiento", json={"tipo": "entrada", "monto": 2000, "motivo": "Sencillo"})
        self.assertEqual(caj.post(ruta + "cerrar", json={"mesas_avisadas": True, "contado": visto, "visto": visto, "turno_id": viejo}).status_code, 409)
        self.assertIsNotNone(turno())
        visto = turno()["esperado"]
        self.assertEqual(caj.post(ruta + "cerrar", json={"mesas_avisadas": True, "contado": visto, "visto": visto, "visto_transferencias": 0, "turno_id": viejo}).status_code, 200)
        # el otro aparato no cierra por error el turno siguiente
        caj.post(ruta + "abrir", json={"base": 30000})
        self.assertEqual(caj.post(ruta + "cerrar", json={"mesas_avisadas": True, "contado": 30000, "turno_id": viejo}).status_code, 409)
        self.assertIsNotNone(turno())
        # cerrar sin contar no es cuadrar
        antes = cons()["total"]
        cid = [c for c in dueno.get("/api/admin/cajeros").json["cajeros"] if c["nombre"] == "Segunda"][0]["id"]
        self.assertEqual(dueno.post(f"/api/admin/cajero/{cid}/resolver", json={"turno": turno()["id"], "tipo": "abierta", "motivo": "Se fue sin cerrar"}).status_code, 200)
        t = cons()
        self.assertEqual((t["total"]["sin_contar"] - antes["sin_contar"], t["total"]["diferencia"]), (30000, antes["diferencia"]))
        self.assertEqual([c["sin_contar"] for c in t["cajeros"] if c["nombre"] == "Segunda"], [30000])

    def test_controles_del_dueno(self):
        """Lo que el cajero no puede certificar solo: transferencias, gastos, base, entrega, mesas y cancelados."""
        caj, dueno = self.nuevo_cajero("Control"), self.caja
        yo = lambda: [c for c in dueno.get("/api/admin/cajeros").json["cajeros"] if c["nombre"] == "Control"][0]
        cid = yo()["id"]
        cons = lambda: dueno.get("/api/admin/consolidado?periodo=dia").json
        fila = lambda: [c for c in cons()["cajeros"] if c["nombre"] == "Control"][0]
        control = lambda: dueno.get("/api/admin/control").json
        ruta = "/api/admin/efectivo/"
        self.assertEqual(caj.get("/api/admin/control").status_code, 403)
        # base: la asigna el dueño y se ve si el cajero escribe otra
        self.assertEqual(caj.post(f"/api/admin/cajero/{cid}/base", json={"base": 1}).status_code, 403)
        self.assertEqual(dueno.post(f"/api/admin/cajero/{cid}/base", json={"base": 50000}).status_code, 200)
        self.assertEqual(caj.get("/api/admin/efectivo").json["base_asignada"], 50000)
        caj.post(ruta + "abrir", json={"base": 40000})
        self.assertEqual([(c["base"], c["base_asignada"]) for c in cons()["abiertas"] if c["cajero"] == "Control"], [(40000, 50000)])
        # gasto con recibo: una sola foto, solo de su caja, y solo el dueño la ve
        g = caj.post(ruta + "movimiento", json={"tipo": "gasto", "monto": 6000, "motivo": "Hielo control"}).json["id"]
        foto = lambda cli, x=g: cli.post(f"/api/admin/dinero/{x}/foto", data=b"\xff\xd8\xffx", content_type="image/jpeg").status_code
        self.assertEqual((foto(self.caj), foto(caj), foto(caj)), (409, 200, 409))
        self.assertEqual((dueno.get(f"/api/admin/dinero/{g}/foto").status_code, caj.get(f"/api/admin/dinero/{g}/foto").status_code), (200, 403))
        self.assertEqual([x["foto"] for x in control()["gastos"] if x["id"] == g], [1])
        # propina y transferencia
        dueno.post("/api/admin/mesa", json={"nombre": "Mesa CT"})
        n = len(dueno.get("/api/caja").json["mesas"]) - 1
        self.pedir(n, "ct1", [{"plato": 8, "cantidad": 1}])
        m = self.mesa(n)
        self.assertEqual(caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"total": 10000, "propina": 1000, "pagos": [{"metodo": "Transferencia", "monto": 11000, "referencia": "CT-1"}]}).status_code, 200)
        self.assertEqual((fila()["cuentas"], fila()["con_propina"]), (1, 1))
        # un pedido cancelado en preparación queda a la vista
        p = self.pedir(n, "ct2", [{"plato": 8, "cantidad": 1}])
        pid = self.mesa(n)["pedidos"][0]["id"]
        self.coc.post(f"/api/pedido/{pid}/estado", json={"desde": "nuevo"})
        caj.post(f"/api/pedido/{pid}/anular", json={"motivo": "Se fue"})
        x = [c for c in cons()["cancelados"] if c["id"] == pid][0]
        self.assertEqual((x["anulado_por"], x["total"], bool(x["empezado"])), ("Control", 10000, True))
        # no se cierra con mesas sin cobrar sin saberlo; queda anotado
        self.pedir(n, "ct3", [{"plato": 8, "cantidad": 1}])
        cierre = {"contado": 34000, "transferencias": 11000, "queda": 4000, "entrega_a": "Rosa"}
        r = caj.post(ruta + "cerrar", json=cierre)
        self.assertEqual(r.status_code, 409)
        self.assertIn("Mesa CT ($10.000)", r.json["mesas"])
        self.assertEqual(caj.post(ruta + "cerrar", json={**cierre, "queda": 34001, "mesas_avisadas": True}).status_code, 400)
        self.assertEqual(caj.post(ruta + "cerrar", json={**cierre, "mesas_avisadas": ["Mesa X ($1)"]}).status_code, 409)  # la lista cambió
        self.assertEqual(caj.post(ruta + "cerrar", json={**cierre, "mesas_avisadas": r.json["mesas"]}).status_code, 200)
        c = [c for c in cons()["cierres"] if c["cajero"] == "Control"][0]
        self.assertIn("Mesa CT", c["mesas_sin_cobrar"])
        self.assertEqual((c["entrega_a"], c["queda"], c["recibido"], c["base_asignada"]), ("Rosa", 4000, None, 50000))
        # entrega: se confirma una vez
        self.assertEqual([e["contado"] - e["queda"] for e in control()["entregas"] if e["id"] == c["id"]], [30000])
        self.assertEqual([dueno.post(f"/api/admin/turno/{c['id']}/recibido", json={"monto": 29000}).status_code for _ in range(2)], [200, 409])
        self.assertEqual([c2["recibido"] for c2 in cons()["cierres"] if c2["id"] == c["id"]], [29000])
        # entregó 1.000 menos: queda pendiente hasta que el dueño lo resuelva
        resolver = lambda: dueno.post(f"/api/admin/cajero/{cid}/resolver", json={"turno": c["id"], "tipo": "faltante", "motivo": "Lo repuso hoy"}).status_code
        self.assertEqual([p["falta"] for p in yo()["pendientes"]], [1000])
        self.assertEqual(resolver(), 200)
        # rechazar deja al cajero con el pendiente; corregirlo lo quita
        t = [x for x in control()["transferencias"] if x["referencia"] == "CT-1"][0]["id"]
        rev = lambda que, i, **d: dueno.post(f"/api/admin/control/{que}/{i}", json=d).status_code
        self.assertEqual(yo()["pendientes"], [])
        self.assertEqual((rev("transferencia", t), rev("gasto", g, ok=False), caj.post(f"/api/admin/control/gasto/{g}", json={"ok": True}).status_code), (400, 400, 403))
        self.assertEqual((rev("transferencia", t, ok=False), rev("gasto", g, ok=False, motivo="No es de aquí")), (200, 200))
        self.assertEqual([(p["falta"], p["falta_banco"]) for p in yo()["pendientes"]], [(6000, 11000)])
        self.assertEqual((fila()["no_llegaron"], fila()["rechazados"]), (11000, 6000))
        self.assertEqual(rev("gasto", g, ok=False, motivo="Otra vez"), 409)  # otra pestaña ya lo revisó
        self.assertEqual((rev("transferencia", t, ok=True), rev("gasto", g, ok=True)), (200, 200))
        self.assertEqual((rev("gasto", g, ok=True), rev("gasto", g, ok=None), rev("gasto", g, ok=False, motivo="x")), (409, 200, 200))
        self.assertEqual([p["falta"] for p in yo()["pendientes"]], [6000])
        self.assertEqual((resolver(), yo()["pendientes"]), (200, []))
        self.assertEqual(rev("transferencia", t, ok=None), 200)
        self.assertEqual(rev("transferencia", t, ok=False), 200)
        self.assertEqual([(p["falta"], p["falta_banco"]) for p in yo()["pendientes"]], [(0, 11000)])  # lo ya resuelto no revive
        self.assertEqual((rev("transferencia", t, ok=True), rev("gasto", g, ok=True)), (200, 200))
        self.assertEqual((yo()["pendientes"], [x for x in control()["gastos"] if x["id"] == g]), ([], []))
        # retiro del dueño: baja lo esperado del cajero
        caj.post(ruta + "abrir", json={"base": 50000})
        tid = caj.get("/api/admin/efectivo").json["turno"]["id"]
        self.assertEqual(dueno.post(ruta + "movimiento", json={"tipo": "retiro", "monto": 20000, "motivo": "Banco", "turno_id": tid}).status_code, 200)
        self.assertEqual([(a_["esperado"], a_["retiros"]) for a_ in cons()["abiertas"] if a_["id"] == tid], [(30000, 20000)])
        caj.post(ruta + "cerrar", json={"contado": 30000, "mesas_avisadas": True})
        self.assertEqual([e["entrega_a"] for e in control()["entregas"] if e["id"] == tid], ["No dijo"])

    def test_descuadre_avisa(self):
        caj, dueno = self.nuevo_cajero("Descuadre"), self.caja
        mios = lambda: [x for x in dueno.get("/api/admin/nuevos").json["descuadres"] if x["cajero"] == "Descuadre"]
        def turno(contado, **extra):
            caj.post("/api/admin/efectivo/abrir", json={"base": 50000})
            return caj.post("/api/admin/efectivo/cerrar", json={"contado": contado, "mesas_avisadas": True, **extra}).status_code
        self.assertEqual((turno(50000), mios()), (200, []))  # si cuadra no molesta
        self.assertEqual(turno(60000, queda=55000), 400)  # lo que sobra no se queda en la caja
        self.assertEqual(turno(60000, queda=50000), 200)
        self.assertEqual(turno(45000), 200)
        self.assertEqual([(x["diferencia"], x["recaudo"]) for x in mios()], [(-5000, 0), (10000, 0)])
        self.assertEqual(caj.post(f"/api/admin/turno/{mios()[0]['id']}/enterado", json={}).status_code, 403)
        self.assertEqual(dueno.post(f"/api/admin/turno/{mios()[0]['id']}/enterado", json={}).status_code, 200)
        self.assertEqual([x["diferencia"] for x in mios()], [10000])
        c = [x for x in dueno.get("/api/admin/consolidado?periodo=dia").json["cajeros"] if x["nombre"] == "Descuadre"][0]
        self.assertEqual((c["falta"], c["sobra"], c["falta_banco"], c["sobra_banco"], c["diferencia"]), (5000, 10000, 0, 0, 5000))  # uno no tapa al otro

    def test_envio_sin_respuesta(self):
        mesas = self.caja.get("/api/caja").json["mesas"]
        una, otra = mesas[0]["token"], mesas[1]["token"]
        plato = [p for p in self.caja.get(f"/api/mesa/{una}").json["platos"] if p["disponible"]][0]["id"]
        self.assertIsNone(self.caja.get(f"/api/mesa/{una}/envio/perdido1").json["pedido"])
        pid = self.caja.post(f"/api/mesa/{una}/pedido", json={"clave": "perdido1", "items": [{"plato": plato, "cantidad": 1, "nota": ""}]}).json["pedido"]
        self.assertEqual(self.caja.get(f"/api/mesa/{una}/envio/perdido1").json["pedido"], pid)
        self.assertIsNone(self.caja.get(f"/api/mesa/{otra}/envio/perdido1").json["pedido"])  # otra mesa no se entera

    def test_costos_no_cambian_el_pasado(self):
        caj, dueno = self.nuevo_cajero("Costos"), self.caja
        caj.post("/api/admin/efectivo/abrir", json={"base": 0})
        plato = {"categoria": "X", "nombre": "Prueba costo", "precio": 10000}
        dueno.post("/api/admin/plato", json=plato)
        pid = [p for p in dueno.get("/api/admin").json["platos"] if p["nombre"] == "Prueba costo"][0]["id"]
        dueno.post("/api/admin/mesa", json={"nombre": "Mesa CO"})
        n = len(dueno.get("/api/caja").json["mesas"]) - 1
        def vender(k):
            self.pedir(n, k, [{"plato": pid, "cantidad": 2}])
            m = self.mesa(n)
            self.assertEqual(caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"total": 20000, "propina": 0, "pagos": [{"metodo": "Efectivo", "monto": 20000, "recibido": 20000}]}).status_code, 200)
        costo = lambda: dueno.get("/api/admin/consolidado?periodo=dia").json["total"]["costo_platos"]
        antes = costo()
        vender("co1")
        self.assertEqual(costo(), antes)
        dueno.post("/api/admin/plato", json={**plato, "id": pid, "costo": 3000})
        self.assertEqual(costo(), antes + 6000)  # faltaba el costo: se completa una vez
        dueno.post("/api/admin/plato", json={**plato, "id": pid, "costo": 4000})
        self.assertEqual(costo(), antes + 6000)
        vender("co2")
        self.assertEqual(costo(), antes + 6000 + 8000)
        # un ingrediente barato por gramo conserva su costo
        dueno.post("/api/admin/insumo", json={"categoria": "Otros", "nombre": "Sal", "unidad": "g", "costo": 0.25, "cantidad": 1000, "minimo": 0})
        sal = lambda: [i for i in dueno.get("/api/admin/insumos").json["insumos"] if i["nombre"] == "Sal"][0]
        self.assertEqual(sal()["costo"], 0.25)
        dueno.post(f"/api/admin/insumo/{sal()['id']}/movimiento", json={"tipo": "compra", "cantidad": 1000, "total": 350})
        self.assertEqual((sal()["costo"], sal()["cantidad"]), (0.3, 2000))

    def test_tiempo_real(self):
        """Quien espera se entera apenas alguien guarda; leer o fallar no avisa."""
        import threading, time
        def version(v="", **k):
            return a.app.test_client().get("/api/cambio", query_string={"v": v, **k}).json
        v = version()["v"]
        self.assertEqual(version(v, ya=1)["v"], v)
        self.caja.get("/api/admin/gastos?mes=2026-12"); self.caja.get("/api/admin/consolidado?periodo=dia")
        self.caja.post("/api/admin/aseador", json={"nombre": ""})
        self.assertEqual(version(v, ya=1)["v"], v)
        r = []
        h = threading.Thread(target=lambda: r.append((version(v)["v"], time.time())))
        h.start(); time.sleep(.3)
        self.assertEqual(r, [])  # sigue esperando
        t = time.time()
        self.caja.post("/api/admin/aseador", json={"nombre": "Aviso"})
        h.join(3)
        self.assertNotEqual(r[0][0], v)
        self.assertLess(r[0][1] - t, 1)
        self.assertEqual(a.esperando, 0)
        a.ESPERAS_MAX, antes = 0, a.ESPERAS_MAX
        try:
            self.assertTrue(version(r[0][0])["lleno"])  # lleno: responde sin esperar
        finally:
            a.ESPERAS_MAX = antes

    def test_pendientes_del_cajero(self):
        """Con la caja abierta o dinero faltante no se quita; el dueño lo resuelve con motivo."""
        pia = self.nuevo_cajero("Pia")
        def yo():
            return [x for x in self.caja.get("/api/admin/cajeros").json["cajeros"] if x["nombre"] == "Pia"][0]
        cid = yo()["id"]
        def post(que, cli=None, **d):
            return (cli or self.caja).post(f"/api/admin/cajero/{cid}/{que}", json=d).status_code
        self.assertEqual(yo()["pendientes"], [])
        pia.post("/api/admin/efectivo/abrir", json={"base": 50000})
        uno = yo()["pendientes"][0]
        self.assertEqual((uno["tipo"], uno["esperado"]), ("abierta", 50000))
        d = pia.get("/api/caja").json
        self.assertEqual((d["caja_desde"], d["caja_minutos"]), (uno["abierto"], 1))  # hora de ingreso, desde el minuto 1
        self.assertIsNone(self.caja.get("/api/caja").json["caja_desde"])
        self.assertEqual(post("quitar"), 409)
        bien = {"turno": uno["turno"], "tipo": "abierta", "motivo": "Se fue sin cerrar"}
        self.assertEqual(post("resolver", **{**bien, "motivo": "  "}), 400)
        self.assertEqual(post("resolver", **{**bien, "motivo": "x"}), 400)
        self.assertEqual(post("resolver", pia, **bien), 403)  # el cajero no se perdona solo
        self.assertEqual(post("resolver", **{**bien, "tipo": "faltante"}), 409)
        self.assertEqual(post("resolver", **{**bien, "turno": 99999}), 409)
        self.assertEqual(post("quitar"), 409)
        # cierre con faltante: sigue pendiente hasta el motivo
        r = pia.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 45000}).json
        self.assertEqual(r["diferencia"], -5000)
        self.assertEqual(post("resolver", **bien), 409)  # ya no está abierta
        falta = yo()["pendientes"]
        self.assertEqual([(x["tipo"], x["falta"]) for x in falta], [("faltante", 5000)])
        # y abre otra: dos pendientes
        pia.post("/api/admin/efectivo/abrir", json={"base": 10000})
        dos = yo()["pendientes"]
        self.assertEqual([x["tipo"] for x in dos], ["abierta", "faltante"])
        self.assertEqual(post("resolver", turno=falta[0]["turno"], tipo="faltante", motivo="Se le descontó del pago"), 200)
        self.assertEqual(post("quitar"), 409)
        self.assertEqual(post("resolver", turno=dos[0]["turno"], tipo="abierta", motivo="Se fue sin cerrar"), 200)
        self.assertEqual(yo()["pendientes"], [])
        self.assertIsNone(pia.get("/api/admin/efectivo").json["turno"])
        # queda escrito en el consolidado y una caja sin contar no inventa diferencia
        d = self.caja.get("/api/admin/consolidado?periodo=dia").json
        c = {x["id"]: x for x in d["cierres"]}
        self.assertEqual((c[dos[0]["turno"]]["contado"], c[dos[0]["turno"]]["resuelto_motivo"]), (None, "Se fue sin cerrar"))
        self.assertEqual((c[falta[0]["turno"]]["contado"], c[falta[0]["turno"]]["resuelto_motivo"]), (45000, "Se le descontó del pago"))
        self.assertEqual([x["diferencia"] for x in d["cajeros"] if x["cajero_id"] == cid], [-5000])
        # contando el dinero
        pia.post("/api/admin/efectivo/abrir", json={"base": 20000})
        t = yo()["pendientes"][0]["turno"]
        self.assertEqual(post("resolver", turno=t, tipo="abierta", motivo="Conté la caja yo", contado=18000), 200)
        self.assertEqual(yo()["pendientes"], [])
        # un sobrante no es una deuda
        pia.post("/api/admin/efectivo/abrir", json={"base": 1000})
        pia.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 1500})
        self.assertEqual(post("quitar"), 200)
        self.assertEqual(pia.get("/api/caja").status_code, 401)

    def test_gastos_y_permisos(self):
        mes = a.ahora()[:7]
        otro_mes = "2020-01"
        self.assertEqual(self.caja.get(f"/api/admin/gastos?mes={mes}").status_code, 200)
        # permisos
        for cli in (self.caj, self.coc, a.app.test_client()):
            self.assertIn(cli.get(f"/api/admin/gastos?mes={mes}").status_code, (401, 403))
            self.assertIn(cli.post("/api/admin/gasto", json={"categoria": "otros", "descripcion": "x", "monto": 1, "fecha": mes+"-01", "mes": mes, "pagado": False, "mensual": False}).status_code, (401, 403))
        # validaciones
        base = {"categoria": "energia", "descripcion": "Luz", "monto": 100000, "fecha": mes+"-15", "mes": mes, "pagado": False, "mensual": False}
        for mal in (
            {**base, "categoria": "nope"},
            {**base, "monto": 0},
            {**base, "monto": 10**9 + 1},
            {**base, "fecha": "2026-02-30"},
            {**base, "mes": "2026-13"},
            {**base, "mes": "nope"},
        ):
            self.assertEqual(self.caja.post("/api/admin/gasto", json=mal).status_code, 400)
        # crear, editar
        r = self.caja.post("/api/admin/gasto", json=base)
        self.assertEqual(r.status_code, 200)
        gid = r.json["id"]
        r2 = self.caja.post("/api/admin/gasto", json={**base, "id": gid, "monto": 120000, "pagado": True})
        self.assertEqual(r2.status_code, 200)
        g = [x for x in self.caja.get(f"/api/admin/gastos?mes={mes}").json["gastos"] if x["id"] == gid][0]
        self.assertEqual((g["monto"], g["pagado"], g["categoria"]), (120000, True, "energia"))
        # pagar / desmarcar
        self.assertEqual(self.caja.post(f"/api/admin/gasto/{gid}/pagado", json={"pagado": False}).status_code, 200)
        g = [x for x in self.caja.get(f"/api/admin/gastos?mes={mes}").json["gastos"] if x["id"] == gid][0]
        self.assertFalse(g["pagado"])
        # foto privada
        jpg = b"\xff\xd8\xffgasto-foto"
        self.assertEqual(self.caja.post(f"/api/admin/gasto/{gid}/foto", data=jpg, content_type="image/jpeg").status_code, 200)
        # url expuesta solo a dueño
        g = [x for x in self.caja.get(f"/api/admin/gastos?mes={mes}").json["gastos"] if x["id"] == gid][0]
        self.assertTrue(g["foto"])
        self.assertEqual(self.caj.get(g["foto"]).status_code, 403)
        self.assertEqual(self.coc.get(g["foto"]).status_code, 403)
        self.assertEqual(a.app.test_client().get(g["foto"]).status_code, 401)
        self.assertEqual(self.caja.get(g["foto"]).status_code, 200)
        self.assertEqual(self.caja.get(g["foto"]).mimetype, "image/jpeg")
        # mensual: se crea serie, por_confirmar no suma, confirmar lo suma, no duplica, quitado no reaparece
        mbase = {**base, "descripcion": "Arriendo", "categoria": "arriendo", "monto": 500000, "mensual": True, "mes": otro_mes, "fecha": otro_mes+"-01"}
        r3 = self.caja.post("/api/admin/gasto", json=mbase)
        self.assertEqual(r3.status_code, 200)
        mid = r3.json["id"]
        # consultar mes siguiente genera copia por confirmar
        sig = "2020-02"
        gs = self.caja.get(f"/api/admin/gastos?mes={sig}").json
        copias = [x for x in gs["gastos"] if x["descripcion"] == "Arriendo" and x["mensual"]]
        self.assertEqual(len(copias), 1)
        copia = copias[0]
        self.assertTrue(copia["por_confirmar"])
        self.assertFalse(copia["pagado"])
        self.assertEqual(copia["monto"], 500000)
        # por_confirmar no suma
        self.assertEqual(gs["total"], 0)
        # no marcar pagado mientras por confirmar
        self.assertEqual(self.caja.post(f"/api/admin/gasto/{copia['id']}/pagado", json={"pagado": True}).status_code, 409)
        # no duplica al consultar de nuevo
        gs2 = self.caja.get(f"/api/admin/gastos?mes={sig}").json
        self.assertEqual(len([x for x in gs2["gastos"] if x["descripcion"] == "Arriendo" and x["mensual"]]), 1)
        # confirmar (editar) lo hace sumar
        self.assertEqual(self.caja.post("/api/admin/gasto", json={**mbase, "id": copia["id"], "mes": sig, "fecha": sig+"-01", "monto": 510000}).status_code, 200)
        gs3 = self.caja.get(f"/api/admin/gastos?mes={sig}").json
        conf = [x for x in gs3["gastos"] if x["id"] == copia["id"]][0]
        self.assertFalse(conf["por_confirmar"])
        self.assertEqual(gs3["total"], 510000)
        # quitar lógico: no reaparece
        self.assertEqual(self.caja.post(f"/api/admin/gasto/{conf['id']}/quitar", json={}).status_code, 200)
        gs4 = self.caja.get(f"/api/admin/gastos?mes={sig}").json
        self.assertNotIn(conf["id"], [x["id"] for x in gs4["gastos"]])
        gs5 = self.caja.get(f"/api/admin/gastos?mes={sig}").json
        self.assertNotIn("Arriendo", [x["descripcion"] for x in gs5["gastos"] if x["mensual"]])
        # quitar normal
        self.assertEqual(self.caja.post(f"/api/admin/gasto/{gid}/quitar", json={}).status_code, 200)
        self.assertNotIn(gid, [x["id"] for x in self.caja.get(f"/api/admin/gastos?mes={mes}").json["gastos"]])

    def test_consolidado_cifras_exactas(self):
        # prepara datos controlados: un cajero, una venta con costo conocido, una sin costo, gasto de caja y gasto fijo confirmado
        caj = self.nuevo_cajero("Cons")
        hoy = date.today().isoformat()
        mes = hoy[:7]
        antes = self.caja.get(f"/api/admin/consolidado?periodo=dia&fecha={hoy}").json["total"]
        # mesa propia para no depender del estado dejado por otras pruebas
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa Conso"})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 1
        # plato con costo
        p = [x for x in self.caja.get("/api/admin").json["platos"] if x["id"] == 1][0]
        self.caja.post("/api/admin/plato", json={**p, "precio": 9000, "costo": 3000, "disponible": True})
        # plato sin costo (asegurar None)
        p2 = [x for x in self.caja.get("/api/admin").json["platos"] if x["id"] == 2][0]
        self.caja.post("/api/admin/plato", json={**p2, "precio": 11000, "costo": None, "disponible": True})
        # abrir caja y vender
        self.assertEqual(caj.post("/api/admin/efectivo/abrir", json={"base": 10000}).status_code, 200)
        self.pedir(k, "co1", [{"plato": 1, "cantidad": 2}])  # 9000*2=18000, costo 3000*2=6000
        cuenta = self.mesa(k)["cuenta"]
        total1 = self.mesa(k)["total"]
        self.assertEqual(total1, 18000)
        self.assertEqual(caj.post(f"/api/cuenta/{cuenta}/cobrar", json={"metodo": "Efectivo", "total": total1, "recibido": 20000}).status_code, 200)
        self.pedir(k, "co2", [{"plato": 2, "cantidad": 1}])  # 11000 sin costo
        cuenta2 = self.mesa(k)["cuenta"]
        total2 = self.mesa(k)["total"]
        self.assertEqual(total2, 11000)
        r_cobro = caj.post(f"/api/cuenta/{cuenta2}/cobrar", json={"metodo": "Transferencia", "total": total2, "referencia": "TR-CONSO-1"})
        self.assertEqual(r_cobro.status_code, 200, r_cobro.json)
        # gasto de caja del cajero
        self.assertEqual(caj.post("/api/admin/efectivo/movimiento", json={"tipo": "gasto", "monto": 2000, "motivo": "Bolsas"}).status_code, 200)
        # gasto fijo confirmado del mes (no mensual/por_confirmar)
        self.assertEqual(self.caja.post("/api/admin/gasto", json={"categoria": "arriendo", "descripcion": "Arriendo local", "monto": 300000, "fecha": hoy, "mes": mes, "pagado": False, "mensual": False}).status_code, 200)
        # cerrar caja con diferencia
        self.assertEqual(caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 25500, "transferencias": 11000}).status_code, 200)  # esperado 10000+18000-2000=26000, dif -500
        r = self.caja.get(f"/api/admin/consolidado?periodo=dia&fecha={hoy}")
        self.assertEqual(r.status_code, 200)
        d = r.json
        self.assertEqual((d["periodo"], d["desde"], d["hasta"]), ("dia", hoy, hoy))
        # cifras exactas del día (delta respecto al estado previo del mismo día)
        y, mm = int(mes[:4]), int(mes[5:7])
        dias_mes = (date(y + (mm == 12), 1 if mm == 12 else mm + 1, 1) - date(y, mm, 1)).days
        gasto_fijo_dia = int(round(300000 / dias_mes))  # redondeo solo al final por día => 1 día
        t = d["total"]
        self.assertEqual(t["ventas"] - antes["ventas"], 29000)
        self.assertEqual(t["efectivo"] - antes["efectivo"], 18000)
        self.assertEqual(t["transferencias"] - antes["transferencias"], 11000)
        self.assertEqual(t["tarjetas"] - antes["tarjetas"], 0)
        self.assertEqual(t["costo_platos"] - antes["costo_platos"], 6000)
        self.assertEqual(t["platos_sin_costo"] - antes["platos_sin_costo"], 1)  # 1 unidad sin costo
        self.assertEqual(t["gastos_caja"] - antes["gastos_caja"], 2000)
        self.assertEqual(t["gastos_fijos"] - antes["gastos_fijos"], gasto_fijo_dia)
        self.assertEqual(t["ganancia"] - antes["ganancia"], 29000 - 6000 - 2000 - gasto_fijo_dia)
        self.assertEqual(t["diferencia"] - antes["diferencia"], -500)
        # cajero en consolidado
        fila = [x for x in d["cajeros"] if x["nombre"] == "Cons"][0]
        self.assertEqual((fila["ventas"], fila["efectivo"], fila["transferencias"], fila["tarjetas"], fila["diferencia"], fila["cierres"]), (29000, 18000, 11000, 0, -500, 1))
        self.assertTrue(any(c["cajero"] == "Cons" and c["total_ventas"] == 29000 for c in d["cierres"]))
        # semana y mes responden y contienen el día
        sem = self.caja.get(f"/api/admin/consolidado?periodo=semana&fecha={hoy}").json
        self.assertEqual(sem["periodo"], "semana")
        self.assertTrue(sem["desde"] <= hoy <= sem["hasta"])
        self.assertGreaterEqual(sem["total"]["ventas"], t["ventas"])
        mres = self.caja.get(f"/api/admin/consolidado?periodo=mes&fecha={hoy}").json
        self.assertEqual(mres["periodo"], "mes")
        self.assertTrue(mres["desde"] <= hoy <= mres["hasta"])
        self.assertGreaterEqual(mres["total"]["ventas"], t["ventas"])
        # validaciones
        self.assertEqual(self.caja.get("/api/admin/consolidado?periodo=dia&fecha=mala").status_code, 400)
        self.assertEqual(self.caja.get("/api/admin/consolidado?periodo=dia&fecha=2099-01-01").status_code, 400)
        # permisos
        self.assertEqual(self.caj.get(f"/api/admin/consolidado?periodo=dia&fecha={hoy}").status_code, 403)

    def test_migracion_esquema_viejo(self):
        # simula una base vieja sin cajero_id y con índice único global de turno abierto
        fd, ruta = tempfile.mkstemp(suffix=".db")
        os.close(fd)
        con = a.sqlite3.connect(ruta)
        con.executescript("""
        CREATE TABLE config (clave TEXT PRIMARY KEY, valor TEXT NOT NULL);
        CREATE TABLE mesas (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, token TEXT NOT NULL UNIQUE, activa INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE fotos (id INTEGER PRIMARY KEY, jpeg BLOB NOT NULL);
        CREATE TABLE platos (id INTEGER PRIMARY KEY, categoria TEXT NOT NULL, nombre TEXT NOT NULL, descripcion TEXT NOT NULL DEFAULT '', precio INTEGER NOT NULL, disponible INTEGER NOT NULL DEFAULT 1, activo INTEGER NOT NULL DEFAULT 1, stock INTEGER, foto INTEGER REFERENCES fotos(id));
        CREATE TABLE cuentas (id INTEGER PRIMARY KEY, mesa_id INTEGER NOT NULL REFERENCES mesas(id), abierta TEXT NOT NULL, cerrada TEXT, metodo TEXT, total INTEGER, recibido INTEGER);
        CREATE UNIQUE INDEX una_cuenta_abierta ON cuentas(mesa_id) WHERE cerrada IS NULL;
        CREATE TABLE pedidos (id INTEGER PRIMARY KEY, cuenta_id INTEGER NOT NULL REFERENCES cuentas(id), clave TEXT NOT NULL UNIQUE, estado TEXT NOT NULL DEFAULT 'nuevo', creado TEXT NOT NULL);
        CREATE TABLE items (id INTEGER PRIMARY KEY, pedido_id INTEGER NOT NULL REFERENCES pedidos(id), plato_id INTEGER NOT NULL REFERENCES platos(id), nombre TEXT NOT NULL, precio INTEGER NOT NULL, cantidad INTEGER NOT NULL, nota TEXT NOT NULL DEFAULT '');
        CREATE TABLE meseros (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, pin TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE cajeros (id INTEGER PRIMARY KEY, nombre TEXT NOT NULL, correo TEXT NOT NULL, clave TEXT NOT NULL, activo INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE insumos (id INTEGER PRIMARY KEY, categoria TEXT NOT NULL, nombre TEXT NOT NULL, unidad TEXT NOT NULL, cantidad REAL NOT NULL DEFAULT 0, costo INTEGER NOT NULL DEFAULT 0, minimo REAL NOT NULL DEFAULT 0, activo INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE movimientos (id INTEGER PRIMARY KEY, insumo_id INTEGER NOT NULL REFERENCES insumos(id), tipo TEXT NOT NULL, cantidad REAL NOT NULL, valor INTEGER NOT NULL DEFAULT 0, nota TEXT NOT NULL DEFAULT '', creado TEXT NOT NULL);
        CREATE TABLE turnos (id INTEGER PRIMARY KEY, abierto TEXT NOT NULL, base INTEGER NOT NULL, cerrado TEXT, esperado INTEGER, contado INTEGER, abrio TEXT, cerro TEXT, transferencias INTEGER, transf_contado INTEGER);
        CREATE UNIQUE INDEX un_turno_abierto ON turnos((1)) WHERE cerrado IS NULL;
        CREATE TABLE dinero (id INTEGER PRIMARY KEY, turno_id INTEGER REFERENCES turnos(id), tipo TEXT NOT NULL, monto INTEGER NOT NULL, motivo TEXT NOT NULL, creado TEXT NOT NULL);
        """)
        con.execute("INSERT INTO config VALUES('secreto','s')")
        con.execute("INSERT INTO config VALUES('nombre','Viejo')")
        con.execute("INSERT INTO config VALUES('correo','caja@demo.com')")
        con.execute("INSERT INTO config VALUES('clave',?)", (a.generate_password_hash("Demo2026"),))
        con.execute("INSERT INTO config VALUES('pin_cocina',?)", (a.generate_password_hash("123456"),))
        con.execute("INSERT INTO mesas(nombre,token) VALUES('M1','tok1')")
        con.execute("INSERT INTO platos(categoria,nombre,precio) VALUES('A','P',1000)")
        con.execute("INSERT INTO cajeros(nombre,correo,clave,activo) VALUES('Ana','ana@viejo.co','x',1)")
        con.execute("INSERT INTO cajeros(nombre,correo,clave,activo) VALUES('Bob','bob@viejo.co','x',1)")
        # turno abierto viejo sin cajero_id, con nombre que coincide con un solo cajero -> se asigna
        con.execute("INSERT INTO turnos(abierto,base,abrio) VALUES('2020-01-01 10:00:00', 777, 'Ana')")
        # turno cerrado viejo sin match único -> queda NULL
        con.execute("INSERT INTO turnos(abierto,base,cerrado,abrio) VALUES('2020-01-01 08:00:00', 500, '2020-01-01 09:00:00', 'Nadie')")
        # turno cerrado viejo con nombre único -> se asigna
        con.execute("INSERT INTO turnos(abierto,base,cerrado,abrio) VALUES('2020-01-01 07:00:00', 100, '2020-01-01 07:30:00', 'Ana')")
        # cuenta cobrada vieja sin cajero_id
        con.execute("INSERT INTO cuentas(mesa_id,abierta,cerrada,metodo,total,recibido) VALUES(1,'2020-01-01 09:00:00','2020-01-01 11:00:00','Efectivo',1000,1000)")
        con.execute("ALTER TABLE cuentas ADD COLUMN referencia TEXT")
        con.execute("INSERT INTO cuentas(mesa_id,abierta,cerrada,metodo,total,recibido,referencia) VALUES(1,'2020-01-01 12:00:00','2020-01-01 13:00:00','Transferencia',2000,2000,'VIEJA-1')")
        con.commit()
        con.close()
        # apuntar app a esta DB y migrar
        viejo = a.DB
        a.DB = ruta
        try:
            a.iniciar()
            con = a.conectar()
            # datos preservados y migración de cajero por nombre exacto único
            t = con.execute("SELECT * FROM turnos WHERE id=1").fetchone()
            self.assertEqual((t["base"], t["abierto"], t["cerrado"], t["cajero_id"]), (777, "2020-01-01 10:00:00", None, 1))
            # sin match único queda NULL
            t2 = con.execute("SELECT * FROM turnos WHERE id=2").fetchone()
            self.assertIsNone(t2["cajero_id"])
            # cerrado también se asigna
            t3 = con.execute("SELECT * FROM turnos WHERE id=3").fetchone()
            self.assertEqual(t3["cajero_id"], 1)
            cols = [x["name"] for x in con.execute("PRAGMA table_info(turnos)")]
            self.assertIn("cajero_id", cols)
            self.assertIn("propina", [x["name"] for x in con.execute("PRAGMA table_info(cuentas)")])
            self.assertIn("anulado_motivo", [x["name"] for x in con.execute("PRAGMA table_info(pedidos)")])
            # migración de pagos: uno por cuenta cobrada, una sola vez
            pagos = [dict(x) for x in con.execute("SELECT * FROM pagos ORDER BY cuenta_id, id")]
            self.assertEqual([(p["cuenta_id"], p["metodo"], p["monto"], p["recibido"], p["referencia"]) for p in pagos],
                             [(1, "Efectivo", 1000, 1000, None), (2, "Transferencia", 2000, None, "VIEJA-1")])
            self.assertEqual([c["propina"] for c in con.execute("SELECT propina FROM cuentas ORDER BY id")], [0, 0])
            a.iniciar()
            con2 = a.conectar()
            self.assertEqual(con2.execute("SELECT COUNT(*) FROM pagos").fetchone()[0], 2)
            con2.close()
            # índice viejo global eliminado y existe uno nuevo parcial por cajero_id
            idx = [dict(x) for x in con.execute("PRAGMA index_list(turnos)").fetchall()]
            nombres = [i["name"] for i in idx]
            self.assertNotIn("un_turno_abierto", nombres)
            # debe haber un índice único parcial para cajero_id (nombre esperado por contrato/impl)
            parciales = [i["name"] for i in idx if i["unique"] and i["partial"]]
            self.assertTrue(parciales, "falta índice único parcial para turnos abiertos por cajero")
            # y debe involucrar cajero_id
            cols_idx = []
            for n in parciales:
                cols_idx += [r["name"] for r in con.execute(f"PRAGMA index_info({n})").fetchall()]
            self.assertIn("cajero_id", cols_idx)
            # el nuevo índice permite otro turno abierto de otro cajero (cajero_id distinto) pero no dos del mismo
            # Ana (id=1) ya tiene turno abierto migrado; Bob (id=2) puede abrir uno
            con.execute("INSERT INTO turnos(abierto,base,cajero_id) VALUES('2020-01-02 10:00:00',2,2)")  # otro cajero: ok
            with self.assertRaises(Exception):
                con.execute("INSERT INTO turnos(abierto,base,cajero_id) VALUES('2020-01-02 11:00:00',3,1)")  # Ana ya tiene uno abierto
            # turno viejo sin cajero_id no bloquea abrir por cajero
            con.execute("INSERT INTO cajeros(nombre,correo,clave,activo) VALUES('C','c@c.co','x',1)")
            con.execute("INSERT INTO turnos(abierto,base,cajero_id) VALUES('2020-01-02 10:00:00',3,3)")
            con.close()
        finally:
            a.DB = viejo
            try:
                os.remove(ruta)
            except OSError:
                pass

    def test_permisos(self):
        self.assertEqual(self.cli.get("/api/caja").status_code, 401)
        self.assertEqual(self.coc.get("/api/caja").status_code, 403)
        self.assertEqual(self.cli.get("/api/cocina").status_code, 401)
        self.assertEqual(self.cli.get("/api/mesa/inventado").status_code, 404)
        self.assertEqual(self.cli.get("/api/nada").status_code, 404)
        for r in ("/api/admin", "/api/red", "/api/qr?base=https://x.co"):
            self.assertEqual(self.caja.get(r).status_code, 200)
        # dueño no abre/cobra/cierra
        self.assertEqual(self.caja.post("/api/admin/efectivo/abrir", json={"base": 1}).status_code, 403)
        self.assertEqual(self.caja.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 0}).status_code, 403)
        for _ in range(5):
            self.cli.post("/api/entrar", json={"pin": "x"})
        self.assertEqual(self.cli.post("/api/entrar", json={"pin": "x"}).status_code, 429)
        # el bloqueo es por cuenta: fallar el PIN no deja al dueño por fuera, fallar su clave sí
        dueno = {"correo": a.DEMO[0], "clave": a.DEMO[1]}
        self.assertEqual(a.app.test_client().post("/api/entrar", json=dueno).status_code, 200)
        for _ in range(5):
            self.cli.post("/api/entrar", json={**dueno, "clave": "mala"})
        self.assertEqual(self.cli.post("/api/entrar", json=dueno).status_code, 429)


    def test_cancelar_orden_estados_y_roles(self):
        for n in ("Mesa CA1", "Mesa CA2", "Mesa CA3", "Mesa CA4"):
            self.caja.post("/api/admin/mesa", json={"nombre": n})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 4
        tok = [self.mesa(k + i)["token"] for i in range(4)]
        def pedir(i, clave, items):
            r = self.cli.post(f"/api/mesa/{tok[i]}/pedido", json={"clave": clave, "items": items})
            self.assertEqual(r.status_code, 200, r.json)
            return r.json["pedido"]
        self.assertEqual(self.caja.post("/api/admin/mesero", json={"nombre": "MeseroCA", "pin": "3399"}).status_code, 200)
        mes = a.app.test_client()
        self.assertEqual(mes.post("/api/entrar", json={"pin": "3399"}).status_code, 200)
        caj = self.nuevo_cajero("Can")
        anon = a.app.test_client()
        def anular(cli, pid, **d):
            return cli.post(f"/api/pedido/{pid}/anular", json=d)

        # motivo obligatorio, máximo 100, y solo dueño o cajero con sesión
        p = pedir(0, "ca1", [{"plato": 3, "cantidad": 1}])
        for cuerpo in ({}, {"motivo": "   "}, {"motivo": "x" * 101}):
            self.assertEqual(anular(self.caja, p, **cuerpo).status_code, 400)
        self.assertEqual(anular(anon, p, motivo="x").status_code, 401)
        self.assertEqual(anular(self.coc, p, motivo="x").status_code, 403)
        self.assertEqual(anular(mes, p, motivo="x").status_code, 403)
        r = anular(caj, p, motivo="Cliente se arrepintió")
        self.assertEqual(r.status_code, 200, r.json)
        mesa1 = [x for x in self.caja.get("/api/caja").json["mesas"] if x["nombre"] == "Mesa CA1"][0]
        self.assertIsNone(mesa1["cuenta"])
        reg = [x for x in self.caja.get("/api/admin/pedidos").json["pedidos"] if x["id"] == p][0]
        self.assertEqual((reg["estado"], reg["anulado_motivo"], reg["anulado_por"]), ("anulado", "Cliente se arrepintió", "Can"))
        self.assertTrue(reg["anulado_en"])
        self.assertEqual(reg["items"][0]["plato_id"], 3)
        self.assertNotIn(p, [x["id"] for x in self.coc.get("/api/cocina").json["pedidos"]])
        self.assertEqual(anular(self.caja, p, motivo="otra").status_code, 409)

        # en preparando sí cancela, pero NO devuelve inventario
        self.caja.post("/api/admin/plato/6/stock", json={"stock": 10})
        stock = lambda: [x for x in self.caja.get("/api/admin").json["platos"] if x["id"] == 6][0]["stock"]
        p2 = pedir(1, "ca2", [{"plato": 6, "cantidad": 3}])
        self.assertEqual(stock(), 7)
        self.assertEqual(self.coc.post(f"/api/pedido/{p2}/estado", json={"desde": "nuevo"}).json["estado"], "preparando")
        self.assertEqual(anular(self.caja, p2, motivo="Ya empezó").status_code, 200)
        self.assertEqual(stock(), 7)

        # en listo y entregado: 409 con el mensaje exacto
        p3 = pedir(2, "ca3", [{"plato": 3, "cantidad": 1}])
        for desde in ("nuevo", "preparando"):
            self.coc.post(f"/api/pedido/{p3}/estado", json={"desde": desde})
        r = anular(self.caja, p3, motivo="Tarde")
        self.assertEqual((r.status_code, r.json["error"]), (409, "Ese pedido ya está listo y no se puede cancelar"))
        self.coc.post(f"/api/pedido/{p3}/estado", json={"desde": "listo"})
        r = anular(caj, p3, motivo="Tarde")
        self.assertEqual((r.status_code, r.json["error"]), (409, "Ese pedido ya está listo y no se puede cancelar"))

        # el dueño también cancela en nuevo
        p4 = pedir(3, "ca4", [{"plato": 3, "cantidad": 1}])
        self.assertEqual(anular(self.caja, p4, motivo="Cancelado por dueño").status_code, 200)

    def test_cobros_del_turno(self):
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa Cobros"})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 1
        ana, leo = self.nuevo_cajero("Ana"), self.nuevo_cajero("Leo")
        self.assertIsNone(ana.get("/api/admin/efectivo").json["turno"])
        for c in (ana, leo):
            self.assertEqual(c.post("/api/admin/efectivo/abrir", json={"base": 1000}).status_code, 200)
        self.assertEqual(ana.get("/api/admin/efectivo").json["turno"]["cobros"], [])
        ids = []
        for clave, plato, total, propina, pagos in (
                ("cobt1", 3, 32000, 2000, [{"metodo": "Efectivo", "monto": 34000, "recibido": 40000}]),
                ("cobt2", 8, 10000, 0, [{"metodo": "Efectivo", "monto": 4000, "recibido": 4000},
                                      {"metodo": "Transferencia", "monto": 6000, "referencia": "COB-1"}])):
            self.pedir(k, clave, [{"plato": plato, "cantidad": 1}])
            ids.append(self.mesa(k)["cuenta"])
            r = ana.post(f"/api/cuenta/{ids[-1]}/cobrar", json={"total": total, "propina": propina, "pagos": pagos})
            self.assertEqual(r.status_code, 200, r.json)
        # una cuenta anulada no es una venta
        pid = self.pedir(k, "cobt3", [{"plato": 8, "cantidad": 1}]).json["pedido"]
        self.assertEqual(ana.post(f"/api/pedido/{pid}/anular", json={"motivo": "Error"}).status_code, 200)
        t = ana.get("/api/admin/efectivo").json["turno"]
        self.assertEqual([(c["cuenta"], c["mesa"], c["quien"], c["total"], c["propina"], c["metodo"], c["pagos"]) for c in t["cobros"]], [
            (ids[1], "Mesa Cobros", "Ana", 10000, 0, "Mixto", [{"metodo": "Efectivo", "monto": 4000}, {"metodo": "Transferencia", "monto": 6000}]),
            (ids[0], "Mesa Cobros", "Ana", 32000, 2000, "Efectivo", [{"metodo": "Efectivo", "monto": 34000}])])
        self.assertEqual((sum(c["total"] for c in t["cobros"]), sum(c["propina"] for c in t["cobros"])), (t["total_ventas"], t["propinas"]))
        for m in a.METODOS:
            self.assertEqual(sum(p["monto"] for c in t["cobros"] for p in c["pagos"] if p["metodo"] == m), t["por_metodo"][m])
        self.assertEqual(leo.get("/api/admin/efectivo").json["turno"]["cobros"], [])
        self.assertEqual(ana.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 39000, "transferencias": 6000}).json["diferencia"], 0)
        leo.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 1000})

    def sql(self, q, v=()):
        c = sqlite3.connect(os.environ["RESTAURANTE_DB"])
        try:
            with c:
                return c.execute(q, v).fetchall()
        finally:
            c.close()

    def test_reporte_platos(self):
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa Reporte"})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 1
        caj = self.nuevo_cajero("Rep")
        self.assertEqual(caj.post("/api/admin/efectivo/abrir", json={"base": 0}).status_code, 200)
        # precio, costo, cantidad vendida: estrella, promover, revisar, pensar y uno sin costo
        filas = [("RE", 20000, 5000, 6), ("RP", 30000, 10000, 1), ("RR", 10000, 8000, 6), ("RN", 9000, 8000, 1), ("RS", 7000, None, 2), ("RZ", 7000, 1000, 0)]
        ids = {}
        for n, precio, costo, cant in filas:
            self.assertEqual(self.caja.post("/api/admin/plato", json={"categoria": "Rep", "nombre": n, "precio": precio, "costo": costo, "disponible": True}).status_code, 200)
            ids[n] = self.sql("SELECT id FROM platos WHERE nombre=?", (n,))[0][0]
        self.pedir(k, "rp1", [{"plato": ids[n], "cantidad": c} for n, _, _, c in filas if c])
        malo = self.pedir(k, "rp2", [{"plato": ids["RE"], "cantidad": 9}]).json["pedido"]
        self.assertEqual(self.caja.post(f"/api/pedido/{malo}/anular", json={"motivo": "Error"}).status_code, 200)
        m = self.mesa(k)
        self.assertEqual(caj.post(f"/api/cuenta/{m['cuenta']}/cobrar", json={"total": m["total"], "propina": 1000,
                         "pagos": [{"metodo": "Efectivo", "monto": m["total"] + 1000, "recibido": m["total"] + 1000}]}).status_code, 200)
        # solo esa cuenta en un día aparte, para que las cifras no dependan de otras pruebas
        self.sql("UPDATE cuentas SET cerrada='2020-03-05 12:00:00' WHERE id=?", (m["cuenta"],))
        d = self.caja.get("/api/admin/reporte-platos?desde=2020-03-05&hasta=2020-03-05").json
        p = {x["nombre"]: (x["cantidad"], x["ventas"], x["costo"], x["ganancia"], x["margen"], x["consejo"]) for x in d["platos"]}
        self.assertEqual({n: p[n] for n in ids}, {
            "RE": (6, 120000, 30000, 90000, 75, "estrella"), "RP": (1, 30000, 10000, 20000, 67, "promover"),
            "RR": (6, 60000, 48000, 12000, 20, "revisar"), "RN": (1, 9000, 8000, 1000, 11, "pensar"),
            "RS": (2, 14000, None, None, None, None), "RZ": (0, 0, None, None, None, None)})
        self.assertEqual(d["sin_costo"], 1)
        vacio = self.caja.get("/api/admin/reporte-platos?desde=2020-01-01&hasta=2020-01-02").json
        self.assertTrue(all(x["cantidad"] == 0 and x["consejo"] is None for x in vacio["platos"]))
        for u in ("reporte-platos", "reporte-cocina"):
            self.assertEqual(self.caja.get(f"/api/admin/{u}?desde=x").status_code, 400)
            self.assertEqual(self.caja.get(f"/api/admin/{u}?desde=2020-01-01&hasta=2022-01-01").status_code, 400)
            self.assertEqual(self.caja.get(f"/api/admin/{u}?desde=2020-01-02&hasta=2020-01-01").status_code, 400)
            self.assertEqual([c.get(f"/api/admin/{u}").status_code for c in (caj, self.coc, self.cli)], [403, 403, 401])
        self.sql("UPDATE platos SET activo=0 WHERE categoria='Rep'")
        caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 0})

    def test_personal(self):
        caj = self.nuevo_cajero("Pers")
        for c, cod in ((caj, 403), (self.coc, 403), (self.cli, 401)):
            self.assertEqual(c.post("/api/admin/aseador", json={"nombre": "X"}).status_code, cod)
        self.assertEqual([c.get("/api/personal").status_code for c in (self.coc, self.cli)], [403, 401])
        self.assertEqual(self.caja.post("/api/admin/aseador", json={"nombre": " "}).status_code, 400)
        self.assertEqual(self.caja.post("/api/admin/aseador", json={"nombre": "Doña Rosa"}).status_code, 200)
        lista = caj.get("/api/personal").json["personal"]
        self.assertTrue(all(set(x) == {"tipo", "id", "nombre"} for x in lista))
        rosa = [x for x in lista if x["nombre"] == "Doña Rosa"][0]
        self.assertEqual(rosa["tipo"], "aseador")
        self.assertTrue(any(x["tipo"] == "cajero" for x in lista))
        u = "/api/admin/efectivo/movimiento"
        self.assertEqual(caj.post("/api/admin/efectivo/abrir", json={"base": 50000}).status_code, 200)
        pago = {"tipo": "gasto", "monto": 20000, "motivo": "Pago a Doña Rosa", "persona": {"tipo": "aseador", "id": rosa["id"]}}
        self.assertEqual(caj.post(u, json=pago).status_code, 200)
        for mal in ({"tipo": "dueño", "id": 1}, {"tipo": "aseador", "id": "1"}, {"tipo": "aseador"}, "x", {}):
            self.assertEqual(caj.post(u, json={**pago, "persona": mal}).status_code, 400)
        self.assertEqual(caj.post(u, json={**pago, "tipo": "entrada"}).status_code, 400)
        self.assertEqual(self.caja.post(f"/api/admin/aseador/{rosa['id']}/quitar", json={}).status_code, 200)
        self.assertEqual(caj.post(u, json=pago).status_code, 409)
        t = caj.get("/api/admin/efectivo").json["turno"]
        self.assertEqual((t["esperado"], [(m["motivo"], m["persona_tipo"], m["persona_id"]) for m in t["movimientos"]]),
                         (30000, [("Pago a Doña Rosa", "aseador", rosa["id"])]))
        self.assertNotIn(rosa, caj.get("/api/personal").json["personal"])
        caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 30000})

    def test_reporte_cocina(self):
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa Cocina"})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 1
        ids = [self.pedir(k, f"repcoc{n}", it).json["pedido"] for n, it in enumerate((
            [{"plato": 3, "cantidad": 1}, {"plato": 3, "cantidad": 1, "nota": "x"}], [{"plato": 3, "cantidad": 1}, {"plato": 6, "cantidad": 1}],
            [{"plato": 6, "cantidad": 1}], [{"plato": 6, "cantidad": 1}]))]
        for i in ids[:2]:
            for e in ("nuevo", "preparando", "listo"):
                self.assertEqual(self.coc.post(f"/api/pedido/{i}/estado", json={"desde": e}).status_code, 200)
        h = self.sql("SELECT empezado, listo_en, entregado_en FROM pedidos WHERE id=?", (ids[0],))[0]
        self.assertTrue(all(h) and h[0] <= h[1] <= h[2])
        self.assertEqual(self.sql("SELECT empezado, listo_en, entregado_en FROM pedidos WHERE id=?", (ids[2],))[0], (None, None, None))
        def horas(i, *v):
            self.sql("UPDATE pedidos SET creado=?, empezado=?, listo_en=?, entregado_en=? WHERE id=?", (*[x and f"2020-04-05 {x}" for x in v], i))
        horas(ids[0], "12:00:00", "12:02:00", "12:10:00", "12:11:00")
        horas(ids[1], "13:00:00", "13:10:00", "13:30:00", "13:33:00")
        self.sql("UPDATE pedidos SET estado='entregado' WHERE id=?", (ids[2],))
        horas(ids[2], "12:30:00", None, None, None)  # pedido viejo, sin horas
        horas(ids[3], "12:40:00", "12:41:00", "12:59:00", None)
        self.sql("UPDATE pedidos SET estado='anulado' WHERE id=?", (ids[3],))
        u = "/api/admin/reporte-cocina?desde=2020-04-05&hasta=2020-04-05"
        d = self.caja.get(u).json
        self.assertEqual((d["pedidos"], d["meta_min"], d["a_tiempo"], d["demorados_total"]), (2, 20, 1, 1))
        self.assertEqual(d["prom"], {"espera": 360, "preparacion": 840, "cocina": 1200, "entrega": 120})
        self.assertEqual(d["por_hora"], [{"hora": 12, "pedidos": 1, "cocina": 600}, {"hora": 13, "pedidos": 1, "cocina": 1800}])
        self.assertEqual([(x["plato_id"], x["pedidos"], x["cocina"]) for x in d["por_plato"]], [(6, 1, 1800), (3, 2, 1200)])
        self.assertEqual(d["demorados"], [{"id": ids[1], "mesa": "Mesa Cocina", "creado": "2020-04-05 13:00:00", "cocina": 1800}])
        for v in (0, 181, "x", None):
            self.assertEqual(self.caja.post("/api/admin/meta-cocina", json={"minutos": v}).status_code, 400)
        self.assertEqual(self.coc.post("/api/admin/meta-cocina", json={"minutos": 30}).status_code, 403)
        self.assertEqual(self.caja.post("/api/admin/meta-cocina", json={"minutos": 30}).status_code, 200)
        d = self.caja.get(u).json
        self.assertEqual((d["meta_min"], d["a_tiempo"], d["demorados"]), (30, 2, []))
        self.caja.post("/api/admin/meta-cocina", json={"minutos": 20})
        vacio = self.caja.get("/api/admin/reporte-cocina?desde=2020-01-01&hasta=2020-01-01").json
        self.assertEqual((vacio["pedidos"], vacio["prom"]["cocina"], vacio["por_hora"]), (0, None, []))
        self.caja.post(f"/api/pedido/{ids[2]}/anular", json={"motivo": "fin"})

    def test_propina_y_pago_mixto(self):
        self.caja.post("/api/admin/mesa", json={"nombre": "Mesa Propina"})
        k = len(self.caja.get("/api/caja").json["mesas"]) - 1
        caj = self.nuevo_cajero("Prop")
        self.assertEqual(caj.post("/api/admin/efectivo/abrir", json={"base": 10000}).status_code, 200)
        antes_caja = self.caja.get("/api/caja").json
        antes = self.caja.get(f"/api/admin/consolidado?periodo=dia&fecha={a.ahora()[:10]}").json["total"]
        def cobrar(cuenta, **d):
            return caj.post(f"/api/cuenta/{cuenta}/cobrar", json=d)

        # propina en efectivo
        self.pedir(k, "pr1", [{"plato": 3, "cantidad": 1}])  # 32000
        c1 = self.mesa(k)["cuenta"]
        r = cobrar(c1, total=32000, propina=5000,
                   pagos=[{"metodo": "Efectivo", "monto": 37000, "recibido": 40000}])
        self.assertEqual((r.status_code, r.json["cambio"]), (200, 3000))
        d1 = self.caja.get(f"/api/cuenta/{c1}").json
        self.assertEqual((d1["total"], d1["propina"], d1["metodo"], d1["recibido"], d1["referencia"]),
                         (32000, 5000, "Efectivo", 40000, None))
        self.assertEqual(d1["pagos"], [{"metodo": "Efectivo", "monto": 37000, "recibido": 40000, "referencia": None}])

        # mixto efectivo + transferencia con propina
        self.pedir(k, "pr2", [{"plato": 6, "cantidad": 1}, {"plato": 8, "cantidad": 1}])  # 7000 + 10000 = 17000
        c2 = self.mesa(k)["cuenta"]
        r = cobrar(c2, total=17000, propina=3000, pagos=[
            {"metodo": "Efectivo", "monto": 8000, "recibido": 10000},
            {"metodo": "Transferencia", "monto": 12000, "referencia": "MIX-ABC"}])
        self.assertEqual((r.status_code, r.json["cambio"]), (200, 2000))
        d2 = self.caja.get(f"/api/cuenta/{c2}").json
        self.assertEqual((d2["total"], d2["propina"], d2["metodo"]), (17000, 3000, "Mixto"))
        self.assertEqual([(p["metodo"], p["monto"], p["recibido"], p["referencia"]) for p in d2["pagos"]],
                         [("Efectivo", 8000, 10000, None), ("Transferencia", 12000, 12000, "MIX-ABC")])

        # cifras exactas: la propina entra al dinero, no a ventas ni ganancia
        turno = caj.get("/api/admin/efectivo").json["turno"]
        self.assertEqual((turno["esperado"], turno["total_ventas"], turno["propinas"]), (55000, 49000, 8000))
        self.assertEqual(turno["por_metodo"], {"Efectivo": 45000, "Tarjeta": 0, "Transferencia": 12000})
        caja = self.caja.get("/api/caja").json
        self.assertEqual({m: caja["por_metodo"][m] - antes_caja["por_metodo"][m] for m in a.METODOS},
                         {"Efectivo": 45000, "Tarjeta": 0, "Transferencia": 12000})
        self.assertEqual(caja["total_dia"] - antes_caja["total_dia"], 49000)
        self.assertEqual(caja["propinas_dia"] - antes_caja["propinas_dia"], 8000)
        self.assertEqual(sorted(v["total"] for v in caja["ventas"] if v["id"] in (c1, c2)), [17000, 32000])

        cons = self.caja.get(f"/api/admin/consolidado?periodo=dia&fecha={a.ahora()[:10]}").json
        t = cons["total"]
        self.assertEqual((t["ventas"] - antes["ventas"], t["propinas"] - antes["propinas"]), (49000, 8000))
        self.assertEqual((t["efectivo"] - antes["efectivo"], t["transferencias"] - antes["transferencias"]), (45000, 12000))
        self.assertEqual(t["ganancia"] - antes["ganancia"], 49000)
        fila = [x for x in cons["cajeros"] if x["nombre"] == "Prop"][0]
        self.assertEqual((fila["ventas"], fila["propinas"], fila["efectivo"], fila["transferencias"], fila["tarjetas"]),
                         (49000, 8000, 45000, 12000, 0))
        cierre = caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 55000, "transferencias": 12000}).json
        self.assertEqual((cierre["esperado"], cierre["diferencia"], cierre["dif_transferencias"]), (55000, 0, 0))
        self.assertEqual([x["propinas"] for x in caj.get("/api/admin/efectivo").json["cierres"] if x["propinas"]], [8000])

        # sumas malas, propina inválida, pagos inválidos y referencia repetida: todo o nada
        self.pedir(k, "pr3", [{"plato": 8, "cantidad": 1}])  # 10000
        c3 = self.mesa(k)["cuenta"]
        self.assertEqual(caj.post("/api/admin/efectivo/abrir", json={"base": 0}).status_code, 200)
        self.addCleanup(lambda: caj.post("/api/admin/efectivo/cerrar", json={"mesas_avisadas": True, "contado": 10000}))
        malos = [
            (400, {"total": 10000, "propina": 1000, "pagos": [{"metodo": "Efectivo", "monto": 10000, "recibido": 10000}]}),
            (400, {"total": 10000, "propina": -1, "pagos": [{"metodo": "Efectivo", "monto": 9999, "recibido": 9999}]}),
            (400, {"total": 10000, "propina": 10001, "pagos": [{"metodo": "Efectivo", "monto": 20001, "recibido": 20001}]}),
            (400, {"total": 10000, "propina": 1.5, "pagos": [{"metodo": "Efectivo", "monto": 10000, "recibido": 10000}]}),
            (400, {"total": 10000, "propina": 0, "pagos": []}),
            (400, {"total": 10000, "propina": 0, "pagos": [{"metodo": m, "monto": 2500, "recibido": 2500} for m in ("Efectivo", "Tarjeta", "Transferencia", "Efectivo")]}),
            (400, {"total": 10000, "propina": 0, "pagos": [{"metodo": "Efectivo", "monto": 5000, "recibido": 5000}, {"metodo": "Efectivo", "monto": 5000, "recibido": 5000}]}),
            (400, {"total": 10000, "propina": 0, "pagos": [{"metodo": "Efectivo", "monto": 0, "recibido": 0}, {"metodo": "Tarjeta", "monto": 10000}]}),
            (400, {"total": 10000, "propina": 0, "pagos": [{"metodo": "Efectivo", "monto": 10000, "recibido": 9999}]}),
            (400, {"total": 10000, "propina": 0, "pagos": [{"metodo": "Transferencia", "monto": 10000}]}),
            (409, {"total": 10000, "propina": 0, "pagos": [{"metodo": "Efectivo", "monto": 5000, "recibido": 5000},
                                                           {"metodo": "Transferencia", "monto": 5000, "referencia": "mix-abc"}]}),
            (409, {"total": 9999, "propina": 0, "pagos": [{"metodo": "Efectivo", "monto": 9999, "recibido": 9999}]}),
        ]
        for codigo, cuerpo in malos:
            r = cobrar(c3, **cuerpo)
            self.assertEqual(r.status_code, codigo, (cuerpo, r.json))
        self.assertEqual(self.mesa(k)["cuenta"], c3)
        self.assertEqual(self.caja.get(f"/api/cuenta/{c3}").json["pagos"], [])
        self.assertEqual(cobrar(c3, total=10000, propina=0, pagos=[{"metodo": "Efectivo", "monto": 10000, "recibido": 10000}]).status_code, 200)

if __name__ == "__main__":
    unittest.main()
