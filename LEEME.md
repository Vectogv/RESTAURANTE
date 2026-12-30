# Sistema de restaurante (prototipo)

El cliente escanea el QR de su mesa, elige platos y envía. La cocina recibe el ticket con la mesa. La caja cobra. El inventario se descuenta solo.

- `web/`: interfaz React (Vite), lista para Vercel.
- `backend/`: API en Python (Flask) con SQLite.

## Usarlo en este computador

1. Doble clic en `iniciar.bat`. La primera vez descarga lo necesario y muestra el PIN de cocina: anótalo.
2. Si Windows pregunta por el firewall, permite el acceso en redes **privadas**.
3. Abre http://localhost:8080 e entra como dueño con `caja@demo.com` y `Demo2026`. Cámbialos en **Ajustes** antes de usarlo de verdad.
4. En **Menú** cambia los platos de ejemplo y sube fotos. En **Códigos QR** imprime los códigos.
5. En la tablet de cocina abre la dirección que muestra la ventana e ingresa el PIN de cocina.

Los celulares deben estar en el mismo WiFi. Si cambia la IP del computador, hay que reimprimir los QR.

## Publicarlo

1. **Railway**: crea un servicio con la carpeta `backend`, añade un volumen en `/data` y las variables `RESTAURANTE_DB=/data/restaurante.db`, `COOKIE_SEGURA=1` y `TZ=America/Bogota`. Sin el volumen, los datos se borran en cada despliegue. El PIN de cocina sale en los registros del primer arranque. Usa una sola réplica.
2. **Vercel**: en `web/vercel.json` pon la dirección que dio Railway y publica la carpeta `web`.
3. Entra a la dirección de Vercel e imprime los QR desde ahí.

## Pruebas

`cd backend` y luego `venv\Scripts\python pruebas.py`. Usan una base temporal.

## Sin internet

Después de la primera instalación todo funciona sin internet: solo hace falta que el router WiFi esté encendido para que los celulares lleguen al computador.

## Administración

- **Meseros**: se crean en Ajustes, cada uno con su PIN. Entran desde el celular, toman pedidos por mesa y marcan los entregados. No ven ventas ni inventario.
- **Resumen**: mesas, pedidos y ganancia aproximada por periodo. Ganancia = ventas cobradas − costo de los platos − gastos. Las compras de inventario y los retiros no se restan.
- **Inventario**: insumos y utensilios. Compras, usos, daños y conteo. Los pedidos todavía no descuentan insumos.
- **Efectivo**: abrir la caja con una base, registrar entradas y salidas, y cerrar contando el dinero.

El diseño se cambia en `web/src/estilo.css` (personal) y `web/src/cliente.css` (menú del cliente).
